import type { DataTexture } from 'three';
import { degrau, limitar, misturar } from '../../../motor/contas';
import { pintarRelevo, pintarTextura } from '../../../motor/efeitos/texturas';
import { fractal, ruido } from '../../../motor/sorteio';
import { semTela } from '../modelos';
import { escrever, type Texto } from './letras';

type Cor = readonly [number, number, number];

/** Nos testes a textura não aparece: basta existir. */
const lado = (n: number) => (semTela ? 4 : n);
const cor = (hex: string): Cor => [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255) as unknown as Cor;
const vezes = (c: Cor, k: number): Cor => [c[0] * k, c[1] * k, c[2] * k];
const entre = (a: Cor, b: Cor, t: number): Cor => [misturar(a[0], b[0], t), misturar(a[1], b[1], t), misturar(a[2], b[2], t)];
const acaso = (i: number, j: number, semente: number) => ruido(i * 7.31 + 0.5, j * 5.17 + 0.5, semente) * 0.5 + 0.5;
/** 1 dentro da faixa de `a` a `b`, com a borda macia. */
const faixa = (v: number, a: number, b: number, borda = 0.004) => degrau(a - borda, a + borda, v) * (1 - degrau(b - borda, b + borda, v));

/** Asfalto granulado do clipe: brita clara e piche escuro. 6 m de lado. */
export function pintarAsfalto(): DataTexture {
  const n = lado(1024);
  return pintarTextura(n, n, (u, v) => {
    const brita = fractal(u * 170, v * 170, 2, 3, 170);
    const grao = fractal(u * 64, v * 64, 3, 4, 64);
    const mancha = fractal(u * 5, v * 5, 4, 5, 5);
    const pedra = Math.max(0, ruido(u * 130, v * 130, 12, 130) - 0.3) * 0.4;
    const furo = Math.max(0, ruido(u * 80, v * 80, 13, 80) - 0.5) * 0.45;
    const g = 0.74 + brita * 0.24 + grao * 0.12 + mancha * 0.05 + pedra - furo;
    return [g * 1.02, g, g * 0.98];
  });
}

/** Concreto com manchas e poros. 5 m de lado. */
export function pintarConcreto(): DataTexture {
  const n = lado(512);
  return pintarTextura(n, n, (u, v) => {
    const g = 0.86 + fractal(u * 5, v * 5, 5, 21, 5) * 0.24 + ruido(u * 120, v * 120, 22, 120) * 0.05 - Math.max(0, fractal(u * 26, v * 5, 3, 23, 5) - 0.1) * 0.22;
    return [g, g * 0.99, g * 0.97];
  });
}

/** Lajes de calçada de 1,5 m, com junta. 6 m de lado. */
export function pintarCalcada(): DataTexture {
  const n = lado(512);
  return pintarTextura(n, n, (u, v) => {
    const [x, y] = [(u * 4) % 1, (v * 4) % 1];
    const junta = Math.min(x, 1 - x, y, 1 - y);
    const laje = acaso(Math.floor(u * 4), Math.floor(v * 4), 31) * 0.12;
    const g = (0.8 + laje + fractal(u * 9, v * 9, 4, 32, 9) * 0.2 + ruido(u * 110, v * 110, 33, 110) * 0.05) * (0.55 + 0.45 * degrau(0.006, 0.022, junta));
    return [g, g * 0.985, g * 0.97];
  });
}

const VIDRO_CLARO = cor('#a9c9e6');
const VIDRO_FUNDO = cor('#5b7fa6');

/** Vidro com reflexo torto do céu; umas janelas têm persiana. `x` e `y` de 0 a 1 dentro do vidro. */
function vidro(x: number, y: number, i: number, j: number, semente: number, claro = VIDRO_CLARO, fundo = VIDRO_FUNDO): Cor {
  const sorte = acaso(i, j, semente);
  const onda = fractal(x * 1.3 + i * 3.7, y * 1.6 + j * 2.9, 3, semente + 1);
  let c = entre(fundo, claro, limitar(0.35 + y * 0.4 + onda * 0.9 + (sorte - 0.5) * 0.5, 0, 1));
  if (sorte > 0.62 && y > 1 - (sorte - 0.5) * 1.5) c = entre(c, [0.86, 0.85, 0.8], 0.62 + 0.12 * Math.sin(y * 90));
  return c;
}

