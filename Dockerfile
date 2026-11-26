# ---- build the website ----
FROM node:20-alpine AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---- run API + built website in one small image ----
FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app/api
COPY api/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY api/ ./
COPY db/ /app/db/
COPY --from=web /app/web/dist /app/web/dist
RUN addgroup -S app && adduser -S app -G app && mkdir -p uploads && chown -R app:app /app
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/server.js"]
