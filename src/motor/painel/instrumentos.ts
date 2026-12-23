import { noMapa, relevoDaCalifornia } from '../california';
import { TAU, entradaSaida, giroCurto, limitar, misturar } from '../contas';
import { escrever, SOMBRA, SOMBRA_LEVE } from './fonte';

/** Tamanho do quadro vertical, em unidades do painel (a tela tem 1080 de altura). */
export const LARGURA = 262;
export const ALTURA = 412;

const CLARO = '#f1f4fb';
const AMARELO = '#d9ff1f';
const VALOR = '#f6f8c4';

/**
 * O que aparece no quadro vertical do painel. A fase cria um, põe em `painel.instrumento(...)`
 * e atualiza os campos públicos a cada passo. `desenhar` recebe o contexto com a origem no canto
 * do quadro, em unidades do painel.
 */
export interface Instrumento {
  /** Título grande em cima do quadro, como `RICHTER` ou `DEPTH`. */
  titulo?: string;
  /** A esfera flutua sem o quadro em volta. */
  semMoldura?: boolean;
  desenhar(g: CanvasRenderingContext2D, dt: number): void;
  /** O motor chama logo antes de cada passo da fase: guarde os campos que o desenho mistura. */
  guardar?(): void;
  /** Põe nos campos o ponto entre o passo anterior e o atual e devolve quem os traz de volta. */
  entre?(alfa: number): () => void;
}

/** Medidor em que o motor mistura, entre dois passos, os campos numéricos de `misturados`. */
abstract class Medidor implements Instrumento {
  protected abstract readonly misturados: readonly string[];
  #antes: Record<string, number> = {};

  abstract desenhar(g: CanvasRenderingContext2D, dt: number): void;

  protected diferenca(antes: number, agora: number): number {
    return agora - antes;
  }

  #ler(): Record<string, number> {
    return Object.fromEntries(this.misturados.map(campo => [campo, this[campo as keyof this] as number]));
  }

  guardar(): void {
    this.#antes = this.#ler();
  }

  entre(alfa: number): () => void {
    const agora = this.#ler();
    for (const [campo, antes] of Object.entries(this.#antes)) {
      Object.assign(this, { [campo]: agora[campo]! - this.diferenca(antes, agora[campo]!) * (1 - alfa) });
    }
    return () => Object.assign(this, agora);
  }
}

function caixa(g: CanvasRenderingContext2D, x: number, y: number, l: number, a: number, raio: number): void {
  g.beginPath();
  g.roundRect(x, y, l, a, raio);
}

function casaDeNumero(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  l: number,
  rotulo: string,
  valor: string,
): void {
  escrever(g, rotulo, x + l / 2, y - 26, { altura: 17, cor: CLARO, alinhar: 'centro', peso: 1.1, sombra: SOMBRA });
  g.strokeStyle = CLARO;
  g.lineWidth = 2.5;
  caixa(g, x, y, l, 84, 13);
  g.stroke();
  escrever(g, valor, x + l / 2, y + (valor.length > 2 ? 28 : 25), {
    altura: valor.length > 2 ? 28 : 35,
    cor: VALOR,
    alinhar: 'centro',
    relevo: 'rgba(0,0,0,.65)',
    brilho: 'rgba(230,240,140,.45)',
    sombra: SOMBRA,
  });
}

/** Mapa da Califórnia em malha, com o alvo amarelo que se aproxima do lugar da fase. */
export class Mapa implements Instrumento {
  titulo = 'LOCATION';
  /** De 0 (estado inteiro) a 1 (em cima do lugar). */
  avanco = 0;

  static #grade: Float32Array | null = null;
  static readonly #colunas = 74;
  static readonly #linhas = 92;
  readonly #alvo: [number, number];
  #tempo = 0;

  constructor(longitude: number, latitude: number) {
    this.#alvo = noMapa(longitude, latitude);
  }

