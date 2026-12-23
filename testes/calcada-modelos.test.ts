import { type Mesh, MeshPhongMaterial, ShaderLib, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: o leitor dos scripts do Blender não tem tipos.
import { Glb, posar } from '../blender/personagens/leitor.mjs';
import { nevoaDoMorro, segurarOClaro } from '../src/fases/calcada/cenario';
import { pecaDoGlb } from './glb';

type V3 = [number, number, number];
const ponto = (v: ArrayLike<number>, i: number): V3 => [v[i * 3]!, v[i * 3 + 1]!, v[i * 3 + 2]!];
const menos = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vezes = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Se o raio encontra algum triângulo a menos de `longe`. */
function encontra(v: ArrayLike<number>, triangulos: number[][], o: V3, d: V3, longe: number): boolean {
  return triangulos.some(([a, b, c]) => {
    const p = ponto(v, a!);
    const [e1, e2, s] = [menos(ponto(v, b!), p), menos(ponto(v, c!), p), menos(o, p)];
    const h = cruz(d, e2);
    const det = vezes(e1, h);
    if (Math.abs(det) < 1e-12) return false;
    const u = vezes(s, h) / det;
    const q = cruz(s, e1);
    const w = vezes(d, q) / det;
    const t = vezes(e2, q) / det;
    return u >= 0 && w >= 0 && u + w <= 1 && t > -0.001 && t < longe;
  });
}

const trincas = (indices: ArrayLike<number>) => Array.from({ length: indices.length / 3 }, (_, i) => [indices[i * 3]!, indices[i * 3 + 1]!, indices[i * 3 + 2]!]);

describe('calçada: camisa por fora da calça', () => {
  const clipes = new Glb('public/modelos/personagens/animacoes.glb');

  it.each(['turista', 'rapaz', 'skatista', 'executivo', 'tecnico'])('a calça não fura a camisa: %s', nome => {
    const glb = new Glb(`public/modelos/calcada/gente/${nome}.glb`);
    const peca = glb.pecas().find((p: { material: { name: string } }) => p.material.name === 'gente');
    const atributos = glb.json.meshes.find((m: { name: string }) => m.name === peca.nome).primitives[0].attributes;
    const [cor, normal] = [glb.ler(atributos.COLOR_0), glb.ler(atributos.NORMAL)];
    const n = peca.v.length / 3;
    const canais = cor.length / n;
    const marca = (i: number) => [0, 1, 2].map(k => (cor[i * canais + k] > 0.5 ? 1 : 0)).join('');
    const camisa = trincas(peca.indices).filter(t => t.every(i => marca(i) === '100'));
    const barra = Math.min(...camisa.flat().map(i => peca.v[i * 3 + 1]));
    // Só o lado de fora da calça, acima da barra da camisa.
    const cobertos = Array.from({ length: n }, (_, i) => i).filter(i => {
      const [x, y, z] = ponto(peca.v, i);
      return marca(i) === '010' && y > barra + 0.03 && normal[i * 3] * x + normal[i * 3 + 2] * z > 0.6 * Math.hypot(x, z);
    });
    expect(cobertos.length).toBeGreaterThan(60);
    const adiante = { ...peca, v: peca.v.map((x: number, i: number) => x + normal[i] * 0.01) };
    for (const [clipe, t] of [['parado', 0], ['andar', 0.35], ['correr', 0.1], ['correr', 0.25]] as const) {
      const mundo = clipes.mundo(clipes.animacao(clipe), t);
      const [v, fora] = [posar(peca, mundo), posar(adiante, mundo)];
      const aMostra = cobertos.filter(i => {
        const p = ponto(v, i);
        return !encontra(v, camisa, p, menos(ponto(fora, i), p).map(x => x * 100) as V3, 0.12);
      });
      expect(aMostra.length / cobertos.length, `${clipe} ${t}`).toBeLessThan(0.1);
    }
  });
});

/** Separa a malha nas peças soltas que a formam, pelos pontos que elas dividem. */
function soltas(v: ArrayLike<number>, indices: ArrayLike<number>): number[][] {
  const pai = Array.from({ length: v.length / 3 }, (_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i]!)));
  const noLugar = new Map<string, number>();
  pai.forEach((_, i) => {
    const onde = ponto(v, i).map(x => x.toFixed(4)).join();
    if (noLugar.has(onde)) pai[raiz(i)] = raiz(noLugar.get(onde)!);
    else noLugar.set(onde, i);
  });
  for (const [a, b, c] of trincas(indices)) {
    pai[raiz(a!)] = raiz(b!);
    pai[raiz(c!)] = raiz(b!);
  }
  const grupos = new Map<number, number[]>();
  pai.forEach((_, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]));
  return [...grupos.values()];
}

