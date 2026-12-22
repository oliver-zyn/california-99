import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = 'public/modelos';
const LIMITE = 15_000_000;

const peso = (pasta: string) =>
  readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .map(nome => statSync(join(pasta, nome)))
    .reduce((soma, s) => soma + (s.isFile() ? s.size : 0), 0);

// `personagens` não é de uma fase: carrega uma vez, para o jogo inteiro.
const fases = existsSync(RAIZ)
  ? readdirSync(RAIZ, { withFileTypes: true }).filter(e => e.isDirectory() && e.name !== 'personagens')
  : [];

describe('peso dos modelos', () => {
  it('nenhuma fase passa de 15 MB', () => {
    const pesadas = fases.map(e => [e.name, peso(join(RAIZ, e.name))] as const).filter(([, bytes]) => bytes > LIMITE);
    expect(pesadas).toEqual([]);
  });
});
