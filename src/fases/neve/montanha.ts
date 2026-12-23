import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  Quaternion,
  type ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { materialDaCordilheira, materialDoPinheiro, materialLiso, SOL, SOL_DE_LADO, SOL_DO_VALE } from './materiais';
import { deformarPedra, FORMAS_DE_PEDRA, type Obstaculo, type Percurso, pontosDoArco } from './percurso';
import { ARCO, ARCOS, COLUNAS, CRISTA, FUNDO, LINHAS, MEIA_LARGURA, PENHASCO, type Relevo, TROCA_DO_SOL, TUNEL } from './relevo';

const v = new Vector3();
const eixoY = new Vector3(0, 1, 0);

/** Sombra que a montanha faz no ponto, com o sol do trecho em que ele está. */
export const solEm = (relevo: Relevo, x: number, y: number, z: number) =>
  relevo.luzDoSol(x, y, z, z > PENHASCO + 1 ? SOL_DO_VALE : z > TROCA_DO_SOL ? SOL : SOL_DE_LADO) * claroNoVale(x, z);

/** Perto do túnel a neve à direita da estrada some no breu, e a da esquerda fica na penumbra. */
const claroNoVale = (x: number, z: number) => {
  const perto = degrau(PENHASCO + 70, PENHASCO + 135, z);
  return 1 - perto * misturar(0.98, 0.35, degrau(-13, -4, x));
};

function comAtributos(geometria: BufferGeometry, rocha: Float32Array, sol: Float32Array): BufferGeometry {
  geometria.setAttribute('rocha', new BufferAttribute(rocha, 1));
  geometria.setAttribute('sol', new BufferAttribute(sol, 1));
  return geometria;
}

const LINHAS_POR_BLOCO = 52;

