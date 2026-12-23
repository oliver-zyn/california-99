import { type Bone, Box3, Frustum, type Material, Matrix4, type Mesh, type Object3D, ShaderLib, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planoEm } from '../src/fases/terremoto/camera';
import { avancoDaRocha } from '../src/fases/terremoto/chao';
import { Corredor } from '../src/fases/terremoto/corredor';
import { TRANSITO_DE_TRAS } from '../src/fases/terremoto/destrocos';
import { FORMAS } from '../src/fases/terremoto/entulho';
import { onda, ONDA, ondaEm } from '../src/fases/terremoto/onda';
import { FIGURANTES } from '../src/fases/terremoto/pedestres';
import { MEDIDAS, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { FENDA, MARGEM, naReta, noMundo, ruaEm, TRECHOS } from '../src/fases/terremoto/trajeto';
import { correr, type Partida } from './robo';

afterEach(() => void vi.restoreAllMocks());

/** Joga com o robô e mostra, a cada passo, o corredor e a cena. */
async function assistir(semente: number, ver: (quem: Corredor, partida: Partida) => void) {
  let quem = new Corredor();
  const passo = Corredor.prototype.passo;
  vi.spyOn(Corredor.prototype, 'passo').mockImplementation(function (this: Corredor, ...a) {
    quem = this;
    passo.apply(this, a);
  });
  return correr('terremoto', semente, (_, partida) => {
    ver(quem, partida);
    return partida.fase.piloto();
  });
}

describe('fenda do fim', () => {
  it('a rocha quebra em degraus de camada em camada, sem fechar o vão', () => {
    let degraus = 0;
    let total = 0;
    for (let u = -20; u < 20; u += 0.5) {
      expect(avancoDaRocha(u, 0)).toBe(0);
      for (let k = 1; k <= 11; k++) {
        expect(Math.abs(avancoDaRocha(u, k))).toBeLessThan(2.6);
        total++;
        if (Math.abs(avancoDaRocha(u, k) - avancoDaRocha(u, k - 1)) > 0.2) degraus++;
      }
    }
    expect(degraus / total).toBeGreaterThan(0.55);
  });

  it('ele vira de cabeça para baixo, a câmera gira, e há lava com pedras embaixo', async () => {
    const poses: { cabeca: number; torta: number }[] = [];
    let pedras = 0;
    // As duas pontas da lava, para medir a inclinação dela na tela.
    const [ponta, outra] = [noMundo(FENDA, -10), noMundo(FENDA, 10)];
    const { fim } = await assistir(3, (_, { cena, camera, personagem }) => {
      const { position: aqui } = personagem.raiz;
      if (aqui.y > -1.5) return;
      let perto: Object3D | null = null;
      for (const o of cena.children) if (o !== personagem.raiz && o.visible && o.getObjectByName('cabeca') && (!perto || o.position.distanceTo(aqui) < perto.position.distanceTo(aqui))) perto = o;
      if (!perto) return;
      perto.updateMatrixWorld(true);
      const alto = (nome: string) => (perto.getObjectByName(nome) as Bone).getWorldPosition(new Vector3()).y;
      camera.three.updateMatrixWorld();
      const [a, b] = [ponta, outra].map(p => new Vector3(p.x, -30, p.z).applyMatrix4(camera.three.matrixWorldInverse)) as [Vector3, Vector3];
      poses.push({ cabeca: alto('cabeca') - alto('quadril'), torta: Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) });
      pedras = 0;
      cena.traverse(o => void ((o as { isInstancedMesh?: boolean }).isInstancedMesh && o.visible && o.position.y < -30 && pedras++));
    });
    expect(fim).toBe('concluir');
    // Só no buraco final: antes dele o robô não cai em nenhum.
    expect(poses.length).toBeGreaterThan(40);
    expect(poses.at(-1)!.cabeca).toBeLessThan(-0.3);
    expect(poses.at(-1)!.torta).toBeGreaterThan(0.9);
    expect(pedras).toBeGreaterThan(0);
  }, 60_000);

  it('a parede leva a pintura das camadas até o programa da placa', async () => {
    let parede: Material | null = null;
    await assistir(1, (_, { cena }) => {
      if (!parede) cena.traverse(o => {
        const m = (o as Mesh).material as Material | undefined;
        if (m?.customProgramCacheKey?.() === 'parede true') parede = m;
      });
    });
    const p = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
    parede!.onBeforeCompile(p as never, undefined as never);
    expect(p.vertexShader).toContain('vNoMundo = (modelMatrix');
    expect(p.vertexShader).toContain('vMapUv = vec2(-position.x');
    expect(p.fragmentShader).toContain('vec3 oliva');
    expect(p.fragmentShader).toContain('pow(vRocha.z, 14.0)');
  }, 60_000);
});

