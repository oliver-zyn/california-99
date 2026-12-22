import { type Group, type InstancedBufferAttribute, Mesh, MeshLambertMaterial, type PerspectiveCamera, Quaternion, Scene, ShaderLib, Vector3, type WebGLRenderer } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { eixo, sortearPercurso, TORRES, xDoCabo } from '../src/fases/ponte/cabo';
import { criarCabos, criarObstaculos, materialDaPonte } from '../src/fases/ponte/estrutura';
import type { MalhaDaPonte } from '../src/fases/ponte/instrumento';
import { enevoar } from '../src/fases/ponte/mar';
import { Nevoa } from '../src/fases/ponte/vento';
import { CameraJogo } from '../src/motor/camera';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

/** A câmera que a fase usa: `correr` não a mostra. */
function espiarCamera(): { three: PerspectiveCamera | null } {
  const vista: { three: PerspectiveCamera | null } = { three: null };
  const mirar = CameraJogo.prototype.mirar;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    vista.three = this.three;
    mirar.apply(this, a);
  });
  return vista;
}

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

it('de frente ou de costas, direita é a direita da tela, e a volta para as costas é um corte', async () => {
  const camera = espiarCamera();
  const frente = sortearPercurso(3).respiros[1]!;
  const lados: { z: number; tela: number; deFrente: boolean }[] = [];
  const antes = new Vector3();
  let corte = 0;
  await correr('ponte', 3, (_, { fase, personagem, placar }) => {
    fase.desenhar(1, 1 / 60);
    const p = personagem.raiz.position;
    const c = camera.three!;
    if (p.z < frente.de) return fase.piloto();
    c.updateMatrixWorld();
    const deFrente = c.position.z > p.z;
    if (p.z > frente.ate - 1 && p.z < frente.ate + 2) corte = Math.max(corte, c.position.distanceTo(antes));
    antes.copy(c.position);
    if (p.z > frente.ate + 14) placar.tempo = 0;
    const meio = new Vector3(xDoCabo(p.z), p.y, p.z).project(c).x;
    // Só depois de o corpo ter tempo de ir para o lado.
    if ((p.z > frente.de + 15 && p.z < frente.ate - 1) || p.z > frente.ate + 10) lados.push({ z: p.z, tela: p.clone().project(c).x - meio, deFrente });
    return { x: 1 };
  });
  expect(new Set(lados.map(l => l.deFrente)).size).toBe(2);
  for (const { tela } of lados) expect(tela).toBeGreaterThan(0);
  expect(corte).toBeGreaterThan(3);
}, 60_000);

it('fora dos cortes planejados a câmera nunca pula', async () => {
  const camera = espiarCamera();
  const { respiros } = sortearPercurso(7);
  const antes = new Vector3();
  const pulos: number[] = [];
  await correr('ponte', 7, (passo, { fase, personagem: { raiz } }) => {
    // `correr` também desenha de seis em seis passos: aqui só vale o quadro de cada passo.
    if (!passo) {
      const desenhar = fase.desenhar.bind(fase);
      fase.desenhar = (alfa, dt) => void (dt < 0.05 && desenhar(alfa, dt));
    }
    fase.desenhar(1, 1 / 60);
    const lugar = camera.three!.position.clone().sub(raiz.position);
    if (passo && lugar.distanceTo(antes) > 0.6) pulos.push(raiz.position.z);
    antes.copy(lugar);
    return fase.piloto();
  });
  // No teto do caminhão a câmera corta para o rosto e para o conversível.
  const cortes = [...respiros.flatMap(r => [r.de, r.ate]), 1558, 1593];
  for (const z of pulos) {
    const depoisDaTorre = TORRES.some((t, n) => n && z > t + 45 && z < t + 75);
    expect(depoisDaTorre || cortes.some(c => Math.abs(c - z) < 6), `pulo em z ${z.toFixed(0)}`).toBe(true);
  }
  expect(pulos.length).toBeLessThanOrEqual(10);
}, 60_000);

it('o corpo nunca dá um tranco: nem no corte para as costas, nem no pouso de um salto curto', async () => {
  const { ate } = sortearPercurso(4).respiros[0]!;
  const graus = async (inicio: (z: number, y: number) => object | null, vale: (z: number) => boolean, pular = 0) => {
    const antes = new Quaternion();
    let [maior, soma] = [0, 0];
    await correr('ponte', 4, (passo, { fase, placar, personagem: { raiz } }) => {
      fase.desenhar(1, 0);
      const { y, z } = raiz.position;
      const giro = passo ? (antes.angleTo(raiz.quaternion) * 180) / Math.PI : 0;
      if (vale(z)) [maior, soma] = [Math.max(maior, giro), soma + giro];
      antes.copy(raiz.quaternion);
      if (z > pular) placar.tempo = 0;
      return { ...fase.piloto(), ...inicio(z, y) };
    });
    return { maior, soma };
  };
  // Pulo com meia-volta antes do respiro. O primeiro passo depois de `ate` é o do corte.
  const corte = await graus((z, y) => (y - eixo(z) > 1.2 && z > 60 && z < 350 ? { x: 1, acao: false } : null), z => z > ate + 0.5 && z < ate + 9, ate + 9);
  expect(corte.soma).toBeLessThan(30);
  // Soltando o pulo já na beirada da terceira torre, o voo é o mais curto de todos.
  const t = TORRES[3];
  const curto = await graus(z => (z > t - 24 && z < t + 3 ? { pular: z < t - 2.9 } : null), z => z > t && z < t + 60, t + 60);
  expect(curto.maior).toBeLessThan(25);
}, 60_000);
