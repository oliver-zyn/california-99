# California 99

Jogo 3D de navegador com o visual dos jogos do fim dos anos 90: snowboard, corrida, carro e outras fases pela Califórnia.

Por enquanto dá para jogar a calçada, a neve, o mar, a floresta, o estúdio, a ponte, as flores e o carro. As outras fases estão a caminho.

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

Os testes no navegador usam as portas 3237 e 3238. Para rodar em duas cópias do projeto ao mesmo tempo, dê a cada uma a sua com `PORTA`, que ocupa também a porta seguinte (uma porta ocupada é erro): `PORTA=3300 npm run test:e2e` (no PowerShell, `$env:PORTA = 3300` antes do comando). Na CI eles são divididos em partes paralelas, uma a mais a cada duas fases.

## Controles

| Ação | Teclado | Controle |
| --- | --- | --- |
| Direção | setas ou WASD | analógico ou direcional |
| Pular, confirmar | espaço ou Enter | A |
| Ação (na neve: segurar a prancha no ar; a pé: empurrar; no carro: voltar para a pista) | E | X ou B |
| Especial (na neve: encolher e ganhar velocidade; a pé: disparar; no carro: turbo) | Shift | RT ou RB |
| Pausa | Esc ou P | Start |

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
export default { id: 'neve', ordem: 2, personagem: 'buck' } satisfies FichaFase;
```

`ordem` vai de 1 a 11. Com `oculta: true` a fase só abre pelo endereço.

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
| `painel` | `linhas`, `instrumento`, `localizar`, `bonus`, `aviso`, `cabecas`; pontos, tempo e vida se desenham sozinhos |
| `placar` | `somar`, `estrela`, `ferir`, `curar`, `devolverTempo` |
| `som` | `tocar('estrela')`, `continuo('vento')`, `receita(nome, …)` para ensinar um efeito novo |
| `personagem` | o escolhido no menu: `tocar`, `misturar`, `acompanhar`, `notas`, `osso`, `girarOsso` |
| `semente`, `sorteio` | acaso que se repete; não use `Math.random` |
| `congelar(s)` | segura o jogo um instante, para dar peso a uma batida |
| `concluir()`, `falhar()` | passa de fase ou acaba o jogo; tombo com volta é da fase |

Os instrumentos do painel estão em `src/motor/painel/instrumentos.ts`: `Mapa`, `Radar`, `Malha`, `Oxigenio`, `Velocimetro`, `Esfera`, `Sismografo` e `CorteDaTerra`.

### Regras que evitam surpresa

- **Lados.** Y é para cima e o jogador olha para +Z. Por isso a direita da tela é **-X**: `mover.x` positivo diminui o X.
- **Movimento.** `passo` tem sempre 1/60 s. Guarde a posição anterior e desenhe entre as duas com `alfa`.
- **Cores.** A luz é calculada nos valores da tela, como nas placas da época: a cor que você escreve é a que aparece. Use `luzAmbiente` e `Sol`, de `src/motor/luz.ts`; força 1 dá a cor exata do material.
- **Texturas por código.** Use `pintarTextura`, não canvas: o robô roda no Node, sem navegador.
- **Passo.** Chame `personagem.acompanhar(velocidade)` em cada passo de quem anda ou corre: o ritmo da animação segue os metros por segundo e o pé não escorrega. As outras notas de cada clipe (`assento`, `volante`, `parede`) saem de `personagem.notas(nome)` e estão em [blender/personagens](blender/personagens/README.md).
- **Prancha.** Nas animações `prancha_*` o personagem viaja para +Z com o corpo de lado. Prenda a prancha no osso `encaixe_pes`, com o comprimento em Z e o topo em Y = 0.
- **Câmera.** `camera.mirar` persegue com atraso. Em velocidade alta, suavize ângulo e distância na fase e use `taxa: Infinity`, como em `src/fases/neve/camera.ts`.

### Testar uma fase

O robô de `testes/fases.test.ts` joga todas as fases com o `piloto()` delas em seis sementes e falha se alguma não terminar ou ficar parada. O `testes/navegador/fases.spec.ts` faz o mesmo no Chrome, uma vez por fase que não seja oculta, e confere também o console e se o meio da tela não é de uma cor só. Uma fase nova entra nos dois sem editar nada.

No navegador, `?fase=neve&semente=1&quieto=1` abre direto na fase, sem música nem abertura; `&personagem=milo` troca quem joga. Em desenvolvimento, `window.__jogo` tem `estado()`, `parar(true)`, `avancar(60)`, `piloto(true)` e `capturar()`.

## Créditos

Bibliotecas e licenças em [CREDITOS.md](CREDITOS.md).
