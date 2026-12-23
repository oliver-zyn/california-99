import { type BufferAttribute, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraJogo } from '../src/motor/camera';
import { aproximar, Deslize, giroCurto, Mola } from '../src/motor/contas';
import { texturaDeNuvens } from '../src/motor/efeitos/ceu';
import { Discos } from '../src/motor/efeitos/particulas';
import { semZonaMorta } from '../src/motor/entrada';
import { carregarCodigo, FASES, faseDepoisDe, primeiraFase } from '../src/motor/fases';
import { Laco, noDesenho, PASSO } from '../src/motor/laco';
import { Sol } from '../src/motor/luz';
import { Personagem } from '../src/motor/personagem';
import { Placar, relogio } from '../src/motor/placar';
import { fractal, ruido, Sorteio } from '../src/motor/sorteio';
import { PERSONAGENS } from '../src/motor/tipos';

describe('laço', () => {
  const contar = (quadros: number[]) => {
    const passo = vi.fn();
    const alfas: number[] = [];
    const laco = new Laco(passo, alfa => alfas.push(alfa));
    for (const dt of quadros) laco.quadro(dt);
    return { passos: passo.mock.calls.length, alfas, laco };
  };

  it('dá os mesmos passos a 30, 60 e 144 quadros por segundo', () => {
    for (const taxa of [30, 60, 144]) expect(contar(Array(taxa * 2).fill(1 / taxa)).passos).toBeCloseTo(120, -0.5);
  });

  it('não entra em espiral depois de uma travada', () => {
    expect(contar([3]).passos).toBeLessThanOrEqual(5);
  });

  it('não conta para o desenho o tempo em que a aba ficou escondida', () => {
    const desenhar = vi.fn();
    new Laco(() => undefined, desenhar).quadro(600);
    expect(desenhar.mock.calls[0]![1]).toBeLessThanOrEqual(0.25);
  });

  it('entrega alfa entre 0 e 1', () => {
    for (const a of contar(Array(200).fill(1 / 144)).alfas) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
    }
  });

  it('congela na batida e depois segue', () => {
    const passo = vi.fn();
    const laco = new Laco(passo, () => undefined);
    laco.congelar(PASSO * 3);
    for (let i = 0; i < 3; i++) laco.quadro(PASSO);
    expect(passo).not.toHaveBeenCalled();
    laco.quadro(PASSO);
    expect(passo).toHaveBeenCalledTimes(1);
  });
});

