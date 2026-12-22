import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation } from 'three';

type P3 = readonly [number, number, number];

/** Junta faces soltas numa geometria só, com cor por vértice. `extra` guarda dois números livres por vértice. */
export class Montagem {
  readonly posicoes: number[] = [];
  readonly normais: number[] = [];
  readonly uvs: number[] = [];
  readonly cores: number[] = [];
  readonly extras: number[] = [];
  readonly indices: number[] = [];

  get vazia(): boolean {
    return this.indices.length === 0;
  }

  ponto(p: P3, n: P3, uv: readonly [number, number], cor: readonly [number, number, number], extra: readonly [number, number] = [0, 0]): number {
    this.posicoes.push(...p);
    this.normais.push(...n);
    this.uvs.push(...uv);
    this.cores.push(...cor);
    this.extras.push(...extra);
    return this.posicoes.length / 3 - 1;
  }

  /** Duas faces, na ordem anti-horária de quem olha de fora. */
  quadra(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  geometria(nomeDoExtra = 'extra'): BufferGeometry {
    const g = new BufferGeometry();
    const por = (nome: string, dados: number[], n: number) => g.setAttribute(nome, new BufferAttribute(new Float32Array(dados), n));
    por('position', this.posicoes, 3);
    por('normal', this.normais, 3);
    por('uv', this.uvs, 2);
    por('color', this.cores, 3);
    por(nomeDoExtra, this.extras, 2);
    g.setIndex(this.indices);
    return g;
  }
}

/** Pinta a geometria inteira de uma cor e tira a textura e o índice, para juntar com outras peças. */
export function pintada(g: BufferGeometry, cor: ColorRepresentation): BufferGeometry {
  const solta = g.index ? g.toNonIndexed() : g;
  solta.deleteAttribute('uv');
  const c = new Color(cor);
  const cores = new Float32Array(solta.attributes['position']!.count * 3);
  for (let i = 0; i < cores.length; i += 3) c.toArray(cores, i);
  solta.setAttribute('color', new BufferAttribute(cores, 3));
  return solta;
}

/**
 * Casco liso entre seções: `ponto(i, j)` dá o lugar de cada nó da grade, `cor(i, j)` a cor de cada
 * face, sem mistura na borda. A linha anda para a frente e a coluna dá a volta por cima, da
 * esquerda para a direita.
 */
export function casco(
  linhas: number,
  colunas: number,
  ponto: (i: number, j: number) => P3,
  cor: (i: number, j: number) => ColorRepresentation | null,
): BufferGeometry {
  const g = new BufferGeometry();
  const p = new Float32Array((linhas + 1) * (colunas + 1) * 3);
  const indices: number[] = [];
  for (let i = 0; i <= linhas; i++) for (let j = 0; j <= colunas; j++) p.set(ponto(i, j), (i * (colunas + 1) + j) * 3);
  for (let i = 0; i < linhas; i++) {
    for (let j = 0; j < colunas; j++) {
      const a = i * (colunas + 1) + j;
      const b = a + colunas + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  g.setAttribute('position', new BufferAttribute(p, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const solta = g.toNonIndexed();
  const cores = new Float32Array(solta.attributes['position']!.count * 3);
  const c = new Color();
  const fica: number[] = [];
  for (let i = 0; i < linhas; i++) {
    for (let j = 0; j < colunas; j++) {
      const k = (i * colunas + j) * 6;
      const tinta = cor(i, j);
      if (tinta === null) continue;
      c.set(tinta);
      for (let n = 0; n < 6; n++) {
        c.toArray(cores, (k + n) * 3);
        fica.push(k + n);
      }
    }
  }
  const saida = new BufferGeometry();
  for (const nome of ['position', 'normal'] as const) {
    const de = solta.attributes[nome]!.array;
    const para = new Float32Array(fica.length * 3);
    fica.forEach((v, n) => para.set([de[v * 3]!, de[v * 3 + 1]!, de[v * 3 + 2]!], n * 3));
    saida.setAttribute(nome, new BufferAttribute(para, 3));
  }
  const tintas = new Float32Array(fica.length * 3);
  fica.forEach((v, n) => tintas.set([cores[v * 3]!, cores[v * 3 + 1]!, cores[v * 3 + 2]!], n * 3));
  saida.setAttribute('color', new BufferAttribute(tintas, 3));
  return saida;
}
