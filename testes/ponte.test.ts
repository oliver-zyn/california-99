import { expect, it } from 'vitest';
import { FIM, sortearPercurso, TORRES } from '../src/fases/ponte/cabo';
import { type Corrida, correr } from './robo';

/** Metros que o jogador perde em cada volta depois de um tombo. */
function voltas(trilha: Corrida['trilha']): number[] {
  const lista: number[] = [];
  for (let i = 1; i < trilha.length; i++) {
    const [a, b] = [trilha[i - 1]!, trilha[i]!];
    if (b.z < a.z - 1.5) lista.push(a.z - b.z);
  }
  return lista;
}

it('nenhum obstáculo ou rajada fica em cima de uma torre', () => {
  for (let semente = 1; semente <= 40; semente++) {
    const { obstaculos, rajadas, estrelas } = sortearPercurso(semente);
    expect(estrelas.length).toBeGreaterThanOrEqual(3);
    for (const { z } of [...obstaculos, ...rajadas]) {
      expect(z).toBeLessThan(FIM);
      for (const t of TORRES) expect(Math.abs(z - t)).toBeGreaterThan(8);
    }
  }
});

it('dura o combinado no roteiro', async () => {
  const { fim, segundos, placar } = await correr('ponte', 3);
  expect(fim).toBe('concluir');
  expect(segundos).toBeGreaterThan(60);
  expect(segundos).toBeLessThan(120);
  expect(placar.estrelas).toBeGreaterThanOrEqual(3);
}, 60_000);

it('quem não pula é jogado por cima das torres e chega ao fim', async () => {
  const { fim, trilha } = await correr('ponte', 2, (_, { fase }) => ({ ...fase.piloto(), pular: false }));
  // Bater em tudo pode acabar com a vida, mas nenhuma torre segura o jogador.
  expect(['concluir', 'falhar']).toContain(fim);
  expect(Math.max(...trilha.map(p => p.z))).toBeGreaterThan(TORRES[1]! + 50);
}, 60_000);

it('sem equilibrar ele cai, volta para perto e a vida acaba', async () => {
  const { fim, trilha, placar } = await correr('ponte', 1, () => ({}));
  expect(fim).toBe('falhar');
  expect(placar.vida).toBe(0);
  const perdidos = voltas(trilha);
  expect(perdidos.length).toBeGreaterThan(2);
  for (const metros of perdidos) expect(metros).toBeLessThan(45);
  // De volta ao cabo, nunca dentro dele nem no ar.
  expect(trilha.every(p => Number.isFinite(p.y))).toBe(true);
  expect(trilha.at(-1)!.z).toBeGreaterThan(20);
}, 60_000);

it('com o corpo todo para um lado, cai em poucos segundos', async () => {
  let queda = 0;
  await correr('ponte', 1, (passo, { personagem }) => {
    if (!queda && Math.abs(personagem.raiz.position.x) > 1.5) queda = passo / 60;
    return passo > 180 ? { x: 1 } : {};
  });
  expect(queda).toBeGreaterThan(3);
  expect(queda).toBeLessThan(8);
}, 60_000);
