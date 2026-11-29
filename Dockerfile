FROM node:22-alpine

WORKDIR /app
COPY index.html styles.css app.mjs languages.mjs ledger.mjs ./
COPY assets/ assets/
COPY tools/build.mjs tools/build.mjs

ENV HOST=0.0.0.0
ENV PORT=4173
EXPOSE 4173

USER node
CMD ["node", "tools/build.mjs", "--serve"]
