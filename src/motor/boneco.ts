import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  type ColorRepresentation,
  Euler,
  Group,
  MeshPhongMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  VectorKeyframeTrack,
} from 'three';
import { TAU } from './contas';
import type { IdPersonagem } from './tipos';

/** Ossos do contrato, com o pai e a posição no mundo em repouso (metros, braços para baixo). */
export const OSSOS: Record<string, [pai: string | null, x: number, y: number, z: number]> = {
  quadril: [null, 0, 0.96, 0],
  coluna: ['quadril', 0, 1.08, 0],
  peito: ['coluna', 0, 1.24, 0],
  pescoco: ['peito', 0, 1.49, -0.01],
  cabeca: ['pescoco', 0, 1.57, 0.01],
  encaixe_pes: ['quadril', 0, 0, 0],
};
for (const [lado, s] of [['E', 1], ['D', -1]] as const) {
  Object.assign(OSSOS, {
    [`ombro_${lado}`]: ['peito', 0.05 * s, 1.44, 0],
    [`braco_${lado}`]: [`ombro_${lado}`, 0.185 * s, 1.425, -0.005],
    [`antebraco_${lado}`]: [`braco_${lado}`, 0.2 * s, 1.145, -0.01],
    [`mao_${lado}`]: [`antebraco_${lado}`, 0.21 * s, 0.89, 0.01],
    [`encaixe_mao_${lado}`]: [`mao_${lado}`, 0.21 * s, 0.81, 0.03],
    [`coxa_${lado}`]: ['quadril', 0.095 * s, 0.93, 0],
    [`canela_${lado}`]: [`coxa_${lado}`, 0.105 * s, 0.5, 0.005],
    [`pe_${lado}`]: [`canela_${lado}`, 0.11 * s, 0.085, -0.02],
    [`dedos_${lado}`]: [`pe_${lado}`, 0.115 * s, 0.03, 0.12],
  });
}
const NOMES = Object.keys(OSSOS);

interface Aparencia {
  pele: ColorRepresentation;
  calca: ColorRepresentation;
  tenis: ColorRepresentation;
  cabelo: ColorRepresentation;
  chapeu?: boolean;
  /** Calça que acaba na canela. */
  curta?: boolean;
  /** Folga da calça. */
  folga: number;
  volumeDoCabelo: number;
}

const APARENCIAS: Record<IdPersonagem, Aparencia> = {
  ray: { pele: '#d9a47c', calca: '#15151a', tenis: '#17130f', cabelo: '#e9d58a', curta: true, folga: 1.1, volumeDoCabelo: 1.09 },
  dutch: { pele: '#d29b72', calca: '#1b2348', tenis: '#eceae4', cabelo: '#2a1c14', folga: 1.05, volumeDoCabelo: 1.025 },
  milo: { pele: '#dba981', calca: '#2b3a68', tenis: '#2f56c4', cabelo: '#15100e', folga: 1.25, volumeDoCabelo: 1.07 },
  buck: { pele: '#cf9a70', calca: '#121216', tenis: '#26262c', cabelo: '#1a1512', chapeu: true, folga: 1.2, volumeDoCabelo: 1.03 },
};

/** Fatia de um tubo: centro, raios e a mistura de dois ossos que a move. */
interface Anel {
  c: [number, number, number];
  rx: number;
  rz: number;
  ossos: [string, string?, number?];
}

const GOMOS = 16;

class Molde {
  posicoes: number[] = [];
  indices: number[] = [];
  ossos: number[] = [];
  pesos: number[] = [];

