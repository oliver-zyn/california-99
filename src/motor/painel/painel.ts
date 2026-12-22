import type { IdPersonagem } from '../tipos';
import { PERSONAGENS } from '../tipos';
import { TAU, aproximar, entradaSaida, limitar, saidaCubica } from '../contas';
import { relogio, type Placar } from '../placar';
import { escrever, escreverNumero } from './fonte';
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
  /** `BONUS` em letra grande. `detalhe` é a linha pequena embaixo, como `360 +500`. */
  bonus(detalhe?: string): void;
  /** Aviso curto no centro, como `GO!`. */
  aviso(texto: string, segundos?: number): void;
  /** Mostra a cunha com o coração. */
  vida(visivel: boolean): void;
  /** Mostra as quatro cabeças, com moldura na atual. `null` esconde. */
  cabecas(atual: IdPersonagem | null): void;
}

export const PAINEL_NULO: Painel = {
  linhas() {},
  instrumento() {},
  localizar() {},
  bonus() {},
  aviso() {},
  vida() {},
  cabecas() {},
};

const CLARO = '#f1f4fb';
const LUZ_AMARELA = 'rgba(214,240,60,.85)';
const VERDE = '#cfe34a';
const TROCA = 0.55;

/** Medidas tiradas do quadro 4:3 de 1440 × 1080 do clipe. */
export const CUBO = { x: 82, y: 74, lado: 259 };
const QUADRO = { x: 82, y: 603 };
const DIREITA = 102;

export class PainelJogo implements Painel {
  /** Retratos das quatro cabeças, prontos depois do carregamento. */
  retratos: Partial<Record<IdPersonagem, CanvasImageSource>> = {};
  visivel = false;
  /** Unidades livres na direita, para as cabeças não cobrirem o player de música. */
  recuoDasCabecas = 0;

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
  #pontos = 0;
  #salto = 0;
  #cabeca: IdPersonagem | null = null;
  #cabecasVisiveis = 0;
  #entrada = 0;

  constructor(
    readonly tela: HTMLCanvasElement,
    private readonly placar: Placar,
  ) {
    this.#g = tela.getContext('2d')!;
  }

  zerar(): void {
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

  aviso(texto: string, segundos = 1.4): void {
    this.#aviso = { texto, tempo: 0, duracao: segundos };
  }

  vida(visivel: boolean): void {
    this.#vida = visivel;
  }

  cabecas(atual: IdPersonagem | null): void {
    if (atual) this.#cabeca = atual;
    this.#cabecasVisiveis = atual ? Math.max(this.#cabecasVisiveis, 0.001) : -Math.abs(this.#cabecasVisiveis);
  }

  desenhar(dt: number): void {
    const { width: l, height: a } = this.tela;
    const g = this.#g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, l, a);
    if (!this.visivel) return;
    const u = a / 1080;
    const largura = l / u;
    this.#entrada = Math.min(1, this.#entrada + dt / 0.5);
    const entrou = saidaCubica(this.#entrada);
    g.scale(u, u);
    g.globalAlpha = entrou;

    this.#esquerda(g, dt);
    this.#direita(g, largura, dt);
    this.#centro(g, largura, dt);
    g.globalAlpha = 1;
  }

  #esquerda(g: CanvasRenderingContext2D, dt: number): void {
    if (this.#fila && (this.#fila.quando -= dt) <= 0) this.instrumento(this.#fila.instrumento);
    this.#troca = Math.min(1, this.#troca + dt / TROCA);

    const titulo = this.#atual?.titulo;
    const base = titulo ? 503 : this.#atual?.semMoldura ? 560 : 609;
    this.#linhas.forEach(([valor, rotulo], i) => {
      const y = base - (this.#linhas.length - i) * 46;
      escrever(g, valor, 182, y, { altura: 26, cor: CLARO, alinhar: 'direita', relevo: 'rgba(0,0,0,.6)' });
      escrever(g, rotulo, 203, y, { altura: 26, cor: '#e4e8f2', tipo: 'contorno', relevo: 'rgba(0,0,0,.45)' });
    });
    if (titulo) {
      escrever(g, titulo, 208, 537, { altura: 46, cor: CLARO, tipo: 'contorno', alinhar: 'centro', peso: 1.35 });
    }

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
    if (this.#pontos !== placar.pontos) {
      const falta = placar.pontos - this.#pontos;
      const passo = Math.max(1, Math.ceil(Math.abs(falta) * Math.min(1, dt * 7)));
      this.#pontos += Math.sign(falta) * Math.min(Math.abs(falta), passo);
      this.#salto = 1;
    }
    this.#salto = aproximar(this.#salto, 0, 6, dt);
    const pontos = String(this.#pontos).padStart(5, '0');
    escreverNumero(g, pontos, x, 78 - this.#salto * 2, {
      altura: 50 + this.#salto * 4,
      cor: '#fdfff0',
      brilho: LUZ_AMARELA,
      relevo: 'rgba(40,50,0,.8)',
      peso: 1.4,
    });

    const acabando = placar.tempo < 20 && placar.tempo % 0.6 < 0.3;
    escreverNumero(g, relogio(placar.tempo), x, 143, {
      altura: 45,
      cor: acabando ? '#ff6a55' : '#d4d8e0',
      tipo: 'vazada',
      relevo: 'rgba(0,0,0,.7)',
      peso: 1.4,
    });
    const rx = x - 253;
    g.strokeStyle = 'rgba(228,234,246,.9)';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(rx, 141, 46, 50, 6);
    g.stroke();
    const volta = (placar.tempo % 60) / 60;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(rx + 23 - Math.sin(volta * TAU) * 17, 166 - Math.cos(volta * TAU) * 17);
    g.lineTo(rx + 23, 166);
    g.lineTo(rx + 31, 177);
    g.stroke();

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
    const lado = 148;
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
    if (b.tempo < 1.7) {
      const cresce = b.tempo < 0.16 ? 0.4 + 0.75 * (b.tempo / 0.16) : 1 + 0.15 * Math.exp(-(b.tempo - 0.16) * 14);
      const alfa = g.globalAlpha;
      g.save();
      g.globalAlpha = alfa * limitar((1.7 - b.tempo) / 0.35, 0, 1);
      g.translate(Math.max(largura * 0.5 - 130, 590), 560);
      g.scale(cresce, cresce);
      escrever(g, 'BONUS', 0, -30, {
        altura: 60,
        cor: '#fbffe6',
        alinhar: 'centro',
        brilho: LUZ_AMARELA,
        relevo: 'rgba(60,70,0,.9)',
        peso: 1.35,
      });
      if (b.detalhe) {
        escrever(g, b.detalhe, 0, 50, { altura: 27, cor: '#fbffe6', alinhar: 'centro', relevo: 'rgba(0,0,0,.7)' });
      }
      g.restore();
    }
    const v = this.#aviso;
    v.tempo += dt;
    if (v.tempo < v.duracao) {
      const alfa = g.globalAlpha;
      g.globalAlpha = alfa * limitar(Math.min(v.tempo / 0.12, (v.duracao - v.tempo) / 0.3), 0, 1);
      escrever(g, v.texto, largura / 2, 300, {
        altura: 70,
        cor: '#ffffff',
        tipo: 'vazada',
        alinhar: 'centro',
        brilho: 'rgba(120,150,255,.8)',
        relevo: 'rgba(0,0,30,.7)',
        peso: 1.4,
      });
      g.globalAlpha = alfa;
    }
  }
}

