FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
RUN apk upgrade --no-cache && addgroup -S app && adduser -S app -G app
RUN npm install --global npm@11.21.3
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder --chown=app:app /app/dist ./dist
USER app
CMD ["node", "--max-old-space-size=400", "dist/main.js"]
