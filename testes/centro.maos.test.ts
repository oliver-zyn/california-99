import { Bone, Group, type Object3D } from 'three';
import { expect, it } from 'vitest';
// @ts-expect-error: leitor em JavaScript, dividido com a conferência do Blender
import { Glb, posar } from '../blender/personagens/leitor.mjs';
import { Roda, TODOS } from '../src/fases/centro/roda';
import { Personagem } from '../src/motor/personagem';
import type { IdPersonagem } from '../src/motor/tipos';

interface Peca {
  nome: string;
  ossos: string[];
  j: Float64Array;
  w: Float64Array;
  indices: Float64Array;
}
type Arquivo = { json: { nodes: { name: string; children?: number[]; mesh?: number; rotation?: number[]; translation?: number[] }[] }; pecas(): Peca[] };

/** O personagem de verdade, só com o esqueleto. */
function abrir(id: IdPersonagem) {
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
  const objeto = new Group().add(...ossos.filter(o => !o.parent));
  return { p: new Personagem(id, { objeto, animacoes: [] }), pecas: glb.pecas() };
}

/** Voltas que a malha dá em torno do ponto: perto de 1 é dentro, perto de 0 é fora, mesmo com a barra aberta. */
function voltas(malha: Float64Array, indices: Float64Array, x: number, y: number, z: number): number {
  let soma = 0;
  const q = new Float64Array(9);
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const n = indices[i + k]! * 3;
      q[k * 3] = malha[n]! - x;
      q[k * 3 + 1] = malha[n + 1]! - y;
      q[k * 3 + 2] = malha[n + 2]! - z;
    }
    const [a, b, c, d, e, f, g, h, l] = q as unknown as [number, number, number, number, number, number, number, number, number];
    const [m, n, o] = [Math.hypot(a, b, c), Math.hypot(d, e, f), Math.hypot(g, h, l)];
    const det = a * (e * l - f * h) - b * (d * l - f * g) + c * (d * h - e * g);
    soma += 2 * Math.atan2(det, m * n * o + (a * d + b * e + c * f) * o + (d * g + e * h + f * l) * m + (g * a + h * b + l * c) * n);
  }
  return Math.abs(soma) / (4 * Math.PI);
}

it('na conversa do fim, só MILO tem as mãos na calça: nos bolsos', () => {
  const gente = Object.fromEntries(TODOS.map(id => [id, abrir(id)])) as Record<IdPersonagem, ReturnType<typeof abrir>>;
  const roda = new Roda(Object.fromEntries(TODOS.map(id => [id, gente[id].p])) as Record<IdPersonagem, Personagem>);
  const repouso = TODOS.map(id => {
    const ossos: [Object3D, Object3D][] = [];
    gente[id].p.raiz.traverse(o => ossos.push([o, o.clone(false)]));
    return ossos;
  });
  for (const depois of [0.5, 3.2, 4.8, 6, 7.5, 9.2, 10.6]) {
    repouso.forEach(ossos => ossos.forEach(([o, r]) => (o.position.copy(r.position), o.quaternion.copy(r.quaternion))));
    for (const id of TODOS) gente[id].p.raiz.rotation.y = roda.lugar(id, 99, depois, gente[id].p.raiz.position);
    for (const id of TODOS) roda.posar(id, 99, depois, depois + 9);
    for (const id of TODOS.filter(x => x !== 'milo')) {
      const { p, pecas } = gente[id];
      p.raiz.updateWorldMatrix(true, true);
      const mundo = (nome: string) => {
        const e = p.osso(nome)!.matrixWorld.elements;
        return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
      };
      const [pele, calca] = ['pele', 'calca'].map(n => pecas.find(x => x.nome.includes(n))!) as [Peca, Peca];
      const [corpo, pano] = [posar(pele, mundo) as Float64Array, posar(calca, mundo) as Float64Array];
      let dentro = 0;
      let vistos = 0;
      for (let i = 0; i < corpo.length / 3; i += 3) {
        const osso = pele.ossos[pele.j[i * 4]!]!;
        if (pele.w[i * 4]! < 0.5 || !/^(mao|falange|ponta|polegar)_/.test(osso)) continue;
        vistos++;
        if (voltas(pano, calca.indices, corpo[i * 3]!, corpo[i * 3 + 1]!, corpo[i * 3 + 2]!) > 0.5) dentro++;
      }
      expect(vistos).toBeGreaterThan(100);
      expect(dentro, `${id} em ${depois} s`).toBeLessThanOrEqual(vistos * 0.02);
    }
  }
}, 30_000);
