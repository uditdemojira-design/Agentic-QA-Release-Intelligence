FROM node:20-bookworm-slim

WORKDIR /app

# Install backend + Playwright dependencies (Node 20 has prebuilt better-sqlite3 binaries)
COPY package.json ./
RUN npm install --no-audit --no-fund

# Install Chromium and all required Linux system dependencies matching installed Playwright version
RUN npx playwright install --with-deps chromium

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
