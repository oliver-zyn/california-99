import { type BufferAttribute, type InstancedMesh, Matrix4, type Mesh, MeshLambertMaterial, MeshPhongMaterial, ShaderLib, UniformsUtils, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { molharVivo } from '../src/fases/mar/agua';
import { Diretor } from '../src/fases/mar/camera';
import { CorpoDeTubarao } from '../src/fases/mar/bicho';
import { criarFundo, materialDoFundo } from '../src/fases/mar/cenario';
import { BAIA, Fundo } from '../src/fases/mar/fundo';
import { criarAlgas, criarFiapos } from '../src/fases/mar/plantas';
import { FRAGMENTO_DE_RESPINGO, Onda } from '../src/fases/mar/onda';
import { ALCANCE, APROXIMACAO, COMODO, DURACAO, Surfista } from '../src/fases/mar/surfe';
import { abrirCaminho, Moradores } from '../src/fases/mar/vida';
import { limitar } from '../src/motor/contas';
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
      return { f: p.fragmentShader, v: p.vertexShader };
    };
    const vivo = programa(molharVivo(new MeshPhongMaterial()), 'phong').f;
    const chao = programa(materialDoFundo(), 'lambert').f;
    for (const m of [...criarAlgas(new Fundo(7)).children, criarFiapos(new Fundo(7))]) {
      const alga = programa((m as Mesh).material as MeshLambertMaterial, 'lambert');
      expect(alga.v).toContain('float perto = daLinha(');
      // A largura não pode depender do giro da planta: com o sinal trocado ela fica na frente da lente.
      expect(alga.v).toMatch(/vInteira = smoothstep\([\d.]+, [\d.]+, perto - length\(instanceMatrix\[0\]\.xyz\)/);
      expect(alga.f).toMatch(/gl_FragColor\.a \*?= vInteira;/);
    }
    expect(chao).toContain('texture2D(lasca');
    expect(vivo).toContain('redeDeLuz(noMundo) * rede');
    expect(chao).toContain('exp(-0.95 * redeNaPedra');
    for (const f of [vivo, chao]) {
      expect(f).toContain('vec3 noMundo = cameraPosition + daCamera;');
      expect(f).toContain('breu(noMundo) * imerso');
      expect(f).toContain('gl_FragColor.rgb = turvar(gl_FragColor.rgb, daCamera);');
    }
    expect(vivo).toContain('discard;');
    expect(vivo).toContain('vec3 contorno');
    expect(chao).toContain('float vazio');
    expect(chao).toContain('vec3 ruga');
  });
});

