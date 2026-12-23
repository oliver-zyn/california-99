import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  type IUniform,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  type Texture,
  Vector3,
} from 'three';
import { degrau, misturar, TAU } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { lavaLisa } from './lava';
import { clima, cristal, cristalino, FOCOS, pedregulho, type Pedraria, rochaDaFrente, rochoso } from './rocha';
import { BOCA, LAVA, RAIO_DA_BOCA } from './roteiro';

/** Meio lado da plataforma e meia largura das passarelas. */
export const PLATAFORMA = { meia: 2.95, quina: 0.9, passarela: 0.8, longe: 24 };
/** As passarelas sobem com o lago, em radianos. */
const SOBE = 0.055;
const PAREDE = 25;
/** Ângulo, distância, altura, alcance e cor. */
const LUZES: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [0.4, 15, 5, 11, 0.42, 0.36, 0.7], [2.5, 16, 7, 12, 0.36, 0.32, 0.62], [4.4, 15, 4, 11, 0.42, 0.36, 0.7],
  [1.4, 17, 1, 10, 0.8, 0.24, 0.42], [3.4, 17, 1, 11, 0.8, 0.24, 0.42], [5.5, 17, 1, 10, 0.8, 0.24, 0.42],
];
/** Ângulo, distância do cubo, altura do topo e largura de cada rocha do primeiro plano. */
const DA_FRENTE: readonly [number, number, number, number][] = [
  [1.2, 4.7, 0.78, 0.5], [2.3, 4.75, 1.02, 0.3], [2.76, 4.7, 0.62, 0.62], [3.75, 4.8, 1.15, 0.3], [4.34, 4.7, 0.7, 0.55], [5.4, 4.75, 1.0, 0.34],
];
/** Cristais soltos em volta da roda: poucos e grandes perto, os outros ao fundo. */
const CRISTAIS = { perto: 20, longe: 34 };

/** Largura e altura do losango da grade, em metros, e meia grossura da tira de aço, em partes do losango. */
const MALHA = { largo: 0.3, alto: 0.17, tira: 0.12 };

/**
 * Chapa expandida, de furos em losango: a lava aparece por baixo. O desenho é calculado no ponto, e não numa
 * textura: onde o furo fica menor que um pixel, ele vira uma chapa lisa meio transparente em vez de chuvisco.
 */
