import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Molde, costurar, criarPedra } from './arvores';
import { CAIXA, VIGA } from './carrinho';
import type { Mapa } from './mapa';
import { type Texturas, comum, material } from './materiais';
import { type PontoDoTrilho, type Ramo, type Trilho, VAO, direitaDe, giroNoTrilho } from './trilho';

/** Do trilho ao chão de terra. */
const CHAO = -0.3;
const PASSO = 0.6;
/** Metro do trilho em que o tubo começa. */
const ENTRA = 4;
const LADOS = 34;
/** Túnel mais largo que isto não tem escora. */
const ESCORADO = 3.1;

interface Lampada {
  posicao: Vector3;
  s: number;
}

export interface Mina {
  raiz: Group;
  lampadas: Lampada[];
  /** As vigas baixas, cada uma com o próprio material: somem quando a câmera chega nelas. */
  vigas: { malha: Mesh<BufferGeometry, Material>; lugar: Vector3 }[];
}

/** Largura, altura e fundo do túnel a `s` metros: abre na bifurcação e vira salão no vão. */
function molduraEm(trilho: Trilho, s: number): { largura: number; altura: number; fundo: number } {
  const meio = trilho.vao + VAO.comprimento / 2;
  const salao = Math.exp(-(((s - meio - 3) / 15) ** 4));
  const garganta = degrau(trilho.vao - 0.6, trilho.vao + 0.6, s) * (1 - degrau(trilho.vao + VAO.comprimento - 0.4, trilho.vao + VAO.comprimento + 0.8, s));
  const encontro = Math.exp(-(((s - trilho.bifurca - 4) / 13) ** 2)) + Math.exp(-(((s - trilho.junta + 4) / 13) ** 2));
  return {
    largura: 2.25 + salao * 6.5 + encontro * 1.1,
    altura: 2.15 + salao * 5.5 + encontro * 0.5,
    fundo: misturar(CHAO, -17, garganta),
  };
}

/** Mais para arco que para círculo: paredes quase retas. */
const arco = (c: number, s: number) => 1 / Math.max(Math.abs(c), Math.abs(s) * 0.96, 0.78) ** 0.42;
const calombo = (x: number, y: number, z: number) => fractal(x * 0.31 + y * 0.23, z * 0.31 - y * 0.19, 3, 21) * 1.25 + ruido(x * 1.3 + y, z * 1.3 + y * 0.8, 9) * 0.22;
/** Só para fora: a pedra nunca entra no gabarito do carrinho. */
const saiDaParede = (bate: number, largura: number) => (bate + 0.42) * 0.62 * Math.min(1, largura / 3);
const sobeDoChao = (bate: number, x: number) => (bate - 0.1) * 0.1 * (Math.abs(x) > 0.8 ? 1.4 : 0.4) + Math.max(0, Math.abs(x) - 1.3) * 0.16;

/** Ponto na parede do túnel: `a` dá a volta, 0 à direita e PI/2 no teto. */
function naParede(p: PontoDoTrilho, lado: Vector3, m: ReturnType<typeof molduraEm>, a: number, saida: Vector3): Vector3 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const quadrado = arco(c, s);
  let x = c * m.largura * quadrado;
  let y = 1.3 + s * m.altura * quadrado;
  if (y < m.fundo) {
    x *= m.fundo < -2 ? 0.75 : 1;
    y = m.fundo;
  }
  saida.copy(p.posicao).addScaledVector(lado, x);
  saida.y += y;
  const chao = y <= CHAO + 0.01 && y > -2;
  const bate = calombo(saida.x, saida.y, saida.z);
  if (chao) saida.y += sobeDoChao(bate, x);
  else {
    const fora = saiDaParede(bate, m.largura);
    saida.addScaledVector(lado, c * fora);
    saida.y += s * fora;
  }
  return saida;
}

/** Soma das lâmpadas em cada vértice: direção × força, no atributo `luz`. */
function assar(g: BufferGeometry, lampadas: readonly Lampada[]): BufferGeometry {
  const p = g.attributes['position']!;
  const luz = new Float32Array(p.count * 3);
  const porBloco = new Map<number, Lampada[]>();
  for (const l of lampadas) {
    for (let k = -1; k <= 1; k++) {
      const b = Math.floor(l.posicao.z / 14) + k;
      porBloco.set(b, [...(porBloco.get(b) ?? []), l]);
    }
  }
  const soma = new Vector3();
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    soma.set(0, 0, 0);
    for (const l of porBloco.get(Math.floor(p.getZ(i) / 14)) ?? []) {
      v.set(l.posicao.x - p.getX(i), l.posicao.y - p.getY(i), l.posicao.z - p.getZ(i));
      soma.add(v.multiplyScalar(forcaA(v.length()) / (v.length() || 1)));
    }
    soma.toArray(luz, i * 3);
  }
  g.setAttribute('luz', new BufferAttribute(luz, 3));
  return g;
}

