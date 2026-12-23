import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, limitar } from '../../motor/contas';
import { pintarTextura, repetir } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import { BRACADEIRA, eixo, FIM, ladeira, LARGURA, MAR, type Obstaculo, PASSO_DO_PENDURAL, RAIO, TORRES, xDoCabo } from './cabo';

/** Onde a pista começa e acaba, já dentro das colinas. */
export const PISTA = { de: -900, ate: FIM + 1100 };
/** Faixas de carro, da direita do jogador para a esquerda. As três primeiras vão para +Z. */
export const FAIXAS = [4.9, 8.3, 11.7, 15.3, 18.7, 22.1] as const;
/** Capa de aço que cobre o cabo no alto da torre: é o que o jogador salta. Metros a partir da torre. */
export const SELA = { meia: 2.6, altura: 0.5 };

const FRENTE = new Vector3(0, 0, 1);

/** Textura em metros, pela face mais virada: nenhuma caixa estica o desenho. */
function uvEmMetros(g: BufferGeometry, metros: number): BufferGeometry {
  const solta = g.index ? g.toNonIndexed() : g;
  const p = solta.attributes['position']!;
  const n = solta.attributes['normal']!;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const a = x > y && x > z ? p.getZ(i) : p.getX(i);
    const b = y > x && y > z ? p.getZ(i) : p.getY(i);
    uv.set([a / metros, b / metros], i * 2);
  }
  solta.setAttribute('uv', new BufferAttribute(uv, 2));
  return solta;
}

const juntar = (partes: BufferGeometry[], metros = 6) => mergeGeometries(partes.map(g => uvEmMetros(g, metros)));
const caixa = (l: number, a: number, f: number, x: number, y: number, z: number) => new BoxGeometry(l, a, f).translate(x, y, z);

/** Tinta grossa sobre aço: manchas largas, escorridos e um grão fino. */
function pintarAco() {
  return pintarTextura(256, 256, (u, v) => {
    const mancha = fractal(u * 4, v * 4, 4, 31, 4) * 0.16;
    const escorrido = ruido(u * 48, v * 4, 32, 4 * 12) * 0.05;
    const g = limitar(0.9 + mancha + escorrido + ruido(u * 128, v * 128, 33, 128) * 0.05, 0, 1);
    return [g, g * 0.98, g * 0.95];
  });
}

export function materialDaPonte(): MeshLambertMaterial {
  const aco = new MeshLambertMaterial({ color: '#e84a20', map: pintarAco() });
  Object.assign(aco.userData, { ar: true, rebote: true });
  return aco;
}

