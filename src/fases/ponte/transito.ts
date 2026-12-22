import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshPhongMaterial,
  Shape,
  SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sorteio } from '../../motor/sorteio';
import { FAIXAS, PISTA } from './estrutura';

type Ponto = [z: number, y: number];

/** Perfil de lado (z para a frente, y para cima) com a largura dada e cantos quebrados. */
function lateral(pontos: Ponto[], largura: number, quina = 0.07): BufferGeometry {
  const s = new Shape();
  pontos.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  return new ExtrudeGeometry(s, { depth: largura - quina * 2, bevelEnabled: true, bevelSize: quina, bevelThickness: quina, bevelSegments: 2, curveSegments: 6 })
    .translate(0, 0, -largura / 2 + quina)
    .rotateY(-Math.PI / 2);
}

function pintada(g: BufferGeometry, cor: string): BufferGeometry {
  const solta = g.index ? g.toNonIndexed() : g;
  solta.deleteAttribute('uv');
  const c = new Color(cor);
  const cores = new Float32Array(solta.attributes['position']!.count * 3);
  for (let i = 0; i < cores.length; i += 3) c.toArray(cores, i);
  solta.setAttribute('color', new BufferAttribute(cores, 3));
  return solta;
}

const rodas = (eixos: number[], meia: number, raio: number) =>
  eixos.flatMap(z =>
    [-1, 1].flatMap(lado => [
      pintada(new CylinderGeometry(raio, raio, 0.22, 14).rotateZ(Math.PI / 2).translate(lado * meia, raio, z), '#0c0c0e'),
      pintada(new CylinderGeometry(raio * 0.55, raio * 0.55, 0.24, 10).rotateZ(Math.PI / 2).translate(lado * meia, raio, z), '#8a8a90'),
    ]),
  );
const farois = (z: number, y: number, meia: number, cor: string) =>
  [-1, 1].map(lado => pintada(new BoxGeometry(0.34, 0.16, 0.06).translate(lado * meia, y, z), cor));

const VIDRO = '#0d1018';
/** Branco vira a cor de cada carro; o resto é tingido junto, por isso já nasce quase preto. */
function sedan(): BufferGeometry {
  return mergeGeometries([
    pintada(lateral([[-2.2, 0.35], [2.2, 0.35], [2.25, 0.72], [1.1, 0.92], [-1.7, 0.95], [-2.25, 0.86]], 1.75), '#ffffff'),
    pintada(lateral([[-1.75, 0.92], [1.15, 0.9], [0.35, 1.36], [-1.05, 1.38]], 1.5), VIDRO),
    pintada(lateral([[-1.08, 1.34], [0.4, 1.32], [0.3, 1.43], [-0.98, 1.44]], 1.36, 0.04), '#ffffff'),
    ...rodas([-1.4, 1.4], 0.8, 0.32),
    ...farois(2.3, 0.66, 0.6, '#fffbe0'),
    ...farois(-2.32, 0.7, 0.6, '#ff2010'),
  ]);
}
function fusca(): BufferGeometry {
  const arco: Ponto[] = [[-2, 0.4], [2, 0.4], [1.95, 0.72], [1.3, 0.98], [0.75, 1.02], [0.35, 1.38], [-0.3, 1.5], [-0.95, 1.36], [-1.6, 0.98], [-2, 0.66]];
  return mergeGeometries([
    pintada(lateral(arco, 1.35, 0.16), '#ffffff'),
    pintada(lateral([[0.3, 1], [0.72, 1.02], [0.38, 1.33], [-0.86, 1.32], [-1.1, 1]], 1.42, 0.03), VIDRO),
    ...[-1.2, 1.25].flatMap(z => [-1, 1].map(lado => pintada(new SphereGeometry(0.46, 12, 8).scale(0.5, 0.85, 1.1).translate(lado * 0.72, 0.48, z), '#e8e8e8'))),
    ...rodas([-1.2, 1.25], 0.76, 0.31),
    ...farois(1.98, 0.68, 0.5, '#fffbe0'),
  ]);
}
function furgao(): BufferGeometry {
  return mergeGeometries([
    pintada(lateral([[-2.4, 0.4], [2.35, 0.4], [2.4, 0.95], [1.75, 1.15], [1.15, 2], [-2.35, 2.05]], 1.85), '#ffffff'),
    pintada(lateral([[1.1, 1.18], [1.72, 1.17], [1.2, 1.88], [0.2, 1.88], [0.2, 1.18]], 1.89, 0.02), VIDRO),
    pintada(new BoxGeometry(1.5, 0.6, 0.05).translate(0, 1.5, -2.44), VIDRO),
    ...rodas([-1.5, 1.5], 0.85, 0.36),
    ...farois(2.46, 0.8, 0.66, '#fffbe0'),
    ...farois(-2.47, 0.95, 0.7, '#ff2010'),
  ]);
}

