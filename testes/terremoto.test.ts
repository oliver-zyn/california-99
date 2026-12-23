import { describe, expect, it, vi } from 'vitest';
import { criarMobiliario } from '../src/fases/terremoto/mobiliario';
import { type Buraco, Corredor, type Ordens, type Pe, PULO, TROTE } from '../src/fases/terremoto/corredor';
import { caixasDe, type Caixa, DISPARADA, noCaminho, REACAO, SEM_COMANDO, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { FENDA, MARGEM, MEIO_FIO, naEsquina, noMundo, TRECHOS } from '../src/fases/terremoto/trajeto';
import { limitar } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';
import { Sorteio } from '../src/motor/sorteio';
import { correr as jogar } from './robo';

const PARADO: Ordens = { x: 0, y: 0, pular: false, segurandoPulo: false, rolar: false, disparar: false };

/** Quem está em (s, u) no chão encosta na caixa, com o raio do corpo. */
function encosta(c: Caixa, s: number, u: number, raio = 0.34): boolean {
  const [ds, du] = [s - c.s, u - c.u];
  const [sen, cos] = [Math.sin(c.giro), Math.cos(c.giro)];
  return Math.abs(ds * cos + du * sen) < c.hs + raio && Math.abs(du * cos - ds * sen) < c.hu + raio;
}

describe('trajeto', () => {
  it('é contínuo, inclusive nas esquinas e nas beiradas', () => {
    for (const u of [-5, 0, 5]) {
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

  it('depois de cada corte de câmera sobra tempo de reagir, e de costas ela volta a trocar de ângulo em todas as ruas', () => {
    for (const semente of sementes) {
      const { perigos, planos, cortes } = sortearPercurso(semente);
      const voltas = [...cortes, ...planos.map(p => p.ate)];
      for (const s of voltas) {
        for (const p of perigos.filter(p => noCaminho(p) && p.tipo !== 'rosca')) {
          // Encostado na calçada não é obstáculo de quem segue pelo meio.
          if (p.s > s) expect((p.s - s) / DISPARADA, `semente ${semente}: ${p.tipo} depois do corte em ${s.toFixed(0)}`).toBeGreaterThanOrEqual(REACAO - 1e-6);
        }
      }
      // De frente ou de lado, a câmera não mostra o caminho: ali não pode haver o que desviar.
      for (const { de, ate, angulo } of planos) {
        for (const p of perigos.filter(noCaminho)) expect(p.s > de && p.s < ate, `semente ${semente}: ${p.tipo} no plano ${angulo}`).toBe(false);
      }
      for (const t of TRECHOS) expect(voltas.filter(s => s > t.de - 10 && s < t.ate).length).toBeGreaterThanOrEqual(2);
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

  it('na calçada também se passa rolando por baixo da viga', () => {
    const { c, trombadas } = correr(q => ({ x: 1, rolar: q.s > 29 && q.s < 30 }), [viga]);
    expect(Math.abs(c.u)).toBeGreaterThan(MEIO_FIO);
    expect(trombadas).toBe(0);
    expect(c.s).toBeGreaterThan(33);
  });

  it('quem para na viga não escorrega para a parede, e rolar dali ainda passa', () => {
    expect(Math.abs(correr(() => ({}), [viga], [], 400).c.u)).toBeLessThan(0.1);
    expect(correr((_, i) => ({ rolar: i === 400 }), [viga], [], 460).c.s).toBeGreaterThan(33);
  });

  it('quem não pula cai na racha; quem pula passa', () => {
    const racha = [{ s: 32, meia: 1.6, fase: 0 }];
    expect(correr(() => ({}), [], racha, 120).quedas).toBe(1);
    const pulando = correr(c => ({ pular: c.s > 29.4 && c.s < 30, segurandoPulo: true }), [], racha);
    expect(pulando.quedas).toBe(0);
    expect(pulando.c.s).toBeGreaterThan(34);
  });

  it('entalado entre um carro e um bloco, sobe por cima sozinho em vez de ficar preso', () => {
    const vao: Caixa[] = [{ s: 32, u: -1.1, hs: 2.4, hu: 0.9, giro: 0, y0: 0, y1: 0.93 }, { s: 31, u: 0.9, hs: 0.6, hu: 0.85, giro: 0.3, y0: 0, y1: 1 }];
    expect(correr(() => ({}), vao, [], 420).c.s).toBeGreaterThan(40);
  });

  it('de frente para um carro, tropeça uma vez e escorrega para o lado, sem ficar preso', () => {
    const carro: Caixa = { s: 32, u: 0.3, hs: 2.2, hu: 0.9, giro: 0, y0: 0, y1: 1.4 };
    const { c, trombadas } = correr(() => ({}), [carro], [], 420);
    expect(trombadas).toBe(1);
    expect(c.s).toBeGreaterThan(40);
  });
});

describe('calçada', () => {
  const pes: Pe[] = [];
  const malha = criarMobiliario(0, 3, [], pes);

  it('cada pé anotado está debaixo de uma peça de verdade', () => {
    const p = malha.geometry.attributes['position']!;
    for (const pe of pes) {
      let perto = 9;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.6) perto = Math.min(perto, Math.hypot(p.getZ(i) + TRECHOS[0]!.de - pe.s, -p.getX(i) - pe.u));
      expect(perto, `s ${pe.s.toFixed(1)} u ${pe.u.toFixed(1)}`).toBeLessThan(pe.raio + 0.12);
    }
  });

  it.each([[0, 5.6], [0, 6.1], [0, 6.6], [0, -5.6], [0, -6.1], [0, -6.6], [1, 5], [-1, -5]])('quem corre nela passa ao lado de poste e lixeira, sem tranco nem freio (x %i, u %f)', (x, u) => {
    const c = new Corredor();
    c.por(0.5, u);
    let [perto, tranco] = [9, 0];
    while (c.s < 60) {
      const antes = c.u;
      c.passo(PASSO, { ...PARADO, x }, { caixas: [], buracos: [], postes: pes });
      tranco = Math.max(tranco, Math.abs(c.u - antes));
      expect(c.v).toBeGreaterThan(TROTE - 0.5);
      for (const p of pes) if (Math.abs(p.s - c.s) < 0.2) perto = Math.min(perto, Math.abs(p.u - c.u) - p.raio);
    }
    expect(perto).toBeGreaterThan(0.25);
    expect(tranco).toBeLessThan(0.12);
  });

  it('toda peça de pé na calçada tem o pé anotado', () => {
    TRECHOS.forEach((t, rua) => {
      const pes: Pe[] = [];
      const p = criarMobiliario(rua, 3, [], pes).geometry.attributes['position']!;
      const soltos = new Set<string>();
      for (let i = 0; i < p.count; i++) {
        // O que fica atrás da esquina só enche o fundo: ninguém corre lá.
        if (p.getZ(i) < 0 || p.getY(i) < 0.3 || p.getY(i) > 0.8) continue;
        const [s, u] = [p.getZ(i) + t.de, -p.getX(i)];
        if (!pes.some(pe => Math.hypot(s - pe.s, u - pe.u) < pe.raio + 0.12)) soltos.add(`rua ${rua} s ${s.toFixed(0)} u ${u.toFixed(0)}`);
      }
      expect([...soltos]).toEqual([]);
    });
  });

  it('com a calçada estreita pela fachada tombada ele não atravessa o poste', () => {
    const c = new Corredor();
    c.beirada = () => 6.3;
    c.por(0, 6.3);
    let perto = 9;
    while (c.s < 20) {
      c.passo(PASSO, { ...PARADO, x: 1 }, { caixas: [], buracos: [], postes: [{ s: 10, u: 6.15, raio: 0.27, alto: 9 }] });
      if (Math.abs(c.s - 10) < 0.2) perto = Math.min(perto, Math.abs(c.u - 6.15) - 0.27);
    }
    expect(perto).toBeGreaterThan(0.2);
  });

  // x 0 é o robô; nos outros a tecla fica presa até o fim, quando ele é levado para o meio da rua.
  it.each([[0, 5], [0, 6], [0, 8], [0, 17], [0, 21], [0, 24], [1, 19], [-1, 18], [-1, 3]])('na fase inteira não treme entre a peça e o carro nem corre por dentro dela (x %i, semente %i)', async (x, semente) => {
    const pes: Pe[] = [];
    const { perigos } = sortearPercurso(semente);
    TRECHOS.forEach((_, rua) => criarMobiliario(rua, semente, perigos, pes));
    let [voltas, dentro, antes, ia] = [0, 0, 0, 0];
    const { passo } = Corredor.prototype;
    vi.spyOn(Corredor.prototype, 'passo').mockImplementation(function (this: Corredor, ...a) {
      passo.apply(this, a);
      const vai = this.u - antes;
      if (vai * ia < 0 && Math.min(Math.abs(vai), Math.abs(ia)) > 0.02) voltas++;
      [antes, ia] = [this.u, vai];
      if (!this.caiu && pes.some(p => this.y <= p.alto && Math.hypot(p.s - this.s, p.u - this.u) < p.raio + 0.05)) dentro++;
    });
    await jogar('terremoto', semente, x ? (_, { fase }) => ({ ...fase.piloto(), x }) : undefined);
    vi.restoreAllMocks();
    expect(voltas).toBeLessThan(10);
    // Sobra o vão que carro, peça e fachada fecham de vez.
    expect(dentro).toBeLessThan(20);
  }, 60_000);
});

it('as ruas não se cruzam', () => {
  const pontos = TRECHOS.flatMap((t, i) => Array.from({ length: 12 }, (_, k) => ({ i, ...noMundo(t.de + (k / 11) * t.rua.comprimento, 0) })));
  for (const a of pontos) for (const b of pontos) if (Math.abs(a.i - b.i) > 1) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(60);
});

describe('fase inteira', () => {
  /** Placar que anota cada soma de pontos e cada perda de vida. */
  const espiao = () => {
    const placar = new Placar();
    const [somas, danos]: [number[], number[]] = [[], []];
    const [somar, ferir] = [placar.somar.bind(placar), placar.ferir.bind(placar)];
    placar.somar = n => (somas.push(n), somar(n));
    placar.ferir = n => (danos.push(n), ferir(n));
    return { placar, somas, danos };
  };

  it('passa a vez pelos quatro, junta estrelas, devolve tempo e paga cada desvio uma vez só', async () => {
    const { placar, somas } = espiao();
    const cabecas: (string | null)[] = [];
    const corrida = await jogar('terremoto', 1, (_, { fase }) => ({ ...fase.piloto(), y: -1 }), {
      placar, painel: { ...PAINEL_NULO, cabecas: id => void cabecas.push(id) },
    });
    expect(corrida.fim).toBe('concluir');
    expect(corrida.segundos).toBeGreaterThan(60);
    expect(corrida.segundos).toBeLessThan(150);
    expect(cabecas).toEqual(['milo', 'ray', 'buck', 'dutch', null]);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.tempo).toBeGreaterThan(300 - corrida.segundos + 24);
    const valem = sortearPercurso(1).perigos.filter(p => p.gatilho && p.tipo !== 'vidro' && p.tipo !== 'predio').length;
    const pagos = somas.filter(n => n === 100).length;
    expect(pagos).toBeGreaterThan(valem / 2);
    expect(pagos).toBeLessThanOrEqual(valem);
  }, 60_000);

  it('quem cai na racha perde vida e volta poucos metros antes dela', async () => {
    const { placar, danos } = espiao();
    const racha = sortearPercurso(1).perigos.find(p => p.tipo === 'racha')!;
    const beira = noMundo(racha.s, 0);
    const longe = (p: { x: number; z: number }) => Math.hypot(p.x - beira.x, p.z - beira.z);
    let caiu = false;
    const corrida = await jogar('terremoto', 1, (_, { fase, personagem }) => {
      const { position } = personagem.raiz;
      caiu ||= position.y < -1;
      const c = fase.piloto();
      return !caiu && longe(position) < 12 ? { ...c, pular: false } : c;
    }, { placar });
    expect(caiu).toBe(true);
    expect(danos).toContain(0.16);
    const fundo = corrida.trilha.findIndex(p => p.y < -1);
    const volta = corrida.trilha.slice(fundo).find(p => p.y >= 0)!;
    expect(longe(volta)).toBeGreaterThan(racha.tipo === 'racha' ? racha.largura / 2 : 0);
    expect(longe(volta)).toBeLessThan(12);
    expect(corrida.fim).toBe('concluir');
  }, 60_000);

  it('quem tromba perde vida, e sem vida a fase acaba', async () => {
    const { placar, danos } = espiao();
    placar.vida = 0.3;
    const { fim } = await jogar('terremoto', 1, () => ({}), { placar });
    expect(danos).toContain(0.13);
    expect(placar.vida).toBe(0);
    expect(placar.tempo).toBeGreaterThan(0);
    expect(fim).toBe('falhar');
  }, 60_000);

  it('parado na viga, o aviso volta até o jogador rolar', async () => {
    let parado = 0;
    let onde = { x: 0, z: 0 };
    const { avisos, fim } = await jogar('terremoto', 1, (passo, { fase, personagem }) => {
      const { x, z } = personagem.raiz.position;
      if (passo % 60 === 0) {
        if (passo > 60 && Math.hypot(x - onde.x, z - onde.z) < 0.5) parado++;
        onde = { x, z };
      }
      const c = fase.piloto();
      return parado < 6 ? { ...c, acao: false } : c;
    });
    expect(fim).toBe('concluir');
    // Uma por viga, mais as repetidas enquanto ele esperava.
    expect(avisos.filter(a => a === 'ROLL!').length).toBeGreaterThanOrEqual(4);
  }, 60_000);

  it.each([5, 19, 20])('quem anda de lado ao acaso não fica preso em canto nenhum (semente %i)', async semente => {
    const sorte = new Sorteio(semente * 3);
    let x = 0;
    const corrida = await jogar('terremoto', semente, (passo, { fase, placar }) => {
      placar.vida = 1;
      if (passo % 50 === 0) x = limitar(sorte.entre(-1.6, 1.6), -1, 1);
      const c = fase.piloto();
      return { x, pular: c.pular, acao: !!c.acao && passo % 20 < 10 };
    });
    expect(corrida.fim).toBe('concluir');
    expect(corrida.segundos).toBeLessThan(130);
  }, 60_000);

  it('o relógio não acaba depois que o jogador já não manda mais', async () => {
    let ultimo = 0;
    const beira = noMundo(FENDA - 20, 0);
    await jogar('terremoto', 1, (passo, { fase, personagem }) => {
      const { x, z } = personagem.raiz.position;
      if (!ultimo && Math.hypot(x - beira.x, z - beira.z) < 3) ultimo = passo;
      return fase.piloto();
    });
    const placar = new Placar();
    placar.tempo = ultimo * PASSO + 0.5;
    expect((await jogar('terremoto', 1, undefined, { placar })).fim).toBe('concluir');
  }, 60_000);
});
