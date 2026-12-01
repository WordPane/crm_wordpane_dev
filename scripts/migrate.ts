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

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[migrate] DATABASE_URL não configurada.");
    process.exit(1);
  }

  const migrationsFolder = path.resolve(
    process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), "drizzle"),
  );
  const pool = new Pool({ connectionString: url, max: 1 });
  const started = Date.now();
  console.log(`[migrate] Aplicando migrações de ${migrationsFolder}…`);

  try {
    await migrate(drizzle(pool), { migrationsFolder });
    console.log(`[migrate] Banco atualizado em ${Date.now() - started} ms.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("[migrate] Falha ao aplicar migrações:", error);
  process.exit(1);
});
