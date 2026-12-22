import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, type Texture, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Fisica, RAPIER } from '../../motor/fisica';
import { Sorteio } from '../../motor/sorteio';
import { material } from './materiais';
import { pintada } from './montagem';
import { ondaEm } from './onda';

/** Pedaço de concreto: uma caixa com as duas pontas partidas em ângulo. */
function caco(largo: number, alto: number, fundo: number, semente: number, cor: string): BufferGeometry {
  const s = new Sorteio(semente);
  const g = new BoxGeometry(largo, alto, fundo, 2, 1, 2).toNonIndexed();
  const p = g.attributes['position']!;
  const corte = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    if (Math.abs(x) < largo * 0.4) continue;
    const chave = `${x.toFixed(2)} ${p.getY(i).toFixed(2)} ${z.toFixed(2)}`;
    const d = corte.get(chave) ?? s.entre(0, 0.34) * largo;
    corte.set(chave, d);
    p.setX(i, x - Math.sign(x) * d);
  }
  g.computeVertexNormals();
  return pintada(g, cor);
}

const ferro = (x: number, y: number, z: number, giro: number) => pintada(new CylinderGeometry(0.018, 0.018, 0.5, 5).rotateZ(Math.PI / 2 + giro).translate(x, y, z), '#33231f');

/** Medida e forma de cada tipo de entulho, em tamanho 1. */
const FORMAS: { meia: [number, number, number]; quantos: number; criar: () => BufferGeometry }[] = [
  // Laje fina com os ferros saindo.
  { meia: [0.75, 0.1, 0.48], quantos: 1, criar: () => mergeGeometries([caco(1.5, 0.2, 0.96, 3, '#9296a4'), ferro(0.6, 0.02, 0.2, 0.2), ferro(0.62, -0.03, -0.1, -0.15), ferro(-0.64, 0, 0.1, 0.1)]) },
  // Caixa comprida.
  { meia: [0.6, 0.27, 0.3], quantos: 1, criar: () => mergeGeometries([caco(1.2, 0.54, 0.6, 14, '#a2a6b3'), ferro(0.52, 0.1, 0.1, -0.3)]) },
  // Pedaço de fachada: moldura com o vão da janela.
  { meia: [0.7, 0.1, 0.62], quantos: 0.4, criar: () => mergeGeometries([
    caco(1.4, 0.2, 0.3, 21, '#b0b3bf').translate(0, 0, 0.47), caco(1.4, 0.2, 0.3, 22, '#a6a9b6').translate(0, 0, -0.47),
    pintada(new BoxGeometry(0.24, 0.19, 0.7).translate(-0.4, 0, 0), '#aaadba'), pintada(new BoxGeometry(0.2, 0.19, 0.7).translate(0.36, 0, 0), '#9c9fae'),
    pintada(new BoxGeometry(0.6, 0.04, 0.68).translate(-0.02, 0, 0), '#1a2236'),
  ]) },
  // Tijolos que ainda se seguram pela massa.
  { meia: [0.42, 0.2, 0.26], quantos: 1.5, criar: () => {
    const s = new Sorteio(31);
    const partes: BufferGeometry[] = [pintada(new BoxGeometry(0.62, 0.3, 0.34), '#8d8784')];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (const z of [-1, 1]) {
      if (s.chance(0.2)) continue;
      partes.push(pintada(new BoxGeometry(0.27, 0.115, 0.2).translate((x - 1) * 0.285 + (y % 2) * 0.14 + s.entre(-0.02, 0.02), (y - 1) * 0.13, z * 0.13 + s.entre(-0.03, 0.03)), s.escolher(['#6e2f24', '#7c3a2c', '#5e2a22'])));
    }
    return mergeGeometries(partes);
  } },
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
    FORMAS.forEach(({ meia, quantos, criar }, n) => {
      const cabem = Math.round(porForma * quantos);
      const malha = new InstancedMesh(criar(), mat, cabem);
      malha.instanceMatrix.setUsage(DynamicDrawUsage);
      malha.castShadow = malha.receiveShadow = true;
      malha.frustumCulled = false;
      const c = new Color();
      for (let i = 0; i < cabem; i++) {
        malha.setMatrixAt(i, NADA);
        malha.setColorAt(i, c.setScalar(this.#sorteio.entre(0.72, 1.06)));
        const tamanho = n === 3 ? this.#sorteio.entre(0.32, 0.62) : this.#sorteio.valor() ** 1.7 * 0.7 + 0.24;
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
