# California 99

Jogo 3D de navegador com o visual dos jogos do fim dos anos 90: snowboard, corrida, carro e outras fases pela Califórnia.

São onze fases, uma depois da outra: a calçada, a neve, o mar, a floresta, o estúdio, a ponte, o carro, a libélula, as flores, o terremoto e o centro da Terra.

Na escolha de personagem, a primeira opção é o elenco do clipe: cada fase traz o seu. Quem escolhe RAY, BUCK, DUTCH ou MILO joga com ele em todas. Os pontos e o tempo passam de uma fase para a outra, e entre elas volta metade da vida e o relógio nunca começa com menos de três minutos. Quem perde pode tentar de novo a mesma fase, com os pontos que tinha ao entrar nela.

O recorde e a última fase ficam guardados no navegador. Com uma partida guardada, o título oferece `CONTINUE` e `NEW GAME`.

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

## Controles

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

Na pausa dá para usar uma música sua: o arquivo fica guardado só no seu navegador. Sem arquivo, toca o player do YouTube.

## Como o código se divide

```
src/motor/          menus, painel, câmera, entrada, som, física: o que todas as fases usam
src/fases/<id>/     uma pasta por fase, carregada só quando o jogador chega nela
public/modelos/     modelos GLB, até 15 MB na pasta de cada fase
blender/            de onde saem os modelos
testes/             robô, unidades e testes no navegador
```

## Criar uma fase

Copie `src/fases/exemplo` para `src/fases/<id>`. O jogo acha a pasta sozinho; não há lista para editar. São dois arquivos obrigatórios:

**`ficha.ts`** é o que o menu lê sem carregar a fase:

```ts
export default {
  id: 'neve',
  nome: 'SNOWBOARD',
  ordem: 2,
  personagem: 'buck',
  controles: {
    descida: [
      ['lados', 'VIRAR'],
      ['pular', 'SALTAR AO SOLTAR'],
    ],
    queda: [['acao', 'PEGAR A PRANCHA']],
  },
} satisfies FichaFase;
```

`nome` é o que o jogador lê, em inglês. `ordem` vai de 1 a 11. `personagem` é quem joga a fase quando a escolha é o elenco do clipe. Com `oculta: true` a fase só abre pelo endereço. `controles` diz, para cada modo da fase, o que cada comando faz, em até 20 letras; os comandos estão em `src/motor/controles.ts`.

**`index.ts`** exporta uma função que recebe o `Contexto` e devolve a `Fase`:

```ts
export default function minhaFase(ctx: Contexto): Fase {
  return {
    async carregar(progresso) {}, // monta a cena
    iniciar() {},                 // põe o jogador no lugar
    passo(dt) {},                 // 60 vezes por segundo: toda a lógica
    desenhar(alfa, dt) {},        // uma vez por quadro: posições e câmera
    encerrar() {},                // solta sons e ouvintes
    piloto: () => ({ y: 1 }),     // joga sozinha, para o teste do robô
  };
}
```

Um `miniatura.webp` quadrado na pasta aparece na árvore do carregamento.

### O que vem no contexto

| Campo | Para que serve |
| --- | --- |
| `cena`, `camera`, `fisica` | só desta fase; o motor descarta tudo no fim |
| `entrada` | `mover.x` (1 é direita) e `mover.y` (1 é para a frente), `segurando`, `apertou`, `soltou`, `vibrar` |
| `painel` | `linhas`, `instrumento`, `localizar`, `bonus`, `aviso`, `cabecas`, `cubo`; pontos, tempo e vida se desenham sozinhos |
| `placar` | `somar`, `estrela`, `ferir`, `curar`, `devolverTempo` |
| `som` | `tocar('estrela')`, `continuo('vento')`, `receita(nome, …)` para ensinar um efeito novo |
| `personagem` | o escolhido no menu: `tocar`, `misturar`, `acompanhar`, `notas`, `osso`, `girarOsso` |
| `controles` | `modo('descida')`: o jogador passou a mandar neste modo, e os controles dele aparecem; pode chamar em todo passo |
| `cinema` | `comecar({ duracao, aoAcabar })`, `terminar()`, `ativa`, `tempo`: faixas pretas, nada tira vida, o relógio espera, `entrada` fica muda e dá para pular |
| `olhar` | o giro que o jogador dá na câmera: a fase diz os `limites` em `iniciar` e chama `aplicar` depois de pôr a câmera |
| `semente`, `sorteio` | acaso que se repete; não use `Math.random` |
| `congelar(s)` | segura o jogo um instante, para dar peso a uma batida |
| `concluir()`, `falhar()` | passa de fase ou acaba o jogo; tombo com volta é da fase |

Os instrumentos do painel estão em `src/motor/painel/instrumentos.ts`: `Mapa`, `Radar`, `Malha`, `Oxigenio`, `Velocimetro`, `Esfera`, `Sismografo` e `CorteDaTerra`.

