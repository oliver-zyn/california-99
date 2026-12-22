import { type Object3D, Quaternion, Vector3 } from 'three';
import type { Personagem } from '../../motor/personagem';
import { desfazer, guardar, levarMao } from '../centro/poses';

/** Onde as palmas ficam, em metros a partir dos pés de quem tem 1,80 m: X é a esquerda dele, Z a frente. */
interface Pose {
  /** Clipe que mexe no resto do corpo. */
  clipe: string;
  E: readonly [number, number, number];
  D: readonly [number, number, number];
  /** Para onde os cotovelos apontam, do lado esquerdo. */
  cotovelo?: readonly [number, number, number];
  /** Graus que o tronco inclina para a frente. */
  tronco?: number;
}

export const POSES: Readonly<Record<string, Pose>> = {
  cruzado: { clipe: 'parado', E: [-0.13, 1.2, 0.25], D: [0.14, 1.26, 0.21], cotovelo: [0.8, -1, 0.35] },
  claquete: { clipe: 'parado', E: [0.12, 1.3, 0.56], D: [-0.12, 1.3, 0.56], cotovelo: [0.7, -1, 0], tronco: 12 },
  filma: { clipe: 'parado', E: [0.12, 1.42, 0.42], D: [-0.14, 1.2, 0.46], cotovelo: [1, -0.6, 0], tronco: 14 },
  aponta: { clipe: 'parado', E: [0.27, 1.02, 0.08], D: [-0.2, 1.5, 0.66], cotovelo: [1, -0.2, -0.6] },
  prancheta: { clipe: 'parado', E: [0.1, 1.12, 0.34], D: [-0.08, 1.2, 0.36], cotovelo: [0.8, -1, 0], tronco: 5 },
  sentido: { clipe: 'parado', E: [0.27, 1.02, 0.1], D: [-0.27, 1.02, 0.1], cotovelo: [1, 0, -0.5] },
  sentado: { clipe: 'dirigir', E: [0.17, 0.72, 0.4], D: [-0.17, 0.72, 0.4], cotovelo: [1, -0.6, -0.3] },
};

const FRENTE = new Vector3(1, 0, 0);
const v = new Vector3();
const w = new Vector3();

/** Pose dos braços, achada uma vez e posta de novo a cada quadro por cima do clipe. */
export class Postura {
  readonly #giros: { osso: Object3D; giro: Quaternion }[] = [];

  constructor(
    corpo: Personagem,
    pose: Pose,
  ) {
    const { raiz } = corpo;
    corpo.atualizar(0);
    if (pose.tronco) {
      guardar(corpo.osso('coluna'));
      corpo.girarOsso('coluna', FRENTE, (pose.tronco * Math.PI) / 180);
    }
    for (const lado of ['E', 'D'] as const) {
      const [x, y, z] = pose[lado];
      const [a, b, c] = pose.cotovelo ?? [0.5, -1, 0];
      raiz.updateWorldMatrix(true, true);
      levarMao(corpo, lado, raiz.localToWorld(v.set(x, y, z)), 1, w.set(lado === 'E' ? a : -a, b, c));
    }
    for (const nome of ['coluna', 'braco_E', 'antebraco_E', 'mao_E', 'braco_D', 'antebraco_D', 'mao_D']) {
      const osso = corpo.osso(nome);
      if (osso && (nome !== 'coluna' || pose.tronco)) this.#giros.push({ osso, giro: osso.quaternion.clone() });
    }
    desfazer();
  }

  /** Depois de `atualizar`. */
  vestir(): void {
    for (const { osso, giro } of this.#giros) osso.quaternion.copy(giro);
  }
}