/** Quanto uma lâmpada ilumina a `d` metros. */
const forcaA = (d: number) => (5 / (1 + (d / 1.35) ** 2.5)) * (1 - degrau(7, 12, d));

/** Caixa no lugar e no giro dados, com o veio da madeira ao longo do lado mais comprido. */
function caixa(m: Molde, centro: Vector3, giro: Quaternion, [l, a, c]: [number, number, number], cor: [number, number, number] = [1, 1, 1], veio = 0.55): void {
  const v = new Vector3();
  const eixos: [Vector3, Vector3, Vector3, number, number, number][] = [
    [new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), l, c, a],
    [new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0), l, c, a],
    [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1), a, l, c],
    [new Vector3(0, -1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1), a, l, c],
    [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0), c, l, a],
    [new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0), c, l, a],
  ];
  const solto = (centro.x * 1.7 + centro.z * 0.9 + centro.y) % 1;
  for (const [n, u, w, dn, du, dw] of eixos) {
    const inicio = m.quantos;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      v.copy(n).multiplyScalar(dn / 2).addScaledVector(u, (i * du) / 2).addScaledVector(w, (j * dw) / 2).applyQuaternion(giro).add(centro);
      const [x, y] = [(i * du) / 2, (j * dw) / 2];
      const deitado = du > dw;
      m.ponto(v.x, v.y, v.z, solto + (deitado ? y : x) * veio, solto * 3 + (deitado ? x : y) * veio, cor);
      v.copy(n).applyQuaternion(giro);
      m.normais.push(v.x, v.y, v.z);
    }
    m.quadro(inicio, inicio + 1, inicio + 2, inicio + 3);
  }
}

