import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { raioDaGigante } from './escalada';

/** Junta vértices, índices, cores e luz de várias peças antes de virar geometria. */
export class Molde {
  readonly posicoes: number[] = [];
  readonly uvs: number[] = [];
  readonly cores: number[] = [];
  readonly normais: number[] = [];
  readonly indices: number[] = [];

  get quantos(): number {
    return this.posicoes.length / 3;
  }

  ponto(x: number, y: number, z: number, u: number, v: number, cor: readonly [number, number, number] = [1, 1, 1]): number {
    this.posicoes.push(x, y, z);
    this.uvs.push(u, v);
    this.cores.push(...cor);
    return this.quantos - 1;
  }

  quadro(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /** Liga uma grade de pontos já postos, `colunas` por linha. */
  grade(inicio: number, colunas: number, linhas: number, avesso = false): void {
    for (let j = 0; j < linhas - 1; j++) {
      for (let i = 0; i < colunas - 1; i++) {
        const a = inicio + j * colunas + i;
        if (avesso) this.quadro(a, a + colunas, a + colunas + 1, a + 1);
        else this.quadro(a, a + 1, a + colunas + 1, a + colunas);
      }
    }
  }

  geometria(normais = true): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.posicoes), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.cores), 3));
    g.setIndex(this.indices);
    if (this.normais.length) g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normais), 3));
    else if (normais) g.computeVertexNormals();
    return g;
  }
}