/** Malha do terreno em blocos, para a placa de vídeo pular o que está fora da tela. */
export function criarTerreno(relevo: Relevo, material: MeshLambertMaterial): Group {
  const grupo = new Group();
  const total = LINHAS * COLUNAS;
  const posicoes = new Float32Array(total * 3);
  const normais = new Float32Array(total * 3);
  const rocha = new Float32Array(total);
  const sol = new Float32Array(total);
  const { alturas } = relevo;

  for (let j = 0; j < LINHAS; j++) {
    const z = relevo.zDe(j);
    const centro = relevo.centros[j]!;
    for (let i = 0; i < COLUNAS; i++) posicoes.set([centro + relevo.uDe(i), alturas[j * COLUNAS + i]!, z], (j * COLUNAS + i) * 3);
  }
  const em = (i: number, j: number) => (limitar(j, 0, LINHAS - 1) * COLUNAS + limitar(i, 0, COLUNAS - 1)) * 3;
  const a = new Vector3();
  const b = new Vector3();
  for (let j = 0; j < LINHAS; j++) {
    for (let i = 0; i < COLUNAS; i++) {
      const k = j * COLUNAS + i;
      a.fromArray(posicoes, em(i + 1, j)).sub(v.fromArray(posicoes, em(i - 1, j)));
      b.fromArray(posicoes, em(i, j + 1)).sub(v.fromArray(posicoes, em(i, j - 1)));
      b.cross(a).normalize().toArray(normais, k * 3);
      const x = posicoes[k * 3]!;
      const y = posicoes[k * 3 + 1]!;
      const z = posicoes[k * 3 + 2]!;
      const fora = Math.abs(relevo.uDe(i)) - relevo.larguraEm(z);
      const ingreme = 1 - b.y;
      const mancha = fractal(x / 30, z / 30 + y / 24, 4, 71);
      rocha[k] = limitar(
        (ingreme * 1.35 + mancha * 0.75 - 0.16) * degrau(2, 15, fora) +
          degrau(0.4, 0.62, ingreme) * (z > PENHASCO - 9 || relevo.fendaEm(z) ? 1 : 0),
        0,
        1,
      );
    }
  }
  // As beiradas entram por baixo dos morros em volta, que continuam dali.
  for (let j = 0; j < LINHAS; j++) for (const i of [0, COLUNAS - 1]) posicoes[(j * COLUNAS + i) * 3 + 1]! -= 6;
  // A sombra muda devagar: calcula um ponto sim, um não e completa os do meio.
  for (let passada = 0; passada < 3; passada++) {
    for (let j = 0; j < LINHAS; j++) {
      for (let i = 0; i < COLUNAS; i++) {
        const par = i % 2 === 0;
        const linhaPar = j % 2 === 0;
        const k = j * COLUNAS + i;
        if (passada === 0 && par && linhaPar) {
          sol[k] = solEm(relevo, posicoes[k * 3]!, posicoes[k * 3 + 1]!, posicoes[k * 3 + 2]!);
        } else if (passada === 1 && !par && linhaPar) {
          sol[k] = (sol[k - 1]! + sol[k + 1]!) / 2;
        } else if (passada === 2 && !linhaPar) {
          sol[k] = (sol[k - COLUNAS]! + sol[j + 1 < LINHAS ? k + COLUNAS : k - COLUNAS]!) / 2;
        }
      }
    }
  }

  // A malha não acompanha a beira da sombra: sem amaciar, ela sai em dentes.
  for (let passada = 0; passada < 2; passada++) {
    const antes = sol.slice();
    for (let j = 1; j + 1 < LINHAS; j++) {
      for (let i = 1; i + 1 < COLUNAS; i++) {
        const k = j * COLUNAS + i;
        sol[k] =
          antes[k]! / 4 +
          (antes[k - 1]! + antes[k + 1]! + antes[k - COLUNAS]! + antes[k + COLUNAS]!) / 8 +
          (antes[k - COLUNAS - 1]! + antes[k - COLUNAS + 1]! + antes[k + COLUNAS - 1]! + antes[k + COLUNAS + 1]!) / 16;
      }
    }
  }

  const furoDoTunel = (i: number, z: number) => z > TUNEL - 2 && z < TUNEL + 42 && Math.abs(relevo.uDe(i) + 0.5) < 10;
  for (let j0 = 0; j0 + 1 < LINHAS; j0 += LINHAS_POR_BLOCO) {
    const linhas = Math.min(LINHAS_POR_BLOCO, LINHAS - 1 - j0) + 1;
    const indices: number[] = [];
    for (let j = 0; j + 1 < linhas; j++) {
      for (let i = 0; i + 1 < COLUNAS; i++) {
        if (furoDoTunel(i, relevo.zDe(j0 + j))) continue;
        const k = j * COLUNAS + i;
        indices.push(k, k + COLUNAS, k + 1, k + 1, k + COLUNAS, k + COLUNAS + 1);
      }
    }
    const de = j0 * COLUNAS;
    const ate = de + linhas * COLUNAS;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(posicoes.slice(de * 3, ate * 3), 3));
    g.setAttribute('normal', new BufferAttribute(normais.slice(de * 3, ate * 3), 3));
    comAtributos(g, rocha.slice(de, ate), sol.slice(de, ate));
    g.setIndex(indices);
    const malha = new Mesh(g, material);
    malha.receiveShadow = true;
    grupo.add(malha);
  }
  return grupo;
}

/** Passos da malha larga em volta da pista: poucos triângulos, porque ela só aparece de longe. */
const PASSO_LARGO = 11;
const COLUNAS_LARGAS = 17;
const ATRAS = 420;

