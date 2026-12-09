FROM mcr.microsoft.com/playwright:v1.65.2-noble

WORKDIR /app

# Install backend + Playwright dependencies
COPY package*.json ./
RUN npm ci

# Install and build React frontend
COPY client/package*.json ./client/
RUN npm --prefix client ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV SERVE_STATIC=true
ENV PORT=10000
ENV PLAYWRIGHT_HEADLESS=true

EXPOSE 10000

CMD ["node", "server/index.js"]
