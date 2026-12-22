import { type BufferAttribute, type Mesh, MeshLambertMaterial, MeshPhongMaterial, ShaderLib, UniformsUtils, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { molharVivo } from '../src/fases/mar/agua';
import { Diretor } from '../src/fases/mar/camera';
import { criarFundo, materialDoFundo } from '../src/fases/mar/cenario';
import { BAIA, Fundo } from '../src/fases/mar/fundo';
import { criarAlgas } from '../src/fases/mar/plantas';
import { linhaDaEspuma } from '../src/fases/mar/onda';
import { Surfista } from '../src/fases/mar/surfe';
import { abrirCaminho } from '../src/fases/mar/vida';
import { Sorteio } from '../src/motor/sorteio';

describe('cenário do mar', () => {
  it('as paredes e o chão mostram a frente para quem nada entre elas', () => {
    const fundo = new Fundo(7);
    const malhas = criarFundo(fundo, new MeshLambertMaterial()).children as Mesh[];
    const p = new Vector3();
    const n = new Vector3();
    expect(malhas).toHaveLength(3);
    malhas.forEach((malha, qual) => {
      const position = malha.geometry.getAttribute('position') as BufferAttribute;
      const normal = malha.geometry.getAttribute('normal') as BufferAttribute;
      let virados = 0;
      let total = 0;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i);
        n.fromBufferAttribute(normal, i);
        if (n.lengthSq() < 0.5) continue;
        total++;
        if (qual === 0 ? n.y > 0 : n.x * (fundo.centro(p.z) - p.x) > 0) virados++;
      }
      expect(virados / total, `malha ${qual}`).toBeGreaterThan(0.85);
    });
  });

  // `replace` que não acha o trecho falha calado: a água sumiria sem erro nenhum.
  it('os materiais recebem a água, o breu e o contorno', () => {
    const programa = (m: MeshPhongMaterial | MeshLambertMaterial, base: 'phong' | 'lambert') => {
      const p = { vertexShader: ShaderLib[base].vertexShader, fragmentShader: ShaderLib[base].fragmentShader, uniforms: UniformsUtils.clone(ShaderLib[base].uniforms) };
      m.onBeforeCompile(p as unknown as WebGLProgramParametersWithUniforms, null as unknown as WebGLRenderer);
      return p.fragmentShader;
    };
    const vivo = programa(molharVivo(new MeshPhongMaterial()), 'phong');
    const chao = programa(materialDoFundo(), 'lambert');
    const algas = criarAlgas(new Fundo(7)).children.map(m => programa((m as Mesh).material as MeshLambertMaterial, 'lambert'));
    for (const f of algas) expect(f).toContain('ateEle * noCaminho');
    for (const f of [vivo, chao]) {
      expect(f).toContain('vec3 noMundo = cameraPosition + daCamera;');
      expect(f).toContain('redeDeLuz(noMundo) * rede');
      expect(f).toContain('breu(noMundo) * imerso');
      expect(f).toContain('gl_FragColor.rgb = turvar(gl_FragColor.rgb, daCamera);');
    }
    expect(vivo).toContain('discard;');
    expect(vivo).toContain('vec3 contorno');
    expect(chao).toContain('float vazio');
    expect(chao).toContain('vec3 ruga');
  });
});

describe('câmera do mar', () => {
  const [camera, jogador] = [new Vector3(0, 0, 0), new Vector3(0, 0, 2)];

  it('ninguém passa entre a lente e quem nada, e quem sai do caminho sai sem pulo', () => {
    const p = new Vector3();
    const antes = new Vector3();
    for (const z of [-0.2, 0.4, 1, 1.9, 2.6]) {
      for (let x = -4; x <= 4; x += 0.02) {
        p.set(x, 0.15, z);
        abrirCaminho(p, camera, jogador, 1.2);
        if (z >= 0 && z <= 2.4) expect(Math.hypot(p.x, p.y)).toBeGreaterThan(1.19);
        if (x > -4) expect(p.distanceTo(antes), `x ${x.toFixed(2)}, z ${z}`).toBeLessThan(0.35);
        antes.copy(p);
      }
    }
  });

  it('de frente para a lente, direita continua sendo a direita da tela; quem já vinha virando não é jogado para o outro lado', () => {
    const d = new Diretor();
    expect(d.lateral(1)).toBe(1);
    // O plano de frente, já na água aberta.
    d.passo(1 / 60, BAIA + 28, true);
    expect(Math.cos(d.plano!.volta)).toBeLessThan(-0.3);
    expect(d.lateral(1)).toBe(1);
    d.lateral(0);
    expect(d.lateral(1)).toBe(-1);
    d.parar();
    expect(d.lateral(1)).toBe(-1);
    d.lateral(0);
    expect(d.lateral(1)).toBe(1);
  });

  it('o plano acaba na hora em que há perigo', () => {
    const d = new Diretor();
    expect(d.passo(1 / 60, BAIA + 28, false)).toBe(false);
    expect(d.passo(1 / 60, BAIA + 28, true)).toBe(true);
    expect(d.passo(1 / 60, BAIA + 29, true)).toBe(false);
    expect(d.passo(1 / 60, BAIA + 30, false)).toBe(true);
    expect(d.plano).toBeNull();
  });
});

describe('barbatanas do surfe', () => {
  it('saem da espuma pelo menos 1 s antes de alcançar o jogador, sempre com uma altura livre', () => {
    for (let semente = 1; semente <= 60; semente++) {
      const s = new Surfista(new Sorteio(semente));
      const barbatanas = s.encontros.filter(e => e.tipo === 'barbatana');
      expect(barbatanas.length).toBeGreaterThanOrEqual(4);
      for (const e of barbatanas) {
        s.tempo = e.quando - 1;
        expect(s.distancia(e), `semente ${semente}, ${e.quando}`).toBeGreaterThan(linhaDaEspuma(e.f));
        const juntas = barbatanas.filter(o => Math.abs(o.quando - e.quando) < 0.6);
        const livre = Array.from({ length: 68 }, (_, i) => 0.07 + i * 0.01).some(f => juntas.every(o => Math.abs(o.f - f) > 0.17));
        expect(livre, `semente ${semente}, ${e.quando}`).toBe(true);
      }
    }
  });
});
