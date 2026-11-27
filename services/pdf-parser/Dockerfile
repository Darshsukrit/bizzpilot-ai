FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY parse.mjs server.mjs ./
USER node
ENTRYPOINT ["node", "/app/parse.mjs"]