/** Tijolo vermelho com janelas grandes: 4 vãos por 4 andares. */
export function pintarTijolo(parede: string, moldura = '#d9d3cb'): DataTexture {
  const n = lado(768);
  const [barro, borda] = [cor(parede), cor(moldura)];
  return pintarTextura(n, n, (u, v) => {
    const [i, j] = [Math.floor(u * 4), Math.floor(v * 4)];
    const [x, y] = [(u * 4) % 1, (v * 4) % 1];
    const fiada = Math.floor(v * 160);
    const [tx, ty] = [(u * 76 + (fiada % 2) * 0.5) % 1, (v * 160) % 1];
    const tijolo = 0.86 + acaso(Math.floor(u * 76 + (fiada % 2) * 0.5) % 76, fiada, 41) * 0.22 + fractal(u * 5, v * 5, 4, 42, 5) * 0.22;
    let c = vezes(barro, tijolo * (tx < 0.07 || ty < 0.16 ? 0.82 : 1));
    // Verga clara em cima e peitoril embaixo.
    if (faixa(x, 0.2, 0.8) > 0.5 && faixa(y, 0.2, 0.86) > 0.5) c = borda;
    if (faixa(x, 0.16, 0.84) > 0.5 && faixa(y, 0.16, 0.2) > 0.5) c = vezes(borda, 0.92);
    if (faixa(x, 0.16, 0.84) > 0.5 && faixa(y, 0.13, 0.16) > 0.5) c = vezes(barro, 0.45);
    const [vx, vy] = [(x - 0.24) / 0.52, (y - 0.24) / 0.58];
    if (vx > 0 && vx < 1 && vy > 0 && vy < 1) {
      const montante = Math.abs(vx - 0.5) < 0.025 || Math.abs(vy - 0.56) < 0.022;
      c = montante ? vezes(borda, 0.95) : vidro(vx, vy, i, j, 43);
      if (!montante) c = vezes(c, 0.62 + 0.38 * degrau(0, 0.12, Math.min(vx, 1 - vy)));
    }
    return c;
  });
}

/** Janela saliente do clipe: painel verde-azulado, vidro grande e viga escura em cada andar. 2 vãos por 4 andares. */
export function pintarSacada(): DataTexture {
  const n = lado(512);
  const [painel, viga] = [cor('#5c7f88'), cor('#2f3a48')];
  return pintarTextura(n, n, (u, v) => {
    const [i, j] = [Math.floor(u * 2), Math.floor(v * 4)];
    const [x, y] = [(u * 2) % 1, (v * 4) % 1];
    const sujo = 0.9 + fractal(u * 4, v * 8, 4, 51, 4) * 0.25;
    let c = vezes(painel, sujo);
    if (y > 0.9 || y < 0.05) c = vezes(viga, sujo);
    const [vx, vy] = [(x - 0.09) / 0.82, (y - 0.24) / 0.6];
    if (vx > 0 && vx < 1 && vy > 0 && vy < 1) {
      const montante = Math.abs(vx - 0.5) < 0.016 || vx < 0.02 || vx > 0.98 || Math.abs(vy - 0.26) < 0.02;
      c = montante ? vezes(viga, 1.15) : vidro(vx, vy, i, j, 52, cor('#9cc6cf'), cor('#3f6a78'));
    }
    return c;
  });
}

/** Pedra clara com janelas fundas e escuras: 4 vãos por 4 andares. */
export function pintarPedra(parede = '#b9b2ac'): DataTexture {
  const n = lado(512);
  const pedra = cor(parede);
  return pintarTextura(n, n, (u, v) => {
    const [i, j] = [Math.floor(u * 4), Math.floor(v * 4)];
    const [x, y] = [(u * 4) % 1, (v * 4) % 1];
    const g = 0.9 + fractal(u * 6, v * 6, 4, 61, 6) * 0.2 - Math.max(0, fractal(u * 24, v * 4, 3, 62, 4)) * 0.16;
    let c = vezes(pedra, g * (y > 0.955 ? 0.78 : 1));
    const [vx, vy] = [(x - 0.28) / 0.44, (y - 0.22) / 0.56];
    if (vx > -0.08 && vx < 1.08 && vy > -0.1 && vy < 1.05) c = vezes(pedra, vy < 0 ? 1.12 : 0.66);
    if (vx > 0 && vx < 1 && vy > 0 && vy < 1) {
      const montante = Math.abs(vx - 0.5) < 0.03 || Math.abs(vy - 0.5) < 0.025;
      c = montante ? [0.42, 0.42, 0.46] : vezes(vidro(vx, vy, i, j, 63, cor('#7d93b8'), cor('#1c2234')), 0.5 + 0.5 * degrau(0, 0.2, 1 - vy));
    }
    return c;
  });
}

