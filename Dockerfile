FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

RUN mkdir -p /data

ENV NODE_ENV=production
ENV YOULYX_HOST=0.0.0.0
ENV YOULYX_PORT=4173
ENV YOULYX_WEB_ORIGIN=http://127.0.0.1:4173
ENV YOULYX_DB_PATH=/data/youlyx.sqlite
ENV YOULYX_TOKEN_FILE=/data/.tokens.enc

EXPOSE 4173

VOLUME ["/data"]

CMD ["node", "server/index.mjs"]
