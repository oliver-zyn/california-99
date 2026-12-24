# California 99

Jogo 3D de navegador com o visual dos jogos do fim dos anos 90: snowboard, corrida, carro e outras fases pela Califórnia.

**No ar:** https://california.oliverzyn.com

![A fase da ponte: de prancha no cabo, com o painel do jogo](docs/demo.webp)

Projeto pessoal de fã, não oficial, sem vínculo com artistas, gravadora ou estúdio.

## Funcionalidades

- Onze fases, uma depois da outra: a calçada, a neve, o mar, a floresta, o estúdio, a ponte, o carro, a libélula, as flores, o terremoto e o centro da Terra.
- Na escolha de personagem, a primeira opção é o elenco do clipe: cada fase traz o seu. Quem escolhe RAY, BUCK, DUTCH ou MILO joga com ele em todas.
- Os pontos e o tempo passam de uma fase para a outra, e entre elas volta metade da vida e o relógio nunca começa com menos de três minutos. Quem perde pode tentar de novo a mesma fase, com os pontos que tinha ao entrar nela.
- O recorde e a última fase ficam guardados no navegador. Com uma partida guardada, o título oferece `CONTINUE` e `NEW GAME`.
- Câmera atrás do personagem, que você gira com o mouse ou o analógico, e cenas curtas que dá para pular.
- Na pausa: volumes, tela 4:3, sensibilidade da câmera e a lista de comandos.
- Música em segundo plano: um arquivo seu, escolhido na pausa e guardado só no seu navegador, ou, sem arquivo, o player do YouTube. O jogo não traz música.

## Controles

Para computador, com teclado, mouse ou controle.

Ligue a aceleração gráfica do navegador (no Chrome, em Configurações > Sistema). Sem ela o jogo fica lento, e um aviso aparece antes de abrir, como no celular.

| Ação | Teclado | Controle |
| --- | --- | --- |
| Direção | setas ou WASD | analógico ou direcional |
| Escolher nos menus | esquerda e direita | analógico ou direcional |
| Pular, confirmar | espaço ou Enter | A |
| Ação (na neve: segurar a prancha no ar; a pé: empurrar; no carro: voltar para a pista) | E | X ou B |
| Especial (na neve: encolher e ganhar velocidade; a pé: disparar; no carro: turbo) | Shift | RT ou RB |
| Girar a câmera (onde ela gira, aparece na lista de comandos da fase) | mouse, depois de um clique na tela | analógico direito |
| Pular a cena | espaço, Enter ou E | A, X ou B |
| Pausa | Esc ou P | Start |

Cada fase mostra os comandos dela por alguns segundos, com as teclas ou os botões que você está usando, e de novo quando eles mudam. Em `CONTROLES`, na pausa, está a lista completa, com a sensibilidade da câmera e a opção de inverter o eixo vertical.

O clique prende o ponteiro do mouse à fase; Esc o solta e pausa. Parado, a câmera volta sozinha para trás do personagem. Andar segue sempre o caminho, para onde quer que a câmera esteja virada.

Na neve, segure o pulo para armar e solte para saltar. No ar, os lados giram e cima ou baixo dá mortal. Baixo freia.

Na calçada e no estúdio, segure o pulo para ir mais alto. Se alguém agarrar o MILO, aperte pulo ou ação várias vezes para se soltar.

No carro, cima acelera e baixo freia ou dá ré. Segure o pulo na curva para puxar o freio de mão e derrapar. O turbo gasta combustível.

## Stack

- TypeScript, sem framework de interface
- Three.js para o desenho 3D e Rapier (WebAssembly) para a física
- Vite para o build
- Vitest e Playwright
- Blender (scripts Python) para gerar os modelos GLB
- Docker e static-web-server para servir o site

## Como rodar

Precisa do Node 22 ou mais novo.

```sh
npm ci
npm run dev        # abre em http://localhost:5173
```

## Testes

```sh
npm run tipos && npm test                        # tipos e um robô que joga cada fase sem navegador
node --test blender/personagens/conferir.mjs     # modelos e animações contra o combinado
npm run build && npm run test:e2e                # o jogo inteiro no Chrome
```

Todos rodam em cada pull request. Portas e demais comandos em [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md).

## Publicar

Cada push na `main` roda os testes, gera a imagem Docker (`ghcr.io/oliver-zyn/california-99`) e faz o deploy numa VPS por SSH. Imagem, cache e deploy em [docs/PUBLICAR.md](docs/PUBLICAR.md).

## Documentação

- [Desenvolvimento](docs/DESENVOLVIMENTO.md): comandos, testes no navegador e divisão do código.
- [Fases](docs/FASES.md): como criar e testar uma fase.
- [Publicar](docs/PUBLICAR.md): Docker, servidor de arquivos e deploy.

## Créditos

Bibliotecas, materiais de terceiros e licenças em [CREDITOS.md](CREDITOS.md).

## Status

No ar e em desenvolvimento.
