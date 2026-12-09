FROM mcr.microsoft.com/playwright:v1.65.2-noble

WORKDIR /app

# Ensure native build tools are available for better-sqlite3 if prebuild is unavailable
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*

# Install backend + Playwright dependencies
COPY package.json ./
RUN npm install --no-audit --no-fund

# Install and build React frontend
COPY client/package.json ./client/
RUN npm --prefix client install --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV SERVE_STATIC=true
ENV PORT=10000
ENV PLAYWRIGHT_HEADLESS=true

EXPOSE 10000

CMD ["node", "server/index.js"]