  /** O relevo custa alguns milissegundos: o motor chama isto no carregamento. */
  static preparar(): void {
    if (Mapa.#grade) return;
    const { colunas, linhas } = Mapa.#medidas;
    const grade = new Float32Array(colunas * linhas);
    for (let j = 0; j < linhas; j++) {
      for (let i = 0; i < colunas; i++) grade[j * colunas + i] = relevoDaCalifornia(...Mapa.#ponto(i, j));
    }
    Mapa.#grade = grade;
  }

  static get #medidas() {
    return { colunas: Mapa.#colunas, linhas: Mapa.#linhas };
  }

  static #ponto(i: number, j: number): [number, number] {
    return [(i / (Mapa.#colunas - 1)) * 2 - 1, 1.05 - (j / (Mapa.#linhas - 1)) * 2.1];
  }

  desenhar(g: CanvasRenderingContext2D, dt: number): void {
    Mapa.preparar();
    this.#tempo += dt;
    this.avanco = Math.min(1, this.avanco + dt / 3.4);
    const t = entradaSaida(this.avanco);
    const zoom = 150 * Math.exp(t * 2.35);
    const inclinar = misturar(0.12, 0.95, t);
    const giro = misturar(-0.16, 0.28, t);
    const [ax, ay] = this.#alvo;
    const foco = limitar(t * 1.6, 0, 1);
    const cx = ax * foco;
    const cy = ay * foco;
    const altoAlvo = relevoDaCalifornia(ax, ay);
    const alturaMalha = 0.2 + t * 0.12;

    const projetar = (x: number, y: number, h: number): [number, number] => {
      const dx = x - cx;
      const dy = y - cy;
      const rx = dx * Math.cos(giro) - dy * Math.sin(giro);
      const ry = dx * Math.sin(giro) + dy * Math.cos(giro);
      const fundo = 1 + ry * Math.sin(inclinar) * 1.1;
      const escala = zoom / Math.max(0.35, fundo);
      return [
        LARGURA / 2 + rx * escala,
        ALTURA * misturar(0.5, 0.42, t) - (ry * Math.cos(inclinar) + h * alturaMalha * Math.sin(inclinar)) * escala,
      ];
    };

    const { colunas, linhas } = Mapa.#medidas;
    const grade = Mapa.#grade!;
    g.lineJoin = 'round';
    g.lineWidth = 0.6 + t * 2.6;
    g.strokeStyle = '#0c0d10';
    // Cada ponto serve a quatro quadrados: projeta uma vez só.
    const px = new Float32Array(grade.length);
    const py = new Float32Array(grade.length);
    for (let j = 0, k = 0; j < linhas; j++) {
      for (let i = 0; i < colunas; i++, k++) {
        if (grade[k]! > 0) [px[k], py[k]] = projetar(...Mapa.#ponto(i, j), grade[k]!);
      }
    }
    const tons = 24;
    // São milhares de quadrados: os do mesmo tom vão num traçado só. De longe, o mapa todo de uma vez;
    // de perto, fileira por fileira, do fundo para cá, porque a serra da frente cobre a de trás.
    const porFileira = zoom >= 460;
    let porTom: number[][] = [];
    const pintar = () => {
      porTom.forEach((quadrados, tom) => {
        const v = Math.round((tom / tons) * 245);
        g.fillStyle = `rgb(${v},${v},${Math.min(255, v + 4)})`;
        g.beginPath();
        for (const k of quadrados) {
          g.moveTo(px[k]!, py[k]!);
          g.lineTo(px[k + 1]!, py[k + 1]!);
          g.lineTo(px[k + colunas + 1]!, py[k + colunas + 1]!);
          g.lineTo(px[k + colunas]!, py[k + colunas]!);
        }
        g.fill();
      });
      // Cada quadrado risca o lado de cima e o da esquerda; os outros dois, só quando não há vizinho que risque.
      const tem = new Set(porTom.flat());
      g.beginPath();
      for (const k of tem) {
        const abaixo = k + colunas;
        g.moveTo(px[k + 1]!, py[k + 1]!);
        g.lineTo(px[k]!, py[k]!);
        g.lineTo(px[abaixo]!, py[abaixo]!);
        if (!tem.has(abaixo)) g.lineTo(px[abaixo + 1]!, py[abaixo + 1]!);
        if (!tem.has(k + 1)) {
          g.moveTo(px[k + 1]!, py[k + 1]!);
          g.lineTo(px[abaixo + 1]!, py[abaixo + 1]!);
        }
      }
      g.stroke();
      porTom = [];
    };
    for (let j = 0; j < linhas - 1; j++) {
      for (let i = 0; i < colunas - 1; i++) {
        const k = j * colunas + i;
        const [a, b, c, d] = [grade[k]!, grade[k + 1]!, grade[k + colunas + 1]!, grade[k + colunas]!];
        if (a <= 0 || b <= 0 || c <= 0 || d <= 0) continue;
        if (px[k]! < -60 || px[k]! > LARGURA + 60 || py[k]! < -60 || py[k]! > ALTURA + 60) continue;
        const tom = Math.round(limitar(0.78 + (a - b) * 2.8 + (d - a) * 1.4, 0.25, 1) * tons);
        (porTom[tom] ??= []).push(k);
      }
      if (porFileira && porTom.length) pintar();
    }
    if (porTom.length) pintar();

    const [mx, my] = projetar(ax, ay, altoAlvo);
    const raio = misturar(6, 82, t ** 1.6) * (1 + Math.sin(this.#tempo * 9) * 0.05);
    g.strokeStyle = AMARELO;
    g.fillStyle = AMARELO;
    g.shadowColor = 'rgba(217,255,31,.6)';
    g.shadowBlur = 6;
    g.lineWidth = Math.max(2, raio * 0.15);
    g.beginPath();
    g.arc(mx, my, raio, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(mx, my, Math.max(1.6, raio * 0.4), 0, TAU);
    g.fill();
    g.shadowBlur = 0;
  }
}

/** Malha do relevo à frente, com régua de altura, ângulo e velocidade. Usada na neve e na ponte. */
export class Malha extends Medidor {
  protected readonly misturados: readonly string[] = ['nivel'];
  angulo = 0;
  velocidade = 0;
  /** Marca amarela da régua, de 0 (embaixo) a 1. */
  nivel = 0.5;
  /** Altura do olho e direção de quem olha. */
  olho = { x: 0, y: 0, z: 0, rumo: 0 };
  /** Metros entre as linhas. */
  espaco = 6;

  constructor(private readonly altura: (x: number, z: number) => number) {
    super();
  }

  desenhar(g: CanvasRenderingContext2D): void {
    const x0 = 33;
    const y0 = 20;
    const l = 202;
    const a = 236;

    g.save();
    g.beginPath();
    g.rect(x0, y0, l, a);
    g.clip();
    const { x, y, z, rumo } = this.olho;
    const seno = Math.sin(rumo);
    const cosseno = Math.cos(rumo);
    const colunas = 11;
    const linhas = 12;
    const pontos: ([number, number] | null)[] = [];
    for (let j = 0; j < linhas; j++) {
      for (let i = 0; i < colunas; i++) {
        const lado = (i - (colunas - 1) / 2) * this.espaco;
        const frente = 3 + j * this.espaco;
        const px = x + seno * frente - cosseno * lado;
        const pz = z + cosseno * frente + seno * lado;
        const h = this.altura(px, pz) - (y + 5);
        const f = 190 / (frente + 2);
        pontos.push([x0 + l / 2 - lado * f * -1, y0 + a * 0.4 - h * f * 0.9]);
      }
    }
    g.strokeStyle = CLARO;
    g.lineWidth = 1.7;
    g.beginPath();
    for (let j = 0; j < linhas; j++) {
      for (let i = 0; i < colunas; i++) {
        const p = pontos[j * colunas + i]!;
        if (i + 1 < colunas) {
          const q = pontos[j * colunas + i + 1]!;
          g.moveTo(...p);
          g.lineTo(...q);
        }
        if (j + 1 < linhas) {
          const q = pontos[(j + 1) * colunas + i]!;
          g.moveTo(...p);
          g.lineTo(...q);
        }
      }
    }
    g.stroke();
    g.restore();

    g.strokeStyle = CLARO;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0, y0 + a);
    for (let i = 0; i <= 20; i++) {
      const yy = y0 + (a * i) / 20;
      g.moveTo(x0, yy);
      g.lineTo(x0 + (i % 5 === 0 ? 16 : 9), yy);
    }
    g.stroke();
    g.fillStyle = AMARELO;
    g.fillRect(x0 + 2, y0 + a * (1 - limitar(this.nivel, 0, 1)) - 2, 30, 4);

    casaDeNumero(g, 39, 302, 82, 'ANGLE', String(Math.round(this.angulo)));
    casaDeNumero(g, 138, 302, 82, 'SPEED', String(Math.round(this.velocidade)));
  }
}

export interface Contato {
  /** Metros para a direita e para a frente de quem está no centro. */
  x: number;
  z: number;
  raio: number;
  /** `pessoa` é um ponto cheio; `obstaculo`, um contorno. */
  tipo?: 'pessoa' | 'obstaculo';
}

const GRAU = Math.PI / 180;
/** Metros que um ponto do radar anda no máximo em um passo, contando o giro de quem olha. */
const MAIOR_PASSO_NO_RADAR = 2;

type Ponto = Contato | readonly number[];
type Lista = readonly (Ponto | readonly Ponto[])[];

const ehPonto = (v: Lista[number]): v is Ponto => !Array.isArray(v) || typeof v[0] === 'number';
const numero = (antes: number, agora: number, alfa: number) =>
  Math.abs(agora - antes) > MAIOR_PASSO_NO_RADAR ? agora : misturar(antes, agora, alfa);

/** Pares de direita e frente do ponto, vistos depois de girar a bússola: `s` e `c` são o seno e o cosseno do giro. */
function lugares(ponto: Ponto, s: number, c: number): number[] {
  const v = 'x' in ponto ? [ponto.x, ponto.z] : [...ponto];
  for (let i = 0; i + 1 < v.length; i += 2) {
    const [x, z] = [v[i]!, v[i + 1]!];
    v[i] = x * c - z * s;
    v[i + 1] = z * c + x * s;
  }
  return v;
}

const copiar = (l: Lista): Lista => l.map(v => (ehPonto(v) ? ('x' in v ? { ...v } : [...v]) : (copiar(v) as Ponto[])));

const ladrilho = (v: number) => Math.floor(v / MAIOR_PASSO_NO_RADAR);
const chave = (i: number, j: number) => i * 4096 + j;

/**
 * Para cada ponto de agora, qual era o dele antes (-1 se acabou de entrar) e quanto os pares ficaram longe, somados.
 * São centenas de paredes, e a conta cai toda em um quadro: cada ponto só é comparado com os dos ladrilhos em volta.
 */
function parear(antes: readonly Ponto[], agora: readonly Ponto[], giro: number): { par: number[]; erro: number } {
  const [s, c] = [Math.sin(giro), Math.cos(giro)];
  const de = antes.map(p => lugares(p, s, c));
  const ladrilhos = new Map<number, number[]>();
  de.forEach((p, k) => {
    const onde = chave(ladrilho(p[0]!), ladrilho(p[1]!));
    const nele = ladrilhos.get(onde);
    if (nele) nele.push(k);
    else ladrilhos.set(onde, [k]);
  });
  const menor = new Float64Array(antes.length).fill(Infinity);
  const candidatos = agora.map(b => {
    const q = lugares(b, 0, 1);
    const [i, j] = [ladrilho(q[0]!), ladrilho(q[1]!)];
    const achados: { k: number; d: number }[] = [];
    for (let n = 0; n < 9; n++) {
      for (const k of ladrilhos.get(chave(i - 1 + (n % 3), j - 1 + Math.floor(n / 3))) ?? []) {
        const p = de[k]!;
        if (p.length !== q.length) continue;
        let d = 0;
        for (let m = 0; m < q.length && d < MAIOR_PASSO_NO_RADAR; m++) d = Math.max(d, Math.abs(p[m]! - q[m]!));
        if (d >= MAIOR_PASSO_NO_RADAR) continue;
        const a = antes[k]!;
        if ('x' in a !== 'x' in b || ('x' in a && 'x' in b && (a.tipo !== b.tipo || a.raio !== b.raio))) continue;
        achados.push({ k, d });
        menor[k] = Math.min(menor[k]!, d);
      }
    }
    return achados;
  });
  const usados = new Set<number>();
  let erro = 0;
  const par = candidatos.map(achados => {
    let melhor = -1;
    let perto = MAIOR_PASSO_NO_RADAR;
    for (const { k, d } of achados) {
      // Só se ninguém está mais perto dele: quem entra ao lado de outro não toma o lugar do vizinho.
      if (d < perto && d <= menor[k]! + 1e-9 && !usados.has(k)) [melhor, perto] = [k, d];
    }
    usados.add(melhor);
    erro += perto;
    return melhor;
  });
  return { par, erro };
}

/**
 * Onde estava cada item da lista de agora. A fase refaz a lista com quem está no alcance, e o lugar nela não diz
 * quem é quem: formam par os mais próximos. Numa curva fechada o vizinho chega mais perto que o próprio ponto, por
 * isso o giro da bússola é descontado; há radar que não gira com ela, e vale a conta que casa melhor.
 */
function casar(antes: Lista, agora: Lista, giro: number): (Lista[number] | undefined)[] {
  if (!agora.every(ehPonto)) {
    return agora.map((v, i) => {
      const linha = antes[i];
      return linha && !ehPonto(v) && !ehPonto(linha) ? (casar(linha, v, giro) as Ponto[]) : undefined;
    });
  }
  const pontos = antes.filter(ehPonto);
  let melhor = parear(pontos, agora, giro);
  if (Math.abs(giro) > 1e-3) {
    const parado = parear(pontos, agora, 0);
    if (parado.erro < melhor.erro) melhor = parado;
  }
  return melhor.par.map(k => pontos[k]);
}

function lista(antes: readonly (Lista[number] | undefined)[], agora: Lista, alfa: number): Lista {
  return agora.map((b, i) => {
    const a = antes[i];
    if (!a) return b;
    if (!ehPonto(b)) return lista(a as Ponto[], b, alfa) as Ponto[];
    if ('x' in b) return { ...b, x: misturar((a as Contato).x, b.x, alfa), z: misturar((a as Contato).z, b.z, alfa) };
    return b.map((v, n) => misturar((a as readonly number[])[n]!, v, alfa));
  });
}

/** Radar redondo com bússola em cima. */
export class Radar implements Instrumento {
  /** Rumo em graus: 0 é norte. */
  rumo = 0;
  contatos: readonly Contato[] = [];
  /** Metros do centro à borda. */
  alcance = 40;
  #tempo = 0;
  /** Números e listas de pontos, inclusive os que a fase acrescenta, como paredes e trilhos: andam juntos. */
  #antes: Record<string, unknown> = {};
  #casado = false;

  guardar(): void {
    // Cópia: a fase pode refazer a mesma lista no lugar.
    this.#antes = {};
    for (const [campo, v] of Object.entries(this)) {
      if (typeof v === 'number') this.#antes[campo] = v;
      else if (Array.isArray(v)) this.#antes[campo] = copiar(v as Lista);
    }
    this.#casado = false;
  }

  entre(alfa: number): () => void {
    const agora = { ...this };
    const antes = this.#antes;
    const giro = typeof antes['rumo'] === 'number' ? giroCurto(antes['rumo'] * GRAU, agora.rumo * GRAU) : 0;
    for (const [campo, valor] of Object.entries(agora)) {
      const de = antes[campo];
      if (typeof valor === 'number' && typeof de === 'number') Object.assign(this, { [campo]: numero(de, valor, alfa) });
      else if (Array.isArray(valor) && Array.isArray(de)) {
        if (!this.#casado) antes[campo] = casar(de as Lista, valor as Lista, giro);
        Object.assign(this, { [campo]: lista(antes[campo] as Lista, valor as Lista, alfa) });
      }
    }
    this.#casado = true;
    this.rumo = agora.rumo - (giro / GRAU) * (1 - alfa);
    return () => Object.assign(this, agora);
  }

  desenhar(g: CanvasRenderingContext2D, dt: number): void {
    this.#tempo += dt;
    g.fillStyle = 'rgba(8,10,14,.5)';
    caixa(g, 28, 28, LARGURA - 56, 82, 6);
    g.fill();
    g.strokeStyle = 'rgba(241,244,251,.5)';
    g.lineWidth = 1.5;
    g.stroke();
    g.save();
    g.clip();
    const pontosCardeais = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let grau = -90; grau <= 90; grau += 9) {
      const absoluto = Math.round((this.rumo + grau) / 9) * 9;
      const x = LARGURA / 2 + (absoluto - this.rumo) * 2.1;
      const longo = absoluto % 45 === 0;
      g.fillStyle = CLARO;
      g.fillRect(x - 1, 40, 2.5, longo ? 24 : 14);
      if (!longo) continue;
      const nome = pontosCardeais[(((absoluto / 45) % 8) + 8) % 8]!;
      escrever(g, nome, x, 72, { altura: 27, cor: CLARO, alinhar: 'centro', relevo: '#000', sombra: SOMBRA });
    }
    g.restore();
    g.fillStyle = '#e0301e';
    g.fillRect(LARGURA / 2 - 2, 32, 4, 20);

    const cx = LARGURA / 2;
    const cy = 262;
    const raio = 108;
    g.save();
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.fillStyle = 'rgba(6,10,6,.42)';
    g.fill();
    g.clip();
    g.strokeStyle = 'rgba(200,225,170,.35)';
    g.lineWidth = 1.2;
    for (let i = 1; i < 5; i++) {
      g.beginPath();
      g.arc(cx, cy, (raio * i) / 5, 0, TAU);
      g.stroke();
    }
    const escala = raio / this.alcance;
    for (const contato of this.contatos) {
      const x = cx + contato.x * escala;
      const y = cy - contato.z * escala;
      const r = Math.max(4, contato.raio * escala);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      if (contato.tipo === 'pessoa') {
        g.fillStyle = CLARO;
        g.fill();
      } else {
        g.strokeStyle = '#e8ecd2';
        g.lineWidth = 1.8;
        g.stroke();
        g.beginPath();
        for (let k = 0; k < 3; k++) {
          const ang = (k * TAU) / 6;
          g.moveTo(x - Math.cos(ang) * r, y - Math.sin(ang) * r);
          g.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
        }
        g.lineWidth = 0.9;
        g.stroke();
      }
    }
    const varredura = (this.#tempo * 0.55) % 1;
    g.strokeStyle = `rgba(217,255,31,${0.5 * (1 - varredura)})`;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, raio * varredura, 0, TAU);
    g.stroke();
    g.restore();
    g.strokeStyle = AMARELO;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.moveTo(cx - raio * 0.71, cy - raio * 0.71);
    g.lineTo(cx, cy);
    g.lineTo(cx + raio * 0.71, cy - raio * 0.71);
    g.stroke();
    g.fillStyle = AMARELO;
    g.beginPath();
    g.arc(cx, cy, 13, 0, TAU);
    g.fill();
  }
}

/** Oxigênio que resta (vermelho) e profundidade (amarelo), em duas cunhas. */
export class Oxigenio extends Medidor {
  protected readonly misturados: readonly string[] = ['oxigenio', 'profundidade'];
  /** De 0 a 1. */
  oxigenio = 1;
  profundidade = 0;
  #tempo = 0;

  desenhar(g: CanvasRenderingContext2D, dt: number): void {
    this.#tempo += dt;
    escrever(g, 'OXYGEN', 36, 16, { altura: 21, cor: CLARO, relevo: 'rgba(0,0,0,.6)', sombra: SOMBRA });
    escrever(g, 'DEPTH', LARGURA - 34, ALTURA - 36, {
      altura: 21,
      cor: CLARO,
      relevo: 'rgba(0,0,0,.6)',
      sombra: SOMBRA,
      alinhar: 'direita',
    });
    const topo = 50;
    const base = ALTURA - 50;
    const cunha = (
      pontos: [number, number][],
      nivel: number,
      cor: string,
      fraca: string,
    ) => {
      g.save();
      g.beginPath();
      pontos.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = 'rgba(235,240,250,.16)';
      g.fill();
      g.strokeStyle = CLARO;
      g.lineWidth = 2;
      g.stroke();
      g.clip();
      const y = misturar(base, topo, limitar(nivel, 0, 1));
      const tinta = g.createLinearGradient(0, y, 0, base);
      tinta.addColorStop(0, fraca);
      tinta.addColorStop(0.25, cor);
      tinta.addColorStop(1, cor);
      g.fillStyle = tinta;
      g.fillRect(0, y, LARGURA, base - y);
      g.restore();
    };
    cunha([[44, topo], [150, topo], [66, base], [44, base]], this.oxigenio, '#c23a34', 'rgba(194,58,52,.25)');
    cunha([[206, topo], [222, topo], [222, base], [112, base]], this.profundidade, '#cfe04a', 'rgba(207,224,74,.3)');
    g.strokeStyle = CLARO;
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i <= 22; i++) {
      const y = misturar(topo + 4, base - 4, i / 22);
      const x1 = misturar(150, 66, (y - topo) / (base - topo));
      const x2 = misturar(206, 112, (y - topo) / (base - topo));
      const s = i % 4 === 0 ? 17 : 9;
      g.moveTo(x1, y);
      g.lineTo(x1 + s, y);
      g.moveTo(x2, y);
      g.lineTo(x2 - s, y);
    }
    g.stroke();
    const alerta = this.oxigenio < 0.25 && this.#tempo % 0.5 < 0.25;
    g.fillStyle = alerta ? '#ff4d3d' : 'rgba(180,220,90,.55)';
    g.fillRect(52, topo + 10, 26, 28);
    g.strokeRect(52, topo + 10, 26, 28);
  }
}

/** Velocímetro em leque com MPH e giro do motor. */
export class Velocimetro extends Medidor {
  protected readonly misturados: readonly string[] = ['velocidade', 'giro'];
  velocidade = 0;
  giro = 0;
  maximo = 160;

  desenhar(g: CanvasRenderingContext2D): void {
    const cx = 196;
    const cy = 218;
    const raio = 146;
    const angulo = (v: number) => Math.PI + (limitar(v / this.maximo, 0, 1.03) * 1.62);
    const leque = g.createConicGradient(Math.PI, cx, cy);
    leque.addColorStop(0, 'rgba(40,120,70,.75)');
    leque.addColorStop(0.13, 'rgba(110,130,40,.75)');
    leque.addColorStop(0.2, 'rgba(150,50,40,.8)');
    leque.addColorStop(0.27, 'rgba(120,10,50,.85)');
    g.fillStyle = leque;
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, raio, angulo(0), angulo(this.maximo));
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(241,244,251,.45)';
    g.lineWidth = 1.2;
    for (const r of [0.4, 0.62, 0.82]) {
      g.beginPath();
      g.arc(cx, cy, raio * r, angulo(0), angulo(this.maximo));
      g.stroke();
    }
    for (let v = 0; v <= this.maximo; v += 10) {
      const a = angulo(v);
      const dentro = v % 20 === 0 ? 0.84 : 0.91;
      g.strokeStyle = CLARO;
      g.lineWidth = v % 20 === 0 ? 2.6 : 1.4;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * raio * dentro, cy + Math.sin(a) * raio * dentro);
      g.lineTo(cx + Math.cos(a) * raio, cy + Math.sin(a) * raio);
      g.stroke();
      if (v === 0 || v % 20) continue;
      g.save();
      g.translate(cx + Math.cos(a) * (raio + 14), cy + Math.sin(a) * (raio + 14));
      g.rotate(a + Math.PI / 2);
      // Estreitos: três algarismos têm de caber no arco entre dois traços, com folga para o vizinho.
      g.scale(0.82, 1);
      escrever(g, String(v), 0, -5.5, { altura: 11, cor: CLARO, alinhar: 'centro', peso: 1 });
      g.restore();
    }
    const a = angulo(this.velocidade);
    g.strokeStyle = '#ffffff';
    g.shadowColor = '#bfe8ff';
    g.shadowBlur = 8;
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * raio * 0.96, cy + Math.sin(a) * raio * 0.96);
    g.stroke();
    g.shadowBlur = 0;
    g.lineCap = 'butt';
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, 10, 0, TAU);
    g.fill();
    casaDeNumero(g, 36, 298, 104, 'MPH', String(Math.round(this.velocidade)));
    casaDeNumero(g, 158, 298, 66, 'RPM', String(Math.round(this.giro)));
  }
}

type Ponto3 = [number, number, number];

/** Esfera de navegação: bola de vidro com dois anéis que seguem a inclinação do voo. */
export class Esfera extends Medidor {
  protected readonly misturados: readonly string[] = ['arfagem', 'rolagem', 'rumo'];
  semMoldura = true;
  /** Radianos. */
  arfagem = 0;
  rolagem = 0;
  rumo = 0;

  protected override diferenca(antes: number, agora: number): number {
    return giroCurto(antes, agora);
  }

  desenhar(g: CanvasRenderingContext2D): void {
    const cx = LARGURA / 2;
    const cy = ALTURA - 150;
    const raio = 138;
    const girar = ([x, y, z]: Ponto3): Ponto3 => {
      const [sr, cr] = [Math.sin(this.rumo), Math.cos(this.rumo)];
      const [sa, ca] = [Math.sin(this.arfagem + 0.25), Math.cos(this.arfagem + 0.25)];
      const [so, co] = [Math.sin(this.rolagem), Math.cos(this.rolagem)];
      const x1 = x * cr + z * sr;
      const z1 = -x * sr + z * cr;
      const y2 = y * ca - z1 * sa;
      const z2 = y * sa + z1 * ca;
      return [x1 * co - y2 * so, x1 * so + y2 * co, z2];
    };
    const vidro = g.createRadialGradient(cx - 40, cy - 60, 10, cx, cy, raio);
    vidro.addColorStop(0, 'rgba(255,255,255,.34)');
    vidro.addColorStop(0.6, 'rgba(190,215,255,.1)');
    vidro.addColorStop(0.92, 'rgba(210,230,255,.28)');
    vidro.addColorStop(1, 'rgba(230,240,255,.55)');
    g.fillStyle = vidro;
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.fill();

    const disco: [number, number][] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      const [x, y] = girar([Math.cos(a) * 82, 0, Math.sin(a) * 82]);
      disco.push([cx + x, cy - y]);
    }
    const meio = (de: number, cor: string) => {
      g.fillStyle = cor;
      g.beginPath();
      for (let i = 0; i <= 20; i++) g.lineTo(...disco[(de + i) % 40]!);
      g.closePath();
      g.fill();
    };
    meio(0, 'rgba(150,30,50,.85)');
    meio(20, 'rgba(225,230,240,.85)');

    const anel = (ponto: (a: number) => Ponto3, frente: boolean) => {
      g.beginPath();
      let ligado = false;
      for (let i = 0; i <= 72; i++) {
        const [x, y, z] = girar(ponto((i / 72) * TAU));
        if (z >= 0 !== frente) {
          ligado = false;
          continue;
        }
        if (ligado) g.lineTo(cx + x, cy - y);
        else g.moveTo(cx + x, cy - y);
        ligado = true;
      }
      g.lineWidth = frente ? 9 : 6;
      g.strokeStyle = frente ? '#14161c' : 'rgba(30,34,44,.7)';
      g.stroke();
      if (!frente) return;
      g.lineWidth = 2.5;
      g.strokeStyle = 'rgba(255,255,255,.6)';
      g.stroke();
    };
    const r = 104;
    const aneis: ((a: number) => Ponto3)[] = [
      a => [Math.cos(a) * r, Math.sin(a) * r, 0],
      a => [0, Math.sin(a) * r, Math.cos(a) * r],
    ];
    for (const ponto of aneis) anel(ponto, false);
    for (const eixo of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as Ponto3[]) {
      const [x1, y1] = girar([eixo[0] * r, eixo[1] * r, eixo[2] * r]);
      const [x2, y2] = girar([eixo[0] * 126, eixo[1] * 126, eixo[2] * 126]);
      g.strokeStyle = '#14161c';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx + x1, cy - y1);
      g.lineTo(cx + x2, cy - y2);
      g.stroke();
      g.fillStyle = '#14161c';
      g.beginPath();
      g.arc(cx + x2, cy - y2, 6, 0, TAU);
      g.fill();
    }
    for (const ponto of aneis) anel(ponto, true);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.shadowColor = '#fff';
    g.shadowBlur = 22;
    g.beginPath();
    g.ellipse(cx + 42, cy - 72, 15, 9, -0.6, 0, TAU);
    g.fill();
    g.shadowBlur = 0;
  }
}

