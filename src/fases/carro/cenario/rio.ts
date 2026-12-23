import { BufferAttribute, DoubleSide, Group, IcosahedronGeometry, Matrix4, Mesh, MeshLambertMaterial, MeshPhongMaterial, PlaneGeometry, Quaternion, TorusGeometry, Vector2, Vector3 } from 'three';
import { degrau, limitar } from '../../../motor/contas';
import { fractal, Sorteio } from '../../../motor/sorteio';
import { ALTURA_DA_ROSQUINHA, FURO, GOMO } from '../alvos';
import { FUNDO_DO_RIO, PARQUE, PEDRAS_DO_LEITO, type Percurso, RIO, ROSQUINHA, SAIDA } from '../percurso';
import type { Planta } from './arvores';
import { Bloco } from './bloco';
import type { Materiais } from './materiais';
import { pintarPlaca, pintarRosquinha } from './tintas';
import { asfaltar, espelhar, perfil, vaos } from './via';

/** Onde a pedra é cortada em cima, para um tamanho 1. */
const TOPO = 0.74;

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
    v.y = limitar(v.y, -0.6, TOPO);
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
  // O asfalto estreita até a beira; dos lados, grama com ondas. Quatro vãos, como na rua antes dele: com outra conta a emenda abre uma fresta.
  g.add(asfaltar(pista, m.travessa, { de: PARQUE + 26, ate: RIO + 34, passo: 2, colunas: z => vaos(-7.4 + 1.6 * degrau(PARQUE + 26, RIO, z), 7.4 - 1.6 * degrau(PARQUE + 26, RIO, z), 4) }));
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

/** O que o fundo do rio precisa saber a cada quadro para acender o chão em volta do carro. */
export interface LuzDoFundo {
  tempo: { value: number };
  carro: { value: Vector3 };
  /** Para onde o farol aponta, no plano do chão. */
  rumo: { value: Vector2 };
}

/**
 * No fundo quase nada tem luz própria: só o farol do carro e um resto de rede das ondas, perto dele. A neblina do rio é
 * clara, da cor da superfície, então o que está no fundo não a recebe e fica preto contra ela.
 */
function afundar<M extends MeshLambertMaterial>(m: M, luz: LuzDoFundo): M {
  m.fog = false;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { tempo: luz.tempo, carro: luz.carro, rumoDoFarol: luz.rumo });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vChao;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvChao = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float tempo; uniform vec3 carro; uniform vec2 rumoDoFarol; varying vec3 vChao;
        float rede(vec2 p) {
          vec2 i = p; float c = 1.0; float t = tempo * 0.7;
          for (int n = 0; n < 4; n++) { float k = t * (1.0 - 3.0 / float(n + 1)); i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x)); c += 1.0 / length(vec2(p.x / (sin(i.x + k) / 0.005), p.y / (cos(i.y + k) / 0.005))); }
          return clamp(pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0), 0.0, 1.0);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 ate = vChao - carro;
          float perto = exp(-dot(ate.xz, ate.xz) / 90.0);
          float frente = dot(ate.xz, rumoDoFarol);
          float lado = abs(dot(ate.xz, vec2(-rumoDoFarol.y, rumoDoFarol.x)));
          float farol = smoothstep(1.5, 5.0, frente) * smoothstep(34.0, 8.0, frente) * smoothstep(1.0 + frente * 0.42, frente * 0.2, lado);
          outgoingLight += diffuseColor.rgb * vec3(0.95, 1.05, 1.1) * farol * 1.5;
          outgoingLight += vec3(0.05, 0.07, 0.12) * rede(mod(vChao.xz * 0.62, 6.2831853) - 250.0) * perto * smoothstep(1.0, -2.0, vChao.y);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'fundo-do-rio';
  return m;
}

