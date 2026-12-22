import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Shape,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura, repetir } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import { covinhas } from './materiais';
import { PENHASCO, type Relevo, TUNEL } from './relevo';

const RAIO_DO_TUNEL = 8;
const COMPRIMENTO_DO_TUNEL = 260;
const VAO = 9;

/** Estrada, paredão e túnel. O chão do vale é o do relevo. */
export function criarVale(relevo: Relevo, montanha: MeshLambertMaterial): Group {
  const vale = new Group();
  const chao = relevo.altura(0, TUNEL - 40);

  const asfalto = pintarTextura(128, 256, (u, v) => {
    const g = 0.33 + 0.07 * ruido(u * 60, v * 120, 3, 0);
    const faixa = Math.abs(u - 0.5) < 0.012 && v < 0.55;
    const borda = Math.abs(Math.abs(u - 0.5) - 0.42) < 0.01;
    const k = faixa || borda ? 0.78 : g;
    return [k, k * 0.98, k * 0.94];
  });
  const comprimento = TUNEL - PENHASCO + COMPRIMENTO_DO_TUNEL;
  const estrada = new Mesh(
    new PlaneGeometry(9.5, comprimento).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ map: repetir(asfalto, 1, comprimento / 9) }),
  );
  estrada.position.set(0, chao + 0.12, PENHASCO + comprimento / 2);
  vale.add(estrada);

  const metal = new MeshLambertMaterial({ color: '#4a4c50' });
  const partes: BufferGeometry[] = [];
  for (const lado of [-1, 1]) {
    partes.push(new BoxGeometry(0.12, 0.34, TUNEL - PENHASCO - 18).translate(lado * 5.4, 0.75, 0));
    for (let z = -150; z < 150; z += 6) partes.push(new BoxGeometry(0.14, 1, 0.14).translate(lado * 5.5, 0.4, z));
  }
  const grade = new Mesh(mergeGeometries(partes), metal);
  grade.position.set(0, chao, (PENHASCO + TUNEL) / 2);
  vale.add(grade);

  vale.add(criarParedao(chao, montanha), criarBoca(chao), criarTunel(chao));
  return vale;
}