  tubo(aneis: Anel[], quadrado = 0): this {
    const base = this.posicoes.length / 3;
    const ponto = (anel: Anel, k: number, encolher = 1) => {
      const a = (k / GOMOS) * TAU;
      const dobra = 1 + quadrado * Math.sin(2 * a) ** 2 * 0.14;
      this.posicoes.push(
        anel.c[0] + Math.sin(a) * anel.rx * dobra * encolher,
        anel.c[1],
        anel.c[2] + Math.cos(a) * anel.rz * dobra * encolher,
      );
      const [um, dois = um, peso = 0] = anel.ossos;
      this.ossos.push(NOMES.indexOf(um), NOMES.indexOf(dois), 0, 0);
      this.pesos.push(1 - peso, peso, 0, 0);
    };
    for (const anel of aneis) for (let k = 0; k < GOMOS; k++) ponto(anel, k);
    for (let j = 0; j < aneis.length - 1; j++) {
      for (let k = 0; k < GOMOS; k++) {
        const a = base + j * GOMOS + k;
        const b = base + j * GOMOS + ((k + 1) % GOMOS);
        const c = a + GOMOS;
        const d = b + GOMOS;
        const paraCima = aneis[j + 1]!.c[1] > aneis[j]!.c[1];
        if (paraCima) this.indices.push(a, b, c, b, d, c);
        else this.indices.push(a, c, b, b, c, d);
      }
    }
    for (const [j, anel] of [[0, aneis[0]!], [aneis.length - 1, aneis.at(-1)!]] as const) {
      const centro = this.posicoes.length / 3;
      ponto(anel, 0, 0);
      const cima = j === 0 ? aneis[0]!.c[1] > aneis[1]!.c[1] : anel.c[1] > aneis[j - 1]!.c[1];
      for (let k = 0; k < GOMOS; k++) {
        const a = base + j * GOMOS + k;
        const b = base + j * GOMOS + ((k + 1) % GOMOS);
        if (cima) this.indices.push(a, b, centro);
        else this.indices.push(b, a, centro);
      }
    }
    return this;
  }

  geometria(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.posicoes), 3));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(this.ossos, 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.pesos), 4));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
}

