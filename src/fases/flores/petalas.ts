import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { TAU } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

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
    // Losango arredondado, dobrado no meio.
    const p: number[] = [0, 0, 0];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * TAU;
      p.push(Math.sin(a) * 0.026, Math.abs(Math.sin(a)) * 0.012, Math.cos(a) * 0.034);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setIndex(Array.from({ length: 8 }, (_, i) => [0, i + 1, i + 2]).flat());
    super(g, new MeshBasicMaterial({ side: DoubleSide }), quantas);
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
      this.setColorAt(i, cor.setRGB(this.#sorteio.entre(0.8, 1), this.#sorteio.entre(0.2, 0.42), 0.02));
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

  atualizar(dt: number): void {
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
      const tamanho = resta <= 0 ? 0 : Math.min(1, (resta / this.#vidas[i * 2 + 1]!) * 4);
      this.#m.compose(p, this.#q.setFromEuler(this.#e.set(a, a * 0.7, a * 0.4)), this.#t.setScalar(tamanho));
      this.setMatrixAt(i, this.#m);
    }
    this.visible = vivas > 0;
    this.instanceMatrix.needsUpdate = true;
  }
}
