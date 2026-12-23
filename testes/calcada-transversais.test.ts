import { type Material, Mesh, MeshPhongMaterial, type Object3D, Raycaster, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: o leitor dos scripts do Blender não tem tipos.
import { Glb } from '../blender/personagens/leitor.mjs';
import { Rua } from '../src/fases/calcada/cenario';
import { CRUZAMENTOS, sortearMapa } from '../src/fases/calcada/mapa';

// A rua de verdade, com as peças do kit, sem o que precisa de tela.
vi.mock('../src/fases/calcada/gente', () => ({ SEM_TELA: false }));
vi.mock('../src/fases/calcada/luzes', () => ({ criarHalos: () => new Mesh() }));
vi.mock('../src/fases/calcada/materiais', () => ({ vestirKit: (m: Map<string, Material>) => m, pintarReflexo: () => null }));
vi.mock('../src/fases/calcada/kit', async importar => ({
  ...(await importar<object>()),
  abrirKit: async () => {
    const glb = new Glb('public/modelos/calcada/kit.glb');
    const pecas = new Map();
    const materiais = new Map<string, Material>();
    for (const raiz of glb.json.scenes[0].nodes.map((i: number) => glb.json.nodes[i])) {
      const partes = [raiz, ...(raiz.children ?? []).map((i: number) => glb.json.nodes[i])]
        .filter(no => no.mesh !== undefined)
        .flatMap(no => glb.json.meshes[no.mesh].primitives)
        .map(p => {
          const material: string = glb.json.materials[p.material].name;
          materiais.set(material, Object.assign(new MeshPhongMaterial(), { name: material }));
          const posicao = Float32Array.from(glb.ler(p.attributes.POSITION) as ArrayLike<number>);
          const n = posicao.length / 3;
          return {
            material, posicao, normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), cor: new Float32Array(n * 3),
            indice: Uint32Array.from(glb.ler(p.indices) as ArrayLike<number>),
          };
        });
      pecas.set(raiz.name, partes);
    }
    return { pecas, materiais };
  },
}));

/** As travessias em que se joga, e a que se vê depois do fim. */
const TRAVESSIAS = [...CRUZAMENTOS, CRUZAMENTOS.at(-1)! + 94];
const RAD = Math.PI / 180;

describe('calçada: transversais', () => {
  const rua = new Rua();
  beforeAll(async () => {
    await rua.carregar(sortearMapa(5), 5);
  });

  /** O que está no desenho visto de `olho`, sem o chão. */
  function paredes(olho: Vector3): Mesh[] {
    rua.desenhar(olho, 0);
    const malhas: Mesh[] = [];
    const juntar = (o: Object3D) => {
      if (!o.visible) return;
      const m = o as Mesh;
      // Os carros soltos não fecham nada.
      if (m.isMesh && m.geometry.index && o.parent!.position.y === 0) malhas.push(m);
      o.children.forEach(juntar);
    };
    juntar(rua.raiz);
    return malhas;
  }

  it.each(TRAVESSIAS)('do meio da travessia em z=%i, todo olhar de lado acaba em alguma coisa', z => {
    const raio = new Raycaster();
    const abertos: string[] = [];
    for (const dz of [-14, -9, 0, 9]) {
      const olho = new Vector3(0, 1.9, z + dz);
      const malhas = paredes(olho);
      for (const lado of [-1, 1]) {
        // De quase para a frente a quase para trás, medido a partir de +Z.
        for (let giro = 30; giro <= 150; giro += 10) {
          for (const sobe of [0.5, 5]) {
            raio.set(olho, new Vector3(lado * Math.sin(giro * RAD), Math.tan(sobe * RAD), Math.cos(giro * RAD)).normalize());
            // Antes dos morros: só eles, sem prédio na frente, deixariam o chão acabar no nada.
            raio.far = 100;
            if (!raio.intersectObjects(malhas, false).length) abertos.push(`dz=${dz} lado=${lado} giro=${giro} sobe=${sobe}`);
          }
        }
      }
    }
    expect(abertos).toEqual([]);
  });

  it.each(TRAVESSIAS)('os carros passam livres pela transversal em z=%i', z => {
    const malhas = paredes(new Vector3(0, 1.9, z));
    const raio = new Raycaster(new Vector3(), new Vector3(1, 0, 0), 0, 112);
    const batidas: string[] = [];
    for (const faixa of [-3.1, 3.1]) {
      for (const borda of [-0.95, 0, 0.95]) {
        for (const y of [0.1, 0.7, 1.35]) {
          raio.ray.origin.set(-56, y, z + faixa + borda);
          const [toque] = raio.intersectObjects(malhas, false);
          if (toque) batidas.push(`${toque.object.name} em x=${toque.point.x.toFixed(1)} y=${y} dz=${(faixa + borda).toFixed(2)}`);
        }
      }
    }
    expect(batidas).toEqual([]);
  });
});