export function criarMina(mapa: Mapa, t: Texturas): Mina {
  const { trilho } = mapa;
  const raiz = new Group();
  raiz.name = 'mina';
  const s = new Sorteio(mapa.semente + 77);
  const lado = new Vector3();
  const v = new Vector3();
  const giro = new Quaternion();

  const lampadas: Lampada[] = trilho.lampadas.map(l => {
    const p = trilho.em(l.s, l.ramo);
    direitaDe(p.rumo, lado);
    const m = molduraEm(trilho, l.s);
    const posicao = p.posicao.clone().addScaledVector(lado, l.lado * Math.min(1.42, m.largura * 0.62));
    posicao.y += 2.28;
    return { posicao, s: l.s };
  });
  // O salão do vão é alto demais para as do trilho: lampiões na parede mostram o buraco antes do salto.
  for (const [adiante, x, y] of [[-7, -1, 3.4], [-3, 1, 4.2], [3, -1, 3.2], [6.5, 1, 4.4], [10, -1, 4], [14, 1, 3.2]] as const) {
    const p = trilho.em(trilho.vao + adiante, 1);
    direitaDe(p.rumo, lado);
    const m = molduraEm(trilho, trilho.vao + adiante);
    const posicao = p.posicao.clone().addScaledVector(lado, x * m.largura * 0.74);
    posicao.y = trilho.em(trilho.vao - 3, 1).posicao.y + y;
    lampadas.push({ posicao, s: trilho.vao + adiante });
  }

  const rocha = material({ map: t.mina, normalMap: t.mina_relevo, color: '#d8c4ae', vertexColors: true, triplanar: 2.6, assada: true, shininess: 20, specular: '#2a2622' });
  rocha.normalScale.set(1.7, 1.7);
  const deMadeira = (resto = {}) => material({ map: t.tabua, normalMap: t.tabua_relevo, vertexColors: true, assada: true, shininess: 10, ...resto });
  const madeira = deMadeira();
  const ferro = material({ color: '#5a5550', vertexColors: true, assada: true, shininess: 46, specular: '#c8b8a0' });

  // ---------------------------------------------------------------- túnel
  const tubo = (de: number, ate: number, ramo: Ramo, outro: boolean): BufferGeometry => {
    const m = new Molde();
    const n = Math.round((ate - de) / PASSO);
    const chao: boolean[] = [];
    for (let j = 0; j <= n; j++) {
      const ss = misturar(de, ate, j / n);
      const p = trilho.em(ss, ramo);
      direitaDe(p.rumo, lado);
      const moldura = molduraEm(trilho, ss);
      for (let i = 0; i <= LADOS; i++) {
        const a = -Math.PI / 2 + (i / LADOS) * TAU;
        naParede(p, lado, moldura, i === LADOS ? -Math.PI / 2 : a, v);
        const y = v.y - p.posicao.y;
        chao.push(y < 0);
        const claro = 0.8 + 0.5 * fractal(v.x * 0.4 + v.y * 0.3, v.z * 0.4, 2, 3);
        const terra = 1 - degrau(-0.1, 0.5, y);
        m.ponto(v.x, v.y, v.z, 0, 0, [claro * misturar(1.05, 0.78, terra), claro * misturar(0.94, 0.72, terra), claro * misturar(0.86, 0.66, terra)]);
      }
    }
    m.grade(0, LADOS + 1, n + 1);
    if (outro) recortar(m, trilho, ramo, chao);
    return assar(costurar(m.geometria()), lampadas);
  };
  const { bifurca, junta, fim } = trilho;
  // Onde os ramos se cruzam os pisos têm alturas diferentes e o recorte deixa frestas: uma casca por fora mostra pedra nelas.
  const casulo = (de: number, sentido: number): BufferGeometry => {
    const m = new Molde();
    let linhas = 0;
    for (let k = -2; k < 60; k++) {
      const ss = de + k * PASSO * sentido;
      const [p, q] = [trilho.em(ss, 1), trilho.em(ss, -1)];
      const vao = p.posicao.distanceTo(q.posicao);
      if (vao > 8.5) break;
      const [baixo, alto] = [Math.min(p.posicao.y, q.posicao.y), Math.max(p.posicao.y, q.posicao.y)];
      p.posicao.lerp(q.posicao, 0.5).setY(baixo);
      direitaDe(p.rumo, lado);
      const comum = molduraEm(trilho, ss);
      const largura = comum.largura + vao / 2 + 0.7;
      const moldura = { largura, altura: comum.altura + alto - baixo + 0.7, fundo: CHAO - 0.5 - largura * 0.16 };
      for (let i = 0; i <= LADOS; i++) {
        naParede(p, lado, moldura, -Math.PI / 2 + ((i % LADOS) / LADOS) * TAU, v);
        m.ponto(v.x, v.y, v.z, 0, 0, [0.7, 0.6, 0.55]);
      }
      linhas++;
    }
    m.grade(0, LADOS + 1, linhas, sentido < 0);
    return assar(costurar(m.geometria()), lampadas);
  };
  raiz.add(new Mesh(casulo(bifurca, 1), rocha), new Mesh(casulo(junta, -1), rocha));
  for (const ramo of [1, -1] as const) {
    const galeria = new Mesh(tubo(bifurca, junta, ramo, true), rocha);
    galeria.name = `galeria_${ramo}`;
    raiz.add(galeria);
  }
  raiz.add(
    new Mesh(tubo(ENTRA, bifurca, 1, false), rocha),
    new Mesh(tubo(junta, fim - 2, 1, false), rocha),
  );

  // ---------------------------------------------------------------- trilhos e dormentes
  const trilhos = new Molde();
  const tabuas = new Molde();
  const assentar = (de: number, ate: number, ramo: Ramo) => {
    for (const x of [-CAIXA.bitola / 2, CAIXA.bitola / 2]) {
      const inicio = trilhos.quantos;
      const n = Math.round((ate - de) / 0.5);
      const perfil = [[-0.05, -0.1], [-0.018, -0.07], [-0.032, 0], [0.032, 0], [0.018, -0.07], [0.05, -0.1]] as const;
      for (let j = 0; j <= n; j++) {
        const ss = misturar(de, ate, j / n);
        const p = trilho.em(ss, ramo);
        direitaDe(p.rumo, lado);
        // Na beira do vão o ferro está torcido.
        const torce = Math.max(0, 1 - Math.abs(ss - trilho.vao) / 1.6) * 0.16 * Math.sign(x) + Math.max(0, 1 - Math.abs(ss - trilho.vao - VAO.comprimento) / 1.4) * 0.1;
        for (const [dx, dy] of perfil) {
          v.copy(p.posicao).addScaledVector(lado, x + dx + torce);
          const topo = dy === 0 ? 1.5 : 0.55;
          trilhos.ponto(v.x, v.y + dy - Math.abs(torce) * 0.6, v.z, 0, 0, [topo, topo * 0.94, topo * 0.88]);
        }
      }
      trilhos.grade(inicio, perfil.length, n + 1);
    }
    for (let ss = de + 0.3; ss < ate; ss += 0.78) {
      const p = trilho.em(ss, ramo);
      giroNoTrilho(p.rumo + s.entre(-0.07, 0.07), p.subida, s.entre(-0.02, 0.02), giro);
      const claro = s.entre(0.5, 0.95);
      caixa(tabuas, v.copy(p.posicao).setY(p.posicao.y - 0.155), giro, [s.entre(1.45, 1.75), 0.11, s.entre(0.18, 0.25)], [claro, claro, claro]);
    }
  };
  assentar(-4, bifurca, 1);
  assentar(bifurca, junta, 1);
  assentar(bifurca, junta, -1);
  assentar(junta, trilho.vao, 1);
  assentar(trilho.vao + VAO.comprimento, fim + 0.6, 1);

  // ---------------------------------------------------------------- escoras
  const escorar = (ss: number, ramo: Ramo) => {
    const p = trilho.em(ss, ramo);
    if (molduraEm(trilho, ss).largura > ESCORADO) return;
    direitaDe(p.rumo, lado);
    const claro = s.entre(0.7, 1.15);
    const cor: [number, number, number] = [claro, claro * 0.96, claro * 0.9];
    for (const l of [-1, 1]) {
      giroNoTrilho(p.rumo + s.entre(-0.1, 0.1), 0, l * s.entre(0.02, 0.09), giro);
      caixa(tabuas, v.copy(p.posicao).addScaledVector(lado, l * 1.66).setY(p.posicao.y + 1.15), giro, [0.24, 3.1, 0.26], cor);
      // Mão-francesa.
      giroNoTrilho(p.rumo, 0, -l * 0.75, giro);
      caixa(tabuas, v.copy(p.posicao).addScaledVector(lado, l * 1.3).setY(p.posicao.y + 2.38), giro, [0.15, 0.95, 0.16], cor);
    }
    giroNoTrilho(p.rumo, 0, s.entre(-0.05, 0.05), giro);
    caixa(tabuas, v.copy(p.posicao).setY(p.posicao.y + 2.78), giro, [s.entre(3.7, 4.2), 0.27, 0.29], cor);
  };
  for (let ss = 5; ss < fim - 3; ss += 6.75) {
    escorar(ss, 1);
    if (ss > bifurca + 12 && ss < junta - 12) escorar(ss + 4, -1);
  }

  // ---------------------------------------------------------------- perigos
  const vigas: Mina['vigas'] = [];
  for (const perigo of trilho.perigos) {
    const dentroDoRamo = perigo.s > bifurca && perigo.s < junta;
    const p = trilho.em(perigo.s, dentroDoRamo ? trilho.ramoDaEstrela : 1);
    direitaDe(p.rumo, lado);
    if (perigo.tipo === 'viga') {
      const m = new Molde();
      giroNoTrilho(p.rumo, 0, 0.05, giro);
      // Listras claras: dá para ver de longe que é baixa.
      for (let i = 0; i < 7; i++) {
        const claro: [number, number, number] = i % 2 ? [2.1, 0.32, 0.16] : [2.3, 2.1, 1.8];
        caixa(m, v.copy(p.posicao).addScaledVector(lado, (i - 3) * 0.56).setY(p.posicao.y + VIGA + 0.17 + (3 - i) * 0.028), giro, [0.565, 0.3, 0.26], claro);
      }
      for (const l of [-1, 1]) {
        giroNoTrilho(p.rumo, 0, l * 0.06, giro);
        caixa(m, v.copy(p.posicao).addScaledVector(lado, l * 1.85).setY(p.posicao.y + 0.75), giro, [0.22, 2.3, 0.22]);
      }
      vigas.push({ malha: new Mesh(assar(m.geometria(), lampadas), deMadeira({ transparent: true })), lugar: p.posicao.clone() });
    } else {
      const g = criarPedra(5 + Math.round(perigo.s) % 5, 12);
      g.applyMatrix4(new Matrix4().compose(v.copy(p.posicao).setY(p.posicao.y + 0.05), giroNoTrilho(p.rumo, 0, 0, giro), new Vector3(0.62, 0.36, 0.42)));
      const outras = [-0.75, 0.62].map((x, i) => {
        const o = criarPedra(2 + i, 10);
        o.applyMatrix4(new Matrix4().compose(v.copy(p.posicao).addScaledVector(lado, x).setY(p.posicao.y - 0.12), giro, new Vector3(0.3, 0.24, 0.27)));
        return o;
      });
      const monte = mergeGeometries([g, ...outras])!;
      const cores = monte.attributes['color']!;
      for (let i = 0; i < cores.count; i++) cores.setXYZ(i, cores.getX(i) * 1.7, cores.getY(i) * 1.65, cores.getZ(i) * 1.55);
      raiz.add(new Mesh(assar(costurar(monte), lampadas), rocha));
    }
  }
  for (const { malha } of vigas) malha.name = 'viga';
  raiz.add(...vigas.map(v => v.malha));

  // ---------------------------------------------------------------- bocas
  for (const boca of [0, 1]) {
    const p = boca ? trilho.em(fim - 2.4, 1) : trilho.em(6, 1);
    direitaDe(p.rumo, lado);
    for (const l of [-1, 1]) {
      giroNoTrilho(p.rumo, 0, l * 0.05, giro);
      caixa(tabuas, v.copy(p.posicao).addScaledVector(lado, l * 1.95).setY(p.posicao.y + 1.35), giro, [0.36, 3.7, 0.4], [1.1, 1, 0.9]);
      giroNoTrilho(p.rumo, 0, -l * 0.8, giro);
      caixa(tabuas, v.copy(p.posicao).addScaledVector(lado, l * 1.5).setY(p.posicao.y + 2.6), giro, [0.2, 1.3, 0.22], [1.1, 1, 0.9]);
    }
    giroNoTrilho(p.rumo, 0, 0.03, giro);
    caixa(tabuas, v.copy(p.posicao).setY(p.posicao.y + 3.15), giro, [4.9, 0.38, 0.44], [1.1, 1, 0.9]);
    raiz.add(criarParedao(p, boca ? null : { p: trilho.em(ENTRA, 1), moldura: molduraEm(trilho, ENTRA) }, t));
  }
  // Batente do fim da linha: dois dormentes em X e uma tora.
  const p = trilho.em(fim + 0.9, 1);
  for (const l of [-1, 1]) {
    giroNoTrilho(p.rumo, 0.5, l * 0.6, giro);
    caixa(tabuas, v.copy(p.posicao).setY(p.posicao.y + 0.35), giro, [0.24, 1.6, 0.24]);
  }

  raiz.add(new Mesh(assar(trilhos.geometria(), lampadas), ferro), new Mesh(assar(tabuas.geometria(), lampadas), madeira));
  raiz.children.forEach(c => (c.receiveShadow = c instanceof Mesh));
  raiz.add(...criarLampadas(lampadas));
  return { raiz, lampadas, vigas };
}

