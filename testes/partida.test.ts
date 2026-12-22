import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FASES } from '../src/motor/fases';
import { Memoria } from '../src/motor/partida';
import { Placar, TEMPO_INICIAL, TEMPO_MINIMO } from '../src/motor/placar';

const CHAVE = 'california99.partida';
const guardado = new Map<string, string>();

beforeEach(() => {
  guardado.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('partida guardada', () => {
  it('volta na próxima visita com a fase, a escolha e o placar da entrada', () => {
    const placar = new Placar();
    placar.somar(1200);
    placar.estrela();
    placar.passo(40);
    new Memoria().entrar('neve', 'dutch', placar);
    // O que acontece depois da entrada não conta: é dela que se continua.
    placar.somar(9000);
    expect(new Memoria().partida).toEqual({ fase: 'neve', escolha: 'dutch', pontos: 1450, tempo: 260, estrelas: 1 });
  });

  it('some ao terminar o jogo, e o recorde fica', () => {
    const memoria = new Memoria();
    memoria.entrar('neve', 'elenco', new Placar());
    expect(memoria.pontuar(500)).toBe(true);
    expect(memoria.pontuar(500)).toBe(false);
    expect(memoria.pontuar(20)).toBe(false);
    expect(memoria.pontuar(Number.NaN)).toBe(false);
    memoria.terminar();
    expect(new Memoria()).toMatchObject({ partida: null, recorde: 500 });
  });

  it.each([
    '', '{quebrado', 'null', '[]', '7', '{"recorde":"muito","partida":3}',
    '{"partida":{"fase":"fase-que-saiu","escolha":"ray"}}', '{"partida":{"fase":"exemplo"}}', '{"partida":{"fase":null}}',
  ])('começa do zero com %j guardado', texto => {
    guardado.set(CHAVE, texto);
    expect(new Memoria()).toMatchObject({ recorde: 0, partida: null });
  });

  it('conserta número e escolha estranhos sem perder a fase', () => {
    guardado.set(CHAVE, '{"recorde":1e99,"partida":{"fase":"neve","escolha":"toString","pontos":-5,"tempo":1e9,"estrelas":"x"}}');
    expect(new Memoria()).toMatchObject({
      recorde: 99999,
      partida: { fase: 'neve', escolha: 'elenco', pontos: 0, tempo: 599, estrelas: 0 },
    });
  });

  it('vale até fechar a página quando o navegador não guarda nada', () => {
    vi.stubGlobal('localStorage', undefined);
    const memoria = new Memoria();
    expect(() => memoria.entrar('neve', 'elenco', new Placar())).not.toThrow();
    expect(memoria.partida?.fase).toBe('neve');
  });

  it('toda fase do jogo pode ser continuada', () => {
    for (const f of FASES.filter(f => !f.oculta)) {
      new Memoria().entrar(f.id, 'elenco', new Placar());
      expect(new Memoria().partida?.fase).toBe(f.id);
    }
  });
});

describe('placar entre as fases', () => {
  it('leva pontos, estrelas e tempo, e devolve parte da vida', () => {
    const p = new Placar();
    p.estrela();
    p.ferir(0.7);
    p.passo(50);
    p.passarDeFase();
    expect(p).toMatchObject({ pontos: 250, estrelas: 1, tempo: TEMPO_INICIAL - 50 });
    expect(p.vida).toBeCloseTo(0.8);
    p.passarDeFase();
    expect(p.vida).toBe(1);
  });

  it('nunca entrega a fase seguinte com tempo de menos', () => {
    const p = new Placar();
    p.passo(TEMPO_INICIAL - 1);
    p.passarDeFase();
    expect(p.tempo).toBe(TEMPO_MINIMO);
  });

  it('retoma com a vida cheia, o placar da entrada e tempo para tentar', () => {
    const p = new Placar();
    p.ferir(1);
    p.somar(999);
    p.retomar({ pontos: 300, tempo: 12, estrelas: 2 });
    expect(p).toMatchObject({ pontos: 300, tempo: TEMPO_MINIMO, estrelas: 2, vida: 1 });
    p.retomar({ pontos: 300, tempo: 290, estrelas: 2 });
    expect(p.tempo).toBe(290);
  });
});
