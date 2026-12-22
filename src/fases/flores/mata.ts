import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  type IUniform,
  InstancedMesh,
  Matrix4,
  type MeshLambertMaterial,
  MeshPhongMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { dentroDaMata, MATA } from './campo';

export interface Arvore {
  x: number;
  z: number;
  raio: number;
}
export interface Espinheiro {
  x: number;
  z: number;
  raio: number;
}
export interface Lugar {
  x: number;
  z: number;
  altura: number;
}
export interface Mata {
  arvores: (Arvore & { forma: number; giro: number; escala: number })[];
  espinheiros: Espinheiro[];
  estrelas: Lugar[];
  /** A estrela que acaba a fase. */
  ultima: Lugar;
}

/** Primeira árvore e fim do caminho, em metros. */
export const BORDA = MATA.z - MATA.meiaZ;
export const FIM = 218;

/** Caminho sempre livre entre os troncos, que serpenteia até a última estrela. */
export function caminho(z: number, semente: number): number {
  const solto = degrau(BORDA - 30, BORDA + 25, z);
  return ruido(z / 34, 4.7, semente + 60) * 17 * solto;
}

export function sortearMata(semente: number): Mata {
  const s = new Sorteio(semente * 23 + 11);
  const arvores: Mata['arvores'] = [];
  const celulas = new Map<string, Arvore[]>();
  const casa = (n: number) => Math.floor(n / 5);
  const livre = (x: number, z: number, folga: number) => {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const a of celulas.get(`${casa(x) + i},${casa(z) + j}`) ?? []) if (Math.hypot(a.x - x, a.z - z) < folga) return false;
      }
    }
    return true;
  };
  for (let n = 0; n < 5200 && arvores.length < 760; n++) {
    const x = MATA.x + s.entre(-1, 1) * (MATA.meiaX + 4);
    const z = MATA.z + s.entre(-1, 1) * (MATA.meiaZ + 4);
    if (dentroDaMata(x, z) < 0.12) continue;
    const doCaminho = Math.abs(x - caminho(z, semente));
    if (z < FIM + 5 && doCaminho < 2.7) continue;
    // Perto do caminho a mata fecha; longe dele, basta tapar o fundo.
    if (!livre(x, z, doCaminho < 22 ? 4 : 4.9)) continue;
    if (Math.hypot(x - caminho(FIM, semente), z - FIM) < 6) continue;
    const escala = s.entre(0.8, 1.35);
    const arvore = { x, z, raio: 0.5 * escala, forma: s.inteiro(0, 2), giro: s.entre(0, TAU), escala };
    arvores.push(arvore);
    const chave = `${casa(x)},${casa(z)}`;
    celulas.set(chave, [...(celulas.get(chave) ?? []), arvore]);
  }

  // Espinhos ao lado do caminho, nunca nele inteiro: dá para passar pelo outro lado ou pular.
  const espinheiros: Espinheiro[] = [];
  for (let z = 34; z < FIM - 16; z += z < BORDA ? s.entre(13, 20) : s.entre(8, 13)) {
    const lado = s.chance(0.5) ? 1 : -1;
    espinheiros.push({ x: caminho(z, semente) + lado * s.entre(1.3, 2.3), z, raio: s.entre(0.75, 1.1) });
  }

  const estrelas: Lugar[] = [
    { x: (s.chance(0.5) ? 1 : -1) * s.entre(6, 11), z: s.entre(44, 58), altura: 1.2 },
    { x: caminho(148, semente), z: 148, altura: 1.3 },
  ];
  return { arvores, espinheiros, estrelas, ultima: { x: caminho(FIM, semente), z: FIM, altura: 1.55 } };
}

type Peca = { p: number[]; n: number[]; c: number[]; i: number[] };

function fechar({ p, n, c, i }: Peca): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  g.setIndex(i);
  return g;
}

