import {
  BufferAttribute, BufferGeometry, Color, type ColorRepresentation, type Material, Matrix3, Matrix4, Mesh, type Object3D, Quaternion, Sphere, Vector3,
} from 'three';
import { carregarModelo } from '../../motor/modelos';

interface Parte {
  material: string;
  posicao: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  cor: Float32Array;
  indice: Uint32Array;
}

/** Peças do GLB, abertas em números, prontas para juntar. */
export type Pecas = ReadonlyMap<string, readonly Parte[]>;

const CIMA = new Vector3(0, 1, 0);

function abrir(malha: Mesh): Parte {
  const g = malha.geometry;
  const { position, normal, uv, color } = g.attributes;
  const n = position!.count;
  const parte: Parte = {
    material: (malha.material as Material).name,
    posicao: new Float32Array(n * 3),
    normal: new Float32Array(n * 3),
    uv: new Float32Array(n * 2),
    cor: new Float32Array(n * 3).fill(1),
    indice: Uint32Array.from(g.index!.array),
  };
  for (let i = 0; i < n; i++) {
    parte.posicao.set([position!.getX(i), position!.getY(i), position!.getZ(i)], i * 3);
    parte.normal.set([normal!.getX(i), normal!.getY(i), normal!.getZ(i)], i * 3);
    if (uv) parte.uv.set([uv.getX(i), uv.getY(i)], i * 2);
    if (color) parte.cor.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3);
  }
  return parte;
}

/** Abre um kit do Blender: cada filho da raiz é uma peça, com uma malha por material. */
export async function abrirKit(caminho: string): Promise<{ pecas: Pecas; materiais: Map<string, Material> }> {
  const { objeto } = await carregarModelo(caminho);
  const pecas = new Map<string, Parte[]>();
  const materiais = new Map<string, Material>();
  objeto.updateMatrixWorld(true);
  for (const no of objeto.children) {
    const partes: Parte[] = [];
    no.traverse((o: Object3D) => {
      const malha = o as Mesh;
      if (!malha.isMesh) return;
      const m = malha.material as Material;
      materiais.set(m.name, m);
      partes.push(abrir(malha));
    });
    pecas.set(no.name, partes);
  }
  return { pecas, materiais };
}

interface Posta {
  parte: Parte;
  matriz: Matrix4;
  tinta: Color | null;
}

/** Só estes materiais recebem a cor sorteada. */
const TINGIDOS = new Set(['pintura', 'tijolo', 'reboco', 'predio', 'chapa']);

/**
 * Junta muitas peças paradas em poucas malhas, uma por material e por trecho de Z. O que fica longe
 * ou fora da tela sai do desenho por trecho.
 */
export class Montagem {
  readonly #pecas: Pecas;
  readonly #trecho: number;
  readonly #grupos = new Map<string, Posta[]>();

  constructor(pecas: Pecas, trecho = 48) {
    this.#pecas = pecas;
    this.#trecho = trecho;
  }

