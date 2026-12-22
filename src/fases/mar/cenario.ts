import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { molhar, pintarGrao } from './agua';
import { BAIA, FENDA, FIM, FLORESTA, type Fundo } from './fundo';

/** Pedra e areia no mesmo material, lidas pela posição: nada estica na parede. */
export function materialDoFundo(): MeshLambertMaterial {
  const pedra = pintarGrao(
    512,
    (u, v) => {
      const t = fractal(u * 4, v * 4, 3, 31, 4) * 0.8;
      // Veios compridos, como casca: é o desenho do fundo no clipe.
      return limitar(fractal(u * 5 + t, v * 20 + t * 2, 5, 32, 5) * 1.1 + fractal(u * 9, v * 9, 4, 33, 9) * 0.7, -1, 1);
    },
    2.6,
  );
  const areia = pintarGrao(256, (u, v) => fractal(u * 14, v * 14, 4, 35, 14) * 1.5, 1.8);
  const material = new MeshLambertMaterial();
  material.userData['texturas'] = [pedra, areia];
  return molhar(material, p => {
    p.uniforms['pedra'] = { value: pedra };
    p.uniforms['areia'] = { value: areia };
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNormalMundo;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vNormalMundo = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        #else
          vNormalMundo = mat3(modelMatrix) * normal;
        #endif`,
      );
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D pedra, areia;\nvarying vec3 vNormalMundo;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 nM = normalize(vNormalMundo);
        vec3 peso = pow(abs(nM), vec3(5.0));
        peso /= peso.x + peso.y + peso.z;
        vec4 pX = texture2D(pedra, noMundo.yz / vec2(8.0, 9.5));
        vec4 pZ = texture2D(pedra, noMundo.yx / vec2(8.0, 9.5));
        vec4 pY = texture2D(pedra, noMundo.xz / vec2(9.0, 7.0));
        vec4 gX = texture2D(pedra, noMundo.yz / vec2(31.0, 37.0) + 0.3);
        vec4 gY = texture2D(pedra, noMundo.zx / vec2(43.0, 29.0) + 0.6);
        vec4 grao = texture2D(areia, noMundo.xz / 2.3);
        vec4 duna = texture2D(areia, noMundo.xz / vec2(26.0, 17.0));
        float veio = pX.b * peso.x + pZ.b * peso.z + pY.b * peso.y;
        float largo = mix(gX.b, gY.b, peso.y);
        // Perto da câmera o grão miúdo enfraquece, para o chão não parecer carpete.
        float deLonge = smoothstep(1.5, 9.0, length(daCamera));
        float ehAreia = smoothstep(0.72, 0.93, nM.y + (duna.b - 0.5) * 0.5 - (largo - 0.5) * 0.7);
        vec3 rocha = mix(vec3(0.07, 0.12, 0.13), vec3(0.50, 0.62, 0.60), smoothstep(0.22, 0.82, veio * 0.75 + largo * 0.4 - 0.08));
        rocha = mix(rocha, vec3(0.16, 0.27, 0.15), 0.55 * smoothstep(0.52, 0.72, largo));
        vec3 chao = mix(vec3(0.33, 0.42, 0.42), vec3(0.72, 0.80, 0.74), smoothstep(0.2, 0.8, duna.b));
        chao *= 0.86 + 0.28 * mix(0.5, grao.b, deLonge) + 0.25 * (pY.b - 0.5);
        diffuseColor.rgb = mix(rocha, chao, ehAreia);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 ruga = vec3(0.0, pX.r - 0.5, pX.g - 0.5) * peso.x + vec3(pZ.g - 0.5, pZ.r - 0.5, 0.0) * peso.z + vec3(pY.r - 0.5, 0.0, pY.g - 0.5) * peso.y;
        vec3 grumo = vec3(grao.r - 0.5, 0.0, grao.g - 0.5) * 0.35 * deLonge + vec3(duna.r - 0.5, 0.0, duna.g - 0.5) * 0.5 + ruga * 0.4;
        nM = normalize(nM + mix(ruga * 1.7, grumo, ehAreia));
        normal = normalize((viewMatrix * vec4(nM, 0.0)).xyz);`,
      );
  });
}

function malhaDaGrade(posicoes: Float32Array, linhas: number, colunas: number, inverter: boolean): BufferGeometry {
  const indices: number[] = [];
  for (let j = 0; j < linhas - 1; j++) {
    for (let i = 0; i < colunas - 1; i++) {
      const k = j * colunas + i;
      if (inverter) indices.push(k, k + colunas, k + 1, k + 1, k + colunas, k + colunas + 1);
      else indices.push(k, k + 1, k + colunas, k + 1, k + colunas + 1, k + colunas);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(posicoes, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Chão e as duas paredes, da mesma conta que segura o jogador. */
export function criarFundo(fundo: Fundo, material: MeshLambertMaterial): Group {
  const grupo = new Group();
  const [z0, z1] = [-24, FIM + 10];
  const linhas = Math.round((z1 - z0) / 1.1);
  const colunas = 64;
  const chao = new Float32Array(linhas * colunas * 3);
  for (let j = 0; j < linhas; j++) {
    const z = z0 + ((z1 - z0) * j) / (linhas - 1);
    const c = fundo.centro(z);
    const w = fundo.meiaLargura(z) + 7;
    for (let i = 0; i < colunas; i++) {
      const x = c + ((i / (colunas - 1)) * 2 - 1) * w;
      chao.set([x, fundo.altura(x, z), z], (j * colunas + i) * 3);
    }
  }
  grupo.add(new Mesh(malhaDaGrade(chao, linhas, colunas, true), material));

  // A parede é uma cortina em Z e Y. Onde a passagem abre de repente, os pontos se juntam em Z.
  const zs: number[] = [];
  for (let z = z0; z < z1; ) {
    zs.push(z);
    const inclina = Math.abs(fundo.meiaLargura(z + 0.5) - fundo.meiaLargura(z - 0.5));
    z += limitar(1.15 / (1 + inclina * 0.8), 0.3, 1.15);
  }
  const andares = 34;
  for (const lado of [-1, 1]) {
    const p = new Float32Array(zs.length * andares * 3);
    zs.forEach((z, j) => {
      const c = fundo.centro(z);
      for (let i = 0; i < andares; i++) {
        const y = -31 + (i / (andares - 1)) * 32.5;
        p.set([c + lado * fundo.parede(z, y, lado), y, z], (j * andares + i) * 3);
      }
    });
    grupo.add(new Mesh(malhaDaGrade(p, zs.length, andares, lado < 0), material));
  }
  for (const m of grupo.children) m.receiveShadow = m.castShadow = true;
  return grupo;
}

const FORMAS = 6;
/** O desenho da pedra nunca passa da forma que segura o jogador, e fica no máximo 14% para dentro. */
function formaDaPedra(semente: number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, 12).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes['position']!;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const a = fractal(v.x * 1.7 + v.z * 0.9 + 5, v.y * 1.9 + v.z * 1.3, 4, semente) * 1.4;
    const b = Math.abs(ruido(v.x * 3 + v.y, v.z * 3 - v.y * 1.4, semente + 5));
    v.multiplyScalar(1 - 0.14 * limitar(0.45 + a * 0.6 + b * 0.35, 0, 1));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function criarPedras(fundo: Fundo, material: MeshLambertMaterial): Group {
  const grupo = new Group();
  const m = new Matrix4();
  for (let f = 0; f < FORMAS; f++) {
    const lista = fundo.pedras.filter(p => p.forma === f);
    if (!lista.length) continue;
    const malha = new InstancedMesh(formaDaPedra(200 + f * 7), material, lista.length);
    lista.forEach((p, i) => malha.setMatrixAt(i, m.makeScale(p.rx, p.ry, p.rz).setPosition(p.x, p.y, p.z)));
    malha.castShadow = malha.receiveShadow = true;
    grupo.add(malha);
  }
  return grupo;
}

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

/** Balanço de planta presa no chão: a ponta vai mais longe e atrasa em relação à base. */
const BALANCO = /* glsl */ `
  float alto = instanceMatrix[1][1];
  vec3 raizDaPlanta = instanceMatrix[3].xyz;
  float fase = raizDaPlanta.x * 0.21 + raizDaPlanta.z * 0.17;
  float h = position.y;
  float dobra = h * h * alto;
  vec2 vai = vec2(0.20, 0.13) * dobra * inclina;
  vai += vec2(sin(tempo * 0.75 + fase - h * 2.6), cos(tempo * 0.6 + fase * 1.3 - h * 2.2)) * dobra * 0.075;
  vai += vec2(sin(tempo * 1.7 + fase * 3.0 - h * 7.0), 0.0) * h * 0.1;`;

function materialDePlanta(textura: ReturnType<typeof pintarTextura>, inclina: number): MeshLambertMaterial {
  return molhar(new MeshLambertMaterial({ map: textura, alphaTest: 0.4, side: DoubleSide }), p => {
    p.uniforms['inclina'] = { value: inclina };
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float tempo, inclina;')
      .replace(
        '#include <project_vertex>',
        `${BALANCO}
        vec4 noLugar = instanceMatrix * vec4(transformed, 1.0);
        noLugar.xz += vai;
        noLugar.y -= dot(vai, vai) / max(alto, 0.5) * 0.35;
        vec4 mvPosition = modelViewMatrix * noLugar;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    p.fragmentShader = p.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `#include <alphatest_fragment>
      float grade = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
      if (smoothstep(1.0, 3.2, length(vViewPosition)) < grade) discard;`,
    );
  });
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

