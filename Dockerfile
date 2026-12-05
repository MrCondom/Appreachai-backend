# ==========================================
# BUILD STAGE
# ==========================================

FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

# Temporary DATABASE_URL for Prisma Client generation
ENV DATABASE_URL="file:./dev.db"

RUN npx prisma generate

RUN npm run build


# ==========================================
# PRODUCTION STAGE
# ==========================================

FROM node:22-bookworm-slim AS production

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./

RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

COPY --from=builder /app/prisma ./prisma

COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 3000

CMD ["node", "dist/main"]