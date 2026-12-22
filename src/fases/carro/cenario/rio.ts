import { AdditiveBlending, BufferAttribute, DoubleSide, Group, IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, PlaneGeometry, Quaternion, TorusGeometry, Vector3 } from 'three';
import { degrau, limitar } from '../../../motor/contas';
import { pintarTextura } from '../../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../../motor/sorteio';
import { ALTURA_DA_ROSQUINHA, FURO, GOMO } from '../alvos';
import { semTela } from '../modelos';
import { PARQUE, type Percurso, RIO, ROSQUINHA, SAIDA } from '../percurso';
import type { Planta } from './arvores';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pintarPlaca, pintarRosquinha } from './tintas';
import { asfaltar, espelhar, perfil, vaos } from './via';

/** Pedra irregular: esfera amassada pelo ruído. */
export function pedra(semente: number, detalhe = 2): IcosahedronGeometry {
  const g = new IcosahedronGeometry(1, detalhe);
  const p = g.attributes['position'] as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.6 * fractal(v.x * 1.3 + semente * 9, v.y * 1.3 + v.z * 1.7, 3, 160 + semente);
    // Cortes retos deixam faces, como rocha partida.
    v.multiplyScalar(k);
    v.x = Math.sign(v.x) * Math.min(Math.abs(v.x), 0.82);
    v.y = limitar(v.y, -0.6, 0.74);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const uv = g.attributes['uv'] as BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i) * 0.7) * 0.35, p.getY(i) * 0.3 + p.getZ(i) * 0.12);
  return g;
}

export function erguerParque(pista: Percurso, m: Materiais, semente: number, plantas: Planta[]): Group {
  const g = new Group();
  const s = new Sorteio(semente * 11 + 7);
  // O asfalto estreita até a beira; dos lados, grama com ondas.
  g.add(asfaltar(pista, m.travessa, { de: PARQUE + 26, ate: RIO + 34, passo: 2, colunas: z => vaos(-7.4 + 1.6 * degrau(PARQUE + 26, RIO, z), 7.4 - 1.6 * degrau(PARQUE + 26, RIO, z), 2) }));
  const grama = (lado: number) => (z: number) => {
    const b = 7.4 - 1.6 * degrau(PARQUE + 26, RIO, z);
    const beira = -pista.chao(z) * degrau(RIO - 6, RIO + 10, z);
    const h = (u: number) => 0.12 + (0.7 + 1.5 * fractal(z / 22, (u * lado) / 22, 3, 171)) * degrau(11, 24, u) * (1 - degrau(RIO - 22, RIO - 2, z)) + beira * 0.1;
    const pontos = [b - 0.3, 9, 10.8, 14, 19, 26, 36, 50, 75, 120, 260, 700].map(u => [lado * u, u < b ? -0.15 : h(u)] as const);
    return lado > 0 ? pontos : pontos.reverse();
  };
  for (const lado of [-1, 1]) g.add(perfil(pista, m.mato, { de: PARQUE - 1, ate: RIO + 2, passo: 3, pontos: grama(lado), cores: Array(11).fill('#8fbf62') as string[], uv: 9 }));

  // Quebra-mar de pedra na margem.
  const beira = new Bloco(pista);
  const [q, mat] = [new Quaternion(), new Matrix4()];
  const pedras = [pedra(1), pedra(2), pedra(3)];
  const v = new Vector3();
  for (let i = 0; i < 150; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    const u = lado * (s.chance(0.6) ? s.entre(8.5, 45) : s.entre(45, 190));
    const z = RIO + s.entre(-1, 9);
    pista.ponto(z, u, v);
    const t = s.entre(0.7, 2.2);
    q.set(s.valor(), s.valor(), s.valor(), s.valor()).normalize();
    beira.malha(pedras[i % 3]!, s.escolher(['#8f8c96', '#77747f', '#a29c98']), mat.compose(v, q, new Vector3(t, t * 0.8, t)));
  }
  g.add(beira.pronto(m.rocha));

  for (let i = 0; i < 70; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    const u = lado * (13.5 + s.valor() ** 1.6 * 90);
    const p = pista.ponto(s.entre(PARQUE + 4, RIO - 8), u, { x: 0, y: 0, z: 0 });
    const k = s.valor();
    plantas.push({ especie: k < 0.5 ? 'frondosa' : k < 0.75 ? 'pinheiro' : 'moita', ...p, altura: k < 0.5 ? s.entre(7, 12) : k < 0.75 ? s.entre(9, 16) : s.entre(1.2, 2.4) });
  }
  return g;
}