/** Algas compridas em touceiras, capim no chão e folhas largas nas paredes da fenda. */
export function criarAlgas(fundo: Fundo): Group {
  const grupo = new Group();
  const s = new Sorteio(fundo.semente * 7 + 1);
  const comprida = pintarTextura(128, 512, (u, v) => {
    const x = (u - 0.5) * 2;
    const caule = Math.abs(x + 0.08 * Math.sin(v * 21)) < 0.05 * (1.2 - v);
    // Folhas que saem do caule para cima, alternadas, de borda rasgada.
    const lado = x > 0 ? 0 : 0.5;
    const n = v * 15 + lado;
    const t = Math.abs(x) * (1.05 + 0.25 * v);
    const f = (((n - t * 1.7 + ruido(u * 5, v * 20, 6) * 0.12) % 1) + 1) % 1;
    const dentro = f < 0.42 * (1 - t) + 0.05 && t < 0.96 - 0.3 * v ** 3 + 0.12 * ruido(Math.floor(n) * 3.1, lado * 9, 4);
    const g = 0.55 + 0.45 * ruido(u * 9, v * 40, 8) + v * 0.35;
    const claro = 0.8 + 0.5 * (f / 0.42);
    return [0.20 * g * claro, 0.40 * g * claro, 0.20 * g * claro, caule || dentro ? 1 : 0];
  });
  const lamina = pintarTextura(128, 128, (u, v) => {
    let cheio = false;
    let luz = 0;
    for (let k = 0; k < 7; k++) {
      const meio = 0.1 + k * 0.133 + Math.sin(k * 5.3) * 0.03;
      const topo = 0.55 + 0.42 * Math.abs(Math.sin(k * 2.7 + 1));
      const torto = Math.sin(k * 3.1) * 0.13 * v * v;
      const d = Math.abs(u - meio - torto);
      if (v < topo && d < 0.042 * (1 - v / topo) + 0.006) {
        cheio = true;
        luz = 0.55 + 0.6 * v + 0.1 * Math.sin(k * 7);
      }
    }
    return [0.17 * luz, 0.33 * luz, 0.20 * luz, cheio ? 1 : 0];
  });

  const altas: Parameters<typeof plantar>[2] = [];
  const baixas: Parameters<typeof plantar>[2] = [];
  const touceira = (de: number, ate: number, quantas: number, alto: [number, number], folga: number) => {
    for (let i = 0; i < quantas; i++) {
      const meio = fundo.semear(s, de, ate, 0);
      if (Math.abs(meio.x - fundo.caminho(meio.z)) < folga) continue;
      for (let k = s.inteiro(3, 7); k > 0; k--) {
        const x = meio.x + s.entre(-1.6, 1.6);
        const z = meio.z + s.entre(-1.6, 1.6);
        const y = fundo.altura(x, z) - 0.3;
        const h = Math.min(s.entre(...alto), -1.5 - y);
        altas.push({ x, y, z, giro: s.valor() * TAU, alto: h, largo: s.entre(0.7, 1.15) * (0.7 + h / 22), tom: s.entre(0.6, 1.25) });
      }
    }
  };
  touceira(-10, FENDA - 6, 44, [5, 12], 3);
  touceira(BAIA + 14, FLORESTA, 34, [5, 13], 5);
  touceira(FLORESTA, FIM - 4, 62, [8, 17], 3);
  for (let i = 0; i < 1500; i++) {
    const l = fundo.semear(s, -14, FIM, 1);
    if (ruido(l.x / 7, l.z / 7, fundo.semente + 70) < -0.05) continue;
    baixas.push({ ...l, y: l.y - 0.08, alto: s.entre(0.5, 1.5), largo: s.entre(0.5, 1), tom: s.entre(0.6, 1.2) });
  }
  grupo.add(plantar(fita(2, 14, 0.8), materialDePlanta(comprida, 1), altas));
  grupo.add(plantar(fita(2, 3, 0.9), materialDePlanta(lamina, 0.6), baixas));
  return grupo;
}