/** Caminhão-baú. O teto do baú fica em `BAU.topo`, de `BAU.de` a `BAU.ate` metros da origem. */
export const BAU = { topo: 3.7, de: -5.4, ate: 3.1, largura: 2.5 };
function caminhao(): BufferGeometry {
  const { topo, de, ate, largura } = BAU;
  return mergeGeometries([
    pintada(lateral([[de, 1.05], [ate, 1.05], [ate, topo - 0.05], [de, topo - 0.05]], largura, 0.05), '#ffffff'),
    // Travessas no teto e nos lados, e a quina de metal.
    ...Array.from({ length: 9 }, (_, i) => pintada(new BoxGeometry(largura + 0.13, topo - 1.1, 0.07).translate(0, (topo + 1.1) / 2 + 0.012, de + 0.25 + i * 1), '#d2d2d4')),
    ...[-1, 1].map(l => pintada(new BoxGeometry(0.09, 0.09, ate - de + 0.1).translate(l * (largura / 2 + 0.03), topo - 0.03, (ate + de) / 2), '#8d8f98')),
    pintada(lateral([[ate + 0.25, 0.6], [ate + 2.6, 0.6], [ate + 2.65, 1.5], [ate + 2.2, 2.65], [ate + 0.25, 2.7]], 2.3), '#c8c8cc'),
    pintada(lateral([[ate + 1.2, 1.6], [ate + 2.6, 1.6], [ate + 2.2, 2.45], [ate + 1.2, 2.45]], 2.34, 0.02), VIDRO),
    pintada(new BoxGeometry(1.1, 0.4, 8.2).translate(0, 0.85, -0.6), '#101014'),
    ...rodas([de + 1, de + 2.1, ate + 1.4], 1.05, 0.5),
    ...farois(ate + 2.7, 0.95, 0.85, '#fffbe0'),
    ...farois(de - 0.05, 0.95, 0.95, '#ff2010'),
  ]);
}

const TINTAS = ['#b3140e', '#e8e8ea', '#17181c', '#1d2f6e', '#3b6b3e', '#c9a51c', '#6f747e', '#e8e8ea', '#17181c', '#7c1d16'];
const pintura = () => new MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: '#7a7f92' });

/** Carros nas seis faixas, sem fim: quem passa de uma ponta da pista volta na outra. */
export class Transito extends Group {
  readonly #carros: { malha: InstancedMesh; i: number; faixa: number; x: number; z: number; v: number; some: boolean }[] = [];
  readonly #m = new Matrix4();
  readonly #volta = new Matrix4().makeRotationY(Math.PI);