/** Iguala as normais dos vértices que dividem o lugar, para a emenda da textura não aparecer. */
export function costurar(g: BufferGeometry): BufferGeometry {
  const p = g.attributes['position']!;
  const n = g.attributes['normal']!;
  const soma = new Map<string, Vector3>();
  const nome = (i: number) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = nome(i);
    const s = soma.get(k) ?? new Vector3();
    soma.set(k, s.add(v.set(n.getX(i), n.getY(i), n.getZ(i))));
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(soma.get(nome(i))!).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const ALTURA_DO_TRONCO = 36;

/** Formato de cada tipo de tronco: sulcos fundos, raízes, barriga e, em dois deles, o oco queimado. */
interface Forma {
  gomos: number;
  fundo: number;
  raizes: number;
  torce: number;
  oco: number;
  barriga: number;
}

const FORMAS: Forma[] = [
  { gomos: 9, fundo: 0.07, raizes: 5, torce: 0.02, oco: 0, barriga: 0 },
  { gomos: 7, fundo: 0.1, raizes: 6, torce: 0.05, oco: 0.55, barriga: 0.05 },
  { gomos: 12, fundo: 0.06, raizes: 7, torce: -0.03, oco: 0, barriga: 0.1 },
  { gomos: 8, fundo: 0.12, raizes: 4, torce: -0.06, oco: 0, barriga: 0 },
  { gomos: 10, fundo: 0.08, raizes: 6, torce: 0.04, oco: 0.4, barriga: 0.12 },
  { gomos: 6, fundo: 0.13, raizes: 5, torce: 0.03, oco: 0, barriga: 0.06 },
];

const NIVEIS_DE_PERTO = [-0.5, 0, 0.18, 0.4, 0.7, 1.1, 1.6, 2.2, 3, 4, 5.2, 6.8, 9, 12, 16, 21, 28, ALTURA_DO_TRONCO];
const NIVEIS_DE_LONGE = [-0.5, 0.2, 1, 2.6, 7, 16, ALTURA_DO_TRONCO];

/** Tronco de sequoia com raio 1 a meia altura do corpo. A instância dá o tamanho. */
export function criarTronco(tipo: number, deLonge = false, gigante = false): BufferGeometry {
  const forma = gigante ? { gomos: 11, fundo: 0.05, raizes: 6, torce: 0.02, oco: 0, barriga: 0 } : FORMAS[tipo]!;
  const voltas = deLonge ? 18 : 60;
  const niveis = gigante
    ? [...NIVEIS_DE_PERTO.slice(0, 11), ...Array.from({ length: 18 }, (_, i) => 6.4 + i * 1.26)]
    : deLonge ? NIVEIS_DE_LONGE : NIVEIS_DE_PERTO;
  const m = new Molde();
  const semente = tipo * 13 + 7;
  for (const h of niveis) {
    const y = Math.max(0, h);
    const grosso = gigante ? raioDaGigante(y) : misturar(1.04, 0.62, degrau(0, ALTURA_DO_TRONCO, y)) * (1 - 0.9 * degrau(17, ALTURA_DO_TRONCO, y)) + forma.barriga * Math.exp(-(((y - 5) / 3.5) ** 2));
    const pe = Math.exp(-y / 0.75);
    for (let i = 0; i <= voltas; i++) {
      const a = (i / voltas) * TAU;
      const volta = a + y * forma.torce;
      // Gomos: lombadas largas separadas por sulcos estreitos.
      const onda = Math.abs(Math.sin((volta * forma.gomos) / 2 + 1.3 * ruido(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + y * 0.05, semente)));
      let r = grosso * (1 - forma.fundo * (1 - onda ** 0.45) + 0.05 * ruido(Math.cos(a) * 3 + 20, Math.sin(a) * 3 + y * 0.6, semente + 1));
      const raiz = Math.max(0, Math.cos(a * forma.raizes + 2 * ruido(Math.cos(a) + 5, Math.sin(a), semente + 2))) ** 1.6;
      if (!gigante) r += pe * (0.08 + 0.34 * raiz);
      else r += pe * 0.2 * raiz;
      let sombra = misturar(0.66, 1, onda ** 0.6);
      if (forma.oco) {
        const lado = Math.abs(Math.atan2(Math.sin(a - 1.2), Math.cos(a - 1.2)));
        const abre = 0.42 * Math.sqrt(Math.max(0, 1 - y / 3.6));
        const dentro = 1 - degrau(abre * 0.55, abre + 0.02, lado);
        r -= dentro * forma.oco;
        // Carvão lá dentro: escuro no fundo, com veios e a terra clara no pé, e o beiço queimado e grosso em volta.
        const beico = Math.exp(-(((lado - abre) / 0.09) ** 2)) * degrau(3.7, 2.9, y);
        r += 0.07 * beico;
        const veio = 0.5 + 0.5 * ruido(lado * 26, y * 0.7, semente + 6);
        sombra *= 1 - dentro * (0.84 - 0.2 * veio - 0.2 * Math.exp(-y / 0.6));
        sombra *= 1 + 0.35 * beico;
        sombra *= 1 - 0.45 * (1 - degrau(abre, abre + 0.5, lado)) * (1 - degrau(3, 6, y));
      }
      // Musgo no pé e do lado da sombra, sumindo para cima.
      const musgo = limitar((1.25 - y) * 0.55 + ruido(Math.cos(a) * 4, y * 1.7 + Math.sin(a) * 4, semente + 3) * 0.5, 0, 0.85);
      const queimado = 1 - 0.3 * degrau(0.25, 0.6, fractal(Math.cos(a) * 1.6 + 3, y * 0.22 + Math.sin(a) * 1.6, 2, semente + 4));
      const cor: [number, number, number] = [
        sombra * queimado * misturar(1, 0.42, musgo),
        sombra * queimado * misturar(1, 0.86, musgo),
        sombra * queimado * misturar(1, 0.7, musgo),
      ];
      m.ponto(Math.cos(a) * r, h, -Math.sin(a) * r, (i / voltas) * 3, h / (gigante ? 4.6 : 5.4), cor);
    }
  }
  m.grade(0, voltas + 1, niveis.length);
  return costurar(m.geometria());
}

/** Recortes do atlas de ramos: u0, v0, u1, v1, com o cabo embaixo. */
const RAMOS: readonly [number, number, number, number][] = [
  [0.305, 0.215, 0.645, 0.605],
  [0.63, 0.165, 0.965, 0.575],
  [0.655, 0.625, 0.93, 0.995],
  [0.19, 0.69, 0.43, 0.975],
];

/**
 * Copa de conífera com 1 de altura e raio 1 na base: ramos em leque, caídos na ponta. As cores
 * escurecem por dentro, para a copa ter volume sem luz de verdade lá dentro.
 */
export function criarCopa(semente: number, ramos: number, { cone = 0.92, tamanho = 0.62 } = {}): BufferGeometry {
  const s = new Sorteio(semente);
  const m = new Molde();
  const normal = new Vector3();
  for (let i = 0; i < ramos; i++) {
    const h = ((i + s.valor()) / ramos) ** 0.86;
    const a = i * 2.39996 + s.entre(-0.4, 0.4);
    const alcance = (1 - h * cone) * s.entre(0.62, 1.06);
    const comp = tamanho * (0.45 + 0.75 * (1 - h * cone)) * s.entre(0.8, 1.2);
    const largo = comp * 0.92;
    const [c, z] = [Math.cos(a), Math.sin(a)];
    const cai = s.entre(0.08, 0.34);
    const [u0, v0, u1, v1] = RAMOS[s.inteiro(0, 3)]!;
    const torto = s.entre(-0.5, 0.5);
    const inicio = m.quantos;
    // Três fileiras: o ramo sai do tronco, abre e pende.
    for (let j = 0; j < 3; j++) {
      const t = j / 2;
      const r = Math.max(0, alcance - comp) + comp * t;
      const y = h - cai * comp * 0.42 * t * t + 0.03 * t;
      const luz = misturar(0.34, 1, t) * misturar(0.72, 1.08, h) * s.entre(0.85, 1.12);
      for (const lado of [-1, 1]) {
        const w = (lado * largo) / 2;
        m.ponto(
          c * r - z * w, y + lado * torto * largo * 0.16, z * r + c * w,
          lado < 0 ? u0 : u1, misturar(v0, v1, t), [luz, luz, luz],
        );
        normal.set(c * 0.75, 0.62 + h * 0.3, z * 0.75).normalize();
        m.normais.push(normal.x, normal.y, normal.z);
      }
    }
    for (let j = 0; j < 2; j++) m.quadro(inicio + j * 2, inicio + j * 2 + 1, inicio + j * 2 + 3, inicio + j * 2 + 2);
  }
  return m.geometria();
}

/** Os quatro galhos do atlas, com o cabo embaixo: os dois primeiros são cheios. */
const GALHOS: readonly [number, number, number, number][] = [[0.065, 0.015, 0.435, 0.485], [0.565, 0.015, 0.935, 0.485], [0.065, 0.515, 0.435, 0.985], [0.565, 0.515, 0.935, 0.985]];

export interface Galho {
  /** Onde ele sai do tronco. */
  pe: Vector3;
  /** Direção no chão, como em `Math.sin(rumo), Math.cos(rumo)`. */
  rumo: number;
  comprido: number;
  /** Inclinação na saída, em radianos, e quanto a ponta pende. */
  sobe: number;
  cai: number;
  /** Claridade junto do tronco e na ponta. */
  luz: readonly [number, number];
  /** 0: uma folha só. 1: mais dois raminhos, para ter corpo visto de qualquer lado. */
  ramos: 0 | 1;
}

/** Um galho de conífera: a lâmina com a madeira desenhada, dobrada em telhado, e raminhos que saem dela para os lados. */
export function porGalho(m: Molde, s: Sorteio, { pe, rumo, comprido, sobe, cai, luz, ramos }: Galho): void {
  const PARTES = ramos ? 3 : 2;
  const [u0, v0, u1, v1] = GALHOS[s.inteiro(0, 3)]!;
  const meia = comprido * 0.4;
  const dobra = s.entre(0.3, 0.6);
  const torce = s.entre(-0.3, 0.3);
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const inicio = m.quantos;
  const p = pe.clone();
  let ang = sobe;
  for (let j = 0; j <= PARTES; j++) {
    const t = j / PARTES;
    const claro = misturar(luz[0], luz[1], t ** 0.8);
    for (const lado of [-1, 0, 1]) {
      const w = lado * meia;
      const y = -Math.abs(w) * dobra + w * torce;
      m.ponto(p.x + dz * w, p.y + y, p.z - dx * w, misturar(u0, u1, (lado + 1) / 2), misturar(v0, v1, t), [claro, claro, claro]);
      // Entre a face da folha e o lado de fora da árvore: a copa ganha um lado de luz e outro de sombra.
      const n = new Vector3(dx * 0.75 + dz * lado * 0.35, 0.8 - Math.sin(ang) * 0.3, dz * 0.75 - dx * lado * 0.35).normalize();
      m.normais.push(n.x, n.y, n.z);
    }
    if (ramos && j > 0 && j < PARTES) {
      for (const lado of [-1, 1]) {
        porGalho(m, s, {
          pe: p.clone(), rumo: rumo + lado * s.entre(0.55, 1), comprido: comprido * s.entre(0.46, 0.62) * (1.2 - 0.35 * t), sobe: ang + s.entre(-0.15, 0.55), cai: cai * 0.8,
          luz: [claro * 0.8, luz[1] * s.entre(0.9, 1.15)], ramos: 0,
        });
      }
    }
    p.x += (dx * Math.cos(ang) * comprido) / PARTES;
    p.z += (dz * Math.cos(ang) * comprido) / PARTES;
    p.y += (Math.sin(ang) * comprido) / PARTES;
    ang -= cai / PARTES;
  }
  if (!ramos) return m.grade(inicio, 3, PARTES + 1);
  // Os raminhos entraram no meio da lista: cada fileira começa num lugar.
  const fileira = (j: number) => inicio + j * 3 + Math.max(0, j - 1) * 2 * 9;
  for (let j = 0; j < PARTES; j++) for (const i of [0, 1]) m.quadro(fileira(j) + i, fileira(j) + i + 1, fileira(j + 1) + i + 1, fileira(j + 1) + i);
}

export interface Conifera {
  galhos: number;
  /** Metros do chão da copa à ponta e do tronco à ponta do galho mais comprido. */
  alto: number;
  raio: number;
  /** Abaixo de 1 engorda o alto da copa; acima, afina. */
  ponta: number;
  ramos: 0 | 1;
}

/** Quanto o tronco desce abaixo da copa, em alturas dela. */
const FUNDO_DO_TRONCO = 1.1;

/** Árvore vista do alto: galhos de verdade em volta de um tronco que se vê entre eles. A base da copa fica na origem. */
export function criarConifera(semente: number, { galhos, alto, raio, ponta, ramos }: Conifera): { folhas: BufferGeometry; tronco: BufferGeometry } {
  const s = new Sorteio(semente);
  const folhas = new Molde();
  const grosso = (h: number) => 0.03 + raio * 0.085 * (1 - h);
  for (let i = 0; i < galhos; i++) {
    const h = ((i + s.valor()) / galhos) ** 0.8;
    const rumo = i * 2.39996 + s.entre(-0.5, 0.5);
    // Andares de galho mais comprido deixam sombra entre eles.
    const andar = 0.84 + 0.2 * Math.sin(h * 31 + semente) + s.entre(-0.16, 0.2);
    const comprido = Math.max(raio * 0.2, raio * (1 - h) ** ponta * andar * 1.08);
    porGalho(folhas, s, {
      pe: new Vector3(Math.sin(rumo) * grosso(h) * 0.6, h * alto * 0.985, Math.cos(rumo) * grosso(h) * 0.6),
      rumo, comprido, sobe: misturar(0.12, 0.95, h ** 1.6) + s.entre(-0.12, 0.16), cai: misturar(0.75, 0.3, h) * s.entre(0.6, 1.3),
      luz: [0.26, misturar(0.55, 1.1, degrau(0, 0.75, h)) * s.entre(0.78, 1.16)], ramos: comprido > raio * 0.3 ? ramos : 0,
    });
  }
  const tronco = new Molde();
  const VOLTAS = 8;
  const niveis = [-FUNDO_DO_TRONCO, 0, 0.35, 0.7, 0.96];
  for (const h of niveis) {
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      const r = grosso(h);
      const claro = misturar(0.55, 0.95, degrau(-0.2, 0.8, h));
      tronco.ponto(Math.cos(a) * r, h * alto, -Math.sin(a) * r, i / VOLTAS, (h * alto) / 5, [claro, claro, claro]);
    }
  }
  tronco.grade(0, VOLTAS + 1, niveis.length);
  return { folhas: folhas.geometria(), tronco: costurar(tronco.geometria()) };
}

