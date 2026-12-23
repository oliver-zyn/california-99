import { type BufferGeometry, Color, Group, Mesh } from 'three';
import { degrau, misturar, TAU } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Fachada, type Fachadas, MEDIDA } from './fachadas';
import { SOL } from './materiais';
import { Montagem } from './montagem';
import { plantaDa, type Quadra } from './quadras';
import { PAREDE, TRECHOS } from './trajeto';

/** O que cada rua mostra, na ordem do clipe. `redonda` põe torres de planta circular na mistura. */
const CARAS: { estilos: readonly Fachada[]; tons: readonly string[]; redonda: number; fecho: Fachada; alto: [number, number] }[] = [
  { estilos: ['vidro', 'claro', 'grade', 'violeta', 'faixas', 'vidro'], tons: ['#aebcf0', '#c9d2f4', '#8f9cd4', '#b6bfe8'], redonda: 0.22, fecho: 'claro', alto: [34, 66] },
  { estilos: ['tijolo', 'colorido', 'violeta', 'creme', 'grade', 'claro'], tons: ['#ffffff', '#dfe4f6', '#b9c2e6', '#f0ead8'], redonda: 0.08, fecho: 'creme', alto: [24, 48] },
  { estilos: ['faixas', 'preto', 'creme', 'grade', 'faixas', 'preto'], tons: ['#c4cbea', '#9aa4cf', '#e9e2cc', '#b4bce0'], redonda: 0.35, fecho: 'preto', alto: [40, 70] },
  { estilos: ['vidro', 'tijolo', 'colorido', 'grade', 'violeta', 'claro'], tons: ['#b9c6f2', '#ffffff', '#9fabdc', '#cdd5f2'], redonda: 0.12, fecho: 'claro', alto: [28, 58] },
];

const TERREO = 4.6;
/** Largura de uma parte do prédio que recebe os vértices do balanço. */
const ANDAR = 6;

interface Rect {
  d0: number;
  d1: number;
  u0: number;
  u1: number;
}

/** As montagens de uma rua, uma por fachada: cada uma vira uma malha só. */
export class Obra {
  readonly #partes = new Map<Fachada, Montagem>();

  de(estilo: Fachada): Montagem {
    let m = this.#partes.get(estilo);
    if (!m) this.#partes.set(estilo, (m = new Montagem()));
    return m;
  }

  /** Parede vertical de `a` até `b` (x, z do grupo), vista do lado para onde aponta a normal. */
  parede(estilo: Fachada, a: readonly [number, number], b: readonly [number, number], y0: number, y1: number, cor: Color, mexe: readonly [number, number], fino = ANDAR, inicio = 0): void {
    const m = this.de(estilo);
    const [mu, mv] = MEDIDA[estilo];
    const comprido = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // A fachada fecha com um número inteiro de janelas.
    const voltas = Math.max(0.25, Math.round((comprido / mu) * 4) / 4);
    const n: readonly [number, number, number] = [-(b[1] - a[1]) / comprido, 0, (b[0] - a[0]) / comprido];
    const nx = mexe[1] > 0 ? Math.max(1, Math.round(comprido / fino)) : 1;
    const ny = Math.max(1, Math.round((y1 - y0) / fino));
    const nos: number[] = [];
    for (let j = 0; j <= ny; j++) {
      const y = y0 + ((y1 - y0) * j) / ny;
      // Sujeira escorrida e a sombra da rua no pé do prédio.
      const k = estilo === 'loja' ? 1 : 0.74 + 0.26 * Math.min(1, y / 16);
      for (let i = 0; i <= nx; i++) {
        const t = i / nx;
        nos.push(m.ponto([a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t], n, [inicio + t * voltas, (y - y0) / mv], [cor.r * k, cor.g * k, cor.b * k], mexe));
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = j * (nx + 1) + i;
        m.quadra(nos[p]!, nos[p + 1]!, nos[p + nx + 2]!, nos[p + nx + 1]!);
      }
    }
  }

  tampa(pontos: readonly (readonly [number, number])[], y: number, cor: Color, mexe: readonly [number, number], paraBaixo = false): void {
    const m = this.de('lisa');
    const nos = pontos.map(([x, z]) => m.ponto([x, y, z], [0, paraBaixo ? -1 : 1, 0], [x / 8, z / 8], [cor.r, cor.g, cor.b], mexe));
    for (let i = 1; i < nos.length - 1; i++) {
      if (paraBaixo) m.indices.push(nos[0]!, nos[i + 1]!, nos[i]!);
      else m.indices.push(nos[0]!, nos[i]!, nos[i + 1]!);
    }
  }