/** Um cardume segue um laço e cada peixe nada um pouco fora de fase dos outros. */
export class Cardumes extends Group {
  readonly #grupos: { malha: InstancedMesh; centro: Vector3; raio: Vector3; ritmo: number; fase: number; peixes: Float32Array }[] = [];

  constructor(fundo: Fundo) {
    super();
    const s = new Sorteio(fundo.semente * 3 + 77);
    const forma = formaDoPeixe();
    const escama = pintarTextura(64, 32, (u, v) => {
      const olho = Math.hypot((u - 0.88) * 2, v - 0.56) < 0.07;
      const g = 0.72 + 0.35 * v + 0.12 * Math.sin(u * 60) * Math.sin(v * 40);
      return olho ? [0.02, 0.02, 0.03] : [g, g, g];
    });
    const material = molhar(new MeshLambertMaterial({ map: escama, side: DoubleSide }), p => {
      p.vertexShader = p.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float tempo;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float rabo = smoothstep(0.25, -0.6, position.z);
          transformed.x += sin(tempo * 13.0 + instanceMatrix[3].x * 2.0 + instanceMatrix[3].y * 5.0 + position.z * 4.0) * 0.12 * rabo;`,
        );
    });
    const cardume = (z: number, alto: number, quantos: number, tamanho: number, cor: string, raio: [number, number, number]) => {
      const malha = new InstancedMesh(forma, material, quantos);
      malha.instanceMatrix.setUsage(DynamicDrawUsage);
      malha.frustumCulled = false;
      const c = new Color(cor);
      const peixes = new Float32Array(quantos * 5);
      const cores = new Float32Array(quantos * 3);
      for (let i = 0; i < quantos; i++) {
        peixes.set([s.entre(-1, 1) * 2.6, s.entre(-1, 1) * 1.1, s.entre(-1, 1) * 4.2, s.valor() * TAU, tamanho * s.entre(0.75, 1.25)], i * 5);
        const k = s.entre(0.7, 1.15);
        cores.set([c.r * k, c.g * k, c.b * k], i * 3);
      }
      malha.instanceColor = new InstancedBufferAttribute(cores, 3);
      const x = fundo.caminho(z);
      const centro = new Vector3(x, fundo.altura(x, z) + alto, z);
      this.#grupos.push({ malha, centro, raio: new Vector3(...raio), ritmo: s.entre(0.12, 0.2), fase: s.valor() * TAU, peixes });
      this.add(malha);
    };
    cardume(22, 5.2, 46, 0.42, '#d99a3a', [7, 1.2, 9]);
    cardume(38, 7, 30, 0.34, '#e0b04a', [4, 1, 6]);
    cardume(66, 6, 34, 0.5, '#8fa39a', [1.4, 2.5, 9]);
    cardume(118, 7, 60, 0.4, '#a9c0c4', [13, 3, 10]);
    cardume(160, 5, 40, 0.5, '#d2a04a', [12, 2, 12]);
    cardume(212, 6, 46, 0.38, '#b9c9c0', [6, 2, 9]);
  }

  atualizar(tempo: number, jogador: Vector3): void {
    for (const g of this.#grupos) {
      g.malha.visible = Math.abs(g.centro.z - jogador.z) < 75;
      if (!g.malha.visible) continue;
      const a = g.fase + tempo * g.ritmo;
      for (let i = 0; i < g.malha.count; i++) {
        const [ox, oy, oz, fase, tam] = g.peixes.subarray(i * 5, i * 5 + 5) as unknown as [number, number, number, number, number];
        const b = a + oz * 0.045 + Math.sin(tempo * 0.7 + fase) * 0.02;
        lugar.set(
          g.centro.x + Math.sin(b) * (g.raio.x + ox * 0.8),
          g.centro.y + Math.sin(b * 2 + 1) * g.raio.y + oy + Math.sin(tempo * 0.9 + fase) * 0.2,
          g.centro.z + Math.cos(b) * (g.raio.z + ox * 0.8),
        );
        frente.set(Math.cos(b) * g.raio.x, Math.cos(b * 2 + 1) * g.raio.y * 1.2, -Math.sin(b) * g.raio.z).normalize();
        // Foge de quem chega perto.
        fuga.copy(lugar).sub(jogador);
        const d = fuga.length();
        if (d < 4.5) {
          const k = degrau(4.5, 0.8, d);
          lugar.addScaledVector(fuga, (k * 3.2) / Math.max(d, 0.3));
          frente.addScaledVector(fuga, (k * 1.2) / Math.max(d, 0.3)).normalize();
        }
        giro.setFromUnitVectors(EIXO, frente);
        const rumo = Math.atan2(frente.x, frente.z);
        giro.setFromAxisAngle(CIMA, rumo);
        inclinar.setFromAxisAngle(LADO, -Math.asin(limitar(frente.y, -0.9, 0.9)) * 0.7);
        giro.multiply(inclinar);
        matriz.compose(lugar, giro, escala.setScalar(tam));
        g.malha.setMatrixAt(i, matriz);
      }
      g.malha.instanceMatrix.needsUpdate = true;
    }
  }
}

const EIXO = new Vector3(0, 0, 1);
const CIMA = new Vector3(0, 1, 0);
const LADO = new Vector3(1, 0, 0);
const lugar = new Vector3();
const frente = new Vector3();
const fuga = new Vector3();
const escala = new Vector3();
const giro = new Quaternion();
const inclinar = new Quaternion();
const matriz = new Matrix4();

/** Peixe de 1 m olhando para +Z: corpo achatado nos lados, cauda aberta e barbatanas. */
function formaDoPeixe(): BufferGeometry {
  const aneis = 9;
  const voltas = 8;
  const p: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= aneis; i++) {
    const t = i / aneis;
    const z = 0.5 - t * 0.82;
    const r = Math.sin(Math.min(1, t * 1.06) ** 0.72 * Math.PI) * 0.17 + 0.012;
    for (let j = 0; j <= voltas; j++) {
      const a = (j / voltas) * TAU;
      p.push(Math.sin(a) * r * 0.46, Math.cos(a) * r, z);
      uv.push(1 - t, Math.cos(a) * 0.5 + 0.5);
    }
  }
  for (let i = 0; i < aneis; i++) {
    for (let j = 0; j < voltas; j++) {
      const k = i * (voltas + 1) + j;
      indices.push(k, k + voltas + 1, k + 1, k + 1, k + voltas + 1, k + voltas + 2);
    }
  }
  const barbatana = (pontos: [number, number, number][]) => {
    const k = p.length / 3;
    for (const q of pontos) {
      p.push(...q);
      uv.push(0.2, 0.4);
    }
    for (let i = 1; i < pontos.length - 1; i++) indices.push(k, k + i, k + i + 1);
  };
  barbatana([[0, 0, -0.28], [0, 0.19, -0.56], [0, 0.06, -0.46], [0, -0.06, -0.46], [0, -0.19, -0.56]]);
  barbatana([[0, 0.14, 0.16], [0, 0.27, -0.02], [0, 0.12, -0.16]]);
  barbatana([[0, -0.12, -0.02], [0, -0.23, -0.14], [0, -0.09, -0.2]]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
