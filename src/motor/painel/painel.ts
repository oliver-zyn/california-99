import type { IdPersonagem } from '../tipos';
import { PERSONAGENS } from '../tipos';
import { TAU, aproximar, entradaSaida, limitar, saidaCubica } from '../contas';
import { relogio, type Placar } from '../placar';
import { escrever, escreverNumero, larguraDoTexto, larguraInclinada, SOMBRA, SOMBRA_LEVE } from './fonte';
import { ALTURA, LARGURA, type Instrumento, Mapa } from './instrumentos';

export type Linha = readonly [valor: string, rotulo: string];

/** Painel do jogo. Cubo, pontos, tempo e vida o motor cuida; o resto é da fase. */
export interface Painel {
  /** De 3 a 5 linhas de número e rótulo, embaixo do cubo. Pode chamar a cada passo. */
  linhas(linhas: readonly Linha[]): void;
  /** Troca o instrumento do quadro vertical, com giro de caixa. */
  instrumento(novo: Instrumento | null): void;
  /** Mostra o mapa com o alvo no lugar da fase e depois troca pelo instrumento dado. */
  localizar(longitude: number, latitude: number, depois: Instrumento): void;
  /** `BONUS` em letra grande, ao lado de quem joga. `detalhe` é a linha pequena embaixo, como `360 +500`. */
  bonus(detalhe?: string): void;
  /** Aviso curto no alto da tela, como `GO!`. */
  aviso(texto: string, segundos?: number): void;
  /** Mostra a cunha com o coração. */
  vida(visivel: boolean): void;
  /** Mostra as quatro cabeças, com moldura na atual. `null` esconde. */
  cabecas(atual: IdPersonagem | null): void;
  /** Mostra o cubo do canto. Na fase seguinte ele volta sozinho. */
  cubo(visivel: boolean): void;
}

export const PAINEL_NULO: Painel = {
  linhas() {},
  instrumento() {},
  localizar() {},
  bonus() {},
  aviso() {},
  vida() {},
  cabecas() {},
  cubo() {},
};

const CLARO = '#f1f4fb';
const LUZ_AMARELA = 'rgba(214,240,60,.85)';
const VERDE = '#cfe34a';
const TROCA = 0.55;
const FIO = 'rgba(16,20,38,.72)';
/** Segundos de `BONUS` na tela. No clipe ele pisca e some. */
const DURACAO_DO_BONUS = 1.05;
/** O placar corre atrás dos pontos: esta parte do que falta, e nunca menos que tantos pontos, por segundo. */
const CONTAGEM = { taxa: 7.4, minimo: 60 };
/** Um quadro só pode ser descartado sem ir para a tela: dois garantem. */
const ENSAIOS = 2;
const PONTOS = { altura: 50, cor: '#fdfff0', brilho: LUZ_AMARELA, relevo: 'rgba(40,50,0,.8)', sombra: SOMBRA_LEVE, peso: 1.4 } as const;
const RELOGIO = { altura: 45, cor: '#d4d8e0', tipo: 'vazada', relevo: 'rgba(0,0,0,.7)', sombra: SOMBRA_LEVE, peso: 1.4 } as const;
const VALOR = { altura: 26, cor: '#ffffff', alinhar: 'direita', fio: FIO, sombra: SOMBRA, peso: 1.35 } as const;
const ROTULO = { altura: 26, cor: '#c3c9d5', fio: FIO, sombra: SOMBRA, peso: 1.2 } as const;
const TITULO = { altura: 46, cor: '#ffffff', alinhar: 'centro', peso: 1.25, fio: FIO, sombra: SOMBRA_LEVE } as const;
/** Altura das faixas pretas da cinemática: acabam antes do cubo e dos pontos. */
export const FAIXA = 70;
const PRESSA_DA_FAIXA = 10;
const DICA = { altura: 20, cor: '#c3c9d5', alinhar: 'centro' } as const;
const TECLA = { altura: 21, cor: '#ffffff', alinhar: 'centro', peso: 1.3 } as const;
const FAZ = { altura: 24, cor: '#fbffe6', fio: FIO, sombra: SOMBRA, peso: 1.35 } as const;
/** Da caixa da tecla: altura, folga até a letra, vão até o texto e distância entre as linhas. */
const CAIXA = { altura: 38, folga: 13, vao: 18, passo: 46 };
/** Meia largura do meio da tela, onde fica quem joga. */
const CORREDOR = 150;

