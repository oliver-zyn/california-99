import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhongMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  Shape,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { degrau, limitar, misturar, TAU } from '../contas';
import { pintarTextura } from '../efeitos/texturas';
import { luzAmbiente } from '../luz';
import { carregarModelo } from '../modelos';
import { fractal, ruido, Sorteio } from '../sorteio';

const TEXTURAS = { musgo: 'abertura/musgo', terra: 'abertura/terra', pedra: 'abertura/pedra', samambaia: 'floresta/samambaia' } as const;

export interface PecasDaCidade extends Record<keyof typeof TEXTURAS, Texture> {
  /** Um par de malhas por tipo, `sedan_pintura` e `sedan_detalhe`, em milímetros. */
  carros: Object3D;
}

export async function carregarPecas(): Promise<PecasDaCidade> {
  const carregador = new TextureLoader();
  const texturas = Object.entries(TEXTURAS).map(async ([nome, caminho]) => {
    const t = await carregador.loadAsync(`${import.meta.env.BASE_URL}modelos/${caminho}.webp`);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    return [nome, t] as const;
  });
  const [carros, ...prontas] = await Promise.all([carregarModelo('abertura/carros.glb'), ...texturas]);
  return { ...(Object.fromEntries(prontas) as Record<keyof typeof TEXTURAS, Texture>), carros: carros.objeto };
}

/** Recortes das folhas na imagem: centro e meia largura em u, base e ponta em v. */
const FOLHAS: readonly [number, number, number, number][] = [[0.177, 0.062, 0.1, 0.905], [0.392, 0.055, 0.25, 0.99], [0.785, 0.062, 0.22, 0.9]];