/** Sismógrafo: o traço desce o papel e treme conforme a força do terremoto. */
export class Sismografo implements Instrumento {
  titulo = 'RICHTER';
  /** Escala Richter, de 0 a 10. */
  forca = 0;
  readonly #historico: number[] = [];
  #tempo = 0;
  #sobra = 0;

  desenhar(g: CanvasRenderingContext2D, dt: number): void {
    // Mais que dois segundos não cabem no papel.
    this.#sobra = Math.min(this.#sobra + dt, 2);
    while (this.#sobra > 1 / 90) {
      this.#sobra -= 1 / 90;
      this.#tempo += 1 / 90;
      const t = this.#tempo;
      const onda = Math.sin(t * 34) * 0.6 + Math.sin(t * 57 + 1) * 0.4;
      const surto = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.9) * Math.sin(t * 0.77 + 1));
      this.#historico.unshift(onda * surto * (this.forca / 10) ** 1.5 * 100);
    }
    this.#historico.length = Math.min(this.#historico.length, 170);
    // O papel anda também entre duas leituras, senão ele desce aos pulos.
    const desceu = this.#sobra * 90;
    g.strokeStyle = 'rgba(200,210,190,.22)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 28; x < LARGURA - 20; x += 14) {
      g.moveTo(x, 14);
      g.lineTo(x, ALTURA - 14);
    }
    for (let y = 26; y < ALTURA; y += 40) {
      g.moveTo(16, y);
      g.lineTo(LARGURA - 16, y);
    }
    g.stroke();
    g.strokeStyle = AMARELO;
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(LARGURA / 2, ALTURA - 18);
    for (let i = this.#historico.length - 1; i >= 0; i--) {
      g.lineTo(LARGURA / 2 + limitar(this.#historico[i]!, -100, 100), 20 + (i + desceu) * 1.75);
    }
    g.stroke();
    escrever(g, this.forca.toFixed(1), LARGURA - 18, ALTURA - 82, {
      altura: 48,
      cor: VALOR,
      alinhar: 'direita',
      relevo: 'rgba(0,0,0,.7)',
      sombra: SOMBRA_LEVE,
    });
  }
}