function moldarCorpo(a: Aparencia): [BufferGeometry, ColorRepresentation, number][] {
  const pele = new Molde();
  pele.tubo([
    { c: [0, 1.0, 0], rx: 0.135, rz: 0.095, ossos: ['quadril', 'coluna', 0.3] },
    { c: [0, 1.08, 0.002], rx: 0.13, rz: 0.09, ossos: ['quadril', 'coluna', 0.7] },
    { c: [0, 1.17, 0.004], rx: 0.14, rz: 0.095, ossos: ['coluna', 'peito', 0.4] },
    { c: [0, 1.26, 0.006], rx: 0.158, rz: 0.108, ossos: ['peito'] },
    { c: [0, 1.34, 0.004], rx: 0.176, rz: 0.115, ossos: ['peito'] },
    { c: [0, 1.4, 0], rx: 0.182, rz: 0.104, ossos: ['peito'] },
    { c: [0, 1.45, -0.008], rx: 0.15, rz: 0.08, ossos: ['peito'] },
    { c: [0, 1.485, -0.012], rx: 0.078, rz: 0.062, ossos: ['peito', 'pescoco', 0.5] },
    { c: [0, 1.52, -0.008], rx: 0.057, rz: 0.058, ossos: ['pescoco'] },
    { c: [0, 1.58, 0], rx: 0.056, rz: 0.058, ossos: ['pescoco', 'cabeca', 0.6] },
  ]);
  pele.tubo([
    { c: [0, 1.56, 0.03], rx: 0.036, rz: 0.04, ossos: ['cabeca'] },
    { c: [0, 1.585, 0.024], rx: 0.057, rz: 0.069, ossos: ['cabeca'] },
    { c: [0, 1.63, 0.014], rx: 0.069, rz: 0.086, ossos: ['cabeca'] },
    { c: [0, 1.68, 0.008], rx: 0.075, rz: 0.093, ossos: ['cabeca'] },
    { c: [0, 1.73, 0], rx: 0.076, rz: 0.095, ossos: ['cabeca'] },
    { c: [0, 1.77, -0.004], rx: 0.064, rz: 0.08, ossos: ['cabeca'] },
    { c: [0, 1.795, -0.006], rx: 0.034, rz: 0.044, ossos: ['cabeca'] },
  ]);
  // Nariz
  pele.tubo([
    { c: [0, 1.645, 0.106], rx: 0.014, rz: 0.017, ossos: ['cabeca'] },
    { c: [0, 1.67, 0.1], rx: 0.009, rz: 0.014, ossos: ['cabeca'] },
    { c: [0, 1.695, 0.093], rx: 0.006, rz: 0.008, ossos: ['cabeca'] },
  ]);
  const calca = new Molde();
  const tenis = new Molde();
  const f = a.folga;
  calca.tubo([
    { c: [0, 0.86, -0.004], rx: 0.12, rz: 0.1, ossos: ['quadril'] },
    { c: [0, 0.92, -0.006], rx: 0.158, rz: 0.118, ossos: ['quadril'] },
    { c: [0, 0.98, -0.002], rx: 0.15, rz: 0.11, ossos: ['quadril'] },
    { c: [0, 1.035, 0], rx: 0.143, rz: 0.102, ossos: ['quadril', 'coluna', 0.3] },
  ]);
  for (const [lado, s] of [['E', 1], ['D', -1]] as const) {
    const osso = (nome: string) => `${nome}_${lado}`;
    pele.tubo([
      { c: [0.13 * s, 1.445, -0.006], rx: 0.05, rz: 0.05, ossos: ['peito', osso('braco'), 0.35] },
      { c: [0.178 * s, 1.425, -0.006], rx: 0.057, rz: 0.06, ossos: ['peito', osso('braco'), 0.7] },
      { c: [0.194 * s, 1.36, -0.006], rx: 0.05, rz: 0.056, ossos: [osso('braco')] },
      { c: [0.197 * s, 1.26, -0.006], rx: 0.042, rz: 0.049, ossos: [osso('braco')] },
      { c: [0.2 * s, 1.17, -0.008], rx: 0.036, rz: 0.038, ossos: [osso('braco'), osso('antebraco'), 0.3] },
      { c: [0.201 * s, 1.12, -0.008], rx: 0.037, rz: 0.038, ossos: [osso('braco'), osso('antebraco'), 0.75] },
      { c: [0.203 * s, 1.05, -0.004], rx: 0.036, rz: 0.039, ossos: [osso('antebraco')] },
      { c: [0.208 * s, 0.93, 0.004], rx: 0.024, rz: 0.028, ossos: [osso('antebraco')] },
      { c: [0.21 * s, 0.885, 0.01], rx: 0.02, rz: 0.03, ossos: [osso('antebraco'), osso('mao'), 0.6] },
      { c: [0.211 * s, 0.84, 0.014], rx: 0.02, rz: 0.043, ossos: [osso('mao')] },
      { c: [0.208 * s, 0.77, 0.02], rx: 0.017, rz: 0.038, ossos: [osso('mao')] },
      { c: [0.202 * s, 0.715, 0.022], rx: 0.009, rz: 0.02, ossos: [osso('mao')] },
    ]);
    const barra = a.curta ? 0.27 : 0.07;
    calca.tubo([
      { c: [0.078 * s, 0.93, -0.004], rx: 0.088, rz: 0.108, ossos: ['quadril', osso('coxa'), 0.4] },
      { c: [0.09 * s, 0.84, -0.002], rx: 0.088, rz: 0.1, ossos: ['quadril', osso('coxa'), 0.85] },
      { c: [0.1 * s, 0.7, 0.002], rx: 0.074 * f, rz: 0.084 * f, ossos: [osso('coxa')] },
      { c: [0.104 * s, 0.57, 0.004], rx: 0.063 * f, rz: 0.069 * f, ossos: [osso('coxa'), osso('canela'), 0.25] },
      { c: [0.106 * s, 0.48, 0.002], rx: 0.061 * f, rz: 0.066 * f, ossos: [osso('coxa'), osso('canela'), 0.75] },
      { c: [0.108 * s, 0.36, -0.006], rx: 0.061 * f, rz: 0.068 * f, ossos: [osso('canela')] },
      { c: [0.11 * s, barra + 0.04, -0.012], rx: 0.063 * f, rz: 0.071 * f, ossos: [osso('canela')] },
      { c: [0.11 * s, barra, -0.012], rx: 0.064 * f, rz: 0.074 * f, ossos: [osso('canela')] },
    ]);
    if (a.curta) {
      pele.tubo([
        { c: [0.108 * s, 0.34, -0.014], rx: 0.047, rz: 0.053, ossos: [osso('canela')] },
        { c: [0.11 * s, 0.2, -0.016], rx: 0.037, rz: 0.041, ossos: [osso('canela')] },
        { c: [0.11 * s, 0.1, -0.018], rx: 0.032, rz: 0.036, ossos: [osso('canela')] },
      ]);
    }
    tenis.tubo([
      { c: [0.112 * s, 0, 0.032], rx: 0.049, rz: 0.142, ossos: [osso('pe')] },
      { c: [0.112 * s, 0.03, 0.034], rx: 0.051, rz: 0.146, ossos: [osso('pe')] },
      { c: [0.112 * s, 0.062, 0.022], rx: 0.045, rz: 0.118, ossos: [osso('pe')] },
      { c: [0.111 * s, 0.09, -0.008], rx: 0.041, rz: 0.072, ossos: [osso('pe')] },
      { c: [0.11 * s, a.curta ? 0.2 : 0.125, -0.018], rx: 0.045, rz: 0.053, ossos: [osso('pe'), osso('canela'), 0.6] },
    ]);
  }
  const cabelo = new Molde();
  const v = a.volumeDoCabelo;
  cabelo.tubo([
    { c: [0, 1.665, -0.03], rx: 0.071 * v, rz: 0.07 * v, ossos: ['cabeca'] },
    { c: [0, 1.7, -0.02], rx: 0.0775 * v, rz: 0.084 * v, ossos: ['cabeca'] },
    { c: [0, 1.745, -0.006], rx: 0.0775 * v, rz: 0.094 * v, ossos: ['cabeca'] },
    { c: [0, 1.782, -0.006], rx: 0.063 * v, rz: 0.08 * v, ossos: ['cabeca'] },
    { c: [0, 1.79 + 0.02 * v, -0.008], rx: 0.03 * v, rz: 0.04 * v, ossos: ['cabeca'] },
  ]);
  const partes: [BufferGeometry, ColorRepresentation, number][] = [
    [pele.geometria(), a.pele, 14],
    [calca.geometria(), a.calca, 6],
    [tenis.geometria(), a.tenis, 24],
    [cabelo.geometria(), a.cabelo, 18],
  ];
  if (a.chapeu) {
    const chapeu = new Molde().tubo([
      { c: [0, 1.748, 0], rx: 0.15, rz: 0.165, ossos: ['cabeca'] },
      { c: [0, 1.757, 0], rx: 0.156, rz: 0.171, ossos: ['cabeca'] },
      { c: [0, 1.763, 0], rx: 0.094, rz: 0.112, ossos: ['cabeca'] },
      { c: [0, 1.8, -0.002], rx: 0.09, rz: 0.108, ossos: ['cabeca'] },
      { c: [0, 1.85, -0.004], rx: 0.083, rz: 0.1, ossos: ['cabeca'] },
      { c: [0, 1.868, -0.004], rx: 0.064, rz: 0.08, ossos: ['cabeca'] },
    ]);
    partes.push([chapeu.geometria(), '#0d0d10', 12]);
  }
  return partes;
}

