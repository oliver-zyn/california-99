import { BoxGeometry, Group, type Material, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Scene, ShaderLib, Texture, Vector3, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { chapaExpandida, gola } from '../src/fases/centro/caverna';
import { Explosao } from '../src/fases/centro/explosao';
import { clima, rochoso } from '../src/fases/centro/rocha';
import { BOCA } from '../src/fases/centro/roteiro';
import { correr } from './robo';

/** O programa que o material pede à placa, depois das trocas dele. */
function programa(m: Material, base: 'phong' | 'lambert' | 'basic') {
  const p = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib[base].vertexShader, fragmentShader: ShaderLib[base].fragmentShader };
  m.onBeforeCompile(p as never, undefined as never);
  return p;
}

describe('boca de lava', () => {
  it('vista do poço, a gola de pedra não tem furo nem fresta', () => {
    const pedra = gola();
    pedra.updateMatrixWorld(true);
    const raio = new Raycaster();
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2 + 0.003;
      let aberta = false;
      for (let r = 38; r > 0.5; r -= 0.25) {
        raio.set(new Vector3(Math.sin(a) * r, BOCA + 60, Math.cos(a) * r), new Vector3(0, -1, 0));
        const bateu = raio.intersectObject(pedra).length > 0;
        if (!bateu) aberta = true;
        // Depois da beira só há a boca: pedra de novo seria uma lasca solta.
        expect(bateu && aberta, `ângulo ${i}, raio ${r}`).toBe(false);
        if (r > 20) expect(bateu, `ângulo ${i}, raio ${r}`).toBe(true);
      }
      expect(aberta).toBe(true);
    }
  });

  it('a parede da gruta fica no breu enquanto a câmera está no poço, e aparece na plataforma', async () => {
    const [noPoco, naRoda]: [number[], number[]] = [[], []];
    await correr('centro', 2, (_, { fase, personagem, camera }) => {
      const { y } = camera.three.position;
      if (personagem.raiz.position.y > BOCA + 20) noPoco.push(clima.breu.value);
      else if (y < 4 && personagem.raiz.position.y < 3) naRoda.push(clima.breu.value);
      return fase.piloto();
    });
    expect(noPoco.length).toBeGreaterThan(600);
    // Os primeiros passos ainda não têm quadro desenhado.
    expect(Math.min(...noPoco.slice(12))).toBe(1);
    expect(naRoda.at(-1)).toBe(0);
    expect(clima.breu.value).toBe(0);
  }, 30_000);

  it('o breu entra depois da névoa, que pintaria a parede de marrom', () => {
    const t = new Texture();
    const pedraria = { pedra: t, relevo: t, camadas: t, relevoDasCamadas: t };
    const { fragmentShader: f, uniforms } = programa(rochoso(pedraria, { gruta: true }), 'phong');
    expect(uniforms['breu']).toBe(clima.breu);
    expect(f.lastIndexOf(', breu)')).toBeGreaterThan(f.indexOf('#include <fog_fragment>'));
    expect(programa(rochoso(pedraria), 'phong').fragmentShader).not.toContain(', breu)');
  });
});

it('a grade é calculada no ponto e vira chapa lisa onde o furo fica menor que um pixel', () => {
  const { vertexShader, fragmentShader } = programa(chapaExpandida(), 'phong');
  expect(vertexShader).toContain('vChapa = position.xz;');
  expect(fragmentShader).toContain('fwidth(eixos)');
  expect(fragmentShader).toContain('diffuseColor.a *= aco;');
});

it('o clarão fotografa só os quatro e devolve materiais, camadas e alvo como estavam', () => {
  const pele = new MeshBasicMaterial();
  const corpos = [0, 1, 2, 3].map(() => new Group().add(new Mesh(new BoxGeometry(), pele)));
  const rocha = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const daRocha = rocha.material;
  const explosao = new Explosao({ value: 0 }, new Vector3(), corpos, rocha);
  const cena = new Scene().add(...corpos, rocha, explosao);
  const malhas = corpos.map(c => c.children[0] as Mesh);
  const vistos: { alvo: unknown; pintados: boolean; naCamada: number }[] = [];
  let tinta: Material | null = null;
  let alvo: unknown = 'tela';
  const renderer = {
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => alvo, setRenderTarget: (a: unknown) => (alvo = a),
    getClearAlpha: () => 1, getClearColor: () => undefined, setClearColor: () => undefined, clear: () => undefined,
    render: (c: Scene, olho: PerspectiveCamera) => {
      let naCamada = 0;
      c.traverse(o => void ((o as Mesh).isMesh && o.layers.test(olho.layers) && naCamada++));
      tinta = malhas[0]!.material as Material;
      vistos.push({ alvo, naCamada, pintados: malhas.every(m => m.material !== pele) && rocha.material !== daRocha });
    },
  };
  explosao.veu.onBeforeRender(renderer as unknown as WebGLRenderer, cena, new PerspectiveCamera(), undefined as never, undefined as never, undefined as never);
  // Os quatro e a rocha que passa na frente deles, num quadro à parte.
  expect(vistos).toHaveLength(1);
  expect(vistos[0]).toMatchObject({ pintados: true, naCamada: 5 });
  expect(vistos[0]!.alvo).not.toBe('tela');
  expect(alvo).toBe('tela');
  expect(renderer.shadowMap.autoUpdate).toBe(true);
  expect(malhas.every(m => m.material === pele && m.layers.mask === 1)).toBe(true);
  expect(rocha.material).toBe(daRocha);
  // A máscara guarda números: vermelho é o corpo, verde é da cintura para cima, sem conversão de cor no fim.
  const { vertexShader, fragmentShader } = programa(tinta!, 'basic');
  expect(vertexShader).toContain('vAltura = (modelMatrix');
  expect(fragmentShader).toMatch(/outgoingLight = vec3\(1\.0, smoothstep\(0\.72, 1\.32, vAltura\), 0\.0\);\s*#include <opaque_fragment>/);
  for (const parte of ['tonemapping_fragment', 'colorspace_fragment']) expect(fragmentShader).not.toContain(parte);
});

it('o clarão fica em volta do cubo, sem cobrir a tela de branco', () => {
  const explosao = new Explosao({ value: 0 }, new Vector3(), [], new Mesh());
  const u = explosao.veu.material.uniforms;
  let maior = 0;
  for (let i = 0; i <= 100; i++) {
    explosao.desenhar(i / 100, 0, []);
    maior = Math.max(maior, u['clarao']!.value as number);
  }
  for (let i = 0; i <= 100; i++) {
    explosao.desenhar(1, i / 50, []);
    maior = Math.max(maior, u['clarao']!.value as number);
  }
  expect(maior).toBeGreaterThan(0.2);
  expect(maior).toBeLessThan(0.5);
  // Na tela, o branco vem da máscara dos corpos e o clarão some com a distância ao cubo.
  const f = explosao.veu.material.fragmentShader;
  expect(f).toMatch(/float tinge = clarao \* exp\(-dot\(p, p\)/);
  expect(f.match(/\bclarao\b/g)).toHaveLength(2);
  expect(u['corpos']!.value).toBeInstanceOf(Texture);
  explosao.soltar();
});
