import { BoxGeometry, type BufferGeometry, CylinderGeometry, Mesh, SphereGeometry, TorusGeometry, type MeshPhongMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { material } from './materiais';
import { casco, pintada } from './montagem';
import { type ModeloDeCarro, ONIBUS } from './roteiro';

const VIDRO = '#10131f';
const BORRACHA = '#15151a';
const CROMO = '#c3c8d6';
const PRETO = '#08080b';

/** Curva por pontos `[z, valor]`, ligada por retas suavizadas. */
type Curva = readonly (readonly [number, number])[];
function em(c: Curva, z: number): number {
  if (z <= c[0]![0]) return c[0]![1];
  for (let i = 1; i < c.length; i++) {
    const [z1, v1] = c[i]!;
    if (z > z1) continue;
    const [z0, v0] = c[i - 1]!;
    const t = (z - z0) / (z1 - z0);
    return misturar(v0, v1, t * t * (3 - 2 * t));
  }
  return c.at(-1)![1];
}

interface Forma {
  /** Meio comprimento atrás e na frente. */
  de: number;
  ate: number;
  /** Altura do capô e da mala, e meia largura, ao longo do carro. */
  capo: Curva;
  largo: Curva;
  /** Quanto o capô é abaulado. */
  bojo: number;
  eixos: [number, number];
  roda: number;
  /** Cabine: base de trás, teto de trás, teto da frente e base da frente. */
  cabine: [number, number, number, number] | null;
  teto: number;
  /** Meia largura do teto, em parte da largura da base. */
  aperta: number;
  /** Colunas entre as janelas de lado, em z. */
  colunas: number[];
  /** Cor da faixa de baixo, se houver. */
  saia?: string;
  /** Cor do teto, se for outra. */
  capota?: string;
  farol: 'redondo' | 'baixo' | 'quadrado';
}

const FORMAS: Record<ModeloDeCarro, Forma> = {
  fusca: {
    de: -2.02, ate: 2.02, bojo: 0.2, eixos: [-1.2, 1.2], roda: 0.33, teto: 1.5, aperta: 0.8, farol: 'redondo',
    capo: [[-2.02, 0.5], [-1.75, 0.82], [-1.1, 1.02], [0.7, 0.98], [1.5, 0.86], [2.02, 0.5]],
    largo: [[-2.02, 0.42], [-1.6, 0.66], [-0.6, 0.72], [0.7, 0.72], [1.5, 0.62], [2.02, 0.4]],
    cabine: [-1.75, -0.6, 0.12, 0.72], colunas: [-0.5],
  },
  sedan: {
    de: -2.35, ate: 2.35, bojo: 0.05, eixos: [-1.42, 1.45], roda: 0.34, teto: 1.42, aperta: 0.76, farol: 'baixo',
    capo: [[-2.35, 0.72], [-2.2, 0.96], [-1.4, 0.99], [0.9, 0.96], [2.0, 0.78], [2.35, 0.6]],
    largo: [[-2.35, 0.74], [-2.0, 0.86], [0, 0.9], [1.9, 0.85], [2.35, 0.66]],
    cabine: [-1.75, -0.95, 0.2, 1.12], colunas: [-0.38],
  },
  esporte: {
    de: -2.2, ate: 2.25, bojo: 0.08, eixos: [-1.35, 1.42], roda: 0.35, teto: 1.2, aperta: 0.7, farol: 'baixo',
    capo: [[-2.2, 0.72], [-2.0, 0.95], [-1.2, 0.95], [0.3, 0.86], [1.4, 0.84], [2.25, 0.45]],
    largo: [[-2.2, 0.82], [-1.4, 0.98], [-0.2, 0.86], [1.4, 0.97], [2.25, 0.7]],
    cabine: [-1.9, -0.75, -0.2, 0.62], colunas: [],
  },
  kombi: {
    de: -2.14, ate: 2.14, bojo: 0.03, eixos: [-1.2, 1.2], roda: 0.33, teto: 1.95, aperta: 0.9, farol: 'redondo', capota: '#e9ebf2',
    capo: [[-2.14, 0.95], [-2.0, 1.1], [1.95, 1.1], [2.14, 0.95]],
    largo: [[-2.14, 0.72], [-1.8, 0.85], [1.8, 0.85], [2.14, 0.7]],
    cabine: [-2.08, -1.85, 1.6, 2.02], colunas: [-1.1, -0.1, 0.9],
  },
  perua: {
    de: -2.5, ate: 2.5, bojo: 0.04, eixos: [-1.5, 1.55], roda: 0.35, teto: 1.52, aperta: 0.82, farol: 'quadrado', saia: '#6e4a26',
    capo: [[-2.5, 0.92], [-2.4, 1.0], [0.9, 1.0], [2.2, 0.9], [2.5, 0.72]],
    largo: [[-2.5, 0.8], [-2.2, 0.92], [0, 0.95], [2.1, 0.9], [2.5, 0.78]],
    cabine: [-2.45, -2.1, 0.25, 1.1], colunas: [-1.25, -0.35],
  },
  cupe: {
    de: -2.45, ate: 2.45, bojo: 0.05, eixos: [-1.45, 1.5], roda: 0.35, teto: 1.4, aperta: 0.74, farol: 'baixo',
    capo: [[-2.45, 0.76], [-2.25, 0.96], [-1.2, 0.99], [0.7, 0.94], [2.1, 0.82], [2.45, 0.6]],
    largo: [[-2.45, 0.76], [-2.0, 0.92], [0, 0.93], [2.0, 0.9], [2.45, 0.72]],
    cabine: [-1.8, -0.75, 0.0, 0.9], colunas: [-0.55],
  },
  conversivel: {
    de: -2.9, ate: 2.9, bojo: 0.04, eixos: [-1.75, 1.85], roda: 0.37, teto: 1.0, aperta: 0.9, farol: 'quadrado',
    capo: [[-2.9, 0.86], [-2.7, 0.98], [-1.2, 0.96], [0.6, 0.96], [2.6, 0.92], [2.9, 0.76]],
    largo: [[-2.9, 0.86], [-2.5, 0.97], [0, 1.0], [2.5, 0.97], [2.9, 0.86]],
    cabine: null, colunas: [],
  },
};

function roda(x: number, z: number, r: number): BufferGeometry[] {
  const lado = Math.sign(x);
  const deitada = (g: BufferGeometry) => g.rotateZ(Math.PI / 2);
  return [
    pintada(new TorusGeometry(r - 0.075, 0.085, 8, 22).rotateY(Math.PI / 2).scale(1.25, 1, 1).translate(x, r, z), BORRACHA),
    pintada(deitada(new CylinderGeometry(r - 0.06, r - 0.06, 0.16, 20)).translate(x, r, z), BORRACHA),
    pintada(deitada(new CylinderGeometry(r * 0.6, r * 0.6, 0.02, 20)).translate(x + lado * 0.095, r, z), '#8d93a4'),
    pintada(new SphereGeometry(r * 0.34, 12, 6).scale(0.35, 1, 1).translate(x + lado * 0.1, r, z), CROMO),
    ...Array.from({ length: 5 }, (_, i) => pintada(new BoxGeometry(0.03, r * 0.16, r * 0.42).translate(0, 0, r * 0.38).rotateX((i / 5) * Math.PI * 2).translate(x + lado * 0.1, r, z), '#aab0c0')),
  ];
}

/** Carro de casco liso. Branco puro vira a cor de cada um; o resto já nasce na cor certa. */
function carro(f: Forma, faixas = false): BufferGeometry {
  const partes: BufferGeometry[] = [];
  const poco = f.roda + 0.075;
  // Seções mais juntas nos arcos das rodas e nas pontas.
  const zs = new Set<number>([f.de, f.ate]);
  for (const e of f.eixos) for (let k = -6; k <= 6; k++) zs.add(e + Math.sin((k / 6) * (Math.PI / 2)) * poco);
  for (const p of [0.02, 0.06, 0.12, 0.2]) {
    zs.add(f.de + p * 1.6);
    zs.add(f.ate - p * 1.6);
  }
  for (let z = f.de + 0.5; z < f.ate - 0.4; z += 0.32) if (f.eixos.every(e => Math.abs(z - e) > poco + 0.05)) zs.add(z);
  const secoes = [...zs].filter(z => z >= f.de && z <= f.ate).sort((a, b) => a - b);
  const baixo = (z: number) => {
    const arco = Math.max(...f.eixos.map(e => (Math.abs(z - e) < poco ? f.roda + Math.sqrt(poco ** 2 - (z - e) ** 2) : 0)));
    const ponta = 0.1 * Math.max(limitar((z - f.ate + 0.35) / 0.35, 0, 1), limitar((f.de + 0.35 - z) / 0.35, 0, 1));
    return Math.max(0.22 + ponta, arco);
  };
  const perfil = (z: number): [number, number][] => {
    const w = em(f.largo, z);
    const h = em(f.capo, z);
    const b = Math.min(baixo(z), h - 0.06);
    const meio = Math.max(b + 0.02, Math.min(h - 0.1, misturar(b, h, 0.55)));
    const saia = Math.max(b + 0.01, Math.min(meio - 0.01, 0.4));
    return [
      [w * 0.93, b], [w * 0.985, saia], [w, meio], [w * 0.985, h - 0.075], [w * 0.93, h - 0.018],
      [w * 0.7, h + f.bojo * 0.45], [w * 0.36, h + f.bojo * 0.85], [w * 0.16, h + f.bojo * 0.97], [0, h + f.bojo],
    ];
  };
  const colunas = 16;
  const pintarCasco = (i: number, j: number) => {
    const z = (secoes[i]! + secoes[i + 1]!) / 2;
    const k = j < 8 ? j : 15 - j;
    if (faixas && k === 6) return '#f3f4fa';
    if (f.saia && (k === 1 || k === 2) && z > f.de + 0.3 && z < f.ate - 0.6) return f.saia;
    if (k === 0) return '#2a2c36';
    return '#ffffff';
  };
  partes.push(
    casco(secoes.length - 1, colunas, (i, j) => {
      const p = perfil(secoes[i]!);
      const [x, y] = j <= 8 ? p[j]! : p[16 - j]!;
      return [j <= 8 ? x : -x, y, secoes[i]!];
    }, pintarCasco),
  );
  // Tampas da frente e de trás, com para-choque, faróis e placa.
  for (const [z, lado] of [[f.ate, 1], [f.de, -1]] as const) {
    const [w, h] = [em(f.largo, z), em(f.capo, z)];
    const base = baixo(z);
    partes.push(pintada(new BoxGeometry(w * 1.94, h - base + 0.02, 0.06).translate(0, (h + base) / 2, z - lado * 0.025), '#ffffff'));
    const choque = f.farol === 'redondo' || f.farol === 'quadrado' ? CROMO : '#5b6070';
    partes.push(pintada(new CylinderGeometry(0.075, 0.075, w * 2.1, 10).rotateZ(Math.PI / 2).scale(1, 1.25, 1).translate(0, base + 0.16, z + lado * 0.06), choque));
    partes.push(pintada(new BoxGeometry(0.42, 0.15, 0.03).translate(0, base + 0.3, z + lado * 0.02), '#e8ebf5'));
    if (lado > 0) {
      partes.push(pintada(new BoxGeometry(w * (f.farol === 'redondo' ? 0.01 : 0.95), 0.13, 0.03).translate(0, h - 0.13, z + 0.012), PRETO));
      for (const x of [-1, 1]) {
        if (f.farol === 'redondo') {
          const zf = f.ate - 0.3;
          const xf = x * em(f.largo, zf) * 0.82;
          partes.push(pintada(new SphereGeometry(0.135, 14, 10).scale(1, 1, 0.7).translate(xf, 0.72, zf + 0.12), CROMO));
          partes.push(pintada(new SphereGeometry(0.115, 14, 10).scale(1, 1, 0.55).translate(xf, 0.72, zf + 0.17), '#fdfdf4'));
        } else {
          const alto = f.farol === 'quadrado' ? 0.16 : 0.11;
          partes.push(pintada(new BoxGeometry(0.34, alto, 0.06).translate(x * (w - 0.2), h - 0.13, z + 0.012), '#f2f5ff'));
          partes.push(pintada(new BoxGeometry(0.1, alto, 0.05).translate(x * (w - 0.03), h - 0.13, z - 0.01), '#f08a1c'));
        }
      }
    } else {
      for (const x of [-1, 1]) partes.push(pintada(new BoxGeometry(f.farol === 'redondo' ? 0.13 : 0.4, 0.15, 0.05).translate(x * (w - 0.22), h - 0.16, z - 0.012), '#c4161a'));
    }
  }
  // Fundo do carro, eixos e escapamento: aparece quando ele voa.
  const chassi = Math.min(em(f.largo, 0), 0.86);
  partes.push(pintada(new BoxGeometry(chassi * 1.5, 0.12, f.ate - f.de - 0.5).translate(0, 0.3, 0), '#17181f'));
  partes.push(pintada(new BoxGeometry(0.22, 0.12, f.ate - f.de - 0.9).translate(0, 0.21, 0), '#33353f'));
  partes.push(pintada(new CylinderGeometry(0.05, 0.05, f.ate - f.de - 1, 8).rotateX(Math.PI / 2).translate(0.4, 0.22, -0.4), '#6a6d78'));
  for (const e of f.eixos) {
    partes.push(pintada(new CylinderGeometry(0.06, 0.06, chassi * 1.8, 8).rotateZ(Math.PI / 2).translate(0, f.roda, e), '#4a4c57'));
    // Caixa de roda preta, por dentro do arco.
    partes.push(pintada(new CylinderGeometry(poco, poco, chassi * 1.72, 18, 1).rotateZ(Math.PI / 2).translate(0, f.roda, e), PRETO));
    for (const x of [-1, 1]) partes.push(...roda(x * (em(f.largo, e) - 0.1), e, f.roda));
  }

  if (f.cabine) {
    const [z0, z1, z2, z3] = f.cabine;
    const base = (z: number) => em(f.capo, z) + f.bojo * 0.4 - 0.03;
    const lados = [z0, misturar(z0, z1, 0.5), z1, ...f.colunas.flatMap(c => [c - 0.05, c + 0.05]), misturar(z1, z2, 0.5), z2, misturar(z2, z3, 0.5), z3]
      .sort((a, b) => a - b);
    const alto = (z: number) => (z <= z1 ? em([[z0, base(z0)], [z1, f.teto - 0.02]], z) : z >= z2 ? misturar(f.teto - 0.02, base(z3), limitar((z - z2) / (z3 - z2), 0, 1) ** 1.12) : f.teto);
    const eColuna = (z: number) => f.colunas.some(c => Math.abs(z - c) < 0.04);
    // Base, janela, moldura do teto, teto. O vidro ocupa o miolo.
    const nivel = (z: number): [number, number][] => {
      const [w, h, b] = [em(f.largo, z) * 0.93, alto(z), base(z)];
      const k = limitar((h - b) / (f.teto - 1), 0, 1);
      const topo = misturar(w * 0.98, w * f.aperta, k);
      return [[w, b], [misturar(w, topo, 0.1), misturar(b, h, 0.1)], [misturar(w, topo, 0.84), misturar(b, h, 0.84)], [topo * 0.94, h - 0.01], [topo * 0.82, h + 0.012 * k], [0, h + 0.035 * k]];
    };
    const pintaTeto = f.capota ?? '#ffffff';
    partes.push(
      casco(lados.length - 1, 10, (i, j) => {
        const p = nivel(lados[i]!);
        const [x, y] = j <= 5 ? p[j]! : p[10 - j]!;
        return [j <= 5 ? x : -x, y, lados[i]!];
      }, (i, j) => {
        const z = (lados[i]! + lados[i + 1]!) / 2;
        const k = j < 5 ? j : 9 - j;
        const inclinado = z < z1 || z > z2;
        if (faixas && !inclinado && k === 4) return '#f3f4fa';
        if (inclinado && k >= 4) return VIDRO;
        if (k === 1 && !eColuna(z) && (!inclinado || Math.abs(z - (z < z1 ? z1 : z2)) < Math.abs(z < z1 ? z0 - z1 : z3 - z2) * 0.5)) return VIDRO;
        return pintaTeto;
      }),
    );
  }
  return mergeGeometries(partes);
}

/** Interior aberto, bancos, volante e para-brisa do conversível comprido. */
function conversivel(): BufferGeometry {
  const f = FORMAS.conversivel;
  const partes = [carro(f)];
  const [z0, z1] = [-1.5, 0.75];
  partes.push(pintada(new BoxGeometry(1.62, 0.03, z1 - z0).translate(0, 1.0, (z0 + z1) / 2), '#20222e'));
  for (const z of [-1.15, -0.1]) {
    partes.push(pintada(new BoxGeometry(1.5, 0.16, 0.56).translate(0, 1.02, z + 0.2), '#b9b4a8'));
    partes.push(pintada(new BoxGeometry(1.5, 0.36, 0.16).rotateX(-0.18).translate(0, 1.17, z - 0.12), '#cbc6ba'));
  }
  partes.push(pintada(new TorusGeometry(0.17, 0.018, 6, 16).rotateX(-0.5).translate(-0.4, 1.16, 0.45), '#e8e8ee'));
  const vidro = pintada(new BoxGeometry(1.56, 0.42, 0.025).rotateX(-0.62).translate(0, 1.16, 0.88), '#5d6c98');
  const moldura = pintada(new BoxGeometry(1.64, 0.04, 0.05).translate(0, 1.33, 0.76), CROMO);
  return mergeGeometries([...partes, vidro, moldura]);
}

function esporte(): BufferGeometry {
  const f = FORMAS.esporte;
  const asa = [
    pintada(new BoxGeometry(1.7, 0.045, 0.34).rotateX(0.08).translate(0, 1.24, -2.02), '#ffffff'),
    ...[-0.62, 0.62].map(x => pintada(new BoxGeometry(0.05, 0.3, 0.2).translate(x, 1.08, -2.0), '#ffffff')),
    pintada(new BoxGeometry(0.5, 0.07, 0.5).translate(0, 0.98, 1.0), PRETO),
  ];
  return mergeGeometries([carro(f, true), ...asa]);
}

function cromados(modelo: ModeloDeCarro): BufferGeometry[] {
  if (modelo === 'fusca') {
    // Para-lamas redondos e os estribos.
    return [-1.2, 1.2].flatMap(z => [-1, 1].map(x => pintada(new SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.42, 1, 1.12).translate(x * 0.66, 0.36, z), '#ffffff')))
      .concat([-1, 1].map(x => pintada(new BoxGeometry(0.2, 0.05, 1.5).translate(x * 0.76, 0.3, 0), '#2a2c36')));
  }
  if (modelo === 'kombi') {
    return [
      pintada(new BoxGeometry(1.36, 0.02, 3.7).translate(0, 1.985, -0.1), '#e9ebf2'),
      ...[-1, 1].map(x => pintada(new BoxGeometry(0.03, 0.05, 3.9).translate(x * 0.862, 1.08, 0), '#e9ebf2')),
    ];
  }
  if (modelo === 'perua') return [-0.5, 0.5].map(x => pintada(new BoxGeometry(0.03, 0.05, 2).translate(x, 1.6, -1), CROMO));
  return [];
}

