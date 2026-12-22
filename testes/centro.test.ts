import type { Material, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { PAGINAS, SEGUNDOS_POR_PAGINA } from '../src/fases/centro/creditos';
import { ALTO, ateBater, BOCA, livre, type Perigo, QUEDA, RAIO_LIVRE, sortearDescida } from '../src/fases/centro/roteiro';
import { retratar } from '../src/fases/centro/retrato';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { correr, vigiarTremida } from './robo';

const sementes = Array.from({ length: 40 }, (_, i) => i + 1);
/** Segundos do alto até a plataforma, sem mergulhar. */
const QUEDA_INTEIRA = ALTO / QUEDA;
const fora = { x: 0, y: 0 };
/** Altura em que o perigo é mais largo. */
const meio = (o: Perigo) => (o.tipo === 'jato' ? o.y - 1 : o.y);

describe('queda pelo poço', () => {
  it('sempre há por onde passar em cada altura', () => {
    for (const semente of sementes) {
      const { perigos } = sortearDescida(semente);
      for (const o of perigos) {
        const y = meio(o);
        const p = livre(perigos, y + 1, 0, 0, 3, 0.3);
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(RAIO_LIVRE);
        for (const outro of perigos) expect(ateBater(outro, p.x, y, p.z, fora), `${semente} ${o.tipo}`).toBeGreaterThan(outro === o ? 0 : -0.01);
      }
    }
  });

  it('há mais de um segundo entre um perigo e o outro', () => {
    for (const semente of sementes) {
      const alturas = sortearDescida(semente).perigos.map(o => (o.tipo === 'jato' ? o.y - 12 : o.y));
      for (let i = 1; i < alturas.length; i++) {
        const vao = alturas[i - 1]! - alturas[i]!;
        // Dois cristais da mesma barreira ficam a cinco metros e contam como um.
        if (vao > 5.01) expect(vao / QUEDA).toBeGreaterThan(1.1);
      }
    }
  });

  it('as cinco estrelas ficam dentro do poço e fora dos perigos', () => {
    for (const semente of sementes) {
      const { perigos, estrelas } = sortearDescida(semente);
      expect(estrelas).toHaveLength(5);
      for (const e of estrelas) {
        expect(Math.hypot(e.x, e.z)).toBeLessThan(RAIO_LIVRE);
        expect(e.y).toBeGreaterThan(BOCA);
        expect(e.y).toBeLessThan(ALTO);
        for (const o of perigos) if (o.tipo !== 'jato' && o.tipo !== 'carro') expect(ateBater(o, e.x, e.y, e.z, fora)).toBeGreaterThan(0);
      }
    }
  });
});

it('o retrato solta os dois acabamentos, o que está na cena e o que saiu', () => {
  const p = new Personagem('ray');
  const vistos = new Set<Material>();
  const soltos = new Set<Material>();
  const anotar = () => p.raiz.traverse(o => {
    const m = (o as Mesh).material as Material | undefined;
    if (!m || vistos.has(m)) return;
    vistos.add(m);
    m.addEventListener('dispose', () => soltos.add(m));
  });
  const retrato = retratar(p);
  anotar();
  const antes = vistos.size;
  retrato.trocar(true);
  anotar();
  expect(vistos.size).toBeGreaterThan(antes);
  retrato.soltar();
  expect(soltos.size).toBe(vistos.size);
});

describe('fase inteira', () => {
  it('quem não desvia bate, e quem bate demais cai de vez', async () => {
    const placar = new Placar();
    placar.vida = 0.1;
    // Vai atrás de cada perigo em vez de fugir.
    const { perigos } = sortearDescida(3);
    const { fim } = await correr('centro', 3, (_, { personagem }) => {
      const { x, y, z } = personagem.raiz.position;
      const o = perigos.find(p => p.tipo === 'pedra' && p.y < y);
      if (o?.tipo !== 'pedra') return {};
      return { x: Math.max(-1, Math.min(1, x - o.x)), y: Math.max(-1, Math.min(1, o.z - z)) };
    }, { placar });
    expect(fim).toBe('falhar');
  }, 30_000);

  it('sem pular nada, mostra todos os créditos e troca o tempo que sobrou por pontos', async () => {
    const corrida = await correr('centro', 2, (_, { fase, personagem }) => {
      const c = fase.piloto();
      // Na roda e nos créditos solta os botões.
      return personagem.raiz.position.y > BOCA ? c : {};
    });
    expect(corrida.fim).toBe('concluir');
    expect(corrida.segundos).toBeGreaterThan(QUEDA_INTEIRA + PAGINAS.length * SEGUNDOS_POR_PAGINA);
    expect(corrida.segundos).toBeLessThan(120);
    expect(corrida.placar.tempo).toBeLessThan(1);
    expect(corrida.placar.pontos).toBeGreaterThan(4000);
  }, 30_000);

  it.each(['terremoto', 'centro'])('%s não treme entre dois passos', async id => {
    const vigia = vigiarTremida();
    await correr(id, 4, (_, partida) => {
      vigia.olhar(partida);
      return partida.fase.piloto();
    });
    expect(vigia.tremidas).toBe(0);
  }, 60_000);
});
