FROM node:24.21.0-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src ./src
COPY scripts ./scripts
COPY preview-report.json ./preview-report.json
RUN chown -R node:node /app
USER node
ENV HOST=0.0.0.0
EXPOSE 10000
CMD ["node_modules/.bin/tsx","scripts/mcp-entry.ts"]