describe('troca de corredor', () => {
  it('a rua atrás de quem entra tem carro e gente no quadro', async () => {
    const [frustum, matriz, v] = [new Frustum(), new Matrix4(), new Vector3()];
    const { planos, perigos } = sortearPercurso(3);
    const vistos = new Map<number, { carros: number; gente: number }>();
    await assistir(3, (quem, { fase, camera }) => {
      const plano = planoEm({ planos } as never, quem.s);
      if (!plano || plano.angulo === 'lado' || ruaEm(quem.s) === 0) return;
      fase.desenhar(1, 1 / 60);
      const { three } = camera;
      three.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matriz.multiplyMatrices(three.projectionMatrix, three.matrixWorldInverse));
      const noQuadro = ({ x, z }: { x: number; z: number }) => frustum.containsPoint(v.set(x, 0.8, z)) && v.distanceTo(three.position) < 70;
      const rua = ruaEm(quem.s);
      const carros = TRANSITO_DE_TRAS.filter(c => noQuadro(naReta(rua, c.d, c.u))).length + perigos.filter(p => p.tipo === 'carro' && noQuadro(noMundo(p.s, p.u))).length;
      const gente = FIGURANTES.filter(f => noQuadro(naReta(rua, f.d, f.u))).length;
      const antes = vistos.get(plano.de) ?? { carros: 0, gente: 0 };
      vistos.set(plano.de, { carros: Math.max(antes.carros, carros), gente: Math.max(antes.gente, gente) });
    });
    expect(vistos.size).toBeGreaterThanOrEqual(3);
    for (const [de, { carros, gente }] of vistos) {
      expect(carros, `carros no plano de ${de.toFixed(0)}`).toBeGreaterThanOrEqual(2);
      expect(gente, `gente no plano de ${de.toFixed(0)}`).toBeGreaterThanOrEqual(3);
    }
  }, 60_000);

  it('os carros largados atrás da esquina ficam fora do caminho de quem corre', () => {
    TRECHOS.forEach((t, rua) => {
      if (!rua) return;
      for (const c of TRANSITO_DE_TRAS) {
        const carro = { ...naReta(rua, c.d, c.u) };
        const { hs } = MEDIDAS[c.modelo];
        for (let s = t.de - 26; s < t.de + 4; s += 0.5) {
          for (let u = -MARGEM; u <= MARGEM; u += 0.5) {
            const p = noMundo(s, u);
            expect(Math.hypot(p.x - carro.x, p.z - carro.z), `${c.modelo} na rua ${rua}, s ${s.toFixed(0)}`).toBeGreaterThan(Math.min(hs, 2.3) + 0.3);
          }
        }
      }
    });
  });
});

it('o que é parado e o que se move sobem a mesma onda: a conta da placa é igual à do código', () => {
  const corpo = /float ondaEm\(vec2 p, float tempo, float forca\) \{([\s\S]*)\}/.exec(ONDA)![1]!.replace('float d', 'const d').replaceAll('crista.xy', 'crista');
  const naPlaca = new Function('p', 'tempo', 'forca', 'crista', 'dot', 'exp', 'sin', corpo) as (...a: unknown[]) => number;
  const antes = { crista: onda.crista.value.clone(), tempo: onda.tempo.value, forca: onda.forca.value };
  onda.crista.value.set(0.6, 0.8, 12, 0.9);
  onda.tempo.value = 3.7;
  onda.forca.value = 0.8;
  let maior = 0;
  for (let x = -20; x < 40; x += 1.7) for (let z = -20; z < 40; z += 1.3) {
    const daqui = ondaEm(x, z);
    maior = Math.max(maior, daqui);
    expect(naPlaca({ x, y: z }, 3.7, 0.8, onda.crista.value, (a: Vector3, b: Vector3) => a.x * b.x + a.y * b.y, Math.exp, Math.sin)).toBeCloseTo(daqui, 9);
  }
  expect(maior).toBeGreaterThan(0.8);
  onda.crista.value.copy(antes.crista);
  onda.tempo.value = antes.tempo;
  onda.forca.value = antes.forca;
});

it('cada entulho cabe na caixa com que ele quica', () => {
  for (const { meia, criar } of FORMAS) {
    const medida = new Box3().setFromBufferAttribute(criar().attributes['position'] as never).getSize(new Vector3()).toArray();
    medida.forEach((m, i) => {
      expect(m / (meia[i]! * 2)).toBeGreaterThan(0.75);
      expect(m / (meia[i]! * 2)).toBeLessThan(1.3);
    });
  }
});
