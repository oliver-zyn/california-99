import { type BufferGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, type Texture, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Fisica, RAPIER } from '../../motor/fisica';
import { Sorteio } from '../../motor/sorteio';
import { material } from './materiais';
import { pintada } from './montagem';

/** Pedra quebrada: um icosaedro amassado, com faces duras. */
function pedra(semente: number, cor: string): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, 1).toNonIndexed();
  const s = new Sorteio(semente);
  const p = g.attributes['position']!;
  const cortes = Array.from({ length: 6 }, () => ({ n: new Vector3(s.entre(-1, 1), s.entre(-1, 1), s.entre(-1, 1)).normalize(), d: s.entre(0.24, 0.4) }));
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Fatias planas: concreto quebra em faces.
    for (const { n, d } of cortes) {
      const fora = v.dot(n) - d;
      if (fora > 0) v.addScaledVector(n, -fora);
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return pintada(g, cor);
}

interface Pedaco {
  corpo: RAPIER.RigidBody;
  malha: number;
  i: number;
  tamanho: number;
  vida: number;
  antes: Vector3;
  agora: Vector3;
  giroAntes: Quaternion;
  giroAgora: Quaternion;
}

const v = new Vector3();
const q = new Quaternion();
const m = new Matrix4();
const NADA = new Matrix4().makeScale(0, 0, 0);

/** Pedaços de concreto e tijolo com física de verdade: caem, quicam, rolam e levam chute do jogador. */
export class Entulho extends Group {
  readonly #malhas: InstancedMesh[] = [];
  readonly #pedacos: Pedaco[] = [];
  readonly #sorteio: Sorteio;
  #proximo = 0;

  constructor(fisica: Fisica, porForma: number, semente: number, grao: Texture) {
    super();
    this.#sorteio = new Sorteio(semente * 5 + 9);
    const { mundo, RAPIER: R } = fisica;
    mundo.createCollider(R.ColliderDesc.cuboid(900, 1, 900).setTranslation(-150, -1, 300).setFriction(0.9));
    const mat = material({ vertexColors: true, shininess: 6, specular: '#0e0f12', aspero: grao });
    const tons = ['#868995', '#5c5f6b', '#743c30'];
    tons.forEach((tom, n) => {
      const malha = new InstancedMesh(mergeGeometries([pedra(n * 11 + 3, tom)]), mat, porForma);
      malha.instanceMatrix.setUsage(DynamicDrawUsage);
      malha.castShadow = malha.receiveShadow = true;
      malha.frustumCulled = false;
      const c = new Color();
      for (let i = 0; i < porForma; i++) {
        malha.setMatrixAt(i, NADA);
        malha.setColorAt(i, c.setScalar(this.#sorteio.entre(0.55, 1.1)));
      }
      this.#malhas.push(malha);
      this.add(malha);
    });
    for (let i = 0; i < porForma; i++) {
      for (let n = 0; n < tons.length; n++) {
        const tamanho = this.#sorteio.valor() ** 2 * 0.62 + 0.12;
        const corpo = mundo.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, -60 - i, 0).setEnabled(false).setLinearDamping(0.1).setAngularDamping(0.5));
        mundo.createCollider(R.ColliderDesc.ball(tamanho * 0.36).setRestitution(0.32).setFriction(0.8).setDensity(2), corpo);
        this.#pedacos.push({ corpo, malha: n, i, tamanho, vida: 0, antes: new Vector3(), agora: new Vector3(), giroAntes: new Quaternion(), giroAgora: new Quaternion() });
      }
    }
  }

  soltar(em: Vector3, vx: number, vy: number, vz: number, espalhar = 1): void {
    const p = this.#pedacos[this.#proximo]!;
    this.#proximo = (this.#proximo + 1) % this.#pedacos.length;
    const s = this.#sorteio;
    const solto = () => (s.valor() + s.valor() - 1) * espalhar;
    v.set(em.x + solto() * 0.5, Math.max(p.tamanho * 0.4, em.y + solto() * 0.3), em.z + solto() * 0.5);
    p.corpo.setEnabled(true);
    p.corpo.setTranslation(v, true);
    p.corpo.setLinvel({ x: vx + solto(), y: vy + solto(), z: vz + solto() }, true);
    p.corpo.setAngvel({ x: s.entre(-8, 8), y: s.entre(-8, 8), z: s.entre(-8, 8) }, true);
    p.antes.copy(v);
    p.agora.copy(v);
    p.vida = 9;
  }

  /** Quem corre chuta o que está no caminho. */
  passo(dt: number, x: number, y: number, z: number, vx: number, vz: number): void {
    for (const p of this.#pedacos) {
      if (p.vida <= 0) continue;
      if ((p.vida -= dt) <= 0) {
        p.corpo.setEnabled(false);
        continue;
      }
      p.antes.copy(p.agora);
      p.giroAntes.copy(p.giroAgora);
      p.agora.copy(p.corpo.translation());
      p.giroAgora.copy(p.corpo.rotation());
      const [dx, dz] = [p.agora.x - x, p.agora.z - z];
      if (y < 0.4 && p.agora.y < 0.7 && dx * dx + dz * dz < 0.3 && dx * vx + dz * vz > 0) {
        p.corpo.setLinvel({ x: vx * 1.25 + dx * 3, y: 1.8, z: vz * 1.25 + dz * 3 }, true);
      }
    }
  }

  desenhar(alfa: number): void {
    for (const p of this.#pedacos) {
      const malha = this.#malhas[p.malha]!;
      if (p.vida <= 0) malha.setMatrixAt(p.i, NADA);
      else {
        const t = p.tamanho * Math.min(1, p.vida * 2);
        m.compose(v.lerpVectors(p.antes, p.agora, alfa), q.slerpQuaternions(p.giroAntes, p.giroAgora, alfa), ESCALA.setScalar(t));
        malha.setMatrixAt(p.i, m);
      }
    }
    for (const malha of this.#malhas) malha.instanceMatrix.needsUpdate = true;
  }
}
const ESCALA = new Vector3();