/** Fundo do rio, barcos com o casco à mostra por baixo e a rampa que devolve o carro à cidade. */
export function erguerRio(pista: Percurso, m: Materiais, semente: number): Group {
  const g = new Group();
  const s = new Sorteio(semente * 17 + 3);
  const leito = (z: number) => {
    const deriva = degrau(RIO + 14, RIO + 50, z) * (1 - degrau(SAIDA - 60, SAIDA - 30, z));
    const h = (u: number) => {
      const a = Math.abs(u);
      const duna = 0.12 * fractal(z / 5, u / 5, 3, 181);
      const solto = (1.4 + 3.6 * fractal(z / 26, u / 26, 4, 182)) * degrau(12.5, 24, a);
      // Perto da margem a areia passa por baixo do asfalto que entra na água.
      return (duna + Math.max(-1, solto)) * deriva - (a < 9 ? 0.3 * (1 - degrau(RIO + 30, RIO + 42, z)) : 0);
    };
    return [-420, -160, -90, -60, -42, -30, -22, -16, -12.5, -8, -4, 0, 4, 8, 12.5, 16, 22, 30, 42, 60, 90, 160, 420].map(u => [u, h(u)] as const);
  };
  const areia = new MeshLambertMaterial({ map: m.concreto.map, vertexColors: true });
  // Rede de luz no fundo, que anda com as ondas.
  const tempo = { value: 0 };
  areia.onBeforeCompile = shader => {
    shader.uniforms['tempo'] = tempo;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vChao;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvChao = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float tempo; varying vec3 vChao;
        float rede(vec2 p) {
          vec2 i = p; float c = 1.0; float t = tempo * 0.7;
          for (int n = 0; n < 4; n++) { float k = t * (1.0 - 3.0 / float(n + 1)); i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x)); c += 1.0 / length(vec2(p.x / (sin(i.x + k) / 0.005), p.y / (cos(i.y + k) / 0.005))); }
          return clamp(pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0), 0.0, 1.0);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        outgoingLight += vec3(0.34, 0.46, 0.72) * rede(mod(vChao.xz * 0.62, 6.2831853) - 250.0) * smoothstep(1.0, -2.0, vChao.y);
        #include <opaque_fragment>`);
  };
  areia.customProgramCacheKey = () => 'areia-do-rio';
  areia.userData['tempo'] = tempo;
  const cores = Array(22).fill('#7f94c4') as string[];
  g.add(perfil(pista, areia, { de: RIO + 1, ate: SAIDA - 52, passo: 4, pontos: leito, cores, uv: 9 }));

  // Rampa de concreto com setas amarelas e as muretas dela.
  const rampa = (z: number) => vaos(-pista.meia(z) - 0.3, pista.meia(z) + 0.3, 2);
  g.add(asfaltar(pista, m.travessa, { de: SAIDA - 53, ate: SAIDA, passo: 1.5, colunas: rampa }));
  const muro = (z: number) => [[pista.meia(z) + 0.05, -0.4], [pista.meia(z) + 0.1, 0.75], [pista.meia(z) + 0.6, 0.75], [pista.meia(z) + 0.7, -14]] as const;
  for (const vira of [muro, espelhar(muro)]) g.add(perfil(pista, m.concreto, { de: SAIDA - 53, ate: SAIDA, passo: 2, pontos: vira, cores: ['#8f93a8', '#c9b22a', '#7d8096'] }, true));
  const setas = new Bloco(pista);
  for (let z = SAIDA - 44; z < SAIDA - 6; z += 7) {
    for (const lado of [-1, 1]) {
      const y = (f: number) => pista.chao(z + f) - pista.chao(z) + 0.05;
      setas.em(z, 0).quadro([[0, y(3), 3], [0, y(1.6), 1.6], [lado * 3.4, y(0), 0], [lado * 3.4, y(1.4), 1.4]], [0, 1, -0.3], '#b39a22', [0, 0, 1.2, 0, 1.2, 0.5, 0, 0.5]);
    }
  }
  const tinta = m.concreto.clone();
  tinta.side = DoubleSide;
  tinta.polygonOffset = true;
  tinta.polygonOffsetFactor = -2;
  g.add(setas.pronto(tinta, { projeta: false }));

  // Barranco e cais dos dois lados da rampa.
  const cais = (lado: number) => (z: number) => {
    const y = z > SAIDA - 3 ? 4.1 : -9.5;
    const p = [[7.9, y], [12, y], [60, y], [700, y]].map(([u, h]) => [lado * u!, h!] as const);
    return lado > 0 ? p : p.reverse();
  };
  const paredao = new Bloco(pista);
  for (const lado of [-1, 1]) {
    g.add(perfil(pista, m.calcada, { de: SAIDA - 4, ate: SAIDA + 1.5, passo: 5.5, absoluto: true, pontos: () => cais(lado)(SAIDA), cores: ['#a9a8ae', '#a9a8ae', '#a9a8ae'], uv: 6 }));
    const d = lado > 0 ? ([7.9, 700] as const) : ([-700, -7.9] as const);
    paredao.em(SAIDA - 4, 0, 0).caixa({ d, y: [-12, 4.1], f: [0, 0.5], cor: '#8d8f9c' }).caixa({ d, y: [4.1, 4.9], f: [0, 0.35], cor: '#b4b6c4' });
    for (let u = 16; u < 200; u += 9) paredao.tubo([lado * u, -10, -1], [lado * u, 1.6, -1], 0.4, '#4a3b34', { lados: 7, tampa: true });
  }
  g.add(paredao.pronto(m.concreto, { projeta: false }));

  // Pedras no fundo, fora do caminho do carro.
  const fundo = new Bloco(pista);
  const [q, mat, v] = [new Quaternion(), new Matrix4(), new Vector3()];
  const pedras = [pedra(4), pedra(5), pedra(6)];
  for (let i = 0; i < 90; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    const t = s.entre(0.8, 1) * (1 + s.valor() ** 3 * 4);
    pista.ponto(s.entre(RIO + 46, SAIDA - 40), lado * (14.4 + t * 1.2 + s.valor() ** 1.7 * 45), v);
    q.set(s.valor(), s.valor(), s.valor(), s.valor()).normalize();
    fundo.malha(pedras[i % 3]!, s.escolher(['#6f86bc', '#8397c4', '#5a6ea6']), mat.compose(v, q, new Vector3(t * 1.2, t, t)));
  }
  g.add(fundo.pronto(m.rocha, { projeta: false }));
  g.add(algas(pista, s), barcos(pista, s), feixes(pista, s));
  return g;
}

