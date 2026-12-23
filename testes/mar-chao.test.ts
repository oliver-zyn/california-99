import { DoubleSide, type InstancedMesh, Matrix4, type Mesh, MeshLambertMaterial, Raycaster, ShaderLib, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { criarFundo, materialDoFundo } from '../src/fases/mar/cenario';
import { Fundo } from '../src/fases/mar/fundo';
import { criarAlgas, criarFolhas } from '../src/fases/mar/plantas';

it.each([1, 3, 8])('todo talo de alga e todo tufo de capim entra no chão desenhado, na semente %i', semente => {
  const fundo = new Fundo(semente);
  const chao = criarFundo(fundo, new MeshLambertMaterial()).children[0] as Mesh;
  chao.geometry.computeBoundingSphere();
  const raio = new Raycaster();
  const [m, p, baixo] = [new Matrix4(), new Vector3(), new Vector3(0, -1, 0)];
  const soltas: string[] = [];
  criarAlgas(fundo).children.forEach((o, i) => {
    const malha = o as InstancedMesh;
    for (let k = 0; k < malha.count; k += i < 4 ? 1 : 11) {
      malha.getMatrixAt(k, m);
      p.setFromMatrixPosition(m);
      const { y } = p;
      raio.set(p.setY(y + 20), baixo);
      const [toque] = raio.intersectObject(chao, false);
      if (toque && y > toque.point.y - 0.02) soltas.push(`${i}:${(y - toque.point.y).toFixed(2)}`);
    }
  });
  expect(soltas).toEqual([]);
}, 60_000);

it('a parede de pedra lê a luz e a textura de frente, sem riscos esticados', () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
  materialDoFundo().onBeforeCompile(shader as never, null as never);
  // A normal da pedra desfaz a escala: esticada para cima, ela apontaria para o alto e a parede seria lida como chão.
  expect(shader.vertexShader).toMatch(/naPedra \* \(normal \/ vec3\(/);
  expect(shader.fragmentShader).toMatch(/directLight\.color \*=.*redeNaPedra\(noMundo, peso\)/);
  expect(shader.fragmentShader.indexOf('float redeNaPedra')).toBeGreaterThan(-1);
  expect(shader.fragmentShader.indexOf('float redeNaPedra')).toBeLessThan(shader.fragmentShader.indexOf('void main'));
});

it.each([1, 3, 8])('toda folha da fenda nasce dentro da parede desenhada, na semente %i', semente => {
  const fundo = new Fundo(semente);
  const parede = new MeshLambertMaterial({ side: DoubleSide });
  const cena = criarFundo(fundo, parede);
  cena.updateMatrixWorld(true);
  const raio = new Raycaster();
  const [m, p, de] = [new Matrix4(), new Vector3(), new Vector3()];
  const folhas = criarFolhas(fundo);
  const soltas: string[] = [];
  for (let k = 0; k < folhas.count; k++) {
    folhas.getMatrixAt(k, m);
    p.setFromMatrixPosition(m);
    de.set(fundo.centro(p.z), p.y, p.z);
    const longe = p.distanceTo(de);
    raio.set(de, p.clone().sub(de).normalize());
    const [toque] = raio.intersectObject(cena, true);
    if (!toque || toque.distance > longe) soltas.push(`${k}:${((toque?.distance ?? 99) - longe).toFixed(2)}`);
  }
  expect(soltas).toEqual([]);
}, 60_000);
