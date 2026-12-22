import { expect, it } from 'vitest';
import { dentroDaMata } from '../src/fases/flores/campo';
import { DIRIGIVEL, livre, sortearCeu } from '../src/fases/flores/ceu';
import { BORDA, caminho, FIM, sortearMata } from '../src/fases/flores/mata';
import { Sorteio } from '../src/motor/sorteio';
import { Vector2 } from 'three';
import { correr } from './robo';

const SEMENTES = Array.from({ length: 40 }, (_, i) => i + 1);

it('sempre há por onde passar entre os troncos, até a última estrela', () => {
  for (const semente of SEMENTES) {
    const { arvores, ultima } = sortearMata(semente);
    expect(dentroDaMata(ultima.x, ultima.z)).toBe(1);
    for (let z = BORDA - 10; z <= FIM; z += 0.5) {
      const x = caminho(z, semente);
      const folga = Math.min(...arvores.map(a => Math.hypot(a.x - x, a.z - z) - a.raio));
      expect(folga).toBeGreaterThan(0.8);
    }
  }
});

it('nenhum dirigível, avião ou bando nasce no caminho livre do céu', () => {
  const p = new Vector2();
  for (const semente of SEMENTES) {
    const { perigos } = sortearCeu(semente);
    expect(new Set(perigos.map(o => o.tipo)).size).toBe(3);
    for (const o of perigos) {
      livre(o.y, semente, p);
      // Distância até o eixo, para o lado: é onde o dirigível é fino.
      const lado = Math.abs((p.x - o.x) * Math.cos(o.rumo) - (p.y - o.z) * Math.sin(o.rumo));
      if (o.tipo === 'dirigivel') expect(lado).toBeGreaterThan(DIRIGIVEL.raio + 1);
      else expect(Math.hypot(p.x - o.x, p.y - o.z)).toBeGreaterThan(6);
    }
  }
});

it('dura o combinado no roteiro', async () => {
  const { fim, segundos, placar } = await correr('flores', 3);
  expect(fim).toBe('concluir');
  expect(segundos).toBeGreaterThan(60);
  expect(segundos).toBeLessThan(120);
  expect(placar.estrelas).toBeGreaterThanOrEqual(3);
}, 60_000);

it('comando à toa não tira ninguém do mapa nem põe dentro de um tronco', async () => {
  const s = new Sorteio(5);
  const { arvores } = sortearMata(2);
  let comando = {};
  const { trilha } = await correr('flores', 2, (passo, { fase }) => {
    if (passo > 60 * 85) return fase.piloto();
    if (passo % 40 === 0) comando = { x: s.entre(-1, 1), y: s.entre(-0.4, 1), pular: s.chance(0.3), especial: s.chance(0.4) };
    return comando;
  });
  const fora = trilha.filter(p => !(Math.abs(p.x) < 90 && p.z > -60 && p.z < FIM + 12 && p.y > -1));
  const dentro = trilha.filter(p => p.y < 0.01 && arvores.some(a => Math.hypot(a.x - p.x, a.z - p.z) < a.raio + 0.2));
  expect(fora).toEqual([]);
  expect(dentro).toEqual([]);
}, 60_000);

it('quem não desvia se machuca na queda, mas sempre chega ao campo', async () => {
  for (const semente of [1, 2, 3]) {
    const { fim, placar } = await correr('flores', semente, (passo, { fase }) => (passo < 60 * 32 ? {} : fase.piloto()));
    expect(fim).toBe('concluir');
    // Quem não encosta em nada chega à estrela já recuperado do pouso.
    expect(placar.vida).toBeLessThan(0.9);
  }
}, 60_000);