/** Corte da Terra: um ponto desce da crosta ao núcleo, com a profundidade embaixo. */
export class CorteDaTerra extends Medidor {
  protected readonly misturados: readonly string[] = ['avanco', 'profundidade'];
  titulo = 'DEPTH';
  /** De 0 (superfície) a 1 (núcleo). */
  avanco = 0;
  profundidade = 0;
  #tempo = 0;

  desenhar(g: CanvasRenderingContext2D, dt: number): void {
    this.#tempo += dt;
    const x = 42;
    const y = 296;
    const raio = 218;
    const fatia = (r: number, cor: string | CanvasGradient) => {
      g.fillStyle = cor;
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, r, -Math.PI / 2, 0);
      g.closePath();
      g.fill();
    };
    g.save();
    g.beginPath();
    g.rect(x, y - raio - 10, LARGURA - x - 18, raio + 10);
    g.clip();
    const metal = g.createLinearGradient(x, y - raio, x + raio, y);
    metal.addColorStop(0, '#f3f3f3');
    metal.addColorStop(0.5, '#a8a8aa');
    metal.addColorStop(1, '#e8e8e8');
    fatia(raio, metal);
    fatia(raio * 0.86, '#5d0a06');
    fatia(raio * 0.8, '#b21a10');
    fatia(raio * 0.62, '#7c0d08');
    fatia(raio * 0.58, '#cf2a14');
    fatia(raio * 0.38, '#8d120a');
    const nucleo = g.createRadialGradient(x, y, 0, x, y, raio * 0.3);
    nucleo.addColorStop(0, '#fff59a');
    nucleo.addColorStop(1, '#e8a51c');
    fatia(raio * 0.27, nucleo);
    g.restore();
    g.strokeStyle = CLARO;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(28, 40);
    g.lineTo(28, y + 14);
    g.lineTo(LARGURA - 18, y + 14);
    for (let i = 0; i <= 14; i++) {
      g.moveTo(28, y + 14 - i * 17);
      g.lineTo(20, y + 14 - i * 17);
      g.moveTo(28 + i * 15, y + 14);
      g.lineTo(28 + i * 15, y + 22);
    }
    g.stroke();
    const r = raio * misturar(1, 0.12, limitar(this.avanco, 0, 1));
    const a = -0.62;
    g.fillStyle = AMARELO;
    g.shadowColor = AMARELO;
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 10 + Math.sin(this.#tempo * 10) * 2, 0, TAU);
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = CLARO;
    g.lineWidth = 2.5;
    caixa(g, 38, ALTURA - 68, LARGURA - 76, 48, 12);
    g.stroke();
    const metros = Math.round(this.profundidade);
    escrever(g, `${metros > 0 ? '-' : ''}${String(metros).padStart(5, '0')}`, LARGURA / 2, ALTURA - 58, {
      altura: 28,
      cor: VALOR,
      alinhar: 'centro',
      relevo: 'rgba(0,0,0,.6)',
      sombra: SOMBRA,
    });
  }
}