/** Medidas tiradas do quadro 4:3 de 1440 × 1080 do clipe. */
export const CUBO = { x: 82, y: 74, lado: 259 };
const QUADRO = { x: 82, y: 603 };
const DIREITA = 102;

export interface Vaga {
  /** Centro e largura livre, em unidades do painel. */
  x: number;
  largura: number;
}

/** Onde o número acaba e o rótulo começa, e a distância entre as linhas. */
const COLUNAS = { valor: 182, rotulo: 203, passo: 46 };
/** Do canto da tela até onde o número pode começar. */
const BEIRA = 44;

/**
 * Tamanho e lugar das linhas. Número comprido demais para a beira da tela, como `$10.02BIL`, encolhe o bloco
 * inteiro até caber na largura do cubo. Todo algarismo conta como 0, e o prejuízo, como se já tivesse duas
 * casas: o bloco não muda de tamanho enquanto o número corre.
 */
export function medirLinhas(linhas: readonly Linha[]): { escala: number; valor: number; rotulo: number; passo: number } {
  const maior = (textos: string[]) => Math.max(0, ...textos.map(t => larguraInclinada(t, VALOR.altura)));
  const valor = maior(linhas.map(([v]) => v.replace(/\d/g, '0').replace(/^\$0\./, '$00.')));
  if (COLUNAS.valor - valor >= BEIRA) return { escala: 1, ...COLUNAS };
  const vao = COLUNAS.rotulo - COLUNAS.valor;
  const escala = Math.min(1, CUBO.lado / (valor + vao + maior(linhas.map(([, r]) => r))));
  const direita = CUBO.x + valor * escala;
  return { escala, valor: direita, rotulo: direita + vao * escala, passo: COLUNAS.passo * escala };
}

const entre = (de: number, ate: number): Vaga => ({ x: (de + ate) / 2, largura: ate - de });
/** Menos que isto não dá para ler: em janela muito estreita, a letra passa por cima do que houver. */
const ESTREITA = 200;
const noMeio = (largura: number) => entre(largura * 0.1, largura * 0.9);

/** Onde o `BONUS` cabe sem tapar quem joga: entre o cubo e o personagem ou, em 4:3, do outro lado. */
export function vagaDoBonus(largura: number, comCabecas = false): Vaga {
  const esquerda = entre(CUBO.x + CUBO.lado + 24, largura / 2 - CORREDOR);
  if (esquerda.largura >= 320) return esquerda;
  const direita = entre(largura / 2 + CORREDOR, largura - DIREITA - (comCabecas ? 152 : 0));
  return direita.largura >= ESTREITA ? direita : noMeio(largura);
}

/** Faixa dos avisos: no alto, entre o cubo e os pontos, acima da cabeça de quem joga. */
export function vagaDoAviso(largura: number): Vaga {
  const de = CUBO.x + CUBO.lado + 24;
  const ate = largura - DIREITA - 330;
  // Centrado na tela enquanto dá: em 4:3 o cubo e os pontos deixam a faixa torta.
  const meia = Math.min(largura / 2 - de, ate - largura / 2);
  if (meia * 2 >= ESTREITA) return { x: largura / 2, largura: meia * 2 };
  return ate - de >= ESTREITA ? entre(de, ate) : noMeio(largura);
}

/** Uma linha da indicação: o que está escrito na tecla e o que ela faz. */
export type LinhaDaIndicacao = readonly [tecla: string, faz: string];

