# Publicar

O site é estático. Ele roda na imagem Docker do `Dockerfile`, e cada push na `main` testa, gera a imagem e faz o deploy numa VPS pelo GitHub Actions, em https://california.oliverzyn.com.

## A imagem

O `Dockerfile` faz o build do Vite sobre `node:24-alpine` e copia o `dist/` para o [static-web-server](https://static-web-server.net), que roda sem root. A porta vem de `SERVER_PORT`; no servidor é a 8080, com 64 MB de memória e 0,5 CPU.

Para conferir na máquina:

```sh
docker build -t california-99 .
docker run --rm -p 8080:8080 -e SERVER_PORT=8080 --memory 64m --cpus 0.5 california-99
```

## O que o servidor faz

A configuração fica em `sws.toml`, dentro da imagem:

- arquivo que não existe responde 404, nunca o `index.html`;
- os arquivos de `assets/`, que têm hash no nome, ficam um ano no navegador (`immutable`). O `Dockerfile` escreve a regra com a lista do que o build gerou, para um 404 nunca ficar guardado;
- o resto (`index.html`, `modelos/`, as imagens) é conferido a cada visita (`no-cache`) e volta como 304 quando não mudou;
- a compressão fica com o proxy na frente.

O servidor compara só a data do arquivo (`Last-Modified`). Por isso, para desfazer uma versão ruim para quem já a abriu, reverta o commit na `main`: a imagem nova tem arquivos com data nova. Voltar a imagem antiga deixa essas pessoas com os arquivos de nome fixo que já têm.

## Deploy automático

Dois workflows em `.github/workflows/`:

- **`ci.yml`:** tipos, conferência dos modelos, build, testes e o jogo no Chrome. Roda em cada pull request e é chamado pelo deploy (`workflow_call`).
- **`deploy.yml`:** roda a cada push na `main` (ou pelo `workflow_dispatch`, só na `main`), um de cada vez:
  1. `test`: o `ci.yml`;
  2. `build`: publica `ghcr.io/oliver-zyn/california-99:sha-<7 caracteres do commit>` e `:latest`;
  3. `deploy`: no ambiente `producao`, pede por SSH o deploy da tag nova. Se a versão não responder, o servidor volta para a anterior.

Os segredos do ambiente `producao` são `DEPLOY_HOST`, `DEPLOY_SSH_KEY` (a chave privada só deste app) e `DEPLOY_KNOWN_HOSTS` (a linha da chave do servidor). O pacote no GHCR precisa ser público.

**Voltar uma versão.** No servidor, faça o deploy da tag anterior (`sha-…`): as tags ficam no GHCR.