/** Fitas de alga entre as pedras. */
function algas(pista: Percurso, s: Sorteio): Mesh {
  const b = new Bloco(pista);
  for (let i = 0; i < 120; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    b.em(s.entre(RIO + 50, SAIDA - 44), lado * (13.6 + s.valor() ** 1.4 * 26)).apontar(s.valor() * 6.28);
    let [x, y, l] = [0, -0.2, s.entre(0.09, 0.2)];
    const [alto, torto] = [s.entre(0.5, 1.3), s.entre(-0.4, 0.4)];
    for (let k = 0; k < 5; k++) {
      const [nx, ny, nl] = [x + torto * Math.sin(k * 1.4 + i), y + alto, l * 0.82];
      b.quadro([[x - l, y, 0], [x + l, y, 0], [nx + nl, ny, 0], [nx - nl, ny, 0]], [0, 0, 1], ['#2f5f58', '#3a6f50', '#28506a'][i % 3]!, [0, 0, 1, 0, 1, 1, 0, 1], 0.3);
      [x, y, l] = [nx, ny, nl];
    }
  }
  const malha = b.pronto(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { projeta: false });
  return malha;
}

/** Colunas de luz que descem da superfície. */
function feixes(pista: Percurso, s: Sorteio): Mesh {
  const b = new Bloco(pista);
  for (let i = 0; i < 26; i++) {
    const u = s.entre(-26, 26);
    b.em(s.entre(RIO + 34, SAIDA - 30), u, 0).apontar(s.entre(-0.7, 0.7));
    const l = s.entre(0.5, 2.2);
    b.quadro([[-l * 2.2 - 4, -10, 4], [l * 2.2 - 4, -10, 4], [l, 0, 0], [-l, 0, 0]], [0, 0, -1], '#ffffff', [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  const mapa = pintarTextura(semTela ? 4 : 64, semTela ? 4 : 64, (u, v) => {
    const g = Math.sin(u * Math.PI) ** 2 * v ** 1.6 * (0.7 + 0.6 * fractal(u * 9, 0.5, 2, 191));
    return [g, g, g];
  });
  const m = new MeshBasicMaterial({ map: mapa, color: '#31488f', blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  const malha = b.pronto(m, { projeta: false, recebe: false });
  malha.name = 'feixes';
  malha.renderOrder = 3;
  return malha;
}

function barcos(pista: Percurso, s: Sorteio): Group {
  const g = new Group();
  const casco = new Bloco(pista);
  const vela = new Bloco(pista);
  const lugares = [[RIO + 62, -24], [RIO + 96, 27], [RIO + 150, -19], [RIO + 172, 38], [RIO + 128, -58], [RIO + 70, 74], [RIO + 190, -88], [RIO + 40, -110], [RIO + 110, 120]] as const;
  for (const [i, [onde, u]] of lugares.entries()) {
    const k = s.entre(0.9, 1.35);
    const escuro = i % 3 !== 2;
    casco.em(onde, u, 0, s.entre(-0.9, 0.9) + (i % 2 ? 1.57 : 0));
    const cor = escuro ? '#1d2140' : '#d8dae8';
    // Casco por fatias, do bico à popa, com quilha e leme embaixo.
    const fatias = [[-5.2, 1.25, 1.1], [-3.4, 1.62, 1], [-1, 1.78, 0.95], [1.6, 1.55, 1], [3.8, 0.95, 1.15], [5.9, 0.06, 1.4]] as const;
    for (let j = 1; j < fatias.length; j++) {
      const [[f0, l0, h0], [f1, l1, h1]] = [fatias[j - 1]!, fatias[j]!];
      for (const lado of [-1, 1]) {
        casco.quadro([[lado * l0 * k, h0 * k, f0 * k], [lado * l1 * k, h1 * k, f1 * k], [lado * l1 * 0.72 * k, -0.1 * k, f1 * k], [lado * l0 * 0.72 * k, -0.1 * k, f0 * k]], [lado, 0.2, 0], cor, [0, 1, 1, 1, 1, 0, 0, 0]);
        casco.quadro([[lado * l0 * 0.72 * k, -0.1 * k, f0 * k], [lado * l1 * 0.72 * k, -0.1 * k, f1 * k], [0, -0.95 * k, f1 * 0.86 * k], [0, -0.95 * k, f0 * 0.9 * k]], [lado, -1, 0], '#7a2f2c', [0, 1, 1, 1, 1, 0, 0, 0]);
      }
      casco.quadro([[-l0 * k, h0 * k, f0 * k], [l0 * k, h0 * k, f0 * k], [l1 * k, h1 * k, f1 * k], [-l1 * k, h1 * k, f1 * k]], [0, 1, 0], '#8a6a4a', [0, 0, 1, 0, 1, 1, 0, 1]);
    }
    casco.quadro([[-1.25 * k, 1.1 * k, -5.2 * k], [1.25 * k, 1.1 * k, -5.2 * k], [0.9 * k, -0.1 * k, -5.2 * k], [-0.9 * k, -0.1 * k, -5.2 * k]], [0, 0, -1], cor, [0, 0, 1, 0, 1, 1, 0, 1]);
    casco.caixa({ d: [-0.12, 0.12], y: [-2.7 * k, -0.8 * k], f: [-1.3 * k, 0.9 * k], cor: '#5a2422', fundo: true }).caixa({ d: [-0.07, 0.07], y: [-1.8 * k, 0], f: [-4.9 * k, -4.3 * k], cor: '#5a2422', fundo: true });
    casco.caixa({ d: [-0.8 * k, 0.8 * k], y: [1 * k, 1.65 * k], f: [-2.4 * k, 1.3 * k], cor: '#c9c9d4' }).tubo([0, 1 * k, 0.9 * k], [0, 14 * k, 0.9 * k], 0.09, '#5a4a40', { lados: 6 }).tubo([0, 2.2 * k, 0.9 * k], [0, 2.3 * k, -4.6 * k], 0.07, '#5a4a40', { lados: 5 });
    // Velas com barriga, em tiras.
    vela.igualar(casco);
    const pano = escuro ? '#23264a' : '#eceefb';
    const n = 7;
    for (let j = 0; j < n; j++) {
      const [a, b] = [j / n, (j + 1) / n];
      const ponto = (t: number, fundo: number) => [0.55 * Math.sin(Math.min(1, fundo + 0.001) * 2.6) * (1 - t), (2.4 + t * 11) * k, (0.8 - fundo * 5.3 * (1 - t) ** 0.9) * k] as const;
      const proa = (t: number, fundo: number) => [-0.5 * Math.sin(fundo * 2.6) * (1 - t), (1.6 + t * 10.4) * k, (1 + fundo * 4.7 * (1 - t)) * k] as const;
      for (const forma of [ponto, proa]) {
        for (const [f0, f1] of [[0, 0.5], [0.5, 1]] as const) vela.quadro([forma(a, f0), forma(a, f1), forma(b, f1), forma(b, f0)], [1, 0, 0], pano, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
  }
  g.add(casco.pronto(new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, specular: '#5a6090', shininess: 50 })), vela.pronto(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
  return g;
}

/** Loja de rosquinha aberta por baixo, com a rosquinha gigante no telhado. */
export function erguerRosquinha(pista: Percurso, m: Materiais): { grupo: Group; malha: Mesh } {
  const grupo = new Group();
  const [obra, loja, metal, aceso] = [new Bloco(pista), new Bloco(pista), new Bloco(pista), new Bloco(pista)];
  const y = pista.chao(ROSQUINHA);
  const topo = 6.35;
  obra.em(ROSQUINHA, 0, 0);
  loja.em(ROSQUINHA, 0, 0);
  for (const lado of [-1, 1]) {
    const d = (a: number, b: number): readonly [number, number] => (lado > 0 ? [a, b] : [-b, -a]);
    loja.caixa({ d: d(11, 24), y: [y, topo], f: [-6, 6], uv: [16, 2.7], partes: [4, 1], semTopo: true });
    obra.caixa({ d: d(10.8, 24.4), y: [topo, topo + 0.5], f: [-6.4, 6.4], cor: '#e6e2d8', fundo: true });
    obra.caixa({ d: d(10.7, 24.5), y: [topo - 0.25, topo + 0.05], f: [-6.5, 6.5], cor: '#1fa7a0', fundo: true });
    obra.caixa({ d: d(10.8, 11.3), y: [y, topo], f: [-6, -5.5], cor: '#1fa7a0' }).caixa({ d: d(10.8, 11.3), y: [y, topo], f: [5.5, 6], cor: '#1fa7a0' });
  }
  // Marquise sobre a rua, com friso turquesa: o carro que passa por baixo cabe.
  obra.caixa({ d: [-10.9, 10.9], y: [topo, topo + 0.32], f: [-3.4, 3.4], cor: '#e6e2d8', fundo: true });
  for (const f of [-3.4, 3.4]) obra.caixa({ d: [-10.9, 10.9], y: [topo - 0.12, topo + 0.5], f: [f - 0.12, f + 0.12], cor: '#1fa7a0', fundo: true });
  for (let d = -10; d <= 10; d += 1.25) for (const f of [-3.54, 3.54]) aceso.em(ROSQUINHA, d, 0).tubo([0, topo + 0.19, f - 0.04], [0, topo + 0.19, f + 0.04], 0.11, '#ffe9a8', { lados: 7, tampa: true });
  // Armação de ferro que segura a rosquinha.
  metal.em(ROSQUINHA, 0, 0);
  for (const lado of [-1, 1]) {
    metal.tubo([lado * 10.2, topo + 0.2, 0], [lado * 7.1, ALTURA_DA_ROSQUINHA + 1.4, 0], 0.17, '#4a4e60', { lados: 7 });
    for (const f of [-2.6, 2.6]) metal.tubo([lado * 9, topo + 0.2, f], [lado * 6.4, ALTURA_DA_ROSQUINHA - 2.4, 0], 0.1, '#4a4e60', { lados: 6 }).tubo([lado * 3.4, topo + 0.2, f], [lado * 3, ALTURA_DA_ROSQUINHA - FURO - GOMO * 1.7, 0], 0.12, '#4a4e60', { lados: 6 });
  }
  grupo.add(obra.pronto(m.liso), loja.pronto(m.loja), metal.pronto(m.metal), aceso.pronto(m.aceso, { projeta: false }));
  const malha = new Mesh(
    new TorusGeometry(FURO + GOMO, GOMO, 28, 72),
    new MeshPhongMaterial({ map: pintarRosquinha('SUNNY', 'DONUTS'), specular: '#1c160a', shininess: 18 }),
  );
  pista.ponto(ROSQUINHA, 0, malha.position);
  malha.position.y = ALTURA_DA_ROSQUINHA;
  malha.rotation.y = pista.rumo(ROSQUINHA);
  malha.castShadow = malha.receiveShadow = true;
  grupo.add(malha);

  const placa = new Mesh(new PlaneGeometry(9.5, 1.3), new MeshLambertMaterial({ map: pintarPlaca(['HOT AND FRESH'], 9.5 / 1.3, '#e6e2d8', '#b3261c', 128) }));
  pista.ponto(ROSQUINHA, 17.5, placa.position);
  placa.position.y = topo + 1.3;
  placa.rotation.y = pista.rumo(ROSQUINHA) + Math.PI;
  placa.translateZ(6.1);
  grupo.add(placa);
  return { grupo, malha };
}
