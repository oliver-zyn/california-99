import { BufferAttribute, BufferGeometry, type DataTexture } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio } from '../../motor/sorteio';

/** 0 é a planta de perto, inteira; 2 é a de longe, com poucos triângulos. As três nascem iguais. */
export type Detalhe = 0 | 1 | 2;

type Ponto = readonly [number, number, number];

const FLORES_POR_METRO = 10;
const FOLHAS_POR_FLOR = 6;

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

function folha(m: Montagem, s: Sorteio, x: number, z: number, detalhe: Detalhe): void {
  const rumo = s.entre(0, TAU);
  const comprido = s.entre(0.17, 0.36);
  const largo = comprido * s.entre(0.13, 0.21);
  const pe = s.entre(0.01, 0.22);
  const sobe = s.entre(0.25, 1.05);
  const cai = s.entre(0.2, 1);
  const claro = s.entre(0.45, 1.15);
  const amarelo = s.valor() ** 2;
  const torce = s.entre(-0.7, 0.7);
  if (detalhe === 2 && s.chance(0.62)) return;
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const eixo = (t: number): Ponto => {
    const fora = comprido * t * (1 - 0.25 * t * cai);
    return [x + dx * fora, pe + comprido * (sobe * t - cai * t * t * 0.8), z + dz * fora];
  };
  m.centro = [x, 0, z];
  m.petala = 0;
  const linhas = detalhe === 0 ? 6 : detalhe === 1 ? 3 : 2;
  const colunas = detalhe === 0 ? 3 : 2;
  const inicio = m.posicoes.length / 3;
  for (let j = 0; j < linhas; j++) {
    const t = linhas === 2 ? j : j / (linhas - 1);
    const [cx, cy, cz] = eixo(t);
    const inclina = sobe - 1.6 * cai * t;
    const meia = largo * (linhas === 2 ? 1.5 * (1 - j) + 0.1 : linhas === 3 ? [0.35, 1.05, 0.04][j]! : Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.09)) ** 0.9 + 0.02);
    for (let i = 0; i < colunas; i++) {
      const u = colunas === 3 ? i - 1 : i * 2 - 1;
      // A folha é dobrada na nervura e torce para a ponta.
      const giro = torce * t;
      const lado = u * meia;
      const y = Math.max(0.008, cy + Math.abs(u) * meia * 0.42 + lado * Math.sin(giro));
      const n = 1 / Math.hypot(inclina, 1, u * 0.45);
      const nx = (-dx * inclina - dz * -u * 0.45) * n;
      const nz = (-dz * inclina - dx * u * 0.45) * n;
      const luz = sombraDoChao(y) * claro * (u === 0 ? 1.25 : 0.95) * (0.62 + 0.5 * t);
      m.ponto(
        [cx + dz * lado * Math.cos(giro), y, cz - dx * lado * Math.cos(giro)],
        [nx, n, nz],
        [misturar(0.09, 0.32, amarelo) * luz, 0.52 * luz, misturar(0.2, 0.1, amarelo) * luz],
      );
    }
  }
  m.grade(inicio, colunas, linhas);
}

function flor(m: Montagem, s: Sorteio, x: number, z: number, detalhe: Detalhe): void {
  const altura = s.entre(0.3, 0.54);
  const [tx, tz] = [s.entre(-0.1, 0.1), s.entre(-0.1, 0.1)];
  const raio = s.entre(0.044, 0.07);
  const alto = raio * s.entre(1.25, 1.75);
  const abre = s.chance(0.22) ? s.entre(1.25, 1.7) : s.entre(0.62, 1.05);
  const tom = s.valor();
  const gira = s.entre(0, TAU);
  const [ix, iz] = [s.entre(-0.45, 0.45), s.entre(-0.45, 0.45)];
  const base: Ponto = [x + tx, altura, z + tz];

  // Haste.
  m.centro = [x, 0, z];
  m.petala = 0;
  if (detalhe < 2) {
    const aneis = detalhe === 0 ? 5 : 2;
    const lados = detalhe === 0 ? 4 : 2;
    const inicio = m.posicoes.length / 3;
    for (let j = 0; j < aneis; j++) {
      const t = j / (aneis - 1);
      const curva = t * t;
      for (let i = 0; i < lados; i++) {
        const a = lados === 2 ? i * Math.PI + gira : (i / (lados - 1)) * TAU;
        const [c, d] = [Math.cos(a), Math.sin(a)];
        const y = t * altura;
        const luz = sombraDoChao(y) * 0.95;
        m.ponto([x + tx * curva + c * 0.0042, y, z + tz * curva + d * 0.0042], [c, 0.25, d], [0.24 * luz, 0.5 * luz, 0.12 * luz]);
      }
    }
    m.grade(inicio, lados, aneis);
  }

  m.centro = base;
  m.petala = 1;
  const pintar = (v: number, escuro: number): Ponto => {
    // Vermelho no fundo do copo, laranja na borda; umas puxam para o amarelo.
    const f = degrau(0, 0.75, v);
    return [misturar(0.62, 1, f) * escuro, misturar(0.1, misturar(0.36, 0.56, tom ** 3), f) * escuro, misturar(0.01, 0.045 + 0.09 * tom, f) * escuro];
  };
  const petalas = 4;
  const colunas = detalhe === 0 ? 5 : 2;
  const linhas = detalhe === 0 ? 4 : 2;
  for (let k = 0; k < petalas; k++) {
    if (detalhe === 2 && k % 2) continue;
    const meio = gira + (k / petalas) * TAU;
    const dentro = k % 2 ? 0.9 : 1.04;
    const inicio = m.posicoes.length / 3;
    for (let j = 0; j < linhas; j++) {
      const v = j / (linhas - 1);
      for (let i = 0; i < colunas; i++) {
        const u = (i / (colunas - 1)) * 2 - 1;
        const a = meio + u * (detalhe === 2 ? 1.5 : 0.98) * (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.5));
        const babado = detalhe ? 0 : 0.07 * Math.sin(u * 6 + k * 2 + tom * 9) * v * v;
        const r = raio * dentro * (0.12 + (0.55 + 0.5 * abre) * Math.sin(Math.min(1, v * 0.9) * Math.PI * 0.5) ** 0.8 + babado);
        const h = alto * v * (1.12 - 0.42 * Math.max(0, abre - 1)) * (1 - 0.3 * u * u * v);
        const [c, d] = [Math.sin(a), Math.cos(a)];
        const p: Ponto = [base[0] + c * r + ix * h, base[1] + h - (c * ix + d * iz) * r * 0.8, base[2] + d * r + iz * h];
        const n = 1 / Math.hypot(1, 0.55);
        m.ponto(p, [c * n, 0.55 * n, d * n], pintar(v, 0.86 + 0.18 * (1 - Math.abs(u)) + (k % 2 ? -0.1 : 0)));
      }
    }
    m.grade(inicio, colunas, linhas);
  }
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
      for (let k = 0; k < FOLHAS_POR_FLOR; k++) {
        const [fx, fz] = [x + daPlanta.entre(-0.17, 0.17), z + daPlanta.entre(-0.17, 0.17)];
        folha(m, new Sorteio(semente * 15485863 + i * 16 + k), fx, fz, detalhe);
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
