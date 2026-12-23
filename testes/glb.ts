import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three';

interface Gltf {
  nodes: { name?: string; mesh?: number; children?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Uma peça de um kit em GLB, só com a forma: cada malha leva o nome do nó dela. */
export function pecaDoGlb(arquivo: string, nome: string): Group {
  const dados = readFileSync(arquivo);
  const fim = 20 + dados.readUInt32LE(12);
  const json = JSON.parse(dados.subarray(20, fim).toString()) as Gltf;
  const bin = dados.subarray(fim + 8);
  const ler = (i: number): number[] => {
    const a = json.accessors[i]!;
    const v = json.bufferViews[a.bufferView]!;
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]!;
    const [bytes, le] = ({
      5123: [2, o => bin.readUInt16LE(o)], 5125: [4, o => bin.readUInt32LE(o)], 5126: [4, o => bin.readFloatLE(o)],
    } as Record<number, [number, (o: number) => number]>)[a.componentType]!;
    const inicio = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count * n }, (_, k) => le(inicio + Math.floor(k / n) * (v.byteStride ?? bytes * n) + (k % n) * bytes));
  };
  const peca = new Group();
  const raiz = json.nodes.find(n => n.name === nome);
  if (!raiz) throw new Error(`${nome} não está em ${arquivo}`);
  for (const no of [raiz, ...(raiz.children ?? []).map(i => json.nodes[i]!)]) {
    if (no.mesh === undefined) continue;
    for (const p of json.meshes[no.mesh]!.primitives) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(ler(p.attributes['POSITION']!)), 3));
      g.setIndex(ler(p.indices));
      const m = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
      m.name = no.name ?? '';
      peca.add(m);
    }
  }
  return peca;
}
