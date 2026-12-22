import { type DataTexture, EquirectangularReflectionMapping } from 'three';
import { degrau, misturar } from '../contas';
import { criarCeu, texturaDeNuvens, type Ceu } from '../efeitos/ceu';
import { compartilhar, pintarTextura } from '../efeitos/texturas';

export const criarCeuDosMenus = (): Ceu =>
  criarCeu({
    topo: '#1c2488',
    horizonte: '#343fae',
    nuvem: '#b9bcf4',
    sombraDaNuvem: '#5a63c4',
    cobertura: 0.68,
    repeticao: 3,
  });

let reflexo: DataTexture | null = null;

/** Céu claro em volta, para o reflexo falso no plástico vermelho e nas letras. */
export function reflexoDoCeu(): DataTexture {
  if (reflexo) return reflexo;
  const nuvens = texturaDeNuvens().image as { data: Uint8Array; width: number; height: number };
  reflexo = pintarTextura(512, 256, (u, v) => {
    const i = Math.floor(u * nuvens.width);
    const j = Math.floor(((v * 1.2) % 1) * nuvens.height);
    const n = degrau(0.3, 0.8, nuvens.data[(j * nuvens.width + i) * 4]! / 255);
    const alto = degrau(0.2, 0.9, v);
    return [misturar(0.1 + alto * 0.25, 1, n), misturar(0.12 + alto * 0.27, 1, n), misturar(0.5 + alto * 0.35, 1, n)];
  });
  reflexo.mapping = EquirectangularReflectionMapping;
  return compartilhar(reflexo);
}
