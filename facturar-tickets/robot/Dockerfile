# Imagen oficial de Playwright con Chromium y dependencias ya instaladas.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NODE_ENV=production
COPY package*.json ./
RUN npm ci --include=dev
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc && npm prune --omit=dev
EXPOSE 8080
USER pwuser
CMD ["node", "dist/server.js"]