export interface Quadro {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

const larguraDaTecla = (tecla: string) => Math.max(CAIXA.altura, larguraInclinada(tecla, TECLA.altura) + CAIXA.folga * 2);

/**
 * Onde a indicação dos controles cabe: no alto, acima da cabeça de quem joga, entre o cubo e a coluna dos pontos. É
 * o lugar dos avisos grandes: um de cada vez. `coluna` é onde acabam as teclas e começam os textos.
 */
export function medirIndicacao(linhas: readonly LinhaDaIndicacao[], largura: number): Quadro & { escala: number; coluna: number } {
  const [de, ate] = [CUBO.x + CUBO.lado + 24, largura - DIREITA - 277];
  const teclas = Math.max(0, ...linhas.map(([tecla]) => larguraDaTecla(tecla)));
  const textos = Math.max(0, ...linhas.map(([, faz]) => larguraInclinada(faz, FAZ.altura)));
  const inteira = teclas + CAIXA.vao + textos;
  const cabe = Math.max(ESTREITA, ate - de);
  const escala = Math.min(1, cabe / inteira);
  // No meio da tela enquanto dá, como os avisos.
  const meio = limitar(largura / 2, de + (inteira * escala) / 2, Math.max(de + (inteira * escala) / 2, ate - (inteira * escala) / 2));
  const x = meio - (inteira * escala) / 2;
  return { x, y: 66, largura: inteira * escala, altura: linhas.length * CAIXA.passo * escala, escala, coluna: x + teclas * escala };
}

export class PainelJogo implements Painel {
  /** Retratos das quatro cabeças, prontos depois do carregamento. */
  retratos: Partial<Record<IdPersonagem, CanvasImageSource>> = {};
  visivel = false;
  /** A fase quer o cubo no canto. Quem o desenha é o motor. */
  comCubo = true;
  /** Unidades livres na direita, para as cabeças não cobrirem o player de música. */
  recuoDasCabecas = 0;
  /** Cinemática em andamento: põe as faixas pretas. `dica` é o que apertar para pular, se der. */
  cinema: { dica: string | null } | null = null;
  /** Controles do modo em que o jogador está, com `nivel` de 0 a 1. */
  indicacao: { linhas: readonly LinhaDaIndicacao[]; nivel: number } = { linhas: [], nivel: 0 };
  /** Toda indicação que a fase pode mostrar, para `preparar`. */
  indicacoes: readonly (readonly LinhaDaIndicacao[])[] = [];

  readonly #g: CanvasRenderingContext2D;
  #linhas: readonly Linha[] = [];
  #atual: Instrumento | null = null;
  #anterior: Instrumento | null = null;
  #troca = 1;
  #fila: { quando: number; instrumento: Instrumento } | null = null;
  #bonus = { detalhe: '', tempo: 9 };
  #aviso = { texto: '', tempo: 9, duracao: 1 };
  #vida = true;
  #vidaMostrada = 1;
  #dor = 0;
  /** Pontos que já apareceram, com a fração do próximo. */
  #pontos = 0;
  #salto = 0;
  #cabeca: IdPersonagem | null = null;
  #cabecasVisiveis = 0;
  #entrada = 0;
  #faixas = 0;
  /** De 0 a 1, quanto a indicação está à vista: ela dá lugar ao aviso. */
  #semAviso = 1;
  /** Quadros que faltam do ensaio, ver `preparar`. */
  #ensaios = 0;

  constructor(
    readonly tela: HTMLCanvasElement,
    private readonly placar: Placar,
  ) {
    this.#g = tela.getContext('2d')!;
  }

  zerar(): void {
    this.comCubo = true;
    this.#linhas = [];
    this.#atual = this.#anterior = null;
    this.#troca = 1;
    this.#fila = null;
    this.#bonus.tempo = 9;
    this.#aviso.tempo = 9;
    this.#vida = true;
    this.#vidaMostrada = this.placar.vida;
    this.#dor = 0;
    this.#pontos = this.placar.pontos;
    this.#cabeca = null;
    this.#cabecasVisiveis = 0;
    this.#entrada = 0;
    this.#faixas = 0;
    this.cinema = null;
    this.indicacao = { linhas: [], nivel: 0 };
    this.indicacoes = [];
  }

