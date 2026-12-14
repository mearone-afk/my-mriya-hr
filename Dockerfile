FROM node:24-alpine
WORKDIR /app
COPY server.mjs portal.json index.html style.css app.js ./
ENV PORT=80 DATA_DIR=/data
EXPOSE 80
CMD ["node","server.mjs"]