/** Torre de escritório: faixas de vidro azul e lajes claras. 4 vãos por 4 andares. */
export function pintarTorre(laje: string, claro: string, fundo: string, montantes = 1): DataTexture {
  const n = lado(512);
  const [l, c1, c0] = [cor(laje), cor(claro), cor(fundo)];
  return pintarTextura(n, n, (u, v) => {
    const [i, j] = [Math.floor(u * 8), Math.floor(v * 4)];
    const [x, y] = [(u * 8) % 1, (v * 4) % 1];
    if (y < 0.3 || x < 0.1 * montantes) return vezes(l, 0.92 + fractal(u * 8, v * 8, 3, 71, 8) * 0.16);
    return vezes(vidro(x, (y - 0.3) / 0.7, i, j, 72, c1, c0), 0.65 + 0.35 * degrau(0.3, 0.42, 1.3 - y));
  });
}

/** Fachada em grade vista de longe, 8 vãos por 8 andares: janela funda, sombra da verga e uma laje a cada andar. */
export function pintarGrade(parede: string, claro: string, fundo: string, { vidros = [0.2, 0.8, 0.2, 0.8], laje = 1.08, montante = true } = {}): DataTexture {
  const n = lado(512);
  const [p, c1, c0] = [cor(parede), cor(claro), cor(fundo)];
  const [x0, x1, y0, y1] = vidros as [number, number, number, number];
  return pintarTextura(n, n, (u, v) => {
    const [i, j] = [Math.floor(u * 8), Math.floor(v * 8)];
    const [x, y] = [(u * 8) % 1, (v * 8) % 1];
    const [vx, vy] = [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)];
    if (vx <= 0 || vx >= 1 || vy <= 0 || vy >= 1) {
      const sujo = 0.95 + fractal(u * 6, v * 6, 4, 151, 6) * 0.14 - Math.max(0, fractal(u * 40, v * 3, 3, 152, 3)) * 0.1;
      return vezes(p, sujo * (y < 0.07 ? 0.78 : y > 0.93 ? laje : 1));
    }
    if (montante && Math.abs(vx - 0.5) < 0.035) return vezes(p, 0.8);
    const sorte = acaso(i, j, 153);
    const c = entre(c0, c1, limitar(0.15 + sorte * 0.55 + vy * 0.25, 0, 1));
    // Persiana em umas, sombra da verga em todas.
    const persiana = sorte > 0.7 && vy > 1 - (sorte - 0.6) * 2;
    return vezes(persiana ? entre(c, p, 0.7) : c, 0.6 + 0.4 * degrau(0, 0.22, Math.min(1 - vy, vx * 1.4)));
  });
}

/** Térreo com vitrines: 4 vãos de 4 m por 1 andar. */
export function pintarLoja(): DataTexture {
  const [l, a] = [lado(1024), lado(256)];
  const toldos = ['#8f2f2a', '#2f5a52', '#33406e', '#a8863a'].map(cor);
  return pintarTextura(l, a, (u, v) => {
    const i = Math.floor(u * 4);
    const x = (u * 4) % 1;
    const g = 0.92 + fractal(u * 16, v * 4, 4, 81, 4) * 0.2;
    if (x < 0.07 || x > 0.93) return vezes([0.6, 0.56, 0.62], g);
    if (v > 0.9) return vezes([0.5, 0.47, 0.52], g);
    if (v > 0.72) return vezes(toldos[i]!, g * (0.8 + 0.2 * (Math.floor(x * 12) % 2)));
    if (v < 0.12) return vezes([0.32, 0.31, 0.36], g);
    const porta = i % 2 === 0 && x > 0.4 && x < 0.6;
    if (Math.abs(x - 0.4) < 0.008 || Math.abs(x - 0.6) < 0.008 || (porta && v < 0.2)) return [0.6, 0.6, 0.64];
    const cartaz = !porta && acaso(Math.floor(x * 9), i, 82) > 0.7 && v > 0.3 && v < 0.55 && (x * 9) % 1 > 0.2;
    if (cartaz) return entre(vezes(toldos[(i + 1) % 4]!, 1.4), [0.9, 0.88, 0.8], ruido(x * 60, v * 40, 83) > 0 ? 0.7 : 0);
    const dentro = 0.1 + 0.16 * degrau(0.72, 0.2, v) * (0.5 + fractal(u * 30, v * 6, 3, 84)) + Math.max(0, fractal(x * 2 + v, v, 2, 85)) * 0.35;
    return [dentro * 0.95, dentro, dentro * 1.25];
  });
}

