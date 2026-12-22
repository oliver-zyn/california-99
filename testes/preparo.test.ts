import {
  BoxGeometry, Group, InstancedMesh, Layers, Line, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, PointLight, Points, Scene,
  Sprite, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { describe, expect, it } from 'vitest';
import { porLevas, prepararCena } from '../src/motor/preparo';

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
  cena.add(escondido, longe, acesa, apagadaPorSi, new Sprite(), new Points(), new Line(), ...Array.from({ length: 100 }, malha));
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
        const agora = desenhados(cena, layers).filter(o => !(o as PointLight).isLight && !(o as Group).isGroup && o !== cena);
        expect(agora.every(o => !o.frustumCulled)).toBe(true);
        expect(instancias.count).toBe(1);
        vistos.push(...agora);
      },
      async () => undefined,
    );
    expect(levas).toBeGreaterThan(1);
    expect(vistos).toHaveLength(106);
    expect(new Set(vistos).size).toBe(106);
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

  /** Placa de mentira que anota a ordem das chamadas e em que alvo cada uma caiu. */
  function criarPlaca(desenhar: () => void = () => undefined) {
    const chamadas: string[] = [];
    let alvo: WebGLRenderTarget | null = null;
    let faltam = 2;
    const gl = {
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3,
      fenceSync: () => (chamadas.push('cerca'), {}),
      flush: () => undefined,
      clientWaitSync: () => (chamadas.push('espera'), faltam-- > 0 ? 2 : 3),
      deleteSync: () => chamadas.push('solta'),
    };
    const nota = (nome: string) => chamadas.push(alvo ? `${nome} no alvo` : nome);
    const renderer = {
      getRenderTarget: () => alvo,
      setRenderTarget: (novo: WebGLRenderTarget | null) => (alvo = novo),
      compileAsync: async () => void nota('compila'),
      render: () => {
        nota('desenha');
        desenhar();
      },
      getContext: () => gl,
    } as unknown as WebGLRenderer;
    return { renderer, chamadas };
  }

  it('compila, desenha de verdade no alvo certo e só volta quando a placa termina', async () => {
    const { cena } = criarCena();
    const { renderer, chamadas } = criarPlaca();
    await prepararCena(renderer, cena, new PerspectiveCamera(), new WebGLRenderTarget(1, 1));
    const semRepetir = chamadas.filter((c, i) => c !== chamadas[i - 1]);
    expect(semRepetir).toEqual(['compila no alvo', 'desenha no alvo', 'cerca', 'espera', 'solta']);
    expect(chamadas.filter(c => c === 'espera')).toHaveLength(3);
    expect(renderer.getRenderTarget()).toBeNull();
  });

  it('devolve o alvo e a cena quando o desenho falha', async () => {
    const { cena } = criarCena();
    const antes = retrato(cena);
    const { renderer } = criarPlaca(() => {
      throw new Error('placa perdida');
    });
    await expect(prepararCena(renderer, cena, new PerspectiveCamera(), new WebGLRenderTarget(1, 1))).rejects.toThrow('placa perdida');
    expect(renderer.getRenderTarget()).toBeNull();
    expect(retrato(cena)).toEqual(antes);
  });
});
