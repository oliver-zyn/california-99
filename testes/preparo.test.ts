import {
  BoxGeometry, Group, InstancedMesh, Layers, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, PointLight, Scene, Sprite,
} from 'three';
import { describe, expect, it } from 'vitest';
import { porLevas } from '../src/motor/preparo';

const malha = () => new Mesh(new BoxGeometry(), new MeshBasicMaterial());
const retrato = (raiz: Object3D) => {
  const estado: unknown[] = [];
  raiz.traverse(o => estado.push([o.visible, o.frustumCulled, o.layers.mask, (o as InstancedMesh).count]));
  return estado;
};
/** O que o Three.js desenharia agora: tudo visível de cima a baixo e na camada da câmera. */
function desenhados(raiz: Object3D, camadas: Layers): Object3D[] {
  const achados: Object3D[] = [];
  const olhar = (o: Object3D) => {
    if (!o.visible) return;
    if (o.layers.test(camadas)) achados.push(o);
    o.children.forEach(olhar);
  };
  olhar(raiz);
  return achados;
}

function criarCena() {
  const cena = new Scene();
  const escondido = new Group();
  escondido.visible = false;
  const apagada = new PointLight();
  const instancias = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 5);
  instancias.count = 0;
  escondido.add(malha(), apagada, instancias);
  const longe = malha();
  longe.position.x = 1e5;
  const acesa = new PointLight();
  const apagadaPorSi = new PointLight();
  apagadaPorSi.visible = false;
  cena.add(escondido, longe, acesa, apagadaPorSi, new Sprite(), ...Array.from({ length: 100 }, malha));
  return { cena, acesa, instancias };
}

describe('preparo da cena', () => {
  const { layers } = new PerspectiveCamera();

  it('desenha cada objeto uma vez, também o escondido e o de fora do quadro', async () => {
    const { cena, instancias } = criarCena();
    const vistos: Object3D[] = [];
    let levas = 0;
    await porLevas(
      cena,
      () => {
        levas++;
        const agora = desenhados(cena, layers).filter(o => (o as Mesh).isMesh || (o as Sprite).isSprite);
        expect(agora.every(o => !o.frustumCulled)).toBe(true);
        expect(instancias.count).toBe(1);
        vistos.push(...agora);
      },
      async () => undefined,
    );
    expect(levas).toBeGreaterThan(1);
    expect(vistos).toHaveLength(104);
    expect(new Set(vistos).size).toBe(104);
  });

  it('não muda as luzes acesas, que fazem parte do programa de cada material', async () => {
    const { cena, acesa } = criarCena();
    await porLevas(
      cena,
      () => expect(desenhados(cena, layers).filter(o => (o as PointLight).isLight)).toEqual([acesa]),
      async () => undefined,
    );
  });

  it('devolve a cena como estava, mesmo se o desenho falhar', async () => {
    const { cena } = criarCena();
    const antes = retrato(cena);
    await porLevas(cena, () => undefined, async () => undefined);
    expect(retrato(cena)).toEqual(antes);
    const quebrar = () => {
      throw new Error('sem placa');
    };
    await expect(porLevas(cena, quebrar, async () => undefined)).rejects.toThrow('sem placa');
    expect(retrato(cena)).toEqual(antes);
  });
});
