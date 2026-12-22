import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { materialDoPinheiro, materialLiso, SOL, SOL_DO_VALE } from './materiais';
import { deformarPedra, FORMAS_DE_PEDRA, type Obstaculo, type Percurso } from './percurso';
import { ARCO, ARCOS, COLUNAS, CRISTA, LINHAS, PENHASCO, type Relevo, TUNEL } from './relevo';

const v = new Vector3();
const eixoY = new Vector3(0, 1, 0);

/** Sombra que a montanha faz no ponto, com o sol do trecho em que ele está. */
export const solEm = (relevo: Relevo, x: number, y: number, z: number) =>
  relevo.luzDoSol(x, y, z, z > PENHASCO + 1 ? SOL_DO_VALE : SOL);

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
        (ingreme * 1.25 + mancha * 0.75 - 0.14) * degrau(2, 15, fora) + degrau(0.62, 0.8, ingreme) * degrau(PENHASCO - 9, PENHASCO, z),
        0,
        1,
      );
    }
  }
  // A borda mergulha para virar crista; de longe ela tem de parecer o resto do morro.
  for (let j = 0; j < LINHAS; j++) {
    for (const [borda, dentro] of [[0, 2], [1, 2], [COLUNAS - 1, COLUNAS - 3], [COLUNAS - 2, COLUNAS - 3]] as const) {
      const [k, d] = [j * COLUNAS + borda, j * COLUNAS + dentro];
      rocha[k] = rocha[d]!;
      normais.copyWithin(k * 3, d * 3, d * 3 + 3);
    }
  }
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

  const furoDoTunel = (i: number, z: number) => z > TUNEL - 2 && z < TUNEL + 16 && Math.abs(relevo.uDe(i) + 0.5) < 10;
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
  const formas = Array.from({ length: FORMAS_DE_PEDRA }, (_, forma) => {
    const bola = new IcosahedronGeometry(1, 4);
    bola.deleteAttribute('uv');
    bola.deleteAttribute('normal');
    const g = mergeVertices(bola);
    const p = g.attributes['position']!;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...deformarPedra(p.getX(i), p.getY(i), p.getZ(i), forma));
    return g;
  });
  const grupo = new Group();
  const m = new Matrix4();
  const q = new Quaternion();
  for (const bloco of porBlocos([...percurso.obstaculos, ...percurso.enfeites].filter(o => o.tipo === 'pedra'))) {
    const partes = bloco.map(o => {
      const g = formas[o.forma]!.clone();
      m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(eixoY, o.giro), new Vector3(...o.escala));
      g.applyMatrix4(m);
      g.computeVertexNormals();
      const p = g.attributes['position']!;
      const n = g.attributes['normal']!;
      const rocha = new Float32Array(p.count);
      const sol = new Float32Array(p.count).fill(solEm(relevo, o.x, o.y + o.altura, o.z));
      for (let i = 0; i < p.count; i++) {
        const capa = n.getY(i) + 0.22 * ruido(p.getX(i) * 1.1, p.getZ(i) * 1.1 + p.getY(i), 5);
        rocha[i] = 1 - degrau(0.5, 0.85, capa) * 0.96;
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
  const voltas = 44;
  const lados = 22;
  for (const [n, zc] of ARCOS.entries()) {
    const posicoes: number[] = [];
    const indices: number[] = [];
    const centro = relevo.centroEm(zc);
    const base = relevo.altura(centro, zc) - 1;
    for (let i = 0; i <= voltas; i++) {
      const a = -0.35 + (i / voltas) * (Math.PI + 0.7);
      const cx = Math.cos(a) * ARCO.meiaLargura;
      const cy = Math.sin(a) * ARCO.altura;
      const grosso = 5.2 + 3.4 * Math.abs(Math.cos(a)) ** 2;
      for (let j = 0; j <= lados; j++) {
        const b = (j / lados) * TAU;
        const fundo = Math.sin(b);
        const raio = grosso * (1 + 0.5 * fractal(a * 2.2 + n * 5, Math.cos(b) * 1.4 + fundo * 1.9, 4, 90 + n));
        const r = Math.cos(b) * raio;
        posicoes.push(
          centro + cx + Math.cos(a) * r,
          base + cy + Math.sin(a) * r,
          zc + fundo * raio * 1.7 + 3 * ruido(a * 1.7, n * 3.1, 92),
        );
        if (i < voltas && j < lados) {
          const k = i * (lados + 1) + j;
          indices.push(k, k + lados + 1, k + 1, k + 1, k + lados + 1, k + lados + 2);
        }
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

/** Cordilheira azul no fundo. Anda junto com a câmera: nunca chega mais perto. */
export function criarCordilheira(): Mesh<BufferGeometry, MeshBasicMaterial> {
  const voltas = 480;
  const faixas = 64;
  const posicoes: number[] = [];
  const indices: number[] = [];
  const altura = (a: number, r: number) => {
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const torce = fractal(x / 700, z / 700, 2, 304) * 0.5;
    const serra = Math.max(0, 1 - Math.abs(fractal(x / 1150 + torce, z / 1150 - torce, 4, 301) * 2.1));
    const maior = 0.7 + 0.55 * ruido(Math.cos(a) * 2.6 + 5, Math.sin(a) * 2.6, 302);
    const sobe = degrau(1500, 2900, r);
    // Perto, morros baixos: de qualquer altura da pista, o vale tem chão.
    const morro = fractal(x / 420, z / 420, 4, 305) * 210;
    return -600 + morro * (1 - 0.5 * sobe) + sobe * (serra ** 1.25 * 1120 * maior + 120 + fractal(x / 260, z / 260, 4, 303) * 260);
  };
  for (let i = 0; i <= voltas; i++) {
    const a = ((i % voltas) / voltas) * TAU;
    for (let j = 0; j <= faixas; j++) {
      const r = 450 + (j / faixas) ** 1.25 * 3300;
      posicoes.push(Math.cos(a) * r, altura(a, r), Math.sin(a) * r);
      if (i < voltas && j < faixas) {
        const k = i * (faixas + 1) + j;
        indices.push(k, k + 1, k + faixas + 1, k + 1, k + faixas + 2, k + faixas + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const normal = g.attributes['normal']!;
  const cores = new Float32Array(posicoes.length);
  const cor = new Color();
  const sombra = new Color('#1a2f70');
  const pedra = new Color('#36539a');
  const neveNaSombra = new Color('#3f5da8');
  const claro = new Color('#cfe0fa');
  const bruma = new Color('#3a549a');
  const luz = new Vector3(0.78, 0.42, -0.46).normalize();
  for (let i = 0; i < normal.count; i++) {
    v.fromBufferAttribute(normal, i);
    if (v.y < 0) v.negate();
    const [x, y, z] = [posicoes[i * 3]!, posicoes[i * 3 + 1]!, posicoes[i * 3 + 2]!];
    const lado = degrau(0.12, 0.72, v.dot(luz));
    const quebra = fractal(x / 150, z / 150 + y / 110, 4, 310) * 1.5;
    const neve = degrau(-0.12, 0.22, quebra + (v.y - 0.5) * 1.1 + y / 1400);
    cor.copy(sombra).lerp(pedra, lado);
    cor.lerp(neveNaSombra.clone().lerp(claro, lado), neve);
    cor.lerp(bruma, 0.72 * degrau(60, -520, y));
    cor.toArray(cores, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(cores, 3));
  const malha = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false, side: 2 }));
  malha.frustumCulled = false;
  malha.renderOrder = -900;
  return malha;
}
