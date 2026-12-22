import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, type DataTexture, DoubleSide, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { limitar } from '../../../motor/contas';
import { pintarTextura } from '../../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../../motor/sorteio';
import { semTela } from '../modelos';

export type Especie = 'pinheiro' | 'frondosa' | 'moita';
export interface Planta {
  especie: Especie;
  x: number;
  y: number;
  z: number;
  altura: number;
  /** Contra a luz, no morro do letreiro: azul quase preta. */
  escura?: boolean;
}

/** Ramo com folhas soltas pintadas uma a uma: a borda fica recortada, sem cara de cartão. */
function pintarRamo(agulhas: boolean): DataTexture {
  const n = semTela ? 4 : 256;
  const s = new Sorteio(agulhas ? 5 : 6);
  const folhas = Array.from({ length: agulhas ? 620 : 260 }, () => {
    const t = s.valor() ** 0.8;
    const lado = s.chance(0.5) ? 1 : -1;
    if (agulhas) {
      // Agulhas saem de um galho que sobe no meio da imagem.
      const galho = s.valor();
      const [bx, by] = galho < 0.45 ? [0.5, 0.02 + t * 0.94] : [0.5 + lado * s.valor() * 0.36 * (1.05 - t), 0.04 + t * 0.72 + s.valor() * 0.12];
      const a = Math.PI / 2 + lado * s.entre(0.4, 1.25);
      return { x: bx, y: by, a, c: s.entre(0.05, 0.1) * (1.15 - t * 0.5), l: 0.0052, claro: s.entre(0.55, 1.2) };
    }
    const r = Math.sqrt(s.valor()) * 0.44;
    const a = s.valor() * 6.283;
    return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r, a: s.valor() * 6.283, c: s.entre(0.028, 0.05), l: s.entre(0.016, 0.026), claro: s.entre(0.5, 1.25) };
  });
  const cor = new Float32Array(n * n * 2);
  for (const f of folhas) {
    const [c, d] = [Math.cos(f.a), Math.sin(f.a)];
    const [x0, x1] = [f.x - f.c, f.x + f.c].map(v => limitar(Math.floor(v * n), 0, n - 1)) as [number, number];
    const [y0, y1] = [f.y - f.c, f.y + f.c].map(v => limitar(Math.floor(v * n), 0, n - 1)) as [number, number];
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const [dx, dy] = [i / n - f.x, j / n - f.y];
        const [ao, at] = [(dx * c + dy * d) / f.c, (-dx * d + dy * c) / f.l];
        if (ao * ao + at * at > 1) continue;
        cor[(j * n + i) * 2] = f.claro * (0.82 + 0.3 * ao + (Math.abs(at) < 0.16 ? 0.14 : 0));
        cor[(j * n + i) * 2 + 1] = 1;
      }
    }
  }
  return pintarTextura(n, n, (u, v) => {
    const k = (Math.round(v * n) * n + Math.round(u * n)) * 2;
    const g = cor[k + 1] ? cor[k]! : 0.5;
    return [g * 0.92, g, g * 0.86, cor[k + 1]];
  });
}

interface Cartao {
  centro: Vector3;
  /** Do pé ao topo do cartão. */
  cima: Vector3;
  lado: Vector3;
  normal: Vector3;
  tom: number;
}

