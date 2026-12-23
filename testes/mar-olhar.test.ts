import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OLHAR_NA_ONDA, OLHAR_NO_NADO } from '../src/fases/mar/camera';
import { BAIA, FIM } from '../src/fases/mar/fundo';
import { filmar, GRAU } from './apoio-camera';
import { espiarMar } from './mar-apoio';

afterEach(() => vi.restoreAllMocks());

describe('olhar do jogador no mar', () => {
  it.each([1, -1])('com o olhar no limite, do lado %i, apertar direita leva para a direita da tela', async lado => {
    const mar = espiarMar();
    const [direita, aqui, antes] = [new Vector3(), new Vector3(), new Vector3()];
    const olhou = { nado: 0, surfe: 0 };
    const medidos = { nado: 0, surfe: 0 };
    let vd = 0;
    let quadro = 0;
    // Um segundo para cada lado, só onde há água dos dois.
    const vai = () => (Math.floor(quadro / 50) % 2 ? 1 : -1);
    await filmar('mar', 3, ({ camera, olhar, controles: { atual } }) => {
      quadro++;
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      if (atual === 'nado') {
        const { posicao } = mar.nadador!;
        // Para onde o corpo vira.
        const frente = mar.nadador!.frente(aqui);
        antes.negate().add(frente);
        if (posicao.z > BAIA + 20 && posicao.z < BAIA + 60 && quadro % 50 > 20 && antes.lengthSq() > 1e-8) {
          olhou.nado = Math.max(olhou.nado, Math.abs(olhar.volta) * GRAU);
          medidos.nado++;
          expect(Math.sign(antes.dot(direita)), `z ${posicao.z.toFixed(0)}`).toBe(vai());
        }
        antes.copy(frente);
      }
      if (atual === 'surfe') {
        const s = mar.surfista!;
        if (s.tempo > 3 && s.d < 14 && !s.tonto && s.vd !== vd && quadro % 50 > 15 && quadro % 50 < 45) {
          olhou.surfe = Math.max(olhou.surfe, Math.abs(olhar.volta) * GRAU);
          medidos.surfe++;
          expect(Math.sign((s.vd - vd) * direita.z), `aos ${s.tempo.toFixed(1)} s`).toBe(vai());
        }
        vd = s.vd;
      }
    }, {
      mexer: p => p.olhar.mexer(40 * lado, 0),
      comandos: ({ controles: { atual }, personagem }, fase) => {
        const { z } = personagem.raiz.position;
        return atual === 'surfe' || (z > BAIA + 20 && z < BAIA + 60) ? { x: vai() } : fase.piloto();
      },
      segundos: 90,
    });
    expect(olhou.nado).toBeCloseTo(OLHAR_NO_NADO.lado * GRAU, 0);
    expect(olhou.surfe).toBeCloseTo(OLHAR_NA_ONDA.lado * GRAU, 0);
    expect(medidos.nado).toBeGreaterThan(60);
    expect(medidos.surfe).toBeGreaterThan(60);
  });

  it.each([[1, 0, 1], [-1, 0, 7], [1, 1, 12], [-1, -1, 5]])('girada até o fim (%i, %i) a lente não entra na pedra na semente %i, e ele continua no quadro', async (x, y, semente) => {
    const mar = espiarMar();
    const corpo = new Vector3();
    const erros: string[] = [];
    let fora = 0;
    await filmar('mar', semente, ({ camera: { three }, personagem: { raiz }, controles: { atual } }) => {
      const { fundo } = mar.nadador!;
      const { z } = raiz.position;
      if (z < FIM && three.position.y < -3 && !fundo.livre(three.position.x, three.position.y, three.position.z, 0.1)) erros.push(`na pedra em z ${z.toFixed(0)}`);
      corpo.set(0, atual === 'surfe' ? 0.6 : 0.97, 0).applyQuaternion(raiz.quaternion).add(raiz.position).project(three);
      // Em 4:3 o quadro acaba antes.
      if (Math.abs(corpo.x) * three.aspect > 1.25 || Math.abs(corpo.y) > 0.95 || corpo.z > 1) fora++;
    }, { mexer: p => p.olhar.mexer(60 * x, 60 * y) });
    expect(erros).toEqual([]);
    // Um pilar passando rente encosta a lente nele por um instante.
    expect(fora).toBeLessThan(20);
  });
});
