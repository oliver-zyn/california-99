import { BufferAttribute, BufferGeometry, type DataTexture } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio } from '../../motor/sorteio';

/** 0 é a planta de perto, inteira; 2 é a de longe, com poucos triângulos. As três nascem iguais. */
export type Detalhe = 0 | 1 | 2;

type Ponto = readonly [number, number, number];

const FLORES_POR_METRO = 10;
const RAMOS_POR_FLOR = 3;

/** Lista de triângulos crescendo: posição, normal, cor e o ponto de onde a flor abre. */
class Montagem {
  readonly posicoes: number[] = [];
  readonly normais: number[] = [];
  readonly cores: number[] = [];
  /** x, y, z do miolo da flor (ou do pé da folha) e 1 se é pétala. */
  readonly centros: number[] = [];
  readonly indices: number[] = [];
  centro: Ponto = [0, 0, 0];
  petala = 0;

  ponto(p: Ponto, n: Ponto, c: Ponto): number {
    this.posicoes.push(...p);
    this.normais.push(...n);
    this.cores.push(...c);
    this.centros.push(...this.centro, this.petala);
    return this.posicoes.length / 3 - 1;
  }

  /** Costura uma grade de `colunas` × `linhas` pontos que começa em `inicio`. */
  grade(inicio: number, colunas: number, linhas: number): void {
    for (let j = 0; j < linhas - 1; j++) {
      for (let i = 0; i < colunas - 1; i++) {
        const k = inicio + j * colunas + i;
        this.indices.push(k, k + 1, k + colunas, k + 1, k + colunas + 1, k + colunas);
      }
    }
  }
}

/** Escurece perto do chão: embaixo da folhagem é quase preto. */
const sombraDoChao = (y: number) => 0.05 + 0.95 * degrau(0.02, 0.34, y);

/** Talo fino em arco: um quadrado de lado de perto, uma fita de longe. */
function talo(m: Montagem, de: Ponto, meio: Ponto, ate: Ponto, grosso: number, detalhe: Detalhe): void {
  if (detalhe === 2) return;
  const aneis = detalhe === 0 ? 6 : 3;
  const lados = detalhe === 0 ? 4 : 2;
  const inicio = m.posicoes.length / 3;
  for (let j = 0; j < aneis; j++) {
    const t = j / (aneis - 1);
    const [p0, p1, p2] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    const c = [0, 1, 2].map(e => p0 * de[e]! + p1 * meio[e]! + p2 * ate[e]!);
    const luz = sombraDoChao(c[1]!);
    for (let i = 0; i < lados; i++) {
      const a = lados === 2 ? i * Math.PI + de[0] * 9 : (i / (lados - 1)) * TAU;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      m.ponto([c[0]! + x * grosso, c[1]!, c[2]! + z * grosso], [x, 0.4, z], [0.2 * luz, 0.44 * luz, 0.09 * luz]);
    }
  }
  m.grade(inicio, lados, aneis);
}

/** Folhinha oval e pontuda, dobrada na nervura. */
function folhinha(m: Montagem, s: Sorteio, pe: Ponto, rumo: number, comprido: number, detalhe: Detalhe): void {
  const sobe = s.entre(-0.1, 0.95);
  const cai = s.entre(0.3, 1.1);
  const meia = comprido * s.entre(0.15, 0.23);
  const claro = s.entre(0.4, 1.2);
  const amarelo = s.valor() ** 3;
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const em = (t: number, u: number): Ponto => {
    const largo = u * meia * (t >= 1 ? 0 : Math.sin(Math.PI * t ** 0.72) + 0.06);
    return [pe[0] + dx * comprido * t + dz * largo, Math.max(0.006, pe[1] + comprido * (sobe * t - cai * t * t * 0.7) + Math.abs(largo) * 0.45), pe[2] + dz * comprido * t - dx * largo];
  };
  const por = (t: number, u: number) => {
    const p = em(t, u);
    const inclina = sobe - 1.4 * cai * t;
    const n = 1 / Math.hypot(inclina, 1, u * 0.7);
    // A nervura clara e a borda escura recortam a folha mesmo de longe.
    const luz = sombraDoChao(p[1]) * claro * (u === 0 ? 1.2 : 0.82) * (0.6 + 0.55 * t);
    return m.ponto(p, [(-dx * inclina - dz * u * 0.7) * n, n, (-dz * inclina + dx * u * 0.7) * n], [misturar(0.06, 0.26, amarelo) * luz, 0.5 * luz, misturar(0.13, 0.07, amarelo) * luz]);
  };
  if (detalhe === 0) {
    const inicio = m.posicoes.length / 3;
    for (let j = 0; j < 5; j++) for (const u of [-1, 0, 1]) por(j / 4, u);
    m.grade(inicio, 3, 5);
    return;
  }
  const [a, b, c, d] = [por(0, 0), por(0.4, -1), por(0.4, 1), por(1, 0)];
  m.indices.push(a, c, b, b, c, d);
}

