import { describe, expect, it } from 'vitest';
import { type Buraco, Corredor, type Ordens, PULO, TROTE } from '../src/fases/terremoto/corredor';
import { type Caixa, caixasDe, DISPARADA, REACAO, SEM_COMANDO, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { FENDA, MARGEM, naEsquina, noMundo, TRECHOS } from '../src/fases/terremoto/trajeto';

const PARADO: Ordens = { x: 0, y: 0, pular: false, segurandoPulo: false, rolar: false, disparar: false };

/** Quem está em (s, u) no chão encosta na caixa, com o raio do corpo. */
function encosta(c: Caixa, s: number, u: number, raio = 0.34): boolean {
  const [ds, du] = [s - c.s, u - c.u];
  const [sen, cos] = [Math.sin(c.giro), Math.cos(c.giro)];
  return Math.abs(ds * cos + du * sen) < c.hs + raio && Math.abs(du * cos - ds * sen) < c.hu + raio;
}

describe('trajeto', () => {
  it('é contínuo, inclusive nas esquinas e nas beiradas', () => {
    for (const u of [-6, 0, 6]) {
      let antes = noMundo(0, u);
      for (let s = 0.25; s < FENDA + 30; s += 0.25) {
        const p = noMundo(s, u);
        const passo = Math.hypot(p.x - antes.x, p.z - antes.z);
        expect(passo).toBeLessThan(0.25 * 1.6);
        expect(passo).toBeGreaterThan(0.25 * 0.4);
        antes = p;
      }
    }
  });

  it('u positivo é a direita de quem corre', () => {
    for (const s of [10, 250, 420, 600]) {
      const [a, b] = [noMundo(s, 0), noMundo(s, 1)];
      // Direita de quem olha para +Z é -X.
      expect(b.x - a.x).toBeCloseTo(-Math.cos(a.rumo));
      expect(b.z - a.z).toBeCloseTo(Math.sin(a.rumo));
    }
  });
});

describe('perigos sorteados', () => {
  const sementes = Array.from({ length: 40 }, (_, i) => i + 1);

  it('sempre dá tempo de reagir, mesmo na disparada', () => {
    for (const semente of sementes) {
      for (const p of sortearPercurso(semente).perigos) {
        if (!p.dura) continue;
        // Com o ônibus atrás, RAY corre no trote e sem comando até a câmera voltar.
        const preso = p.tipo === 'onibus' ? p.gatilho - (p.s - TRECHOS[1]!.de) + SEM_COMANDO : 0;
        const sobra = preso / TROTE + (p.gatilho - preso) / DISPARADA - p.dura;
        expect(sobra, p.tipo).toBeGreaterThanOrEqual(REACAO - 1e-6);
      }
    }
  });

  it('sempre sobra um caminho, e nada fica numa esquina', () => {
    for (const semente of sementes) {
      const { perigos } = sortearPercurso(semente);
      // O que se vence pulando ou rolando não fecha a rua.
      const caixas = perigos.filter(p => p.tipo !== 'poste' && p.tipo !== 'viga').flatMap(caixasDe).filter(c => c.y1 > 1.2);
      let livres = Array.from({ length: 41 }, (_, i) => -MARGEM + (i / 40) * MARGEM * 2);
      const colunas = livres;
      for (let s = 0; s < FENDA; s += 0.5) {
        const abertas = colunas.filter(u => !caixas.some(c => Math.abs(c.s - s) < 9 && encosta(c, s, u)));
        // Meio metro para a frente deixa andar meio metro para o lado.
        livres = abertas.filter(u => livres.some(v => Math.abs(u - v) < 0.55));
        expect(livres.length, `semente ${semente}, ${s} m`).toBeGreaterThan(1);
      }
      for (const p of perigos) expect(naEsquina(p.s, 4), `${p.tipo} em ${p.s}`).toBe(false);
    }
  });

  it('nenhum carro parado nasce dentro de outro perigo', () => {
    for (const semente of sementes) {
      const { perigos } = sortearPercurso(semente);
      const solidos = perigos.filter(p => caixasDe(p).length);
      solidos.forEach((a, i) => {
        for (const b of solidos.slice(i + 1)) {
          if (a.tipo !== 'carro' && b.tipo !== 'carro') continue;
          for (const c of caixasDe(a)) for (const d of caixasDe(b)) {
            for (const [ps, pu] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]] as const) {
              const [sen, cos] = [Math.sin(d.giro), Math.cos(d.giro)];
              const s = d.s + ps * d.hs * cos - pu * d.hu * sen;
              const u = d.u + ps * d.hs * sen + pu * d.hu * cos;
              expect(encosta(c, s, u, 0), `semente ${semente}: ${a.tipo} e ${b.tipo} em ${a.s.toFixed(1)}`).toBe(false);
            }
          }
        }
      });
    }
  });
});

describe('corrida', () => {
  const correr = (ordens: (c: Corredor, passo: number) => Partial<Ordens>, caixas: Caixa[], buracos: Buraco[] = [], passos = 180) => {
    const c = new Corredor();
    c.por(20, 0);
    let alto = 0;
    let trombadas = 0;
    let quedas = 0;
    c.aoTrombar = () => trombadas++;
    c.aoCair = () => quedas++;
    for (let i = 0; i < passos; i++) {
      c.passo(1 / 60, { ...PARADO, ...ordens(c, i) }, { caixas, buracos });
      alto = Math.max(alto, c.y);
    }
    return { c, alto, trombadas, quedas };
  };

  it('o pulo passa de um metro e meio e vence a maior racha até no trote mais lento', () => {
    const { alto } = correr((_, i) => ({ pular: i === 10, segurandoPulo: true }), []);
    expect(alto).toBeGreaterThan(1.45);
    const lento = TROTE - 1.9;
    expect(lento * ((2 * PULO) / 17)).toBeGreaterThan(3.3 + 0.8);
  });

  const viga: Caixa = { s: 32, u: 0, hs: 0.17, hu: 11, giro: 0, y0: 0.98, y1: 1.32 };
  it('a viga derruba quem está de pé e deixa passar quem rola', () => {
    expect(correr(() => ({}), [viga]).trombadas).toBe(1);
    const rolando = correr(c => ({ rolar: c.s > 29 && c.s < 30 }), [viga]);
    expect(rolando.trombadas).toBe(0);
    expect(rolando.c.s).toBeGreaterThan(33);
  });

  it('quem não pula cai na racha; quem pula passa', () => {
    const racha = [{ s: 32, meia: 1.6, fase: 0 }];
    expect(correr(() => ({}), [], racha, 120).quedas).toBe(1);
    const pulando = correr(c => ({ pular: c.s > 29.4 && c.s < 30, segurandoPulo: true }), [], racha);
    expect(pulando.quedas).toBe(0);
    expect(pulando.c.s).toBeGreaterThan(34);
  });

  it('de frente para um carro, tropeça uma vez e escorrega para o lado, sem ficar preso', () => {
    const carro: Caixa = { s: 32, u: 0.3, hs: 2.2, hu: 0.9, giro: 0, y0: 0, y1: 1.4 };
    const { c, trombadas } = correr(() => ({}), [carro], [], 420);
    expect(trombadas).toBe(1);
    expect(c.s).toBeGreaterThan(40);
  });
});

it('as ruas não se cruzam', () => {
  const pontos = TRECHOS.flatMap((t, i) => Array.from({ length: 12 }, (_, k) => ({ i, ...noMundo(t.de + (k / 11) * t.rua.comprimento, 0) })));
  for (const a of pontos) for (const b of pontos) if (Math.abs(a.i - b.i) > 1) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(60);
});