/** Terra, capim e folha seca da colina. 9 m de lado. */
export function pintarMato(): DataTexture {
  const n = lado(1024);
  const [seco, verde, terra] = [cor('#8a7434'), cor('#46562a'), cor('#6e4c2c')];
  return pintarTextura(n, n, (u, v) => {
    const a = fractal(u * 7, v * 7, 5, 91, 7);
    const b = fractal(u * 11, v * 11, 5, 92, 11);
    const fio = fractal(u * 90, v * 44, 3, 93, 22) * 0.5 + ruido(u * 170, v * 170, 94, 170) * 0.28;
    const c = entre(entre(seco, verde, degrau(-0.12, 0.2, a)), terra, degrau(0.12, 0.34, b));
    return vezes(c, 0.92 + fio * 0.9 + a * 0.3);
  });
}

/** Rocha quase preta com veios quentes deitados e fendas, como o corte da estrada no clipe. 14 m de lado. */
export function pintarRocha(): DataTexture {
  const n = lado(1024);
  const [clara, funda, ferrugem] = [cor('#4a4a44'), cor('#14161a'), cor('#8a5426')];
  return pintarTextura(n, n, (u, v) => {
    const torce = fractal(u * 4, v * 4, 4, 101, 4) * 0.12;
    const camada = fractal(u * 3, (v + torce) * 22, 5, 102, 1) + 0.5 * fractal(u * 9, (v + torce) * 60, 3, 103, 3);
    const fenda = Math.abs(fractal(u * 6 + torce, v * 6, 4, 104, 6));
    const veio = degrau(0.2, 0.42, camada + 0.5 * fractal(u * 5, v * 5, 3, 105, 5));
    const c = entre(entre(funda, clara, limitar(0.42 + camada * 0.9, 0, 1)), ferrugem, veio * 0.75);
    return vezes(c, (0.5 + 0.55 * degrau(0, 0.07, fenda)) * (0.95 + ruido(u * 120, v * 120, 106, 120) * 0.14));
  });
}

export const relevoDaAgua = (): DataTexture =>
  pintarRelevo(lado(256), (u, v) => fractal(u * 6, v * 6, 5, 111, 6) + 0.3 * Math.abs(ruido(u * 16, v * 8, 112, 8)), 3.2);

/** Escreve `linhas` de texto num retângulo, de cima para baixo, e devolve quanto o ponto está dentro da letra. */
export function gravar(linhas: readonly string[], proporcao: number, { peso = 0.52, margem = 0.12, altura = 0.62 } = {}): (u: number, v: number, sobra?: number) => number {
  const textos: Texto[] = linhas.map(l => escrever(l));
  const folga = proporcao * (1 - margem * 2);
  const linha = 1 / linhas.length;
  return (u, v, sobra = 0) => {
    const k = Math.min(linhas.length - 1, Math.floor((1 - v) / linha));
    const t = textos[k]!;
    const escala = Math.min(folga / (t.largura + 1), (linha * altura) / 6);
    const x = ((u - 0.5) * proporcao) / escala + t.largura / 2;
    const y = (v - (1 - (k + 0.5) * linha)) / escala + 3;
    if (y < -1.5 || y > 7.5) return 0;
    const d = t.distancia(x, y);
    const borda = 0.1;
    return 1 - degrau(peso + sobra - borda, peso + sobra + borda, d);
  };
}

