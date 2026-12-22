import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  type Texture,
  UnsignedByteType,
} from 'three';
import { limitar } from '../contas';

/** Marca o que é do motor e não pode ser descartado junto com a fase. */
export function compartilhar<T extends { userData: Record<string, unknown> }>(coisa: T): T {
  coisa.userData['compartilhado'] = true;
  return coisa;
}

/**
 * Textura desenhada por código, que se repete sem emenda se `cor` também se repetir.
 * `cor` recebe u e v de 0 a 1 e devolve vermelho, verde, azul e transparência de 0 a 1.
 * Não usa canvas: funciona também nos testes, sem navegador.
 */
export function pintarTextura(
  largura: number,
  altura: number,
  cor: (u: number, v: number) => readonly [number, number, number, number?],
): DataTexture {
  const dados = new Uint8Array(largura * altura * 4);
  let k = 0;
  for (let j = 0; j < altura; j++) {
    for (let i = 0; i < largura; i++) {
      const [r, g, b, a = 1] = cor(i / largura, j / altura);
      dados[k++] = limitar(r, 0, 1) * 255;
      dados[k++] = limitar(g, 0, 1) * 255;
      dados[k++] = limitar(b, 0, 1) * 255;
      dados[k++] = limitar(a, 0, 1) * 255;
    }
  }
  const textura = new DataTexture(dados, largura, altura, RGBAFormat, UnsignedByteType);
  textura.wrapS = textura.wrapT = RepeatWrapping;
  textura.magFilter = LinearFilter;
  textura.minFilter = LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.anisotropy = 8;
  textura.needsUpdate = true;
  return textura;
}

/** Mapa de relevo (normal map) a partir de uma altura que se repete. `forca` por volta de 1 a 6. */
export function pintarRelevo(tamanho: number, altura: (u: number, v: number) => number, forca = 2): DataTexture {
  const alturas = new Float32Array(tamanho * tamanho);
  for (let j = 0; j < tamanho; j++) {
    for (let i = 0; i < tamanho; i++) alturas[j * tamanho + i] = altura(i / tamanho, j / tamanho);
  }
  const em = (i: number, j: number) => alturas[((j + tamanho) % tamanho) * tamanho + ((i + tamanho) % tamanho)]!;
  return pintarTextura(tamanho, tamanho, (u, v) => {
    const i = Math.round(u * tamanho);
    const j = Math.round(v * tamanho);
    const dx = (em(i - 1, j) - em(i + 1, j)) * forca;
    const dy = (em(i, j - 1) - em(i, j + 1)) * forca;
    const n = 1 / Math.hypot(dx, dy, 1);
    return [dx * n * 0.5 + 0.5, dy * n * 0.5 + 0.5, n * 0.5 + 0.5];
  });
}

export function repetir<T extends Texture>(textura: T, vezesX: number, vezesY = vezesX): T {
  textura.repeat.set(vezesX, vezesY);
  return textura;
}
