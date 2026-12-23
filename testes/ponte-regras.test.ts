import { type Group, type InstancedBufferAttribute, Mesh, MeshLambertMaterial, Quaternion, Scene, ShaderLib, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { eixo, sortearPercurso, TORRES, xDoCabo } from '../src/fases/ponte/cabo';
import { criarCabos, criarObstaculos, materialDaPonte } from '../src/fases/ponte/estrutura';
import type { MalhaDaPonte } from '../src/fases/ponte/instrumento';
import { enevoar } from '../src/fases/ponte/mar';
import { Nevoa } from '../src/fases/ponte/vento';
import { correr } from './robo';

it('a placa tapa na cena o lado em que ela bate, e as setas dela apontam para o outro', () => {
  const { obstaculos } = sortearPercurso(7);
  const grupo = criarObstaculos(obstaculos);
  obstaculos.forEach((o, i) => {
    const peca = grupo.children[i] as Group;
    expect(peca.position.x).toBe(xDoCabo(o.z));
    if (o.tipo !== 'placa') return;
    // O painel das setas é a única peça plana, de quatro cantos.
    const { position: p, uv } = (peca.children as Mesh[]).find(m => m.geometry.attributes['position']!.count === 4)!.geometry.attributes;
    // A direita da tela é -X.
    for (let k = 0; k < 4; k++) expect(-p!.getX(k) * o.lado).toBeGreaterThan(0);
    const [a, b] = [0, 1, 2, 3].sort((k, j) => uv!.getX(k) - uv!.getX(j)).filter((_, k) => k === 0 || k === 3);
    expect(-(p!.getX(b!) - p!.getX(a!)) * o.lado).toBeLessThan(0);
  });
});

it('a névoa cruza o cabo certo, no lado para onde o vento empurra', () => {
  for (const semente of [3, 7]) {
    const { rajadas } = sortearPercurso(semente);
    const { lugar, jeito } = new Nevoa(rajadas).geometry.attributes as Record<string, InstancedBufferAttribute>;
    const porRajada = lugar!.count / rajadas.length;
    rajadas.forEach(({ z, lado }, i) => {
      for (let k = i * porRajada; k < (i + 1) * porRajada; k++) {
        expect(lugar!.getX(k)).toBe(xDoCabo(z));
        expect(Math.sign(jeito!.getW(k))).toBe(-lado);
      }
    });
  }
});

it('a névoa por distância entra mesmo no shader do Three.js', () => {
  const malha = new Mesh(undefined, new MeshLambertMaterial());
  enevoar(new Scene().add(malha));
  const programa = { fragmentShader: ShaderLib.lambert.fragmentShader, vertexShader: '', uniforms: {} };
  malha.material.onBeforeCompile(programa as never, null as unknown as WebGLRenderer);
  expect(programa.fragmentShader).toContain('exp(-vFogDepth');
  expect(programa.fragmentShader).not.toContain('#include <fog_fragment>');
});

it('o ar violeta e o rebote frio entram no shader do aço e do cabo que a cena usa, e só neles', () => {
  const fragmento = (material: MeshLambertMaterial) => {
    enevoar(new Scene().add(new Mesh(undefined, material)));
    const programa = { fragmentShader: ShaderLib.lambert.fragmentShader, vertexShader: '', uniforms: {} };
    material.onBeforeCompile(programa as never, null as unknown as WebGLRenderer);
    return { texto: programa.fragmentShader, chave: material.customProgramCacheKey() };
  };
  const REBOTE = 'totalEmissiveRadiance += (diffuseColor.rgb';
  const AR = 'smoothstep(70.0, 360.0, vFogDepth)';
  const aco = fragmento(materialDaPonte());
  const cabo = fragmento((criarCabos().children[0] as Mesh<never, MeshLambertMaterial>).material);
  const resto = fragmento(new MeshLambertMaterial());
  expect([aco.texto.includes(AR), aco.texto.includes(REBOTE)]).toEqual([true, true]);
  expect([cabo.texto.includes(AR), cabo.texto.includes(REBOTE)]).toEqual([true, false]);
  expect([resto.texto.includes(AR), resto.texto.includes(REBOTE)]).toEqual([false, false]);
  expect(new Set([aco.chave, cabo.chave, resto.chave]).size).toBe(3);
});

it.each([7, 10])('o nível e o texto mandam para o lado que livra, e a tempo (semente %i)', async semente => {
  const { obstaculos, rajadas } = sortearPercurso(semente);
  const placas = obstaculos.filter(o => o.tipo === 'placa');
  const erradas = new Set<string>();
  const avisada = new Map<number, number>();
  const { avisos } = await correr('ponte', semente, (passo, { fase, personagem, instrumento }) => {
    // Sem isto a posição na cena só muda a cada seis passos.
    fase.desenhar(1, 0);
    const { z } = personagem.raiz.position;
    const { incline } = instrumento as MalhaDaPonte;
    const placa = placas.find(o => o.z > z + 0.5 && o.z - z < 22);
    if (placa && incline !== -placa.lado) erradas.add(`placa ${placa.z.toFixed(0)}`);
    for (const r of rajadas) {
      const comPlaca = placas.some(o => o.z > z - 1 && o.z - z < 41);
      if (!comPlaca && r.z - z > 1 && r.z - z < 12 && incline !== -r.lado) erradas.add(`vento ${r.z.toFixed(0)}`);
      if (!avisada.has(r.z) && r.z > z && r.z - z < 40 && incline) avisada.set(r.z, passo);
      // Do aviso ao vento, o tempo de reagir.
      if (z >= r.z && z < r.z + 1 && passo - (avisada.get(r.z) ?? passo) < 45) erradas.add(`vento ${r.z.toFixed(0)} sem aviso`);
    }
    return fase.piloto();
  });
  expect([...erradas]).toEqual([]);
  const primeiro = [...placas, ...rajadas].sort((a, b) => a.z - b.z)[0]!;
  expect(avisos.find(t => t.startsWith('LEAN'))).toBe(primeiro.lado > 0 ? 'LEAN LEFT!' : 'LEAN RIGHT!');
  // Cada lado se ensina uma vez só.
  expect(avisos.filter(t => t.startsWith('LEAN')).length).toBeLessThanOrEqual(2);
}, 60_000);

it('o corpo nunca dá um tranco: nem no pouso de meia-volta, nem no de um salto curto', async () => {
  const graus = async (inicio: (z: number, y: number) => object | null, vale: (z: number) => boolean, pular = 0) => {
    const antes = new Quaternion();
    let maior = 0;
    await correr('ponte', 4, (passo, { fase, placar, personagem: { raiz } }) => {
      fase.desenhar(1, 0);
      const { y, z } = raiz.position;
      const giro = passo ? (antes.angleTo(raiz.quaternion) * 180) / Math.PI : 0;
      if (vale(z)) maior = Math.max(maior, giro);
      antes.copy(raiz.quaternion);
      if (z > pular) placar.tempo = 0;
      return { ...fase.piloto(), ...inicio(z, y) };
    });
    return maior;
  };
  // Quem pousa de costas segue de costas até a torre, que o desvira no ar.
  const meia = await graus((z, y) => (y - eixo(z) > 1.2 && z > 60 && z < 350 ? { x: 1, acao: false } : null), z => z > 60 && z < TORRES[1] + 90, TORRES[1] + 90);
  expect(meia).toBeLessThan(25);
  // Soltando o pulo já na beirada da terceira torre, o voo é o mais curto de todos.
  const t = TORRES[3];
  const curto = await graus(z => (z > t - 24 && z < t + 3 ? { pular: z < t - 2.9 } : null), z => z > t && z < t + 60, t + 60);
  expect(curto).toBeLessThan(25);
}, 60_000);