/** Metros de `q` até a parede do túnel do outro ramo: negativo dentro dele. Com `escoras`, conta também a madeira dos lados. */
export function foraDoTunel(trilho: Trilho, ramo: Ramo, q: Vector3, perto: number, escoras = false): number {
  let s = perto;
  let p = trilho.em(s, ramo);
  for (let i = 0; i < 5; i++) {
    s += limitar((q.x - p.posicao.x) * Math.sin(p.rumo) + (q.z - p.posicao.z) * Math.cos(p.rumo), -4, 4);
    p = trilho.em(s, ramo);
  }
  const lado = direitaDe(p.rumo);
  const m = molduraEm(trilho, s);
  const [x, y] = [(q.x - p.posicao.x) * lado.x + (q.z - p.posicao.z) * lado.z, q.y - p.posicao.y];
  const noMundo = (dx: number, dy: number) => calombo(p.posicao.x + lado.x * dx, p.posicao.y + dy, p.posicao.z + lado.z * dx);
  const a = Math.atan2((y - 1.3) / m.altura, x / m.largura);
  const [c, k] = [Math.cos(a), Math.sin(a)];
  const [px, py] = [c * m.largura * arco(c, k), k * m.altura * arco(c, k)];
  const fora = saiDaParede(noMundo(px, 1.3 + py), m.largura);
  const daParede = Math.hypot(x, y - 1.3) - Math.hypot(px + c * fora, py + k * fora);
  const daMadeira = escoras && m.largura < ESCORADO ? Math.abs(x) - 1.55 : -Infinity;
  return Math.max(daParede, daMadeira, m.fundo + sobeDoChao(noMundo(x, m.fundo), x) - y);
}

