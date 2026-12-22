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
function caminhao(bau = '#ffffff', cabine = '#c8c8cc', friso = '#d2d2d4'): BufferGeometry {
  const { topo, de, ate, largura } = BAU;
  return mergeGeometries([
    pintada(lateral([[de, 1.05], [ate, 1.05], [ate, topo - 0.05], [de, topo - 0.05]], largura, 0.05), bau),
    // Para-choque, grade, espelhos, degrau e escapamento.
    pintada(new BoxGeometry(2.36, 0.3, 0.2).translate(0, 0.62, ate + 2.72), '#8d8f98'),
    pintada(new BoxGeometry(1.3, 0.62, 0.06).translate(0, 1.18, ate + 2.68), '#17181c'),
    ...[0, 1, 2, 3].map(i => pintada(new BoxGeometry(1.24, 0.04, 0.09).translate(0, 0.98 + i * 0.14, ate + 2.69), '#a4a7b0')),
    ...[-1, 1].flatMap(l => [
      pintada(new BoxGeometry(0.1, 0.42, 0.2).translate(l * 1.34, 2, ate + 2.2), '#17181c'),
      pintada(new BoxGeometry(0.3, 0.04, 0.04).translate(l * 1.22, 2.18, ate + 2.2), '#17181c'),
      pintada(new BoxGeometry(0.2, 0.08, 0.9).translate(l * 1.1, 0.5, ate + 1.2), '#5a5c64'),
      pintada(new CylinderGeometry(0.07, 0.07, 1.9, 10).translate(l * 1.02, 2.6, ate + 0.14), '#a4a7b0'),
    ]),
    // Travessas no teto e nos lados, e a quina de metal.
    ...Array.from({ length: 9 }, (_, i) => pintada(new BoxGeometry(largura + 0.13, topo - 1.1, 0.07).translate(0, (topo + 1.1) / 2 + 0.012, de + 0.25 + i * 1), friso)),
    ...[-1, 1].map(l => pintada(new BoxGeometry(0.09, 0.09, ate - de + 0.1).translate(l * (largura / 2 + 0.03), topo - 0.03, (ate + de) / 2), '#8d8f98')),
    pintada(lateral([[ate + 0.25, 0.6], [ate + 2.6, 0.6], [ate + 2.65, 1.5], [ate + 2.2, 2.65], [ate + 0.25, 2.7]], 2.3), cabine),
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
  readonly #carros: { malha: InstancedMesh; i: number; faixa: number; x: number; z: number; v: number; some: boolean; alto: boolean }[] = [];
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
        alto: qual === 3,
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

  /** Some com quem estiver numa faixa entre `de` e `ate`, para outro carro caber ali. Com `altos`, só os caminhões. */
  abrirVaga(faixa: number, de: number, ate: number, altos = false): void {
    for (const c of this.#carros) if (c.faixa === faixa && c.z > de && c.z < ate && (!altos || c.alto)) c.some = true;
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
  const malha = new Mesh(caminhao('#2c2e38', '#23252d', '#3d404c'), pintura());
  malha.name = 'caminhao';
  malha.castShadow = malha.receiveShadow = true;
  return malha;
}