const TINTAS: Record<ModeloDeCarro, readonly string[]> = {
  fusca: ['#c01712', '#3fa39a', '#e0b21c', '#e9ebf0'],
  sedan: ['#6b7f9e', '#4b4f5e', '#9aa3b8', '#7c1d16', '#2b3f78'],
  esporte: ['#0c0d13'],
  kombi: ['#3f8f5a', '#c8602a', '#3b74a8'],
  perua: ['#c79a3c', '#8f7340', '#5d6b52'],
  cupe: ['#7488a6', '#2f3b56', '#a7aebf', '#a02a22'],
  conversivel: ['#edeef2', '#e9ebf0'],
};
export const corDoCarro = (modelo: ModeloDeCarro, sorte: number) => TINTAS[modelo][Math.floor(sorte * TINTAS[modelo].length)]!;

function carroceria(): MeshPhongMaterial {
  return material({ vertexColors: true, reflete: 0.6, shininess: 90, specular: '#98a0c4' });
}

/** Fábrica de carros: uma geometria por modelo e um material por cor. */
export class Garagem {
  readonly #formas = new Map<ModeloDeCarro, BufferGeometry>();
  readonly #tintas = new Map<string, MeshPhongMaterial>();

  criar(modelo: ModeloDeCarro, cor: string): Mesh {
    let g = this.#formas.get(modelo);
    if (!g) {
      g = modelo === 'conversivel' ? conversivel() : modelo === 'esporte' ? esporte() : mergeGeometries([carro(FORMAS[modelo]), ...cromados(modelo)]);
      this.#formas.set(modelo, g);
    }
    let m = this.#tintas.get(cor);
    if (!m) {
      m = carroceria();
      m.color.set('#ffffff');
      tingir(m, cor);
      this.#tintas.set(cor, m);
    }
    const malha = new Mesh(g, m);
    malha.castShadow = malha.receiveShadow = true;
    malha.name = modelo;
    return malha;
  }
}

