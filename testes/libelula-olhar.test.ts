import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OLHAR_NO_VOO } from '../src/fases/libelula/camera';
import { sortearPercurso } from '../src/fases/libelula/percurso';
import { CEU, Trajeto } from '../src/fases/libelula/trajeto';
import { filmar, GRAU } from './apoio-camera';
import { espiarVoo } from './libelula-apoio';

afterEach(() => vi.restoreAllMocks());

describe('olhar do jogador no voo', () => {
  it.each([1, -1])('com o olhar no limite, do lado %i, apertar direita leva a libélula para a direita da tela', async lado => {
    const [voo, t] = [espiarVoo(), new Trajeto(3)];
    const [direita, aqui, ali] = [new Vector3(), new Vector3(), new Vector3()];
    let [olhou, medidos, quadro] = [0, 0, 0];
    const vai = () => quadro % 80 < 40;
    await filmar('libelula', 3, ({ camera, olhar }) => {
      olhou = Math.max(olhou, Math.abs(olhar.volta) * GRAU);
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      const { s, u, v, vu } = voo();
      // Para onde o corpo anda no corredor, sem o avanço.
      t.ponto(s, u + vu, v, ali).sub(t.ponto(s, u, v, aqui));
      if (quadro % 40 > 22 && Math.abs(vu) > 6) {
        medidos++;
        expect(Math.sign(ali.dot(direita)), `s ${s.toFixed(0)}`).toBe(vai() ? 1 : -1);
      }
      quadro++;
    }, { mexer: p => p.olhar.mexer(40 * lado, 0), comandos: () => ({ x: vai() ? 1 : -1 }), segundos: 30 });
    expect(olhou).toBeCloseTo(OLHAR_NO_VOO.lado * GRAU, 0);
    expect(medidos).toBeGreaterThan(200);
  });

  it.each([[1, 0, 1], [-1, 0, 7], [1, 1, 12], [-1, 1, 5], [0, -1, 3]])('girada até o fim (%i, %i) a lente não entra em parede na semente %i, e a libélula continua no quadro', async (x, y, semente) => {
    const voo = espiarVoo();
    const { solidos } = sortearPercurso(new Trajeto(semente), semente);
    const [fora, corpo] = [new Vector3(), new Vector3()];
    const erros: string[] = [];
    await filmar('libelula', semente, ({ camera: { three }, personagem }) => {
      const { s } = voo();
      if (s < CEU && solidos.menor(three.position, s, fora) < 0.12) erros.push(`na parede em s ${s.toFixed(0)}`);
      corpo.copy(personagem.raiz.position).y += 0.6;
      corpo.project(three);
      // Em 4:3 o quadro acaba antes.
      if (Math.abs(corpo.x) * three.aspect > 1.25 || Math.abs(corpo.y) > 0.95 || corpo.z > 1) erros.push(`fora do quadro em s ${s.toFixed(0)}`);
    }, { mexer: p => p.olhar.mexer(60 * x, 60 * y) });
    expect(erros).toEqual([]);
  });
});