/** Morros de um lado e do outro da pista e atrás da largada, até onde a vista alcança. */
export function criarMorros(relevo: Relevo, material: MeshLambertMaterial): Group {
  const grupo = new Group();
  const faixa = (us: readonly number[], de: number, ate: number) => {
    const linhas = Math.round((ate - de) / PASSO_LARGO);
    const posicoes: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= linhas; j++) {
      const z = de + (j / linhas) * (ate - de);
      us.forEach((u, i) => {
        const x = relevo.centroLivre(z) + u;
        // Onde encosta na malha fina, passa por baixo dela.
        const debaixo = Math.abs(u) < MEIA_LARGURA && z > relevo.zDe(0) && z < FUNDO ? 4 : 0;
        posicoes.push(x, relevo.alturaLivre(x, z) - debaixo, z);
        if (j === linhas || i + 1 === us.length) return;
        const k = j * us.length + i;
        indices.push(k, k + us.length, k + 1, k + 1, k + us.length, k + us.length + 1);
      });
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const quantos = posicoes.length / 3;
    const rocha = new Float32Array(quantos);
    const sol = new Float32Array(quantos);
    for (let i = 0; i < quantos; i++) {
      const [x, y, z] = [posicoes[i * 3]!, posicoes[i * 3 + 1]!, posicoes[i * 3 + 2]!];
      const ingreme = 1 - g.attributes['normal']!.getY(i);
      rocha[i] = limitar(ingreme * 1.35 + fractal(x / 30, z / 30 + y / 24, 4, 71) * 0.75 - 0.2, 0, 1);
      sol[i] = solEm(relevo, x, y, z);
    }
    grupo.add(new Mesh(comAtributos(g, rocha, sol), material));
  };
  /** O penhasco segue para os lados: sem ele, visto da queda, o morro cortado é uma folha solta no ar. */
  const penhasco = (us: readonly number[]) => {
    const g = new BufferGeometry();
    const posicoes: number[] = [];
    const indices: number[] = [];
    us.forEach((u, i) => {
      for (const z of [PENHASCO - 0.1, PENHASCO + 0.1]) {
        const x = relevo.centroLivre(z) + u;
        // O pé desce um pouco além da neve do vale.
        posicoes.push(x, relevo.alturaLivre(x, z) - (z > PENHASCO ? 6 : 0), z);
      }
      const k = i * 2;
      if (i + 1 < us.length) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    });
    g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const cheio = () => new Float32Array(us.length * 2).fill(1);
    grupo.add(new Mesh(comAtributos(g, cheio(), cheio()), material));
  };
  const fora = Array.from({ length: COLUNAS_LARGAS }, (_, i) => MEIA_LARGURA - 7 + 620 * (i / (COLUNAS_LARGAS - 1)) ** 1.7);
  // Cortada no penhasco: senão um triângulo só desceria os 135 m, em rampa.
  for (const lado of [fora, fora.map(u => -u).reverse()]) {
    penhasco(lado);
    for (const [de, ate] of [[-60, 350], [350, 760], [760, PENHASCO - 0.1], [PENHASCO + 0.1, FUNDO + 300]] as const) faixa(lado, de, ate);
  }
  const atras = Array.from({ length: 27 }, (_, i) => (i - 13) * 26 * (1 + Math.abs(i - 13) * 0.08));
  faixa(atras, -ATRAS, -59);
  // A malha da pista acaba logo depois do túnel; sem isto a serra apareceria pelo buraco.
  faixa(Array.from({ length: 11 }, (_, i) => (i - 5) * 22), FUNDO - 12, FUNDO + 300);
  return grupo;
}

const COMPRIMENTO_DO_BLOCO = 90;

function porBlocos(lista: readonly Obstaculo[]): Obstaculo[][] {
  const blocos = new Map<number, Obstaculo[]>();
  for (const o of lista) {
    const n = Math.floor(o.z / COMPRIMENTO_DO_BLOCO);
    if (!blocos.has(n)) blocos.set(n, []);
    blocos.get(n)!.push(o);
  }
  return [...blocos.values()];
}

