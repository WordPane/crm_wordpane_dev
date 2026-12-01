/**
 * Aplica as migrações pendentes do Drizzle (pasta ./drizzle) e encerra.
 *
 * Roda no início do container de produção, antes do servidor Next
 * (ver Dockerfile). Usa a mesma tabela de controle do `drizzle-kit migrate`
 * (drizzle.__drizzle_migrations), então migrações já aplicadas são puladas
 * e rodar várias vezes é seguro.
 *
 * Empacotado com esbuild no build da imagem (dist/migrate.cjs) para não
 * depender de node_modules na imagem standalone.
 */
import path from "node:path";

import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") {
    try {
      process.loadEnvFile(".env.local");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[migrate] DATABASE_URL não configurada.");
    process.exit(1);
  }

  const migrationsFolder = path.resolve(
    process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), "drizzle"),
  );
  const migrations = readMigrationFiles({ migrationsFolder });
  const client = new Client({ connectionString: url });
  const started = Date.now();
  console.log(`[migrate] Aplicando migrações de ${migrationsFolder}…`);

  await client.connect();
  try {
    // A conexão mantém o lock entre arquivos durante o start de réplicas.
    await client.query("SELECT pg_advisory_lock(hashtext('wordpane:drizzle:migrate'))");
    await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
    await client.query(`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id serial PRIMARY KEY, hash text NOT NULL, created_at bigint
    )`);
    const { rows } = await client.query<{ latest: string | null }>(
      "SELECT max(created_at) AS latest FROM drizzle.__drizzle_migrations",
    );
    const latest = Number(rows[0].latest);
    for (const migration of migrations) {
      if (migration.folderMillis <= latest) continue;
      // O Postgres exige COMMIT antes de usar um novo valor de enum (0027/0028).
      await client.query("BEGIN");
      try {
        for (const statement of migration.sql) await client.query(statement);
        await client.query(
          "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
          [migration.hash, migration.folderMillis],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    console.log(`[migrate] Banco atualizado em ${Date.now() - started} ms.`);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error("[migrate] Falha ao aplicar migrações:", error);
  process.exit(1);
});
