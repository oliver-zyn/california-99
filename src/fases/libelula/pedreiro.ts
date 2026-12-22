import { BufferAttribute, BufferGeometry, Color, type ColorRepresentation, type Material, Mesh, Vector3 } from 'three';

interface Monte {
  posicoes: number[];
  normais: number[];
  uvs: number[];
  cores: number[];
  indices: number[];
}

const eixo = new Vector3();
const lado = new Vector3();
const cima = new Vector3();

/**
 * Junta muitas peças pequenas em poucas malhas, separadas por material e por trecho do trajeto,
 * para a placa desenhar pouco de cada vez e pular o que está fora da tela.
 */
export class Pedreiro {
  readonly #montes = new Map<string, Monte>();
  #cor = new Color('#ffffff');
  #monte!: Monte;

  constructor(private readonly trecho = 260) {}

  /** Escolhe o material e o trecho das próximas peças. */
  em(material: string, s: number, cor: ColorRepresentation = '#ffffff'): this {
    const chave = `${material}|${Math.floor(s / this.trecho)}`;
    let monte = this.#montes.get(chave);
    if (!monte) this.#montes.set(chave, (monte = { posicoes: [], normais: [], uvs: [], cores: [], indices: [] }));
    this.#monte = monte;
    this.#cor = new Color(cor);
    return this;
  }

  #ponto(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, sombra = 1): number {
    const m = this.#monte;
    m.posicoes.push(x, y, z);
    m.normais.push(nx, ny, nz);
    m.uvs.push(u, v);
    m.cores.push(this.#cor.r * sombra, this.#cor.g * sombra, this.#cor.b * sombra);
    return m.posicoes.length / 3 - 1;
  }