/** Personagem simples com o esqueleto do contrato, para quando o GLB não existe. */
export function criarBoneco(id: IdPersonagem): Group {
  const grupo = new Group();
  const ossos = NOMES.map(nome => {
    const osso = new Bone();
    osso.name = nome;
    return osso;
  });
  NOMES.forEach((nome, i) => {
    const [pai, x, y, z] = OSSOS[nome]!;
    if (!pai) {
      ossos[i]!.position.set(x, y, z);
      grupo.add(ossos[i]!);
      return;
    }
    const [, px, py, pz] = OSSOS[pai]!;
    ossos[i]!.position.set(x - px, y - py, z - pz);
    ossos[NOMES.indexOf(pai)]!.add(ossos[i]!);
  });
  grupo.updateMatrixWorld(true);
  const esqueleto = new Skeleton(ossos);
  for (const [geometria, cor, brilho] of moldarCorpo(APARENCIAS[id])) {
    const malha = new SkinnedMesh(
      geometria,
      new MeshPhongMaterial({ color: cor, shininess: brilho, specular: '#2a2a2a' }),
    );
    malha.bind(esqueleto);
    malha.castShadow = malha.receiveShadow = true;
    malha.frustumCulled = false;
    grupo.add(malha);
  }
  return grupo;
}

