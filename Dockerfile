# syntax=docker/dockerfile:1

FROM node:20-alpine AS base

# Instala dependências do sistema necessárias para alguns pacotes nativos
RUN apk add --no-cache libc6-compat

# ─────────────────────────── Estágio de dependências ───────────────────────────
FROM base AS deps
WORKDIR /app

COPY package*.json ./
RUN npm ci

# ─────────────────────────── Estágio de build ───────────────────────────
FROM base AS builder
WORKDIR /app

# Variáveis necessárias durante o build (prerenderização de páginas que
# acessam o banco). Não ficam na imagem final.
ARG DATABASE_URL
ENV DATABASE_URL=$DATABASE_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npm run build
# Script de migração autocontido (sem node_modules) para o estágio final
RUN npm run build:migrate

# ─────────────────────────── Estágio final ───────────────────────────
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV AUTH_COOKIE_DOMAIN=""

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copia os artefatos necessários do build standalone
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Migrações do banco: aplicadas a cada início, antes do servidor
COPY --from=builder --chown=nextjs:nodejs /app/drizzle ./drizzle
COPY --from=builder --chown=nextjs:nodejs /app/build/migrate.cjs ./migrate.cjs

USER nextjs

EXPOSE 3000

# Aplica as migrações pendentes e só então sobe o servidor. Se a migração
# falhar, o container não inicia (melhor que rodar com o banco incompatível).
CMD ["sh", "-c", "node migrate.cjs && exec node server.js"]