/** Sobra de parede dentro do outro túnel: cobre a diferença entre duas malhas que se cruzam. */
const SOBRA = 0.05;

/** Tira do tubo de um ramo o que cai dentro do outro: as duas galerias viram uma só, com a quina na curva em que as paredes se cruzam. */
function recortar(m: Molde, trilho: Trilho, ramo: Ramo, chao: boolean[]): void {
  const colunas = LADOS + 1;
  const n = m.quantos / colunas - 1;
  const outro: Ramo = ramo === 1 ? -1 : 1;
  const v = new Vector3();
  const perto = (i: number) => misturar(trilho.bifurca, trilho.junta, Math.floor(i / colunas) / n);
  const fora = Array.from({ length: m.quantos }, (_, i) => foraDoTunel(trilho, outro, v.fromArray(m.posicoes, i * 3), perto(i)) + SOBRA);
  const cortes = new Map<string, number>();
  /** Ponto novo onde a aresta entre `a`, fora, e `b`, dentro, fura a parede do outro. */
  const cortar = (a: number, b: number): number => {
    const nome = `${a},${b}`;
    const feito = cortes.get(nome);
    if (feito !== undefined) return feito;
    const [de, ate] = [new Vector3().fromArray(m.posicoes, a * 3), new Vector3().fromArray(m.posicoes, b * 3)];
    let [t0, t1] = [0, 1];
    for (let k = 0; k < 8; k++) {
      const t = (t0 + t1) / 2;
      if (foraDoTunel(trilho, outro, v.lerpVectors(de, ate, t), perto(a)) + SOBRA > 0) t0 = t;
      else t1 = t;
    }
    v.lerpVectors(de, ate, t0);
    const cor = [0, 1, 2].map(c => misturar(m.cores[a * 3 + c]!, m.cores[b * 3 + c]!, t0)) as [number, number, number];
    const novo = m.ponto(v.x, v.y, v.z, 0, 0, cor);
    cortes.set(nome, novo);
    return novo;
  };
  const ficam: number[] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const tri = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!];
    // O piso do ramo 1 fica inteiro: é nele que os trilhos dos dois se separam.
    if ((ramo === 1 && tri.every(k => chao[k])) || tri.every(k => fora[k]! > 0)) {
      ficam.push(...tri);
      continue;
    }
    const resto: number[] = [];
    tri.forEach((a, k) => {
      const b = tri[(k + 1) % 3]!;
      if (fora[a]! > 0) resto.push(a);
      if (fora[a]! > 0 !== fora[b]! > 0) resto.push(fora[a]! > 0 ? cortar(a, b) : cortar(b, a));
    });
    for (let k = 1; k < resto.length - 1; k++) ficam.push(resto[0]!, resto[k]!, resto[k + 1]!);
  }
  m.indices.length = 0;
  for (const i of ficam) m.indices.push(i);
}

