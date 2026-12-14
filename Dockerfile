FROM node:22-alpine

LABEL org.opencontainers.image.title="Brevo Tracking Link" \
      org.opencontainers.image.description="Web UI, HTTP API, and CLI to generate and extract Brevo click-tracking links" \
      org.opencontainers.image.source="https://github.com/horizontaxaz/brevo-tracking-link"

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data

COPY --chown=node:node package.json index.js server.js template.html ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node public ./public

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