/** Ângulos em graus por osso; `y` sobe ou desce o quadril em metros. */
type Pose = Record<string, [number, number, number]>;
interface Quadro {
  t: number;
  pose: Pose;
  y?: number;
}

const grau = Math.PI / 180;

function clipe(nome: string, quadros: Quadro[]): AnimationClip {
  const usados = new Set(quadros.flatMap(q => Object.keys(q.pose)));
  const tempos = quadros.map(q => q.t);
  const trilhas = NOMES.filter(osso => !osso.startsWith('encaixe')).map(osso => {
    if (!usados.has(osso)) return new QuaternionKeyframeTrack(`${osso}.quaternion`, [0], [0, 0, 0, 1]);
    const valores = quadros.flatMap(q => {
      const [x, y, z] = q.pose[osso] ?? [0, 0, 0];
      return new Quaternion().setFromEuler(new Euler(x * grau, y * grau, z * grau, 'YXZ')).toArray();
    });
    return new QuaternionKeyframeTrack(`${osso}.quaternion`, tempos, valores);
  });
  const quadril = OSSOS['quadril']![2];
  const alturas = quadros.flatMap(q => [0, quadril + (q.y ?? 0), 0]);
  // O encaixe dos pés fica no chão e virado para a frente, por mais que o quadril mexa.
  const pes = quadros.flatMap(q => [0, -quadril - (q.y ?? 0), 0]);
  const reto = quadros.flatMap(q => {
    const [x, y, z] = q.pose['quadril'] ?? [0, 0, 0];
    return new Quaternion().setFromEuler(new Euler(x * grau, y * grau, z * grau, 'YXZ')).invert().toArray();
  });
  return new AnimationClip(nome, -1, [
    ...trilhas,
    new VectorKeyframeTrack('quadril.position', tempos, alturas),
    new VectorKeyframeTrack('encaixe_pes.position', tempos, pes),
    new QuaternionKeyframeTrack('encaixe_pes.quaternion', tempos, reto),
  ]);
}

const espelhar = (pose: Pose): Pose =>
  Object.fromEntries(
    Object.entries(pose).map(([osso, [x, y, z]]) => {
      const outro = osso.endsWith('_E') ? `${osso.slice(0, -1)}D` : osso.endsWith('_D') ? `${osso.slice(0, -1)}E` : osso;
      return [outro, [x, -y, -z]];
    }),
  );

const vaivem = (nome: string, meio: number, a: Pose, b: Pose, ya = 0, yb = ya) =>
  clipe(nome, [
    { t: 0, pose: a, y: ya },
    { t: meio, pose: b, y: yb },
    { t: meio * 2, pose: a, y: ya },
  ]);

/**
 * Na prancha o personagem viaja para +Z com o corpo de lado: pé esquerdo na frente e peito para a
 * direita. A prancha vai presa em `encaixe_pes`, com o comprimento no eixo Z e o topo em Y = 0.
 */
const PRANCHA: Pose = {
  quadril: [0, -90, 0],
  coluna: [16, 10, 0],
  peito: [10, 22, 0],
  pescoco: [0, 18, 0],
  cabeca: [-14, 38, 0],
  braco_E: [-18, 0, 52],
  braco_D: [6, 0, -58],
  antebraco_E: [-28, 0, 0],
  antebraco_D: [-34, 0, 0],
  coxa_E: [-46, 0, 20],
  coxa_D: [-42, 0, -20],
  canela_E: [62, 0, -4],
  canela_D: [60, 0, 4],
  pe_E: [-18, 0, -14],
  pe_D: [-18, 0, 14],
};
const naPrancha = (mudar: Pose): Pose => ({ ...PRANCHA, ...mudar });