it('estúdio: correndo, as pernas do cozinheiro não furam o avental', () => {
  const clipes = new Glb('public/modelos/personagens/animacoes.glb');
  const glb = new Glb('public/modelos/calcada/gente/cozinheiro.glb');
  const peca = glb.pecas().find((p: { material: { name: string } }) => p.material.name === 'gente');
  const normal = glb.ler(glb.json.meshes.find((m: { name: string }) => m.name === peca.nome).primitives[0].attributes.NORMAL);
  const alturas = (g: number[]) => g.map(i => peca.v[i * 3 + 1] as number);
  const grupos = soltas(peca.v, peca.indices).filter(g => g.length > 200);
  const daCintura = grupos.filter(g => Math.abs(Math.max(...alturas(g)) - 1.05) < 0.05);
  const calca = daCintura.find(g => Math.min(...alturas(g)) < 0.1)!;
  const avental = new Set(daCintura.find(g => Math.abs(Math.min(...alturas(g)) - 0.62) < 0.05));
  const pano = trincas(peca.indices).filter(t => t.every(i => avental.has(i)));
  const cobertos = calca.filter(i => {
    const [x, y, z] = ponto(peca.v, i);
    // Por fora de cada perna, e não entre as duas.
    return y > 0.66 && y < 0.98 && normal[i * 3] * x + normal[i * 3 + 2] * z > 0.6 * Math.hypot(x, z);
  });
  expect(cobertos.length).toBeGreaterThan(60);
  const adiante = { ...peca, v: peca.v.map((x: number, i: number) => x + normal[i] * 0.01) };
  for (const [clipe, t] of [['parado', 0], ['andar', 0.35], ['correr', 0.1], ['correr', 0.25], ['correr', 0.4]] as const) {
    const mundo = clipes.mundo(clipes.animacao(clipe), t);
    const [v, fora] = [posar(peca, mundo), posar(adiante, mundo)];
    const aMostra = cobertos.filter(i => {
      const p = ponto(v, i);
      return !encontra(v, pano, p, menos(ponto(fora, i), p).map(x => x * 100) as V3, 0.25);
    });
    expect.soft(aMostra.length / cobertos.length, `${clipe} ${t}`).toBeLessThan(0.1);
  }
});

