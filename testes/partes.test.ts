import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FASES } from '../src/motor/fases';
import { corridasDaParte, PARTES } from './partes';

it('as partes do robô cobrem todas as fases, sem repetir nem esquecer', () => {
  const numeros = Array.from({ length: PARTES }, (_, i) => i + 1);
  const arquivos = readdirSync(import.meta.dirname).filter(n => /^robo-\d+\.test\.ts$/.test(n));
  expect(arquivos.sort()).toEqual(numeros.map(n => `robo-${n}.test.ts`).sort());
  const corridas = numeros.flatMap(corridasDaParte).map(c => `${c.id} ${c.semente}`);
  expect(new Set(corridas).size).toBe(corridas.length);
  expect(corridas).toHaveLength(FASES.length * 6);
});