  constructor(semente: number) {
    super();
    const s = new Sorteio(semente * 3 + 1);
    const formas = [sedan(), fusca(), furgao(), caminhao()];
    const porForma = [150, 40, 50, 26];
    const material = pintura();
    const malhas = formas.map((g, i) => new InstancedMesh(g, material, porForma[i]!));
    const usados = [0, 0, 0, 0];
    const comprimento = PISTA.ate - PISTA.de;
    const total = porForma.reduce((a, b) => a + b);
    const cor = new Color();
    // Cada faixa tem uma velocidade só: ninguém atravessa o carro da frente.
    const velocidades = [17, 20, 23, 23, 20, 17];
    const porFaixa = Math.ceil(total / FAIXAS.length);
    for (let n = 0; n < total; n++) {
      const faixa = n % FAIXAS.length;
      let qual = s.valor() < 0.56 ? 0 : s.inteiro(1, 3);
      while (usados[qual]! >= porForma[qual]!) qual = (qual + 1) % 4;
      const i = usados[qual]!++;
      const vaga = Math.floor(n / FAIXAS.length);
      this.#carros.push({
        malha: malhas[qual]!,
        i,
        faixa,
        some: false,
        x: FAIXAS[faixa]! + s.entre(-0.2, 0.2),
        z: PISTA.de + ((vaga + s.entre(0.12, 0.6)) / porFaixa) * comprimento,
        v: velocidades[faixa]! * (faixa < 3 ? 1 : -1),
      });
      malhas[qual]!.setColorAt(i, cor.set(qual === 3 && s.chance(0.6) ? '#26262c' : s.escolher(TINTAS)));
    }
    for (const malha of malhas) {
      malha.frustumCulled = false;
      malha.castShadow = malha.receiveShadow = true;
      this.add(malha);
    }
    this.atualizar(0);
  }

  /** Some com quem estiver numa faixa entre `de` e `ate`, para outro carro caber ali. */
  abrirVaga(faixa: number, de: number, ate: number): void {
    for (const c of this.#carros) if (c.faixa === faixa && c.z > de && c.z < ate) c.some = true;
  }

  /** `daDireita`, se vier, é a velocidade de toda a faixa da direita: a do caminhão da chegada. */
  atualizar(dt: number, daDireita?: number): void {
    const comprimento = PISTA.ate - PISTA.de;
    for (const c of this.#carros) {
      c.z += (c.faixa === 0 && daDireita !== undefined ? daDireita : c.v) * dt;
      if (c.z > PISTA.ate) c.z -= comprimento;
      if (c.z < PISTA.de) c.z += comprimento;
      if (c.v < 0) this.#m.copy(this.#volta);
      else this.#m.identity();
      if (c.some) this.#m.makeScale(0, 0, 0);
      this.#m.setPosition(c.x, 0.02, c.z);
      c.malha.setMatrixAt(c.i, this.#m);
    }
    for (const malha of this.children as InstancedMesh[]) malha.instanceMatrix.needsUpdate = true;
  }
}

/** O caminhão em que a fase acaba. */
export function criarCaminhao(): Mesh {
  const g = caminhao();
  const malha = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, color: '#b4ada0' }));
  malha.name = 'caminhao';
  malha.castShadow = malha.receiveShadow = true;
  return malha;
}

/** Conversível azul de faixas brancas, que passa no fim e puxa a fase seguinte. */
export function criarConversivel(): Mesh {
  const azul = '#1536b8';
  const branco = '#f2f3f8';
  const corpo: Ponto[] = [[-2.25, 0.34], [2.25, 0.34], [2.32, 0.7], [1.0, 0.92], [0.55, 0.94], [0.5, 0.7], [-1.0, 0.7], [-1.1, 0.96], [-2.2, 0.94]];
  const g = mergeGeometries([
    pintada(lateral(corpo, 1.85, 0.1), azul),
    ...[-0.26, 0.26].flatMap(x => [
      pintada(lateral([[0.56, 0.9], [2.33, 0.66], [2.34, 0.72], [1.0, 1.035], [0.56, 1.05]], 0.2, 0.01).translate(x, 0, 0), branco),
      pintada(lateral([[-2.33, 0.6], [-1.12, 0.9], [-1.12, 1.07], [-2.3, 1.05]], 0.2, 0.01).translate(x, 0, 0), branco),
    ]),
    pintada(lateral([[0.62, 0.95], [0.7, 0.95], [0.3, 1.38], [0.24, 1.36]], 1.55, 0.01), '#9fb4d8'),
    pintada(new BoxGeometry(1.5, 0.5, 0.2).rotateX(-0.2).translate(0, 0.95, -0.85), '#e9e4da'),
    pintada(new BoxGeometry(1.5, 0.12, 1.4).translate(0, 0.6, -0.2), '#1a1416'),
    // Quem dirige, visto de longe: tronco, cabeça loira e braços no volante.
    pintada(new SphereGeometry(0.24, 14, 10).scale(1, 1.25, 0.7).translate(0.42, 1.05, -0.5), '#c98f6a'),
    pintada(new SphereGeometry(0.12, 14, 10).scale(0.9, 1.15, 1).translate(0.42, 1.5, -0.48), '#c98f6a'),
    pintada(new SphereGeometry(0.14, 14, 10).scale(1, 1.05, 1).translate(0.42, 1.55, -0.52), '#e6d59a'),
    ...[-1, 1].map(l => pintada(new CylinderGeometry(0.045, 0.045, 0.62, 8).rotateX(1.25).translate(0.42 + l * 0.2, 1.08, -0.18), '#c98f6a')),
    ...rodas([-1.45, 1.4], 0.86, 0.34),
    ...farois(2.36, 0.62, 0.66, '#fffbe0'),
    ...farois(-2.36, 0.72, 0.66, '#ff2010'),
  ]);
  const carro = new Mesh(g, new MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: '#aab4d8' }));
  carro.castShadow = carro.receiveShadow = true;
  return carro;
}
