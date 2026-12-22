import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { montarFase } from './taxa';

/** Quantos segundos dura a abertura de cada fase em que a câmera anda com o tempo. */
const ABERTURAS = { flores: 3.1, carro: 5.2, calcada: 3.4, estudio: 3, ponte: 2.7 };
const HZ = 240;

/**
 * Quanto a câmera andou em volta do jogador e virou em cada quadro da abertura, em metros. O giro conta como um
 * ponto a 12 m. Sem descontar o jogador, o passo de uma queda a 40 m/s esconderia o da câmera.
 */
async function andar(id: string, segundos: number): Promise<number[]> {
  const { laco, camera, personagem, encerrar } = await montarFase(id, 3, () => ({}));
  camera.intensidade = 0;
  const onde = new Vector3();
  const giro = new Quaternion();
  const passos: number[] = [];
  for (let quadro = 0; quadro < segundos * HZ; quadro++) {
    laco.quadro(1 / HZ);
    const { quaternion } = camera.three;
    const agora = camera.three.position.clone().sub(personagem.raiz.position);
    if (quadro) passos.push(agora.distanceTo(onde) + 12 * quaternion.angleTo(giro));
    onde.copy(agora);
    giro.copy(quaternion);
  }
  encerrar();
  return passos;
}

/** Quadros que andam mais de 50% diferente dos oito vizinhos, fora dos cortes. */
function trancos(passos: number[]): number {
  let total = 0;
  for (let i = 4; i < passos.length - 4; i++) {
    const janela = passos.slice(i - 4, i + 5);
    // Um salto de mais de um metro é troca de plano.
    if (janela.some(d => d > 1.2)) continue;
    const vizinhos = janela.filter((_, k) => k !== 4).sort((a, b) => a - b);
    const tipico = vizinhos[3]!;
    if (Math.abs(passos[i]! - tipico) > Math.max(tipico * 0.5, 0.004)) total++;
  }
  return total;
}

describe('câmera de abertura num monitor de 240 Hz', () => {
  it.each(Object.entries(ABERTURAS))('a da fase %s anda em todo quadro, sem tranco', async (id, segundos) => {
    expect(trancos(await andar(id, segundos))).toBeLessThanOrEqual(10);
  }, 60_000);
});
