import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, LineBasicMaterial, LineSegments, type Vector3 } from 'three';
import { Sorteio } from '../../motor/sorteio';

/** Faíscas de metal: cada uma é um risco curto na direção em que voa, do branco ao laranja. */
export class Faiscas extends LineSegments<BufferGeometry, LineBasicMaterial> {
  readonly #quantas: number;
  readonly #p: Float32Array;
  readonly #v: Float32Array;
  readonly #vida: Float32Array;
  readonly #pontos: Float32Array;
  readonly #cores: Float32Array;
  readonly #sorteio = new Sorteio(31);
  #proxima = 0;
  #vivas = 0;

  constructor(quantas: number) {
    const g = new BufferGeometry();
    const pontos = new Float32Array(quantas * 6);
    const cores = new Float32Array(quantas * 6);
    g.setAttribute('position', new BufferAttribute(pontos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(cores, 3).setUsage(DynamicDrawUsage));
    super(g, new LineBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    this.#quantas = quantas;
    this.#pontos = pontos;
    this.#cores = cores;
    this.#p = new Float32Array(quantas * 3);
    this.#v = new Float32Array(quantas * 3);
    this.#vida = new Float32Array(quantas * 2);
    this.frustumCulled = false;
  }

  emitir(posicao: Vector3, velocidade: Vector3, espalhar: number, vida: number): void {
    const i = this.#proxima;
    this.#proxima = (i + 1) % this.#quantas;
    const s = this.#sorteio;
    const solto = () => (s.valor() + s.valor() - 1) * espalhar;
    this.#p.set([posicao.x, posicao.y, posicao.z], i * 3);
    this.#v.set([velocidade.x + solto(), velocidade.y + solto(), velocidade.z + solto()], i * 3);
    const v = vida * s.entre(0.4, 1.4);
    this.#vida.set([v, v], i * 2);
    this.#vivas = Math.max(this.#vivas, v);
  }

  atualizar(dt: number): void {
    this.visible = this.#vivas > 0;
    if (!this.visible) return;
    this.#vivas -= dt;
    const [p, v, pontos, cores] = [this.#p, this.#v, this.#pontos, this.#cores];
    for (let i = 0; i < this.#quantas; i++) {
      const resta = (this.#vida[i * 2]! -= dt);
      const t = Math.max(0, resta / (this.#vida[i * 2 + 1]! || 1));
      const k = i * 3;
      v[k + 1]! -= 9 * dt;
      for (let e = 0; e < 3; e++) {
        p[k + e]! += v[k + e]! * dt;
        pontos[i * 6 + e] = p[k + e]!;
        pontos[i * 6 + 3 + e] = p[k + e]! - v[k + e]! * 0.018;
      }
      cores.set([t * 1.6, t * 1.15, t * t * 0.7, t, t * 0.45, 0], i * 6);
    }
    this.geometry.attributes['position']!.needsUpdate = true;
    this.geometry.attributes['color']!.needsUpdate = true;
  }
}
