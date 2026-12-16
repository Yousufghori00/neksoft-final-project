FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run test && npm run build && mkdir -p /data && chown -R node:node /app /data
USER node
ENV NODE_ENV=production CMS_DATA_DIR=/data PORT=3000
EXPOSE 3000
VOLUME ["/data"]
CMD ["npm","start","--","--hostname","0.0.0.0"]