const passada = (k: number): Pose => ({
  coluna: [6 * k, 0, 0],
  peito: [4 * k, 12, 0],
  cabeca: [-6 * k, -8, 0],
  braco_E: [-48 * k, 0, 8],
  braco_D: [44 * k, 0, -8],
  antebraco_E: [-78 * k, 0, 0],
  antebraco_D: [-62 * k, 0, 0],
  coxa_E: [34 * k, 0, 0],
  coxa_D: [-58 * k, 0, 0],
  canela_E: [40 * k, 0, 0],
  canela_D: [52 * k, 0, 0],
  pe_E: [24 * k, 0, 0],
});
const correr = (nome: string, tempo: number, k: number, velocidade: number) => {
  const a = passada(k);
  const meio: Pose = { ...a, coxa_E: [-12, 0, 0], canela_E: [92 * k, 0, 0], coxa_D: [2, 0, 0], canela_D: [12, 0, 0] };
  const pronto = clipe(nome, [
    { t: 0, pose: a, y: 0.02 },
    { t: tempo * 0.25, pose: meio, y: -0.03 },
    { t: tempo * 0.5, pose: espelhar(a), y: 0.02 },
    { t: tempo * 0.75, pose: espelhar(meio), y: -0.03 },
    { t: tempo, pose: a, y: 0.02 },
  ]);
  pronto.userData = { repete: true, velocidade };
  return pronto;
};

let clipes: AnimationClip[] | null = null;

