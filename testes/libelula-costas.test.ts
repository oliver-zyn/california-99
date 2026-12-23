import { afterEach, describe, expect, it, vi } from 'vitest';
import { Solidos } from '../src/fases/libelula/solidos';
import { Trajeto } from '../src/fases/libelula/trajeto';
import { assistir, conferirCenas, filmar, medirCostas } from './apoio-camera';
import { espiarVoo } from './libelula-apoio';

afterEach(() => vi.restoreAllMocks());

/** Mais que isto a partir do rumo do caminho já seria outro ângulo. Na curva o corpo vira, e ela vira um pouco junto. */
const DAS_COSTAS = 20;

describe('câmera de quem voa', () => {
  it.each([1, 2, 3, 4, 5, 6])(`fica a menos de ${DAS_COSTAS}° das costas, sem corte, e as cenas não tiram nada, na semente %i`, async semente => {
    const [voo, t] = [espiarVoo(), new Trajeto(semente)];
    const partida = await medirCostas('libelula', semente, () => t.rumo(voo()?.s ?? 0));
    const { angulo, anda, vira, cenas } = partida;
    conferirCenas(partida);
    expect(cenas, 'abertura, nave-mãe e chegada').toHaveLength(3);
    expect(angulo).toBeLessThan(DAS_COSTAS);
    // Metros e graus por quadro, em volta dela.
    expect(anda).toBeLessThan(0.1);
    expect(vira).toBeLessThan(1.5);
  });

  it('pular as três cenas leva ao mesmo fim, com o mesmo tempo devolvido', async () => {
    const inteira = await assistir('libelula', 2);
    const pulada = await assistir('libelula', 2, ({ cinema }, fase) => (cinema.ativa ? { acao: cinema.tempo > 0.5 } : fase.piloto()));
    expect(pulada.fim).toBe('concluir');
    expect(pulada.cenas.map(c => c.dura < 0.7)).toEqual([true, true, true]);
    expect(pulada.placar.pontos).toBe(inteira.placar.pontos);
    expect(pulada.placar.estrelas).toBe(inteira.placar.estrelas);
    expect(pulada.passos).toBeLessThan(inteira.passos - 60 * 9);
    expect(Math.abs(pulada.placar.tempo - inteira.placar.tempo)).toBeLessThan(3);
  });

  it('na volta da cena da nave, por um segundo nada fere', async () => {
    let bate = false;
    const { menor } = Solidos.prototype;
    vi.spyOn(Solidos.prototype, 'menor').mockImplementation(function (this: Solidos, p, s, fora) {
      if (!bate) return menor.call(this, p, s, fora);
      fora.set(1, 0, 0);
      return 0.2;
    });
    let [cenas, era, depois] = [0, false, 0];
    const vida = { protegido: 1, solto: 1 };
    await filmar('libelula', 3, () => undefined, {
      segundos: 80,
      mexer: ({ cinema, placar }) => {
        if (cinema.ativa && !era) cenas++;
        era = cinema.ativa;
        if (cenas !== 2 || cinema.ativa) return;
        depois++;
        bate = (depois > 2 && depois < 50) || (depois > 70 && depois < 80);
        if (depois === 52) vida.protegido = placar.vida;
        if (depois === 82) vida.solto = placar.vida;
      },
    });
    expect(depois).toBeGreaterThan(82);
    expect(vida.protegido).toBe(1);
    expect(vida.solto).toBeLessThan(1);
  });
});