/** Encosta de pedra em volta da boca: sai da moldura do túnel e se abre até virar morro. `tubo`: a beirada dele, na entrada. */
function criarParedao(p: PontoDoTrilho, tubo: { p: PontoDoTrilho; moldura: ReturnType<typeof molduraEm> } | null, t: Texturas): Mesh {
  const saida = !tubo;
  const m = new Molde();
  const lado = direitaDe(p.rumo);
  const v = new Vector3();
  const AROS = 26;
  const VOLTAS = 72;
  const fora = saida ? 1 : -1;
  for (let j = 0; j <= AROS; j++) {
    const k = j / AROS;
    const longe = k ** 1.9 * 62;
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU - Math.PI / 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const quadrado = 1 / Math.max(Math.abs(c), Math.abs(s) * 0.96, 0.78) ** 0.42;
      const x = c * (2.35 * quadrado + longe * 1.25);
      const y = 1.3 + s * (2.25 * quadrado + longe * 0.62);
      v.copy(p.posicao).addScaledVector(lado, x);
      v.y += Math.max(y, -4);
      // Perto da boca é parede; longe, encosta que recua.
      const bate = fractal(v.x * 0.12 + 5, v.y * 0.16, 4, 41) * misturar(0.5, 7, degrau(0, 0.5, k)) + ruido(v.x * 0.6, v.y * 0.6, 17) * 0.5 * degrau(0, 0.1, k);
      const recua = longe * 0.42 + Math.max(0, y - 6) * 0.5 - (j === 0 ? 0.6 : 0);
      v.z += -fora * (recua + bate - (j < 3 ? 0 : 0.6));
      // O tubo sai da pedra: uma gola acompanha a beirada dele, que solta apareceria como uma lasca no ar.
      if (tubo && j < 3) {
        const baixo = v.y;
        const recuo = v.z;
        naParede(tubo.p, lado, tubo.moldura, a, v);
        v.addScaledVector(lado, c * (j ? 0.12 + j * 0.16 : -0.03));
        v.y = Math.min(v.y + s * (j ? 0.12 + j * 0.16 : -0.03), s < -0.5 ? baixo : Infinity);
        if (j === 2) v.z = recuo;
      }
      const claro = 0.72 + 0.6 * fractal(v.x * 0.2, v.y * 0.2 + v.z * 0.1, 3, 6);
      const verde = degrau(0.1, 0.5, fractal(v.x * 0.11, v.y * 0.13, 3, 9) + k * 0.7);
      m.ponto(v.x, v.y, v.z, 0, 0, [claro * misturar(1, 0.62, verde), claro * misturar(0.94, 0.8, verde), claro * misturar(0.86, 0.42, verde)]);
    }
  }
  m.grade(0, VOLTAS + 1, AROS + 1, !saida);
  const mat = material({ map: t.pedra, normalMap: t.pedra_relevo, vertexColors: true, triplanar: 3.4, shininess: 12, specular: '#1a1916' });
  mat.normalScale.set(1.6, 1.6);
  const malha = new Mesh(costurar(m.geometria()), mat);
  malha.castShadow = malha.receiveShadow = true;
  malha.name = saida ? 'boca_de_saida' : 'boca_de_entrada';
  return malha;
}