/** Animações simples com os nomes do contrato. As que faltam caem em `parado`. */
export function animacoesDoBoneco(): AnimationClip[] {
  if (clipes) return clipes;
  const solto: Pose = { braco_E: [4, 0, 9], braco_D: [4, 0, -9], antebraco_E: [-14, 0, 0], antebraco_D: [-14, 0, 0] };
  const guitarra: Pose = {
    coluna: [-6, 0, 0],
    peito: [4, 8, 0],
    cabeca: [16, 14, 0],
    braco_E: [-34, 0, 38],
    antebraco_E: [-98, 0, 0],
    braco_D: [6, 0, -22],
    antebraco_D: [-74, 42, 0],
    coxa_E: [-8, 0, 9],
    coxa_D: [2, 0, -9],
    canela_E: [12, 0, -6],
    pe_D: [0, 0, 8],
  };
  const cair: Pose = {
    coluna: [-14, 0, 0],
    peito: [-12, 0, 0],
    cabeca: [-22, 0, 0],
    braco_E: [-40, 0, 112],
    braco_D: [-40, 0, -112],
    antebraco_E: [-26, 0, 0],
    antebraco_D: [-26, 0, 0],
    coxa_E: [-14, 0, 24],
    coxa_D: [-22, 0, -24],
    canela_E: [44, 0, 0],
    canela_D: [58, 0, 0],
  };
  const bateria: Pose = {
    coluna: [8, 0, 0],
    cabeca: [6, 10, 0],
    braco_E: [-46, 0, 22],
    braco_D: [-86, 0, -26],
    antebraco_E: [-62, 0, 0],
    antebraco_D: [-88, 0, 0],
    coxa_E: [-4, 0, 9],
    coxa_D: [-4, 0, -9],
  };
  const canto: Pose = {
    coluna: [-8, 10, 6],
    peito: [-8, 12, 4],
    cabeca: [-12, 10, 0],
    braco_E: [-128, 0, 30],
    antebraco_E: [-48, 0, 0],
    braco_D: [10, 0, -44],
    antebraco_D: [-52, 0, 0],
    coxa_E: [-34, 0, 12],
    canela_E: [44, 0, 0],
    coxa_D: [6, 0, -12],
  };
  clipes = [
    vaivem('parado', 1.3, solto, { ...solto, peito: [-3, 0, 0], braco_E: [5, 0, 11], braco_D: [5, 0, -11] }, 0, -0.004),
    vaivem('olhar_em_volta', 1.2, { ...solto, cabeca: [0, 50, 0] }, { ...solto, cabeca: [0, -50, 0] }),
    correr('andar', 1.1, 0.45, 1.05),
    correr('correr', 0.68, 0.9, 6.2),
    correr('correr_rapido', 0.54, 1.12, 9.3),
    vaivem('pular', 0.3, { ...passada(0.7), braco_E: [-120, 0, 20], braco_D: [-100, 0, -20] }, passada(0.8)),
    vaivem('ar', 0.4, cair, { ...cair, coxa_E: [-30, 0, 18] }),
    vaivem('queda_livre', 0.35, cair, { ...cair, braco_E: [-70, 0, 98], braco_D: [-60, 0, -98], canela_E: [66, 0, 0] }),
    vaivem('prancha_base', 0.8, PRANCHA, naPrancha({ braco_E: [-16, 0, 56], braco_D: [8, 0, -54] }), -0.15, -0.165),
    vaivem(
      'prancha_esquerda',
      0.6,
      naPrancha({ coluna: [-10, 8, 0], peito: [-8, 26, 0], braco_E: [-34, 0, 72], braco_D: [-20, 0, -66], coxa_E: [-54, 0, 20], coxa_D: [-54, 0, -20], canela_E: [66, 0, 0], canela_D: [66, 0, 0] }),
      naPrancha({ coluna: [-12, 8, 0], peito: [-8, 26, 0], braco_E: [-36, 0, 76], braco_D: [-22, 0, -62], coxa_E: [-55, 0, 20], coxa_D: [-55, 0, -20], canela_E: [68, 0, 0], canela_D: [68, 0, 0] }),
      -0.21,
    ),
    vaivem(
      'prancha_direita',
      0.6,
      naPrancha({ coluna: [34, 6, 0], peito: [20, 18, 0], braco_E: [-30, 0, 38], braco_D: [-48, 0, -26], coxa_E: [-62, 0, 20], coxa_D: [-60, 0, -20], canela_E: [80, 0, 0], canela_D: [78, 0, 0] }),
      naPrancha({ coluna: [36, 6, 0], peito: [20, 18, 0], braco_E: [-34, 0, 40], braco_D: [-52, 0, -24], coxa_E: [-63, 0, 20], coxa_D: [-61, 0, -20], canela_E: [82, 0, 0], canela_D: [80, 0, 0] }),
      -0.24,
    ),
    vaivem(
      'prancha_agachar',
      0.5,
      naPrancha({ coluna: [38, 4, 0], peito: [26, 14, 0], cabeca: [-40, 34, 0], braco_E: [-46, 0, 30], braco_D: [-30, 0, -34], coxa_E: [-96, 0, 24], coxa_D: [-92, 0, -24], canela_E: [118, 0, 0], canela_D: [114, 0, 0], pe_E: [-24, 0, -16], pe_D: [-24, 0, 16] }),
      naPrancha({ coluna: [40, 4, 0], peito: [26, 14, 0], cabeca: [-42, 34, 0], braco_E: [-48, 0, 32], braco_D: [-32, 0, -34], coxa_E: [-97, 0, 24], coxa_D: [-93, 0, -24], canela_E: [119, 0, 0], canela_D: [115, 0, 0], pe_E: [-24, 0, -16], pe_D: [-24, 0, 16] }),
      -0.42,
    ),
    vaivem(
      'prancha_ar',
      0.45,
      naPrancha({ coluna: [4, 0, 0], peito: [-6, 8, 0], braco_E: [-50, 0, 118], braco_D: [-20, 0, -112], antebraco_E: [-24, 0, 0], antebraco_D: [-30, 0, 0], coxa_E: [-56, 0, 22], coxa_D: [-70, 0, -18], canela_E: [68, 0, 0], canela_D: [92, 0, 0] }),
      naPrancha({ coluna: [6, 0, 0], peito: [-6, 10, 0], braco_E: [-44, 0, 126], braco_D: [-26, 0, -102], antebraco_E: [-24, 0, 0], antebraco_D: [-30, 0, 0], coxa_E: [-60, 0, 22], coxa_D: [-66, 0, -18], canela_E: [72, 0, 0], canela_D: [88, 0, 0] }),
      -0.22,
    ),
    vaivem(
      'prancha_giro',
      0.4,
      naPrancha({ coluna: [10, 26, 0], peito: [6, 34, 0], cabeca: [-6, 44, 0], braco_E: [-30, 0, 84], braco_D: [-76, 0, -40], antebraco_D: [-70, 0, 0] }),
      naPrancha({ coluna: [12, 28, 0], peito: [6, 34, 0], cabeca: [-6, 44, 0], braco_E: [-34, 0, 90], braco_D: [-80, 0, -40], antebraco_D: [-74, 0, 0] }),
      -0.2,
    ),
    vaivem(
      'prancha_pegada',
      0.5,
      naPrancha({ coluna: [44, -8, -12], peito: [34, -10, -10], cabeca: [-36, 30, 0], braco_D: [-34, 0, -10], antebraco_D: [-12, 0, 0], braco_E: [30, 0, 128], antebraco_E: [-10, 0, 0], coxa_E: [-102, 0, 20], coxa_D: [-108, 0, -22], canela_E: [112, 0, 0], canela_D: [120, 0, 0] }),
      naPrancha({ coluna: [46, -8, -12], peito: [34, -10, -10], cabeca: [-36, 30, 0], braco_D: [-34, 0, -10], antebraco_D: [-12, 0, 0], braco_E: [34, 0, 136], antebraco_E: [-10, 0, 0], coxa_E: [-103, 0, 20], coxa_D: [-109, 0, -22], canela_E: [113, 0, 0], canela_D: [121, 0, 0] }),
      -0.4,
    ),
    vaivem('rolar', 0.25, { ...cair, coluna: [40, 0, 0], coxa_E: [-90, 0, 10], canela_E: [100, 0, 0] }, { ...cair, coluna: [50, 20, 0], coxa_D: [-100, 0, -10], canela_D: [100, 0, 0] }, -0.35),
    vaivem('caido', 0.8, { coluna: [10, 0, 0], coxa_E: [-30, 0, 16], canela_E: [50, 0, 0], braco_E: [-60, 0, 60], braco_D: [-40, 0, -70] }, { coluna: [12, 0, 0], coxa_E: [-30, 0, 16], canela_E: [52, 0, 0], braco_E: [-60, 0, 62], braco_D: [-40, 0, -72] }, -0.8),
    vaivem('vitoria', 0.35, { ...solto, braco_E: [-10, 0, 158], braco_D: [-10, 0, -158], cabeca: [-14, 0, 0] }, { ...solto, braco_E: [-30, 0, 150], braco_D: [-30, 0, -150], cabeca: [-20, 0, 0], coxa_E: [-20, 0, 0], canela_E: [34, 0, 0] }, 0, 0.03),
    vaivem('tocar_guitarra', 0.28, guitarra, { ...guitarra, antebraco_D: [-88, 30, 0], cabeca: [24, 14, 0], coluna: [-2, 0, 0] }, 0, -0.02),
    vaivem('tocar_baixo', 0.32, { ...guitarra, coluna: [14, 0, 0], cabeca: [4, -18, 0], coxa_E: [-38, 0, 16], canela_E: [52, 0, 0], coxa_D: [-34, 0, -16], canela_D: [50, 0, 0], pe_E: [-14, 0, 0], pe_D: [-14, 0, 0] }, { ...guitarra, coluna: [22, 0, 0], cabeca: [14, 18, 0], antebraco_D: [-88, 30, 0], coxa_E: [-46, 0, 16], canela_E: [66, 0, 0], coxa_D: [-42, 0, -16], canela_D: [64, 0, 0], pe_E: [-20, 0, 0], pe_D: [-20, 0, 0] }, -0.1, -0.16),
    vaivem('tocar_bateria', 0.22, bateria, { ...bateria, braco_E: [-86, 0, 26], antebraco_E: [-88, 0, 0], braco_D: [-46, 0, -22], antebraco_D: [-62, 0, 0], cabeca: [14, -8, 0] }, 0, -0.01),
    vaivem('girar_baquetas', 0.32, { braco_E: [-20, 0, 60], antebraco_E: [-90, 0, 0], braco_D: [-20, 0, -40], antebraco_D: [-50, 0, 0] }, { braco_E: [-20, 0, 40], antebraco_E: [-50, 0, 0], braco_D: [-20, 0, -60], antebraco_D: [-90, 0, 0] }, 0, -0.02),
    vaivem('cantar', 0.42, canto, { ...canto, coluna: [6, -10, -4], cabeca: [4, -12, 0], braco_E: [-96, 0, 56], braco_D: [-40, 0, -52], coxa_E: [-10, 0, 12], canela_E: [14, 0, 0] }, 0, -0.02),
  ];
  return clipes;
}