/** Fundo do rio: um vale escuro entre barrancos, com os cascos passando por cima, e a rampa que devolve o carro à cidade. */
export function erguerRio(pista: Percurso, m: Materiais, semente: number): { grupo: Group; luz: LuzDoFundo } {
  const g = new Group();
  const s = new Sorteio(semente * 17 + 3);
  const luz: LuzDoFundo = { tempo: { value: 0 }, carro: { value: new Vector3() }, rumo: { value: new Vector2(0, 1) } };
  const lodo = afundar(new MeshLambertMaterial({ map: m.rocha.map, vertexColors: true }), luz);
  const leito = (z: number) => {
    const deriva = degrau(RIO + 14, RIO + 50, z) * (1 - degrau(SAIDA - 60, SAIDA - 30, z));
    const h = (u: number) => {
      const a = Math.abs(u);
      const duna = 0.14 * fractal(z / 5, u / 5, 3, 181);
      const solto = fractal(z / 24, u / 24, 4, 182);
      // Barrancos em V: sobem até quase tocar a superfície e fecham os dois lados do quadro.
      const barranco = -FUNDO_DO_RIO * (0.84 + 0.16 * solto) * degrau(12.6, 27 + 7 * solto, a) + 2.2 * fractal(z / 9, u / 9, 3, 183) * degrau(13, 20, a);
      // Perto da margem a areia passa por baixo do asfalto que entra na água.
      return Math.min(-FUNDO_DO_RIO - 0.45, (duna + Math.max(-0.4, barranco)) * deriva) - (a < 9 ? 0.3 * (1 - degrau(RIO + 30, RIO + 42, z)) : 0);
    };
    return [-420, -160, -90, -60, -44, -36, -31, -27, -24, -21, -18, -15, -12.5, -8, -4, 0, 4, 8, 12.5, 15, 18, 21, 24, 27, 31, 36, 44, 60, 90, 160, 420].map(u => [u, h(u)] as const);
  };
  g.add(perfil(pista, lodo, { de: RIO + 1, ate: SAIDA - 52, passo: 3, pontos: leito, cores: Array(30).fill('#1d2a3a') as string[], uv: 9 }));

  rampaDosBarcos(pista, g, m, luz);

  const fundo = new Bloco(pista);
  const [q, mat, v] = [new Quaternion(), new Matrix4(), new Vector3()];
  const pedras = [pedra(4), pedra(5), pedra(6)];
  /** As que contam para quem dirige têm um resto de luz própria: no escuro, é o que as mostra de longe. */
  const visiveis = new Bloco(pista);
  const deitar = (z: number, u: number, t: number, forma: number, cor: string, alto = 1, onde = fundo) => {
    pista.ponto(z, u, v);
    q.setFromAxisAngle(new Vector3(0, 1, 0), s.valor() * 6.28);
    onde.malha(pedras[forma % 3]!, cor, mat.compose(v, q, new Vector3(t * 1.15, t * alto, t)));
  };
  for (let i = 0; i < 70; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    const t = s.entre(0.7, 1) * (1 + s.valor() ** 3 * 2.4);
    deitar(s.entre(RIO + 46, SAIDA - 44), lado * (14.4 + t * 1.2 + s.valor() ** 1.7 * 10), t, i, s.escolher(['#22303c', '#1a2632', '#2a3a40']));
  }
  // Duas do tamanho de uma casa, uma de cada lado, e as duas baixas que ficam no caminho.
  deitar(RIO + 98, 20, 7.2, 1, '#2c5c8c', 1.3, visiveis);
  deitar(RIO + 138, -22.2, 7.6, 2, '#2c5c8c', 1.15, visiveis);
  for (const [i, p] of PEDRAS_DO_LEITO.entries()) deitar(p.s, p.u, p.raio * 1.18, i, '#86b4e2', p.alto / TOPO / (p.raio * 1.18), visiveis);
  const acesa = afundar(m.rocha.clone(), luz);
  acesa.emissive.set('#3f8cd0');
  acesa.emissiveMap = acesa.map;
  const pedrasVisiveis = visiveis.pronto(acesa, { projeta: false });
  pedrasVisiveis.name = 'pedras';
  g.add(fundo.pronto(afundar(m.rocha.clone(), luz), { projeta: false }), pedrasVisiveis);
  g.add(algas(pista, s), barcos(pista));
  return { grupo: g, luz };
}