`painel.bonus` aparece ao lado de quem joga e some em um segundo; `painel.aviso` fica no alto, no meio. Os dois diminuem a letra para caber, então prefira textos curtos. `painel.cubo(false)` esconde o cubo do canto; na fase seguinte ele volta sozinho.

### Regras que evitam surpresa

- **Sem travada.** Depois de `iniciar`, o motor mostra tudo o que está em `cena`, inclusive o que está com `visible = false`, para a placa de vídeo receber malhas, texturas e programas ainda no carregamento. Crie e ponha na cena em `carregar` o que só aparece depois; o que nasce no meio da fase com material novo segura o jogo por 50 a 400 ms. O painel também é ensaiado ali, com as linhas e o instrumento que `iniciar` pediu. Acender ou criar uma luz também refaz os programas: deixe a luz acesa com força zero.
- **Lados.** Y é para cima e o jogador olha para +Z. Por isso a direita da tela é **-X**: `mover.x` positivo diminui o X.
- **Movimento.** `passo` tem sempre 1/60 s. Guarde a posição anterior e desenhe entre as duas com `alfa`. Vale também para o tempo que move a câmera: num monitor de 240 Hz cada passo dura quatro quadros, e `tempo` sozinho anda aos pulos. Em `desenhar`, use `noDesenho(tempo, alfa)`, de `src/motor/laco.ts`, e misture o resto que a câmera lê como as posições; `testes/cameras.test.ts` confere as aberturas. Os valores dos instrumentos do painel o motor já mistura; um instrumento novo faz isso com `guardar` e `entre`.
- **Cores.** A luz é calculada nos valores da tela, como nas placas da época: a cor que você escreve é a que aparece. Use `luzAmbiente` e `Sol`, de `src/motor/luz.ts`; força 1 dá a cor exata do material.
- **Texturas por código.** Use `pintarTextura`, não canvas: o robô roda no Node, sem navegador.
- **Passo.** Chame `personagem.acompanhar(velocidade)` em cada passo de quem anda ou corre: o ritmo da animação segue os metros por segundo e o pé não escorrega. As outras notas de cada clipe (`assento`, `volante`, `parede`) saem de `personagem.notas(nome)` e estão em [blender/personagens](blender/personagens/README.md).
- **Prancha.** Nas animações `prancha_*` o personagem viaja para +Z com o corpo de lado. Prenda a prancha no osso `encaixe_pes`, com o comprimento em Z e o topo em Y = 0.
- **Quem joga vê de trás.** Com o jogador no comando a câmera fica às costas dele, sem corte nem troca de lado; pode abrir, recuar e desviar de parede aos poucos. Outros ângulos são de cinemática, com corte só na entrada e na saída.
- **Olhar.** `olhar.aplicar(olho, mira, pivo)` gira a câmera pronta em volta do personagem; parede, chão e gente vêm depois, por conta da fase, como em `src/fases/calcada/camera.ts`. O motor já soma mouse e analógico por quadro desenhado e traz a câmera de volta. O rumo de quem anda sai da câmera sem o giro. Sem `limites` o mouse fica solto e nada gira.
- **Câmera.** `camera.mirar` persegue com atraso. Em velocidade alta, suavize ângulo e distância na fase e use `taxa: Infinity`, como em `src/fases/neve/camera.ts`.

### Testar uma fase

O robô joga todas as fases com o `piloto()` delas em seis sementes e falha se alguma não terminar, ficar parada ou deixar algo na placa de vídeo. As corridas se dividem entre os arquivos `testes/robo-N.test.ts`, que rodam ao mesmo tempo. O `testes/jornada.test.ts` joga as fases em sequência com um placar só e confere se o tempo e a vida dão; o `testes/jornada-minimo.test.ts` faz o mesmo com quem entra em cada fase no pior caso. O `testes/navegador/fases.spec.ts` joga no Chrome, uma vez por fase que não seja oculta, e confere também o console e se o meio da tela não é de uma cor só. Os `testes/taxa-N.test.ts` jogam cada fase a 60, 144 e 240 quadros por segundo e exigem a mesma partida: nada em `desenhar` pode mudar o que `passo` decide. O `testes/controles.test.ts` confere se cada fase declara todos os modos por que passa e só os comandos que lê. Uma fase nova entra em todos sem editar nada.

No navegador, `?fase=neve&semente=1&quieto=1` abre direto na fase, sem música nem abertura; `&personagem=milo` troca quem joga. Em desenvolvimento, `window.__jogo` tem `estado()`, `parar(true)`, `avancar(60)`, `piloto(true)` e `capturar()`.

## Créditos

Bibliotecas e licenças em [CREDITOS.md](CREDITOS.md).
