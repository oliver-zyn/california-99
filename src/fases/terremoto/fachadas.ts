import type { MeshPhongMaterial, Texture } from 'three';
import { limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import { material, semTela } from './materiais';

type Cor = readonly [number, number, number];
/** Cor e, no alfa, quanto o ponto reflete o céu. */
type Ponto = [number, number, number, number];

export type Fachada = 'vidro' | 'claro' | 'grade' | 'faixas' | 'tijolo' | 'colorido' | 'creme' | 'preto' | 'violeta' | 'ciano' | 'loja' | 'lisa';

/** Metros que cada textura cobre, na horizontal e na vertical. */
export const MEDIDA: Record<Fachada, [number, number]> = {
  vidro: [12, 14],
  claro: [14, 14],
  grade: [10, 14],
  faixas: [16, 14],
  tijolo: [12, 14],
  colorido: [16, 14],
  creme: [12, 14],
  preto: [14, 14],
  violeta: [10, 14],
  ciano: [5.4, 5.4],
  loja: [12, 4.6],
  lisa: [8, 8],
};

const LADO = semTela ? 4 : 512;
const PIXEL = 1 / 512;
/** 1 dentro da faixa entre `a` e `b`, com a borda suavizada em um pixel. */
const faixa = (x: number, a: number, b: number, borda = PIXEL * 1.4) => limitar((x - a) / borda + 0.5, 0, 1) * limitar((b - x) / borda + 0.5, 0, 1);
const resto = (x: number) => x - Math.floor(x);
const misto = (a: Cor, b: Cor, t: number): Cor => [misturar(a[0], b[0], t), misturar(a[1], b[1], t), misturar(a[2], b[2], t)];
const sorte = (i: number, j: number, n: number) => ruido(i * 5.37 + 0.5, j * 7.91 + 0.5, n) * 0.5 + 0.5;

/** Parede de janelas: `nx` por `ny`, cada uma com o caixilho, e a cor do vidro sorteada. */
function janelas(
  nx: number,
  ny: number,
  { vidro, moldura, claro = 0, esquadria = 0.05, peitoril = 0.12, sombra = 0.4, reflete = 0.9, grosso = 0 }: {
    vidro: readonly [Cor, Cor];
    moldura: Cor;
    /** Quanto a cor de uma janela para outra varia. */
    claro?: number;
    esquadria?: number;
    peitoril?: number;
    sombra?: number;
    reflete?: number;
    /** Linha a cada tantas janelas, mais grossa. */
    grosso?: number;
  },
) {
  return (u: number, v: number): Ponto => {
    const [x, y] = [u * nx, v * ny];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [resto(x), resto(y)];
    const lateral = grosso && i % grosso === 0 ? esquadria * 2.2 : esquadria;
    const dentro = faixa(fx, lateral, 1 - esquadria, PIXEL * nx * 1.4) * faixa(fy, peitoril, 1 - esquadria * 1.2, PIXEL * ny * 1.4);
    const tom = limitar(sorte(i, j, 5) * claro + (fy - 0.4) * 0.35 + ruido(u * 4, v * 4, 8, 4) * 0.25, 0, 1);
    let cor = misto(vidro[0], vidro[1], tom);
    // Sombra da verga em cima do vidro e uma travessa no meio.
    const verga = 1 - sombra * limitar((fy - 0.72) / 0.28, 0, 1);
    cor = [cor[0] * verga, cor[1] * verga, cor[2] * verga];
    const suja = 0.93 + ruido(u * 40, v * 12, 6, 4) * 0.05;
    const m: Cor = [moldura[0] * suja, moldura[1] * suja, moldura[2] * suja];
    const [r, g, b] = misto(m, cor, dentro);
    return [r, g, b, dentro * reflete];
  };
}

function tijolos(cor: Cor, rejunte: Cor) {
  return (u: number, v: number): Cor => {
    const fila = Math.floor(v * 70);
    const x = u * 24 + (fila % 2) * 0.5;
    const junta = faixa(resto(x), 0.06, 0.94, 0.06) * faixa(resto(v * 70), 0.14, 0.9, 0.2);
    const k = 0.82 + sorte(Math.floor(x) % 24, fila, 9) * 0.3 + fractal(u * 3, v * 3, 3, 12, 3) * 0.2;
    return misto(rejunte, [cor[0] * k, cor[1] * k, cor[2] * k], junta);
  };
}

const PINTURAS: Record<Fachada, (u: number, v: number) => Ponto> = {
  // Cortina de vidro azul com caixilho claro e fino.
  vidro: janelas(8, 8, { vidro: [[0.22, 0.26, 0.42], [0.5, 0.57, 0.8]], moldura: [0.74, 0.78, 0.94], claro: 0.8, esquadria: 0.035, peitoril: 0.05, sombra: 0.2 }),
  // Torre clara, com grade branca larga.
  claro: janelas(7, 4, { vidro: [[0.3, 0.33, 0.52], [0.58, 0.63, 0.84]], moldura: [0.88, 0.89, 0.97], claro: 0.7, esquadria: 0.12, peitoril: 0.34, sombra: 0.35, reflete: 0.6 }),
  // Concreto escuro com janelas fundas.
  grade: janelas(5, 4, { vidro: [[0.1, 0.11, 0.18], [0.27, 0.31, 0.46]], moldura: [0.56, 0.58, 0.7], claro: 0.6, esquadria: 0.11, peitoril: 0.3, sombra: 0.6, reflete: 0.7 }),
  // Faixas corridas: concreto claro e vidro escuro, para as torres redondas.
  faixas: (u, v) => {
    const fy = resto(v * 4);
    const vidro = faixa(fy, 0.44, 0.98, PIXEL * 6);
    const caixilho = faixa(resto(u * 12), 0.02, 0.98, PIXEL * 16);
    const tom = 0.5 + ruido(u * 6, v * 4, 14, 6) * 0.4;
    const escuro = misto([0.05, 0.06, 0.13], [0.2, 0.25, 0.44], tom);
    const base = 0.72 + fractal(u * 4, v * 4, 3, 15, 4) * 0.12 - (fy < 0.05 ? 0.2 : 0);
    const [r, g, b] = misto([base * 0.88, base * 0.9, base], escuro, vidro * (0.4 + 0.6 * caixilho));
    return [r, g, b, vidro * caixilho * 0.8];
  },
  // Tijolo vermelho com janelas em pares.
  tijolo: (() => {
    const parede = tijolos([0.46, 0.2, 0.18], [0.34, 0.24, 0.24]);
    const vidro = janelas(3, 4, { vidro: [[0.06, 0.08, 0.14], [0.26, 0.33, 0.48]], moldura: [0.6, 0.6, 0.66], claro: 0.9, esquadria: 0.05, peitoril: 0.08 });
    return (u: number, v: number): Ponto => {
      const [fx, fy] = [resto(u * 3), resto(v * 4)];
      const vao = faixa(fx, 0.2, 0.8) * faixa(fy, 0.26, 0.86);
      const verga = faixa(fx, 0.15, 0.85) * faixa(fy, 0.18, 0.26);
      const [r, g, b, a] = vidro((fx - 0.2) / 0.6 / 3 * 2, (fy - 0.26) / 0.6 / 4 + Math.floor(v * 4) / 4);
      const p = misto(parede(u, v), [0.66, 0.63, 0.62], verga);
      const c = misto(p, [r, g, b], vao);
      return [...c, a * vao] as Ponto;
    };
  })(),
  // Painéis coloridos: verde-água, cinza e vinho, com vidro entre eles.
  colorido: (() => {
    const vidro = janelas(8, 4, { vidro: [[0.09, 0.17, 0.24], [0.3, 0.46, 0.56]], moldura: [0.62, 0.7, 0.74], claro: 0.9, esquadria: 0.045, peitoril: 0.06 });
    const CORES: Cor[] = [[0.18, 0.42, 0.44], [0.46, 0.14, 0.13], [0.5, 0.54, 0.6], [0.16, 0.36, 0.4]];
    return (u: number, v: number): Ponto => {
      const [i, j] = [Math.floor(u * 4), Math.floor(v * 4)];
      const painel = faixa(resto(v * 4), 0.02, 0.36, PIXEL * 5) * faixa(resto(u * 4), 0.03, 0.97, PIXEL * 5);
      const c = CORES[(i * 3 + j * 2) % 4]!;
      const s = 0.88 + ruido(u * 30, v * 30, 21, 30) * 0.06;
      const [r, g, b, a] = vidro(u, v);
      return [...misto([r, g, b], [c[0] * s, c[1] * s, c[2] * s], painel), a * (1 - painel)] as Ponto;
    };
  })(),
  // Pedra creme com janelas escuras de moldura amarela.
  creme: (u, v) => {
    const [fx, fy] = [resto(u * 4), resto(v * 4)];
    const s = 0.9 + fractal(u * 5, v * 5, 4, 24, 5) * 0.2 - faixa(fy, 0, 0.03) * 0.25;
    const moldura = faixa(fx, 0.22, 0.78) * faixa(fy, 0.2, 0.82);
    const vidro = faixa(fx, 0.27, 0.73) * faixa(fy, 0.25, 0.78) * (1 - faixa(fx, 0.485, 0.515)) * (1 - faixa(fy, 0.5, 0.53));
    const parede: Cor = [0.44 * s, 0.4 * s, 0.36 * s];
    const aceso = sorte(Math.floor(u * 4), Math.floor(v * 4), 26) * 0.12;
    const c = misto(misto(parede, [0.56, 0.5, 0.3], moldura), [0.05 + aceso, 0.06 + aceso, 0.12 + aceso], vidro);
    return [...c, vidro * 0.6] as Ponto;
  },
  // Vidro quase preto entre costelas de metal.
  preto: janelas(10, 4, { vidro: [[0.02, 0.025, 0.05], [0.1, 0.13, 0.26]], moldura: [0.2, 0.22, 0.32], claro: 0.7, esquadria: 0.09, peitoril: 0.16, sombra: 0.3, grosso: 5 }),
  // Vidro violeta com montantes finos.
  violeta: janelas(5, 8, { vidro: [[0.24, 0.25, 0.42], [0.46, 0.49, 0.74]], moldura: [0.64, 0.67, 0.85], claro: 0.6, esquadria: 0.04, peitoril: 0.05, sombra: 0.15 }),
  // Vidro azul-acinzentado da torre que cai, com a grade clara e fina.
  ciano: janelas(6, 6, { vidro: [[0.14, 0.18, 0.27], [0.32, 0.38, 0.5]], moldura: [0.66, 0.72, 0.84], claro: 0.9, esquadria: 0.03, peitoril: 0.032, sombra: 0.1, reflete: 1, grosso: 3 }),
  // Térreo: vitrines entre colunas, rodapé e uma marquise.
  loja: (u, v) => {
    const x = u * 3;
    const fx = resto(x);
    const vitrine = faixa(fx, 0.09, 0.91) * faixa(v, 0.1, 0.72);
    const montante = Math.max(faixa(resto(fx * 3 - 0.27), 0.485, 0.515, 0.03), faixa(v, 0.545, 0.565));
    const porta = Math.floor(x) === 1 ? faixa(fx, 0.38, 0.62) * faixa(v, 0.02, 0.56) : 0;
    const s = 0.86 + ruido(u * 60, v * 24, 27, 12) * 0.07;
    const pedra: Cor = [0.4 * s, 0.42 * s, 0.52 * s];
    const letreiro = faixa(fx, 0.12, 0.88) * faixa(v, 0.78, 0.94);
    const tintas: Cor[] = [[0.2, 0.23, 0.33], [0.36, 0.2, 0.2], [0.22, 0.31, 0.33]];
    const dentro = misto([0.02, 0.025, 0.05], [0.17, 0.2, 0.32], limitar(0.35 + fractal(u * 6, v * 3, 3, 28, 6) + (0.4 - v) * 0.5, 0, 1));
    let c = misto(pedra, dentro, vitrine);
    c = misto(c, [0.58, 0.62, 0.74], montante * vitrine);
    c = misto(c, tintas[Math.floor(x) % 3]!, letreiro);
    c = misto(c, [0.04, 0.05, 0.09], porta);
    return [...c, Math.max(vitrine * (1 - montante), porta) * 0.55] as Ponto;
  },
  lisa: (u, v) => {
    const s = 0.52 + fractal(u * 4, v * 4, 4, 30, 4) * 0.2 - faixa(resto(u * 4), 0, 0.012) * 0.16 - faixa(resto(v * 4), 0, 0.012) * 0.16;
    return [s * 0.94, s * 0.96, s * 1.08, 0];
  },
};

export type Fachadas = Record<Fachada, MeshPhongMaterial>;

export function criarFachadas(): Fachadas {
  const prontas = Object.entries(PINTURAS).map(([nome, pintura]) => {
    const mapa: Texture = pintarTextura(LADO, LADO, pintura);
    const m = material({ map: mapa, vertexColors: true, reflete: nome === 'lisa' ? 0 : 0.7, balanca: true, parede: true, boia: true, shininess: 40, specular: '#30364a' });
    m.name = nome;
    return [nome, m];
  });
  return Object.fromEntries(prontas) as Fachadas;
}