function cartoes(lista: Cartao[]): BufferGeometry {
  const [p, n, uv, c, idx] = [[] as number[], [] as number[], [] as number[], [] as number[], [] as number[]];
  const v = new Vector3();
  for (const { centro, cima, lado, normal, tom } of lista) {
    const b = p.length / 3;
    for (const [a, h] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      v.copy(centro).addScaledVector(lado, a).addScaledVector(cima, h);
      p.push(v.x, v.y, v.z);
      n.push(normal.x, normal.y, normal.z);
      uv.push((a + 1) / 2, h);
      c.push(tom, tom, tom);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  g.setIndex(idx);
  return g;
}

/** Copas de altura 1, com o pé na origem. A normal aponta para fora da copa: a luz faz volume, não cartão. */
function copaDePinheiro(semente: number): BufferGeometry {
  const s = new Sorteio(semente);
  const lista: Cartao[] = [];
  const andares = 13;
  for (let a = 0; a < andares; a++) {
    const t = a / (andares - 1);
    const y = 0.16 + t * 0.76;
    const alcance = (0.235 * (1 - t) ** 0.85 + 0.03) * s.entre(0.85, 1.15);
    const quantos = Math.round(8 - t * 4);
    for (let i = 0; i < quantos; i++) {
      const r = ((i + (a % 2) * 0.5 + s.entre(-0.2, 0.2)) / quantos) * Math.PI * 2;
      const fora = new Vector3(Math.cos(r), 0, Math.sin(r));
      const cima = fora.clone().multiplyScalar(alcance).setY(-alcance * s.entre(0.25, 0.5));
      const lado = new Vector3(-fora.z, s.entre(-0.25, 0.25), fora.x).multiplyScalar(alcance * 0.62);
      lista.push({ centro: new Vector3(0, y, 0), cima, lado, normal: fora.clone().setY(0.75).normalize(), tom: 0.62 + t * 0.42 });
      // Um segundo cartão de pé dá corpo ao galho visto de lado.
      lista.push({ centro: new Vector3(0, y - alcance * 0.3, 0), cima, lado: new Vector3(0, alcance * 0.4, 0), normal: fora.clone().setY(0.4).normalize(), tom: 0.5 + t * 0.4 });
    }
  }
  lista.push({ centro: new Vector3(0, 0.86, 0), cima: new Vector3(0, 0.15, 0), lado: new Vector3(0.035, 0, 0), normal: new Vector3(0, 1, 0), tom: 1 });
  lista.push({ centro: new Vector3(0, 0.86, 0), cima: new Vector3(0, 0.15, 0), lado: new Vector3(0, 0, 0.035), normal: new Vector3(0, 1, 0), tom: 1 });
  return cartoes(lista);
}

function copaRedonda(semente: number, bolas: readonly (readonly [number, number, number, number])[], quantos: number): BufferGeometry {
  const s = new Sorteio(semente);
  const lista: Cartao[] = [];
  const fundo = Math.min(...bolas.map(b => b[1] - b[3]));
  const topo = Math.max(...bolas.map(b => b[1] + b[3]));
  for (const [bx, by, bz, br] of bolas) {
    for (let i = 0; i < quantos; i++) {
      const y = 1 - (2 * (i + 0.5)) / quantos;
      const a = i * 2.39996 + s.entre(-0.3, 0.3);
      const r = Math.sqrt(1 - y * y);
      const fora = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const lado = new Vector3(s.entre(-1, 1), s.entre(-1, 1), s.entre(-1, 1)).cross(fora).normalize();
      const cima = lado.clone().cross(fora).applyAxisAngle(lado, s.entre(-0.55, 0.55));
      const meio = br * s.entre(0.42, 0.62);
      const centro = new Vector3(bx, by, bz).addScaledVector(fora, br * s.entre(0.68, 0.95)).addScaledVector(cima, -meio);
      const alto = (centro.y - fundo) / (topo - fundo);
      lista.push({ centro, cima: cima.multiplyScalar(meio * 2), lado: lado.multiplyScalar(meio), normal: fora.clone().setY(fora.y + 0.45).normalize(), tom: 0.45 + 0.6 * limitar(alto, 0, 1) });
    }
  }
  return cartoes(lista);
}

function tronco(raio: number, altura: number, galhos: readonly (readonly [number, number, number, number])[] = []): BufferGeometry {
  const partes = [new CylinderGeometry(raio * 0.55, raio, altura, 7, 1, true).translate(0, altura / 2, 0)];
  for (const [x, y, z] of galhos) {
    const ate = new Vector3(x, y, z);
    const de = new Vector3(0, altura * 0.8, 0);
    const g = new CylinderGeometry(raio * 0.22, raio * 0.45, ate.distanceTo(de), 5, 1, true).translate(0, ate.distanceTo(de) / 2, 0);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), ate.clone().sub(de).normalize()));
    partes.push(g.translate(de.x, de.y, de.z));
  }
  return mergeGeometries(partes);
}

