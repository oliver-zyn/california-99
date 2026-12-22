import { Vector3 } from 'three';

/** Formas em que se pode bater, em metros e no mundo. */
export type Solido =
  /** `giro` em torno de Y; `m*` são as meias-medidas; `chanfro`, quanto as quinas em pé foram cortadas. */
  | { forma: 'caixa'; x: number; y: number; z: number; mx: number; my: number; mz: number; giro: number; chanfro?: number }
  | { forma: 'cilindro'; x: number; z: number; y0: number; y1: number; raio: number }
  | { forma: 'viga'; a: Vector3; b: Vector3; raio: number }
  /** Achatado ou esticado em Y: balão e disco voador. */
  | { forma: 'ovo'; x: number; y: number; z: number; raio: number; alto: number };

const ab = new Vector3();
const ap = new Vector3();

/** Distância de `p` até a superfície, negativa por dentro. `fora` recebe a direção de saída. */
export function distancia(o: Solido, p: Vector3, fora: Vector3): number {
  if (o.forma === 'viga') {
    ab.subVectors(o.b, o.a);
    ap.subVectors(p, o.a);
    const t = Math.min(1, Math.max(0, ap.dot(ab) / ab.lengthSq()));
    fora.copy(ap).addScaledVector(ab, -t);
    const d = fora.length();
    if (d > 1e-6) fora.divideScalar(d);
    else fora.set(0, 1, 0);
    return d - o.raio;
  }
  if (o.forma === 'ovo') {
    const [x, y, z] = [(p.x - o.x) / o.raio, (p.y - o.y) / o.alto, (p.z - o.z) / o.raio];
    const k = Math.hypot(x, y, z);
    if (k < 1e-6) {
      fora.set(0, 1, 0);
      return -Math.min(o.raio, o.alto);
    }
    fora.set(x / o.raio, y / o.alto, z / o.raio);
    const inclinacao = fora.length();
    fora.divideScalar(inclinacao);
    return (k * (k - 1)) / inclinacao;
  }
  if (o.forma === 'cilindro') {
    const [dx, dz] = [p.x - o.x, p.z - o.z];
    const r = Math.hypot(dx, dz) || 1e-6;
    const lado = r - o.raio;
    const [topo, base] = [p.y - o.y1, o.y0 - p.y];
    const alto = Math.max(topo, base);
    if (lado > 0 && alto > 0) {
      const d = Math.hypot(lado, alto);
      fora.set(((dx / r) * lado) / d, (topo > base ? alto : -alto) / d, ((dz / r) * lado) / d);
      return d;
    }
    if (lado > alto) fora.set(dx / r, 0, dz / r);
    else fora.set(0, topo > base ? 1 : -1, 0);
    return Math.max(lado, alto);
  }
  const [s, c] = [Math.sin(o.giro), Math.cos(o.giro)];
  const [px, pz] = [p.x - o.x, p.z - o.z];
  const lx = px * c - pz * s;
  const lz = px * s + pz * c;
  const ly = p.y - o.y;
  const [ax, ay, az] = [Math.abs(lx) - o.mx, Math.abs(ly) - o.my, Math.abs(lz) - o.mz];
  let [nx, ny, nz] = [0, 0, 0];
  let d: number;
  if (ax <= 0 && ay <= 0 && az <= 0) {
    d = Math.max(ax, ay, az);
    if (d === ax) nx = Math.sign(lx) || 1;
    else if (d === ay) ny = Math.sign(ly) || 1;
    else nz = Math.sign(lz) || 1;
  } else {
    nx = Math.max(ax, 0) * Math.sign(lx);
    ny = Math.max(ay, 0) * Math.sign(ly);
    nz = Math.max(az, 0) * Math.sign(lz);
    d = Math.hypot(nx, ny, nz);
    nx /= d;
    ny /= d;
    nz /= d;
  }
  if (o.chanfro) {
    const quina = (Math.abs(lx) + Math.abs(lz) - (o.mx + o.mz - o.chanfro)) * Math.SQRT1_2;
    if (quina > d) {
      d = quina;
      [nx, ny, nz] = [Math.sign(lx) * Math.SQRT1_2, 0, Math.sign(lz) * Math.SQRT1_2];
    }
  }
  fora.set(nx * c + nz * s, ny, -nx * s + nz * c);
  return d;
}

const FATIA = 40;

/** Sólidos separados em fatias do trajeto, para conferir só os que estão perto. */
export class Solidos {
  readonly #fatias = new Map<number, Set<Solido>>();

  /** `alcance` é até quantos metros de `s` ele chega, para a frente e para trás. */
  por(solido: Solido, s: number, alcance: number): void {
    for (let i = Math.floor((s - alcance) / FATIA); i <= Math.floor((s + alcance) / FATIA); i++) {
      let fatia = this.#fatias.get(i);
      if (!fatia) this.#fatias.set(i, (fatia = new Set()));
      fatia.add(solido);
    }
  }

  perto(s: number): Iterable<Solido> {
    return this.#fatias.get(Math.floor(s / FATIA)) ?? [];
  }

  /** Menor distância de `p` a qualquer sólido em volta de `s`. */
  menor(p: Vector3, s: number, fora: Vector3): number {
    let menor = Infinity;
    for (const o of this.perto(s)) {
      const d = distancia(o, p, este);
      if (d >= menor) continue;
      menor = d;
      fora.copy(este);
    }
    return menor;
  }
}
const este = new Vector3();
