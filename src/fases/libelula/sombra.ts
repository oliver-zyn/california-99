import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, Vector3, Vector4 } from 'three';
import { corposDo, type Predio } from './percurso';
import type { Trajeto } from './trajeto';

/** Metros de cada ponto do mapa. */
const PASSO = 3;

/**
 * Até que altura cada lugar da cidade fica na sombra dos prédios. O mapa de sombra do motor só cobre o que está
 * em volta de quem voa; este vale para a cidade inteira, e é o que põe um prédio na sombra do outro ao longe.
 */
export class SombraDaCidade {
  /** Um só no jogo todo: os programas da placa guardam a referência. */
  readonly textura: DataTexture;
  /** Canto e o inverso do tamanho: `uv = (xz - moldura.xy) * moldura.zw`. */
  readonly moldura: Vector4;
  readonly #altura: Float32Array;
  readonly #nx: number;
  readonly #nz: number;
  readonly #x0: number;
  readonly #z0: number;

  constructor(predios: readonly Predio[], t: Trajeto, sol: Vector3) {
    const p = new Vector3();
    const blocos = predios.flatMap(predio => {
      t.ponto(predio.s, predio.u, 0, p);
      const giro = t.rumo(predio.s) + predio.giro;
      const lado = Math.sign(predio.u) || 1;
      const { x, z } = p;
      return corposDo(predio).map(({ y1, mx, mz, dx }) => ({ x: x + Math.cos(giro) * dx * lado, z: z - Math.sin(giro) * dx * lado, y1, mx, mz, giro, redondo: predio.forma === 'redondo' }));
    });
    const beira = 60;
    this.#x0 = Math.min(...blocos.map(b => b.x)) - beira;
    this.#z0 = Math.min(...blocos.map(b => b.z)) - beira;
    this.#nx = Math.ceil((Math.max(...blocos.map(b => b.x)) + beira - this.#x0) / PASSO);
    this.#nz = Math.ceil((Math.max(...blocos.map(b => b.z)) + beira - this.#z0) / PASSO);
    const [nx, nz] = [this.#nx, this.#nz];
    const teto = new Float32Array(nx * nz);
    for (const { x, z, y1, mx, mz, giro, redondo } of blocos) {
      const r = Math.hypot(mx, mz);
      const [c, s] = [Math.cos(giro), Math.sin(giro)];
      for (let j = Math.max(0, Math.floor((z - r - this.#z0) / PASSO)); j <= Math.min(nz - 1, (z + r - this.#z0) / PASSO); j++) {
        for (let i = Math.max(0, Math.floor((x - r - this.#x0) / PASSO)); i <= Math.min(nx - 1, (x + r - this.#x0) / PASSO); i++) {
          const [px, pz] = [this.#x0 + i * PASSO - x, this.#z0 + j * PASSO - z];
          const dentro = redondo ? Math.hypot(px, pz) < mx : Math.abs(px * c - pz * s) < mx && Math.abs(px * s + pz * c) < mz;
          if (dentro) teto[j * nx + i] = Math.max(teto[j * nx + i]!, y1);
        }
      }
    }
    // Uma passada só, do lado do sol para o outro: a sombra de um ponto é a do vizinho mais perto do sol, um pouco mais baixa.
    this.#altura = new Float32Array(nx * nz);
    const maior = Math.max(Math.abs(sol.x), Math.abs(sol.z));
    const [dx, dz] = [sol.x / maior, sol.z / maior];
    const desce = (PASSO * sol.y) / maior;
    const ler = (mapa: Float32Array, i: number, j: number) => {
      if (i < 0 || j < 0 || i > nx - 1 || j > nz - 1) return 0;
      const [a, b] = [Math.floor(i), Math.floor(j)];
      const [fi, fj] = [i - a, j - b];
      const em = (k: number, l: number) => mapa[Math.min(l, nz - 1) * nx + Math.min(k, nx - 1)]!;
      return (em(a, b) * (1 - fi) + em(a + 1, b) * fi) * (1 - fj) + (em(a, b + 1) * (1 - fi) + em(a + 1, b + 1) * fi) * fj;
    };
    const emX = Math.abs(sol.x) >= Math.abs(sol.z);
    const [fora, dentro] = emX ? [nx, nz] : [nz, nx];
    const sentido = (emX ? dx : dz) > 0;
    for (let k = 0; k < fora; k++) {
      const a = sentido ? fora - 1 - k : k;
      for (let b = 0; b < dentro; b++) {
        const [i, j] = emX ? [a, b] : [b, a];
        this.#altura[j * nx + i] = Math.max(0, ler(teto, i + dx, j + dz) - desce, ler(this.#altura, i + dx, j + dz) - desce);
      }
    }
    this.textura = new DataTexture(Uint16Array.from(this.#altura, DataUtils.toHalfFloat), nx, nz, RedFormat, HalfFloatType);
    this.textura.magFilter = this.textura.minFilter = LinearFilter;
    this.textura.needsUpdate = true;
    this.moldura = new Vector4(this.#x0 - PASSO / 2, this.#z0 - PASSO / 2, 1 / (nx * PASSO), 1 / (nz * PASSO));
  }

  /** Altitude até onde chega a sombra naquele lugar. */
  em(x: number, z: number): number {
    const [i, j] = [Math.round((x - this.#x0) / PASSO), Math.round((z - this.#z0) / PASSO)];
    return i < 0 || j < 0 || i >= this.#nx || j >= this.#nz ? 0 : this.#altura[j * this.#nx + i]!;
  }
}

/** Conta da placa: 1 no sol, 0 na sombra dos prédios. `n` afasta o ponto da própria parede. */
export const CONTA_DA_SOMBRA = /* glsl */ `
  uniform sampler2D sombraDaCidade;
  uniform vec4 molduraDaSombra;
  float solNaCidade(vec3 p, vec3 n) {
    vec2 onde = (p.xz + n.xz * 4.5 - molduraDaSombra.xy) * molduraDaSombra.zw;
    if (onde.x < 0.0 || onde.y < 0.0 || onde.x > 1.0 || onde.y > 1.0) return 1.0;
    return smoothstep(-2.5, 2.5, p.y - texture2D(sombraDaCidade, onde).r);
  }`;