/** Rocha em volta da boca do túnel. */
function criarParedao(chao: number, material: MeshLambertMaterial): Mesh {
  const colunas = 72;
  const linhas = 44;
  const posicoes: number[] = [];
  const indices: number[] = [];
  const dentro = (x: number, y: number) => Math.hypot(x, y) < RAIO_DO_TUNEL + 1.5;
  for (let j = 0; j <= linhas; j++) {
    for (let i = 0; i <= colunas; i++) {
      const x = (i / colunas - 0.5) * 124;
      const topo = 84 * (1 - 0.62 * (x / 62) ** 2) * (0.86 + 0.2 * ruido(x / 13, 2.7, 403));
      const y = -2 + (j / linhas) * topo;
      const longe = degrau(RAIO_DO_TUNEL + 1, 24, Math.hypot(x, y));
      // Quinas para fora e grotas fundas, para a luz de lado desenhar a parede.
      const dobra = (0.5 - Math.abs(fractal(x / 26, y / 40, 4, 401)) * 2.6) * 15 + Math.abs(ruido(x / 6, y / 8, 402)) * 2.2;
      posicoes.push(x, chao + y, TUNEL + 1.2 + (y * 0.2 + Math.max(0, y - 45) * 0.5) * longe + dobra * longe + Math.max(0, Math.abs(x) - 36) ** 1.3 * 0.6);
      if (i === colunas || j === linhas) continue;
      const passo = 124 / colunas;
      const [cx, cy] = [x + passo / 2, y + 0.9];
      if (dentro(cx, cy)) continue;
      const k = j * (colunas + 1) + i;
      indices.push(k, k + colunas + 1, k + 1, k + 1, k + colunas + 1, k + colunas + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const n = g.attributes['normal']!;
  const rocha = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) rocha[i] = 1 - degrau(0.45, 0.8, n.getY(i)) * 0.9;
  g.setAttribute('rocha', new BufferAttribute(rocha, 1));
  g.setAttribute('sol', new BufferAttribute(new Float32Array(n.count).fill(1), 1));
  return new Mesh(g, material);
}

function criarBoca(chao: number): Mesh {
  const fora = new Shape();
  fora.moveTo(RAIO_DO_TUNEL + 3.4, -3);
  fora.absarc(0, 0, RAIO_DO_TUNEL + 3.4, 0, Math.PI, false);
  fora.lineTo(-RAIO_DO_TUNEL - 3.4, -3);
  fora.lineTo(-RAIO_DO_TUNEL, -3);
  fora.absarc(0, 0, RAIO_DO_TUNEL, Math.PI, 0, true);
  fora.lineTo(RAIO_DO_TUNEL, -3);
  // Concreto velho: manchado, com buraquinhos.
  const furos = covinhas(46, 0.4);
  const pedra = pintarTextura(256, 256, (u, v) => {
    const g = (0.46 + 0.16 * fractal(u * 5, v * 5, 5, 8, 5)) * (1 + 1.3 * furos(u, v));
    return [g, g * 0.98, g * 0.94];
  });
  const g = new ExtrudeGeometry(fora, { depth: 5, bevelEnabled: false, curveSegments: 40 });
  const boca = new Mesh(g, new MeshLambertMaterial({ map: repetir(pedra, 0.16) }));
  boca.position.set(0, chao, TUNEL - 3);
  return boca;
}

/** Tijolo com a luz das lâmpadas já pintada: um vão de lâmpada a lâmpada por repetição. */
function criarTunel(chao: number): Group {
  const tunel = new Group();
  const tijolo = pintarTextura(256, 256, (u, v) => {
    // u corre em volta do arco, v ao longo do túnel.
    const fiada = Math.floor(v * 40);
    const junta = (v * 40) % 1 < 0.16 || (u * 26 + (fiada % 2) * 0.5) % 1 < 0.08;
    const tom = 0.7 + 0.5 * ruido(Math.floor(u * 26 + (fiada % 2) * 0.5) * 3.7, fiada * 1.9, 8) + 0.3 * ruido(u * 60, v * 60, 9);
    const daLampada = Math.min(Math.abs(u - 0.13), Math.abs(u - 0.87)) * 3.2;
    const aoLongo = Math.min(v, 1 - v) * 2.1;
    const brilho = 0.05 + 1.7 / (1 + 16 * (daLampada ** 2 + aoLongo ** 2)) ** 1.35;
    const k = (junta ? 0.35 : 1) * tom * brilho;
    return [k * 0.95, k * 0.5, k * 0.2];
  });
  const voltas = COMPRIMENTO_DO_TUNEL / VAO;
  const casca = new CylinderGeometry(RAIO_DO_TUNEL, RAIO_DO_TUNEL, COMPRIMENTO_DO_TUNEL, 40, 1, true, -Math.PI / 2, Math.PI);
  casca.rotateX(-Math.PI / 2);
  const parede = new Mesh(casca, new MeshBasicMaterial({ map: repetir(tijolo, 1, voltas), side: BackSide }));
  parede.position.set(0, chao, TUNEL + COMPRIMENTO_DO_TUNEL / 2);
  const caixas: BufferGeometry[] = [];
  for (let i = 0; i <= voltas; i++) {
    for (const lado of [-1, 1]) {
      caixas.push(
        new BoxGeometry(0.3, 0.8, 2)
          .rotateZ(lado * 0.42)
          .translate(lado * (RAIO_DO_TUNEL * 0.9 - 0.12), RAIO_DO_TUNEL * 0.4, TUNEL + i * VAO),
      );
    }
  }
  const lampadas = new Mesh(mergeGeometries(caixas), new MeshBasicMaterial({ color: '#fff0c0' }));
  lampadas.position.y = chao;
  const fundo = new Mesh(new PlaneGeometry(20, 20).rotateY(Math.PI), new MeshBasicMaterial({ color: '#000000' }));
  fundo.position.set(0, chao + 4, TUNEL + COMPRIMENTO_DO_TUNEL - 1);
  const piso = new Mesh(
    new PlaneGeometry(RAIO_DO_TUNEL * 2 + 1, COMPRIMENTO_DO_TUNEL + 3).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: '#1c0f07' }),
  );
  piso.position.set(0, chao + 0.05, TUNEL + COMPRIMENTO_DO_TUNEL / 2 - 1.5);
  tunel.add(parede, lampadas, fundo, piso);
  return tunel;
}

export const TANQUE = { raio: 2.35, eixo: 3.1, modulo: 21, modulos: 4, comprimento: 84 };
/** Escotilhas do teto, em metros a partir da traseira. */
export const ESCOTILHAS = Array.from({ length: 6 }, (_, i) => 19 + i * 11.5);
export const RAIO_DA_ESCOTILHA = 0.75;
export const ALTURA_DA_ESCOTILHA = 0.34;

