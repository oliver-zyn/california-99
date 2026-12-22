import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Libelula } from '../src/fases/libelula/libelula';
import { rota, sortearPercurso } from '../src/fases/libelula/percurso';
import { CEU, Trajeto } from '../src/fases/libelula/trajeto';
import { Voo } from '../src/fases/libelula/voo';
import { Esfera } from '../src/motor/painel/instrumentos';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';
import { correr } from './robo';

afterEach(() => vi.restoreAllMocks());

describe('abertura e painel', () => {
  it('pular a abertura corta para o voo, sem arrastar a libélula, e vale os mesmos pontos', async () => {
    const [inteira, pulada] = [new Placar(), new Placar()];
    let maior = 0;
    const toda = await correr('libelula', 1, undefined, { placar: inteira, quieto: false });
    const curta = await correr('libelula', 1, (passo, { fase, personagem }) => {
      // No meio do caminho entre dois passos ela está perto de um dos dois, nunca solta no vazio.
      fase.desenhar(0, 0);
      const de = personagem.raiz.position.clone();
      fase.desenhar(1, 0);
      const ate = personagem.raiz.position.clone();
      maior = Math.max(maior, de.distanceTo(ate));
      return passo === 30 ? { pular: true } : fase.piloto();
    }, { placar: pulada, quieto: false });
    expect(maior).toBeGreaterThan(0);
    expect(maior).toBeLessThan(1.5);
    expect(pulada.pontos).toBe(inteira.pontos);
    expect(curta.segundos).toBeLessThan(toda.segundos - 3);
  });

  it('mostra a esfera e as três linhas desde o primeiro quadro, e devolve tempo no fim', async () => {
    const localizar = vi.spyOn(PAINEL_NULO, 'localizar');
    const linhas = vi.fn();
    const placar = new Placar();
    const devolver = vi.spyOn(placar, 'devolverTempo');
    let antesDoVoo = 0;
    const r = await correr('libelula', 1, (passo, { fase }) => {
      if (passo === 0) antesDoVoo = linhas.mock.calls.length;
      return fase.piloto();
    }, { placar, painel: { ...PAINEL_NULO, localizar, linhas } });
    expect(r.fim).toBe('concluir');
    expect(localizar.mock.calls[0]![2]).toBeInstanceOf(Esfera);
    expect(antesDoVoo).toBeGreaterThan(0);
    for (const [l] of linhas.mock.calls as [readonly (readonly [string, string])[]][]) {
      expect(l.map(x => x[1])).toEqual(['ALTITUDE', 'AIRSPEED', 'HEADING']);
      expect(Number.parseInt(l[2]![0], 10)).toBeGreaterThanOrEqual(0);
      expect(Number.parseInt(l[2]![0], 10)).toBeLessThan(360);
    }
    expect(devolver).toHaveBeenCalledWith(60);
  });

  it('a fase ordena as asas a cada desenho', async () => {
    const ordenar = vi.spyOn(Libelula.prototype, 'ordenarAsas');
    const r = await correr('libelula', 1);
    expect(ordenar.mock.calls.length).toBeGreaterThanOrEqual(r.trilha.length);
  });
});

describe('sólidos', () => {
  const [p, fora] = [new Vector3(), new Vector3()];

  it('nada bate no ar acima do que se vê dos guindastes e andaimes', () => {
    for (let semente = 1; semente <= 12; semente++) {
      const t = new Trajeto(semente);
      const { estruturas, solidos } = sortearPercurso(t, semente);
      for (const e of estruturas) {
        const altos = e.tipo === 'guindaste' ? [[e.u, e.y + 13]] : e.tipo === 'andaime' ? e.torres.map(u => [u, Math.max(...e.vigas) + 16]) : [];
        for (const [u, topo] of altos as [number, number][]) {
          for (const acima of [3, 10, 40]) {
            t.ponto(e.s, u, 0, p).setY(topo + acima);
            expect(solidos.menor(p, e.s, fora)).toBeGreaterThan(Math.min(acima, 2.5) - 0.01);
          }
        }
      }
    }
  });

  it('a rota passa longe dos balões e discos, mesmo balançando', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const { voadores, passagens } = sortearPercurso(new Trajeto(semente), semente);
      for (const o of voadores) {
        if (o.tipo === 'dirigivel') continue;
        for (let s = o.s - o.raio - 4; s <= o.s + o.raio + 4; s++) {
          const c = rota(passagens, s);
          const alto = o.tipo === 'balao' ? o.raio * 1.25 : o.raio * 0.36;
          // Tamanho do sólido, com a folga do corpo, da asa aberta e do balanço.
          const k = Math.hypot((c.u - o.u) / (o.raio + 3), (c.v - o.v) / (alto + 2.2), (s - o.s) / (o.raio + 2));
          expect(k, `semente ${semente} ${o.tipo} s ${o.s.toFixed(0)}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('atropelar um balão ou disco tira vida', async () => {
    const semente = 3;
    const { voadores } = sortearPercurso(new Trajeto(semente), semente);
    const perto = voadores.filter(o => o.tipo !== 'dirigivel' && o.s > CEU + 120 && o.s < 1900 && Math.abs(o.u) < 32 && Math.abs(o.v) < 24);
    expect(perto.length).toBeGreaterThan(2);
    const placar = new Placar();
    const t = new Trajeto(semente);
    const onde = (x: number, z: number, y: number) => {
      let [melhor, menor] = [0, Infinity];
      for (let s = 0; s < 2800; s += 2) {
        const d = Math.hypot(t.ponto(s, 0, 0, p).x - x, p.z - z);
        if (d < menor) [menor, melhor] = [d, s];
      }
      t.ponto(melhor, 0, 0, p);
      const rumo = t.rumo(melhor);
      return { s: melhor, u: (x - p.x) * Math.cos(rumo) - (z - p.z) * Math.sin(rumo), v: y - t.altura(melhor) };
    };
    let antes = 1;
    await correr('libelula', semente, (_, { fase, personagem: { raiz: { position: q } } }) => {
      const eu = onde(q.x, q.z, q.y);
      if (eu.s < CEU + 60) antes = placar.vida;
      const alvo = eu.s < CEU + 60 ? undefined : perto.filter(o => o.s > eu.s + 2).sort((a, b) => a.s - b.s)[0];
      if (!alvo) return fase.piloto();
      return { x: Math.max(-1, Math.min(1, (eu.u - alvo.u) * 0.3)), y: Math.max(-1, Math.min(1, (alvo.v - eu.v) * 0.3)) };
    }, { placar });
    expect(placar.vida).toBeLessThan(antes - 0.1);
  });
});

describe('voo', () => {
  it('acelerar leva mais longe no mesmo tempo', () => {
    const [calmo, rapido] = [new Voo(new Trajeto(1)), new Voo(new Trajeto(1))];
    for (const v of [calmo, rapido]) v.por(0, 0, 0, 29);
    for (let i = 0; i < 120; i++) {
      calmo.passo(1 / 60, { x: 0, y: 0, tombar: false, acelerar: false });
      rapido.passo(1 / 60, { x: 0, y: 0, tombar: false, acelerar: true });
    }
    expect(rapido.s - calmo.s).toBeGreaterThan(12);
  });
});
