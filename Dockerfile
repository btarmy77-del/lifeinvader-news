FROM node:24-slim

WORKDIR /app

# Install dependencies first for layer caching
COPY package*.json ./
RUN npm ci

# Copy project source and build frontend
COPY . .
RUN npm run build

# Ensure persistent data and upload directories exist
RUN mkdir -p /app/server/data /app/server/uploads/images /app/server/uploads/thumbs

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001

CMD ["npx", "tsx", "server/index.ts"]