  por(nome: string, x: number, y: number, z: number, giro = 0, escala: number | Vector3 = 1, tinta: ColorRepresentation | null = null): this {
    const partes = this.#pecas.get(nome);
    if (!partes) throw new Error(`o kit não tem a peça ${nome}`);
    const e = typeof escala === 'number' ? new Vector3(escala, escala, escala) : escala;
    const matriz = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(CIMA, giro), e);
    for (const parte of partes) this.#guardar(parte, matriz, tinta === null ? null : new Color(tinta));
    return this;
  }

  /**
   * Caixa reta com a textura medida em metros. `tamanho` é a caixa inteira; `repete`, vezes por metro na
   * horizontal e na vertical; `pe`, quanto da cor sobra embaixo, para a parede escurecer perto do chão.
   */
  caixa(
    material: string, centro: readonly [number, number, number], tamanho: readonly [number, number, number], cor: ColorRepresentation,
    repete: number | readonly [number, number] = 0.33, pe = 1,
  ): this {
    const [ru, rv] = typeof repete === 'number' ? [repete, repete] : repete;
    const [hx, hy, hz] = tamanho.map(t => t / 2) as [number, number, number];
    const c = new Color(cor);
    const parte: Parte = {
      material, posicao: new Float32Array(72), normal: new Float32Array(72), uv: new Float32Array(48), cor: new Float32Array(72), indice: new Uint32Array(36),
    };
    const eixos: [Vector3, Vector3, Vector3][] = [];
    for (const s of [1, -1]) {
      eixos.push([new Vector3(s, 0, 0), new Vector3(0, 0, -s), new Vector3(0, 1, 0)]);
      eixos.push([new Vector3(0, 0, s), new Vector3(s, 0, 0), new Vector3(0, 1, 0)]);
      eixos.push([new Vector3(0, s, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -s)]);
    }
    const meia = new Vector3(hx, hy, hz);
    for (const [f, [n, u, v]] of eixos.entries()) {
      for (const [k, [a, b]] of ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).entries()) {
        const i = f * 4 + k;
        const p = n.clone().addScaledVector(u, a).addScaledVector(v, b).multiply(meia);
        parte.posicao.set([p.x + centro[0], p.y + centro[1], p.z + centro[2]], i * 3);
        parte.normal.set([n.x, n.y, n.z], i * 3);
        const luz = p.y < 0 ? pe : 1;
        parte.cor.set([c.r * luz, c.g * luz, c.b * luz], i * 3);
        const q = p.add(new Vector3(...centro));
        parte.uv.set([(Math.abs(n.x) > 0.5 ? q.z : q.x) * ru, (Math.abs(n.y) > 0.5 ? q.z : q.y) * rv], i * 2);
      }
      parte.indice.set([0, 1, 2, 0, 2, 3].map(i => i + f * 4), f * 6);
    }
    this.#guardar(parte, new Matrix4(), null, centro[2]);
    return this;
  }

  #guardar(parte: Parte, matriz: Matrix4, tinta: Color | null, z = matriz.elements[14]!): void {
    const chave = `${parte.material}|${Math.floor(z / this.#trecho)}`;
    let grupo = this.#grupos.get(chave);
    if (!grupo) this.#grupos.set(chave, (grupo = []));
    grupo.push({ parte, matriz, tinta });
  }

  /** `materiais` por nome. O que não tiver material fica de fora. */
  fundir(materiais: ReadonlyMap<string, Material>): Mesh[] {
    const malhas: Mesh[] = [];
    for (const [chave, postas] of this.#grupos) {
      const nome = chave.split('|')[0]!;
      const material = materiais.get(nome);
      if (!material) continue;
      const malha = new Mesh(juntar(postas), material);
      malha.name = nome;
      malhas.push(malha);
    }
    this.#grupos.clear();
    return malhas;
  }
}

function juntar(postas: readonly Posta[]): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const { parte } of postas) {
    nv += parte.posicao.length / 3;
    ni += parte.indice.length;
  }
  const posicao = new Float32Array(nv * 3);
  const normal = new Int8Array(nv * 4);
  const uv = new Float32Array(nv * 2);
  const cor = new Uint8Array(nv * 4);
  const indice = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v = new Vector3();
  const m3 = new Matrix3();
  let a = 0;
  let b = 0;
  for (const { parte, matriz, tinta } of postas) {
    m3.getNormalMatrix(matriz);
    const n = parte.posicao.length / 3;
    const t = tinta && TINGIDOS.has(parte.material) ? tinta : null;
    for (let i = 0; i < n; i++) {
      const k = a + i;
      v.fromArray(parte.posicao, i * 3).applyMatrix4(matriz).toArray(posicao, k * 3);
      v.fromArray(parte.normal, i * 3).applyMatrix3(m3).normalize();
      normal[k * 4] = v.x * 127;
      normal[k * 4 + 1] = v.y * 127;
      normal[k * 4 + 2] = v.z * 127;
      uv[k * 2] = parte.uv[i * 2]!;
      uv[k * 2 + 1] = parte.uv[i * 2 + 1]!;
      cor[k * 4] = parte.cor[i * 3]! * (t ? t.r : 1) * 255;
      cor[k * 4 + 1] = parte.cor[i * 3 + 1]! * (t ? t.g : 1) * 255;
      cor[k * 4 + 2] = parte.cor[i * 3 + 2]! * (t ? t.b : 1) * 255;
      cor[k * 4 + 3] = 255;
    }
    for (let i = 0; i < parte.indice.length; i++) indice[b + i] = parte.indice[i]! + a;
    a += n;
    b += parte.indice.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(posicao, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 4, true));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('color', new BufferAttribute(cor, 4, true));
  g.setIndex(new BufferAttribute(indice, 1));
  g.computeBoundingSphere();
  g.boundingSphere ??= new Sphere();
  return g;
}