/** Talo grosso e torto, com quinas arredondadas: a mata é o canteiro visto por uma formiga. */
function talo(s: Sorteio, inclina: number, rumo: number, altura: number, raio: number, semente: number): { g: BufferGeometry; em: (t: number) => Vector3 } {
  const lados = 11;
  const aneis = 13;
  const em = (t: number) => {
    const fora = inclina * t ** 1.4 + 0.35 * Math.sin(t * 4 + semente);
    return new Vector3(Math.sin(rumo) * fora, altura * t - 0.3, Math.cos(rumo) * fora);
  };
  const peca: Peca = { p: [], n: [], c: [], i: [] };
  for (let j = 0; j <= aneis; j++) {
    const t = j / aneis;
    const meio = em(t);
    const grosso = raio * (0.42 + 0.58 * (1 - t) ** 1.3 + 0.5 * Math.exp(-t * 16));
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * TAU;
      const r = grosso * (1 + 0.12 * Math.cos(a * 5 + t * 3) + 0.05 * ruido(i * 1.3, j * 0.8, semente));
      peca.p.push(meio.x + Math.sin(a) * r, meio.y, meio.z + Math.cos(a) * r);
      const quina = -0.45 * Math.sin(a * 5 + t * 3);
      peca.n.push(Math.sin(a) * 1 + Math.cos(a) * quina * 0.4, 0.12, Math.cos(a) - Math.sin(a) * quina * 0.4);
      const k = (0.6 + 0.4 * Math.cos(a * 5 + t * 3)) * (0.75 + 0.6 * t);
      peca.c.push(0.055 * k, 0.12 * k, 0.05 * k);
      if (j === aneis || i === lados) continue;
      const b = j * (lados + 1) + i;
      peca.i.push(b, b + 1, b + lados + 1, b + 1, b + lados + 2, b + lados + 1);
    }
  }
  void s;
  return { g: fechar(peca), em };
}

/** Folha larga e pontuda, que sai do talo e pende. Metros. */
function folhona(s: Sorteio, de: Vector3, rumo: number, comprido: number): BufferGeometry {
  const linhas = 9;
  const peca: Peca = { p: [], n: [], c: [], i: [] };
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const sobe = s.entre(0.1, 0.75);
  const cai = s.entre(0.9, 1.6);
  const largo = comprido * s.entre(0.17, 0.25);
  const claro = s.entre(0.6, 1.25);
  const torce = s.entre(-0.8, 0.8);
  for (let j = 0; j <= linhas; j++) {
    const t = j / linhas;
    const fora = comprido * t * (1 - 0.3 * t);
    const y = de.y + comprido * (sobe * t - cai * t * t * 0.75);
    const inclina = (sobe - 1.5 * cai * t) / Math.max(0.35, 1 - 0.6 * t);
    const meia = largo * (Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.1)) ** 0.85 + 0.01);
    for (let i = -2; i <= 2; i++) {
      const u = i / 2;
      const lado = u * meia;
      const giro = torce * t;
      const veia = 0.03 * comprido * Math.cos(t * 26 - Math.abs(u) * 5) * Math.abs(u) * 0.12;
      peca.p.push(de.x + dx * fora + dz * lado * Math.cos(giro), y + Math.abs(u) * meia * 0.35 + lado * Math.sin(giro) + veia, de.z + dz * fora - dx * lado * Math.cos(giro));
      const onda = 0.22 * Math.sin(t * 26 - Math.abs(u) * 5);
      peca.n.push(-dx * (inclina + onda) + dz * -u * 0.4, 1, -dz * (inclina + onda) + dx * u * 0.4);
      const k = claro * (i === 0 ? 1.5 : 0.85 + 0.25 * Math.abs(u)) * (0.75 + 0.35 * t);
      peca.c.push(0.07 * k, 0.33 * k, 0.1 * k);
      if (j === linhas || i === 2) continue;
      const b = j * 5 + i + 2;
      peca.i.push(b, b + 1, b + 5, b + 1, b + 6, b + 5);
    }
  }
  return fechar(peca);
}

function criarForma(n: number): BufferGeometry {
  const s = new Sorteio(n * 41 + 5);
  const partes: BufferGeometry[] = [];
  // Em geral dois talos saem do mesmo pé, abertos em V.
  const talos = n === 1 ? 1 : 2;
  for (let k = 0; k < talos; k++) {
    const altura = s.entre(12, 15);
    const rumo = k * Math.PI + s.entre(-0.4, 0.4);
    const { g, em } = talo(s, talos === 1 ? 0.8 : s.entre(1.4, 2.8), rumo, altura, k ? 0.42 : 0.55, n * 7 + k);
    partes.push(g);
    const folhas = 8;
    for (let f = 0; f < folhas; f++) {
      const t = 0.3 + 0.7 * ((f + s.valor() * 0.7) / folhas);
      partes.push(folhona(s, em(t), f * 2.4 + s.entre(-0.4, 0.4), misturar(2.2, 4.2, degrau(0.3, 0.85, t))));
    }
  }
  return mergeGeometries(partes);
}