/** Pedras com capa de neve, juntas em uma malha por trecho. */
export function criarPedras(relevo: Relevo, percurso: Percurso, material: MeshLambertMaterial): Group {
  const formas = Array.from({ length: FORMAS_DE_PEDRA * 2 }, (_, forma) => {
    const bola = new IcosahedronGeometry(1, forma < FORMAS_DE_PEDRA ? 4 : 2);
    bola.deleteAttribute('uv');
    bola.deleteAttribute('normal');
    const g = mergeVertices(bola);
    const p = g.attributes['position']!;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...deformarPedra(p.getX(i), p.getY(i), p.getZ(i), forma % FORMAS_DE_PEDRA));
    return g;
  });
  const grupo = new Group();
  const m = new Matrix4();
  const q = new Quaternion();
  // As de longe têm menos triângulos.
  const longe = new Set(percurso.enfeites);
  for (const bloco of porBlocos([...percurso.obstaculos, ...percurso.enfeites].filter(o => o.tipo === 'pedra'))) {
    const partes = bloco.map(o => {
      const g = formas[o.forma + (longe.has(o) ? FORMAS_DE_PEDRA : 0)]!.clone();
      m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(eixoY, o.giro), new Vector3(...o.escala));
      g.applyMatrix4(m);
      g.computeVertexNormals();
      const p = g.attributes['position']!;
      const n = g.attributes['normal']!;
      const rocha = new Float32Array(p.count);
      const sol = new Float32Array(p.count).fill(solEm(relevo, o.x, o.y + o.altura, o.z));
      for (let i = 0; i < p.count; i++) {
        const capa = n.getY(i) + 0.22 * ruido(p.getX(i) * 1.1, p.getZ(i) * 1.1 + p.getY(i), 5);
        rocha[i] = 1 - degrau(0.55, 0.88, capa) * 0.96;
      }
      return comAtributos(g, rocha, sol);
    });
    const malha = new Mesh(mergeGeometries(partes), material);
    malha.castShadow = malha.receiveShadow = true;
    grupo.add(malha);
  }
  return grupo;
}

/** Pinheiro de 8 m: tronco e camadas de galhos recortados que caem para fora. */
function formaDoPinheiro(): BufferGeometry {
  const s = new Sorteio(41);
  const posicoes: number[] = [];
  const normais: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ponto = (x: number, y: number, z: number, u: number, w: number, nx: number, ny: number, nz: number) => {
    posicoes.push(x, y, z);
    normais.push(...v.set(nx, ny, nz).normalize().toArray());
    uvs.push(u, w);
    return posicoes.length / 3 - 1;
  };
  const andares = 15;
  for (let k = 0; k < andares; k++) {
    const t = k / (andares - 1);
    const y = 0.9 + 6.9 * t ** 0.92;
    const comprimento = (2.35 * (1 - t) ** 0.86 + 0.24) * s.entre(0.86, 1.12);
    const galhos = t > 0.85 ? 4 : t > 0.5 ? 6 : 8;
    const giro = s.entre(0, TAU);
    for (let i = 0; i < galhos; i++) {
      const a = giro + ((i + s.entre(-0.25, 0.25)) / galhos) * TAU;
      const l = comprimento * s.entre(0.78, 1.16);
      const cai = misturar(0.52, -0.25, t) * s.entre(0.7, 1.3);
      const meia = l * s.entre(0.3, 0.4) + 0.06;
      const tomba = s.entre(-0.5, 0.5);
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const fila: number[] = [];
      for (const [f, desce] of [[0.02, 0], [0.55, 0.45], [1, 1]] as const) {
        const cx = dx * l * f;
        const cz = dz * l * f;
        const cy = y - l * cai * desce;
        for (const lado of [-1, 1]) {
          fila.push(
            ponto(
              cx - dz * meia * lado,
              cy + tomba * meia * lado - Math.abs(tomba) * 0.1,
              cz + dx * meia * lado,
              f,
              lado * 0.5 + 0.5,
              dx * 1.1 - dz * lado * 0.3,
              0.65,
              dz * 1.1 + dx * lado * 0.3,
            ),
          );
        }
      }
      for (const b of [0, 2]) {
        indices.push(fila[b]!, fila[b + 1]!, fila[b + 2]!, fila[b + 2]!, fila[b + 1]!, fila[b + 3]!);
      }
    }
  }
  // Tronco: usa o pedaço cheio do meio do galho, escuro do mesmo jeito.
  const lados = 6;
  const base = posicoes.length / 3;
  for (let i = 0; i <= lados; i++) {
    const a = (i / lados) * TAU;
    ponto(Math.cos(a) * 0.2, -0.6, Math.sin(a) * 0.2, 0.3, 0.5, Math.cos(a), 0, Math.sin(a));
    ponto(Math.cos(a) * 0.02, 8, Math.sin(a) * 0.02, 0.32, 0.5, Math.cos(a), 0, Math.sin(a));
  }
  for (let i = 0; i < lados; i++) {
    const k = base + i * 2;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normais), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  return g;
}