/** Ramo fino e arqueado com folhas miúdas dos dois lados: entre eles sobra preto. */
function ramo(m: Montagem, s: Sorteio, x: number, z: number, detalhe: Detalhe): void {
  const rumo = s.entre(0, TAU);
  const comprido = s.entre(0.16, 0.36);
  const alto = s.entre(0.1, 0.36);
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const de: Ponto = [x, 0, z];
  const meio: Ponto = [x + dx * comprido * 0.25, alto * 1.35, z + dz * comprido * 0.25];
  const ate: Ponto = [x + dx * comprido, alto * 0.95, z + dz * comprido];
  m.centro = de;
  m.petala = 0;
  talo(m, de, meio, ate, 0.0028, detalhe);
  const folhas = 8;
  for (let k = 0; k < folhas; k++) {
    const sorte = new Sorteio(s.inteiro(0, 1e9));
    if (detalhe === 2 && k % 3) continue;
    const t = 0.22 + (0.78 * k) / (folhas - 1);
    const [p0, p1, p2] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    const pe: Ponto = [p0 * de[0] + p1 * meio[0] + p2 * ate[0], p1 * meio[1] + p2 * ate[1], p0 * de[2] + p1 * meio[2] + p2 * ate[2]];
    const lado = k === folhas - 1 ? 0 : (k % 2 ? 1 : -1) * sorte.entre(0.6, 1.3);
    folhinha(m, sorte, pe, rumo + lado, sorte.entre(0.07, 0.135) * (detalhe === 2 ? 1.75 : 1), detalhe);
  }
}

/** Uma das quatro pétalas da papoula. */
export interface Petala {
  raio: number;
  /** Do miolo à borda. */
  alto: number;
  /** 0 é uma taça de lados em pé; 1, um pires. */
  abre: number;
  /** Ângulo em volta do miolo. */
  meio: number;
  /** As duas de dentro são um pouco menores. */
  dentro: boolean;
  /** Muda a ondulação da borda. */
  acaso: number;
}

/** Ponto da pétala no espaço da flor, com o eixo dela em Y: `u` de -1 a 1 na largura, `v` de 0 a 1 do miolo à borda. */
export function pontoDaPetala({ raio, alto, abre, meio, dentro, acaso }: Petala, u: number, v: number): { p: Ponto; n: Ponto } {
  // A borda cai dos lados: a ponta fica redonda e entre duas pétalas abre um recorte.
  const t = v * (1 - 0.3 * Math.abs(u) ** 2.6);
  const onda = Math.sin(u * 2.6 + acaso) * t ** 3;
  const bojo = (1 - (1 - t) ** 2.2) * (1 + 0.07 * (1 - u * u)) + 0.1 * t ** 5;
  const r = raio * (dentro ? 0.88 : 1) * (0.1 + misturar(0.95 * bojo, 1.35 * t, abre) + 0.05 * onda);
  const y = alto * (misturar(t ** 1.5, 0.5 * t ** 1.4, abre) + 0.05 * onda);
  const a = meio + u * misturar(1, 0.86, abre);
  // A luz corre lisa de um lado ao outro: nem gomo nem vinco.
  const [deLado, deCima] = [misturar(0.95, 0.35, abre), misturar(0.35, 1, abre)];
  const luz = a + u * 0.3;
  const n = 1 / Math.hypot(deLado, deCima);
  return { p: [Math.cos(a) * r, y, Math.sin(a) * r], n: [Math.cos(luz) * deLado * n, deCima * n, Math.sin(luz) * deLado * n] };
}

