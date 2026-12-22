import { Euler, type Object3D, Quaternion, Vector3 } from 'three';
import type { Personagem } from '../../motor/personagem';
import { alcancar } from '../floresta/membros';

/**
 * Giro de cada osso em graus, nos eixos do personagem: X tomba para a frente, Y vira para a esquerda, Z
 * tomba para a direita. No repouso os braços ficam a 45° do corpo. `quadril` só gira.
 */
export type Pose = Readonly<Record<string, readonly [number, number, number]>>;

/** Troca esquerda e direita. */
export function espelho(p: Pose): Pose {
  return Object.fromEntries(Object.entries(p).map(([n, [x, y, z]]) => [n.endsWith('_E') ? n.replace(/_E$/, '_D') : n.replace(/_D$/, '_E'), [x, -y, -z] as const]));
}

const lista: { osso: Object3D; giro: Quaternion; lugar: Vector3 }[] = [];
/** Devolve os ossos como o animador os deixou: ele não reescreve os que estão parados no clipe. */
export function desfazer(): void {
  for (const { osso, giro, lugar } of lista.reverse()) {
    osso.quaternion.copy(giro);
    osso.position.copy(lugar);
  }
  lista.length = 0;
}
export function guardar(osso: Object3D | null): Object3D | null {
  if (osso) lista.push({ osso, giro: osso.quaternion.clone(), lugar: osso.position.clone() });
  return osso;
}

const e = new Euler();
const alvo = new Quaternion();
const outro = new Quaternion();
/** Leva os ossos até a mistura de `a` e `b` (`k` de 0 a 1), por cima da animação, com o peso dado. */
export function vestir(p: Personagem, a: Pose, b: Pose = a, k = 0, peso = 1): void {
  if (peso <= 0.001) return;
  const ler = (pose: Pose, nome: string, q: Quaternion) => {
    const [x, y, z] = pose[nome] ?? [0, 0, 0];
    return q.setFromEuler(e.set((x * Math.PI) / 180, (y * Math.PI) / 180, (z * Math.PI) / 180, 'YXZ'));
  };
  for (const nome of a === b ? Object.keys(a) : new Set([...Object.keys(a), ...Object.keys(b)])) {
    const osso = guardar(p.osso(nome));
    if (!osso) continue;
    ler(a, nome, alvo);
    if (k > 0 && a !== b) alvo.slerp(ler(b, nome, outro), k);
    osso.quaternion.slerp(alvo, peso);
  }
}

const v = new Vector3();
const w = new Vector3();
/** Leva a palma até `lugar`, no mundo. `quanto` de 0 (onde o braço já estava) a 1. */
export function levarMao(p: Personagem, lado: 'E' | 'D', lugar: Vector3, quanto = 1, polo = v.set(0, -1, 0)): void {
  if (quanto <= 0.01) return;
  const [braco, antebraco, mao] = [`braco_${lado}`, `antebraco_${lado}`, `mao_${lado}`].map(n => guardar(p.osso(n)));
  if (!braco || !antebraco || !mao) return;
  p.raiz.updateWorldMatrix(true, true);
  mao.getWorldPosition(w).lerp(lugar, quanto);
  alcancar(braco, antebraco, mao, w.clone(), polo.clone());
}

/** Dobra a perna para o tornozelo ficar em `lugar`, no mundo, com o joelho para `polo`. */
export function firmarPe(p: Personagem, lado: 'E' | 'D', lugar: Vector3, polo: Vector3): void {
  const [coxa, canela, pe] = [`coxa_${lado}`, `canela_${lado}`, `pe_${lado}`].map(n => guardar(p.osso(n)));
  if (!coxa || !canela || !pe) return;
  p.raiz.updateWorldMatrix(true, true);
  alcancar(coxa, canela, pe, lugar, polo);
  // A sola fica no chão, com a ponta virada para onde o joelho aponta.
  pe.parent!.getWorldQuaternion(outro).invert();
  pe.quaternion.copy(outro).multiply(alvo.setFromAxisAngle(v.set(0, 1, 0), Math.atan2(polo.x, polo.z)));
}

