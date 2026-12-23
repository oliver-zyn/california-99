import { describe, expect, it } from 'vitest';
import { Cinema } from '../src/motor/cinema';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import { Olhar, OLHAR_A_PE } from '../src/motor/olhar';
import { Placar } from '../src/motor/placar';
import { EntradaDoRobo } from './robo';

function montar() {
  const crua = new EntradaDoRobo();
  const placar = new Placar();
  const olhar = new Olhar();
  olhar.limites = OLHAR_A_PE;
  const cinema = new Cinema(crua, placar, olhar);
  /** Um passo do jogo com estes botões, na ordem do motor. Devolve o que a fase vê. */
  const passo = (comandos: Partial<Comandos> = {}) => {
    crua.ler(comandos);
    cinema.passo(PASSO);
    const { entrada } = cinema;
    const visto = {
      x: entrada.mover.x,
      apertou: entrada.apertou('pular'),
      segurando: entrada.segurando('pular'),
      soltou: entrada.soltou('pular'),
    };
    placar.passo(PASSO);
    return visto;
  };
  const passar = (segundos: number, comandos?: Partial<Comandos>) => {
    for (let i = 0; i < Math.round(segundos / PASSO); i++) passo(comandos);
  };
  return { placar, olhar, cinema, passo, passar };
}
const NADA = { x: 0, apertou: false, segurando: false, soltou: false };

describe('cinemática', () => {
  it('não tira vida, não gasta o relógio e não deixa a fase ver comando nenhum', () => {
    const { placar, cinema, passo, passar } = montar();
    passar(1);
    const { vida, tempo } = placar;
    cinema.comecar({ pulavel: false });
    for (let i = 0; i < 120; i++) {
      placar.ferir(0.5);
      placar.devolverTempo(-5);
      expect(passo({ x: 1, pular: i % 8 < 4 })).toEqual(NADA);
    }
    expect([placar.vida, placar.tempo]).toEqual([vida, tempo]);
    cinema.terminar();
    placar.ferir(0.1);
    passar(1);
    expect(placar.vida).toBeLessThan(vida);
    expect(placar.tempo).toBeCloseTo(tempo - 1, 3);
  });

  it('acaba na duração e avisa uma vez só, sem dizer que pulou', () => {
    const { cinema, passar } = montar();
    const fins: boolean[] = [];
    cinema.comecar({ duracao: 2, aoAcabar: pulou => fins.push(pulou) });
    passar(1.9);
    expect(cinema.ativa).toBe(true);
    passar(1);
    expect(cinema.ativa).toBe(false);
    cinema.terminar();
    expect(fins).toEqual([false]);
  });

  it.each(['pular', 'acao'] as const)('o botão %s pula, e segurado não vale como toque quando o jogo volta', botao => {
    const { cinema, passo, passar } = montar();
    const fins: boolean[] = [];
    cinema.comecar({ duracao: 5, aoAcabar: pulou => fins.push(pulou) });
    passar(1);
    const { entrada } = cinema;
    const solto = () => !entrada.apertou(botao) && !entrada.segurando(botao) && !entrada.soltou(botao);
    for (let i = 0; i < 30; i++) {
      passo({ [botao]: true });
      expect(solto()).toBe(true);
    }
    expect(fins).toEqual([true]);
    passo();
    expect(solto()).toBe(true);
    passo();
    passo({ [botao]: true });
    expect(entrada.apertou(botao)).toBe(true);
  });

  it('botão segurado desde antes não pula nem vaza quando ela acaba sozinha', () => {
    const { cinema, passo, passar } = montar();
    passar(0.2, { pular: true });
    cinema.comecar({ duracao: 2 });
    passar(1.9, { pular: true });
    expect(cinema.ativa).toBe(true);
    for (let i = 0; i < 30; i++) expect(passo({ pular: true })).toEqual(NADA);
    expect(cinema.ativa).toBe(false);
    expect(passo()).toEqual(NADA);
    passo();
    expect(passo({ pular: true })).toMatchObject({ apertou: true, segurando: true });
  });

  it('quem aperta logo no começo ou numa cena que não se pula continua assistindo', () => {
    const { cinema, passo, passar } = montar();
    cinema.comecar();
    passar(0.2);
    passo({ pular: true });
    expect(cinema.ativa).toBe(true);
    cinema.terminar();
    cinema.comecar({ pulavel: false });
    passar(1);
    passo({ pular: true });
    expect([cinema.ativa, cinema.pulavel]).toEqual([true, false]);
  });

  it('a câmera é da cena: o giro do jogador zera ao entrar e ao sair', () => {
    const { cinema, olhar } = montar();
    olhar.mexer(200, 0);
    olhar.atualizar(0.1);
    expect(olhar.volta).not.toBe(0);
    cinema.comecar();
    expect(olhar.volta).toBe(0);
    olhar.mexer(200, 0);
    olhar.atualizar(0.1);
    expect(olhar.volta).toBe(0);
    cinema.terminar();
    olhar.atualizar(0.1);
    expect(olhar.volta).toBe(0);
  });
});