describe('taxa do monitor', () => {
  const TAXAS = [60, 144, 240];

  /** Um segundo da câmera atrás de quem anda a 30 m/s. */
  const perseguir = (hz: number) => {
    const camera = new CameraJogo();
    for (let i = 0; i <= hz; i++) {
      const t = i / hz;
      camera.mirar({ posicao: new Vector3(0, 2, t * 30), olhar: new Vector3(0, 1, t * 30 + 5), campo: 60 + t * 4, rolagem: t * 0.1, taxa: 4 }, i && 1 / hz);
    }
    return camera.three;
  };

  it('a câmera atrasa o mesmo tanto a 60, 144 e 240 Hz', () => {
    const [base, ...outras] = TAXAS.map(perseguir);
    for (const c of outras) {
      expect(c.position.distanceTo(base!.position)).toBeLessThan(1e-6);
      expect(c.quaternion.angleTo(base!.quaternion)).toBeLessThan(1e-6);
      expect(c.fov).toBeCloseTo(base!.fov, 2);
    }
  });

  it('a sombra do que está parado não se mexe enquanto o sol segue o jogador', () => {
    const sol = new Sol({ direcao: new Vector3(0.4, 0.8, 0.3) });
    const onde = Array.from({ length: 240 }, (_, i) => {
      sol.seguir(new Vector3(i * 0.031, Math.sin(i / 40), i * 0.125));
      sol.updateMatrixWorld();
      sol.shadow.updateMatrices(sol);
      // Fração do pixel do mapa de sombra em que o ponto cai: se muda, a borda da sombra treme.
      const p = new Vector3(2, 0, 15).applyMatrix4(sol.shadow.matrix).multiplyScalar(sol.shadow.mapSize.x);
      return [p.x, p.y].map(v => v - Math.floor(v));
    });
    for (const eixo of [0, 1]) {
      for (const p of onde) {
        const d = Math.abs(p[eixo]! - onde[0]![eixo]!);
        expect(Math.min(d, 1 - d)).toBeLessThan(0.01);
      }
    }
  });

  it('partículas e animação chegam ao mesmo lugar a 60, 144 e 240 Hz', () => {
    const correr = (hz: number) => {
      const nuvem = new Discos(1);
      nuvem.emitir({ posicao: new Vector3(), velocidade: new Vector3(4, 6, 1), vida: 5 });
      const corpo = new Personagem('buck');
      corpo.tocar('correr', { transicao: 0.2 });
      for (let i = 0; i < hz; i++) {
        nuvem.atualizar(1 / hz);
        corpo.atualizar(1 / hz);
      }
      return { disco: new Vector3().fromBufferAttribute(nuvem.geometry.attributes['position'] as BufferAttribute, 0), mao: corpo.posicaoDoOsso('mao_D') };
    };
    const [base, ...outras] = TAXAS.map(correr);
    for (const o of outras) {
      expect(o.disco.distanceTo(base!.disco)).toBeLessThan(1e-3);
      expect(o.mao.distanceTo(base!.mao)).toBeLessThan(1e-3);
    }
  });

  it('a batida segura o jogo no mesmo ponto do passo em qualquer monitor', () => {
    const alfas = TAXAS.map(hz => {
      let passos = 0;
      let alfa = 0;
      const laco: Laco = new Laco(() => void (++passos === 7 && laco.congelar(0.06)), a => void (alfa = a));
      while (passos < 7) laco.quadro(1 / hz);
      return alfa;
    });
    for (const alfa of alfas) expect(alfa).toBe(0);
  });
});

describe('sorteio', () => {
  it('repete com a mesma semente e muda com outra', () => {
    const tirar = (semente: number) => Array.from({ length: 5 }, ((s: Sorteio) => () => s.valor())(new Sorteio(semente)));
    expect(tirar(7)).toEqual(tirar(7));
    expect(tirar(7)).not.toEqual(tirar(8));
  });

  it('ruído com período não tem emenda', () => {
    expect(ruido(0.3, 1.2, 4, 8)).toBeCloseTo(ruido(8.3, 9.2, 4, 8), 10);
    expect(fractal(0.3, 1.2, 4, 4, 8)).toBeCloseTo(fractal(8.3, 1.2, 4, 4, 8), 10);
    // Textura mais larga que alta: cada lado fecha no seu período.
    expect(fractal(0.3, 1.2, 4, 4, 8, 4)).toBeCloseTo(fractal(8.3, 5.2, 4, 4, 8, 4), 10);
    expect(fractal(0.3, 1.2, 4, 4, 8, 4)).not.toBeCloseTo(fractal(4.3, 1.2, 4, 4, 8, 4), 3);
  });

  it('as nuvens do céu fecham dos quatro lados', () => {
    const { data, width: l, height: a } = texturaDeNuvens().image as { data: Uint8Array; width: number; height: number };
    for (const [canal, nome] of [[0, 'densidade'], [1, 'luz']] as const) {
      /** Maior salto entre a linha `j` e a de baixo, ou entre a coluna `i` e a da direita. */
      const salto = (n: number, um: (k: number) => number, outro: (k: number) => number) =>
        Math.max(...Array.from({ length: n }, (_, k) => Math.abs(data[um(k) * 4 + canal]! - data[outro(k) * 4 + canal]!)));
      const linha = (j: number) => salto(l, i => j * l + i, i => ((j + 1) % a) * l + i);
      const coluna = (i: number) => salto(a, j => j * l + i, j => j * l + ((i + 1) % l));
      const meio = Math.max(...[0.2, 0.4, 0.6, 0.8].flatMap(t => [linha(Math.floor(a * t)), coluna(Math.floor(l * t))]));
      expect(linha(a - 1), nome).toBeLessThanOrEqual(meio * 1.5);
      expect(coluna(l - 1), nome).toBeLessThanOrEqual(meio * 1.5);
    }
  });
});

