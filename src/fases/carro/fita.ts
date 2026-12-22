import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Percurso } from './percurso';

export interface OpcoesDaFita {
  de: number;
  ate: number;
  passo: number;
  /** Posição lateral de cada coluna, da esquerda para a direita. */
  colunas: (s: number) => readonly number[];
  /** Altura de cada coluna acima do chão. Sem ela, a fita fica no chão. */
  alturas?: (s: number) => readonly number[];
  /** Altura absoluta no lugar da do chão. */
  chao?: (s: number, u: number) => number;
  /** Textura: metros por repetição ao longo. Atravessado, `u` vai de 0 a 1 entre as pontas ou em metros. */
  uv?: { aoLongo: number; atravessado?: number };
  /** Vira a face para o outro lado. */
  avesso?: boolean;
}

const p = new Vector3();

/** Tira de malha que segue a pista: asfalto, mureta, guard-rail, calçada. */
export function fita(pista: Percurso, o: OpcoesDaFita): BufferGeometry {
  const n = Math.max(1, Math.ceil((o.ate - o.de) / o.passo));
  const posicoes: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  let colunas = 0;
  for (let i = 0; i <= n; i++) {
    const s = o.de + ((o.ate - o.de) * i) / n;
    const us = o.colunas(s);
    const hs = o.alturas?.(s);
    colunas = us.length;
    const largura = us.at(-1)! - us[0]!;
    let andado = 0;
    us.forEach((u, j) => {
      pista.ponto(s, u, p);
      const y = (o.chao ? o.chao(s, u) : p.y) + (hs?.[j] ?? 0);
      posicoes.push(p.x, y, p.z);
      if (j) andado += Math.hypot(u - us[j - 1]!, (hs?.[j] ?? 0) - (hs?.[j - 1] ?? 0));
      uv.push(o.uv?.atravessado ? andado / o.uv.atravessado : largura ? (u - us[0]!) / largura : j / Math.max(1, us.length - 1), s / (o.uv?.aoLongo ?? 10));
      if (i === n || j === us.length - 1) return;
      const k = i * colunas + j;
      if (o.avesso) indices.push(k, k + colunas, k + 1, k + 1, k + colunas, k + colunas + 1);
      else indices.push(k, k + 1, k + colunas, k + 1, k + colunas + 1, k + colunas);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
