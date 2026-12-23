import type { Vector3 } from 'three';
import { limitar } from '../../motor/contas';

/** Caixa alinhada aos eixos: parede, banco, carro. O corpo passa por cima, por baixo ou bate de lado. */
export interface Solido {
  x: number;
  z: number;
  /** Metade da largura em X e em Z. */
  hx: number;
  hz: number;
  topo: number;
  /** Altura de baixo: toldo e cano deixam passar por baixo. */
  base?: number;
}

/** Altura do corpo de pé, para passar por baixo de coisas. */
export const CORPO = 1.75;
/** Degrau que o pé sobe sozinho. */
export const DEGRAU = 0.42;
/** Meia largura de poste e tronco. Passam num instante pela frente da câmera: desviar deles daria um tranco. */
const FINO = 0.3;
const CELA = 8;

export interface Batida {
  /** Para fora do sólido. */
  nx: number;
  nz: number;
  solido: Solido;
}

/** Os sólidos parados ficam numa grade; os que andam (carros, grades que descem) são testados sempre. */
export class Mundo {
  readonly #celas = new Map<number, Solido[]>();
  readonly moveis: Solido[] = [];
  /** Altura do chão sem nada em cima. */
  piso: (x: number, z: number) => number = () => 0;

  static #chave = (i: number, j: number) => (i + 5000) * 10007 + j;