export function criarPinheiros(relevo: Relevo, percurso: Percurso): Group {
  const grupo = new Group();
  const forma = formaDoPinheiro();
  const material = materialDoPinheiro();
  const m = new Matrix4();
  const q = new Quaternion();
  for (const bloco of porBlocos([...percurso.obstaculos, ...percurso.enfeites].filter(o => o.tipo === 'pinheiro'))) {
    const g = new BufferGeometry();
    g.index = forma.index;
    for (const nome of ['position', 'normal', 'uv']) g.setAttribute(nome, forma.attributes[nome]!);
    const sol = new Float32Array(bloco.length);
    const malha = new InstancedMesh(g, material, bloco.length);
    bloco.forEach((o, i) => {
      malha.setMatrixAt(i, m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(eixoY, o.giro), new Vector3(...o.escala)));
      sol[i] = solEm(relevo, o.x, o.y + o.altura * 0.6, o.z);
    });
    g.setAttribute('sol', new InstancedBufferAttribute(sol, 1));
    malha.castShadow = malha.receiveShadow = true;
    malha.computeBoundingSphere();
    grupo.add(malha);
  }
  return grupo;
}

/** Balizas finas que marcam a borda da pista. */
export function criarBalizas(relevo: Relevo, semente: number): InstancedMesh {
  const s = new Sorteio(semente + 77);
  const lugares: Vector3[] = [];
  for (let z = 30; z < PENHASCO - 20; z += s.entre(9, 15)) {
    const crista = Math.abs(z - CRISTA) < 70;
    if (!crista && ruido(z / 70, 6.6, semente + 40) < -0.05) continue;
    for (const lado of [-1, 1]) {
      if (s.chance(0.25)) continue;
      const x = relevo.centroEm(z) + lado * (relevo.larguraEm(z) + s.entre(2, 5));
      lugares.push(new Vector3(x, relevo.altura(x, z), z));
    }
  }
  const g = new CylinderGeometry(0.07, 0.08, 3.4, 6).translate(0, 1.3, 0);
  const malha = new InstancedMesh(g, materialLiso('#8a2f1c'), lugares.length);
  const sol = new Float32Array(lugares.length);
  const m = new Matrix4();
  lugares.forEach((p, i) => {
    malha.setMatrixAt(i, m.makeRotationZ(s.entre(-0.07, 0.07)).setPosition(p));
    sol[i] = solEm(relevo, p.x, p.y + 2, p.z);
  });
  g.setAttribute('sol', new InstancedBufferAttribute(sol, 1));
  malha.castShadow = true;
  malha.frustumCulled = false;
  return malha;
}