/** Só o branco puro recebe a cor: vidro, pneu e cromado ficam como são. */
function tingir(m: MeshPhongMaterial, cor: string): void {
  const antes = m.onBeforeCompile;
  m.userData['tinta'] = cor;
  m.customProgramCacheKey = () => `carro ${cor}`;
  const [r, g, b] = [1, 3, 5].map(i => (parseInt(cor.slice(i, i + 2), 16) / 255).toFixed(4));
  m.onBeforeCompile = (p, renderer) => {
    antes.call(m, p, renderer);
    p.fragmentShader = p.fragmentShader.replace(
      '#include <color_fragment>',
      `float tinta = step(0.995, min(vColor.r, min(vColor.g, vColor.b)));
      float vidraca = step(0.03, vColor.b - vColor.r) * step(vColor.b, 0.2);
      diffuseColor.rgb = mix(vColor.rgb, vec3(${r}, ${g}, ${b}), tinta);
      diffuseColor.a = max(max(tinta * 0.6, vidraca), 0.12);`,
    );
  };
}

/**
 * Metade de um ônibus azul-marinho, com a origem no chão, no meio dela. A ponta quebrada fica aberta:
 * chapa rasgada, piso e bancos. Por baixo, chapas de metal furadas, eixo e pneus.
 */
