import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Perseguidora } from '../src/fases/floresta/camera';
import { type Abalo, Abalos, QUEBRA_DO_ONIBUS } from '../src/fases/terremoto/abalos';
import { abertura, caminhoLivre } from '../src/fases/terremoto/camera';
import { Corredor, type Ordens } from '../src/fases/terremoto/corredor';
import { onda } from '../src/fases/terremoto/onda';
import { type Caixa, ONIBUS, type Perigo, sortearPercurso } from '../src/fases/terremoto/roteiro';
import { naEsquina, noMundo, PAREDE, TRECHOS } from '../src/fases/terremoto/trajeto';
import { limitar } from '../src/motor/contas';
import type { Comandos } from '../src/motor/entrada';
import { correr, type Partida } from './robo';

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
    const recuo = (caixas: Caixa[], du = 0, girada = 0) => caminhoLivre(quem, caixas, girada)(new Vector3(-quem.u, 1.3, quem.s), new Vector3(-quem.u - du, 1.5, quem.s - 3));
    const caixa: Caixa = { s: 47.6, u: 0, hs: 0.5, hu: 1, giro: 0, y0: 0, y1: 2 };
    expect(recuo([])).toBe(1);
    expect(recuo([caixa])).toBeLessThan(0.65);
    expect(recuo([{ ...caixa, y0: 1 }])).toBe(1);
    expect(recuo([{ ...caixa, y1: 0.8 }])).toBe(1);
    // Girada, um teto rente à lente já não serve: taparia as pernas dele. Um baixo ainda serve.
    expect(recuo([{ ...caixa, y1: 1.15 }])).toBe(1);
    expect(recuo([{ ...caixa, y1: 1.15 }], 0, -1.2)).toBeLessThan(0.65);
    expect(recuo([{ ...caixa, y1: 0.6 }], 0, 1.2)).toBe(1);
    quem.por(50, PAREDE - 1.4);
    expect(recuo([], 2)).toBeLessThan(0.6);
  });

  it('na esquina ela pode sair para a outra rua, mas não entrar no prédio da quina', () => {
    const { ate, de } = { ate: TRECHOS[0]!.ate, de: TRECHOS[1]!.de };
    const quem = new Corredor();
    quem.por((ate + de) / 2, 0);
    const p = noMundo(quem.s, 0);
    const livre = (longe: number, para: number) => caminhoLivre(quem, [])(new Vector3(p.x, 1.3, p.z), new Vector3(p.x + Math.sin(p.rumo + para) * longe, 1.5, p.z + Math.cos(p.rumo + para) * longe));
    // Para trás e para fora da curva é rua; para dentro, a quina.
    expect(livre(3, Math.PI)).toBe(1);
    expect(livre(3, Math.PI / 2 * TRECHOS[0]!.rua.vira)).toBe(1);
    expect(livre(12, -Math.PI / 2 * TRECHOS[0]!.rua.vira)).toBeLessThan(0.8);
  });

  it('por baixo de um prédio tombado, corredor e câmera ficam fora da parede inclinada', async () => {
    const { tombos } = sortearPercurso(1);
    for (const lado of [1, -1]) {
      const { passos } = await correrVendo(1, (quem, piloto) => (tombos.some(t => t.lado === lado && Math.abs(t.s - quem.s) < 24) ? { ...piloto, x: lado } : piloto));
      vi.restoreAllMocks();
      for (const t of tombos.filter(t => t.lado === lado)) {
        const ali = passos.filter(p => Math.abs(p.s - t.s) < 0.4).map(p => p.u * lado);
        expect(Math.max(...ali), `tombo em ${t.s.toFixed(0)}`).toBeLessThan(6.45);
        expect(Math.max(...ali)).toBeGreaterThan(4);
      }
    }
  }, 60_000);
});

describe('fila de carros', () => {
  it('a câmera passa por cima da fila de carros, menos enquanto a torre cai', async () => {
    const percurso = sortearPercurso(1);
    const torre = percurso.perigos.find(p => p.tipo === 'torre')!;
    let agora = { s: 0, u: 0 };
    const [naFila, naTorre]: [number[], number[]] = [[], []];
    const mirar = Perseguidora.prototype.mirar;
    vi.spyOn(Perseguidora.prototype, 'mirar').mockImplementation(function (this: Perseguidora, ...a) {
      const { s, u } = agora;
      if (Math.abs(Math.abs(u) - 4.9) < 0.5 && !naEsquina(s, 8)) {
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
    expect(andando).toBeGreaterThan(110);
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
