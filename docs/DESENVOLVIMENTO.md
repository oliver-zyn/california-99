# Desenvolvimento

## Rodar

Precisa do Node 22 ou mais novo.

```sh
npm ci
npm run dev        # abre em http://localhost:5173
```

| Comando | O que faz |
| --- | --- |
| `npm run build` | monta a versão publicada em `dist/` |
| `npm test` | testes rápidos, com um robô que joga cada fase sem navegador |
| `npm run test:e2e` | o jogo inteiro no Chrome (rode `npm run build` antes) |
| `npm run tipos` | checagem de tipos |
| `node --test blender/personagens/conferir.mjs` | modelos e animações contra o combinado |

Os testes no navegador usam as portas 3237 e 3238. Para rodar em duas cópias do projeto ao mesmo tempo, dê a cada uma a sua com `PORTA`, que ocupa também a porta seguinte (uma porta ocupada é erro): `PORTA=3300 npm run test:e2e` (no PowerShell, `$env:PORTA = 3300` antes do comando). Na CI, eles e os testes de código são divididos em partes paralelas, uma a mais a cada duas fases.

## Como o código se divide

```
src/motor/          menus, painel, câmera, entrada, som, física: o que todas as fases usam
src/fases/<id>/     uma pasta por fase, carregada só quando o jogador chega nela
public/modelos/     modelos GLB, até 15 MB na pasta de cada fase
blender/            de onde saem os modelos
testes/             robô, unidades e testes no navegador
```

## Fases

Como criar e testar uma fase está em [FASES.md](FASES.md).