  /**
   * Desenha, por baixo da tela de carregamento, tudo o que a fase vai mostrar no painel. O navegador monta
   * um programa de vídeo para cada tipo de traço na primeira vez, e isso seguraria o jogo por até 170 ms.
   */
  async preparar(): Promise<void> {
    this.#ensaios = ENSAIOS;
    // Aba escondida não desenha: sem esperar para sempre.
    for (let i = 0; i < 40 && this.#ensaios > 0; i++) await new Promise(r => setTimeout(r, 10));
    this.#ensaios = 0;
  }

  #ensaiar(g: CanvasRenderingContext2D, largura: number): void {
    const guardado = [this.#linhas, this.#bonus, this.#aviso, this.#cabeca, this.#cabecasVisiveis] as const;
    if (!this.#linhas.length) this.#linhas = [['', 'ALTITUDE']];
    this.#bonus = { detalhe: 'STAR +250', tempo: 0.05 };
    this.#aviso = { texto: 'JUMP!', tempo: 0.3, duracao: 1 };
    this.#cabeca = 'ray';
    this.#cabecasVisiveis = 0.5;
    // Entrando, meio transparente, e já firme.
    for (const alfa of [0.5, 1]) {
      g.globalAlpha = alfa;
      this.#esquerda(g, 0);
      this.#direita(g, largura, 0);
      this.#centro(g, largura, 0);
      for (const instrumento of [this.#anterior, this.#atual, this.#fila?.instrumento ?? null]) {
        // Parado e no meio da troca, quando o quadro estreita.
        for (const largo of [1, 0.6]) {
          g.save();
          g.translate(QUADRO.x, QUADRO.y);
          g.scale(largo, 1);
          this.#quadro(g, instrumento, 0);
          g.restore();
        }
      }
    }
    for (const linhas of this.indicacoes) this.#indicar(g, largura, linhas);
    for (const { cinema } of [this, { cinema: { dica: 'ESPAÇO' } }, { cinema: { dica: 'A' } }]) this.#faixasPretas(g, largura, 1, cinema?.dica);
    escreverNumero(g, '9876543210', largura, 300, PONTOS);
    escreverNumero(g, '9876543210', largura, 400, RELOGIO);
    escrever(g, '-0123456789.°:', 400, 500, VALOR);
    [this.#linhas, this.#bonus, this.#aviso, this.#cabeca, this.#cabecasVisiveis] = guardado;
  }

  /** Um aviso grande está na tela, no lugar da indicação dos controles. */
  get comAviso(): boolean {
    return this.#aviso.tempo < this.#aviso.duracao;
  }

  linhas(linhas: readonly Linha[]): void {
    this.#linhas = linhas;
  }

  instrumento(novo: Instrumento | null): void {
    this.#fila = null;
    if (novo === this.#atual) return;
    this.#anterior = this.#atual;
    this.#atual = novo;
    this.#troca = 0;
  }

  localizar(longitude: number, latitude: number, depois: Instrumento): void {
    this.instrumento(new Mapa(longitude, latitude));
    this.#fila = { quando: 4.2, instrumento: depois };
  }

  bonus(detalhe = ''): void {
    this.#bonus = { detalhe, tempo: 0 };
  }

  aviso(texto: string, segundos = 1.1): void {
    this.#aviso = { texto, tempo: 0, duracao: segundos };
  }

  vida(visivel: boolean): void {
    this.#vida = visivel;
  }

  cabecas(atual: IdPersonagem | null): void {
    if (atual) this.#cabeca = atual;
    this.#cabecasVisiveis = atual ? Math.max(this.#cabecasVisiveis, 0.001) : -Math.abs(this.#cabecasVisiveis);
  }

  cubo(visivel: boolean): void {
    this.comCubo = visivel;
  }

  /** O motor chama antes de cada passo da fase. */
  antesDoPasso(): void {
    // Na troca, o que sai ainda aparece.
    this.#atual?.guardar?.();
    this.#anterior?.guardar?.();
  }

  /** `alfa` é quanto do próximo passo já correu, como em `Fase.desenhar`. */
  desenhar(dt: number, alfa = 1): void {
    const desfazer = [this.#atual?.entre?.(alfa), this.#anterior?.entre?.(alfa)];
    this.#desenhar(dt);
    for (const volta of desfazer) volta?.();
  }

  #desenhar(dt: number): void {
    const { width: l, height: a } = this.tela;
    const g = this.#g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, l, a);
    const u = a / 1080;
    const largura = l / u;
    if (!this.visivel) {
      if (this.#ensaios <= 0) return;
      this.#ensaios--;
      g.scale(u, u);
      this.#ensaiar(g, largura);
      return;
    }
    this.#entrada = Math.min(1, this.#entrada + dt / 0.5);
    const entrou = saidaCubica(this.#entrada);
    g.scale(u, u);
    this.#faixas = aproximar(this.#faixas, this.cinema ? 1 : 0, PRESSA_DA_FAIXA, dt);
    if (this.#faixas > 0.004) this.#faixasPretas(g, largura, this.#faixas, this.cinema?.dica);
    g.globalAlpha = entrou;

    this.#esquerda(g, dt);
    this.#direita(g, largura, dt);
    this.#centro(g, largura, dt);
    const { linhas, nivel } = this.indicacao;
    this.#semAviso = aproximar(this.#semAviso, this.comAviso ? 0 : 1, 14, dt);
    if (nivel > 0) {
      g.globalAlpha = entrou * nivel * this.#semAviso;
      this.#indicar(g, largura, linhas);
    }
    g.globalAlpha = 1;
  }

  /** Por baixo do resto do painel, que continua legível. */
  #faixasPretas(g: CanvasRenderingContext2D, largura: number, quanto: number, dica?: string | null): void {
    const alta = FAIXA * quanto;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, largura, alta);
    g.fillRect(0, 1080 - alta, largura, alta);
    if (dica) escrever(g, `${dica}: PULAR`, largura / 2, 1080 - alta + 25, DICA);
  }

  #indicar(g: CanvasRenderingContext2D, largura: number, linhas: readonly LinhaDaIndicacao[]): void {
    const m = medirIndicacao(linhas, largura);
    g.save();
    g.translate(m.coluna, m.y);
    g.scale(m.escala, m.escala);
    linhas.forEach(([tecla, faz], i) => {
      const y = i * CAIXA.passo;
      const larga = larguraDaTecla(tecla);
      g.beginPath();
      g.roundRect(-larga, y, larga, CAIXA.altura, 9);
      g.fillStyle = 'rgba(14,18,44,.78)';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = 'rgba(238,243,252,.92)';
      g.stroke();
      escrever(g, tecla, -larga / 2, y + (CAIXA.altura - TECLA.altura) / 2, TECLA);
      escrever(g, faz, CAIXA.vao, y + (CAIXA.altura - FAZ.altura) / 2, FAZ);
    });
    g.restore();
  }

  #esquerda(g: CanvasRenderingContext2D, dt: number): void {
    if (this.#fila && (this.#fila.quando -= dt) <= 0) this.instrumento(this.#fila.instrumento);
    this.#troca = Math.min(1, this.#troca + dt / TROCA);

    const titulo = this.#atual?.titulo;
    const base = titulo ? 503 : this.#atual?.semMoldura ? 560 : 609;
    const m = medirLinhas(this.#linhas);
    this.#linhas.forEach(([valor, rotulo], i) => {
      const y = base - (this.#linhas.length - i) * m.passo;
      escrever(g, valor, m.valor, y, { ...VALOR, altura: VALOR.altura * m.escala });
      escrever(g, rotulo, m.rotulo, y, { ...ROTULO, altura: ROTULO.altura * m.escala });
    });
    if (titulo) escrever(g, titulo, 208, 537, TITULO);

    g.save();
    g.translate(QUADRO.x, QUADRO.y);
    if (this.#troca >= 1) {
      this.#quadro(g, this.#atual, dt);
    } else {
      const t = entradaSaida(this.#troca) * (Math.PI / 2);
      const largo = Math.cos(t);
      g.save();
      g.scale(Math.max(0.001, largo), 1);
      this.#quadro(g, this.#anterior, dt);
      g.restore();
      g.save();
      g.translate(LARGURA * largo, 0);
      g.scale(Math.max(0.001, 1 - largo), 1);
      this.#quadro(g, this.#atual, dt);
      g.restore();
    }
    g.restore();
  }

  #quadro(g: CanvasRenderingContext2D, instrumento: Instrumento | null, dt: number): void {
    if (!instrumento) return;
    if (instrumento.semMoldura) {
      instrumento.desenhar(g, dt);
      return;
    }
    // Cantoneiras de metal: aparecem onde o contorno externo é menos redondo que o interno.
    const metal = g.createLinearGradient(0, 0, LARGURA, ALTURA);
    metal.addColorStop(0, 'rgba(170,190,210,.8)');
    metal.addColorStop(0.5, 'rgba(60,72,88,.75)');
    metal.addColorStop(1, 'rgba(150,170,195,.8)');
    g.fillStyle = metal;
    g.beginPath();
    g.roundRect(0, 0, LARGURA, ALTURA, 26);
    g.roundRect(2, 2, LARGURA - 4, ALTURA - 4, 48);
    g.fill('evenodd');
    g.save();
    g.beginPath();
    g.roundRect(2, 2, LARGURA - 4, ALTURA - 4, 48);
    g.fillStyle = 'rgba(70,76,92,.22)';
    g.fill();
    g.clip();
    g.save();
    instrumento.desenhar(g, dt);
    g.restore();
    g.restore();
    g.strokeStyle = 'rgba(238,243,252,.92)';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(2, 2, LARGURA - 4, ALTURA - 4, 48);
    g.stroke();
  }

  #direita(g: CanvasRenderingContext2D, largura: number, dt: number): void {
    const x = largura - DIREITA;
    const { placar } = this;
    const falta = Math.abs(placar.pontos - this.#pontos);
    if (falta > 0) {
      const anda = Math.max(CONTAGEM.minimo * dt, falta * (1 - Math.exp(-CONTAGEM.taxa * dt)));
      this.#pontos = anda >= falta ? placar.pontos : this.#pontos + Math.sign(placar.pontos - this.#pontos) * anda;
      this.#salto = 1;
    }
    this.#salto = aproximar(this.#salto, 0, 6, dt);
    const pontos = String(Math.round(this.#pontos)).padStart(5, '0');
    const ampliado = 1 + this.#salto * 0.08;
    escreverNumero(g, pontos, x, 78 - this.#salto * 2, { ...PONTOS, altura: PONTOS.altura * ampliado, ampliado });

    const acabando = placar.tempo < 20 && placar.tempo % 0.6 < 0.3;
    escreverNumero(g, relogio(placar.tempo), x, 143, {
      ...RELOGIO,
      cor: acabando ? '#ff6a55' : RELOGIO.cor,
    });
    const rx = x - 253;
    const volta = (placar.tempo % 60) / 60;
    // Os mesmos traços duas vezes: por baixo, mais grossos, em fio escuro.
    for (const [cor, engorda] of [[FIO, 4], ['rgba(228,234,246,.9)', 0]] as const) {
      g.strokeStyle = cor;
      g.lineWidth = 3 + engorda;
      g.beginPath();
      g.roundRect(rx, 141, 46, 50, 6);
      g.stroke();
      g.lineWidth = 4 + engorda;
      g.beginPath();
      g.moveTo(rx + 23 - Math.sin(volta * TAU) * 17, 166 - Math.cos(volta * TAU) * 17);
      g.lineTo(rx + 23, 166);
      g.lineTo(rx + 31, 177);
      g.stroke();
    }

    if (this.#vida) this.#cunha(g, x, dt);
    this.#cabecas(g, x, dt);
  }

  #cunha(g: CanvasRenderingContext2D, x: number, dt: number): void {
    if (this.placar.vida < this.#vidaMostrada - 0.01) this.#dor = 1;
    this.#vidaMostrada = aproximar(this.#vidaMostrada, this.placar.vida, 6, dt);
    this.#dor = aproximar(this.#dor, 0, 2.5, dt);
    const l = 240;
    const x0 = x - l;
    const topo = 208;
    const embaixo = (t: number) => topo + 20 + 34 * t;
    const v = limitar(this.#vidaMostrada, 0, 1);
    g.beginPath();
    g.moveTo(x0, topo);
    g.lineTo(x, topo);
    g.lineTo(x, embaixo(1));
    g.lineTo(x0, embaixo(0));
    g.closePath();
    g.fillStyle = 'rgba(40,42,40,.72)';
    g.fill();
    g.beginPath();
    g.moveTo(x0, topo);
    g.lineTo(x0 + l * v, topo);
    g.lineTo(x0 + l * v, embaixo(v));
    g.lineTo(x0, embaixo(0));
    g.closePath();
    g.fillStyle = this.#dor > 0.15 ? '#ff7a4a' : VERDE;
    g.fill();
    g.beginPath();
    g.moveTo(x0, topo);
    g.lineTo(x, topo);
    g.lineTo(x, embaixo(1));
    g.lineTo(x0, embaixo(0));
    g.closePath();
    g.strokeStyle = 'rgba(250,255,225,.95)';
    g.lineWidth = 3;
    g.stroke();

    const bate = 1 + Math.max(0, Math.sin(performance.now() / (v < 0.3 ? 90 : 260))) * 0.08 + this.#dor * 0.3;
    g.save();
    g.translate(x - 25, 233);
    g.scale(bate, bate);
    g.fillStyle = '#d81a0c';
    g.beginPath();
    g.moveTo(0, 17);
    g.bezierCurveTo(-24, -2, -16, -20, 0, -9);
    g.bezierCurveTo(16, -20, 24, -2, 0, 17);
    g.fill();
    g.restore();
  }

  #cabecas(g: CanvasRenderingContext2D, x: number, dt: number): void {
    if (this.#cabecasVisiveis === 0 || !this.#cabeca) return;
    const some = this.#cabecasVisiveis < 0;
    const nivel = limitar(Math.abs(this.#cabecasVisiveis) + (some ? -dt : dt) * 3, 0, 1);
    this.#cabecasVisiveis = some ? -nivel : nivel;
    const ordem: IdPersonagem[] = ['milo', 'dutch', 'ray', 'buck'];
    const lado = 184;
    const alfa = g.globalAlpha;
    g.globalAlpha = alfa * nivel;
    ordem.forEach((id, i) => {
      const cx = x - 72 - this.recuoDasCabecas + (1 - saidaCubica(nivel)) * 160;
      const cy = 395 + i * 178;
      const imagem = this.retratos[id];
      if (imagem) g.drawImage(imagem, cx - lado / 2, cy - lado / 2, lado, lado);
      else {
        escrever(g, PERSONAGENS[id].nome, cx, cy - 12, { altura: 24, cor: CLARO, alinhar: 'centro' });
      }
      if (id !== this.#cabeca) return;
      g.strokeStyle = '#e4f25a';
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(cx - 80, cy - 86, 160, 172, 18);
      g.stroke();
    });
    g.globalAlpha = alfa;
  }

  #centro(g: CanvasRenderingContext2D, largura: number, dt: number): void {
    const b = this.#bonus;
    b.tempo += dt;
    if (b.tempo < DURACAO_DO_BONUS) {
      const cresce = b.tempo < 0.12 ? 0.4 + 0.75 * (b.tempo / 0.12) : 1 + 0.15 * Math.exp(-(b.tempo - 0.12) * 14);
      const alfa = g.globalAlpha;
      const vaga = vagaDoBonus(largura, this.#cabecasVisiveis > 0);
      const cabe = (texto: string, altura: number) => Math.min(1, vaga.largura / (larguraDoTexto(texto, altura) * 1.08));
      g.save();
      g.globalAlpha = alfa * limitar((DURACAO_DO_BONUS - b.tempo) / 0.2, 0, 1);
      g.translate(vaga.x, 560);
      g.scale(cresce, cresce);
      escrever(g, 'BONUS', 0, -30, {
        altura: 56 * cabe('BONUS', 56),
        cor: '#fbffe6',
        alinhar: 'centro',
        brilho: LUZ_AMARELA,
        fio: 'rgba(60,70,0,.85)',
        peso: 1.35,
        ampliado: cresce,
      });
      if (b.detalhe) {
        const altura = 27 * cabe(b.detalhe, 27);
        escrever(g, b.detalhe, 0, 46, { altura, cor: '#fbffe6', alinhar: 'centro', fio: FIO, ampliado: cresce });
      }
      g.restore();
    }
    const v = this.#aviso;
    v.tempo += dt;
    if (v.tempo < v.duracao) {
      const alfa = g.globalAlpha;
      const vaga = vagaDoAviso(largura);
      g.globalAlpha = alfa * limitar(Math.min(v.tempo / 0.08, (v.duracao - v.tempo) / 0.2), 0, 1);
      escrever(g, v.texto, vaga.x, 104, {
        altura: 58 * Math.min(1, vaga.largura / (larguraDoTexto(v.texto, 58) * 1.08)),
        cor: '#ffffff',
        tipo: 'vazada',
        alinhar: 'centro',
        brilho: 'rgba(120,150,255,.8)',
        fio: FIO,
        peso: 1.4,
      });
      g.globalAlpha = alfa;
    }
  }
}