/** Tubo que segue a parábola do cabo. `v` da textura corre ao longo dele. */
function criarTubo(x: number, lados: number, passo: number, material: MeshPhongMaterial): Mesh {
  const de = -250;
  const aneis = Math.round((FIM - de) / passo);
  const p: number[] = [];
  const n: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const cima = new Vector3();
  for (let i = 0; i <= aneis; i++) {
    const z = de + i * passo;
    cima.set(0, 1, -ladeira(z)).normalize();
    for (let j = 0; j <= lados; j++) {
      const a = (j / lados) * TAU;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      p.push(x + s * RAIO, eixo(z) + cima.y * c * RAIO, z + cima.z * c * RAIO);
      n.push(s, cima.y * c, cima.z * c);
      uv.push(j / lados, z / 5);
      if (i === aneis || j === lados) continue;
      const k = i * (lados + 1) + j;
      indices.push(k, k + lados + 1, k + 1, k + 1, k + lados + 1, k + lados + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  const tubo = new Mesh(g, material);
  tubo.receiveShadow = tubo.castShadow = true;
  tubo.frustumCulled = false;
  return tubo;
}

/** Braçadeira que segura os pendurais: duas meias-canas, com aba e parafusos dos lados. */
function criarBracadeira(): BufferGeometry {
  const fora = RAIO + BRACADEIRA.grossura;
  const perfil = [[RAIO - 0.02, -0.36], [RAIO + 0.02, -0.355], [fora, -0.32], [fora, 0.32], [RAIO + 0.02, 0.355], [RAIO - 0.02, 0.36]] as const;
  const partes: BufferGeometry[] = [new LatheGeometry(perfil.map(([r, z]) => new Vector2(r, z)), 32).rotateX(Math.PI / 2)];
  for (const lado of [-1, 1]) {
    partes.push(caixa(0.12, 0.05, 0.66, lado * (fora + 0.05), 0.045, 0), caixa(0.12, 0.05, 0.66, lado * (fora + 0.05), -0.045, 0));
    for (const z of [-0.2, 0, 0.2]) partes.push(new CylinderGeometry(0.03, 0.03, 0.2, 6).translate(lado * (fora + 0.06), 0, z));
  }
  return juntar(partes, 2);
}

export function criarCabos(): Group {
  const cabos = new Group();
  // Tinta lisa. De perto aparecem o pincel, comprido, e manchas largas de sol e sal.
  const mapa = pintarTextura(256, 512, (u, v) => {
    const pincel = 0.035 * ruido(u * 64, v * 4, 42, 64, 4) + 0.03 * ruido(u * 150, v * 3, 43, 150, 3);
    const mancha = 0.07 * fractal(u * 3, v * 3, 4, 41, 3);
    const g = limitar(0.93 + pincel + mancha, 0, 1);
    return [g, g * 0.985, g * 0.96];
  });
  const material = new MeshPhongMaterial({ color: '#dc5320', map: repetir(mapa, 1), specular: '#3c2012', shininess: 12 });
  material.userData['ar'] = true;
  cabos.add(criarTubo(0, 32, 2.5, material), criarTubo(LARGURA, 32, 2.5, material));

  const zs: number[] = [];
  for (let z = -237.5; z < FIM - 20; z += PASSO_DO_PENDURAL) if (TORRES.every(t => Math.abs(z - t) > 8)) zs.push(z);
  const escuro = new MeshLambertMaterial({ color: '#2c1216' });
  const pendurais = new InstancedMesh(new CylinderGeometry(0.125, 0.125, 1, 8).translate(0, 0.5, 0), escuro, zs.length * 4);
  const bracadeiras = new InstancedMesh(criarBracadeira(), new MeshPhongMaterial({ color: '#c2401a', specular: '#7a3a18', shininess: 20 }), zs.length * 2);
  const m = new Matrix4();
  const q = new Quaternion();
  const um = new Vector3(1, 1, 1);
  zs.forEach((z, i) => {
    [0, LARGURA].forEach((x, lado) => {
      for (const [k, dz] of [-0.3, 0.3].entries()) {
        m.compose(new Vector3(x, 0.3, z + dz), q.identity(), new Vector3(1, eixo(z) - 0.6, 1));
        pendurais.setMatrixAt(i * 4 + lado * 2 + k, m);
      }
      q.setFromUnitVectors(FRENTE, new Vector3(0, ladeira(z), 1).normalize());
      bracadeiras.setMatrixAt(i * 2 + lado, m.compose(new Vector3(x, eixo(z), z), q, um));
    });
  });
  for (const malha of [pendurais, bracadeiras]) {
    malha.frustumCulled = false;
    malha.receiveShadow = true;
    cabos.add(malha);
  }
  return cabos;
}

/** Vão com cantos redondos entre as travessas. */
function furo(x0: number, x1: number, y0: number, y1: number, r: number): Path {
  const f = new Path();
  f.moveTo(x0 + r, y0);
  f.lineTo(x1 - r, y0).absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  f.lineTo(x1, y1 - r).absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  f.lineTo(x0 + r, y1).absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  f.lineTo(x0, y0 + r).absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return f;
}

const topoDaPerna = eixo(0) - RAIO - 0.15;
/** De baixo para cima: altura do degrau, largura e fundura da perna. */
const DEGRAUS: [ate: number, largura: number, fundura: number][] = [
  [-1.5, 5.6, 8.4],
  [24, 4.6, 6.6],
  [48, 4.1, 5.8],
  [64, 3.6, 5],
  [topoDaPerna, 3.1, 4.3],
];
/** Travessas entre as pernas: de, até. */
const TRAVESSAS: [number, number][] = [[-46, -41], [-14, -8], [20, 25.5], [43, 48.5], [topoDaPerna - 6.4, topoDaPerna - 0.4]];

/** Torre de duas pernas em degraus, com travessas frisadas. Origem na pista, no meio do cabo direito. */
export function criarTorres(material: MeshLambertMaterial): Group {
  const partes: BufferGeometry[] = [];
  for (const x of [0, LARGURA]) {
    let y = MAR - 6;
    for (const [ate, l, f] of DEGRAUS) {
      const meio = (y + ate) / 2;
      partes.push(caixa(l, ate - y, f, x, meio, 0));
      // Frisos: uma cruz mais estreita e mais funda, que desenha sombra vertical nas quatro faces.
      partes.push(caixa(l * 0.62, ate - y - 0.8, f + 0.6, x, meio - 0.4, 0));
      partes.push(caixa(l * 0.26, ate - y - 1.6, f + 1.1, x, meio - 0.8, 0));
      partes.push(caixa(l + 0.6, ate - y - 0.8, f * 0.62, x, meio - 0.4, 0));
      partes.push(caixa(l + 1, ate - y - 1.6, f * 0.28, x, meio - 0.8, 0));
      y = ate;
    }
  }
  const [x0, x1] = [1.4, LARGURA - 1.4];
  const placa = new Shape();
  placa.moveTo(x0, TRAVESSAS[2]![0]);
  placa.lineTo(x1, TRAVESSAS[2]![0]);
  placa.lineTo(x1, TRAVESSAS[4]![1]);
  placa.lineTo(x0, TRAVESSAS[4]![1]);
  placa.closePath();
  for (const i of [2, 3]) placa.holes.push(furo(x0 + 0.7, x1 - 0.7, TRAVESSAS[i]![1], TRAVESSAS[i + 1]![0], 3.4));
  partes.push(new ExtrudeGeometry(placa, { depth: 1.9, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.95));
  for (const [i, [de, ate]] of TRAVESSAS.entries()) {
    const meio = (de + ate) / 2;
    const largo = x1 - x0;
    if (i < 2) partes.push(caixa(largo, ate - de, 2, LARGURA / 2, meio, 0));
    partes.push(caixa(largo, 0.7, 3.3, LARGURA / 2, ate - 0.35, 0), caixa(largo, 0.55, 2.9, LARGURA / 2, de + 0.28, 0));
    for (let x = x0 + 2.6; x < x1 - 2; x += 1.55) partes.push(caixa(0.42, ate - de - 1.2, 2.7, x, meio, 0));
  }
  // Pé de concreto no mar.
  const pes = [caixa(LARGURA + 20, 9, 24, LARGURA / 2, MAR + 2.5, 0), caixa(LARGURA + 15, 5, 18, LARGURA / 2, MAR + 9, 0)];

  const torres = new Group();
  const aco = new InstancedMesh(juntar(partes, 7), material, TORRES.length);
  const concreto = new InstancedMesh(juntar(pes, 7), new MeshLambertMaterial({ color: '#8f8b88' }), TORRES.length);
  const { meia, altura } = SELA;
  const raio = RAIO + altura - 0.06;
  const deitado = (r0: number, r1: number, de: number, ate: number) =>
    new CylinderGeometry(r1, r0, ate - de, 26).rotateX(Math.PI / 2).translate(0, -RAIO, (de + ate) / 2);
  const daSela = juntar(
    [0, LARGURA].flatMap(x => [
      deitado(raio, raio, -meia, meia).translate(x, 0, 0),
      deitado(RAIO + 0.05, raio, -meia - 0.7, -meia).translate(x, 0, 0),
      deitado(raio, RAIO + 0.05, meia, meia + 0.7).translate(x, 0, 0),
      ...[-meia, -meia / 3, meia / 3, meia].map(z => deitado(raio + 0.07, raio + 0.07, z - 0.09, z + 0.09).translate(x, 0, 0)),
      caixa(3.7, 1.1, 4.7, x, -RAIO - 0.75, 0),
      caixa(4.1, 0.35, 5.1, x, -RAIO - 1.45, 0),
    ]),
    5,
  );
  const selas = new InstancedMesh(daSela, material, TORRES.length);
  const m = new Matrix4();
  TORRES.forEach((z, i) => {
    aco.setMatrixAt(i, m.makeTranslation(0, 0, z));
    concreto.setMatrixAt(i, m);
    selas.setMatrixAt(i, m.makeTranslation(0, eixo(z) + RAIO, z));
  });
  for (const malha of [aco, concreto, selas]) {
    malha.frustumCulled = false;
    malha.castShadow = malha.receiveShadow = true;
    torres.add(malha);
  }
  return torres;
}

/** Parede de concreto com uma boca para cada mão: a pista entra no morro em vez de acabar no ar. Vista só de longe. */
function criarBocaDoTunel(): Group {
  const boca = new Group();
  const meia = 36;
  const parede = new Shape();
  parede.moveTo(-meia, -9);
  parede.lineTo(meia, -9);
  parede.lineTo(meia, 10.5);
  parede.quadraticCurveTo(0, 23, -meia, 10.5);
  const arco = (x: number, raio: number) => {
    const p = new Shape();
    p.moveTo(x - raio, -1);
    p.lineTo(x - raio, 3);
    p.absarc(x, 3, raio, Math.PI, 0, true);
    p.lineTo(x + raio, -1);
    return new ShapeGeometry(p, 16);
  };
  // Sem névoa: a 1,5 km o escuro da boca sumiria no azul da parede.
  const camadas = [
    [new ShapeGeometry(parede, 16), new MeshLambertMaterial({ color: '#85858f', side: DoubleSide })],
    [mergeGeometries([arco(-7.4, 7.2), arco(7.4, 7.2)]), new MeshLambertMaterial({ color: '#d8d8e0', side: DoubleSide })],
    [mergeGeometries([arco(-7.4, 6.2), arco(7.4, 6.2)]), new MeshBasicMaterial({ color: '#3f4a78', fog: false, side: DoubleSide })],
  ] as const;
  // Meio metro entre as camadas não chega para a profundidade a essa distância.
  camadas.forEach(([g, m], i) => {
    const malha = new Mesh(g, m);
    malha.position.z = -3 * i;
    malha.frustumCulled = false;
    boca.add(malha);
  });
  boca.position.set(LARGURA / 2, 0, PISTA.ate - 2);
  return boca;
}

export function criarPista(material: MeshLambertMaterial): Group {
  const pista = new Group();
  const comprimento = PISTA.ate - PISTA.de;
  const meio = (PISTA.ate + PISTA.de) / 2;
  const de = FAIXAS[0] - 1.9;
  const ate = FAIXAS[5] + 1.9;
  const largura = ate - de;

  const asfalto = pintarTextura(512, 512, (u, v) => {
    const x = de + u * largura;
    let g = 0.3 + 0.035 * fractal(u * 8, v * 8, 4, 51, 8) + 0.03 * ruido(u * 170, v * 170, 52, 170);
    // Trilha escura de pneu e óleo no meio de cada faixa.
    for (const f of FAIXAS) g -= 0.035 * Math.max(0, 1 - Math.abs(Math.abs(x - f) - 0.75) / 0.5);
    let cor: [number, number, number] = [g, g, g * 1.04];
    const borda = Math.min(Math.abs(x - de - 0.35), Math.abs(x - ate + 0.35)) < 0.13;
    const entre = FAIXAS.slice(0, -1).findIndex((f, i) => Math.abs(x - (f + FAIXAS[i + 1]!) / 2) < 0.1);
    if (borda) cor = [0.86, 0.86, 0.88];
    else if (entre >= 0 && entre !== 2 && v < 0.3) cor = [0.8, 0.8, 0.82];
    const centro = Math.abs(Math.abs(x - LARGURA / 2) - 0.17) < 0.075;
    if (centro) cor = [0.78, 0.68, 0.16];
    return cor;
  });
  const chao = new Mesh(new PlaneGeometry(largura, comprimento).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: repetir(asfalto, 1, comprimento / 14) }));
  // O plano deitado nasce com `u` para +X, igual à conta da textura.
  chao.position.set((de + ate) / 2, 0, meio);

  const cimento = pintarTextura(128, 128, (u, v) => {
    const junta = v < 0.02 ? 0.12 : 0;
    const g = 0.6 + 0.06 * fractal(u * 4, v * 4, 4, 53, 4) + 0.03 * ruido(u * 60, v * 60, 54, 60) - junta;
    return [g, g, g * 1.03];
  });
  const calcada = new MeshLambertMaterial({ map: repetir(cimento, 1, 1) });
  const beirada: BufferGeometry[] = [];
  for (const [a, b] of [[-1.3, de], [ate, LARGURA + 1.3]] as const) beirada.push(caixa(b - a, 0.6, comprimento, (a + b) / 2, -0.1, 0));
  const calcadas = new Mesh(juntar(beirada, 3), calcada);
  calcadas.position.z = meio;

  pista.add(criarBocaDoTunel());

  // Viga treliçada embaixo e guarda-corpo em cima, em módulos.
  const modulo = 12.5;
  const partes: BufferGeometry[] = [];
  for (const x of [-1.1, LARGURA + 1.1]) {
    partes.push(caixa(0.5, 0.9, modulo, x, -0.7, 0), caixa(0.5, 0.8, modulo, x, -7.6, 0), caixa(0.4, 7, 0.5, x, -4, 0));
    const diagonal = new BoxGeometry(0.34, 9.1, 0.4);
    partes.push(diagonal.clone().rotateX(0.73).translate(x, -4.1, 3.1), diagonal.rotateX(-0.73).translate(x, -4.1, -3.1));
    partes.push(caixa(0.12, 0.14, modulo, x, 1.35, 0), caixa(0.08, 0.1, modulo, x, 0.6, 0));
    for (let z = -5; z <= 5; z += 2.5) partes.push(caixa(0.12, 1.2, 0.12, x, 0.75, z));
  }
  partes.push(caixa(LARGURA + 2, 0.8, 0.6, LARGURA / 2, -1, 0));
  const quantos = Math.round(comprimento / modulo);
  const trelicas = new InstancedMesh(juntar(partes, 4), material, quantos);
  const m = new Matrix4();
  for (let i = 0; i < quantos; i++) trelicas.setMatrixAt(i, m.makeTranslation(0, 0, PISTA.de + (i + 0.5) * modulo));
  const fundo = new Mesh(new BoxGeometry(LARGURA + 1, 0.5, comprimento), new MeshLambertMaterial({ color: '#3a3438' }));
  fundo.position.set(LARGURA / 2, -0.6, meio);

  const poste: BufferGeometry[] = [
    new CylinderGeometry(0.08, 0.13, 9, 8).translate(0, 4.5, 0),
    caixa(2.2, 0.12, 0.12, 1, 9, 0),
    caixa(0.9, 0.16, 0.34, 2.2, 8.96, 0),
  ];
  const zs: number[] = [];
  for (let z = PISTA.de; z < PISTA.ate; z += 46) if (TORRES.every(t => Math.abs(z - t) > 7)) zs.push(z);
  const postes = new InstancedMesh(juntar(poste, 2), new MeshLambertMaterial({ color: '#4d4d56' }), zs.length * 2);
  zs.forEach((z, i) => {
    postes.setMatrixAt(i * 2, m.makeTranslation(de - 0.5, 0, z));
    postes.setMatrixAt(i * 2 + 1, m.makeRotationY(Math.PI).setPosition(ate + 0.5, 0, z));
  });
  // Bloco de ancoragem, onde o cabo acaba: uma rampa baixa, para não tapar o salto da chegada.
  const perfil = new Shape([[-1.6, -2.4], [9, -2.4], [9, 1.2], [6.5, 1.6], [1.2, 6.9], [-1.6, 7.3]].map(([z, y]) => new Vector2(-z!, y)));
  const ancora = juntar(
    [0, LARGURA].flatMap(x => [
      new ExtrudeGeometry(perfil, { depth: 2.2, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - 1.1, 0, FIM),
      caixa(2.7, 0.5, 3.4, x, 0.2, FIM + 7.6),
    ]),
    5,
  );
  // O lado que a câmera vê fica na sombra: um pouco de luz própria faz as vezes do céu.
  const pedra = new Mesh(ancora, new MeshLambertMaterial({ color: '#b7b4b4', emissive: '#30323f', map: repetir(pintarConcreto(), 1) }));

  for (const malha of [chao, calcadas, trelicas, fundo, postes, pedra]) {
    malha.frustumCulled = false;
    malha.receiveShadow = true;
    pista.add(malha);
  }
  trelicas.castShadow = postes.castShadow = pedra.castShadow = true;
  return pista;
}

/** Concreto de fôrma: placas com emenda, furos e escorridos. Uma volta são 5 m. */
const pintarConcreto = () =>
  pintarTextura(256, 256, (u, v) => {
    const [pu, pv] = [(u * 2) % 1, (v * 4) % 1];
    const emenda = Math.min(pu, 1 - pu) < 0.012 || Math.min(pv, 1 - pv) < 0.024 ? 0.3 : 0;
    const furo = Math.hypot(Math.min(pu, 1 - pu) - 0.12, (pv - 0.5) / 2) < 0.02 ? 0.35 : 0;
    const placa = 0.09 * ruido(Math.floor(u * 2), Math.floor(v * 4) * 7, 9, 0);
    const g = limitar(0.84 + placa + 0.16 * fractal(u * 4, v * 4, 4, 51, 4) + 0.12 * fractal(u * 16, v * 2, 3, 52, 16) - emenda - furo, 0, 1);
    return [g, g * 0.985, g * 0.96];
  });

/** Setas grossas, amarelas e pretas, que apontam para +U. */
const pintarSetas = () =>
  pintarTextura(128, 64, (u, v) => {
    const borda = Math.min(u, 1 - u) < 0.03 || Math.min(v, 1 - v) < 0.06;
    const seta = (((u * 3 + Math.abs(v - 0.5) * 1.5) % 1) + 1) % 1 < 0.5;
    return borda || seta ? [0.07, 0.07, 0.08] : [0.98, 0.8, 0.05];
  });

/** Lâmpadas de aviso, cavaletes de obra e placas de desvio presos no cabo. */
export function criarObstaculos(obstaculos: readonly Obstaculo[]): Group {
  const grupo = new Group();
  const listras = pintarTextura(64, 64, (u, v) => ((u + v) * 2 % 1 < 0.5 ? [0.95, 0.94, 0.9] : [0.86, 0.12, 0.05]));
  const amarelo = new MeshPhongMaterial({ color: '#d8c21a', shininess: 40, specular: '#555544' });
  const vidro = new MeshPhongMaterial({ color: '#ff2a12', emissive: '#a01004', shininess: 90, specular: '#ffb0a0' });
  const tabua = new MeshLambertMaterial({ map: listras });
  const escuro = new MeshLambertMaterial({ color: '#24242a' });
  const setas = new MeshPhongMaterial({ map: pintarSetas(), emissive: '#3a3000', shininess: 30, specular: '#444433', side: DoubleSide });
  // A direita da tela é -X. As setas apontam para o lado livre.
  const daPlaca = (lado: number): [BufferGeometry, MeshPhongMaterial | MeshLambertMaterial][] => {
    const x = -lado;
    const quadro = new PlaneGeometry(1.5, 0.78);
    // Visto de trás (de quem chega), +U do plano virado cai à direita da tela.
    quadro.rotateY(Math.PI);
    if (lado > 0) quadro.attributes['uv']!.array.forEach((_, i, uv) => i % 2 === 0 && (uv[i] = 1 - uv[i]!));
    return [
      [quadro.translate(x * 0.92, 1.42, -0.04), setas],
      [mergeGeometries([caixa(0.08, 2, 0.08, x * 0.62, 0.85, 0), caixa(0.08, 1.5, 0.08, x * 1.3, 1.05, 0), caixa(1.56, 0.06, 0.06, x * 0.92, 1.0, 0.02), caixa(1.56, 0.06, 0.06, x * 0.92, 1.84, 0.02), caixa(0.9, 0.08, 0.1, x * 0.92, 0.32, 0), caixa(0.72, 0.12, 0.3, x * 0.4, -0.12, 0)]), escuro],
      [new CylinderGeometry(0.09, 0.09, 0.16, 14).translate(x * 0.24, 1.94, 0), vidro],
      [new CylinderGeometry(0.09, 0.09, 0.16, 14).translate(x * 1.6, 1.94, 0), vidro],
    ];
  };
  const girado = new Quaternion();
  for (const o of obstaculos) {
    const g = new Group();
    const partes: [BufferGeometry, MeshPhongMaterial | MeshLambertMaterial][] = o.tipo === 'placa' ? daPlaca(o.lado) : o.tipo === 'lampada'
      ? [
          [new CylinderGeometry(0.2, 0.26, 0.2, 18).translate(0, 0.08, 0), amarelo],
          [new CylinderGeometry(0.15, 0.17, 0.28, 18).translate(0, 0.32, 0), vidro],
          [new CylinderGeometry(0.06, 0.17, 0.08, 18).translate(0, 0.5, 0), amarelo],
        ]
      : [
          [uvEmMetros(caixa(1.5, 0.24, 0.05, 0, 0.5, 0), 0.5), tabua],
          [mergeGeometries([caixa(0.07, 0.62, 0.07, -0.42, 0.26, 0), caixa(0.07, 0.62, 0.07, 0.42, 0.26, 0), caixa(0.95, 0.06, 0.3, 0, -0.02, 0)]), escuro],
        ];
    for (const [forma, material] of partes) {
      const malha = new Mesh(forma, material);
      malha.castShadow = malha.receiveShadow = true;
      g.add(malha);
    }
    g.position.set(xDoCabo(o.z), eixo(o.z) + RAIO, o.z);
    g.quaternion.copy(girado.setFromUnitVectors(FRENTE, new Vector3(0, ladeira(o.z), 1).normalize()));
    grupo.add(g);
  }
  return grupo;
}
