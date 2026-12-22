import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sorteio } from '../../motor/sorteio';
import { chaoDoCabo, xDoCabo } from './cabo';

function corpo(): BufferGeometry {
  const pinta = (g: BufferGeometry, cor: [number, number, number]) => {
    const solta = g.toNonIndexed();
    solta.deleteAttribute('uv');
    const n = solta.attributes['position']!.count;
    solta.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => cor).flat()), 3));
    return solta;
  };
  return mergeGeometries([
    pinta(new SphereGeometry(0.1, 14, 10).scale(0.85, 0.85, 2.1).translate(0, 0.17, 0), [0.93, 0.93, 0.95]),
    pinta(new SphereGeometry(0.065, 12, 8).translate(0, 0.27, 0.2), [0.97, 0.97, 0.98]),
    pinta(new SphereGeometry(0.02, 8, 6).scale(0.8, 0.8, 2.6).translate(0, 0.262, 0.29), [0.95, 0.7, 0.1]),
    pinta(new SphereGeometry(0.06, 8, 6).scale(1.1, 0.25, 1.8).translate(0, 0.18, -0.25), [0.2, 0.2, 0.24]),
    pinta(new SphereGeometry(0.02, 6, 5).scale(0.6, 3.4, 0.6).translate(0.03, 0.04, 0), [0.9, 0.6, 0.15]),
    pinta(new SphereGeometry(0.02, 6, 5).scale(0.6, 3.4, 0.6).translate(-0.03, 0.04, 0), [0.9, 0.6, 0.15]),
  ]);
}

/** Asa em dois ossos: perto do corpo e ponta escura. Nasce para +X. */
function asa(): BufferGeometry {
  const g = new BufferGeometry();
  const p = [0, 0, 0.1, 0, 0, -0.09, 0.34, 0.05, 0.13, 0.34, 0.05, -0.08, 0.74, 0, -0.1];
  const c = [0.8, 0.82, 0.88, 0.8, 0.82, 0.88, 0.8, 0.82, 0.88, 0.7, 0.72, 0.8, 0.1, 0.1, 0.13];
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3]);
  g.computeVertexNormals();
  return g;
}

interface Ave {
  raiz: Group;
  asas: [Mesh, Mesh];
  z: number;
  voo: number;
  lado: number;
  fase: number;
}

/** Gaivotas pousadas no cabo, que levantam voo quando a prancha chega. */
export class Gaivotas extends Group {
  readonly #aves: Ave[] = [];

  constructor(lugares: readonly number[]) {
    super();
    const material = new MeshLambertMaterial({ vertexColors: true, side: 2 });
    const [doCorpo, daAsa] = [corpo(), asa()];
    const s = new Sorteio(55);
    for (const lugar of lugares) {
      for (let k = 0; k < s.inteiro(1, 3); k++) {
        const z = lugar + k * s.entre(0.7, 1.4);
        const raiz = new Group();
        const tronco = new Mesh(doCorpo, material);
        const asas: [Mesh, Mesh] = [new Mesh(daAsa, material), new Mesh(daAsa, material)];
        for (const [i, malha] of asas.entries()) {
          malha.position.set(i ? -0.05 : 0.05, 0.21, 0.02);
          malha.scale.x = i ? -1 : 1;
          malha.visible = false;
          malha.castShadow = true;
        }
        tronco.castShadow = true;
        raiz.add(tronco, ...asas);
        raiz.scale.setScalar(1.5);
        raiz.position.set(xDoCabo(z), chaoDoCabo.altura(0, z), z);
        raiz.rotation.y = s.entre(-2, 2);
        this.#aves.push({ raiz, asas, z, voo: -1, lado: s.chance(0.5) ? 1 : -1, fase: s.entre(0, 6) });
        this.add(raiz);
      }
    }
  }

  espantar(z: number): void {
    for (const ave of this.#aves) if (ave.voo < 0 && ave.z - z < 15 && ave.z > z - 5) ave.voo = 0;
  }

  atualizar(dt: number): void {
    for (const ave of this.#aves) {
      if (ave.voo < 0 || ave.voo > 6) continue;
      ave.voo += dt;
      const { raiz, asas, lado, voo, fase } = ave;
      const rumo = lado * 1.1;
      raiz.rotation.y += (rumo - raiz.rotation.y) * Math.min(1, dt * 7);
      raiz.position.x += Math.sin(rumo) * dt * (3 + voo * 5);
      raiz.position.z += Math.cos(rumo) * dt * (5 + voo * 3);
      raiz.position.y += dt * 3.4;
      const bate = Math.sin(voo * 21 + fase) * 0.8;
      for (const [i, malha] of asas.entries()) {
        malha.visible = true;
        malha.rotation.z = i ? -bate : bate;
      }
      if (voo > 6) raiz.visible = false;
    }
  }
}