/** Painel de lâmpadas âmbar do pedágio. */
export function pintarPainel(texto: string): DataTexture {
  const letra = gravar([texto], 6, { margem: 0.05, altura: 0.6, peso: 0.55 });
  const [l, a] = [lado(1152), lado(192)];
  const [nx, ny] = [144, 24];
  return pintarTextura(l, a, (u, v) => {
    const [x, y] = [(u * nx) % 1, (v * ny) % 1];
    const acesa = letra((Math.floor(u * nx) + 0.5) / nx, (Math.floor(v * ny) + 0.5) / ny) > 0.45;
    const bola = 1 - degrau(0.3, 0.52, Math.hypot(x - 0.5, y - 0.5));
    return acesa ? entre([0.24, 0.05, 0.02], [1, 0.42, 0.1], bola) : entre([0.03, 0.025, 0.05], [0.09, 0.07, 0.1], bola);
  });
}

/** Placa de estrada: letras claras com borda sobre fundo liso. */
export function pintarPlaca(linhas: readonly string[], proporcao: number, fundo: string, letra: string, altura = 192): DataTexture {
  const escrita = gravar(linhas, proporcao);
  const [f, c] = [cor(fundo), cor(letra)];
  return pintarTextura(semTela ? 4 : Math.round(altura * proporcao), lado(altura), (u, v) => {
    const [x, y] = [Math.min(u, 1 - u) * proporcao, Math.min(v, 1 - v)];
    const borda = faixa(Math.min(x, y), 0.04, 0.065);
    const sujo = 0.93 + fractal(u * 5 * proporcao, v * 5, 3, 121) * 0.16;
    return vezes(entre(f, c, Math.max(borda, escrita(u, v))), sujo);
  });
}

/** Listras de obra em diagonal. */
export function pintarListras(a: string, b: string): DataTexture {
  const n = lado(128);
  const [ca, cb] = [cor(a), cor(b)];
  return pintarTextura(n, n, (u, v) => {
    const t = (u + v) % 1;
    const k = degrau(0, 0.02, t) * (1 - degrau(0.5, 0.52, t));
    return vezes(entre(ca, cb, k), 0.92 + fractal(u * 6, v * 6, 3, 131, 6) * 0.2);
  });
}

/** Massa da rosquinha com o nome em volta do furo. `u` dá a volta grande e `v`, a volta do gomo. */
export function pintarRosquinha(emCima: string, embaixo: string): DataTexture {
  const [massa, casca, creme] = [cor('#c4a062'), cor('#9a7440'), cor('#f6ecc6')];
  const palavras = [escrever(emCima, 1.5), escrever(embaixo, 1.5)];
  return pintarTextura(lado(2048), lado(512), (u, v) => {
    const assado = fractal(u * 24, v * 6, 4, 141, 6);
    // Meio da face da frente em v = 0,5 depois do giro do modelo; a borda de fora e a do furo são mais queimadas.
    const c = entre(massa, casca, limitar(0.2 + assado * 1.1 + 0.4 * Math.abs(Math.cos(v * Math.PI * 2)) ** 3, 0, 1));
    let dentro = 0;
    let sombra = 0;
    for (const [i, t] of palavras.entries()) {
      // Em cima lê da esquerda para a direita; embaixo, também, com a letra em pé.
      const centro = i ? 0.75 : 0.25;
      let du = u - centro;
      if (du > 0.5) du -= 1;
      if (du < -0.5) du += 1;
      for (const [face, sentido] of [[0.25, 1], [0.75, -1]] as const) {
        const dv = v - face;
        if (Math.abs(dv) > 0.2) continue;
        // 34 m de volta no meio do gomo; 13,2 m em volta do gomo.
        const [x, y] = [(-du * sentido * 34) / 0.36, (-dv * sentido * 13.2) / 0.36];
        const [lx, ly] = i ? [-x + t.largura / 2, -y + 3] : [x + t.largura / 2, y + 3];
        const d = t.distancia(lx, ly);
        dentro = Math.max(dentro, 1 - degrau(0.62, 0.78, d));
        sombra = Math.max(sombra, 1 - degrau(0.8, 1.2, d));
      }
    }
    return entre(entre(vezes(c, 1), vezes(casca, 0.55), sombra * 0.8), creme, dentro);
  });
}