/** Some em pontinhos o que fica entre a câmera e o jogador. */
export function comSumico<T extends MeshPhongMaterial | MeshLambertMaterial>(material: T, foco: IUniform<Vector3>): T {
  material.onBeforeCompile = p => {
    p.uniforms['foco'] = foco;
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLugar;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLugar = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLugar;\nuniform vec3 foco;')
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        vec3 linha = foco - cameraPosition;
        float ate = clamp(dot(vLugar - cameraPosition, linha) / dot(linha, linha), 0.0, 1.0);
        float fora = distance(vLugar, cameraPosition + linha * ate);
        float some = (1.0 - smoothstep(0.35, 0.95, fora)) * (1.0 - smoothstep(0.7, 0.95, ate));
        float grade = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        if (some > grade) discard;`,
      );
  };
  return material;
}

export function criarMata(mata: Mata, foco: IUniform<Vector3>): Group {
  const grupo = new Group();
  const material = comSumico(new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, shininess: 34, specular: '#10210f' }), foco);
  const m = new Matrix4();
  const q = new Quaternion();
  const cima = new Vector3(0, 1, 0);
  for (let forma = 0; forma < 3; forma++) {
    const destas = mata.arvores.filter(a => a.forma === forma);
    const malha = new InstancedMesh(criarForma(forma), material, destas.length);
    const cor = new Color();
    destas.forEach((a, i) => {
      malha.setMatrixAt(i, m.compose(new Vector3(a.x, 0, a.z), q.setFromAxisAngle(cima, a.giro), new Vector3(a.escala, a.escala, a.escala)));
      malha.setColorAt(i, cor.setScalar(0.75 + 0.4 * ((i * 0.618) % 1)));
    });
    malha.frustumCulled = false;
    malha.castShadow = malha.receiveShadow = true;
    grupo.add(malha);
  }
  grupo.add(criarEspinheiros(mata.espinheiros, foco));
  return grupo;
}

/** Ramos secos enrolados, com espinhos claros: contrastam com o verde para dar tempo de desviar. */
function criarEspinheiros(lista: readonly Espinheiro[], foco: IUniform<Vector3>): InstancedMesh {
  const s = new Sorteio(9);
  const partes: BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const peca: Peca = { p: [], n: [], c: [], i: [] };
    const passos = 26;
    const [fase, sobe, raio] = [s.entre(0, TAU), s.entre(0.3, 0.62), s.entre(0.45, 0.95)];
    const em = (t: number) => {
      const a = fase + t * 4.6;
      const r = raio * (1 - 0.45 * t) * (1 + 0.15 * Math.sin(t * 19 + k));
      return new Vector3(Math.sin(a) * r, 0.02 + sobe * Math.sin(t * Math.PI) ** 0.8 + 0.12 * fractal(t * 5, k, 2, 3), Math.cos(a) * r);
    };
    for (let j = 0; j <= passos; j++) {
      const c = em(j / passos);
      const grosso = 0.032 * (1 - 0.6 * (j / passos));
      for (let i = 0; i <= 5; i++) {
        const a = (i / 5) * TAU;
        peca.p.push(c.x + Math.sin(a) * grosso, c.y + Math.cos(a) * grosso, c.z);
        peca.n.push(Math.sin(a), Math.cos(a), 0);
        peca.c.push(0.42, 0.25, 0.2);
        if (j === passos || i === 5) continue;
        const b = j * 6 + i;
        peca.i.push(b, b + 1, b + 6, b + 1, b + 7, b + 6);
      }
      if (j % 2) continue;
      const a = s.entre(0, TAU);
      const ponta = new Vector3(Math.sin(a), s.entre(0.2, 1), Math.cos(a)).normalize();
      const base = peca.p.length / 3;
      const lado = new Vector3(ponta.z, 0, -ponta.x).multiplyScalar(0.018);
      for (const v of [c.clone().add(lado), c.clone().sub(lado), c.clone().addScaledVector(ponta, 0.13)]) {
        peca.p.push(v.x, v.y, v.z);
        peca.n.push(ponta.x, ponta.y, ponta.z);
        peca.c.push(0.95, 0.85, 0.7);
      }
      peca.i.push(base, base + 1, base + 2);
    }
    partes.push(fechar(peca));
  }
  const material = comSumico(new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, shininess: 20, specular: '#332a22' }), foco);
  const malha = new InstancedMesh(mergeGeometries(partes), material, Math.max(1, lista.length));
  const m = new Matrix4();
  lista.forEach((e, i) => malha.setMatrixAt(i, m.makeScale(e.raio, limitar(e.raio, 0.8, 1), e.raio).setPosition(e.x, 0, e.z)));
  malha.frustumCulled = false;
  malha.castShadow = true;
  return malha;
}
