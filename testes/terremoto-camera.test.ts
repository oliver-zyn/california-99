import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Perseguidora, type Vista } from '../src/fases/floresta/camera';
import { type Abalo, Abalos, QUEBRA_DO_ONIBUS } from '../src/fases/terremoto/abalos';
import { abertura, caminhoLivre, espelho, longeDaParede, planoEm, vistaDeCostas, vistaDoPlano } from '../src/fases/terremoto/camera';
import { Corredor, type Ordens } from '../src/fases/terremoto/corredor';
import { onda } from '../src/fases/terremoto/onda';
import { type Caixa, caixasDe, DISPARADA, noCaminho, ONIBUS, type Perigo, REACAO, SEM_COMANDO, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { MARGEM, naEsquina, PAREDE, TRECHOS } from '../src/fases/terremoto/trajeto';
import { limitar } from '../src/motor/contas';
import type { Comandos } from '../src/motor/entrada';
import { correr, type Partida } from './robo';

const DEPOIS_DO_PLANO = 13;

/** Joga a fase com o corredor à vista: `mandar` recebe onde ele está na rua. */
async function correrVendo(semente: number, mandar: (quem: Corredor, piloto: Partial<Comandos>, partida: Partida) => Partial<Comandos>) {
  let quem = new Corredor();
  const passos: { s: number; u: number; x: number }[] = [];
  const passo = Corredor.prototype.passo;
  vi.spyOn(Corredor.prototype, 'passo').mockImplementation(function (this: Corredor, dt, o: Ordens, terreno) {
    quem = this;
    passo.call(this, dt, o, terreno);
    passos.push({ s: this.s, u: this.u, x: o.x });
  });
  const corrida = await correr('terremoto', semente, (_, partida) => mandar(quem, partida.fase.piloto(), partida));
  return { corrida, passos };
}

/** Empurra para o lado `x` da tela como quem acabou de apertar: solta por um passo antes. */
function aperta() {
  let antes = false;
  return (vale: boolean, x: number, piloto: Partial<Comandos>): Partial<Comandos> => {
    const comecou = vale && !antes;
    antes = vale;
    return vale ? { ...piloto, x: comecou ? 0 : x } : piloto;
  };
}

afterEach(() => void vi.restoreAllMocks());

describe('câmera do terremoto', () => {
  const comecou = (p: Partial<Perigo>, t = 1) => ({ p: { s: 100, u: 0, ...p }, t }) as Abalo;

  it('abre para medir pulo, viga e poste, e só quando eles já começaram', () => {
    for (const tipo of ['racha', 'viga', 'poste'] as const) {
      expect(abertura([comecou({ tipo })], 90), tipo).toBeGreaterThan(0.6);
      expect(abertura([comecou({ tipo })], 70), tipo).toBe(0);
      expect(abertura([comecou({ tipo })], 107), tipo).toBe(0);
      expect(abertura([comecou({ tipo }, -1)], 90), tipo).toBe(0);
    }
    expect(abertura([comecou({ tipo: 'carro' })], 90)).toBe(0);
  });

  it('encolhe antes de entrar em carro, bloco ou parede, e ignora o que passa por cima', () => {
    const quem = new Corredor();
    quem.por(50, 0);
    // Na reta de rumo zero, `s` anda em +Z e `u` em −X.
    const recuo = (caixas: Caixa[], du = 0) => caminhoLivre(quem, 0, caixas)(new Vector3(0, 1.3, 0), new Vector3(-du, 1.5, -3));
    const caixa: Caixa = { s: 47.6, u: 0, hs: 0.5, hu: 1, giro: 0, y0: 0, y1: 2 };
    expect(recuo([])).toBe(1);
    expect(recuo([caixa])).toBeLessThan(0.65);
    expect(recuo([{ ...caixa, y0: 1 }])).toBe(1);
    expect(recuo([{ ...caixa, y1: 0.8 }])).toBe(1);
    quem.por(50, PAREDE - 1.4);
    expect(recuo([], 2)).toBeLessThan(0.6);
  });

  it('pela calçada, nenhum ângulo cai dentro do prédio', () => {
    const { planos } = sortearPercurso(1);
    const vistas: Vista[] = [0, 1, 2, 3].map(i => vistaDeCostas(i, 0, 1));
    for (const p of planos) for (const k of [0, 0.5, 0.99]) vistas.push(vistaDoPlano(p, p.de + (p.ate - p.de) * k));
    for (const u of [-7.6, 7.6]) {
      for (const v of vistas) {
        const { volta, distancia } = longeDaParede(v, u, MARGEM);
        expect(Math.abs(u + Math.sin(volta) * distancia), `u ${u} volta ${v.volta.toFixed(2)}`).toBeLessThan(PAREDE - 0.4);
      }
      expect(longeDaParede(vistas[1]!, 0, MARGEM)).toEqual(vistas[1]);
    }
  });

  it('por baixo de um prédio tombado, corredor e câmera ficam fora da parede inclinada', async () => {
    const percurso = sortearPercurso(1);
    const { tombos } = percurso;
    for (const lado of [1, -1]) {
      const apertar = aperta();
      let sentido = 1;
      const { passos } = await correrVendo(1, (quem, piloto) => {
        const perto = tombos.some(t => t.lado === lado && Math.abs(t.s - quem.s) < 24);
        const c = apertar(perto, lado * sentido, piloto);
        if (perto && c.x === 0) sentido = espelho(percurso, quem.s);
        return c;
      });
      vi.restoreAllMocks();
      for (const t of tombos.filter(t => t.lado === lado)) {
        const ali = passos.filter(p => Math.abs(p.s - t.s) < 0.4).map(p => p.u * lado);
        expect(Math.max(...ali), `tombo em ${t.s.toFixed(0)}`).toBeLessThan(6.45);
        expect(Math.max(...ali)).toBeGreaterThan(4);
      }
    }
  }, 60_000);

  it('corta em cada troca de ângulo marcada, e em nenhum outro lugar', async () => {
    const percurso = sortearPercurso(1);
    const marcados = [...percurso.cortes, ...percurso.planos.flatMap(p => [p.de, p.ate])];
    let agora = 0;
    const cortes: number[] = [];
    vi.spyOn(Perseguidora.prototype, 'cortar').mockImplementation(() => void cortes.push(agora));
    await correrVendo(1, (quem, piloto) => ((agora = quem.s), piloto));
    for (const m of marcados) expect(cortes.some(s => s > m - 1 && s < m + 2.5), `corte em ${m.toFixed(0)}`).toBe(true);
    for (const s of cortes.filter(s => s > 6)) expect(marcados.some(m => s > m - 1 && s < m + 2.5), `corte solto em ${s.toFixed(0)}`).toBe(true);
  }, 60_000);
});

describe('comando com a câmera de frente', () => {
  it.each([[10, 1], [16, 1], [6, -1], [10, -1]])('quem anda para o lado num plano, ou logo depois dele, não se machuca no que não vê (semente %i, lado %i)', async (semente, lado) => {
    const { planos } = sortearPercurso(semente);
    const batidas: string[] = [];
    const apertar = aperta();
    const { corrida, passos } = await correrVendo(semente, (quem, piloto, { placar }) => {
      const noPlano = planos.some(p => quem.s >= p.de && quem.s < p.ate + DEPOIS_DO_PLANO);
      if (noPlano && placar.vida < 1) batidas.push(`s ${quem.s.toFixed(0)} u ${quem.u.toFixed(1)}`);
      placar.vida = 1;
      return apertar(noPlano, lado, piloto);
    });
    expect(batidas).toEqual([]);
    expect(Math.max(...passos.map(p => Math.abs(p.u)))).toBeGreaterThan(5);
    expect(corrida.fim).toBe('concluir');
  }, 60_000);

  it('a direita do controle é a direita da tela nos planos de frente', async () => {
    const percurso = sortearPercurso(1);
    const apertar = aperta();
    const { passos } = await correrVendo(1, (quem, piloto) => apertar(!!planoEm(percurso, quem.s), 1, piloto));
    const deFrente = percurso.planos.filter(p => p.angulo === 'frente');
    expect(deFrente.length).toBeGreaterThanOrEqual(3);
    for (const { de, ate } of deFrente) {
      expect(espelho(percurso, (de + ate) / 2)).toBe(-1);
      const mandou = passos.filter(p => p.s > de + 0.5 && p.s < ate - 0.5 && p.x);
      expect(mandou.length).toBeGreaterThan(10);
      for (const { x } of mandou) expect(x).toBe(-1);
    }
    for (const { de, ate } of percurso.planos.filter(p => p.angulo === 'lado')) {
      for (const { x } of passos.filter(p => p.s > de + 0.5 && p.s < ate - 0.5 && p.x)) expect(x).toBe(1);
    }
  }, 60_000);

  it.each([1, -1])('com a tecla segurada desde antes do corte, ele segue para onde ia (lado %i)', async lado => {
    const planos = sortearPercurso(2).planos.filter(p => p.angulo === 'frente');
    const fim = new Map<number, number>();
    await correrVendo(2, (quem, piloto, { placar }) => {
      placar.vida = 1;
      const p = planos.find(p => quem.s > p.de - 4 && quem.s < p.ate);
      if (p) fim.set(p.de, quem.u);
      return p ? { ...piloto, x: lado } : piloto;
    });
    expect(fim.size).toBe(planos.length);
    for (const [de, u] of fim) expect(u * lado, `plano em ${de.toFixed(0)}`).toBeGreaterThan(0);
  }, 60_000);

  it('no plano de lado, a câmera nunca passa à frente dele', () => {
    for (const p of sortearPercurso(1).planos.filter(p => p.angulo === 'lado')) {
      for (const k of [0, 0.5, 0.99]) expect(Math.cos(vistaDoPlano(p, p.de + (p.ate - p.de) * k).volta)).toBeGreaterThanOrEqual(0);
    }
  });

  it('RAY não sai do meio enquanto o ônibus vem atrás dele, e depois obedece', async () => {
    const { de } = TRECHOS[1]!;
    const { passos } = await correrVendo(1, (quem, piloto) => (quem.s > de - 1 && quem.s < de + SEM_COMANDO + 8 ? { ...piloto, x: 1 } : piloto));
    const sozinho = passos.filter(p => p.s > de + 6 && p.s < de + SEM_COMANDO - 1);
    expect(Math.max(...sozinho.map(p => Math.abs(p.u)))).toBeLessThan(1);
    expect(Math.max(...passos.filter(p => p.s > de + SEM_COMANDO && p.s < de + SEM_COMANDO + 8).map(p => p.u))).toBeGreaterThan(2);
  }, 60_000);
});

describe('o que está fora da tela', () => {
  it('só raspa perto dos planos: no resto da rua carro parado e bloco derrubam', () => {
    let [raspam, derrubam] = [0, 0];
    for (let semente = 1; semente <= 20; semente++) {
      const { perigos, planos } = sortearPercurso(semente);
      for (const p of perigos.filter(p => (p.tipo === 'carro' || p.tipo === 'bloco') && !noCaminho(p))) {
        const raspa = caixasDe(p).map(c => !!c.raspa);
        if (planos.some(o => p.s >= o.de && p.s <= o.ate + DISPARADA * REACAO)) {
          expect(raspa, `semente ${semente}: ${p.tipo} em ${p.s.toFixed(0)}`).not.toContain(false);
          raspam++;
        } else if (planos.every(o => p.s < o.de - 4 || p.s > o.ate + DISPARADA * REACAO + 4)) {
          expect(raspa, `semente ${semente}: ${p.tipo} em ${p.s.toFixed(0)}`).not.toContain(true);
          derrubam++;
        }
      }
    }
    expect(raspam).toBeGreaterThan(100);
    expect(derrubam).toBeGreaterThan(raspam);
  });

  it('o que raspa empurra para o lado e deixa passar', () => {
    const quem = new Corredor();
    quem.por(50, 4);
    let tombos = 0;
    quem.aoTrombar = () => void tombos++;
    const carro: Caixa = { s: 56, u: 4.2, hs: 2, hu: 0.9, giro: 0, y0: 0, y1: 2, raspa: true };
    for (let i = 0; i < 120; i++) quem.passo(1 / 60, { x: 0, y: 0, pular: false, segurandoPulo: false, rolar: false, disparar: false }, { caixas: [carro], buracos: [] });
    expect(quem.s).toBeGreaterThan(60);
    expect(tombos).toBe(0);
  });

  it('a câmera passa por cima da fila de carros, menos enquanto a torre cai', async () => {
    const percurso = sortearPercurso(1);
    const torre = percurso.perigos.find(p => p.tipo === 'torre')!;
    let agora = { s: 0, u: 0 };
    const [naFila, naTorre]: [number[], number[]] = [[], []];
    const mirar = Perseguidora.prototype.mirar;
    vi.spyOn(Perseguidora.prototype, 'mirar').mockImplementation(function (this: Perseguidora, ...a) {
      const { s, u } = agora;
      if (Math.abs(Math.abs(u) - 4.9) < 0.5 && !naEsquina(s, 8) && !planoEm(percurso, s)) {
        if (s > torre.s - 7 && s < torre.s + 6) naTorre.push(a[3].altura);
        else if (Math.abs(s - torre.s) > 40) naFila.push(a[3].altura);
      }
      mirar.apply(this, a);
    });
    await correrVendo(1, (quem, piloto, { fase, placar }) => {
      placar.vida = 1;
      agora = { s: quem.s, u: quem.u };
      fase.desenhar(1, 1 / 60);
      return Math.abs(quem.s - torre.s) < 20 || quem.s > 200 ? { ...piloto, x: limitar(4.9 * (quem.s > 200 ? 1 : torre.lado) - quem.u, -1, 1) } : piloto;
    });
    expect(naFila.length).toBeGreaterThan(100);
    expect(naFila.sort((a, b) => a - b)[naFila.length >> 1]).toBeGreaterThan(2.3);
    expect(naTorre.length).toBeGreaterThan(10);
    expect(Math.max(...naTorre)).toBeLessThan(2.1);
  }, 60_000);
});

describe('perigos em movimento', () => {
  it('a traseira do ônibus já empurra enquanto passa por RAY', () => {
    const p = sortearPercurso(1).perigos.find(p => p.tipo === 'onibus')!;
    const abalos = new Abalos([p]);
    const quem = new Corredor();
    quem.por(p.s - p.gatilho, 0);
    let andando = 0;
    for (let t = 0; t < p.dura - 0.1; t += 1 / 60) {
      quem.s += 7 / 60;
      abalos.passo(1 / 60, quem);
      if (t < QUEBRA_DO_ONIBUS - 0.1) expect(abalos.caixas).toEqual([]);
      else if (abalos.caixas.some(c => c.suave && c.hs === ONIBUS.hs / 2)) andando++;
    }
    expect(andando).toBeGreaterThan(120);
  });

  it('a chuva de vidro fere só quem passa por baixo dela', async () => {
    const vidro = sortearPercurso(1).perigos.find(p => p.tipo === 'vidro')!;
    if (vidro.tipo !== 'vidro') return;
    const passar = async (lado: number) => {
      let feridas = 0;
      await correrVendo(1, (quem, piloto, { placar }) => {
        const embaixo = quem.s > vidro.s && quem.s < vidro.ate;
        if (embaixo && placar.vida < 0.96 && placar.vida > 0.94) feridas++;
        placar.vida = 1;
        return quem.s > vidro.s - 10 && embaixo ? { ...piloto, x: limitar((lado * 2.2 - quem.u) * 2, -1, 1) } : piloto;
      });
      vi.restoreAllMocks();
      return feridas;
    };
    expect(await passar(vidro.lado)).toBeGreaterThan(1);
    expect(await passar(-vidro.lado)).toBe(0);
  }, 60_000);

  it('a onda do chão se apaga quando a fase acaba, para não balançar a seguinte', async () => {
    let maior = 0;
    await correrVendo(1, (_, piloto) => ((maior = Math.max(maior, onda.crista.value.w)), piloto));
    expect(maior).toBeGreaterThan(0.1);
    expect(onda.crista.value.w).toBe(0);
    expect(onda.forca.value).toBe(0);
  }, 60_000);
});
