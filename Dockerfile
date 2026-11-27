FROM node:24-bookworm-slim
WORKDIR /app
# better-sqlite3 n'a pas de binaire précompilé pour cette image : il compile depuis les
# sources à l'installation, d'où le besoin de python3/make/g++ (sinon node-gyp échoue).
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN mkdir -p /app/data
ENV PORT=3000
EXPOSE 3000
CMD ["npx", "tsx", "src/http/server.ts"]
