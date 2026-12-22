import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation, type Material, type Matrix4, Mesh, Vector3 } from 'three';
import type { Percurso } from '../percurso';

type Ponto = readonly [direita: number, alto: number, frente: number];

export interface Caixa {
  /** Medidas em metros a partir do lugar marcado: direita, alto e frente. */
  d: readonly [number, number];
  y: readonly [number, number];
  f: readonly [number, number];
  cor?: ColorRepresentation;
  /** Cor do topo, quando é outra. */
  topo?: ColorRepresentation;
  /** Quanto o pé fica mais escuro, de 0 a 1. */
  pe?: number;
  /** Metros por repetição da textura, de lado e de altura. */
  uv?: number | readonly [number, number];
  /** Vãos e andares que a textura tem: cada face recebe um número inteiro deles. */
  partes?: readonly [number, number];
  /** Pedaço da textura esticado em cada lado, no lugar da repetição: esquerda, base, direita e topo. */
  recorte?: readonly [number, number, number, number];
  /** Repetição do topo, quando não é a dos lados. */
  uvTopo?: number;
  semTopo?: boolean;
  /** Mostra também a face de baixo. */
  fundo?: boolean;
}

const cor = new Color();
const a3 = new Vector3();
const b3 = new Vector3();
const n3 = new Vector3();

/** Junta caixas, tubos e painéis de um trecho numa malha só. */
export class Bloco {
  readonly #p: number[] = [];
  readonly #n: number[] = [];
  readonly #uv: number[] = [];
  readonly #c: number[] = [];
  readonly #i: number[] = [];
  readonly #o = new Vector3();
  readonly #dir = new Vector3();
  readonly #fre = new Vector3();

  constructor(private readonly pista: Percurso) {}