  por(...solidos: Solido[]): void {
    for (const s of solidos) {
      const [i0, i1] = [Math.floor((s.x - s.hx) / CELA), Math.floor((s.x + s.hx) / CELA)];
      const [j0, j1] = [Math.floor((s.z - s.hz) / CELA), Math.floor((s.z + s.hz) / CELA)];
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const chave = Mundo.#chave(i, j);
          const cela = this.#celas.get(chave);
          if (cela) cela.push(s);
          else this.#celas.set(chave, [s]);
        }
      }
    }
  }

  /** Visita cada sólido a até `raio` metros. Pode repetir um que ocupe mais de uma cela. */
  perto(x: number, z: number, raio: number, visitar: (s: Solido) => void): void {
    const [i0, i1] = [Math.floor((x - raio) / CELA), Math.floor((x + raio) / CELA)];
    const [j0, j1] = [Math.floor((z - raio) / CELA), Math.floor((z + raio) / CELA)];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) for (const s of this.#celas.get(Mundo.#chave(i, j)) ?? []) visitar(s);
    }
    for (const s of this.moveis) visitar(s);
  }

  /** Altura em que um pé na altura `y` se apoia: o chão ou o topo do que estiver embaixo. */
  chao(x: number, z: number, y: number, raio = 0.12): number {
    let alto = this.piso(x, z);
    this.perto(x, z, raio, s => {
      if (Math.abs(x - s.x) > s.hx + raio || Math.abs(z - s.z) > s.hz + raio) return;
      if (s.topo <= y + DEGRAU && s.topo > alto) alto = s.topo;
    });
    return alto;
  }

  /** Altura do que está suspenso acima de `cabeca`, ou Infinity com o caminho livre. */
  teto(x: number, z: number, cabeca: number, raio: number): number {
    let baixo = Infinity;
    this.perto(x, z, raio, s => {
      if (s.base === undefined || s.base < cabeca || Math.abs(x - s.x) > s.hx + raio || Math.abs(z - s.z) > s.hz + raio) return;
      baixo = Math.min(baixo, s.base);
    });
    return baixo;
  }

  /** Empurra um corpo redondo para fora do que ele atravessa. Devolve a batida mais funda, se houver. */
  resolver(p: Vector3, raio: number, altura = CORPO): Batida | null {
    let pior: Batida | null = null;
    let fundo = 0;
    // Duas voltas: sair de uma parede pode entrar na outra, no canto.
    for (let volta = 0; volta < 2; volta++) {
      this.perto(p.x, p.z, raio, s => {
        if (p.y >= s.topo - DEGRAU || p.y + altura <= (s.base ?? 0)) return;
        const px = limitar(p.x, s.x - s.hx, s.x + s.hx);
        const pz = limitar(p.z, s.z - s.hz, s.z + s.hz);
        let [dx, dz] = [p.x - px, p.z - pz];
        let d = Math.hypot(dx, dz);
        if (d >= raio) return;
        let entrou: number;
        if (d > 1e-6) {
          dx /= d;
          dz /= d;
          entrou = raio - d;
        } else {
          // O centro já está dentro: sai pelo lado mais perto.
          const fx = s.hx - Math.abs(p.x - s.x);
          const fz = s.hz - Math.abs(p.z - s.z);
          if (fx < fz) [dx, dz, d] = [Math.sign(p.x - s.x) || 1, 0, fx];
          else [dx, dz, d] = [0, Math.sign(p.z - s.z) || 1, fz];
          entrou = raio + d;
        }
        p.x += dx * entrou;
        p.z += dz * entrou;
        if (entrou > fundo) {
          fundo = entrou;
          pior = { nx: dx, nz: dz, solido: s };
        }
      });
    }
    return pior;
  }

  /** Livre para um corpo em pé no chão? */
  livre(x: number, z: number, raio: number): boolean {
    let sim = true;
    this.perto(x, z, raio, s => {
      if (s.topo <= DEGRAU || (s.base ?? 0) >= CORPO) return;
      if (Math.abs(x - s.x) < s.hx + raio && Math.abs(z - s.z) < s.hz + raio) sim = false;
    });
    return sim;
  }

  /** O ponto está dentro de algum sólido, ou a menos de `folga` dele? */
  dentro(p: Vector3, folga: number): boolean {
    let sim = false;
    this.perto(p.x, p.z, folga, s => {
      if (p.y > s.topo + folga || p.y < (s.base ?? 0) - folga) return;
      if (Math.abs(p.x - s.x) < s.hx + folga && Math.abs(p.z - s.z) < s.hz + folga) sim = true;
    });
    return sim;
  }

  /** Tira `p` de dentro das peças, pela face mais perto entre as que se veem de `de`. */
  sair(p: Vector3, de: Vector3, folga: number): void {
    this.perto(p.x, p.z, folga, s => {
      if (p.y > s.topo + folga || p.y < (s.base ?? 0) - folga) return;
      const [hx, hz] = [s.hx + folga, s.hz + folga];
      const [px, pz] = [p.x - s.x, p.z - s.z];
      if (Math.abs(px) >= hx || Math.abs(pz) >= hz) return;
      const [dx, dz] = [de.x - s.x, de.z - s.z];
      const fx = Math.abs(dx) > hx ? hx - px * Math.sign(dx) : Infinity;
      const fz = Math.abs(dz) > hz ? hz - pz * Math.sign(dz) : Infinity;
      if (fx <= fz && fx < Infinity) p.x += fx * Math.sign(dx);
      else if (fz < Infinity) p.z += fz * Math.sign(dz);
    });
  }

  /** Quanto de `de` até `ate` (0 a 1) uma linha anda antes de bater em algo da altura dela. Para a câmera. */
  alcance(de: Vector3, ate: Vector3, folga = 0.25): number {
    let livre = 1;
    const [dx, dy, dz] = [ate.x - de.x, ate.y - de.y, ate.z - de.z];
    const raio = Math.max(Math.abs(dx), Math.abs(dz)) + folga;
    this.perto((de.x + ate.x) / 2, (de.z + ate.z) / 2, raio, s => {
      if (Math.max(s.hx, s.hz) < FINO) return;
      let [entra, sai] = [0, 1];
      const eixo = (o: number, d: number, min: number, max: number) => {
        if (Math.abs(d) < 1e-6) {
          if (o < min || o > max) entra = 2;
          return;
        }
        const [a, b] = [(min - o) / d, (max - o) / d];
        entra = Math.max(entra, Math.min(a, b));
        sai = Math.min(sai, Math.max(a, b));
      };
      eixo(de.x, dx, s.x - s.hx - folga, s.x + s.hx + folga);
      eixo(de.y, dy, (s.base ?? 0) - folga, s.topo + folga);
      eixo(de.z, dz, s.z - s.hz - folga, s.z + s.hz + folga);
      if (entra <= sai && entra < livre && entra > 0) livre = entra;
    });
    return livre;
  }

  /** Quanto a câmera em `p` anda de lado para passar rente a uma quina. Começa antes de chegar nela, para não dar tranco. */
  desvio(p: Vector3, folga = 0.1): number {
    let [menos, mais] = [0, 0];
    this.perto(p.x, p.z, 2.7, s => {
      if (Math.max(s.hx, s.hz) < FINO) return;
      const lado = Math.sign(p.x - s.x) || 1;
      const fundo = s.hx + folga - Math.abs(p.x - s.x);
      const fim = Math.min(1, s.hx + folga);
      if (fundo <= 0 || fundo >= fim) return;
      const longe = Math.max(0, Math.abs(p.z - s.z) - s.hz - folga);
      const fora = Math.max(0, p.y - s.topo - folga, (s.base ?? 0) - folga - p.y);
      // Muito para dentro não é raspão: quem resolve é `alcance`, e o desvio some aos poucos.
      const anda = Math.min(fundo, fim - fundo) - longe * 0.2 - fora;
      if (lado > 0) mais = Math.max(mais, anda);
      else menos = Math.max(menos, anda);
    });
    return mais - menos;
  }
}
