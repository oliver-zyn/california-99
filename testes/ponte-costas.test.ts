import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cascaEm, TORRES, xDoCabo } from '../src/fases/ponte/cabo';
import { SELA } from '../src/fases/ponte/estrutura';
import { OLHAR_NO_CABO } from '../src/fases/ponte/planos';
import { Placar } from '../src/motor/placar';
import { assistir, conferirCenas, filmar, GRAU, medirCostas, type Montada } from './apoio-camera';
import { montarFase } from './taxa';

afterEach(() => vi.restoreAllMocks());

/** O corpo fica um pouco à direita da tela, e isso já conta como giro. */
const DAS_COSTAS = 30;

describe('câmera de quem desce o cabo', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica a menos de ${DAS_COSTAS}° das costas, sem corte, e as cenas não tiram nada, na semente %i`, async semente => {
    const cintura = new Vector3();
    const partida = await medirCostas('ponte', semente, () => 0, {
      // No mortal os pés dão a volta no corpo.
      corpo: ({ personagem: { raiz } }) => cintura.set(0, 0.85, 0).applyQuaternion(raiz.quaternion).add(raiz.position),
    });
    conferirCenas(partida);
    expect(partida.cenas, 'abertura, pouso da segunda torre e caminhão').toHaveLength(3);
    expect(partida.angulo).toBeLessThan(DAS_COSTAS);
    expect(partida.anda).toBeLessThan(0.45);
    expect(partida.vira).toBeLessThan(2);
  });

  it('pular as três cenas leva ao mesmo fim, com os pontos do caminhão', async () => {
    const somar = vi.spyOn(Placar.prototype, 'somar');
    const pulada = await assistir('ponte', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas.map(c => c.dura < 0.7)).toEqual([true, true, true]);
    expect(somar.mock.calls.filter(([pontos]) => pontos === 1000)).toHaveLength(1);
  });

  it('quem pula o salto no ar não ganha o caminhão de novo quando ele pousa, com o jogo já no fim', async () => {
    const somar = vi.spyOn(Placar.prototype, 'somar');
    const partida: Montada = await montarFase('ponte', 2, fase => (partida.cinema.ativa ? { acao: partida.cinema.tempo > 0.5 } : fase.piloto()));
    const { laco, estado, encerrar } = partida;
    for (let i = 0; i < 60 * 200 && !estado.fim; i++) laco.quadro(1 / 60);
    expect(estado.fim).toBe('concluir');
    // No jogo a fase segue atrás da tela de fim.
    for (let i = 0; i < 120; i++) {
      estado.fim = '';
      laco.quadro(1 / 60);
    }
    encerrar();
    expect(somar.mock.calls.filter(([pontos]) => pontos === 1000)).toHaveLength(1);
  });

  it.each([1, -1])('com o olhar no limite, do lado %i, direita leva para a direita da tela, e a lente fica fora do aço', async lado => {
    const [direita, corpo] = [new Vector3(), new Vector3()];
    let [quadro, antes, medidos, olhou, aco] = [0, 0, 0, 0, Infinity];
    const vai = () => (Math.floor(quadro / 24) % 2 ? 1 : -1);
    const noTeste = (z: number) => z > 72 && z < 100;
    await filmar('ponte', 3, ({ camera, olhar, controles, personagem: { raiz } }) => {
      quadro++;
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      corpo.copy(raiz.position);
      const { x, y, z } = camera.three.position;
      const daTorre = TORRES.find(t => Math.abs(z - t) < SELA.meia);
      if (Math.abs(x - xDoCabo(z)) < 0.9) aco = Math.min(aco, y - cascaEm(x, z) - (daTorre === undefined ? 0 : SELA.altura));
      if (noTeste(corpo.z) && controles.atual === 'no cabo' && quadro % 24 > 14) {
        medidos++;
        olhou = Math.max(olhou, Math.abs(olhar.volta) * GRAU);
        expect(Math.sign((corpo.x - antes) * direita.x), `z ${corpo.z.toFixed(0)}`).toBe(vai());
      }
      antes = corpo.x;
    }, {
      mexer: p => p.olhar.mexer(60 * lado, 0),
      comandos: ({ personagem }, fase) => (noTeste(personagem.raiz.position.z) ? { x: 0.5 * vai() } : fase.piloto()),
    });
    expect(medidos).toBeGreaterThan(20);
    expect(olhou).toBeCloseTo(OLHAR_NO_CABO.lado * GRAU, 0);
    expect(aco).toBeGreaterThan(0.2);
  });
});