describe('espuma do surfe', () => {
  it('o respingo é redondo e a beira da espuma é um véu, não um recorte', () => {
    expect(FRAGMENTO_DE_RESPINGO).toContain('dot(q, q)');
    expect(FRAGMENTO_DE_RESPINGO).not.toMatch(/atan|sin\(|cos\(/);
    const [, de, ate] = /float espuma = smoothstep\(([\d.]+), ([\d.]+)/.exec(new Onda().material.fragmentShader)!;
    expect(Number(ate) - Number(de)).toBeGreaterThan(0.5);
  });
});

describe('algas', () => {
  it.each([1, 7, 23])('nenhuma nasce com a base no ar, na semente %i', semente => {
    const fundo = new Fundo(semente);
    const m = new Matrix4();
    let total = 0;
    for (const malha of criarAlgas(fundo).children as InstancedMesh[]) {
      malha.geometry.computeBoundingBox();
      const caixa = malha.geometry.boundingBox!;
      for (let i = 0; i < malha.count; i++) {
        malha.getMatrixAt(i, m);
        const [x, y, z] = m.elements.slice(12, 15) as [number, number, number];
        // A beira do pé, não só o meio: é na encosta que a planta parece solta.
        const raio = Math.min(0.25, Math.hypot(m.elements[0]!, m.elements[2]!) * 0.2);
        for (const [dx, dz] of [[0, 0], [raio, 0], [-raio, 0], [0, raio], [0, -raio]] as const) {
          expect(y + caixa.min.y * m.elements[5]!, `planta ${i} em z ${z.toFixed(0)}`).toBeLessThan(fundo.altura(x + dx, z + dz));
        }
        total++;
      }
    }
    expect(total).toBeGreaterThan(200);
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

  it('quem mora na água e quem passa cruzando saem da frente da lente', () => {
    const fundo = new Fundo(7);
    const moradores = new Moradores(fundo, null, null, [], new CorpoDeTubarao(null, new Map()));
    const [quem, lente, de, d] = [new Vector3(fundo.caminho(90), -28, 90), new Vector3(), new Vector3(), new Vector3()];
    const parado = new Vector3();
    let olhados = 0;
    for (let t = 0; t < 14; t += 0.7) {
      const atualizar = (dt: number) => moradores.atualizar(t, dt, quem, parado, lente, true);
      quem.set(fundo.caminho(90), -28, 90);
      lente.copy(quem).add(d.set(0, 0.6, -2.6));
      for (let i = 0; i < 7; i++) atualizar(0.1);
      for (const o of moradores.children.filter(x => x.visible)) {
        if (o.rotation.x === 0 && o.rotation.z === 0) continue;
        // Põe a lente e o jogador um de cada lado dele: no mesmo instante, ele tem de sair da linha.
        de.copy(o.position);
        quem.copy(de).add(d.set(0, 0, 1.4));
        lente.copy(de).add(d.set(0, 0, -1.4));
        atualizar(0);
        if (!o.visible) continue;
        olhados++;
        expect(Math.hypot(o.position.x - de.x, o.position.y - de.y), `t ${t.toFixed(1)}`).toBeGreaterThan(1);
        quem.set(fundo.caminho(90), -28, 90);
        lente.copy(quem).add(d.set(0, 0.6, -2.6));
        atualizar(0);
      }
    }
    expect(olhados).toBeGreaterThan(60);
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
  // O choque é na beira do alcance, não no centro; e a cortina passa 0,6 m da linha que engole.
  it('saem da cortina de espuma pelo menos 1 s antes de encostar, sempre com uma altura livre', () => {
    for (let semente = 1; semente <= 60; semente++) {
      const s = new Surfista(new Sorteio(semente));
      const barbatanas = s.encontros.filter(e => e.tipo === 'barbatana');
      expect(barbatanas.length).toBeGreaterThanOrEqual(4);
      for (const e of barbatanas) {
        s.tempo = e.quando;
        expect(s.aVista(e) - ALCANCE / APROXIMACAO, `semente ${semente}, ${e.quando}`).toBeGreaterThanOrEqual(1);
        const juntas = barbatanas.filter(o => Math.abs(o.quando - e.quando) < 0.6);
        const livre = Array.from({ length: 68 }, (_, i) => 0.07 + i * 0.01).some(f => juntas.every(o => Math.abs(o.f - f) > 0.17));
        expect(livre, `semente ${semente}, ${e.quando}`).toBe(true);
      }
    }
  });

  it('nem quem surfa colado na espuma bate numa que acabou de aparecer', () => {
    let batidas = 0;
    let perto = 0;
    for (let semente = 1; semente <= 60; semente++) {
      const s = new Surfista(new Sorteio(semente));
      s.aoEncontrar = e => {
        if (e.tipo !== 'barbatana') return;
        batidas++;
        if (s.d < COMODO - 2) perto++;
        expect(s.aVista(e), `semente ${semente}, ${s.tempo.toFixed(1)}`).toBeGreaterThanOrEqual(1);
        expect(s.distancia(e) - s.d, `semente ${semente}, ${s.tempo.toFixed(1)}`).toBeLessThanOrEqual(0.5);
      };
      // Vai ao encontro de cada uma, sem nunca se afastar da quebra.
      while (s.tempo < DURACAO) {
        const alvo = s.encontros.find(e => e.tipo === 'barbatana' && !e.feito)?.f ?? 0.4;
        if (s.passo(1 / 60, limitar(8.2 - s.d, -1, 1), limitar((alvo - s.f) * 6, -1, 1), false)) s.recomecar();
      }
    }
    expect(batidas).toBeGreaterThan(60);
    expect(perto).toBeGreaterThan(20);
  });

  it('nenhuma vem colada numa estrela', () => {
    for (let semente = 1; semente <= 60; semente++) {
      const { encontros } = new Surfista(new Sorteio(semente));
      for (const e of encontros.filter(x => x.tipo === 'estrela')) {
        for (const b of encontros.filter(x => x.tipo === 'barbatana' && Math.abs(x.quando - e.quando) < 1.1)) {
          expect(Math.abs(b.f - e.f), `semente ${semente}, ${e.quando}`).toBeGreaterThan(0.2);
        }
      }
    }
  });
});