export function chapaExpandida(): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ side: 2, transparent: true, color: '#5a616f', shininess: 50, specular: '#7a4a34' });
  m.customProgramCacheKey = () => 'chapa expandida';
  m.onBeforeCompile = c => {
    c.vertexShader = c.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vChapa;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChapa = position.xz;');
    c.fragmentShader = c.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vChapa;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 malha = vChapa / vec2(${MALHA.largo}, ${MALHA.alto});
        vec2 eixos = vec2(malha.x + malha.y, malha.x - malha.y);
        vec2 passo = max(fwidth(eixos), 1e-4);
        vec2 beira = abs(fract(eixos) - 0.5);
        const float corte = ${(0.5 - MALHA.tira).toFixed(3)};
        vec2 tira = smoothstep(corte - passo * 0.6, corte + passo * 0.6, beira);
        float longe = smoothstep(0.22, 0.6, max(passo.x, passo.y));
        float aco = mix(1.0 - (1.0 - tira.x) * (1.0 - tira.y), 0.74, longe);
        // A tira tem um lado que pega luz e outro na sombra.
        vec2 lado = (fract(eixos) - 0.5) * tira;
        diffuseColor.rgb *= mix(0.78 + 0.9 * (step(0.0, lado.x) * tira.x - 0.4 * step(lado.y, 0.0) * tira.y), 0.9, longe);
        diffuseColor.a *= aco;
        if (diffuseColor.a < 0.02) discard;`,
      );
  };
  return m;
}

const quadrado = (meia: number, raio: number, p: Shape | Path = new Shape()) => {
  const q = meia - raio;
  p.moveTo(-q, -meia);
  p.lineTo(q, -meia);
  p.quadraticCurveTo(meia, -meia, meia, -q);
  p.lineTo(meia, q);
  p.quadraticCurveTo(meia, meia, q, meia);
  p.lineTo(-q, meia);
  p.quadraticCurveTo(-meia, meia, -meia, q);
  p.lineTo(-meia, -q);
  p.quadraticCurveTo(-meia, -meia, -q, -meia);
  return p;
};
const deitar = (s: Shape, grosso: number, topo: number) =>
  new ExtrudeGeometry(s, { depth: grosso, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, topo - grosso, 0);

function plataforma(): Group {
  const { meia, quina, passarela, longe } = PLATAFORMA;
  const g = new Group();
  const grade = chapaExpandida();
  const aco = new MeshPhongMaterial({ color: '#15171c', shininess: 70, specular: '#8a4c2a' });
  const piso = new Mesh(deitar(quadrado(meia - 0.1, quina) as Shape, 0.02, 0), grade);
  const moldura = quadrado(meia, quina) as Shape;
  moldura.holes.push(quadrado(meia - 0.26, quina - 0.2, new Path()) as Path);
  const borda = new Mesh(deitar(moldura, 0.24, 0.05), aco);
  g.add(piso, borda);
  // Travessas embaixo da grade.
  const trave = new Shape();
  trave.moveTo(-meia, -0.09);
  trave.lineTo(meia, -0.09);
  trave.lineTo(meia, 0.09);
  trave.lineTo(-meia, 0.09);
  trave.closePath();
  const barra = deitar(trave, 0.18, -0.05);
  for (const [giro, d] of [[0, -1], [0, 1], [Math.PI / 2, -1], [Math.PI / 2, 1]] as const) {
    const m = new Mesh(barra, aco);
    m.rotation.y = giro;
    m.position.set(giro ? d : 0, 0, giro ? 0 : d);
    g.add(m);
  }
  const caminho = new Shape();
  caminho.moveTo(-passarela, 0);
  caminho.lineTo(passarela, 0);
  caminho.lineTo(passarela, longe);
  caminho.lineTo(-passarela, longe);
  caminho.closePath();
  const tira = deitar(caminho, 0.02, -0.02);
  const lateral = new Shape();
  for (const l of [-1, 1]) {
    const s = l < 0 ? lateral : new Shape();
    s.moveTo(l * passarela - 0.07, 0);
    s.lineTo(l * passarela + 0.07, 0);
    s.lineTo(l * passarela + 0.07, longe);
    s.lineTo(l * passarela - 0.07, longe);
    s.closePath();
    const viga = deitar(s, 0.22, 0.04);
    for (let i = 0; i < 4; i++) {
      const m = new Mesh(viga, aco);
      m.rotation.set(SOBE, (i * Math.PI) / 2, 0, 'YXZ');
      m.position.set(-Math.sin(m.rotation.y) * meia, 0, -Math.cos(m.rotation.y) * meia);
      g.add(m);
    }
  }
  for (let i = 0; i < 4; i++) {
    const m = new Mesh(tira, grade);
    m.rotation.set(SOBE, (i * Math.PI) / 2, 0, 'YXZ');
    m.position.set(-Math.sin(m.rotation.y) * meia, 0, -Math.cos(m.rotation.y) * meia);
    g.add(m);
  }
  g.traverse(o => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  return g;
}

/** Raio da beira rasgada do teto no ângulo `a`: dentes de pedra que entram na boca. */
function beiraDaBoca(a: number): number {
  const dente = Math.abs(fractal((a / TAU) * 17, 0.5, 3, 82, 17));
  return RAIO_DA_BOCA + 1 - dente * 9 + fractal((a / TAU) * 5, 0.2, 2, 85, 5) * 3;
}

/**
 * Gola de pedra em cima do teto da gruta. De dentro do poço ela tapa tudo o que não é a boca, no preto, e só
 * a aresta pega o laranja da lava.
 */
export function gola(): Mesh<BufferGeometry, MeshBasicMaterial> {
  const voltas = 300;
  // Metros para fora da beira, metros para cima e quanto da cor da lava.
  const aneis = [[0, 0, 0.1], [0.35, 0.25, 0.04], [1.1, 0.7, 0.01], [3, 1.6, 0], [30, 12, 0]] as const;
  const [p, cores, indices]: [number[], number[], number[]] = [[], [], []];
  for (const [j, [fora, sobe, acesa]] of aneis.entries()) {
    for (let i = 0; i <= voltas; i++) {
      const a = ((i % voltas) / voltas) * TAU;
      const torto = j && j < 4 ? 1 + fractal((a / TAU) * 40, j * 3.3, 2, 91, 40) * 0.9 : 1;
      const r = beiraDaBoca(a) + fora * torto;
      p.push(Math.sin(a) * r, BOCA + 1 + sobe, Math.cos(a) * r);
      const k = acesa * (0.6 + 0.8 * Math.abs(fractal((a / TAU) * 23, j, 2, 93, 23)));
      cores.push(0.004 + 0.8 * k, 0.002 + 0.25 * k, 0.002 + 0.02 * k);
    }
  }
  for (let j = 0; j < aneis.length - 1; j++) {
    for (let i = 0; i < voltas; i++) {
      const a = j * (voltas + 1) + i;
      indices.push(a, a + 1, a + voltas + 1, a + 1, a + voltas + 2, a + voltas + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(cores), 3));
  g.setIndex(indices);
  return new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: 2, fog: false }));
}

/** Teto com a boca do poço e a parede em volta do lago, numa folha só. */
function gruta(): BufferGeometry {
  const [voltas, linhas] = [150, 64];
  const p: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= linhas; j++) {
    const t = j / linhas;
    for (let i = 0; i <= voltas; i++) {
      const a = ((i % voltas) / voltas) * TAU;
      const irregular = fractal((a / TAU) * 9, t * 9, 4, 81, 9);
      const boca = beiraDaBoca(a);
      // Metade da folha é teto, metade é parede.
      const k = Math.min(1, t / 0.55);
      const parede = degrau(0.55, 0.62, t);
      const saliente = Math.abs(fractal((a / TAU) * 13, t * 7, 3, 87, 13)) * 7;
      const r = misturar(boca, PAREDE, k ** 1.2) + (irregular * 7 - saliente) * parede;
      const y = t < 0.55 ? misturar(BOCA + 1, 17, k ** 1.7) + irregular * 5 * degrau(0, 0.15, k) : misturar(17, LAVA - 3, (t - 0.55) / 0.45) + irregular * 2;
      p.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
  }
  for (let j = 0; j < linhas; j++) {
    for (let i = 0; i < voltas; i++) {
      const a = j * (voltas + 1) + i;
      indices.push(a, a + 1, a + voltas + 1, a + 1, a + voltas + 2, a + voltas + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** O lago sobe um pouco para longe: de pé na plataforma, a lava vira uma faixa larga atrás das pernas. */
function lago(): BufferGeometry {
  const g = new PlaneGeometry(76, 76, 76, 76).rotateX(-Math.PI / 2);
  const p = g.attributes['position'] as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const longe = degrau(7, 19, Math.hypot(x, z));
    p.setY(i, longe * (1.25 + ruido(x * 0.16, z * 0.16, 12) * 0.55));
  }
  return g;
}

/** O lago de lava, a plataforma, os cristais que flutuam e as pedras em volta. */
export class Caverna extends Group {
  readonly #cristais: { malha: InstancedMesh; i: number; x: number; y: number; z: number; tamanho: number; giro: number }[] = [];
  readonly #malhas: InstancedMesh[];
  /** Rochas do primeiro plano: passam na frente de quem está na roda. */
  readonly daFrente: InstancedMesh;
  readonly #m = new Matrix4();
  readonly #q = new Quaternion();
  readonly #v = new Vector3();
  readonly #e = new Vector3();
  readonly #eixo = new Vector3();

  constructor(pedraria: Pedraria, grao: Texture, tempo: IUniform<number>, semente: number) {
    super();
    const s = new Sorteio(semente + 300);
    const rocha = rochoso(pedraria, { porMetro: 0.1, color: '#8d7a72', specular: '#000000', gruta: true });
    const folha = new Mesh(gruta(), rocha);
    folha.material.side = 2;
    const lava = new Mesh(lago(), lavaLisa(grao, tempo));
    lava.position.y = LAVA;
    this.add(folha, gola(), lava, plataforma());

    // Pedras que saem da lava e colunas de rocha em volta.
    const solta = rochoso(pedraria, { porMetro: 0.2, color: '#6f5f58', specular: '#000000' });
    const formas = [4, 9].map(n => pedregulho(n, 4));
    const pedras = formas.map(g => new InstancedMesh(g, solta, 34));
    pedras.forEach(malha => {
      for (let i = 0; i < 34; i++) {
        const coluna = i % 6 === 0;
        const [a, d] = [s.entre(0, TAU), coluna ? s.entre(13, 21) : s.entre(8, 21)];
        const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
        const naPassarela = Math.min(Math.abs(x), Math.abs(z)) < 3.4;
        const t = coluna ? s.entre(1.5, 2.8) : s.entre(0.3, 1.15);
        this.#v.set(x + (naPassarela ? 4.5 * Math.sign(x || 1) : 0), LAVA + (coluna ? 3 : 0.1), z + (naPassarela ? 4.5 * Math.sign(z || 1) : 0));
        this.#q.setFromAxisAngle(this.#eixo.set(0, 1, 0), s.entre(0, TAU));
        malha.setMatrixAt(i, this.#m.compose(this.#v, this.#q, this.#e.set(t, coluna ? s.entre(8, 14) : t * s.entre(0.6, 1.5), t)));
      }
      this.add(malha);
    });

    // Rochas altas perto da câmera: passam na frente, escuras, enquanto ela dá a volta.
    const perto = new InstancedMesh(rochaDaFrente(9, 2.9), new MeshPhongMaterial({ color: '#0b0706', shininess: 4 }), DA_FRENTE.length);
    DA_FRENTE.forEach(([a, d, topo, largo], i) => {
      this.#v.set(Math.sin(a) * d, topo - 2.6, Math.cos(a) * d);
      this.#q.setFromAxisAngle(this.#eixo.set(0, 1, 0), i * 2.1);
      perto.setMatrixAt(i, this.#m.compose(this.#v, this.#q, this.#e.set(largo, 2.9, largo)));
    });
    perto.frustumCulled = false;
    this.daFrente = perto;
    this.add(perto);

    const vidro = cristalino('#a598d8', 0.86);
    const porForma = Math.ceil((CRISTAIS.perto + CRISTAIS.longe) / 3);
    this.#malhas = [2, 5, 11].map(n => new InstancedMesh(cristal(n), vidro, porForma));
    for (const malha of this.#malhas) {
      malha.frustumCulled = false;
      this.add(malha);
    }
    for (let n = 0; n < CRISTAIS.perto + CRISTAIS.longe; n++) {
      const longe = n >= CRISTAIS.perto;
      // Os de perto se repartem pela volta inteira, em alturas que alternam.
      const a = longe ? s.entre(0, TAU) : ((n + s.entre(-0.3, 0.3)) / CRISTAIS.perto) * TAU;
      const d = longe ? s.entre(5.4, 12) : s.entre(3.5, 4.5);
      const y = longe ? s.entre(0.2, 6) : n % 3 === 0 ? s.entre(0.25, 0.8) : s.entre(1.3, 2.9);
      this.#cristais.push({ malha: this.#malhas[n % 3]!, i: Math.floor(n / 3), x: Math.sin(a) * d, y, z: Math.cos(a) * d, tamanho: longe ? s.entre(0.2, 0.55) : s.entre(0.12, 0.24), giro: s.entre(-1, 1) });
    }
    this.desenhar(0);
  }

  /** `olho` é a câmera, no espaço da caverna: o cristal que ficaria colado na lente encolhe até sumir. */
  desenhar(tempo: number, olho?: Vector3): void {
    for (const c of this.#cristais) {
      this.#eixo.set(Math.sin(c.giro * 9), 1.2, Math.cos(c.giro * 7)).normalize();
      this.#q.setFromAxisAngle(this.#eixo, c.giro * 5 + tempo * (0.35 + Math.abs(c.giro) * 0.4));
      this.#v.set(c.x, c.y + Math.sin(tempo * 0.7 + c.giro * 8) * 0.12, c.z);
      const cabe = olho ? degrau(2.6, 3.6, olho.distanceTo(this.#v)) : 1;
      c.malha.setMatrixAt(c.i, this.#m.compose(this.#v, this.#q, this.#e.setScalar(c.tamanho * Math.max(cabe, 1e-3))));
    }
    for (const malha of this.#malhas) malha.instanceMatrix.needsUpdate = true;
  }

  /** Luzes soltas da câmara: três frias, dos cristais, e o vermelho da lava ao pé da parede. */
  acender(): void {
    LUZES.forEach(([a, d, y, alcance, r, g, b], i) => {
      clima.focos.value[i]!.set(Math.sin(a) * d, y, Math.cos(a) * d, alcance);
      clima.coresDosFocos.value[i]!.setRGB(r, g, b);
    });
    for (let i = LUZES.length; i < FOCOS; i++) clima.coresDosFocos.value[i]!.setRGB(0, 0, 0);
  }
}