describe('calçada: carros', () => {
  const glb = new Glb('public/modelos/calcada/kit.glb');
  const malha = (nome: string) => {
    const primitiva = glb.json.meshes[glb.nos[glb.indice[nome]].mesh].primitives[0];
    return { v: glb.ler(primitiva.attributes.POSITION) as Float64Array, triangulos: trincas(glb.ler(primitiva.indices)) };
  };

  it.each(['carro_0', 'carro_1', 'carro_2', 'taxi', 'van'])('nem a lataria nem o friso cobrem as rodas: %s', nome => {
    const { v } = malha(`${nome}_liso`);
    const noChao = Array.from({ length: v.length / 3 }, (_, i) => ponto(v, i)).filter(p => p[1] < 0.005).map(p => p[2]);
    const cobertos: string[] = [];
    for (const lado of [-1, 1]) {
      const eixo = noChao.filter(z => Math.sign(z) === lado);
      const z = (Math.min(...eixo) + Math.max(...eixo)) / 2;
      for (const parte of ['pintura', 'metal']) {
        const { v: casca, triangulos } = malha(`${nome}_${parte}`);
        for (const x of [-1.5, 1.5]) for (const r of [0, 0.18, 0.32]) for (let a = 0; a < (r ? 24 : 1); a++) {
          const p: V3 = [x, 0.335 + r * Math.sin(a * Math.PI / 12), z + r * Math.cos(a * Math.PI / 12)];
          // Até a face de fora do pneu.
          if (encontra(casca, triangulos, p, [-Math.sign(x), 0, 0], 0.72)) cobertos.push(`${parte} ${lado} ${x} ${r} ${a * 15}`);
        }
      }
    }
    expect(cobertos).toEqual([]);
  });
});

describe('calçada: morro', () => {
  it('a névoa do morro entra no desenho no lugar da comum', () => {
    const material = new MeshPhongMaterial();
    nevoaDoMorro(material);
    const shader = { fragmentShader: ShaderLib.phong.fragmentShader, vertexShader: '', uniforms: {} };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('0.34 * smoothstep(60.0, 420.0, vFogDepth)');
    expect(shader.fragmentShader).not.toContain('#include <fog_fragment>');
  });
});

describe('calçada: paredes das lojas', () => {
  const LOJAS = ['roupa', 'rosquinha', 'perucas', 'discos', 'penhor', 'mapas', 'cafe', 'jeans', 'hotel', 'livros', 'fotos', 'vestidos', 'moda', 'bebidas'];

  it.each(LOJAS)('nenhuma face divide o plano com a de outro material: %s', nome => {
    const faces = pecaDoGlb('public/modelos/calcada/kit.glb', `loja_${nome}`).children.flatMap(o => {
      const { geometry: g } = o as Mesh;
      const v = (i: number) => new Vector3().fromBufferAttribute(g.attributes['position']!, g.index!.getX(i));
      return Array.from({ length: g.index!.count / 3 }, (_, i) => {
        const t = new Triangle(v(i * 3), v(i * 3 + 1), v(i * 3 + 2));
        const n = t.getNormal(new Vector3());
        return { de: o.name, t, n, d: n.dot(t.a), area: t.getArea() };
      });
      // A divisa com a loja vizinha fica tapada por ela.
    }).filter(f => f.area > 1e-4 && !(Math.abs(f.n.z) > 0.99 && Math.abs(f.d) > 3.99));
    const p = new Vector3();
    const dentro = (a: Triangle, b: Triangle) => [[0.34, 0.33], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.9, 0.05], [0.05, 0.9], [0.05, 0.05]].some(([s, t]) => {
      p.set(0, 0, 0).addScaledVector(a.a, s!).addScaledVector(a.b, t!).addScaledVector(a.c, 1 - s! - t!);
      return b.containsPoint(p);
    });
    const brigas = new Set<string>();
    faces.forEach((a, i) => {
      for (const b of faces.slice(i + 1)) {
        if (a.de === b.de || a.n.dot(b.n) < 0.9999 || Math.abs(a.d - b.d) > 0.002) continue;
        if (dentro(a.t, b.t) || dentro(b.t, a.t)) brigas.add(`${a.de} x ${b.de} em ${a.d.toFixed(2)}`);
      }
    });
    expect([...brigas]).toEqual([]);
  });

  it('o claro do reboco é seguro antes do teto do contraste', () => {
    const m = new MeshPhongMaterial();
    segurarOClaro(m);
    const shader = { fragmentShader: ShaderLib.phong.fragmentShader };
    m.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toMatch(/opaque_fragment>\s+#ifdef USE_MAP\s+vec3 semTextura/);
  });
});
