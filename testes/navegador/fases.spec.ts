import { readdirSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { FichaFase } from '../../src/motor/tipos';
import { comecouAFase, estado, test } from './base';

const pastas = readdirSync('src/fases', { withFileTypes: true }).filter(e => e.isDirectory())
  // Cada parte de `--shard` escolhe os testes pela posição: a ordem tem que ser a mesma em todas.
  .sort((a, b) => a.name.localeCompare(b.name));
const fichas = await Promise.all(
  pastas.map(async ({ name }) => ((await import(`../../src/fases/${name}/ficha.ts`)) as { default: FichaFase }).default),
);

for (const { id } of fichas.filter(f => !f.oculta)) {
  test(`a fase ${id} vai do começo ao fim no navegador`, async ({ jogo: p }) => {
    await p.goto(`/?fase=${id}&semente=1&quieto=1`);
    await comecouAFase(p);
    expect((await estado(p))['fase']).toBe(id);

    const cores = await p.evaluate(() => {
      const j = window.__jogo!;
      // O motor só lê a ordem da ficha para procurar a fase seguinte, e só faz isso quando a fase conclui.
      const ficha = j.jogo.ficha!;
      j.jogo.ficha = {
        ...ficha,
        get ordem() {
          document.body.dataset['concluiu'] = 'sim';
          return ficha.ordem;
        },
      };
      j.piloto(true);
      j.avancar(180);
      // Só o meio do canvas 3D: o cubo do canto tem cores mesmo com a cena vazia.
      j.jogo.laco.quadro(0);
      const amostra = document.createElement('canvas');
      amostra.width = 64;
      amostra.height = 48;
      const g = amostra.getContext('2d')!;
      const mundo = document.querySelector<HTMLCanvasElement>('#jogo canvas')!;
      const { width: l, height: a } = mundo;
      g.drawImage(mundo, l / 4, a / 4, l / 2, a / 2, 0, 0, 64, 48);
      const { data } = g.getImageData(0, 0, 64, 48);
      const achadas = new Set<number>();
      for (let i = 0; i < data.length; i += 4) achadas.add(((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4));
      return achadas.size;
    });
    expect(cores).toBeGreaterThan(1);

    // O tempo do jogo acaba antes deste limite: o laço não fica preso numa fase sem fim.
    const fim = await p.evaluate(() => {
      const j = window.__jogo!;
      for (let i = 1; i < 36_000 && j.jogo.telaAtual === 'fase'; i++) {
        if (i % 400) j.jogo.avancar(1);
        else j.avancar(1);
      }
      return { tela: j.jogo.telaAtual, concluiu: document.body.dataset['concluiu'] === 'sim' };
    });
    expect(fim, 'a fase não chegou ao fim concluída').toEqual({ tela: 'fim', concluiu: true });
  });
}
