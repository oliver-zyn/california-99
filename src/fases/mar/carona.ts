import { Quaternion, Vector3 } from 'three';
import type { Personagem } from '../../motor/personagem';
import { guardar, type Pose, vestir } from '../centro/poses';
import { fecharDedos, giroDoPunho, segurar, type Dedos } from '../floresta/gente';

/** Quadril de quem vai montado, no espaço do tubarão: em cima do lombo, logo atrás da barbatana. `x` é para o lado da câmera. */
export const GARUPA = { x: 0.06, y: 0.43, z: -1.4 };

/** Deitado sobre o lombo, peito erguido, uma perna de cada lado do rabo. `lado` é o da câmera: +1 é a esquerda dele. */
const corpo = (lado: number, onda: number, outra: number): Pose => ({
  quadril: [62 + onda, 0, 0], coluna: [-10, 0, 0], peito: [-12 - onda, 0, 0],
  pescoco: [-10, 10 * lado, -21 * lado], cabeca: [-14, 8 * lado, -10 * lado],
  ombro_E: [0, -22, 30], ombro_D: [0, 22, -30],
  coxa_E: [2 + outra * 3, 0, 27], canela_E: [26 - outra * 5, 0, 0], pe_E: [46, 0, 0],
  coxa_D: [-5 - outra * 3, 0, -27], canela_D: [36 + outra * 5, 0, 0], pe_D: [46, 0, 0],
});

/** Ponto da borda da frente da barbatana na altura `y`, e a direção em que ela sobe, no espaço do tubarão. */
export function bordaDaBarbatana(y: number): { z: number; sobe: Vector3 } {
  // As alturas e as bordas de `nadadeiras`, em `blender/mar/tubarao.py`.
  const pontos = [[0.75, -0.3], [1, -0.54], [1.22, -0.76], [1.4, -0.98]] as const;
  let i = 0;
  while (i + 2 < pontos.length && pontos[i + 1]![0] < y) i++;
  const [a, b] = [pontos[i]!, pontos[i + 1]!];
  return { z: a[1] + ((y - a[0]) / (b[0] - a[0])) * (b[1] - a[1]), sobe: new Vector3(0, b[0] - a[0], b[1] - a[1]).normalize() };
}

/** Altura de cada mão na borda: uma acima da outra, para os dedos não se cruzarem. */
export const ALTURAS = { E: 1.03, D: 1.16 };
/** A palma cobre a borda por fora: metros para o outro lado da barbatana, metros à frente dela, e quanto a mão se inclina sobre a face. */
const PEGA = { passa: 0.065, folga: 0.002, inclina: 0.3 };
const DEDOS: Dedos = [55, 30, 40, 10];
const giro = new Quaternion();
const lugar = new Vector3();
const polo = new Vector3();

/**
 * Agarra a barbatana: um braço passa por cada lado dela e as mãos se fecham na borda da frente. Chame depois de
 * `personagem.atualizar`, com `personagem.raiz` já no lugar. `quanto` vai de 0 (a animação) a 1.
 */
export function agarrarBarbatana(p: Personagem, onde: Vector3, giroDoTubarao: Quaternion, lado: number, tempo: number, quanto: number): void {
  if (quanto <= 0.001) return;
  vestir(p, corpo(lado, Math.sin(tempo * 3.4) * 2, Math.sin(tempo * 7)), undefined, 0, quanto);
  p.raiz.updateWorldMatrix(true, true);
  for (const [mao, s] of [['E', 1], ['D', -1]] as const) {
    for (const osso of ['braco', 'antebraco', 'mao', 'falange', 'ponta', 'polegar']) guardar(p.osso(`${osso}_${mao}`));
    const { z, sobe } = bordaDaBarbatana(ALTURAS[mao]);
    const punho = giroDoPunho({ lugar, polegar: sobe, dedos: new Vector3(-s * Math.cos(PEGA.inclina), 0, 0).addScaledVector(new Vector3(0, sobe.z, -sobe.y), -Math.sin(PEGA.inclina)) });
    lugar.set(-s * PEGA.passa, ALTURAS[mao] + 0.012, z + PEGA.folga).applyQuaternion(giroDoTubarao).add(onde);
    if (quanto < 1) lugar.lerp(p.posicaoDoOsso(`encaixe_mao_${mao}`), 1 - quanto);
    polo.set(s * 1, -0.5, -0.3).applyQuaternion(giroDoTubarao);
    segurar(p, mao, lugar, giro.copy(giroDoTubarao).multiply(punho), polo);
    const [a, b, c, d] = DEDOS;
    fecharDedos(p, mao, [a * quanto, b * quanto, c * quanto, d * quanto]);
  }
}
