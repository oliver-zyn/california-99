# Imagem do site: o build do Vite servido pelo static-web-server, sem root. O contêiner escuta em SERVER_PORT.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
# Só os arquivos que existem em assets/ ganham o cache de um ano: com um padrão como /assets/**, o 404 de um nome
# que não está nesta versão também ficaria guardado um ano no navegador.
RUN printf '\n[[advanced.headers]]\nsource = "/assets/{%s}"\nheaders = { Cache-Control = "public, max-age=31536000, immutable" }\n' "$(ls dist/assets | paste -sd, -)" >> sws.toml

FROM joseluisq/static-web-server:2.44.4
COPY --from=build /app/dist /public
COPY --from=build /app/sws.toml /etc/sws.toml
ENV SERVER_CONFIG_FILE=/etc/sws.toml
# A imagem não tem /etc/passwd: o usuário vai pelo número.
USER 1000:1000