  /**
   * Parede em volta de um contorno fechado, na ordem de `retangulo`, de `y0` a `y1`.
   * `celula` é o tamanho de uma janela em metros; `encolhe` afina o topo em direção ao centro.
   */
  prisma(
    contorno: readonly (readonly [x: number, z: number])[],
    y0: number,
    y1: number,
    { celula = 3.6, porVolta = 8, liso = false, topo = true, encolhe = 1, desloca = [0, 0], salto = 0 }: OpcoesDoPrisma = {},
  ): void {
    const n = contorno.length;
    const [cx, cz] = [contorno.reduce((a, p) => a + p[0], 0) / n, contorno.reduce((a, p) => a + p[1], 0) / n];
    const emCima = contorno.map(([x, z]) => [cx + (x - cx) * encolhe + desloca[0]!, cz + (z - cz) * encolhe + desloca[1]!] as const);
    const metros = celula * porVolta;
    // Só andares inteiros, para nenhuma janela ficar cortada no alto.
    const andares = Math.max(1, Math.round((y1 - y0) / celula));
    const [v0, v1] = [salto / porVolta, (salto + andares) / porVolta];
    let correu = salto * celula;
    const m = this.#monte;
    const normais = contorno.map(([x, z], i) => {
      const [x2, z2] = contorno[(i + 1) % n]!;
      const d = Math.hypot(x2 - x, z2 - z) || 1;
      return [-(z2 - z) / d, (x2 - x) / d] as const;
    });
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      const [a, b] = [contorno[i]!, contorno[k]!];
      const [a2, b2] = [emCima[i]!, emCima[k]!];
      const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const janelas = liso ? largo / celula : Math.max(1, Math.round(largo / celula));
      const [u0, u1] = [correu / metros, correu / metros + janelas / porVolta];
      correu += janelas * celula;
      let [na, nb] = [normais[i]!, normais[i]!];
      if (liso) {
        const [antes, depois] = [normais[(i + n - 1) % n]!, normais[k]!];
        na = [antes[0] + na[0], antes[1] + na[1]];
        nb = [nb[0] + depois[0], nb[1] + depois[1]];
      }
      const [ta, tb] = [Math.hypot(...na), Math.hypot(...nb)];
      const p = [
        this.#ponto(a[0], y0, a[1], na[0] / ta, 0, na[1] / ta, u0, v0, 0.72),
        this.#ponto(b[0], y0, b[1], nb[0] / tb, 0, nb[1] / tb, u1, v0, 0.72),
        this.#ponto(b2[0], y1, b2[1], nb[0] / tb, 0, nb[1] / tb, u1, v1),
        this.#ponto(a2[0], y1, a2[1], na[0] / ta, 0, na[1] / ta, u0, v1),
      ] as const;
      m.indices.push(p[0], p[1], p[2], p[0], p[2], p[3]);
    }
    if (topo) this.tampa(emCima, y1, 1);
  }

  /** Laje de um contorno convexo; `sentido` 1 olha para cima. */
  tampa(contorno: readonly (readonly [number, number])[], y: number, sentido: 1 | -1): void {
    const base = contorno.map(([x, z]) => this.#ponto(x, y, z, 0, sentido, 0, x / 28, z / 28));
    for (let i = 1; i + 1 < base.length; i++) {
      if (sentido > 0) this.#monte.indices.push(base[0]!, base[i]!, base[i + 1]!);
      else this.#monte.indices.push(base[0]!, base[i + 1]!, base[i]!);
    }
  }

  /** Caixa solta, com o centro e as meias-medidas dadas. */
  caixa(x: number, y: number, z: number, mx: number, my: number, mz: number, giro = 0, opcoes: OpcoesDoPrisma = {}): void {
    const c = retangulo(x, z, mx, mz, giro);
    this.prisma(c, y - my, y + my, opcoes);
    this.tampa(c, y - my, -1);
  }

  /** Barra reta de `a` a `b`, quadrada, com `grossura` metros de lado. */
  barra(a: Vector3, b: Vector3, grossura: number, altura = grossura): void {
    eixo.subVectors(b, a).normalize();
    lado.set(0, 1, 0).cross(eixo);
    if (lado.lengthSq() < 1e-4) lado.set(1, 0, 0);
    lado.normalize();
    cima.copy(eixo).cross(lado).normalize();
    const [l, c] = [grossura / 2, altura / 2];
    const faces = [
      [cima, lado, c, l],
      [lado, cima, l, c],
    ] as const;
    for (const [n, t, dn, dt] of faces) {
      for (const sinal of [1, -1]) {
        const cantos = [[a, -1], [b, -1], [b, 1], [a, 1]] as const;
        const i = cantos.map(([p, k], q) =>
          this.#ponto(
            p.x + n.x * dn * sinal + t.x * dt * k, p.y + n.y * dn * sinal + t.y * dt * k, p.z + n.z * dn * sinal + t.z * dt * k,
            n.x * sinal, n.y * sinal, n.z * sinal, q === 1 || q === 2 ? 1 : 0, k > 0 ? 1 : 0,
          ),
        );
        const direto = eixo.clone().cross(t).dot(n) * sinal > 0;
        if (direto) this.#monte.indices.push(i[0]!, i[1]!, i[2]!, i[0]!, i[2]!, i[3]!);
        else this.#monte.indices.push(i[0]!, i[2]!, i[1]!, i[0]!, i[3]!, i[2]!);
      }
    }
  }

  /** Cano de `a` a `b`, com normais macias. `anel` marca o comprimento de uma volta da textura. */
  cano(a: Vector3, b: Vector3, raio: number, lados = 20, volta = 8): void {
    eixo.subVectors(b, a);
    const comprido = eixo.length();
    eixo.divideScalar(comprido);
    lado.set(0, 1, 0).cross(eixo);
    if (lado.lengthSq() < 1e-4) lado.set(1, 0, 0);
    lado.normalize();
    cima.copy(eixo).cross(lado).normalize();
    const de = this.#monte.posicoes.length / 3;
    for (let i = 0; i <= lados; i++) {
      const g = (i / lados) * Math.PI * 2;
      const [s, c] = [Math.sin(g), Math.cos(g)];
      const [nx, ny, nz] = [lado.x * c + cima.x * s, lado.y * c + cima.y * s, lado.z * c + cima.z * s];
      this.#ponto(a.x + nx * raio, a.y + ny * raio, a.z + nz * raio, nx, ny, nz, 0, i / lados);
      this.#ponto(b.x + nx * raio, b.y + ny * raio, b.z + nz * raio, nx, ny, nz, comprido / volta, i / lados);
    }
    for (let i = 0; i < lados; i++) {
      const k = de + i * 2;
      this.#monte.indices.push(k, k + 3, k + 1, k, k + 2, k + 3);
    }
  }

  /** Uma malha por material e trecho. */
  entregar(materiais: Readonly<Record<string, Material>>): Mesh[] {
    return [...this.#montes].map(([chave, m]) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(m.posicoes), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(m.normais), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(m.uvs), 2));
      g.setAttribute('color', new BufferAttribute(new Float32Array(m.cores), 3));
      g.setIndex(m.indices);
      const malha = new Mesh(g, materiais[chave.split('|')[0]!]!);
      malha.castShadow = malha.receiveShadow = true;
      return malha;
    });
  }
}

export interface OpcoesDoPrisma {
  celula?: number;
  porVolta?: number;
  /** Normais emendadas, para torre redonda. */
  liso?: boolean;
  topo?: boolean;
  encolhe?: number;
  desloca?: readonly [number, number];
  /** Começa em outra janela da textura, para dois prédios iguais não baterem. */
  salto?: number;
}

/** Contorno que põe as paredes para fora: de -X para +Z e daí para +X. */
export function retangulo(x: number, z: number, mx: number, mz: number, giro = 0): [number, number][] {
  return girado([[-mx, -mz], [-mx, mz], [mx, mz], [mx, -mz]], x, z, giro);
}

/** Círculo com quantos lados se quiser, na mesma ordem. */
export function roda(x: number, z: number, raio: number, lados: number, comeco = 0): [number, number][] {
  return Array.from({ length: lados }, (_, i) => {
    const a = comeco - (i / lados) * Math.PI * 2;
    return [x + Math.cos(a) * raio, z + Math.sin(a) * raio];
  });
}

export function girado(pontos: readonly (readonly [number, number])[], x: number, z: number, giro: number): [number, number][] {
  const [s, c] = [Math.sin(giro), Math.cos(giro)];
  return pontos.map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
}