/** Moita redonda e fofa, com 1 de altura: leques do tufo inclinados para fora. */
export function criarMoita(semente: number, leques: number): BufferGeometry {
  const s = new Sorteio(semente);
  const m = new Molde();
  for (let i = 0; i < leques; i++) {
    const k = Math.sqrt((i + 0.5) / leques);
    const a = i * 2.39996;
    const deita = k * 0.95 + s.entre(-0.1, 0.1);
    const alto = s.entre(0.86, 1.08) * (1 - 0.12 * k);
    const largo = s.entre(1, 1.25);
    const gira = a + Math.PI / 2 + s.entre(-0.6, 0.6);
    const [bx, bz] = [Math.cos(a) * k * 0.34, Math.sin(a) * k * 0.34];
    const [lx, lz] = [Math.cos(gira) * largo * 0.5, Math.sin(gira) * largo * 0.5];
    const [tx, ty, tz] = [Math.cos(a) * Math.sin(deita) * alto, Math.cos(deita) * alto, Math.sin(a) * Math.sin(deita) * alto];
    const inicio = m.quantos;
    for (const [lado, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      const luz = t ? s.entre(0.95, 1.2) : 0.36;
      m.ponto(bx + lx * lado + tx * t, ty * t - 0.04, bz + lz * lado + tz * t, (lado + 1) / 2, t * 0.98 + 0.01, [luz, luz, luz]);
      const n = new Vector3(tx + lx * lado * 0.5, 0.75, tz + lz * lado * 0.5).normalize();
      m.normais.push(n.x, n.y, n.z);
    }
    m.quadro(inicio, inicio + 1, inicio + 2, inicio + 3);
  }
  return m.geometria();
}

/** Recortes das folhas de samambaia: centro em u, meia largura, v da base e da ponta. */
const FOLHAS: readonly [number, number, number, number][] = [
  [0.177, 0.062, 0.1, 0.905],
  [0.392, 0.055, 0.25, 0.99],
  [0.57, 0.056, 0.03, 0.49],
  [0.785, 0.062, 0.22, 0.9],
];

/** Samambaia: folhas longas em arco, abertas em roda, com cerca de 1 de altura. */
export function criarSamambaia(semente: number, folhas: number): BufferGeometry {
  const s = new Sorteio(semente);
  const m = new Molde();
  const PARTES = 6;
  for (let i = 0; i < folhas; i++) {
    const a = (i / folhas) * TAU + s.entre(-0.25, 0.25);
    const comp = s.entre(0.95, 1.4);
    const sobe = s.entre(0.95, 1.32);
    const [c, z] = [Math.cos(a), Math.sin(a)];
    const [uc, um, vb, vt] = FOLHAS[s.inteiro(0, 3)]!;
    const largo = comp * 0.17;
    let [r, y, ang] = [0.03, 0, sobe];
    const inicio = m.quantos;
    for (let j = 0; j <= PARTES; j++) {
      const t = j / PARTES;
      const luz = misturar(0.3, 1.05, Math.min(1, t * 1.7)) * s.entre(0.92, 1.06);
      for (const lado of [-1, 0, 1]) {
        // Dobrada em calha: de lado ainda se vê folha.
        const w = lado * largo;
        const fundo = lado === 0 ? -0.022 : 0;
        m.ponto(c * r - z * w, y + fundo, z * r + c * w, uc + um * lado, misturar(vb, vt, t), [luz, luz, luz]);
        const n = new Vector3(-c * Math.sin(ang) * 0.6 - z * lado * 0.35, Math.max(0.35, Math.cos(ang)), -z * Math.sin(ang) * 0.6 + c * lado * 0.35).normalize();
        m.normais.push(n.x, n.y, n.z);
      }
      r += (Math.cos(ang) * comp) / PARTES;
      y += (Math.sin(ang) * comp) / PARTES;
      ang -= (1.75 / PARTES) * (0.5 + t);
    }
    m.grade(inicio, 3, PARTES + 1);
  }
  return m.geometria();
}

/** Recortes dos tufos de capim. */
const CAPINS: readonly [number, number, number, number][] = [
  [0.185, 0.115, 0.485, 0.25],
  [0.575, 0.138, 0.8, 0.245],
  [0.0, 0.0, 0.17, 0.125],
  [0.225, 0.0, 0.485, 0.111],
  [0.56, 0.0, 0.79, 0.125],
];

/** Tufo de capim em cruz, com 1 de largura. */
export function criarCapim(semente: number): BufferGeometry {
  const s = new Sorteio(semente);
  const m = new Molde();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + s.entre(-0.3, 0.3);
    const [u0, v0, u1, v1] = CAPINS[(semente + i) % CAPINS.length]!;
    const alto = ((v1 - v0) / (u1 - u0)) * 1.05;
    const [x, z] = [Math.cos(a) * 0.5, Math.sin(a) * 0.5];
    const inicio = m.quantos;
    for (const [lado, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      const luz = t ? 1.25 : 0.55;
      m.ponto(x * lado, alto * t - 0.02, z * lado, lado < 0 ? u0 : u1, t ? v1 : v0, [luz, luz, luz]);
      m.normais.push(0, 1, 0);
    }
    m.quadro(inicio, inicio + 1, inicio + 2, inicio + 3);
  }
  return m.geometria();
}

/** Pedra arredondada com raio 1, de faces quebradas. */
export function criarPedra(semente: number, detalhe = 22): BufferGeometry {
  const m = new Molde();
  const n = new Vector3();
  for (let j = 0; j <= detalhe; j++) {
    for (let i = 0; i <= detalhe * 2; i++) {
      const [a, b] = [(i / (detalhe * 2)) * TAU, (j / detalhe) * Math.PI];
      n.set(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
      // Cortes planos por alguns lados tiram a cara de bola.
      let r = 1;
      for (let k = 0; k < 7; k++) {
        const s = new Sorteio(semente * 17 + k);
        const corte = new Vector3(s.entre(-1, 1), s.entre(-0.5, 1), s.entre(-1, 1)).normalize();
        const d = n.dot(corte);
        if (d > 0.2) r = Math.min(r, s.entre(0.68, 0.9) / d);
      }
      r += 0.09 * ruido(n.x * 2.3 + 7 + n.y * 3, n.z * 2.3 + semente, 4) + 0.035 * ruido(n.x * 7 + n.y * 5, n.z * 7 + n.y * 4, 6);
      const luz = misturar(0.55, 1, degrau(-0.4, 0.7, n.y));
      m.ponto(n.x * r, n.y * r, n.z * r, i / detalhe, j / detalhe, [luz, luz, luz]);
    }
  }
  m.grade(0, detalhe * 2 + 1, detalhe + 1);
  return costurar(m.geometria());
}

/** Tom da casca, do ferrugem ao marrom escuro. */
export function tomDaCasca(t: number, cor: Color): Color {
  const claro = misturar(0.78, 1.12, t);
  return cor.setRGB(claro * misturar(0.92, 1.04, t), claro * misturar(0.9, 1, (t * 7) % 1), claro * misturar(0.8, 1.05, (t * 13) % 1));
}