/** Laranja quase chapado, mais fundo só no miolo. `tom` vai do vermelho ao amarelo. */
export function corDaPetala(tom: number, v: number, dentro: boolean): Ponto {
  const f = degrau(0, 0.55, v);
  const luz = misturar(0.55, 1, f) * (dentro ? 0.88 : 1);
  return [luz, misturar(0.1, misturar(0.21, 0.37, tom), f) * luz, 0.012 * luz];
}

/** Colunas e linhas de cada pétala. */
const GRADE_DA_PETALA = [[6, 6], [3, 3], [3, 2]] as const;

function flor(m: Montagem, s: Sorteio, x: number, z: number, detalhe: Detalhe): void {
  const sorte = s.valor();
  const tombada = sorte > 0.82;
  const abre = tombada ? s.entre(0.1, 0.5) : sorte < 0.5 ? s.entre(0, 0.35) : s.entre(0.6, 1);
  const altura = s.entre(0.2, 0.52) * (tombada ? 0.85 : 1);
  const rumo = s.entre(0, TAU);
  const deita = tombada ? s.entre(1.2, 2) : s.entre(0.05, 0.75);
  // Eixo da flor e dois lados.
  const eixo: Ponto = [Math.sin(rumo) * Math.sin(deita), Math.cos(deita), Math.cos(rumo) * Math.sin(deita)];
  const b: Ponto = [Math.cos(rumo), 0, -Math.sin(rumo)];
  const c: Ponto = [eixo[1] * b[2] - eixo[2] * b[1], eixo[2] * b[0] - eixo[0] * b[2], eixo[0] * b[1] - eixo[1] * b[0]];
  const foge = s.entre(0.05, 0.16);
  const base: Ponto = [x + Math.sin(rumo) * foge, altura, z + Math.cos(rumo) * foge];
  const curva = altura * (tombada ? 0.42 : 0.5);

  m.centro = [x, 0, z];
  m.petala = 0;
  talo(m, [x, 0, z], [base[0] - eixo[0] * curva, base[1] - eixo[1] * curva + (tombada ? 0.05 : 0), base[2] - eixo[2] * curva], base, 0.0036, detalhe);

  m.centro = base;
  m.petala = 1;
  // Três tamanhos, e não um só esticado: a pequena é a que acabou de abrir.
  const raio = [0.041, 0.053, 0.068][s.inteiro(0, 2)]! * s.entre(0.93, 1.07);
  const alto = raio * s.entre(1.55, 1.95);
  const [tom, gira, acaso] = [s.valor(), s.entre(0, TAU), s.entre(0, TAU)];
  const petalas = detalhe === 2 ? 2 : 4;
  const [colunas, linhas] = GRADE_DA_PETALA[detalhe];
  const noEixo = ([ex, ey, ez]: Ponto): Ponto => [b[0] * ex + eixo[0] * ey + c[0] * ez, b[1] * ex + eixo[1] * ey + c[1] * ez, b[2] * ex + eixo[2] * ey + c[2] * ez];
  for (let k = 0; k < petalas; k++) {
    const dentro = k % 2 === 1;
    const petala: Petala = { raio, alto, abre, dentro, meio: gira + (k / petalas) * TAU, acaso: acaso + k * 2.1 };
    const inicio = m.posicoes.length / 3;
    for (let j = 0; j < linhas; j++) {
      const v = j / (linhas - 1);
      for (let i = 0; i < colunas; i++) {
        // De longe só duas pétalas, cada uma dando meia-volta.
        const { p, n } = pontoDaPetala(petala, ((i / (colunas - 1)) * 2 - 1) * (detalhe === 2 ? 1.25 : 1), v);
        const [dx, dy, dz] = noEixo(p);
        m.ponto([base[0] + dx, base[1] + dy, base[2] + dz], noEixo(n), corDaPetala(tom, v, dentro));
      }
    }
    m.grade(inicio, colunas, linhas);
  }
}