function meioOnibus(daFrente: boolean): Mesh {
  const { hu, altura } = ONIBUS;
  const h = ONIBUS.hs / 2;
  const s = new Sorteio(daFrente ? 5 : 8);
  // `fora` é a ponta inteira do ônibus; do outro lado ele rasgou.
  const fora = daFrente ? 1 : -1;
  const azul = '#232c50';
  const escuro = '#141a30';
  const claro = '#4a5676';
  const janela = '#0b0e18';
  const p: BufferGeometry[] = [];
  const zs = [-h, -h * 0.8, -h * 0.4, 0, h * 0.4, h * 0.8, h - 0.4, h - 0.12, h].map(z => z * fora).sort((x, y) => x - y);
  const perfil = (z: number): [number, number][] => {
    const ponta = limitar((z * fora - h + 0.4) / 0.4, 0, 1) ** 2 * 0.16;
    const w = hu - ponta;
    return [[w * 0.98, 0.42], [w, 0.7], [w, 1.12], [w, 1.3], [w * 0.985, 2.34], [w * 0.97, 2.7], [w * 0.86, altura - 0.1 - ponta], [w * 0.5, altura - ponta], [0, altura + 0.03 - ponta]];
  };
  // A borda rasgada entra e sai conforme a altura.
  const rasgo = Array.from({ length: 17 }, () => s.entre(-0.1, 0.55));
  p.push(casco(zs.length - 1, 16, (i, j) => {
    const z = zs[i]!;
    const q = perfil(z);
    const [x, y] = j <= 8 ? q[j]! : q[16 - j]!;
    const noRasgo = z * fora < -h + 0.01;
    return [(j <= 8 ? x : -x) * (noRasgo ? 0.94 : 1), y, noRasgo ? z + fora * rasgo[j]! : z];
  }, (_, j) => {
    const k = j < 8 ? j : 15 - j;
    return k === 0 ? escuro : k === 2 ? '#5a2436' : k === 3 ? janela : k >= 5 ? claro : azul;
  }));
  for (const x of [-1, 1]) {
    for (let i = 0; i <= 4; i++) p.push(pintada(new BoxGeometry(0.05, 1.1, i === 4 ? 0.62 : 0.11).translate(x * (hu - 0.012), 1.84, fora * misturar(-h + 0.5, h - 0.34, i / 4)), azul));
    p.push(pintada(new BoxGeometry(0.03, 0.06, h * 2 - 1).translate(x * (hu + 0.006), 1.28, fora * 0.2), CROMO));
  }
  // Por dentro da boca rasgada: escuro, piso, bancos e ferros.
  p.push(pintada(new BoxGeometry(hu * 1.8, altura - 0.75, 0.05).translate(0, altura / 2 + 0.25, -fora * (h - 1.5)), '#05060a'));
  p.push(pintada(new BoxGeometry(hu * 1.86, 0.08, 1.7).translate(0, 0.72, -fora * (h - 0.7)), '#2b2f3c'));
  for (const x of [-0.8, 0.8]) for (const z of [0.5, 1.2]) p.push(pintada(new BoxGeometry(0.75, 0.75, 0.12).translate(x, 1.15, -fora * (h - z)), '#7a3f1c'));
  for (let i = 0; i < 9; i++) {
    const [x, y] = [s.entre(-1, 1) * hu * 0.95, s.escolher([s.entre(0.4, 0.7), s.entre(altura - 0.3, altura)])];
    p.push(pintada(new BoxGeometry(s.entre(0.2, 0.55), 0.03, s.entre(0.4, 0.9)).rotateX(s.entre(-0.9, 0.9)).rotateZ(s.entre(-0.5, 0.5)).translate(x, y, -fora * (h + 0.05)), s.escolher([azul, '#8b93a8', '#5c6276'])));
  }
  const z = fora * h;
  p.push(pintada(new BoxGeometry(hu * 1.84, 2.4, 0.08).translate(0, 1.66, z - fora * 0.01), azul));
  p.push(pintada(new BoxGeometry(hu * 2, 0.26, 0.2).translate(0, 0.54, z + fora * 0.05), '#1a1e2b'));
  if (daFrente) {
    p.push(pintada(new BoxGeometry(hu * 1.74, 1.28, 0.06).translate(0, 1.78, z + 0.025), '#080a12'));
    p.push(pintada(new BoxGeometry(0.04, 1.28, 0.09).translate(0, 1.78, z + 0.025), escuro));
    p.push(pintada(new BoxGeometry(hu * 1.74, 0.3, 0.07).translate(0, 2.68, z - 0.02), '#0a0b10'));
    // Letreiro de luzinhas, sem nome nenhum.
    for (let i = 0; i < 15; i++) if (i % 5 !== 1) p.push(pintada(new BoxGeometry(0.07, s.escolher([0.09, 0.14]), 0.02).translate(-0.72 + i * 0.1, 2.68, z + 0.025), '#c8a53c'));
    p.push(pintada(new BoxGeometry(0.62, 0.24, 0.04).translate(0, 0.92, z + 0.03), '#8f9a2e'));
    for (const x of [-1, 1]) {
      for (const d of [0.74, 0.96]) {
        p.push(pintada(new CylinderGeometry(0.115, 0.115, 0.05, 16).rotateX(Math.PI / 2).translate(x * (hu * d - 0.16), 0.9, z + 0.035), CROMO));
        p.push(pintada(new CylinderGeometry(0.09, 0.09, 0.05, 14).rotateX(Math.PI / 2).translate(x * (hu * d - 0.16), 0.9, z + 0.045), '#fffef0'));
      }
      p.push(pintada(new BoxGeometry(0.1, 0.46, 0.2).translate(x * (hu + 0.24), 1.95, z + 0.14), '#c9cedb'));
      p.push(pintada(new BoxGeometry(0.28, 0.04, 0.04).translate(x * (hu + 0.1), 2.2, z + 0.1), '#1a1d27'));
      p.push(pintada(new BoxGeometry(0.02, 0.6, 0.02).rotateZ(x * 0.7).translate(x * 0.4, 1.42, z + 0.07), '#2a2d38'));
    }
  } else {
    p.push(pintada(new BoxGeometry(hu * 1.4, 0.74, 0.06).translate(0, 2.1, z - 0.025), janela));
    p.push(pintada(new BoxGeometry(hu * 1.4, 0.7, 0.05).translate(0, 1.05, z - 0.03), '#8a4a16'));
    for (let i = 0; i < 6; i++) p.push(pintada(new BoxGeometry(hu * 1.3, 0.03, 0.03).translate(0, 0.78 + i * 0.1, z - 0.06), '#3a2210'));
    for (const x of [-1, 1]) p.push(pintada(new BoxGeometry(0.16, 0.34, 0.05).translate(x * (hu - 0.18), 1.2, z - 0.03), '#d1191c'));
  }
  // Barriga: chapas claras com furos pretos entre longarinas, eixo, tambor de ar e escapamento.
  p.push(pintada(new BoxGeometry(hu * 1.92, 0.06, h * 1.96).translate(0, 0.47, 0), '#0b0c11'));
  for (const x of [-0.98, 0.98]) p.push(pintada(new BoxGeometry(0.34, 0.09, h * 1.8).translate(x, 0.42, 0), '#767c8e'));
  for (const x of [-0.42, 0.42]) p.push(pintada(new BoxGeometry(0.13, 0.24, h * 1.9).translate(x, 0.36, 0), '#3c404e'));
  for (let i = 0; i < 6; i++) {
    const zi = misturar(-h + 0.35, h - 0.35, i / 5);
    p.push(pintada(new BoxGeometry(hu * 1.8, 0.11, 0.12).translate(0, 0.38, zi), '#565b6b'));
    for (const x of [-0.98, 0.98]) p.push(pintada(new CylinderGeometry(0.1, 0.1, 0.03, 14).translate(x, 0.37, zi + 0.46), '#050508'));
  }
  p.push(pintada(new CylinderGeometry(0.075, 0.075, h * 1.7, 10).rotateX(Math.PI / 2).translate(0, 0.3, 0), '#9aa0b0'));
  p.push(pintada(new CylinderGeometry(0.06, 0.06, h * 1.6, 10).rotateX(Math.PI / 2).translate(-0.62, 0.3, 0), '#70533c'));
  const eixo = fora * (daFrente ? h - 2.1 : h - 2.2);
  p.push(pintada(new CylinderGeometry(0.24, 0.24, 1.2, 16).rotateX(Math.PI / 2).translate(0.72, 0.36, eixo - fora * 1.7), '#8b90a2'));
  p.push(pintada(new CylinderGeometry(0.1, 0.1, hu * 1.8, 12).rotateZ(Math.PI / 2).translate(0, 0.48, eixo), '#7d8394'));
  p.push(pintada(new SphereGeometry(0.27, 16, 12).translate(0, 0.46, eixo), '#666a76'));
  for (const x of [-1, 1]) {
    p.push(...roda(x * (hu - 0.13), eixo, 0.52));
    if (!daFrente) p.push(...roda(x * (hu - 0.42), eixo, 0.52));
    // Arco da roda.
    p.push(pintada(new CylinderGeometry(0.64, 0.64, 0.03, 22).rotateZ(Math.PI / 2).translate(x * (hu + 0.002), 0.52, eixo), PRETO));
  }
  const malha = new Mesh(mergeGeometries(p), material({ vertexColors: true, reflete: 0.32, shininess: 80, specular: '#9aa2c4' }));
  malha.castShadow = malha.receiveShadow = true;
  return malha;
}

/** O ônibus já em duas metades: juntas, com as bocas encostadas, parecem um só. */
export const criarOnibus = (): { frente: Mesh; tras: Mesh } => ({ frente: meioOnibus(true), tras: meioOnibus(false) });
