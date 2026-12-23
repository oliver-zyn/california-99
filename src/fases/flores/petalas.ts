import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { TAU, degrau } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { pontoDaSolta } from './planta';

/** Pétalas soltas que sobem com o pé e descem rodando. Reaproveita as mais velhas. */
export class Petalas extends InstancedMesh<BufferGeometry, MeshBasicMaterial> {
  readonly #quantas: number;
  readonly #posicoes: Vector3[];
  readonly #velocidades: Vector3[];
  readonly #vidas: Float32Array;
  readonly #giros: Float32Array;
  readonly #sorteio = new Sorteio(13);
  readonly #m = new Matrix4();
  readonly #q = new Quaternion();
  readonly #e = new Euler();
  readonly #t = new Vector3();
  #proxima = 0;

  constructor(quantas: number) {
    const p: number[] = [];
    const c: number[] = [];
    const lados: number[] = [];
    const N = 7;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const { p: ponto, luz } = pontoDaSolta(0.03, 0.036, (i / (N - 1)) * 2 - 1, j / (N - 1));
        p.push(...ponto);
        c.push(luz, luz, luz);
        const k = j * N + i;
        if (i < N - 1 && j < N - 1) lados.push(k, k + 1, k + N, k + 1, k + N + 1, k + N);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    g.setIndex(lados);
    super(g, new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }), quantas);
    this.#quantas = quantas;
    this.#posicoes = Array.from({ length: quantas }, () => new Vector3());
    this.#velocidades = Array.from({ length: quantas }, () => new Vector3());
    this.#vidas = new Float32Array(quantas * 2);
    this.#giros = new Float32Array(quantas * 2);
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.frustumCulled = false;
    const cor = new Color();
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < quantas; i++) {
      this.setMatrixAt(i, zero);
      this.setColorAt(i, cor.setRGB(this.#sorteio.entre(0.8, 1), this.#sorteio.entre(0.16, 0.3), 0.012));
    }
  }

  emitir(posicao: Vector3, velocidade: Vector3, vida: number): void {
    const i = this.#proxima;
    this.#proxima = (i + 1) % this.#quantas;
    const s = this.#sorteio;
    this.#posicoes[i]!.copy(posicao);
    this.#velocidades[i]!.copy(velocidade).add(this.#t.set(s.entre(-0.6, 0.6), s.entre(-0.4, 0.4), s.entre(-0.6, 0.6)));
    const v = vida * s.entre(0.6, 1.3);
    this.#vidas.set([v, v], i * 2);
    this.#giros.set([s.entre(0, TAU), s.entre(4, 11)], i * 2);
  }

  /** `breu`, de 0 a 1: na mata a pétala no ar também fica na sombra. Colada no `olho` ela some, para não tapar a tela. */
  atualizar(dt: number, breu: number, olho: Vector3): void {
    this.material.color.setScalar(1 - 0.45 * breu);
    const freio = Math.exp(-2.4 * dt);
    let vivas = 0;
    for (let i = 0; i < this.#quantas; i++) {
      if (this.#vidas[i * 2]! <= 0) continue;
      vivas++;
      const resta = (this.#vidas[i * 2]! -= dt);
      const p = this.#posicoes[i]!;
      const v = this.#velocidades[i]!;
      v.multiplyScalar(freio);
      v.y -= 3.4 * dt;
      p.addScaledVector(v, dt);
      const a = (this.#giros[i * 2]! += this.#giros[i * 2 + 1]! * dt);
      const tamanho = resta <= 0 ? 0 : Math.min(1, (resta / this.#vidas[i * 2 + 1]!) * 4) * degrau(0.6, 1.2, p.distanceTo(olho));
      this.#m.compose(p, this.#q.setFromEuler(this.#e.set(a, a * 0.7, a * 0.4)), this.#t.setScalar(tamanho));
      this.setMatrixAt(i, this.#m);
    }
    this.visible = vivas > 0;
    this.instanceMatrix.needsUpdate = true;
  }
}