/** Brilho redondo e macio em volta de uma luz. */
export const pintarHalo = () =>
  pintarTextura(64, 64, (u, w) => {
    const d = limitar(1 - Math.hypot(u - 0.5, w - 0.5) * 2, 0, 1);
    const f = d ** 3 * 0.75 + degrau(0.8, 1, d) * 0.5;
    return [f, f, f];
  });

function criarLampadas(lampadas: readonly Lampada[]): (Mesh | Points)[] {
  const vidros: BufferGeometry[] = [];
  const ferros: BufferGeometry[] = [];
  const v = new Vector3();
  for (const { posicao: p } of lampadas) {
    vidros.push(new SphereGeometry(0.11, 12, 10).scale(1, 1.5, 1).translate(p.x, p.y, p.z));
    ferros.push(new CylinderGeometry(0.05, 0.11, 0.09, 10).translate(p.x, p.y + 0.14, p.z));
    ferros.push(new CylinderGeometry(0.008, 0.008, 0.6, 5).translate(p.x, p.y + 0.45, p.z));
  }
  const pontos = new BufferGeometry();
  pontos.setAttribute('position', new BufferAttribute(new Float32Array(lampadas.flatMap(l => v.copy(l.posicao).toArray())), 3));
  const brilho = new Points(
    pontos,
    new PointsMaterial({ map: pintarHalo(), color: '#ffb052', size: 3.4, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }),
  );
  brilho.frustumCulled = false;
  return [
    new Mesh(mergeGeometries(vidros)!, new MeshBasicMaterial({ color: '#fff1c4', fog: false })),
    new Mesh(mergeGeometries(ferros)!, new MeshBasicMaterial({ color: '#1c130c' })),
    brilho,
  ];
}

/** A luz da lâmpada no lugar onde o jogador está: soma as três mais perto, como na parede. */
export function iluminarQuemAnda(lampadas: readonly Lampada[], p: Vector3, y: number): void {
  const soma = comum.lampada.value.set(0, 0, 0);
  const v = new Vector3();
  for (const l of lampadas) {
    if (Math.abs(l.posicao.z - p.z) > 14) continue;
    v.set(l.posicao.x - p.x, l.posicao.y - p.y - y, l.posicao.z - p.z);
    const d = v.length() || 1;
    soma.addScaledVector(v, (forcaA(d) * 0.9) / d);
  }
}

/** Cinza mesmo sob a lâmpada laranja: a madeira do carrinho é suja de carvão. */
const semCor = (p: WebGLProgramParametersWithUniforms) => {
  p.fragmentShader = p.fragmentShader
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(0.96, 0.98, 1.08), diffuseColor.rgb, 0.2);')
    .replace('mix(corDaLampada', 'mix(mix(corDaLampada, vec3(0.5, 0.42, 0.42), 0.8)');
};