/** Comboio de tanques na estrada. A origem fica no chão, na traseira; anda para +Z. */
export function criarCarreta(): Group {
  const carreta = new Group();
  carreta.name = 'carreta';
  const chapa = pintarTextura(256, 256, (u, v) => {
    const g = 0.5 + 0.1 * fractal(u * 48, v * 6, 3, 6, 6) + 0.05 * fractal(u * 6, v * 24, 3, 7, 6) - ((v * 4) % 1 < 0.02 ? 0.16 : 0);
    return [g, g, g * 0.98];
  });
  const cinza = new MeshLambertMaterial({ map: repetir(chapa, 2, 2) });
  const escuro = new MeshLambertMaterial({ color: '#1a1b1e' });
  const claras: BufferGeometry[] = [];
  const escuras: BufferGeometry[] = [];
  const { raio, eixo, modulo, modulos } = TANQUE;
  for (let m = 0; m < modulos; m++) {
    const z0 = m * modulo;
    claras.push(new CylinderGeometry(raio, raio, modulo - 0.7, 40).rotateX(Math.PI / 2).translate(0, eixo, z0 + modulo / 2));
    escuras.push(new CylinderGeometry(raio * 0.9, raio * 0.9, 1, 32).rotateX(Math.PI / 2).translate(0, eixo, z0 + modulo));
    for (const f of [0.06, 0.5, 0.94]) {
      claras.push(new TorusGeometry(raio, 0.05, 6, 40).translate(0, eixo, z0 + modulo * f));
    }
    escuras.push(new BoxGeometry(2.2, 0.35, modulo - 2).translate(0, 0.95, z0 + modulo / 2));
    for (const z of [3, 4.4, modulo - 4.4, modulo - 3]) {
      for (const lado of [-1, 1]) {
        escuras.push(new CylinderGeometry(0.55, 0.55, 0.5, 18).rotateZ(Math.PI / 2).translate(lado * 1.2, 0.55, z0 + z));
      }
    }
  }
  for (const z of ESCOTILHAS) {
    claras.push(new CylinderGeometry(RAIO_DA_ESCOTILHA, RAIO_DA_ESCOTILHA + 0.05, ALTURA_DA_ESCOTILHA + 0.2, 28).translate(0, eixo + raio + ALTURA_DA_ESCOTILHA / 2 - 0.1, z));
    escuras.push(new CylinderGeometry(RAIO_DA_ESCOTILHA * 0.62, RAIO_DA_ESCOTILHA * 0.62, 0.05, 24).translate(0, eixo + raio + ALTURA_DA_ESCOTILHA + 0.01, z));
  }
  const frente = modulo * modulos;
  claras.push(new BoxGeometry(2.6, 2.9, 2.6).translate(0, 2.3, frente + 2.2));
  escuras.push(new BoxGeometry(2.4, 1, 4.6).translate(0, 0.9, frente + 2.6));
  escuras.push(new BoxGeometry(2.3, 0.9, 0.1).translate(0, 2.9, frente + 3.52));
  for (const material of [cinza, escuro]) {
    const malha = new Mesh(mergeGeometries(material === cinza ? claras : escuras), material);
    malha.castShadow = malha.receiveShadow = true;
    malha.frustumCulled = false;
    carreta.add(malha);
  }
  return carreta;
}

/** Ponto do teto do tanque: `s` metros da traseira, `a` radianos para o lado. */
export function pontoDoTeto(carretaZ: number, chao: number, s: number, a: number, alvo: Vector3): Vector3 {
  return alvo.set(Math.sin(a) * TANQUE.raio, chao + TANQUE.eixo + Math.cos(a) * TANQUE.raio, carretaZ + s);
}

/** Prancha amarela de 1,56 m: comprimento em Z, topo em Y = 0, pontas viradas para cima. */
export function criarPrancha(): Mesh<BufferGeometry, MeshLambertMaterial> {
  const seg = 34;
  const fatias = 8;
  const meio = 0.82;
  const posicoes: number[] = [];
  const cores: number[] = [];
  const indices: number[] = [];
  const largura = (t: number) => {
    const ponta = limitar((Math.abs(t) - 0.74) / 0.26, 0, 1);
    return (0.165 - 0.02 * (1 - t * t)) * Math.sqrt(Math.max(0, 1 - ponta ** 2.6)) + 0.002;
  };
  for (const lado of [0, 1]) {
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * 2 - 1;
      const sobe = 0.105 * limitar((Math.abs(t) - 0.68) / 0.32, 0, 1) ** 1.8;
      for (let j = 0; j <= fatias; j++) {
        const x = ((j / fatias) * 2 - 1) * largura(t);
        posicoes.push(x, sobe - lado * 0.026, t * meio);
        cores.push(...(lado ? [0.72, 0.68, 0.03] : [0.93, 0.87, 0.04]));
      }
    }
  }
  const metade = (seg + 1) * (fatias + 1);
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < fatias; j++) {
      const k = i * (fatias + 1) + j;
      const l = k + fatias + 1;
      indices.push(k, l, k + 1, k + 1, l, l + 1);
      indices.push(metade + k, metade + k + 1, metade + l, metade + k + 1, metade + l + 1, metade + l);
    }
    for (const j of [0, fatias]) {
      const k = i * (fatias + 1) + j;
      const l = k + fatias + 1;
      if (j) indices.push(k, l, metade + k, l, metade + l, metade + k);
      else indices.push(k, metade + k, l, l, metade + k, metade + l);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(posicoes), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(cores), 3));
  g.setIndex(indices);
  const solta = g.toNonIndexed();
  solta.computeVertexNormals();
  const prancha = new Mesh(solta, new MeshLambertMaterial({ vertexColors: true }));
  prancha.castShadow = prancha.receiveShadow = true;
  return prancha;
}