  /** Bloco de quatro paredes e uma tampa. O contorno anda no sentido em que as faces olham para fora. */
  bloco(estilo: Fachada, r: Rect, y0: number, y1: number, cor: Color, mexe: readonly [number, number], fino?: number, embaixo = false): void {
    const [x0, x1] = [-r.u1, -r.u0];
    const volta: [number, number][] = [[x0, r.d1], [x1, r.d1], [x1, r.d0], [x0, r.d0]];
    volta.forEach((p, i) => this.parede(estilo, p, volta[(i + 1) % 4]!, y0, y1, cor, mexe, fino));
    this.tampa(volta, y1, new Color('#a9aebf'), mexe);
    if (embaixo) this.tampa(volta, y0, new Color('#565a6c'), mexe, true);
  }

  torre(estilo: Fachada, x: number, z: number, raio: number, y0: number, y1: number, cor: Color, mexe: readonly [number, number]): void {
    const lados = 28;
    const m = this.de(estilo);
    const [mu, mv] = MEDIDA[estilo];
    const voltas = Math.max(1, Math.round((TAU * raio) / mu));
    const ny = Math.max(1, Math.round((y1 - y0) / ANDAR));
    const nos: number[] = [];
    for (let j = 0; j <= ny; j++) {
      const y = y0 + ((y1 - y0) * j) / ny;
      const k = 0.74 + 0.26 * Math.min(1, y / 16);
      for (let i = 0; i <= lados; i++) {
        const a = (i / lados) * TAU;
        nos.push(m.ponto([x + Math.sin(a) * raio, y, z + Math.cos(a) * raio], [Math.sin(a), 0, Math.cos(a)], [(i / lados) * voltas, (y - y0) / mv], [cor.r * k, cor.g * k, cor.b * k], mexe));
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < lados; i++) {
        const p = j * (lados + 1) + i;
        m.quadra(nos[p]!, nos[p + 1]!, nos[p + lados + 2]!, nos[p + lados + 1]!);
      }
    }
    this.tampa(Array.from({ length: lados }, (_, i) => [x + Math.sin((i / lados) * TAU) * raio, z + Math.cos((i / lados) * TAU) * raio] as const), y1, new Color('#a9aebf'), mexe);
  }

  malhas(fachadas: Fachadas): Mesh[] {
    return [...this.#partes].map(([estilo, m]) => {
      const malha = new Mesh<BufferGeometry>(m.geometria('mexe'), fachadas[estilo]);
      malha.name = estilo;
      malha.receiveShadow = false;
      return malha;
    });
  }
}

const cor = (s: Sorteio, tons: readonly string[]) => new Color(s.escolher(tons)).multiplyScalar(s.entre(0.82, 1.06));