/** Arcos de rocha por cima da pista. */
export function criarArcos(relevo: Relevo, material: MeshLambertMaterial): Group {
  const grupo = new Group();
  const { voltas, lados } = ARCO;
  for (const [n, zc] of ARCOS.entries()) {
    const posicoes = pontosDoArco(relevo, n);
    const indices: number[] = [];
    const centro = relevo.centroEm(zc);
    const base = relevo.altura(centro, zc) - 1;
    for (let i = 0; i <= voltas; i++) {
      for (let j = 0; i < voltas && j < lados; j++) {
        const k = i * (lados + 1) + j;
        indices.push(k, k + lados + 1, k + 1, k + 1, k + lados + 1, k + lados + 2);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const normal = g.attributes['normal']!;
    const quantos = normal.count;
    const rocha = new Float32Array(quantos);
    const sol = new Float32Array(quantos);
    for (let i = 0; i < quantos; i++) {
      rocha[i] = 1 - degrau(0.55, 0.85, normal.getY(i)) * 0.95;
      const [x, y, z] = [posicoes[i * 3]!, posicoes[i * 3 + 1]!, posicoes[i * 3 + 2]!];
      // Só a face de cima e a de trás recebem sol; por baixo o arco é breu.
      const dentro = Math.hypot((x - centro) / ARCO.meiaLargura, (y - base) / ARCO.altura) < 0.95;
      sol[i] = dentro ? 0.08 : z > zc ? 1 : 0.55;
    }
    const malha = new Mesh(comAtributos(g, rocha, sol), material);
    malha.castShadow = true;
    grupo.add(malha);
  }
  return grupo;
}

/** Morros e serra do fundo. Andam junto com a câmera: nunca chegam mais perto. */
export function criarCordilheira(): Mesh<BufferGeometry, ShaderMaterial> {
  const voltas = 640;
  const faixas = 104;
  const posicoes: number[] = [];
  const indices: number[] = [];
  const altura = (a: number, r: number) => {
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Morros redondos: ondas largas, sem crista.
    const morro =
      -330 + degrau(500, 1700, r) * 215 + 95 * ruido(x / 330, z / 330, 311) + 34 * ruido(x / 140, z / 140, 312);
    if (r < 1700) return morro;
    // Serra: poucos picos largos, com vãos entre eles.
    const torce = fractal(x / 900, z / 900, 2, 304) * 0.5;
    // O fio da crista é arredondado: mais fino que um passo da malha, ele viraria uma fileira de dentes iguais.
    const fio = fractal(x / 1300 + torce, z / 1300 - torce, 3, 301) * 1.9;
    const serra = Math.max(0, 1 - Math.sqrt(fio * fio + 0.035));
    const maior = 0.55 + 0.6 * degrau(-0.35, 0.6, ruido(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2, 302));
    const pico = -170 + serra ** 1.35 * 830 * maior + fractal(x / 300, z / 300, 3, 303) * 120;
    return misturar(morro, pico, degrau(1700, 2700, r));
  };
  const raioDe = (j: number) => 430 + (j / faixas) ** 1.2 * 3500;
  const rumoDe = (i: number) => (((i + voltas) % voltas) / voltas) * TAU;
  const altos = Array.from({ length: voltas }, (_, i) => Array.from({ length: faixas + 1 }, (_, j) => altura(rumoDe(i), raioDe(j))));
  // Longe, um passo da malha é maior que o detalhe da pedra: sem a média com os vizinhos, a crista vira dente de serra.
  const alisado = (i: number, j: number) => {
    const em = (k: number) => altos[(i + k + voltas) % voltas]![j]!;
    return misturar(em(0), [1, 6, 15, 20, 15, 6, 1].reduce((soma, peso, k) => soma + (peso / 64) * em(k - 3), 0), degrau(1700, 2000, raioDe(j)));
  };
  for (let i = 0; i <= voltas; i++) {
    const a = rumoDe(i);
    for (let j = 0; j <= faixas; j++) {
      const r = raioDe(j);
      posicoes.push(Math.cos(a) * r, alisado(i % voltas, j), Math.sin(a) * r);
    }
    if (i === voltas) continue;
    // Do longe para o perto: é a ordem em que um cobre o outro.
    for (let j = faixas - 1; j >= 0; j--) {
      const k = i * (faixas + 1) + j;
      indices.push(k, k + 1, k + faixas + 1, k + 1, k + faixas + 2, k + faixas + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const malha = new Mesh(g, materialDaCordilheira());
  malha.frustumCulled = false;
  malha.renderOrder = -900;
  return malha;
}