/** Queda: vistas de cima, de peito para a câmera e com os pés para o fundo. */
export const QUEDAS: readonly Pose[] = [
  // Braços para o alto, um joelho dobrado.
  {
    coluna: [-10, 0, 4], peito: [-12, 8, 0], pescoco: [10, 0, 0], cabeca: [18, 12, 0],
    braco_E: [-18, 0, 112], antebraco_E: [-30, 0, 18], mao_E: [-20, 0, 0], braco_D: [-10, 0, -96], antebraco_D: [-42, 0, -26], mao_D: [-20, 0, 0],
    coxa_E: [-34, 0, 10], canela_E: [62, 0, 0], pe_E: [34, 0, 0], coxa_D: [8, 0, -9], canela_D: [16, 0, 0], pe_D: [40, 0, 0],
  },
  // Torcido, um braço à frente e outro atrás, pernas abertas em tesoura.
  {
    coluna: [6, 22, 6], peito: [4, 26, 8], pescoco: [4, -14, 0], cabeca: [12, -24, 0],
    braco_E: [38, 0, 42], antebraco_E: [-24, 0, 10], braco_D: [-58, 0, -22], antebraco_D: [-26, 0, -14],
    coxa_E: [-52, 0, 14], canela_E: [38, 0, 0], pe_E: [30, 0, 0], coxa_D: [30, 0, -14], canela_D: [30, 0, 0], pe_D: [42, 0, 0],
  },
  // Aberto, braços em asa e um pé mais alto que o outro.
  {
    coluna: [-8, -12, -8], peito: [-10, -10, -4], pescoco: [12, 0, 0], cabeca: [14, 10, 4],
    braco_E: [6, 0, 54], antebraco_E: [-34, 0, 22], braco_D: [10, 0, -34], antebraco_D: [-18, 0, -36],
    coxa_E: [-8, 0, 26], canela_E: [22, 0, 0], pe_E: [38, 0, 0], coxa_D: [-46, 0, -20], canela_D: [74, 0, 0], pe_D: [30, 0, 0],
  },
  // De lado, encolhendo uma perna e jogando o outro braço para cima.
  {
    coluna: [12, -24, 0], peito: [6, -22, -8], pescoco: [0, 16, 0], cabeca: [8, 22, 0],
    braco_E: [-64, 0, 26], antebraco_E: [-40, 0, 8], braco_D: [-6, 0, -118], antebraco_D: [-22, 0, -20],
    coxa_E: [22, 0, 10], canela_E: [26, 0, 0], pe_E: [42, 0, 0], coxa_D: [-66, 0, -10], canela_D: [58, 0, 0], pe_D: [28, 0, 0],
  },
];
/** Corpo em flecha, para o mergulho. */
export const FLECHA: Pose = {
  coluna: [0, 0, 0], peito: [-4, 0, 0], pescoco: [6, 0, 0], cabeca: [14, 0, 0],
  braco_E: [10, 0, -34], antebraco_E: [-8, 0, 0], braco_D: [10, 0, 34], antebraco_D: [-8, 0, 0],
  coxa_E: [-2, 0, -3], canela_E: [6, 0, 0], pe_E: [46, 0, 0], coxa_D: [3, 0, 3], canela_D: [8, 0, 0], pe_D: [46, 0, 0],
};
/** Estrela-do-mar, para frear. */
export const ESTRELA: Pose = {
  coluna: [-14, 0, 0], peito: [-14, 0, 0], pescoco: [14, 0, 0], cabeca: [16, 0, 0],
  braco_E: [14, 0, 62], antebraco_E: [-16, 0, 14], braco_D: [14, 0, -62], antebraco_D: [-16, 0, -14],
  coxa_E: [-14, 0, 36], canela_E: [30, 0, 0], pe_E: [24, 0, 0], coxa_D: [-14, 0, -36], canela_D: [30, 0, 0], pe_D: [24, 0, 0],
};