function predio(o: Obra, r: Rect, estilo: Fachada, alto: number, tom: Color, s: Sorteio, redonda: boolean, emU: boolean, ondula = 0): void {
  const mexe = [s.entre(0, TAU), ondula] as const;
  const [meioD, meioU] = [(r.d0 + r.d1) / 2, (r.u0 + r.u1) / 2];
  const pedra = new Color('#b9bfd2').multiplyScalar(s.entre(0.8, 1.05));
  const raso = [mexe[0], 0] as const;
  const encolhe = (q: Rect, m: number): Rect => ({ d0: q.d0 + m, d1: q.d1 - m, u0: q.u0 + m, u1: q.u1 - m });
  if (redonda) {
    const raio = Math.min(r.d1 - r.d0, r.u1 - r.u0) / 2;
    o.torre('loja', -meioU, meioD, raio - 0.35, 0, TERREO, pedra, raso);
    o.torre('lisa', -meioU, meioD, raio + 0.12, TERREO, TERREO + 0.7, pedra, raso);
    o.torre(estilo, -meioU, meioD, raio, TERREO + 0.7, alto, tom, mexe);
    o.torre('lisa', -meioU, meioD, raio + 0.25, alto, alto + 1.4, pedra, raso);
    return;
  }
  // O térreo recua só para dentro: nas laterais ele encosta no vizinho e não sobra fresta de céu.
  o.bloco('loja', emU ? { ...r, u0: r.u0 + 0.3, u1: r.u1 - 0.3 } : { ...r, d0: r.d0 + 0.3, d1: r.d1 - 0.3 }, 0, TERREO, pedra, raso);
  o.bloco('lisa', encolhe(r, -0.16), TERREO, TERREO + 0.55, pedra, raso, undefined, true);
  // Pilares de pedra nas quinas e recuo no alto: a silhueta não é um caixote.
  const recuo = !ondula && alto > 34 && s.chance(0.5) ? s.entre(0.5, 0.72) : 1;
  const meio = TERREO + 0.55 + (alto - TERREO) * recuo;
  o.bloco(estilo, r, TERREO + 0.55, meio, tom, mexe, ondula ? 1.5 : undefined);
  if (!ondula) o.bloco('lisa', encolhe(r, -0.12), meio, meio + 1, pedra, raso, undefined, true);
  if (recuo < 1) {
    const alta = encolhe(r, s.entre(1.6, 3));
    o.bloco(estilo, alta, meio, alto, tom, mexe);
    o.bloco('lisa', encolhe(alta, -0.12), alto, alto + 1, pedra, raso);
  }
  if (!ondula && (estilo === 'grade' || estilo === 'preto' || estilo === 'claro' || estilo === 'creme')) {
    // Costelas verticais de verdade na fachada.
    const passo = MEDIDA[estilo][0] / (estilo === 'preto' ? 2 : 2);
    const cada = Math.max(2, Math.round((r.d1 - r.d0) / passo));
    for (const u of [r.u0, r.u1]) {
      for (let i = 0; i <= cada; i++) {
        const d = r.d0 + ((r.d1 - r.d0) * i) / cada;
        o.bloco('lisa', { d0: d - 0.28, d1: d + 0.28, u0: u - 0.3, u1: u + 0.3 }, TERREO + 0.55, meio, tom.clone().lerp(pedra, 0.4), raso);
      }
    }
  }
  const topo = recuo < 1 ? alto + 1 : meio + 1;
  for (let i = 0; i < 2; i++) {
    const [d, u] = [meioD + s.entre(-4, 4), meioU + s.entre(-5, 5)];
    if (!ondula) o.bloco('lisa', { d0: d - 1.6, d1: d + 1.6, u0: u - 1.6, u1: u + 1.6 }, topo - 1, topo + s.entre(1, 3), pedra, raso);
  }
}

/** Torre em degraus, como uma prefeitura, no fim da rua do ônibus. */
function prefeitura(o: Obra, q: Quadra): void {
  const [d, u] = [(q.d0 + q.d1) / 2, (q.u0 + q.u1) / 2];
  const tom = new Color('#d8d4d8');
  const degraus: [number, number, number][] = [[15, 0, 20], [10.5, 20, 34], [7.5, 34, 64], [5.4, 64, 74], [3.4, 74, 81]];
  for (const [meia, y0, y1] of degraus) {
    const r = { d0: d - meia, d1: d + meia, u0: u - meia, u1: u + meia };
    o.bloco('creme', r, y0, y1, tom, [1.3, 0]);
    o.bloco('lisa', { d0: r.d0 - 0.4, d1: r.d1 + 0.4, u0: r.u0 - 0.4, u1: r.u1 + 0.4 }, y1 - 0.4, y1 + 0.8, tom, [1.3, 0]);
  }
}

/** Quanto o material clareia uma parede que olha para `frente`, numa rua que vai para `rumo`. */
function luzNaParede(frente: Quadra['frente'], rumo: number): number {
  const lado = frente[1] === '+' ? 1 : -1;
  const [x, z] = frente[0] === 'd' ? [Math.sin(rumo), Math.cos(rumo)] : [-Math.cos(rumo), Math.sin(rumo)];
  return misturar(0.62, 1.62, degrau(-0.3, 0.5, lado * (x * SOL.x + z * SOL.z)));
}

/** Torre estreita azul-acinzentada que marca o fim de uma rua comprida: mais clara que as vizinhas, sem brilhar. */
function marco(o: Obra, q: Quadra, s: Sorteio, rumo: number): void {
  // Brilha igual dos dois lados do sol: onde a parede fica na sombra, a tinta compensa.
  const tom = new Color(0.4, 0.45, 0.6).multiplyScalar(1.62 / luzNaParede(q.frente, rumo));
  const [d, u] = [(q.d0 + q.d1) / 2, (q.u0 + q.u1) / 2];
  const alto = s.entre(84, 104);
  const mexe = [s.entre(0, TAU), 0] as const;
  for (const [corte, y0, y1] of [[1, 0, alto * 0.72], [0.8, alto * 0.72, alto], [0.5, alto, alto + 7]] as const) {
    const [md, mu] = [((q.d1 - q.d0) / 2) * corte, ((q.u1 - q.u0) / 2) * corte];
    o.bloco('claro', { d0: d - md, d1: d + md, u0: u - mu, u1: u + mu }, y0, y1, tom, mexe);
  }
}

