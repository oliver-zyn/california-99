import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, type Texture, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Fisica, RAPIER } from '../../motor/fisica';
import { Sorteio } from '../../motor/sorteio';
import { material } from './materiais';
import { pintada } from './montagem';
import { ondaEm } from './onda';

/**
 * Lasca de concreto: uma caixa cortada por planos sorteados, que lhe tiram as quinas em faces duras. As
 * faces do corte ficam mais claras e sujas que a pintura velha.
 */
export function lasca(largo: number, alto: number, fundo: number, semente: number, cor: string, cortes = 7): BufferGeometry {
  const s = new Sorteio(semente);
  const g = new BoxGeometry(largo, alto, fundo, 7, 4, 6).toNonIndexed();
  const p = g.attributes['position']!;
  const planos = Array.from({ length: cortes }, (_, i) => {
    // Os primeiros cortes levam as duas pontas; os outros, quinas soltas.
    const n = new Vector3(i < 2 ? (i ? 1 : -1) * 1.6 : s.entre(-1, 1), s.entre(-0.9, 0.9), s.entre(-1, 1));
    const ate = Math.abs(n.x) * largo * 0.5 + Math.abs(n.y) * alto * 0.5 + Math.abs(n.z) * fundo * 0.5;
    const d = (ate / n.length()) * s.entre(0.6, 0.8);
    return { n: n.normalize(), d };
  });
  const v = new Vector3();
  const canto = new Vector3(largo, alto, fundo).multiplyScalar(0.5);
  const oposto = canto.clone().negate();
  const cortado: boolean[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let sai = false;
    for (const { n, d } of planos) {
      const passa = v.dot(n) - d;
      if (passa <= 1e-4) continue;
      v.addScaledVector(n, -passa);
      sai = true;
    }
    // O corte inclinado empurra pontos para fora da peça, que afundaria no chão ao parar.
    v.clamp(oposto, canto);
    cortado.push(sai);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const pronta = pintada(g, cor);
  const c = pronta.attributes['color']!;
  for (let i = 0; i < p.count; i += 3) {
    const quebrada = cortado[i] && cortado[i + 1] && cortado[i + 2];
    const k = quebrada ? s.entre(0.7, 0.84) : 1;
    for (let e = i; e < i + 3; e++) c.setXYZ(e, c.getX(e) * k * (quebrada ? 1.05 : 1), c.getY(e) * k, c.getZ(e) * k * (quebrada ? 0.88 : 1));
  }
  return pronta;
}

const ferro = (x: number, y: number, z: number, giro: number, longo = 0.42) => pintada(new CylinderGeometry(0.014, 0.014, longo, 5).rotateZ(Math.PI / 2 + giro).translate(x, y, z), '#33231f');

/** Tijolos presos por um resto de massa. */
function tijolos(semente: number, colunas: number, filas: number): BufferGeometry {
  const s = new Sorteio(semente);
  const partes: BufferGeometry[] = [lasca(colunas * 0.25, filas * 0.12, 0.2, semente + 1, '#8d8784', 4)];
  for (let y = 0; y < filas; y++) for (let x = 0; x < colunas; x++) {
    // As pontas de cima caem antes.
    if (s.chance(y === filas - 1 ? 0.45 : 0.12)) continue;
    const g = new BoxGeometry(0.27, 0.115, 0.26).rotateY(s.entre(-0.05, 0.05));
    partes.push(pintada(g.translate((x - (colunas - 1) / 2) * 0.285 + (y % 2) * 0.14 - 0.07, (y - (filas - 1) / 2) * 0.13, s.entre(-0.02, 0.02)), s.escolher(['#6e2f24', '#7c3a2c', '#5e2a22', '#84503e'])));
  }
  return mergeGeometries(partes);
}

/** Medida e forma de cada tipo de entulho, em tamanho 1. */
export const FORMAS: { meia: [number, number, number]; quantos: number; tamanho: [number, number]; criar: () => BufferGeometry }[] = [
  // Laje fina com os ferros saindo: curtos e tortos, senão parecem pés de mesa quando ela quica em pé.
  { meia: [0.7, 0.1, 0.46], quantos: 0.8, tamanho: [0.3, 1.05], criar: () => mergeGeometries([lasca(1.5, 0.2, 0.96, 3, '#9296a4', 5), ferro(0.66, 0.02, 0.16, 0.5, 0.26), ferro(0.68, -0.02, -0.1, -0.25, 0.2), ferro(-0.68, 0, 0.1, 0.3, 0.24)]) },
  // Blocos de viga, de parede e de quina.
  { meia: [0.54, 0.25, 0.28], quantos: 0.75, tamanho: [0.24, 0.94], criar: () => mergeGeometries([lasca(1.2, 0.54, 0.6, 14, '#a2a6b3'), ferro(0.5, 0.1, 0.06, -0.3)]) },
  { meia: [0.4, 0.3, 0.34], quantos: 0.75, tamanho: [0.22, 0.8], criar: () => lasca(0.92, 0.68, 0.78, 27, '#8f929e', 9) },
  { meia: [0.5, 0.17, 0.36], quantos: 0.7, tamanho: [0.24, 1], criar: () => lasca(1.12, 0.38, 0.84, 52, '#b0b3bf', 8) },
  // Tijolos que ainda se seguram pela massa, e tijolo solto.
  { meia: [0.4, 0.18, 0.13], quantos: 0.3, tamanho: [0.5, 0.75], criar: () => tijolos(31, 3, 3) },
  { meia: [0.14, 0.06, 0.13], quantos: 0.6, tamanho: [0.7, 0.95], criar: () => pintada(new BoxGeometry(0.27, 0.115, 0.26), '#74382b') },
];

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
    FORMAS.forEach(({ meia, quantos, tamanho: [menor, maior], criar }, n) => {
      const cabem = Math.round(porForma * quantos);
      const malha = new InstancedMesh(criar(), mat, cabem);
      malha.instanceMatrix.setUsage(DynamicDrawUsage);
      malha.castShadow = malha.receiveShadow = true;
      malha.frustumCulled = false;
      const c = new Color();
      for (let i = 0; i < cabem; i++) {
        malha.setMatrixAt(i, NADA);
        malha.setColorAt(i, c.setScalar(this.#sorteio.entre(0.72, 1.06)));
        // Muitos pequenos e poucos grandes.
        const tamanho = menor + this.#sorteio.valor() ** 1.7 * (maior - menor);
        const corpo = mundo.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, -60 - i, 0).setEnabled(false).setLinearDamping(0.1).setAngularDamping(0.7));
        const [x, y, z] = meia.map(m => m * tamanho) as [number, number, number];
        mundo.createCollider(R.ColliderDesc.cuboid(x, y, z).setRestitution(0.12).setFriction(0.9).setDensity(2), corpo);
        this.#pedacos.push({ corpo, malha: n, i, tamanho, vida: 0, antes: new Vector3(), agora: new Vector3(), giroAntes: new Quaternion(), giroAgora: new Quaternion() });
      }
      this.#malhas.push(malha);
      this.add(malha);
    });
    // Embaralha: pedaços seguidos não podem ser todos da mesma forma.
    for (let i = this.#pedacos.length - 1; i > 0; i--) {
      const j = this.#sorteio.inteiro(0, i);
      [this.#pedacos[i], this.#pedacos[j]] = [this.#pedacos[j]!, this.#pedacos[i]!];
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
    p.corpo.setAngvel({ x: s.entre(-4, 4), y: s.entre(-2, 2), z: s.entre(-4, 4) }, true);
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
        v.lerpVectors(p.antes, p.agora, alfa);
        v.y += ondaEm(v.x, v.z);
        m.compose(v, q.slerpQuaternions(p.giroAntes, p.giroAgora, alfa), ESCALA.setScalar(t));
        malha.setMatrixAt(p.i, m);
      }
    }
    for (const malha of this.#malhas) malha.instanceMatrix.needsUpdate = true;
  }
}
const ESCALA = new Vector3();