const BOLAS = [[0, 0.7, 0, 0.27], [0.2, 0.58, 0.08, 0.2], [-0.18, 0.6, -0.1, 0.21], [0.04, 0.56, -0.2, 0.18], [-0.06, 0.55, 0.2, 0.18]] as const;
const TINTAS: Record<Especie, readonly string[]> = {
  pinheiro: ['#3f6a3c', '#335a3a', '#4c7340', '#2f5240'],
  frondosa: ['#4f8f3a', '#3d7a34', '#6aa545', '#457f45'],
  moita: ['#5b8436', '#6b7f35', '#47702f', '#7d8a42'],
};

/** Planta todas as árvores de uma lista com poucos desenhos: um por espécie e por quarteirão do mapa. */
export function plantar(plantas: readonly Planta[], semente: number, material: { agulhas: MeshLambertMaterial; folhas: MeshLambertMaterial; casca: MeshLambertMaterial }): Group {
  const grupo = new Group();
  const s = new Sorteio(semente + 77);
  const formas = {
    pinheiro: { copa: copaDePinheiro(3), pau: tronco(0.022, 0.8) },
    frondosa: { copa: copaRedonda(4, BOLAS, 26), pau: tronco(0.034, 0.5, BOLAS) },
    moita: { copa: copaRedonda(5, [[0, 0.42, 0, 0.5], [0.45, 0.3, 0.1, 0.36], [-0.4, 0.32, -0.12, 0.38]], 12), pau: null },
  };
  const talhoes = new Map<string, Planta[]>();
  for (const p of plantas) {
    const chave = `${p.especie}|${Math.floor(p.x / 160)}|${Math.floor(p.z / 160)}`;
    talhoes.set(chave, [...(talhoes.get(chave) ?? []), p]);
  }
  const [m, q, v, e, cor] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3(), new Color()];
  const cima = new Vector3(0, 1, 0);
  for (const lista of talhoes.values()) {
    const { especie } = lista[0]!;
    const { copa, pau } = formas[especie];
    const folhas = new InstancedMesh(copa, especie === 'pinheiro' ? material.agulhas : material.folhas, lista.length);
    const paus = pau && new InstancedMesh(pau, material.casca, lista.length);
    lista.forEach((p, i) => {
      q.setFromAxisAngle(cima, s.valor() * 6.283);
      const gordo = s.entre(0.85, 1.25);
      m.compose(v.set(p.x, p.y, p.z), q, e.set(p.altura * gordo, p.altura, p.altura * gordo));
      folhas.setMatrixAt(i, m);
      folhas.setColorAt(i, cor.set(p.escura ? '#12244a' : s.escolher(TINTAS[especie])).multiplyScalar(s.entre(0.8, 1.15)));
      paus?.setMatrixAt(i, m);
    });
    for (const malha of [folhas, paus]) {
      if (!malha) continue;
      malha.castShadow = true;
      malha.receiveShadow = malha === paus;
      malha.computeBoundingSphere();
      grupo.add(malha);
    }
  }
  return grupo;
}

/** Folha dos dois lados com a mesma normal: sem isto metade dos cartões da copa ficaria escura. */
function materialDeFolha(agulhas: boolean): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ map: pintarRamo(agulhas), alphaTest: 0.42, side: DoubleSide, vertexColors: true });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'folha';
  return m;
}

export const materiaisDeArvore = () => ({
  agulhas: materialDeFolha(true),
  folhas: materialDeFolha(false),
  casca: new MeshLambertMaterial({
    map: pintarTextura(semTela ? 4 : 64, semTela ? 4 : 128, (u, v) => {
      const g = 0.75 + fractal(u * 8, v * 4, 4, 151, 4) * 0.7;
      return [g * 0.42, g * 0.33, g * 0.27];
    }),
  }),
});
