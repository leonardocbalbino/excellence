FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY tools ./tools

# Estado local (o que já foi gravado em cada leitor + fila offline de eventos).
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV DATA_DIR=/app/data

CMD ["node", "src/main.ts"]
