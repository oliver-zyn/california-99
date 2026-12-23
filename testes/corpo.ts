import { Bone, Group, type Object3D, Triangle, Vector3 } from 'three';
// @ts-expect-error: leitor em JavaScript, dividido com a conferência do Blender
import { Glb, posar } from '../blender/personagens/leitor.mjs';
import { Personagem } from '../src/motor/personagem';
import type { IdPersonagem } from '../src/motor/tipos';

interface Peca {
  nome: string;
  ossos: string[];
  v: Float64Array;
  j: Float64Array;
  w: Float64Array;
  indices: Float64Array;
}
type Arquivo = { json: { nodes: { name: string; children?: number[]; mesh?: number; rotation?: number[]; translation?: number[] }[] }; pecas(): Peca[] };
type Ponto = { x: number; y: number; z: number; osso: string };

/** O personagem de verdade, sem animação, com a malha que os ossos vestem. */
export class CorpoDeVerdade {
  readonly personagem: Personagem;
  readonly #pecas: Peca[];

  constructor(id: IdPersonagem) {
    const glb = new Glb(`public/modelos/personagens/${id}.glb`) as Arquivo;
    const { nodes } = glb.json;
    const ossos = nodes.map(n => {
      const o: Object3D = new Bone();
      o.name = n.name;
      if (n.rotation) o.quaternion.fromArray(n.rotation);
      if (n.translation) o.position.fromArray(n.translation);
      return o;
    });
    nodes.forEach((n, i) => n.children?.forEach(f => ossos[i]!.add(ossos[f]!)));
    this.personagem = new Personagem(id, { objeto: new Group().add(...ossos.filter(o => !o.parent)), animacoes: [] });
    this.#pecas = glb.pecas();
  }

  /** Pontos da malha no mundo, só os presos aos ossos cujo nome casa com `quais`. */
  pontos(malha: string, quais: RegExp): Ponto[] {
    const { raiz } = this.personagem;
    raiz.updateWorldMatrix(true, true);
    const mundo = (nome: string) => {
      const e = this.personagem.osso(nome)!.matrixWorld.elements;
      return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
    };
    return this.#pecas.filter(p => p.nome.includes(malha)).flatMap(p => {
      const v = posar(p, mundo) as Float64Array;
      return Array.from({ length: v.length / 3 }, (_, i) => ({ x: v[i * 3]!, y: v[i * 3 + 1]!, z: v[i * 3 + 2]!, osso: p.ossos[p.j[i * 4]!]! }))
        .filter((o, i) => p.w[i * 4]! >= 0.5 && quais.test(o.osso));
    });
  }
}

/** Malha parada, para medir a que distância dela está um ponto. */
export class Solido {
  readonly #triangulos: Triangle[] = [];
  readonly #perto = new Vector3();

  constructor(arquivo: string, malha: string) {
    for (const { v, indices } of (new Glb(arquivo) as Arquivo).pecas().filter(p => p.nome.includes(malha))) {
      const em = (i: number) => new Vector3().fromArray(v, indices[i]! * 3);
      for (let i = 0; i < indices.length; i += 3) this.#triangulos.push(new Triangle(em(i), em(i + 1), em(i + 2)));
    }
  }

  /** Metros até a superfície: negativo por dentro. */
  distancia({ x, y, z }: { x: number; y: number; z: number }): number {
    const p = new Vector3(x, y, z);
    let menor = Infinity;
    let voltas = 0;
    for (const t of this.#triangulos) {
      menor = Math.min(menor, t.closestPointToPoint(p, this.#perto).distanceToSquared(p));
      const [a, b, c] = [t.a.clone().sub(p), t.b.clone().sub(p), t.c.clone().sub(p)];
      const [m, n, o] = [a.length(), b.length(), c.length()];
      voltas += 2 * Math.atan2(a.dot(b.clone().cross(c)), m * n * o + a.dot(b) * o + b.dot(c) * m + c.dot(a) * n);
    }
    return Math.sqrt(menor) * (Math.abs(voltas) > 2 * Math.PI ? -1 : 1);
  }
}
