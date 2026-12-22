import { AnimationClip, Euler, type KeyframeTrack, type Object3D, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';

type Direcao = readonly [x: number, y: number, z: number];

/** Para onde aponta cada trecho do braço, nos eixos do corpo: X é a esquerda da pessoa, Y para cima, Z para a frente. */
interface Braco {
  braco: Direcao;
  antebraco: Direcao;
  mao: Direcao;
}

/** Um instante da pose. `tronco` em graus: tomba para a frente, vira para a esquerda, tomba para a direita. */
interface Instante {
  E: Braco;
  D: Braco;
  tronco?: Direcao;
}

const espelhar = ({ braco, antebraco, mao }: Braco): Braco => {
  const v = ([x, y, z]: Direcao): Direcao => [-x, y, z];
  return { braco: v(braco), antebraco: v(antebraco), mao: v(mao) };
};

const ALTO: Braco = { braco: [0.42, -0.66, 0.5], antebraco: [-0.42, 0.82, 0.4], mao: [-0.75, 0.15, 0.1] };
const BAIXO: Braco = { braco: [0.5, -0.8, 0.12], antebraco: [-0.3, 0.6, 0.74], mao: [-0.7, -0.1, 0.3] };
const SOLTO: Braco = { braco: [0.2, -0.97, 0.02], antebraco: [0.1, -0.97, 0.2], mao: [0.02, -0.98, 0.15] };
const CINTURA: Braco = { braco: [0.66, -0.7, -0.26], antebraco: [-0.72, -0.4, 0.55], mao: [-0.5, -0.75, 0.2] };
const ABERTO: Braco = { braco: [0.86, 0.12, 0.42], antebraco: [0.62, 0.48, 0.6], mao: [0.5, 0.2, 0.8] };
const VARRENDO: Braco = { braco: [0.7, -0.55, 0.45], antebraco: [-0.25, -0.2, 0.95], mao: [-0.6, 0.1, 0.75] };

/** Poses que os clipes comuns não têm, para a gente da rua. */
const POSES: Readonly<Record<string, readonly Instante[]>> = {
  // Punhos erguidos, fechando a passagem.
  guarda: [
    { E: ALTO, D: espelhar(BAIXO), tronco: [9, 10, 0] },
    { E: BAIXO, D: espelhar(ALTO), tronco: [12, -10, 0] },
    { E: ALTO, D: espelhar(BAIXO), tronco: [7, 12, 0] },
    { E: BAIXO, D: espelhar(ALTO), tronco: [12, -8, 0] },
  ],
  cintura: [
    { E: CINTURA, D: espelhar(SOLTO), tronco: [0, 4, 3] },
    { E: CINTURA, D: espelhar(SOLTO), tronco: [1, 7, 4] },
  ],
  dancar: [
    { E: ABERTO, D: espelhar(VARRENDO), tronco: [16, 14, -10] },
    { E: VARRENDO, D: espelhar(ABERTO), tronco: [22, -14, 10] },
  ],
};

/** Monta as poses acima em clipes, por cima do `parado`. `objeto` é qualquer pessoa: o esqueleto é o mesmo em todas. */
export function criarPoses(objeto: Object3D, parado: AnimationClip): AnimationClip[] {
  const repouso = (osso: string, filho: string) => {
    const f = objeto.getObjectByName(osso)?.getObjectByName(filho);
    return f ? f.position.clone().normalize() : null;
  };
  const eixos = new Map<string, Vector3>();
  for (const lado of ['E', 'D']) {
    const [braco, antebraco] = [repouso(`braco_${lado}`, `antebraco_${lado}`), repouso(`antebraco_${lado}`, `mao_${lado}`)];
    if (!braco || !antebraco) return [];
    eixos.set(`braco_${lado}`, braco).set(`antebraco_${lado}`, antebraco).set(`mao_${lado}`, antebraco);
  }
  return Object.entries(POSES).map(([nome, instantes]) => {
    const tempos = [...instantes, null].map((_, i) => (i * parado.duration) / instantes.length);
    const valores = new Map<string, number[]>();
    const guardar = (osso: string, q: Quaternion) => {
      let lista = valores.get(osso);
      if (!lista) valores.set(osso, (lista = []));
      lista.push(q.x, q.y, q.z, q.w);
    };
    for (const instante of [...instantes, instantes[0]!]) {
      for (const lado of ['E', 'D'] as const) {
        // Cada osso gira dentro do anterior: a direção pedida é levada para os eixos dele.
        const dentro = new Quaternion();
        for (const parte of ['braco', 'antebraco', 'mao'] as const) {
          const alvo = new Vector3(...instante[lado][parte]).normalize().applyQuaternion(dentro.clone().invert());
          const giro = new Quaternion().setFromUnitVectors(eixos.get(`${parte}_${lado}`)!, alvo);
          guardar(`${parte}_${lado}`, giro);
          dentro.multiply(giro);
        }
      }
      const [x, y, z] = (instante.tronco ?? [0, 0, 0]).map(g => (g * Math.PI) / 180) as [number, number, number];
      guardar('coluna', new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ')));
    }
    const trocadas = new Set([...valores.keys()].map(o => `${o}.quaternion`));
    const trilhas: KeyframeTrack[] = parado.tracks.filter(t => !trocadas.has(t.name));
    for (const [osso, v] of valores) trilhas.push(new QuaternionKeyframeTrack(`${osso}.quaternion`, tempos, v));
    const clipe = new AnimationClip(nome, parado.duration, trilhas);
    clipe.userData = { repete: true };
    return clipe;
  });
}
