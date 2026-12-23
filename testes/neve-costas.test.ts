import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OLHAR_NA_PRANCHA, OLHAR_NO_VALE } from '../src/fases/neve/camera';
import { SOL_DO_VALE } from '../src/fases/neve/materiais';
import { TROCA_DO_SOL } from '../src/fases/neve/relevo';
import { giroCurto } from '../src/motor/contas';
import { Sol } from '../src/motor/luz';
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
    }, { corpo: ({ personagem: { raiz } }) => cintura.set(0, 0.85, 0).applyQuaternion(raiz.quaternion).add(raiz.position) });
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

describe('regras em volta das cenas da neve', () => {
  const DE_CABECA = { impacto: 8, tempoNoAr: 1, giro: 0, mortais: 0, pegada: 0, torto: true, tombo: true };

  it.each([['vista', false], ['pulada', true]])('na cena do arco, %s, ninguém cai; logo depois dela, quem cai volta para depois do arco', async (_, pula) => {
    const prancha = espiarPrancha();
    let [cenas, naCena, era, depois, volta] = [0, 0, false, 0, Infinity];
    let antes = 0;
    await filmar('neve', 3, () => undefined, {
      segundos: 60,
      mexer: ({ cinema }) => {
        const z = prancha()?.posicao.z ?? 0;
        if (cinema.ativa && !era) cenas++;
        era = cinema.ativa;
        if (cenas !== 2) return;
        if (cinema.ativa) {
          if (++naCena === 20) prancha().aoPousar(DE_CABECA);
          // Um tombo pararia a descida e o poria mais atrás.
          expect(z).toBeGreaterThanOrEqual(antes);
        } else if (++depois === 5) prancha().aoPousar(DE_CABECA);
        else if (depois < 300) volta = Math.min(volta, z);
        antes = z;
      },
      comandos: ({ cinema }, fase) => (cinema.ativa && cenas === 2 ? { acao: pula && cinema.tempo > 0.45 } : fase.piloto()),
    });
    expect(naCena > 120).toBe(!pula);
    expect(volta).toBeLessThan(antes);
    expect(volta).toBeGreaterThanOrEqual(TROCA_DO_SOL + 13);
  });

  it('na queda, o sol da crista gira até o do vale', async () => {
    let naQueda = false;
    let ultimo: Vector3 | null = null;
    const { apontar } = Sol.prototype;
    vi.spyOn(Sol.prototype, 'apontar').mockImplementation(function (this: Sol, direcao) {
      apontar.call(this, direcao);
      if (naQueda) ultimo = this.direcao.clone();
    });
    await filmar('neve', 3, ({ controles }) => void (naQueda = controles.atual === 'queda'));
    expect(ultimo).not.toBeNull();
    expect(ultimo!.angleTo(SOL_DO_VALE)).toBeLessThan(0.01);
  });
});