/** Pétala solta, curva como uma colher e de ponta redonda, deitada no plano XZ com o pé para -Z. `u` de -1 a 1, `v` de 0 a 1. */
export function pontoDaSolta(meia: number, longa: number, u: number, v: number): { p: Ponto; n: Ponto; luz: number } {
  const t = v * (1 - 0.32 * Math.abs(u) ** 2.4);
  const largo = meia * (0.3 + 0.75 * Math.sin(Math.PI * Math.min(0.62, 0.08 + t * 0.6)));
  const p: Ponto = [u * largo, 0.42 * meia * u * u + 0.5 * longa * (t - 0.42) ** 2, (t - 0.5) * 2 * longa];
  const n = 1 / Math.hypot(0.75 * u, 1, 0.5 * (t - 0.42));
  // Um lado na sombra do outro e o pé escuro: sem isso ela seria um recorte chapado.
  return { p, n: [-0.75 * u * n, n, -0.5 * (t - 0.42) * n], luz: misturar(0.35, 1, degrau(0, 0.8, v)) * (1 - 0.35 * degrau(-0.2, 1, u)) };
}

/** Pétala caída sobre as folhas. */
function petalaCaida(m: Montagem, s: Sorteio, x: number, z: number, detalhe: Detalhe): void {
  if (detalhe === 2) return;
  const y = s.entre(0.07, 0.26);
  const rumo = s.entre(0, TAU);
  const [meia, longa] = [s.entre(0.026, 0.036), s.entre(0.03, 0.044)];
  const [ix, iz] = [s.entre(-0.45, 0.45), s.entre(-0.45, 0.45)];
  const [tom, claro] = [s.valor(), s.entre(0.65, 0.95)];
  const [sr, cr] = [Math.sin(rumo), Math.cos(rumo)];
  m.centro = [x, y, z];
  m.petala = 1;
  const inicio = m.posicoes.length / 3;
  const [colunas, linhas] = detalhe === 0 ? [5, 5] : [3, 3];
  for (let j = 0; j < linhas; j++) {
    for (let i = 0; i < colunas; i++) {
      const { p, n, luz } = pontoDaSolta(meia, longa, (i / (colunas - 1)) * 2 - 1, j / (linhas - 1));
      const [px, pz] = [cr * p[0] + sr * p[2], cr * p[2] - sr * p[0]];
      const [r, g, b] = corDaPetala(tom, 1, false);
      const k = luz * claro;
      m.ponto([x + px, y + p[1] + px * ix + pz * iz, z + pz], [cr * n[0] + sr * n[2] - ix, n[1], cr * n[2] - sr * n[0] - iz], [r * k, g * k, b * k]);
    }
  }
  m.grade(inicio, colunas, linhas);
}

function plantar(semente: number, lado: number, detalhe: Detalhe, comFlores = true): Montagem {
  const m = new Montagem();
  const s = new Sorteio(semente * 101 + 7);
  const quantas = Math.round(lado * lado * FLORES_POR_METRO);
  // Grade sacudida: denso por igual, sem fileira nem buraco.
  const passo = lado / Math.ceil(Math.sqrt(quantas));
  let i = 0;
  for (let a = passo / 2; a < lado; a += passo) {
    for (let b = passo / 2; b < lado; b += passo, i++) {
      const x = a + s.entre(-0.6, 0.6) * passo - lado / 2;
      const z = b + s.entre(-0.6, 0.6) * passo - lado / 2;
      // Um sorteio por planta: tirar detalhe de uma não muda as outras.
      const daPlanta = new Sorteio(semente * 7919 + i);
      if (comFlores && daPlanta.valor() < 0.92) flor(m, new Sorteio(semente * 104729 + i), x, z, detalhe);
      if (comFlores && daPlanta.valor() < 0.4) petalaCaida(m, new Sorteio(semente * 1299709 + i), x + daPlanta.entre(-0.15, 0.15), z + daPlanta.entre(-0.15, 0.15), detalhe);
      for (let k = 0; k < RAMOS_POR_FLOR; k++) {
        const [fx, fz] = [x + daPlanta.entre(-0.15, 0.15), z + daPlanta.entre(-0.15, 0.15)];
        ramo(m, new Sorteio(semente * 15485863 + i * 16 + k), fx, fz, detalhe);
      }
    }
  }
  return m;
}