/** Carrinho de madeira com cantoneiras de ferro, de boca mais larga que o fundo. Origem no topo do trilho. */
export function criarCarrinho(t: Texturas): Group {
  const grupo = new Group();
  grupo.name = 'carrinho';
  const fosco = { vertexColors: true, preenche: 0.42, specular: '#050506', mais: semCor };
  const madeira = material({ map: t.tabua, normalMap: t.tabua_relevo, color: '#5a5c66', shininess: 6, ...fosco });
  const ferro = material({ color: '#2a2c32', shininess: 8, ...fosco });
  const [m, f] = [new Molde(), new Molde()];
  const { largura, comprimento, altura, piso } = CAIXA;
  const reto = new Quaternion();
  const giro = new Quaternion();
  const { abre } = CAIXA;
  const eixoX = new Vector3(1, 0, 0);
  const eixoZ = new Vector3(0, 0, 1);
  const v = new Vector3();
  const TABUAS = 4;
  const h = altura / TABUAS;
  const inclina = Math.atan2(abre, altura);
  for (let i = 0; i < TABUAS; i++) {
    const y = piso + (i + 0.5) * h;
    const sai = (abre * (i + 0.5)) / TABUAS;
    const tom = (k: number): [number, number, number] => {
      const c = 0.72 + 0.28 * ((i * 0.37 + k * 0.61) % 1);
      return [c, c * 0.97, c * 0.95];
    };
    for (const l of [-1, 1]) {
      giro.setFromAxisAngle(eixoZ, -l * inclina);
      caixa(m, v.set(l * (largura / 2 + sai), y, 0), giro, [0.06, h * 0.965, comprimento + sai * 2], tom(l + 1));
      giro.setFromAxisAngle(eixoX, l * inclina);
      caixa(m, v.set(0, y, l * (comprimento / 2 + sai)), giro, [largura + sai * 2, h * 0.965, 0.06], tom(l + 4));
    }
  }
  // Forro por dentro: sem ele a luz do túnel passaria nas juntas das tábuas.
  const forro: [number, number, number] = [0.3, 0.3, 0.3];
  for (const l of [-1, 1]) {
    giro.setFromAxisAngle(eixoZ, -l * inclina);
    caixa(m, v.set(l * (largura / 2 + abre / 2 - 0.036), piso + altura / 2, 0), giro, [0.02, altura, comprimento + abre], forro);
    giro.setFromAxisAngle(eixoX, l * inclina);
    caixa(m, v.set(0, piso + altura / 2, l * (comprimento / 2 + abre / 2 - 0.036)), giro, [largura + abre, altura, 0.02], forro);
  }
  caixa(m, v.set(0, piso - 0.03, 0), reto, [largura, 0.07, comprimento], [0.6, 0.58, 0.55]);
  for (const x of [-0.42, 0.42]) caixa(m, v.set(x, piso - 0.13, 0), reto, [0.14, 0.15, comprimento + 0.3], [0.7, 0.66, 0.6]);
  // Aro de cima, cantoneiras e cintas.
  const topo = piso + altura;
  for (const l of [-1, 1]) {
    caixa(f, v.set(l * (largura / 2 + abre), topo, 0), reto, [0.1, 0.05, comprimento + abre * 2 + 0.1]);
    caixa(f, v.set(0, topo, l * (comprimento / 2 + abre)), reto, [largura + abre * 2 + 0.1, 0.05, 0.1]);
    for (const k of [-1, 1]) {
      giro.setFromAxisAngle(eixoZ, -l * inclina).multiply(new Quaternion().setFromAxisAngle(eixoX, k * inclina));
      caixa(f, v.set(l * (largura / 2 + abre / 2 + 0.022), piso + altura / 2, k * (comprimento / 2 + abre / 2 + 0.022)), giro, [0.1, altura, 0.1]);
    }
    giro.setFromAxisAngle(eixoX, l * inclina);
    for (const x of [-0.36, 0.36]) caixa(f, v.set(x, piso + altura / 2, l * (comprimento / 2 + abre / 2 + 0.036)), giro, [0.09, altura, 0.025]);
    giro.setFromAxisAngle(eixoZ, -l * inclina);
    for (const z of [-0.7, 0, 0.7]) caixa(f, v.set(l * (largura / 2 + abre / 2 + 0.036), piso + altura / 2, z), giro, [0.025, altura, 0.09]);
  }
  const lata: BufferGeometry[] = [];
  for (const z of [-0.68, 0.68]) {
    lata.push(new CylinderGeometry(0.035, 0.035, 1.12, 10).rotateZ(Math.PI / 2).translate(0, 0.19, z));
    for (const l of [-1, 1]) {
      lata.push(new CylinderGeometry(0.19, 0.19, 0.075, 24).rotateZ(Math.PI / 2).translate((l * CAIXA.bitola) / 2, 0.19, z));
      lata.push(new CylinderGeometry(0.235, 0.235, 0.022, 24).rotateZ(Math.PI / 2).translate(l * (CAIXA.bitola / 2 - 0.045), 0.19, z));
      lata.push(new CylinderGeometry(0.06, 0.06, 0.11, 10).rotateZ(Math.PI / 2).translate(l * (CAIXA.bitola / 2 + 0.02), 0.19, z));
    }
  }
  const rodas = mergeGeometries(lata)!;
  rodas.setAttribute('color', new BufferAttribute(new Float32Array(rodas.attributes['position']!.count * 3).fill(1), 3));
  grupo.add(new Mesh(m.geometria(), madeira), new Mesh(f.geometria(), ferro), new Mesh(rodas, ferro));
  grupo.children.forEach(c => (c.castShadow = c.receiveShadow = true));
  return grupo;
}

export { caixa };
