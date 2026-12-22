/**
 * Baixa as texturas CC0 do Poly Haven, acerta a cor para a da época e grava os WebP em public/modelos/floresta/.
 *
 *     node blender/floresta/texturas.mjs [pasta para guardar os originais]
 *
 * Precisa do ffmpeg no PATH ou em FFMPEG. Autores e licenças em CREDITOS.md.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const ORIGINAIS = process.argv[2] ?? join(tmpdir(), 'california-99-texturas');
const SAIDA = join(import.meta.dirname, '../../public/modelos/floresta');
mkdirSync(SAIDA, { recursive: true });

/** Mapas de cada textura, com o nome que o Poly Haven usa. */
const PEDIDOS = {
  metasequoia_bark: ['Diffuse', 'nor_gl', 'AO'],
  forrest_ground_01: ['Diffuse', 'nor_gl', 'AO'],
  brown_mud_leaves_01: ['Diffuse'],
  mossy_rock: ['Diffuse', 'nor_gl', 'AO'],
  lichen_rock: ['Diffuse', 'nor_gl', 'AO'],
  old_planks_02: ['Diffuse', 'nor_gl', 'AO'],
  fir_tree_01: ['twig_diff', 'twig_alpha'],
  fern_02: ['Diffuse', 'Alpha'],
  grass_medium_01: ['Diffuse', 'Alpha'],
};

const arquivo = (id, mapa) => join(ORIGINAIS, id, `${mapa}.${/alpha/i.test(mapa) ? 'png' : 'jpg'}`);

await Promise.all(
  Object.entries(PEDIDOS).map(async ([id, mapas]) => {
    if (mapas.every(m => existsSync(arquivo(id, m)))) return;
    const lista = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
    mkdirSync(join(ORIGINAIS, id), { recursive: true });
    for (const m of mapas) {
      const { url } = lista[m]['1k'][/alpha/i.test(m) ? 'png' : 'jpg'];
      writeFileSync(arquivo(id, m), Buffer.from(await (await fetch(url)).arrayBuffer()));
    }
  }),
);

function ffmpeg(entradas, filtro, saida, qualidade = 82) {
  const r = spawnSync(FFMPEG, [
    '-v', 'error', '-y', ...entradas.flatMap(e => ['-i', e]), '-filter_complex', filtro, '-frames:v', '1',
    '-c:v', 'libwebp', '-quality', String(qualidade), '-compression_level', '6', join(SAIDA, saida),
  ]);
  if (r.status) throw new Error(`${saida}: ${r.stderr || r.error}`);
}

/** Cor × oclusão, com canais e contraste acertados. `cores` multiplica vermelho, verde e azul. */
function cor(id, saida, cores, { contraste = 1.15, brilho = 0, saturacao = 1.1, lado = 1024, qualidade = 80, curva = '0/0 1/1', verde = '0/0 1/1', azul = '0/0 1/1' } = {}) {
  const [r, g, b] = cores;
  ffmpeg(
    [arquivo(id, 'Diffuse'), ...(PEDIDOS[id].includes('AO') ? [arquivo(id, 'AO')] : [])],
    `${PEDIDOS[id].includes('AO') ? '[1:v]format=gbrp[ao];[0:v]format=gbrp[c];[c][ao]blend=all_mode=multiply' : '[0:v]format=gbrp'},` +
      `colorchannelmixer=rr=${r}:gg=${g}:bb=${b},eq=contrast=${contraste}:brightness=${brilho}:saturation=${saturacao},curves=all='${curva}',curves=green='${verde}':blue='${azul}',scale=${lado}:${lado}:flags=lanczos`,
    saida,
    qualidade,
  );
}

const relevo = (id, saida, lado = 1024) => ffmpeg([arquivo(id, 'nor_gl')], `scale=${lado}:${lado}:flags=lanczos`, saida, 84);

// O líquen amarelo da casca vira casca clara.
cor('metasequoia_bark', 'casca.webp', [1.62, 1.14, 0.62], { contraste: 1.3, brilho: 0.07, saturacao: 1.25, curva: '0/0 0.5/0.5 0.75/0.62 1/0.66', verde: '0/0 0.3/0.3 0.45/0.35 1/0.4', azul: '0/0 0.1/0.08 1/0.22' });
relevo('metasequoia_bark', 'casca_relevo.webp');
cor('forrest_ground_01', 'musgo.webp', [0.95, 1.08, 0.34], { contraste: 1.5, brilho: 0.04, saturacao: 1.35 });
relevo('forrest_ground_01', 'musgo_relevo.webp', 512);
cor('brown_mud_leaves_01', 'terra.webp', [0.82, 0.8, 0.6], { contraste: 1.2, brilho: -0.06 });
cor('mossy_rock', 'pedra.webp', [1.12, 0.92, 0.66], { contraste: 1.2, saturacao: 0.8 });
relevo('mossy_rock', 'pedra_relevo.webp');
// O líquen branco vira pedra clara: na mina não nasce nada.
cor('lichen_rock', 'mina.webp', [1.5, 1.36, 1.18], { contraste: 1.15, brilho: 0.08, saturacao: 0.45, curva: '0/0 0.25/0.33 0.45/0.42 0.7/0.46 1/0.5' });
relevo('lichen_rock', 'mina_relevo.webp');
cor('old_planks_02', 'tabua.webp', [1.1, 0.98, 0.84], { contraste: 1.25, lado: 512 });
relevo('old_planks_02', 'tabua_relevo.webp', 512);

// Recortes com transparência, sem mexer na cor: o material tinge cada planta.
const RECORTE = 'format=gbrp[c];[1:v]format=gray,scale=1024:1024[a];[c][a]alphamerge,format=yuva420p';
ffmpeg([arquivo('fir_tree_01', 'twig_diff'), arquivo('fir_tree_01', 'twig_alpha')], `[0:v]${RECORTE}`, 'ramos.webp', 82);
ffmpeg([arquivo('fern_02', 'Diffuse'), arquivo('fern_02', 'Alpha')], `[0:v]${RECORTE}`, 'samambaia.webp', 82);
ffmpeg([arquivo('grass_medium_01', 'Diffuse'), arquivo('grass_medium_01', 'Alpha')], `[0:v]${RECORTE}`, 'capim.webp', 82);