/** Sulco que a prancha deixa na neve: fundo na sombra e uma beira clara. */
export class Rastro extends Mesh<BufferGeometry, MeshBasicMaterial> {
  static readonly #TAMANHO = 260;
  readonly #posicoes: Float32Array;
  readonly #cores: Float32Array;
  #n = 0;
  readonly #ultimo = new Vector3(Infinity, 0, 0);

  constructor() {
    const n = Rastro.#TAMANHO;
    const g = new BufferGeometry();
    const posicoes = new Float32Array(n * 6);
    const cores = new Float32Array(n * 8);
    const uvs = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) uvs.set([0, i / 7, 1, i / 7], i * 4);
    g.setAttribute('position', new BufferAttribute(posicoes, 3));
    g.setAttribute('color', new BufferAttribute(cores, 4));
    g.setAttribute('uv', new BufferAttribute(uvs, 2));
    const indices: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = [i * 2, ((i + 1) % n) * 2];
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    g.setIndex(indices);
    const corte = pintarTextura(64, 64, (u, v) => {
      const x = u + 0.05 * ruido(u * 4, v * 9, 51, 0);
      const morto = degrau(0, 0.12, u) * (1 - degrau(0.88, 1, u));
      const sombra = Math.exp(-(((x - 0.3) / 0.1) ** 2)) * 0.62 + Math.exp(-(((x - 0.68) / 0.07) ** 2)) * 0.34;
      const beira = Math.exp(-(((x - 0.44) / 0.06) ** 2)) * 0.5 + Math.exp(-(((x - 0.84) / 0.06) ** 2)) * 0.6;
      const claro = beira / (sombra + beira + 0.001);
      return [misturar(0.13, 1, claro), misturar(0.13, 1, claro), misturar(0.2, 1, claro), Math.max(sombra, beira) * morto];
    });
    super(
      g,
      new MeshBasicMaterial({ map: corte, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: 2 }),
    );
    this.#posicoes = posicoes;
    this.#cores = cores;
    this.frustumCulled = false;
  }

  /** Chame a cada passo com a prancha no chão; `forca` 0 interrompe o sulco. */
  marcar(p: Vector3, rumo: number, meia: number, forca: number, altura: (x: number, z: number) => number): void {
    if (this.#ultimo.distanceToSquared(p) < 0.16) return;
    // Depois de um voo começa outro sulco: nada de risco no ar até aqui.
    const emenda = this.#ultimo.distanceToSquared(p) < 4;
    this.#ultimo.copy(p);
    const n = Rastro.#TAMANHO;
    const i = this.#n % n;
    const [dx, dz] = [Math.cos(rumo) * meia, -Math.sin(rumo) * meia];
    const borda = (lado: number) => [p.x + dx * lado, altura(p.x + dx * lado, p.z + dz * lado) + 0.012, p.z + dz * lado];
    this.#posicoes.set([...borda(-1), ...borda(1)], i * 6);
    const a = emenda ? forca : 0;
    if (!emenda) this.#cores[((i + n - 1) % n) * 8 + 3] = this.#cores[((i + n - 1) % n) * 8 + 7] = 0;
    this.#cores.set([1, 1, 1, a, 1, 1, 1, a], i * 8);
    // O próximo trecho do anel é o mais velho: apagado, não vira um risco até aqui.
    const proximo = (i + 1) % n;
    this.#cores[proximo * 8 + 3] = this.#cores[proximo * 8 + 7] = 0;
    this.#posicoes.set([...borda(-1), ...borda(1)], proximo * 6);
    for (let k = 2; k < 40; k++) {
      const v = ((i + k) % n) * 8;
      this.#cores[v + 3]! *= 0.96;
      this.#cores[v + 7]! *= 0.96;
    }
    this.#n++;
    this.geometry.attributes['position']!.needsUpdate = true;
    this.geometry.attributes['color']!.needsUpdate = true;
  }
}
