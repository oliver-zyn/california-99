import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { TAU, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { molhar } from './agua';
import { BAIA, FENDA, FIM, FLORESTA, type Fundo, NAUFRAGIO } from './fundo';

/** Fita em pé, de altura 1, com `tiras` lâminas cruzadas. */
function fita(tiras: number, partes: number, largura: number): BufferGeometry {
  const p: number[] = [];
  const uv: number[] = [];
  const n: number[] = [];
  const indices: number[] = [];
  for (let t = 0; t < tiras; t++) {
    const a = (t / tiras) * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const base = p.length / 3;
    for (let i = 0; i <= partes; i++) {
      const y = i / partes;
      for (const lado of [-1, 1]) {
        p.push(c * lado * largura, y, s * lado * largura);
        uv.push(lado * 0.5 + 0.5, y);
        n.push(-s * 0.4 + c * lado * 0.4, 0.75, c * 0.4 + s * lado * 0.4);
      }
      if (i === partes) continue;
      const k = base + i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  return g;
}

/**
 * Quem está rente à lente ou entre ela e o jogador some inteiro, aos poucos. Recortar só o pedaço perto deixaria tocos de
 * topo reto no meio da água. `perto` é a distância da planta à linha entre a câmera e o jogador.
 */
const SOME_INTEIRA = /* glsl */ `
  uniform vec3 quem;
  varying float vInteira;
  float daLinha(vec3 p) {
    vec3 ate = quem - cameraPosition;
    vec3 d = p - cameraPosition;
    return length(d - ate * clamp(dot(d, ate) / max(dot(ate, ate), 0.01), 0.0, 1.0));
  }`;
// O comprimento da coluna é a largura da planta: o primeiro número dela muda de sinal com o giro.
const MOSTRA = 'vInteira = smoothstep(1.2, 2.5, perto - length(instanceMatrix[0].xyz) * 0.35);\n if (vInteira <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';

/** Balanço de planta presa no chão: a ponta vai mais longe e atrasa em relação à base. */
const BALANCO = /* glsl */ `
  uniform float tempo, inclina;
  vec2 pende(float h, vec3 raiz, float alto) {
    float fase = raiz.x * 0.21 + raiz.z * 0.17;
    float dobra = h * h * alto;
    // A corrente deita todas para o mesmo lado, umas mais que as outras; a base cede pouco e a ponta chega por último.
    vec2 vai = vec2(0.93, 0.36) * (0.10 * h + 0.50 * h * h) * alto * inclina * (0.45 + 0.9 * fract(fase * 3.7));
    vai += vec2(0.93, 0.36) * sin(tempo * 0.62 + fase - h * 2.8) * dobra * 0.07;
    vai += vec2(-0.36, 0.93) * sin(tempo * 0.47 + fase * 1.7 - h * 3.4) * dobra * 0.05;
    return vai;
  }`;

function some(p: WebGLProgramParametersWithUniforms): void {
  p.fragmentShader = p.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vInteira;')
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = vInteira;');
}

function materialDePlanta(inclina: number): MeshLambertMaterial {
  return molhar(new MeshLambertMaterial({ vertexColors: true, alphaToCoverage: true, side: DoubleSide }), p => {
    p.uniforms['inclina'] = { value: inclina };
    p.vertexShader = p.vertexShader
      .replace('#include <common>', `#include <common>\n${BALANCO}\n${SOME_INTEIRA}`)
      .replace(
        '#include <project_vertex>',
        `vec3 raiz = instanceMatrix[3].xyz;
        float alto = instanceMatrix[1][1];
        vec2 vai = pende(position.y, raiz, alto);
        vec4 noLugar = instanceMatrix * vec4(transformed, 1.0);
        noLugar.xz += vai;
        noLugar.y -= dot(vai, vai) / max(alto, 0.5) * 0.45;
        vec4 mvPosition = modelViewMatrix * noLugar;
        gl_Position = projectionMatrix * mvPosition;
        float naAltura = clamp((min(cameraPosition.y, quem.y) - raiz.y) / alto, 0.0, 1.0);
        vec2 aoLado = pende(naAltura, raiz, alto);
        float perto = daLinha(raiz + vec3(aoLado.x, naAltura * alto, aoLado.y));
        ${MOSTRA}`,
      );
    some(p);
  });
}

/** Junta tiras que afinam até a ponta. Cada ponto traz o meio, para que lado a tira se abre e a meia largura. */
class Tiras {
  readonly #p: number[] = [];
  readonly #n: number[] = [];
  readonly #c: number[] = [];
  readonly #indices: number[] = [];

  tira(pontos: readonly { em: Vector3; abre: Vector3; meia: number }[], normal: Vector3, luz: (t: number) => number): void {
    const base = this.#p.length / 3;
    const fim = pontos.length - 1;
    pontos.forEach(({ em, abre, meia }, i) => {
      for (const l of i === fim ? [0] : [-1, 1]) {
        this.#p.push(em.x + abre.x * meia * l, em.y + abre.y * meia * l, em.z + abre.z * meia * l);
        this.#n.push(normal.x + abre.x * l * 0.35, normal.y, normal.z + abre.z * l * 0.35);
        const k = luz(i / fim);
        this.#c.push(0.17 * k, 0.42 * k, 0.26 * k);
      }
      const k = base + i * 2;
      if (i < fim - 1) this.#indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      else if (i < fim) this.#indices.push(k, k + 1, k + 2);
    });
  }

  entregar(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [nome, dados] of [['position', this.#p], ['normal', this.#n], ['color', this.#c]] as const) {
      g.setAttribute(nome, new BufferAttribute(new Float32Array(dados), 3));
    }
    g.setIndex(this.#indices);
    return g;
  }
}

/** Metros de altura para os quais as folhas do ramo foram desenhadas. */
const ALTO_DO_RAMO = 10;

/** Ramo de alga de altura 1: talo ondulado e folhas compridas que sobem dos lados e acabam em ponta. */
function criarRamo(semente: number, folhas: number): BufferGeometry {
  const s = new Sorteio(semente);
  const tiras = new Tiras();
  const [f1, f2, curva] = [s.valor() * TAU, s.valor() * TAU, s.entre(0.28, 0.5)];
  const talo = (y: number) => new Vector3(Math.sin(y * 5.2 + f1) * curva * y, y, Math.sin(y * 4.1 + f2) * curva * y);
  const nos = Array.from({ length: 15 }, (_, i) => i / 14);
  // Duas tiras em cruz: o talo tem espessura de qualquer lado.
  for (const abre of [new Vector3(1, 0, 0), new Vector3(0, 0, 1)]) {
    tiras.tira(nos.map(y => ({ em: talo(y), abre, meia: 0.05 * (1 - y * 0.75) })), new Vector3(0, 0.8, 0), y => 0.45 + 0.4 * y);
  }
  const [dir, abre, em] = [new Vector3(), new Vector3(), new Vector3()];
  // Garras que agarram o fundo em volta do pé: sem elas o talo acaba reto no chão, como se tivesse sido cortado.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + s.entre(-0.3, 0.3);
    const longe = s.entre(0.3, 0.55);
    dir.set(Math.sin(a), 0, Math.cos(a));
    abre.set(Math.cos(a), 0, -Math.sin(a));
    const garra = [[0.02, 0.085, 0.045], [0.35, 0.062, 0.075], [0.7, 0.045, 0.06], [1, 0.018, 0]] as const;
    tiras.tira(garra.map(([t, y, meia]) => ({ em: new Vector3().copy(dir).multiplyScalar(longe * t).setY(y), abre: abre.clone(), meia })), new Vector3(dir.x * 0.4, 0.8, dir.z * 0.4), t => 0.5 + 0.35 * t);
  }
  for (let i = 0; i < folhas; i++) {
    const y = misturar(0.05, 0.96, (i + s.entre(0, 0.7)) / folhas);
    // Folhas alternadas em volta do talo, menores na ponta.
    const a = i * 2.4 + s.entre(-0.5, 0.5);
    const longa = s.entre(0.75, 1.25) * (1 - 0.45 * y);
    const sobe = (s.entre(0.8, 1.9) * (1 - 0.3 * y)) / ALTO_DO_RAMO;
    const [larga, torce, claro] = [s.entre(0.055, 0.1), s.entre(-0.5, 0.5), s.entre(0.6, 1.3)];
    dir.set(Math.sin(a), 0, Math.cos(a));
    abre.set(Math.cos(a + torce), 0.03, -Math.sin(a + torce));
    const pontos = [0, 0.22, 0.48, 0.76, 1].map(t => {
      // Sai de lado, sobe junto do talo e a ponta torna a cair para fora.
      em.copy(talo(y)).addScaledVector(dir, longa * (0.75 * t ** 0.7 + 0.25 * t * t));
      em.addScaledVector(abre, Math.sin(t * 3 + f1 + i) * 0.1 * t);
      em.y += sobe * (t - 0.28 * t * t);
      return { em: em.clone(), abre: abre.clone(), meia: larga * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88) ** 0.8) };
    });
    tiras.tira(pontos, new Vector3(dir.x * 0.4, 0.75, dir.z * 0.4), t => claro * (0.6 + 0.35 * y + 0.35 * t));
  }
  return tiras.entregar();
}

/** Tufo de capim de altura 1: lâminas finas que saem do mesmo pé e se abrem. */
function criarTufo(semente: number, laminas: number): BufferGeometry {
  const s = new Sorteio(semente);
  const tiras = new Tiras();
  for (let i = 0; i < laminas; i++) {
    const a = (i / laminas) * TAU + s.entre(-0.4, 0.4);
    const [alto, abre, sai, claro] = [s.entre(0.45, 1), s.entre(0.15, 0.6), s.entre(0, 0.22), s.entre(0.6, 1.3)];
    const lado = new Vector3(Math.cos(a), 0, -Math.sin(a));
    const pontos = [0, 0.5, 1].map(t => {
      const r = sai + abre * t * t;
      return { em: new Vector3(Math.sin(a) * r, alto * t * (1 - 0.18 * t * abre), Math.cos(a) * r), abre: lado, meia: 0.034 * (1 - 0.35 * t) };
    });
    tiras.tira(pontos, new Vector3(Math.sin(a) * 0.3, 0.85, Math.cos(a) * 0.3), t => claro * (0.45 + 0.75 * t));
  }
  return tiras.entregar();
}

function plantar(
  geometria: BufferGeometry,
  material: MeshLambertMaterial,
  lugares: { x: number; y: number; z: number; giro: number; alto: number; largo: number; tom: number }[],
): InstancedMesh {
  const malha = new InstancedMesh(geometria, material, lugares.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const cima = new Vector3(0, 1, 0);
  const cores = new Float32Array(lugares.length * 3);
  lugares.forEach((l, i) => {
    m.compose(new Vector3(l.x, l.y, l.z), q.setFromAxisAngle(cima, l.giro), new Vector3(l.largo, l.alto, l.largo));
    malha.setMatrixAt(i, m);
    cores.set([l.tom, l.tom, l.tom], i * 3);
  });
  malha.instanceColor = new InstancedBufferAttribute(cores, 3);
  malha.frustumCulled = false;
  return malha;
}

type Planta = Parameters<typeof plantar>[2][number];

const [RAMOS, TUFOS] = [4, 3];

/** O ponto mais baixo do chão em volta de `x` e `z`: planta fincada ali não mostra a base nem na encosta. */
function pe(fundo: Fundo, x: number, z: number, raio: number): number {
  let y = fundo.altura(x, z);
  for (let i = 0; i < 6; i++) y = Math.min(y, fundo.altura(x + Math.sin(i * 1.05) * raio, z + Math.cos(i * 1.05) * raio));
  return y;
}

/** Touceiras de ramos dos dois lados, mais juntas longe do caminho, e capim no chão. */
export function criarAlgas(fundo: Fundo): Group {
  const grupo = new Group();
  const s = new Sorteio(fundo.semente * 7 + 1);
  const ramos: Planta[] = [];
  const capim: Planta[] = [];
  /** `quantas` touceiras entre `de` e `ate`, a mais de `folga` metros do caminho. */
  const touceira = (de: number, ate: number, quantas: number, alto: [number, number], folga: number) => {
    for (let i = 0; i < quantas; i++) {
      const zz = misturar(de, ate, (i + s.valor()) / quantas);
      const lado = i % 2 ? 1 : -1;
      const largo = fundo.meiaLargura(zz);
      const xx = fundo.centro(zz) + lado * misturar(largo * 0.2, largo, s.valor() ** 0.8);
      for (let k = s.inteiro(2, 4); k > 0; k--) {
        const [x, z] = [xx + s.entre(-1.7, 1.7), zz + s.entre(-1.7, 1.7)];
        if (Math.abs(x - fundo.caminho(z)) < folga) continue;
        const y = pe(fundo, x, z, 0.3) - 0.3;
        // Na boca e na mata a ponta não chega à superfície.
        ramos.push({ x, y, z, giro: s.valor() * TAU, alto: Math.min(s.entre(...alto), -8 - y), largo: s.entre(0.8, 1.35), tom: s.entre(0.55, 1.2) });
      }
    }
  };
  touceira(-10, FENDA, 9, [6, 11], 4.5);
  touceira(NAUFRAGIO + 6, FLORESTA, 20, [7, 13], 4.5);
  touceira(FLORESTA, FIM - 40, 16, [10, 18], 3.6);
  // No fim abre uma clareira: é ali que se monta no tubarão.
  touceira(FIM - 40, FIM + 2, 40, [10, 18], 7);
  for (let i = 0; i < 2400; i++) {
    const l = s.chance(0.25) ? fundo.semear(s, -14, BAIA - 2, 1) : fundo.semear(s, NAUFRAGIO, FIM, 1);
    if (ruido(l.x / 7, l.z / 7, fundo.semente + 70) < 0) continue;
    const largo = s.entre(0.45, 0.95);
    capim.push({ ...l, y: pe(fundo, l.x, l.z, largo * 0.25) - 0.05, alto: s.entre(0.35, 1.1), largo, tom: s.entre(0.6, 1.3) });
  }
  const [dosRamos, doCapim] = [materialDePlanta(0.85), materialDePlanta(0.5)];
  for (let i = 0; i < RAMOS; i++) grupo.add(plantar(criarRamo(31 + i * 7, 26), dosRamos, ramos.filter((_, k) => k % RAMOS === i)));
  for (let i = 0; i < TUFOS; i++) grupo.add(plantar(criarTufo(5 + i * 3, 10), doCapim, capim.filter((_, k) => k % TUFOS === i)));
  return grupo;
}

/** Pedaços de alga soltos na água aberta. Sem chão nem parede, são eles que mostram a velocidade e o giro. */
export function criarFiapos(fundo: Fundo, quantos = 64): InstancedMesh {
  const s = new Sorteio(fundo.semente * 23 + 4);
  const mapa = pintarTextura(64, 256, (u, v) => {
    const x = (u - 0.5 + Math.sin(v * 5) * 0.1) * 2;
    const farto = 0.62 * Math.sin(Math.PI * limitar(v * 1.04, 0, 1)) ** 0.7;
    const fio = ruido(u * 16, v * 5, 5) * 0.55 + ruido(u * 34, v * 11, 7) * 0.35;
    const luz = 0.55 + fio * 0.5;
    return [0.12 * luz, 0.30 * luz, 0.22 * luz, limitar((1 - Math.abs(x) / Math.max(farto, 0.01)) * 1.5 + fio * 1.2 - 0.1, 0, 1)];
  });
  const material = molhar(new MeshLambertMaterial({ map: mapa, alphaTest: 0.35, alphaToCoverage: true, side: DoubleSide }), p => {
    p.vertexShader = p.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float tempo;\n${SOME_INTEIRA}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec3 raiz = instanceMatrix[3].xyz;
        vec3 eixo = instanceMatrix[1].xyz;
        float perto = daLinha(raiz + eixo * clamp(dot(cameraPosition - raiz, eixo) / dot(eixo, eixo), 0.0, 1.0));
        ${MOSTRA}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float f = instanceMatrix[3].x + instanceMatrix[3].z * 0.7;
        transformed.x += sin(position.y * 4.0 + tempo * 0.8 + f) * 0.22;
        transformed.z += (position.y - 0.5) * (position.y - 0.5) * 0.5 + sin(position.y * 3.0 - tempo * 0.6 + f) * 0.12;`,
      );
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInteira;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= vInteira;');
  });
  const malha = new InstancedMesh(fita(1, 10, 1), material, quantos);
  const q = new Quaternion();
  const r = new Quaternion();
  const cor = new Color();
  for (let i = 0; i < quantos; i++) {
    const comprido = i % 4 === 0;
    const z = s.entre(BAIA + 2, NAUFRAGIO + 14);
    const lado = s.chance(0.5) ? 1 : -1;
    const x = fundo.caminho(z) + lado * s.entre(comprido ? 4 : 1.5, 20);
    // Deitados para o mesmo lado das algas do chão, cada um a seu modo.
    q.setFromAxisAngle(CIMA, s.entre(-0.5, 0.5)).multiply(r.setFromAxisAngle(FRENTE, -s.entre(0.7, 1.25)));
    const alto = comprido ? s.entre(7, 12) : s.entre(1.4, 3.2);
    const largo = comprido ? s.entre(0.4, 0.7) : alto * s.entre(0.16, 0.28);
    malha.setMatrixAt(i, new Matrix4().compose(new Vector3(x, s.entre(-43, -22), z), q, new Vector3(largo, alto, largo)));
    malha.setColorAt(i, cor.setScalar(s.entre(0.8, 1.5)));
  }
  malha.frustumCulled = false;
  return malha;
}

/** Folhas largas e grossas que brotam das paredes da fenda, de um verde aceso contra a pedra escura. */
export function criarFolhas(fundo: Fundo): InstancedMesh {
  const [aneis, voltas] = [5, 22];
  const p: number[] = [0, 0, 0];
  const indices: number[] = [];
  for (let i = 1; i <= aneis; i++) {
    for (let j = 0; j < voltas; j++) {
      const a = (j / voltas) * TAU;
      const r = i / aneis;
      const borda = 1 + 0.16 * Math.sin(a * 3 + 0.6) + 0.1 * Math.sin(a * 5) + 0.05 * Math.sin(a * 11);
      // Presa por uma ponta: a folha cresce para +Z e as beiras caem.
      const x = Math.sin(a) * r * borda * 0.72;
      const z = Math.cos(a) * r * borda + 0.9;
      p.push(x, 0.10 * Math.sin(z * 2.4) - r * r * 0.17 + 0.04 * Math.sin(a * 7) * r, z);
      const b = 1 + (i - 1) * voltas;
      const [k, l] = [b + j, b + ((j + 1) % voltas)];
      if (i === 1) indices.push(0, k, l);
      else indices.push(k - voltas, k, l, k - voltas, l, l - voltas);
    }
  }
  p[2] = 0.9;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const material = molhar(new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide }), prog => {
    prog.vertexShader = prog.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float tempo;\nvarying vec3 naFolha;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        naFolha = position;
        transformed.y += sin(tempo * 0.9 + instanceMatrix[3].z * 2.0 - position.z * 1.4) * 0.07 * position.z;`,
      );
    prog.fragmentShader = prog.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 naFolha;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float nervo = smoothstep(0.05, 0.0, abs(naFolha.x)) + 0.5 * smoothstep(0.75, 1.0, sin((naFolha.z - abs(naFolha.x) * 0.8) * 26.0));
        diffuseColor.rgb *= 0.82 + 0.3 * nervo;`,
      )
      // A folha é fina: a luz de cima passa por ela.
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.34;\n#include <opaque_fragment>');
  }, '', 0.24);
  const s = new Sorteio(fundo.semente * 11 + 3);
  const lugares: Matrix4[] = [];
  const cores: number[] = [];
  const cor = new Color();
  const q = new Quaternion();
  const tomba = new Quaternion();
  for (let i = 0; i < 40; i++) {
    const z = misturar(FENDA + 2, BAIA - 3, s.valor());
    const lado = s.chance(0.5) ? 1 : -1;
    const y = fundo.altura(fundo.centro(z), z) + s.entre(1, 8);
    const tufo = s.inteiro(2, 4);
    for (let k = 0; k < tufo; k++) {
      const [zz, yy] = [z + s.entre(-0.8, 0.8), y + s.entre(-0.9, 0.9)];
      const x = fundo.centro(zz) + lado * (fundo.parede(zz, yy, lado) + 0.35);
      q.setFromAxisAngle(CIMA, -lado * Math.PI * 0.5 + s.entre(-0.7, 0.7));
      q.multiply(tomba.setFromAxisAngle(LADO, s.entre(-0.75, 0.35)));
      const t = s.entre(0.4, 0.95);
      lugares.push(new Matrix4().compose(new Vector3(x, yy, zz), q, new Vector3(t, t, t)));
      cor.set('#5f9a1c').lerp(new Color('#a5c832'), s.valor()).multiplyScalar(s.entre(0.65, 1.05));
      cores.push(cor.r, cor.g, cor.b);
    }
  }
  const malha = new InstancedMesh(g, material, lugares.length);
  lugares.forEach((l, i) => malha.setMatrixAt(i, l));
  malha.instanceColor = new InstancedBufferAttribute(new Float32Array(cores), 3);
  malha.frustumCulled = false;
  malha.castShadow = true;
  return malha;
}

const CIMA = new Vector3(0, 1, 0);
const LADO = new Vector3(1, 0, 0);
const FRENTE = new Vector3(0, 0, 1);

/** Restos de um navio no chão da baía: tábuas empilhadas e duas fileiras de cavernas do casco. */
export function criarNaufragio(fundo: Fundo): InstancedMesh {
  const s = new Sorteio(fundo.semente * 17 + 9);
  const madeira = pintarTextura(128, 128, (u, v) => {
    const veio = fractal(u * 3, v * 22, 4, 51) * 0.8 + ruido(u * 14, v * 60, 52) * 0.35;
    const fresta = Math.abs(((v * 4) % 1) - 0.5) > 0.46 ? 0.35 : 1;
    const g = (0.52 + veio * 0.4) * fresta;
    return [g * 0.72, g * 0.86, g * 0.84];
  });
  const material = molhar(new MeshLambertMaterial({ map: madeira }));
  const pecas: Matrix4[] = [];
  const q = new Quaternion();
  const r = new Quaternion();
  for (const [z0, lado] of [[NAUFRAGIO + 14, 1], [NAUFRAGIO + 29, -1]] as const) {
    const x0 = fundo.caminho(z0) + lado * 6;
    const rumo = s.entre(-0.5, 0.5);
    const [c, n] = [Math.cos(rumo), Math.sin(rumo)];
    const no = (a: number, b: number) => [x0 + a * c + b * n, z0 - a * n + b * c] as const;
    for (let i = 0; i < 26; i++) {
      const [x, z] = no(s.entre(-3.4, 3.4), s.entre(-7, 7));
      q.setFromAxisAngle(CIMA, rumo + s.entre(-0.16, 0.16) + (s.chance(0.2) ? s.entre(-0.9, 0.9) : 0));
      q.multiply(r.setFromAxisAngle(LADO, s.entre(-0.08, 0.08))).multiply(r.setFromAxisAngle(FRENTE, s.entre(-0.3, 0.3)));
      pecas.push(new Matrix4().compose(new Vector3(x, fundo.altura(x, z) + s.entre(0.02, 0.4), z), q, new Vector3(s.entre(0.3, 0.55), 0.09, s.entre(3, 7.5))));
    }
    // Cavernas: cada uma é um arco de quatro pedaços.
    for (let i = 0; i < 8; i++) {
      const b = -7 + i * 2;
      const falta = s.inteiro(2, 4);
      for (let k = 0; k < falta; k++) {
        const a = 0.25 + k * 0.34;
        const raio = 3.6;
        const [x, z] = no(lado * Math.sin(a + 0.17) * raio, b);
        const y = fundo.altura(x0, z0 + b) - 0.5 + (1 - Math.cos(a + 0.17)) * raio;
        q.setFromAxisAngle(CIMA, rumo).multiply(r.setFromAxisAngle(FRENTE, lado * (a + 0.17)));
        pecas.push(new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(1.35, 0.2, 0.26)));
      }
    }
  }
  const malha = new InstancedMesh(new BoxGeometry(1, 1, 1), material, pecas.length);
  pecas.forEach((m, i) => malha.setMatrixAt(i, m));
  malha.castShadow = malha.receiveShadow = true;
  malha.frustumCulled = false;
  return malha;
}
