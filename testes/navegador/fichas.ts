import { readdirSync } from 'node:fs';
import type { FichaFase } from '../../src/motor/tipos';

const pastas = readdirSync('src/fases', { withFileTypes: true }).filter(e => e.isDirectory())
  // Cada parte de `--shard` escolhe os testes pela posição: a ordem tem que ser a mesma em todas.
  .sort((a, b) => a.name.localeCompare(b.name));
const todas = await Promise.all(
  pastas.map(async ({ name }) => ((await import(`../../src/fases/${name}/ficha.ts`)) as { default: FichaFase }).default),
);

/** As fases do jogo, na ordem. A de exemplo e as em obras ficam de fora. */
export const FICHAS = todas.filter(f => !f.oculta).sort((a, b) => a.ordem - b.ordem);
