/**
 * Baixa as rochas CC0 do Poly Haven e grava os WebP da fenda e do poço em public/modelos/terremoto/ e centro/.
 *
 *     node blender/terremoto/texturas.mjs [pasta para guardar os originais]
 *
 * Precisa do ffmpeg no PATH ou em FFMPEG. Autores e licenças em CREDITOS.md.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const ORIGINAIS = process.argv[2] ?? join(tmpdir(), 'california-99-rochas');
const MODELOS = join(import.meta.dirname, '../../public/modelos');

/** Textura do Poly Haven, onde grava e a curva de contraste. */
const PEDIDOS = [
  { id: 'cliff_side', saida: 'terremoto/estrato', curva: '0/0 0.35/0.22 0.75/0.72 1/1' },
  { id: 'rock_06', saida: 'centro/paredao', curva: '0/0 0.3/0.18 0.7/0.72 1/1' },
];

function ffmpeg(entradas, filtro, saida, qualidade) {
  const r = spawnSync(FFMPEG, [
    '-v', 'error', '-y', ...entradas.flatMap(e => ['-i', e]), '-filter_complex', filtro, '-frames:v', '1',
    '-c:v', 'libwebp', '-quality', String(qualidade), '-compression_level', '6', saida,
  ]);
  if (r.status) throw new Error(`${saida}: ${r.stderr || r.error}`);
}

await Promise.all(
  PEDIDOS.map(async ({ id, saida, curva }) => {
    const pasta = join(ORIGINAIS, id);
    mkdirSync(pasta, { recursive: true });
    const lista = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
    const mapas = await Promise.all(
      ['Diffuse', 'AO', 'nor_gl'].map(async mapa => {
        const arquivo = join(pasta, `${mapa}.jpg`);
        if (!existsSync(arquivo)) {
          const resposta = await fetch(lista[mapa]['1k'].jpg.url);
          if (!resposta.ok) throw new Error(`${resposta.url}: ${resposta.status}`);
          writeFileSync(arquivo, Buffer.from(await resposta.arrayBuffer()));
        }
        return arquivo;
      }),
    );
    const destino = join(MODELOS, saida);
    mkdirSync(join(destino, '..'), { recursive: true });
    const [cor, sombra, relevo] = mapas;
    ffmpeg([cor, sombra], `[0]format=gbrp[c];[1]format=gbrp[s];[c][s]blend=all_mode=multiply,curves=all='${curva}'`, `${destino}.webp`, 80);
    ffmpeg([relevo], 'scale=512:512', `${destino}_relevo.webp`, 82);
  }),
);
