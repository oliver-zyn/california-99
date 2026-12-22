import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation, type Material, Mesh, Vector3 } from 'three';
import { limitar } from '../../../motor/contas';
import { abertura } from '../transito';
import { fita, type OpcoesDaFita } from '../fita';
import { ESQUINA, FIM, type Percurso } from '../percurso';

/** Tira de asfalto com a posição na pista em cada vértice, para o material riscar as faixas. */
export function asfaltar(pista: Percurso, material: Material, o: Omit<OpcoesDaFita, 'uv'>, centro: (s: number) => number = () => 0): Mesh {
  const g = fita(pista, { ...o, uv: { aoLongo: 6, atravessado: 6 } });
  const n = Math.max(1, Math.ceil((o.ate - o.de) / o.passo));
  const dados: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = o.de + ((o.ate - o.de) * i) / n;
    for (const u of o.colunas(s)) dados.push((u - centro(s)) / abertura(pista, s), s);
  }
  g.setAttribute('pista', new BufferAttribute(new Float32Array(dados), 2));
  return fixar(new Mesh(g, material), false);
}

/** Malha parada: recebe sombra e só projeta se pedir. */
export function fixar(malha: Mesh, projeta: boolean): Mesh {
  malha.castShadow = projeta;
  malha.receiveShadow = true;
  malha.matrixAutoUpdate = false;
  return malha;
}

/** Colunas iguais de um lado ao outro. */
export const vaos = (de: number, ate: number, n: number) => Array.from({ length: n + 1 }, (_, i) => de + ((ate - de) * i) / n);

const media = (pista: Percurso, s: number) => {
  // Cada lado da esquina tem a direção dele: misturar as duas dobraria o chão sobre si mesmo.
  const [de, ate] = s < ESQUINA.de - 11 ? [-190, ESQUINA.de - 12] : s > ESQUINA.ate + 11 ? [ESQUINA.ate + 12, FIM - 3] : [s, s];
  let soma = 0;
  for (let k = -5; k <= 5; k++) soma += pista.rumo(limitar(s + k * 32, de, ate));
  return soma / 11;
};

/** Como `pista.ponto`, mas serve para longe da pista: lá fora as linhas abrem pela direção média e não se cruzam na curva. */
export function pontoLargo(pista: Percurso, s: number, u: number, alvo: Vector3): Vector3 {
  const dentro = limitar(s, -190, FIM - 3);
  const r = pista.rumo(dentro);
  const perto = limitar(u, -22, 22);
  pista.ponto(dentro, perto, alvo);
  if (u !== perto) {
    const m = media(pista, dentro);
    alvo.x -= Math.cos(m) * (u - perto);
    alvo.z += Math.sin(m) * (u - perto);
  }
  alvo.x += Math.sin(r) * (s - dentro);
  alvo.z += Math.cos(r) * (s - dentro);
  return alvo;
}

export interface Perfil {
  de: number;
  ate: number;
  passo: number;
  /** Contorno atravessado: metros para a direita e altura a partir do chão, ou absoluta com `absoluto`. */
  pontos: (s: number) => readonly (readonly [u: number, h: number])[];
  absoluto?: boolean;
  /** Uma cor por pedaço do contorno. */
  cores: readonly ColorRepresentation[];
  /** Metros por repetição da textura. */
  uv?: number;
}

const p0 = new Vector3();

/** Mureta, meio-fio, viga: um contorno que corre pela pista, com quina viva entre um pedaço e outro. */
export function perfil(pista: Percurso, material: Material, { de, ate, passo, pontos, cores, uv = 5, absoluto = false }: Perfil, projeta = false): Mesh {
  const n = Math.max(1, Math.ceil((ate - de) / passo));
  const [pos, uvs, tintas, idx] = [[] as number[], [] as number[], [] as number[], [] as number[]];
  const cor = new Color();
  for (let j = 0; j < cores.length; j++) {
    cor.set(cores[j]!);
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const s = de + ((ate - de) * i) / n;
      const linha = pontos(s);
      const [a, b] = [linha[j]!, linha[j + 1]!];
      const largura = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const [k, [u, h]] of [a, b].entries()) {
        pontoLargo(pista, s, u, p0);
        pos.push(p0.x, absoluto ? h : p0.y - pista.calcada(limitar(s, -190, FIM - 3), limitar(u, -22, 22)) + h, p0.z);
        uvs.push(s / uv, (k * largura) / uv);
        tintas.push(cor.r, cor.g, cor.b);
      }
      if (i === n) continue;
      const q = base + i * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(tintas), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return fixar(new Mesh(g, material), projeta);
}

/** Espelha o contorno da direita para a esquerda, com a face para o lado certo. */
export const espelhar = (pontos: Perfil['pontos']): Perfil['pontos'] => s => pontos(s).map(([u, h]) => [-u, h] as const).reverse();