describe('entrada', () => {
  it('ignora o centro do analógico e chega a 1 na borda', () => {
    expect(semZonaMorta(0.1, -0.1)).toEqual([0, 0]);
    expect(Math.hypot(...semZonaMorta(1, 0))).toBeCloseTo(1);
    expect(Math.hypot(...semZonaMorta(1, 1))).toBeLessThanOrEqual(1.0001);
  });
});

describe('contas', () => {
  it('gira pelo lado mais curto', () => {
    expect(giroCurto(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(giroCurto(0, 7)).toBeCloseTo(7 - 2 * Math.PI);
  });

  it('o deslize sai devagar, chega no tempo de aproximar e não muda com a taxa de quadros', () => {
    const chegar = (hz: number, segundos: number) => {
      const d = new Deslize(0);
      for (let i = 0; i < hz * segundos; i++) d.passo(1, 4, 1 / hz);
      return d.valor;
    };
    expect(chegar(240, 1 / 240)).toBeLessThan(aproximar(0, 1, 4, 1 / 240) / 20);
    for (const t of [0.25, 0.5, 1]) {
      expect(Math.abs(chegar(240, t) - aproximar(0, 1, 4, t))).toBeLessThan(0.08);
      expect(chegar(60, t)).toBeCloseTo(chegar(240, t), 9);
    }
    const volta = new Deslize(3);
    for (let i = 0; i < 240; i++) volta.girar(-3, 6, PASSO);
    expect(volta.valor).toBeCloseTo(2 * Math.PI - 3, 5);
  });

  it('a mola assenta no alvo', () => {
    const mola = new Mola(190, 17);
    for (let i = 0; i < 120; i++) mola.passo(1, PASSO);
    expect(mola.valor).toBeCloseTo(1, 2);
  });
});

describe('placar', () => {
  it('soma estrela, tira vida e avisa quando ela acaba', () => {
    const p = new Placar();
    p.estrela();
    expect(p).toMatchObject({ pontos: 250, estrelas: 1 });
    expect(p.ferir(0.6)).toBe(true);
    expect(p.ferir(0.4)).toBe(false);
    p.curar(2);
    expect(p.vida).toBe(1);
  });

  it('conta o tempo até zero', () => {
    const p = new Placar();
    expect(p.passo(299)).toBe(false);
    expect(p.passo(2)).toBe(true);
    expect(relogio(270)).toBe('4:30');
    expect(relogio(8.2)).toBe('0:09');
  });
});

describe('fases', () => {
  it('têm ficha certa, na ordem do jogo', () => {
    const ordens = FASES.map(f => f.ordem);
    expect(ordens).toEqual([...ordens].sort((a, b) => a - b));
    expect(new Set(FASES.map(f => f.id)).size).toBe(FASES.length);
    for (const f of FASES) expect(PERSONAGENS).toHaveProperty(f.personagem);
  });

  it('exportam uma função e o exemplo fica fora do jogo', async () => {
    for (const f of FASES) expect(typeof (await carregarCodigo(f.id))).toBe('function');
    let fase = primeiraFase();
    const caminho = [fase.id];
    for (let proxima = faseDepoisDe(fase); proxima; proxima = faseDepoisDe(fase)) caminho.push((fase = proxima).id);
    expect(caminho).toContain('neve');
    expect(caminho).not.toContain('exemplo');
  });
});

describe('relógio no desenho', () => {
  it('vai do passo anterior ao atual com alfa, sem ficar negativo', () => {
    expect(noDesenho(1, 0)).toBeCloseTo(1 - PASSO);
    expect(noDesenho(1, 0.25)).toBeCloseTo(1 - 0.75 * PASSO);
    expect(noDesenho(1, 1)).toBe(1);
    expect(noDesenho(0, 0.5)).toBe(0);
  });
});