/** Rampa de barco: concreto com limo embaixo, seco e claro em cima, entre duas muretas. */
function rampaDosBarcos(pista: Percurso, g: Group, m: Materiais, luz: LuzDoFundo): void {
  const de = SAIDA - 53;
  const limo = ['#101c1c', '#14241f', '#1c3026', '#2b3f30', '#4a5750', '#8b8c90'];
  const molhado = afundar(m.concreto.clone(), luz);
  const passo = 53 / limo.length;
  const muro = (z: number) => [[pista.meia(z) + 0.05, -0.4], [pista.meia(z) + 0.1, 0.75], [pista.meia(z) + 0.6, 0.75], [pista.meia(z) + 0.7, -14]] as const;
  limo.forEach((cor, i) => {
    const [a, b] = [de + passo * i, de + passo * (i + 1)];
    const piso = (z: number) => [[-pista.meia(z) - 0.3, 0], [0, 0], [pista.meia(z) + 0.3, 0]] as const;
    g.add(perfil(pista, molhado, { de: a, ate: b, passo: 1.5, pontos: piso, cores: [cor, cor], uv: 5 }));
    for (const vira of [muro, espelhar(muro)]) g.add(perfil(pista, molhado, { de: a, ate: b, passo: 2, pontos: vira, cores: [cor, cor, cor] }, true));
  });
  // Ranhuras de concreto atravessadas, onde o pneu agarra.
  const ranhura = new Bloco(pista);
  for (let z = de + 2; z < SAIDA - 1; z += 1.5) {
    const l = pista.meia(z);
    const y = pista.chao(z + 0.12) - pista.chao(z);
    ranhura.em(z, 0).quadro([[-l, 0.03, 0], [l, 0.03, 0], [l, y + 0.03, 0.12], [-l, y + 0.03, 0.12]], [0, 1, -0.2], '#0a0f12', [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  g.add(ranhura.pronto(molhado, { projeta: false }));

  // Barranco e cais dos dois lados da rampa.
  const paredao = new Bloco(pista);
  const seco = new Bloco(pista);
  for (const lado of [-1, 1]) {
    const cais = [[7.9, 4.1], [12, 4.1], [60, 4.1], [700, 4.1]].map(([u, h]) => [lado * u!, h!] as const);
    g.add(perfil(pista, m.calcada, { de: SAIDA - 4, ate: SAIDA + 1.5, passo: 5.5, absoluto: true, pontos: () => (lado > 0 ? cais : [...cais].reverse()), cores: ['#a9a8ae', '#a9a8ae', '#a9a8ae'], uv: 6 }));
    const d = lado > 0 ? ([7.9, 700] as const) : ([-700, -7.9] as const);
    paredao.em(SAIDA - 4, 0, 0).caixa({ d, y: [-12, 0.6], f: [0, 0.5], cor: '#121c20', semTopo: true });
    seco.em(SAIDA - 4, 0, 0).caixa({ d, y: [0.6, 4.1], f: [0, 0.5], cor: '#6d707c' }).caixa({ d, y: [4.1, 4.9], f: [0, 0.35], cor: '#b4b6c4' });
    for (let u = 16; u < 200; u += 9) paredao.tubo([lado * u, -10, -1], [lado * u, 1.6, -1], 0.4, '#1c1a1c', { lados: 7, tampa: true });
  }
  g.add(paredao.pronto(molhado, { projeta: false }), seco.pronto(m.concreto, { projeta: false }));
}

/** Fitas de alga entre as pedras. */
function algas(pista: Percurso, s: Sorteio): Mesh {
  const b = new Bloco(pista);
  for (let i = 0; i < 120; i++) {
    const lado = s.chance(0.5) ? 1 : -1;
    b.em(s.entre(RIO + 50, SAIDA - 44), lado * (13.4 + s.valor() ** 1.4 * 9)).apontar(s.valor() * 6.28);
    let [x, y, l] = [0, -0.2, s.entre(0.1, 0.24)];
    const [alto, torto] = [s.entre(0.4, 1), s.entre(-0.4, 0.4)];
    for (let k = 0; k < 5; k++) {
      const [nx, ny, nl] = [x + torto * Math.sin(k * 1.4 + i), y + alto, l * 0.82];
      b.quadro([[x - l, y, 0], [x + l, y, 0], [nx + nl, ny, 0], [nx - nl, ny, 0]], [0, 0, 1], ['#0a1416', '#0c1814', '#0a1018'][i % 3]!, [0, 0, 1, 0, 1, 1, 0, 1], 0.3);
      [x, y, l] = [nx, ny, nl];
    }
  }
  return b.pronto(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, fog: false }), { projeta: false });
}

/** Contorno do casco visto de frente, da borda à quilha, em fração da meia largura e da altura. */
const CAVERNA = [[1, 0], [1.03, 0.22], [0.98, 0.42], [0.84, 0.6], [0.6, 0.77], [0.3, 0.91], [0, 1]] as const;

function barcos(pista: Percurso): Group {
  const g = new Group();
  g.name = 'barcos';
  const casco = new Bloco(pista);
  const vela = new Bloco(pista);
  // Os três primeiros passam rente à câmera, por cima do carro. Nenhum fica sobre a pista antes de `RIO + 95`: ali o carro ainda cai.
  const lugares = [
    [RIO + 107, 4.6, 1.4, 0.5], [RIO + 122, -4.4, 1.45, -0.75], [RIO + 137, 5.6, 1.3, 0.35], [RIO + 66, 23, 1.3, 0.25],
    [RIO + 88, 27, 1.2, 1.9], [RIO + 118, -26, 1.1, -0.4], [RIO + 150, 24, 1.1, 1.2], [RIO + 70, -58, 1.2, 0.9], [RIO + 80, 74, 1.1, -0.9], [RIO + 160, -88, 1.2, 2.2], [RIO + 50, -110, 1.1, 0.2], [RIO + 110, 120, 1.2, 0.7],
  ] as const;
  for (const [i, [onde, u, k, giro]] of lugares.entries()) {
    const escuro = i % 4 !== 3;
    casco.em(onde, u, 0, giro);
    const cor = escuro ? '#1d2140' : '#c4c6d8';
    // Casco por fatias, da popa ao bico. Cada uma desce arredondada da borda até a quilha.
    const fatias = [[-5.2, 1.3, 1.1, 0.35], [-4.2, 1.62, 1.03, 0.7], [-2.4, 1.86, 0.96, 1.02], [-0.4, 1.92, 0.94, 1.15], [1.6, 1.72, 1, 1.08], [3.4, 1.2, 1.12, 0.82], [4.8, 0.62, 1.27, 0.45], [5.9, 0.06, 1.42, -0.5]] as const;
    const no = ([f, l, h, fundo]: (typeof fatias)[number], [a, b]: (typeof CAVERNA)[number], lado: number) => [lado * l * a * k, (h - (h + fundo) * b) * k, f * k] as const;
    for (let j = 1; j < fatias.length; j++) {
      const [a, b] = [fatias[j - 1]!, fatias[j]!];
      for (const lado of [-1, 1]) {
        for (let c = 1; c < CAVERNA.length; c++) {
          const [de, ate] = [CAVERNA[c - 1]!, CAVERNA[c]!];
          casco.quadro([no(a, de, lado), no(b, de, lado), no(b, ate, lado), no(a, ate, lado)], [lado, c > 3 ? -1.4 : 0.1, 0], c > 2 ? '#3a1a20' : cor, [0, 1, 1, 1, 1, 0, 0, 0]);
        }
      }
      casco.quadro([[-a[1] * k, a[2] * k, a[0] * k], [a[1] * k, a[2] * k, a[0] * k], [b[1] * k, b[2] * k, b[0] * k], [-b[1] * k, b[2] * k, b[0] * k]], [0, 1, 0], '#8a6a4a', [0, 0, 1, 0, 1, 1, 0, 1]);
    }
    // Painel de popa, em leque.
    const popa = fatias[0];
    for (let c = 1; c < CAVERNA.length; c++) casco.quadro([no(popa, CAVERNA[c - 1]!, -1), no(popa, CAVERNA[c - 1]!, 1), no(popa, CAVERNA[c]!, 1), no(popa, CAVERNA[c]!, -1)], [0, 0, -1], cor, [0, 1, 1, 1, 1, 0, 0, 0]);
    // Quilha em lâmina, mais curta embaixo, e o leme.
    const lamina = (f0: number, f1: number, g0: number, g1: number, y0: number, y1: number, grossa: number) => {
      const meio = (f0 + f1) / 2;
      const pe = (g0 + g1) / 2;
      for (const lado of [-1, 1]) {
        casco.quadro([[0, y1 * k, f0 * k], [lado * grossa * k, y1 * k, meio * k], [lado * grossa * 0.6 * k, y0 * k, pe * k], [0, y0 * k, g0 * k]], [lado, 0, -0.2], '#141018', [0, 1, 1, 1, 1, 0, 0, 0]);
        casco.quadro([[lado * grossa * k, y1 * k, meio * k], [0, y1 * k, f1 * k], [0, y0 * k, g1 * k], [lado * grossa * 0.6 * k, y0 * k, pe * k]], [lado, 0, 0.2], '#141018', [0, 1, 1, 1, 1, 0, 0, 0]);
      }
      casco.quadro([[0, y0 * k, g0 * k], [grossa * 0.6 * k, y0 * k, pe * k], [0, y0 * k, g1 * k], [-grossa * 0.6 * k, y0 * k, pe * k]], [0, -1, 0], '#141018', [0, 0, 1, 0, 1, 1, 0, 1]);
    };
    lamina(-1.5, 1.4, -1.35, 0.3, -2.95, -0.9, 0.17);
    lamina(-4.9, -4, -4.8, -4.25, -1.7, 0, 0.07);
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
  const massa = pintarRosquinha('SUNNY', 'DONUTS');
  // O sol fica atrás dela para quem sai do rio: um pouco de luz própria segura as letras.
  const malha = new Mesh(
    new TorusGeometry(FURO + GOMO, GOMO, 28, 72),
    new MeshPhongMaterial({ map: massa, emissiveMap: massa, emissive: '#8c8478', specular: '#1c160a', shininess: 18 }),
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
