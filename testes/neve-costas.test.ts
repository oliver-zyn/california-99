import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OLHAR_NA_PRANCHA, OLHAR_NO_VALE } from '../src/fases/neve/camera';
import { giroCurto } from '../src/motor/contas';
import { assistir, conferirCenas, filmar, GRAU, medirCostas } from './apoio-camera';
import { espiarPrancha } from './neve-apoio';

afterEach(() => vi.restoreAllMocks());

/** Na curva fechada a prancha vira antes, e a lente a alcança logo depois. */
const DAS_COSTAS = 45;

describe('câmera de quem desce', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica a menos de ${DAS_COSTAS}° das costas, sem corte, e as cenas não tiram nada, na semente %i`, async semente => {
    const prancha = espiarPrancha();
    const cintura = new Vector3();
    let [antes, desviado] = [0, 0];
    const partida = await medirCostas('neve', semente, ({ controles: { atual } }) => {
      // Na queda e no teto do tanque o caminho é reto.
      if (atual !== 'descida') return 0;
      const { rumo } = prancha();
      // A pedra vira a prancha de uma vez: por meio segundo não há costas para medir.
      if (Math.abs(giroCurto(antes, rumo)) > 0.12) desviado = 40;
      antes = rumo;
      return desviado-- > 0 ? null : rumo;
    }, { corpo: ({ personagem: { raiz } }) => cintura.set(0, 0.85, 0).applyQuaternion(raiz.quaternion).add(raiz.position), semComando: p => p.controles.atual === null });
    const { angulo, anda, vira, cenas } = partida;
    conferirCenas(partida);
    expect(cenas, 'abertura, segundo arco e túnel').toHaveLength(3);
    expect(angulo).toBeLessThan(DAS_COSTAS);
    expect(anda).toBeLessThan(0.7);
    expect(vira).toBeLessThan(8);
  });

  it('pular as três cenas leva ao mesmo fim', async () => {
    const pulada = await assistir('neve', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas.map(c => c.dura < 0.7)).toEqual([true, true, true]);
  });

  it.each([1, -1])('com o olhar no limite, do lado %i, apertar direita leva para a direita da tela, na pista e no tanque', async lado => {
    const prancha = espiarPrancha();
    const [direita, frente, antes] = [new Vector3(), new Vector3(), new Vector3()];
    const olhou = { descida: 0, 'no teto': 0 };
    const medidos = { descida: 0, 'no teto': 0 };
    let [quadro, x] = [0, 0];
    const vai = () => (Math.floor(quadro / 56) % 2 ? 1 : -1);
    const naLargada = (z: number) => z > 8 && z < 60;
    await filmar('neve', 3, ({ camera, olhar, controles: { atual }, personagem: { raiz } }) => {
      quadro++;
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      const { rumo, noAr } = prancha();
      frente.set(Math.sin(rumo), 0, Math.cos(rumo));
      const medir = (qual: keyof typeof olhou, para: number) => {
        if (quadro % 56 < 40 || Math.abs(para) < 1e-4) return;
        olhou[qual] = Math.max(olhou[qual], Math.abs(olhar.volta) * GRAU);
        medidos[qual]++;
        expect(Math.sign(para), `z ${raiz.position.z.toFixed(0)}`).toBe(vai());
      };
      if (atual === 'descida' && naLargada(raiz.position.z) && !noAr) medir('descida', antes.negate().add(frente).dot(direita));
      if (atual === 'no teto') medir('no teto', (raiz.position.x - x) * direita.x);
      antes.copy(frente);
      x = raiz.position.x;
    }, {
      mexer: p => p.olhar.mexer(60 * lado, 0),
      comandos: ({ controles: { atual }, personagem }, fase) =>
        (atual === 'no teto' || (atual === 'descida' && naLargada(personagem.raiz.position.z)) ? { x: vai() } : fase.piloto()),
    });
    expect(olhou.descida).toBeCloseTo(OLHAR_NA_PRANCHA.lado * GRAU, 0);
    expect(olhou['no teto']).toBeCloseTo(OLHAR_NO_VALE.lado * GRAU, 0);
    expect(medidos.descida).toBeGreaterThan(25);
    expect(medidos['no teto']).toBeGreaterThan(25);
  });
});