/** Canteiro quadrado de `lado` metros, com centro na origem. */
export function criarCanteiro(semente: number, lado: number, detalhe: Detalhe): BufferGeometry {
  const m = plantar(semente, lado, detalhe);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(m.posicoes), 3));
  g.setAttribute('normal', new BufferAttribute(Int8Array.from(m.normais, n => limitar(n, -1, 1) * 127), 3, true));
  g.setAttribute('color', new BufferAttribute(Uint8Array.from(m.cores, c => limitar(c, 0, 1) * 255), 3, true));
  g.setAttribute('centro', new BufferAttribute(new Float32Array(m.centros), 4));
  g.setIndex(m.indices);
  return g;
}

/**
 * O mesmo canteiro visto de cima, desenhado ponto a ponto numa textura que se repete: é o chão
 * de quem ainda está no alto. Funciona sem navegador.
 */
export function pintarDeCima(tamanho: number, metros: number, comFlores: boolean): DataTexture {
  const m = plantar(977, metros, 1, comFlores);
  const cor = new Float32Array(tamanho * tamanho * 3);
  const alto = new Float32Array(tamanho * tamanho).fill(-1);
  for (let k = 0; k < tamanho * tamanho; k++) cor.set([0.008, 0.02, 0.01], k * 3);
  const escala = tamanho / metros;
  const { posicoes: p, normais: n, cores: c, indices } = m;
  const px = (i: number) => (p[i * 3]! + metros / 2) * escala;
  const pz = (i: number) => (p[i * 3 + 2]! + metros / 2) * escala;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, d] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const [ax, az, bx, bz, dx, dz] = [px(a), pz(a), px(b), pz(b), px(d), pz(d)];
    const area = (bx - ax) * (dz - az) - (dx - ax) * (bz - az);
    if (Math.abs(area) < 0.01) continue;
    const altura = Math.max(p[a * 3 + 1]!, p[b * 3 + 1]!, p[d * 3 + 1]!);
    // Luz do alto e da esquerda, como a do sol da fase.
    const luz = (i: number) => 0.45 + 0.75 * Math.max(0, Math.abs(n[i * 3]! * -0.35 + n[i * 3 + 1]! * 0.85 + n[i * 3 + 2]! * -0.35));
    const [la, lb, ld] = [luz(a), luz(b), luz(d)];
    for (let y = Math.floor(Math.min(az, bz, dz)); y <= Math.ceil(Math.max(az, bz, dz)); y++) {
      for (let x = Math.floor(Math.min(ax, bx, dx)); x <= Math.ceil(Math.max(ax, bx, dx)); x++) {
        const w1 = ((x - ax) * (dz - az) - (dx - ax) * (y - az)) / area;
        const w2 = ((bx - ax) * (y - az) - (x - ax) * (bz - az)) / area;
        if (w1 < -0.02 || w2 < -0.02 || w1 + w2 > 1.02) continue;
        const k = ((y + tamanho) % tamanho) * tamanho + ((x + tamanho) % tamanho);
        if (altura <= alto[k]!) continue;
        alto[k] = altura;
        const w0 = 1 - w1 - w2;
        for (let e = 0; e < 3; e++) cor[k * 3 + e] = w0 * c[a * 3 + e]! * la + w1 * c[b * 3 + e]! * lb + w2 * c[d * 3 + e]! * ld;
      }
    }
  }
  return pintarTextura(tamanho, tamanho, (u, v) => {
    const k = (Math.round(v * tamanho) * tamanho + Math.round(u * tamanho)) * 3;
    return [cor[k]!, cor[k + 1]!, cor[k + 2]!];
  });
}
