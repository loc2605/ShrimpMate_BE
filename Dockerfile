# Multi-stage Dockerfile for ShrimpMate Core Backend (NestJS + TypeScript)
FROM node:24-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# Production runtime image
FROM node:24-alpine AS runner

RUN apk add --no-cache curl tzdata

ENV NODE_ENV=production
ENV TZ=Asia/Ho_Chi_Minh

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:3000/health || exit 1

CMD ["node", "dist/main"]