  /** Marca o lugar das próximas peças: na pista, com a frente para onde ela vai. `giro` positivo vira à direita. */
  em(s: number, u: number, y?: number, giro = 0): this {
    this.pista.ponto(s, u, this.#o);
    if (y !== undefined) this.#o.y = y;
    return this.apontar(this.pista.rumo(s) - giro);
  }

  noMundo(x: number, y: number, z: number, rumo: number): this {
    this.#o.set(x, y, z);
    return this.apontar(rumo);
  }

  apontar(rumo: number): this {
    this.#fre.set(Math.sin(rumo), 0, Math.cos(rumo));
    this.#dir.set(-Math.cos(rumo), 0, Math.sin(rumo));
    return this;
  }

  /** Usa o mesmo lugar e a mesma frente de outro bloco. */
  igualar(outro: Bloco): this {
    this.#o.copy(outro.#o);
    this.#dir.copy(outro.#dir);
    this.#fre.copy(outro.#fre);
    return this;
  }

  #mundo([d, y, f]: Ponto, alvo: Vector3): Vector3 {
    return alvo.copy(this.#o).addScaledVector(this.#dir, d).addScaledVector(this.#fre, f).setY(this.#o.y + y);
  }

  /** Quatro cantos em volta, com a face para o lado de `fora`. */
  quadro(cantos: readonly [Ponto, Ponto, Ponto, Ponto], fora: Ponto, tinta: ColorRepresentation, uvs: readonly number[], pe = 0): this {
    const base = this.#p.length / 3;
    const [p0, p1, , p3] = cantos.map(c => this.#mundo(c, new Vector3())) as [Vector3, Vector3, Vector3, Vector3];
    n3.crossVectors(a3.subVectors(p1, p0), b3.subVectors(p3, p0)).normalize();
    a3.set(0, 0, 0).addScaledVector(this.#dir, fora[0]).addScaledVector(this.#fre, fora[2]).setY(fora[1]);
    const vira = n3.dot(a3) < 0;
    if (vira) n3.negate();
    cor.set(tinta);
    const alto = Math.max(...cantos.map(c => c[1]));
    const baixo = Math.min(...cantos.map(c => c[1]));
    cantos.forEach((c, i) => {
      this.#mundo(c, a3);
      this.#p.push(a3.x, a3.y, a3.z);
      this.#n.push(n3.x, n3.y, n3.z);
      this.#uv.push(uvs[i * 2]!, uvs[i * 2 + 1]!);
      const k = alto > baixo ? 1 - pe * (1 - (c[1] - baixo) / (alto - baixo)) : 1;
      this.#c.push(cor.r * k, cor.g * k, cor.b * k);
    });
    if (vira) this.#i.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.#i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  caixa(o: Caixa): this {
    const { d: [d0, d1], y: [y0, y1], f: [f0, f1], cor: tinta = '#ffffff', topo = tinta, pe = 0, uv = 4, partes } = o;
    const [ul, ua] = typeof uv === 'number' ? [uv, uv] : uv;
    const vezes = (metros: number, m: number, n?: number) => (n ? Math.max(1, Math.round((metros / m) * n)) / n : metros / m);
    const lado = (c: readonly [Ponto, Ponto, Ponto, Ponto], fora: Ponto, metros: number) => {
      const [k, h] = [vezes(metros, ul, partes?.[0]), vezes(y1 - y0, ua, partes?.[1])];
      const [e0, b0, e1, b1] = o.recorte ?? [0, 0, k, h];
      this.quadro(c, fora, tinta, [e0, b0, e1, b0, e1, b1, e0, b1], pe);
    };
    lado([[d0, y0, f0], [d1, y0, f0], [d1, y1, f0], [d0, y1, f0]], [0, 0, -1], d1 - d0);
    lado([[d1, y0, f1], [d0, y0, f1], [d0, y1, f1], [d1, y1, f1]], [0, 0, 1], d1 - d0);
    lado([[d1, y0, f0], [d1, y0, f1], [d1, y1, f1], [d1, y1, f0]], [1, 0, 0], f1 - f0);
    lado([[d0, y0, f1], [d0, y0, f0], [d0, y1, f0], [d0, y1, f1]], [-1, 0, 0], f1 - f0);
    const m = o.uvTopo ?? ul;
    const chapa = [d0 / m, f0 / m, d1 / m, f0 / m, d1 / m, f1 / m, d0 / m, f1 / m];
    if (!o.semTopo) this.quadro([[d0, y1, f0], [d1, y1, f0], [d1, y1, f1], [d0, y1, f1]], [0, 1, 0], topo, chapa);
    if (o.fundo) this.quadro([[d0, y0, f0], [d1, y0, f0], [d1, y0, f1], [d0, y0, f1]], [0, -1, 0], tinta, chapa);
    return this;
  }

  /** Cano ou cone entre dois pontos, em metros a partir do lugar marcado. `voltas`: vezes que a textura repete em volta e ao comprido. */
  tubo(de: Ponto, ate: Ponto, raio: number, tinta: ColorRepresentation, { ponta = raio, lados = 8, tampa = false, voltas = [Math.max(1, Math.round(raio * 2)), 0] as readonly [number, number] } = {}): this {
    const p = this.#mundo(de, new Vector3());
    const q = this.#mundo(ate, new Vector3());
    const eixo = q.clone().sub(p).normalize();
    const x = new Vector3(0, 1, 0).cross(eixo);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    const z = eixo.clone().cross(x);
    const base = this.#p.length / 3;
    cor.set(tinta);
    const comprimento = p.distanceTo(q);
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * Math.PI * 2;
      n3.set(0, 0, 0).addScaledVector(x, Math.cos(a)).addScaledVector(z, Math.sin(a));
      for (const [centro, r, v] of [[p, raio, 0], [q, ponta, voltas[1] || comprimento / 4]] as const) {
        this.#p.push(centro.x + n3.x * r, centro.y + n3.y * r, centro.z + n3.z * r);
        this.#n.push(n3.x, n3.y, n3.z);
        this.#uv.push((i / lados) * voltas[0], v);
        this.#c.push(cor.r, cor.g, cor.b);
      }
      if (i === lados) continue;
      const k = base + i * 2;
      this.#i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    if (tampa) {
      const centro = this.#p.length / 3;
      for (let i = -1; i < lados; i++) {
        const v = i < 0 ? q : a3.set(this.#p[(base + i * 2 + 1) * 3]!, this.#p[(base + i * 2 + 1) * 3 + 1]!, this.#p[(base + i * 2 + 1) * 3 + 2]!);
        this.#p.push(v.x, v.y, v.z);
        this.#n.push(eixo.x, eixo.y, eixo.z);
        this.#uv.push(0, 0);
        this.#c.push(cor.r, cor.g, cor.b);
      }
      for (let i = 0; i < lados; i++) this.#i.push(centro, centro + 1 + i, centro + 1 + ((i + 1) % lados));
    }
    return this;
  }

  /** Geometria pronta, já no lugar do mundo quando vem sem matriz. */
  malha(g: BufferGeometry, tinta: ColorRepresentation, matriz?: Matrix4): this {
    const copia = g.clone();
    if (matriz) copia.applyMatrix4(matriz);
    const base = this.#p.length / 3;
    const { position, normal, uv } = copia.attributes;
    cor.set(tinta);
    for (let i = 0; i < position!.count; i++) {
      this.#p.push(position!.getX(i), position!.getY(i), position!.getZ(i));
      this.#n.push(normal!.getX(i), normal!.getY(i), normal!.getZ(i));
      this.#uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      this.#c.push(cor.r, cor.g, cor.b);
    }
    const lista = copia.index ? [...copia.index.array] : Array.from({ length: position!.count }, (_, i) => i);
    for (const i of lista) this.#i.push(base + i);
    copia.dispose();
    return this;
  }

  get vazio(): boolean {
    return !this.#i.length;
  }

  pronto(material: Material, { projeta = true, recebe = true } = {}): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.#p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.#n), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.#uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.#c), 3));
    g.setIndex(this.#i);
    const m = new Mesh(g, material);
    m.castShadow = projeta;
    m.receiveShadow = recebe;
    m.matrixAutoUpdate = false;
    return m;
  }
}