/** Prédio que tomba sobre a rua quando o jogador chega perto. */
export interface Tombo {
  /** Metros a partir do começo da rua. */
  d: number;
  lado: -1 | 1;
  /** Em vez de tombar, ele é só mais baixo: é de cima dele que a torre escorrega. */
  corta?: number;
}
/** O prédio pronto para tombar: gira em volta da quina de baixo, na beira da calçada. */
export interface Tombado extends Tombo {
  /** Onde a fachada dele começa e acaba, no mesmo eixo de `d`. */
  fachada: [number, number];
  grupo: Group;
  alto: number;
}

export interface Ondulado {
  /** Lado e trecho, em `d`, do prédio que ondula. */
  lado: -1 | 1;
  de: number;
  ate: number;
}

/** Todos os prédios de uma rua, no espaço do grupo dela. */
export function criarPredios(rua: number, fachadas: Fachadas, semente: number, ondulado: Ondulado | null, tombos: readonly Tombo[] = []): Group & { tombados: Tombado[] } {
  const s = new Sorteio(semente * 31 + rua * 7 + 3);
  const cara = CARAS[rua]!;
  const o = new Obra();
  const tombados: Tombado[] = [];
  let vez = s.inteiro(0, cara.estilos.length - 1);
  for (const q of plantaDa(rua).quadras) {
    if (q.fecho) {
      if (q.fecho === 'prefeitura') prefeitura(o, q);
      else if (q.fecho === 'marco') marco(o, q, s, TRECHOS[rua]!.rumo);
      else predio(o, q, cara.fecho, s.entre(56, 84), cor(s, cara.tons), s, false, q.frente[0] === 'u');
      continue;
    }
    const emU = q.frente[0] === 'u';
    const [ini, fim] = emU ? [q.d0, q.d1] : [q.u0, q.u1];
    const quantos = Math.max(1, Math.round((fim - ini) / s.entre(17, 23)));
    for (let i = 0; i < quantos; i++) {
      const [a, b] = [ini + ((fim - ini) * i) / quantos, ini + ((fim - ini) * (i + 1)) / quantos];
      const r: Rect = emU ? { d0: a, d1: b, u0: q.u0, u1: q.u1 } : { d0: q.d0, d1: q.d1, u0: a, u1: b };
      const daRua = emU && ondulado && Math.sign(q.u0 + q.u1) === ondulado.lado && b > ondulado.de && a < ondulado.ate;
      if (daRua) {
        predio(o, r, 'vidro', 40, new Color('#c3d0f6'), s, false, true, 0.7);
        continue;
      }
      const tomba = tombos.find(t => emU && t.lado === Math.sign(q.u0 + q.u1) && t.d >= a && t.d < b);
      if (tomba?.corta) {
        predio(o, r, 'claro', tomba.corta, cor(s, cara.tons), s, false, true);
        continue;
      }
      if (tomba) {
        const alto = s.entre(38, 46);
        const solto = new Obra();
        const beira = tomba.lado * PAREDE;
        predio(solto, { d0: a - tomba.d, d1: b - tomba.d, u0: q.u0 - beira, u1: q.u1 - beira }, s.escolher(['claro', 'vidro', 'violeta'] as const), alto, cor(s, cara.tons), s, false, true);
        const grupo = new Group();
        grupo.position.set(-beira, 0, tomba.d);
        grupo.add(...solto.malhas(fachadas));
        tombados.push({ ...tomba, fachada: [a, b], grupo, alto });
        continue;
      }
      const estilo = cara.estilos[vez++ % cara.estilos.length]!;
      const quadrado = Math.abs(b - a - 22) < 5 && emU;
      const redonda = quadrado && i > 0 && i < quantos - 1 && s.chance(cara.redonda * 1.6);
      predio(o, r, redonda ? 'faixas' : estilo, s.entre(...cara.alto), cor(s, cara.tons), s, redonda, emU);
    }
  }
  const g = new Group();
  g.add(...o.malhas(fachadas), ...tombados.map(t => t.grupo));
  return Object.assign(g, { tombados });
}