/** Planta vista de cima: folhas compridas em roda, que saem do meio, sobem um pouco e caem na ponta. */
function samambaia(folhas: number, comprimento: number, s: Sorteio): BufferGeometry {
  const PARTES = 9;
  const [pos, uv, cor, indices]: number[][] = [[], [], [], []];
  for (let i = 0; i < folhas; i++) {
    const a = ((i + s.entre(-0.22, 0.22)) / folhas) * TAU;
    const comp = comprimento * s.entre(0.78, 1.08);
    const [c, z] = [Math.cos(a), Math.sin(a)];
    const [uc, um, vb, vt] = FOLHAS[s.inteiro(0, FOLHAS.length - 1)]!;
    const [torto, alto, cai] = [s.entre(-0.12, 0.12), s.entre(0.12, 0.34), s.entre(0.26, 0.5)];
    const inicio = pos.length / 3;
    for (let j = 0; j <= PARTES; j++) {
      const t = j / PARTES;
      const r = 0.03 + comp * t;
      const y = comp * (alto * Math.sin(t * 2.6) - cai * t * t);
      // Cada folha pega um pouco de luz só num dos lados da nervura.
      for (const lado of [-1, 0, 1]) {
        // Estreita perto do caule: largas ali, as folhas viravam um disco só.
        const w = lado * comp * 0.088 * misturar(0.4, 1, Math.min(1, t * 2.6)) + torto * comp * t * t;
        pos.push(c * r - z * w, y - Math.abs(lado) * comp * 0.03, z * r + c * w);
        uv.push(uc + um * lado, misturar(vb, vt, t));
        const luz = misturar(0.25, 1, Math.min(1, t * 1.6));
        cor.push(luz, luz, luz);
      }
      if (j === PARTES) continue;
      for (const k of [0, 1]) {
        const q = inicio + j * 3 + k;
        indices.push(q, q + 1, q + 4, q, q + 4, q + 3);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(cor), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Pedra lascada em camadas, com a textura vista de cima. */
function pedra(raio: number, s: Sorteio): BufferGeometry {
  const g = new IcosahedronGeometry(raio, 12);
  const p = g.attributes['position']!;
  const uv = g.attributes['uv']!;
  const semente = s.inteiro(0, 900);
  for (let k = 0; k < p.count; k++) {
    const [x, y, z] = [p.getX(k) / raio, p.getY(k) / raio, p.getZ(k) / raio];
    const camada = Math.abs((((x * 0.9 + z * 0.5 + y * 0.7 + ruido(x * 2, z * 2, semente) * 0.35) * 4.5) % 1 + 1) % 1 - 0.5);
    const f = raio * (0.78 + 0.5 * fractal(x * 1.5 + 9, z * 1.5 + y * 1.3, 4, semente) + camada * 0.13);
    p.setXYZ(k, x * f * 1.15, y * f * 0.62, z * f * 0.85);
    uv.setXY(k, x * raio * 0.7, z * raio * 0.7 + y * 0.2);
  }
  g.computeVertexNormals();
  return g;
}

/** Luz do chão da mata, de 0 a 1: escuro no vão dos viadutos, com sol num canto só, e claro longe dali. */
const LUZ_DO_CHAO = /* glsl */ `
  float luzDoChao(vec2 p, float acaso) {
    float canto = 1.0 - smoothstep(0.8, 5.2, distance(p, vec2(3.4, 4.6)) + (acaso - 0.5) * 5.0);
    return mix(0.5 + canto * 1.2, 0.85, smoothstep(16.0, 60.0, length(p)));
  }`;

export function chaoDaMata({ musgo, terra }: Pick<PecasDaCidade, 'musgo' | 'terra'>): MeshPhongMaterial {
  const mancha = pintarTextura(128, 128, (u, v) => [0.5 + fractal(u * 4, v * 4, 4, 9, 4), 0.5 + fractal(u * 7, v * 7, 3, 4, 7), 0]);
  const m = new MeshPhongMaterial({ map: musgo, shininess: 0 });
  m.userData['texturas'] = [terra, mancha];
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, { terra: { value: terra }, mancha: { value: mancha } });
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vChao;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvChao = position.xy;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vChao;\nuniform sampler2D terra, mancha;\n${LUZ_DO_CHAO}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
          // Duas escalas do mesmo musgo escondem a repetição.
          vec3 mato = mix(texture2D(map, vChao / 3.1).rgb, texture2D(map, vChao.yx / 8.3 + 0.37).rgb, 0.45);
          vec4 acaso = texture2D(mancha, vChao / 31.0 + 0.21);
          vec3 barro = texture2D(terra, vChao / 4.3).rgb;
          barro = mix(vec3(dot(barro, vec3(0.34))), barro, 0.55) * vec3(1.0, 0.86, 0.62);
          float aberto = smoothstep(0.5, 0.68, acaso.r);
          diffuseColor.rgb *= mix(mato * vec3(0.72, 1.12, 0.7), barro, aberto) * luzDoChao(vChao, acaso.g);`,
      );
  };
  return m;
}

/** Asfalto com faixas, em 12 m de comprimento. */
function asfalto(faixas: number, largura: number) {
  const textura = pintarTextura(512, 512, (u, v) => {
    const x = u * largura;
    const remendo = fractal(u * 5, v * 5, 4, 5, 5) * 0.16;
    const grao = ruido(u * 256, v * 256, 2, 256) * 0.05;
    const rodas = Math.cos(u * faixas * TAU * 2) * 0.014;
    const junta = Math.abs(v - 0.5) < 0.004 ? -0.12 : 0;
    const base = 0.31 + remendo + grao + rodas + junta;
    const daBorda = Math.min(x, largura - x);
    const divisa = Math.abs(((u * faixas + 0.5) % 1) - 0.5) * (largura / faixas);
    const risco = Math.abs(daBorda - 0.55) < 0.07 || (divisa < 0.08 && daBorda > 1.5 && (v * 2) % 1 < 0.42);
    const gasto = 0.85 + ruido(u * 90, v * 90, 7, 90) * 0.4;
    const c = risco ? misturar(base, 0.8, limitar(gasto, 0, 1)) : base;
    return [c, c, c * 1.015];
  });
  return textura;
}

interface Pista {
  altura: number;
  angulo: number;
  desvio: number;
  largura: number;
  faixas: number;
  /** Mão única, para um lado ou para o outro, ou metade em cada sentido. */
  mao: 1 | -1 | 0;
  /** Metros entre um carro e o próximo da mesma faixa. */
  folga: number;
}

/** Cada uma passa por cima da anterior. Sobra um vão no meio, por onde a câmera sobe. */
export const PISTAS: readonly Pista[] = [
  { altura: 4.5, angulo: -0.86, desvio: 10.4, largura: 12, faixas: 3, mao: 1, folga: 15 },
  { altura: 10.5, angulo: 2.35, desvio: 13.5, largura: 11, faixas: 3, mao: -1, folga: 15 },
  { altura: 18, angulo: 0.06, desvio: 14, largura: 16.5, faixas: 4, mao: 1, folga: 10.5 },
  { altura: 18, angulo: 0.06, desvio: -14, largura: 16.5, faixas: 4, mao: -1, folga: 10.5 },
  { altura: 27, angulo: 1.38, desvio: 38, largura: 20, faixas: 5, mao: 1, folga: 14 },
  { altura: 27, angulo: 1.25, desvio: -40, largura: 20, faixas: 5, mao: -1, folga: 14 },
];
const COMPRIMENTO = 1700;
/** Trecho de cada pista com carros: dele em diante a câmera já está no borrão. */
const TRECHO = 126;
const TIPOS = ['sedan', 'cupe', 'compacto', 'perua', 'picape', 'policia', 'conversivel'] as const;
const CORES = ['#e8e8e6', '#b32018', '#23306e', '#17181c', '#6f8f86', '#2f7a3c', '#9aa0aa', '#c9a75a', '#7fa4c4', '#5b1420', '#d8d4c6'];

/** Um só, na faixa da primeira pista mais perto do vão: aos `passa` segundos ele está em `onde`, no meio do quadro. */
export const CONVERSIVEL = { passa: 2.1, onde: 0.6, cor: '#efeee8', folga: 9.5 } as const;

interface Carro {
  malhas: InstancedMesh[];
  indice: number;
  matriz: Matrix4;
  origem: Vector3;
  /** Para onde a pista vai, no mundo. */
  rumo: Vector3;
  onde: number;
  velocidade: number;
}

/** O mato no fundo e os viadutos cheios de carros, vistos de cima. */
export class Cidade extends Scene {
  readonly #carros: Carro[] = [];

  constructor(pecas: PecasDaCidade) {
    super();
    const s = new Sorteio(1999);
    const sol = new DirectionalLight('#fff2dc', 3.7);
    // Inclinado para o lado do arco: a sombra das pistas foge do vão, e a samambaia aparece.
    sol.position.set(4, 110, -42);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    sol.shadow.bias = -0.0006;
    sol.shadow.normalBias = 0.08;
    sol.shadow.intensity = 0.86;
    Object.assign(sol.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 260 });
    this.add(sol, luzAmbiente('#9aa3c4', 0.34));
    this.#mata(pecas, s);
    this.#viadutos(pecas, s);
    this.andar(0);
  }

  #mata(pecas: PecasDaCidade, s: Sorteio): void {
    const chao = new Mesh(new PlaneGeometry(2600, 2600), chaoDaMata(pecas));
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -2.2;
    chao.receiveShadow = true;
    this.add(chao);

    const folhagem = (cor: string) =>
      new MeshPhongMaterial({ map: pecas.samambaia, color: cor, vertexColors: true, alphaTest: 0.4, alphaToCoverage: true, side: DoubleSide, shininess: 22, specular: '#1a2410' });
    // Quase uma silhueta: o olho vai para o claro no canto e, depois, para os carros.
    const escura = folhagem('#39432a');
    for (const [x, z, folhas, tamanho] of [[0, 0, 15, 2.5], [-6.2, 1.6, 12, 1.5], [-4.6, -4.4, 11, 1.35], [2.6, 6.2, 12, 1.5], [7.2, -2.2, 12, 1.4], [-2.2, 7.6, 11, 1.3]] as const) {
      const planta = new Mesh(samambaia(folhas, tamanho, s), escura);
      planta.position.set(x, x === 0 ? -0.35 : -1.75, z);
      planta.castShadow = planta.receiveShadow = true;
      this.add(planta);
    }
    const clara = folhagem('#ffffff');
    const moitas = [samambaia(9, 0.62, s), samambaia(8, 0.5, s)].map(g => new InstancedMesh(g, clara, 130));
    const onde = new Matrix4();
    const cor = new Color();
    for (const malha of moitas) {
      for (let i = 0; i < malha.count; i++) {
        const [giro, longe, tamanho] = [s.entre(0, TAU), 1.6 + 20 * s.valor() ** 0.75, s.entre(0.6, 1.5)];
        const [x, z] = [Math.cos(giro) * longe, Math.sin(giro) * longe];
        onde.makeRotationY(s.entre(0, TAU)).scale(new Vector3(tamanho, tamanho, tamanho));
        malha.setMatrixAt(i, onde.setPosition(x, -2.15 + tamanho * 0.12, z));
        const luz = 0.34 + 0.95 * (1 - degrau(1.5, 5.5, Math.hypot(x - 3.4, z + 4.6)));
        malha.setColorAt(i, cor.set('#a8c878').multiplyScalar(luz * s.entre(0.75, 1.1)));
      }
      malha.castShadow = malha.receiveShadow = true;
      this.add(malha);
    }
    const rocha = new MeshPhongMaterial({ map: pecas.pedra, color: '#94704f', shininess: 5, specular: '#1a1410' });
    for (const [x, z, raio] of [[-1.5, 3.4, 0.62], [3.9, 1.9, 0.5], [-3.6, -1.6, 0.44], [1.4, -4.4, 0.6], [6.2, 2.6, 0.72], [-6.4, 5, 0.66], [-7.6, -2.6, 0.55], [-1.9, 4.5, 0.32]] as const) {
      const m = new Mesh(pedra(raio, s), rocha);
      m.position.set(x, -2.1, z);
      m.rotation.y = s.entre(0, TAU);
      m.castShadow = m.receiveShadow = true;
      this.add(m);
    }
  }

  #viadutos({ carros }: PecasDaCidade, s: Sorteio): void {
    const grao = pintarTextura(256, 256, (u, v) => {
      const c = 0.82 + fractal(u * 5, v * 5, 5, 12, 5) * 0.34 + ruido(u * 128, v * 128, 3, 128) * 0.035;
      return [c, c * 0.985, c * 0.94];
    });
    const concreto = (x: number, y: number) => {
      const mapa = grao.clone();
      mapa.repeat.set(x, y);
      mapa.needsUpdate = true;
      return new MeshPhongMaterial({ map: mapa, color: '#a19e95', shininess: 8, specular: '#1c1c1c' });
    };
    const lateral = concreto(1, COMPRIMENTO / 6);
    const sorteados: { tipo: (typeof TIPOS)[number]; grupo: Group; x: number; z: number; sentido: 1 | -1; velocidade: number; cor: string }[] = [];
    for (const { altura, angulo, desvio, largura, faixas, mao, folga } of PISTAS) {
      const grupo = new Group();
      const mapa = asfalto(faixas, largura);
      mapa.repeat.set(1, COMPRIMENTO / 12);
      const piso = new MeshPhongMaterial({ map: mapa, shininess: 10, specular: '#1a1a1c' });
      const pista = new Mesh(new BoxGeometry(largura, 0.9, COMPRIMENTO), [lateral, lateral, piso, lateral, lateral, lateral]);
      pista.position.y = -0.45;
      pista.castShadow = pista.receiveShadow = true;
      grupo.add(pista);
      for (const lado of [-1, 1]) {
        // Beira redonda, como um cano grosso: de cima ela tem um lado claro e um escuro.
        const beira = new Mesh(new CylinderGeometry(0.42, 0.42, COMPRIMENTO, 14, 1, true).rotateX(Math.PI / 2), lateral);
        beira.position.set((lado * largura) / 2, 0.35, 0);
        beira.castShadow = beira.receiveShadow = true;
        grupo.add(beira);
      }
      grupo.position.set(Math.cos(angulo) * desvio, altura, -Math.sin(angulo) * desvio);
      grupo.rotation.y = angulo;
      grupo.updateMatrixWorld();
      this.add(grupo);
      for (let i = 0; i < faixas; i++) {
        const sentido = mao || (i < faixas / 2 ? 1 : -1);
        const velocidade = s.entre(4.5, 8);
        const quantos = Math.floor(TRECHO / folga);
        for (let k = 0; k < quantos; k++) {
          if (s.chance(0.12)) continue;
          const z = ((k + s.entre(-0.24, 0.24)) / quantos) * TRECHO;
          const tipo = s.chance(0.09) ? 'policia' : s.escolher(TIPOS.slice(0, 5) as (typeof TIPOS)[number][]);
          sorteados.push({ tipo, grupo, x: ((i + 0.5) / faixas - 0.5) * (largura - 1.1), z, sentido, velocidade, cor: '' });
        }
      }
    }
    this.#arco(concreto(0.2, 0.2));

    for (const tipo of TIPOS) for (const c of sorteados) if (c.tipo === tipo) c.cor = tipo === 'policia' ? '#15161c' : s.escolher(CORES);
    const vizinho = sorteados[0]!;
    const z = CONVERSIVEL.onde + TRECHO / 2 - vizinho.velocidade * CONVERSIVEL.passa;
    const longe = (c: typeof vizinho) => c.grupo !== vizinho.grupo || c.x !== vizinho.x || Math.abs(((c.z - z + TRECHO * 1.5) % TRECHO) - TRECHO / 2) > CONVERSIVEL.folga;
    const todos = [...sorteados.filter(longe), { ...vizinho, tipo: 'conversivel' as const, z, cor: CONVERSIVEL.cor }];

    const tinta = new Color();
    for (const tipo of TIPOS) {
      const meus = todos.filter(c => c.tipo === tipo);
      const malhas = ['pintura', 'detalhe'].map(parte => {
        const molde = carros.getObjectByName(`${tipo}_${parte}`) as Mesh<BufferGeometry, MeshPhongMaterial>;
        const material = molde.material.clone();
        material.userData = {};
        if (parte === 'pintura') material.color.set('#ffffff');
        const malha = new InstancedMesh(molde.geometry, material, meus.length);
        malha.name = molde.name;
        malha.castShadow = parte === 'pintura';
        malha.receiveShadow = true;
        malha.frustumCulled = false;
        this.add(malha);
        return malha;
      });
      meus.forEach(({ grupo, x, z, sentido, velocidade, cor }, indice) => {
        const rumo = new Vector3(0, 0, sentido).applyQuaternion(grupo.quaternion);
        // O modelo está em milímetros.
        const giro = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), sentido > 0 ? 0 : Math.PI).premultiply(grupo.quaternion);
        const origem = grupo.localToWorld(new Vector3(x, 0.02, 0));
        const matriz = new Matrix4().compose(origem, giro, new Vector3(0.001, 0.001, 0.001));
        this.#carros.push({ malhas, indice, matriz, origem, rumo, onde: z, velocidade });
        malhas[0]!.setColorAt(indice, tinta.set(cor));
      });
    }
  }

  /** Peça de concreto que liga as duas pistas de cima, estreita no meio. */
  #arco(material: MeshPhongMaterial): void {
    const { altura, angulo, desvio, largura } = PISTAS[2]!;
    const meia = desvio - largura / 2 + 0.3;
    const forma = new Shape();
    forma.moveTo(-meia, -5.4);
    forma.quadraticCurveTo(0, -0.6, meia, -5.4);
    forma.lineTo(meia, 5.4);
    forma.quadraticCurveTo(0, 0.6, -meia, 5.4);
    const arco = new Mesh(new ExtrudeGeometry(forma, { depth: 1, bevelEnabled: false, curveSegments: 20 }), material);
    arco.rotation.set(-Math.PI / 2, 0, angulo);
    arco.position.set(Math.sin(angulo) * 6.4, altura - 1.3, Math.cos(angulo) * 6.4);
    arco.castShadow = arco.receiveShadow = true;
    this.add(arco);
  }

  /** Põe os carros onde estão aos `t` segundos. */
  andar(t: number): void {
    for (const { malhas, indice, matriz, origem, rumo, onde, velocidade } of this.#carros) {
      const z = (((onde + velocidade * t) % TRECHO) + TRECHO) % TRECHO - TRECHO / 2;
      matriz.setPosition(origem.x + rumo.x * z, origem.y, origem.z + rumo.z * z);
      for (const malha of malhas) malha.setMatrixAt(indice, matriz);
    }
    for (const { malhas, indice } of this.#carros) if (indice === 0) for (const m of malhas) m.instanceMatrix.needsUpdate = true;
  }
}
