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
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { molhar, pintarGrao, SOME_NO_AZUL } from './agua';
import { BAIA, FIM, type Fundo } from './fundo';

/** Lascas curtas em duas direções, com quina: a casca rasgada do fundo do clipe vista de perto. */
function alturaDaLasca(u: number, v: number): number {
  const torce = fractal(u * 5, v * 5, 3, 91, 5) * 0.9;
  const deitada = 1 - Math.abs(fractal(u * 6 + torce, v * 21 + torce * 2, 5, 92, 3)) * 2.6;
  const empe = 1 - Math.abs(fractal(u * 24 + torce * 2, v * 9 + torce, 5, 93, 3)) * 2.6;
  const qual = degrau(-0.12, 0.12, fractal(u * 4, v * 4, 3, 94, 4));
  return limitar((deitada * (1 - qual) + empe * qual) * 0.75 + fractal(u * 30, v * 30, 3, 95, 30) * 0.5 - 0.15, -1, 1);
}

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
  const lasca = pintarGrao(512, alturaDaLasca, 1.6);
  const material = new MeshLambertMaterial();
  material.userData['texturas'] = [pedra, areia, lasca];
  return molhar(material, p => {
    p.uniforms['pedra'] = { value: pedra };
    p.uniforms['areia'] = { value: areia };
    p.uniforms['lasca'] = { value: lasca };
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNormalMundo;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          // Pedra esticada para cima: sem desfazer a escala, a normal do lado apontaria para o alto e ele seria lido como chão.
          mat3 naPedra = mat3(instanceMatrix);
          vNormalMundo = mat3(modelMatrix) * naPedra * (normal / vec3(dot(naPedra[0], naPedra[0]), dot(naPedra[1], naPedra[1]), dot(naPedra[2], naPedra[2])));
        #else
          vNormalMundo = mat3(modelMatrix) * normal;
        #endif`,
      );
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D pedra, areia, lasca;\nvarying vec3 vNormalMundo;')
      // Caída de cima numa parede em pé, a rede de luz esticaria em riscos de metros: ali ela é lida de frente para a parede.
      .replace('void main() {', `float redeNaPedra(vec3 p, vec3 peso) {
        float r = redeDeLuz(p) * peso.y;
        if (peso.x > 0.01) r += redeDeLuz(vec3(p.y, 0.0, p.z)) * peso.x * 0.7;
        if (peso.z > 0.01) r += redeDeLuz(vec3(p.x, 0.0, p.y)) * peso.z * 0.7;
        return r;
      }
      void main() {`)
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
        // Fibras compridas em duas direções: o fundo do clipe parece casca rasgada.
        vec4 f1 = texture2D(pedra, vec2(noMundo.x * 0.94 + noMundo.z * 0.34, noMundo.z * 0.94 - noMundo.x * 0.34) / vec2(3.1, 4.3));
        vec4 f2 = texture2D(pedra, vec2(noMundo.z * 0.87 - noMundo.x * 0.5, noMundo.x * 0.87 + noMundo.z * 0.5) / vec2(4.4, 5.3) + 0.27);
        float qual = smoothstep(0.35, 0.65, duna.b + (gY.b - 0.5) * 0.6);
        float fibra = mix(f1.b, f2.b, qual);
        vec2 relevoDaFibra = mix(f1.rg, f2.rg, qual) - 0.5;
        float longe = length(daCamera);
        // Perto da câmera a areia miúda enfraquece, para o chão não parecer carpete: ali quem aparece são as lascas.
        float deLonge = smoothstep(1.5, 9.0, longe);
        float dePerto = 1.0 - smoothstep(4.0, 15.0, longe);
        vec4 c1 = texture2D(lasca, noMundo.xz / vec2(2.9, 2.5));
        vec4 c2 = texture2D(lasca, noMundo.zx / vec2(1.05, 0.95) + 0.37);
        // Na parede, o mesmo papel é dos veios finos.
        vec4 fX = texture2D(pedra, noMundo.yz / vec2(1.5, 1.9) + 0.2);
        vec4 fZ = texture2D(pedra, noMundo.yx / vec2(1.5, 1.9) + 0.2);
        // E de perto quebram-se em lascas, como o chão: só com os veios compridos a pedra rente à lente vira um borrão riscado.
        vec4 lX = texture2D(lasca, noMundo.zy / vec2(2.3, 2.7) + 0.13);
        vec4 lZ = texture2D(lasca, noMundo.xy / vec2(2.3, 2.7) + 0.13);
        vec4 mX = texture2D(lasca, noMundo.yz / vec2(0.8, 0.9) + 0.41);
        vec4 mZ = texture2D(lasca, noMundo.yx / vec2(0.8, 0.9) + 0.41);
        float ehAreia = smoothstep(0.72, 0.93, nM.y + (duna.b - 0.5) * 0.5 - (largo - 0.5) * 0.7);
        vec3 rocha = mix(vec3(0.07, 0.12, 0.13), vec3(0.38, 0.49, 0.49), smoothstep(0.22, 0.86, veio * 0.75 + largo * 0.4 - 0.08));
        rocha = mix(rocha, vec3(0.16, 0.27, 0.15), 0.55 * smoothstep(0.52, 0.72, largo));
        rocha *= mix(1.0, 0.5 + (fX.b * peso.x + fZ.b * peso.z + c1.b * peso.y), 0.8);
        float naParede = peso.x + peso.z;
        rocha *= mix(1.0, (0.45 + 1.1 * (lX.b * peso.x + lZ.b * peso.z) / max(naParede, 0.01)) * mix(1.0, 0.55 + 0.9 * (mX.b * peso.x + mZ.b * peso.z) / max(naParede, 0.01), dePerto), naParede);
        vec3 chao = mix(vec3(0.15, 0.25, 0.28), vec3(0.46, 0.60, 0.61), smoothstep(0.24, 0.80, fibra * 0.8 + duna.b * 0.25));
        chao *= 0.86 + 0.28 * mix(0.5, grao.b, deLonge) + 0.3 * (pY.b - 0.5);
        chao *= 0.42 + 1.1 * c1.b;
        chao *= mix(1.0, 0.5 + 0.95 * c2.b, dePerto * 0.85);
        // Manchas grandes de sombra e luz: sem elas o fundo vira um tapete igual até o horizonte.
        float mancha = texture2D(areia, noMundo.xz / vec2(71.0, 53.0) + 0.4).b * 0.6 + duna.b * 0.4;
        chao *= mix(0.38, 1.12, smoothstep(0.36, 0.60, mancha));
        diffuseColor.rgb = mix(rocha, chao, ehAreia);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 ruga = vec3(0.0, pX.r - 0.5, pX.g - 0.5) * peso.x + vec3(pZ.g - 0.5, pZ.r - 0.5, 0.0) * peso.z + vec3(pY.r - 0.5, 0.0, pY.g - 0.5) * peso.y;
        vec3 grumo = vec3(grao.r - 0.5, 0.0, grao.g - 0.5) * 0.35 * deLonge + vec3(duna.r - 0.5, 0.0, duna.g - 0.5) * 0.4 + ruga * 0.35 + vec3(relevoDaFibra.x, 0.0, relevoDaFibra.y) * 0.9
          + vec3(c1.r - 0.5, 0.0, c1.g - 0.5) * 1.5 + vec3(c2.g - 0.5, 0.0, c2.r - 0.5) * 1.1 * dePerto;
        ruga += (vec3(0.0, fX.r - 0.5, fX.g - 0.5) * peso.x + vec3(fZ.g - 0.5, fZ.r - 0.5, 0.0) * peso.z) * 0.8;
        ruga += vec3(0.0, lX.g - 0.5, lX.r - 0.5) * peso.x * 0.8 + vec3(lZ.r - 0.5, lZ.g - 0.5, 0.0) * peso.z * 0.8;
        ruga += (vec3(0.0, mX.r - 0.5, mX.g - 0.5) * peso.x + vec3(mZ.g - 0.5, mZ.r - 0.5, 0.0) * peso.z) * 0.6 * dePerto;
        nM = normalize(nM + mix(ruga * 1.7, grumo, ehAreia));
        normal = normalize((viewMatrix * vec4(nM, 0.0)).xyz);`,
      )
      // A rede de luz sobre pedra clara estoura em manchas brancas: aqui ela satura antes.
      .replace('mix(1.0, 0.74 + redeDeLuz(noMundo) * rede, imerso)', 'mix(1.0, 0.74 + 1.0 - exp(-0.95 * redeNaPedra(noMundo, peso) * rede), imerso)')
      .replace(/(gl_FragColor\.rgb = turvar\(gl_FragColor\.rgb, daCamera\);)/, `$1${SOME_NO_AZUL}`);
  }, '', 0.2);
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
    // Na fenda a câmera passa rente: a malha precisa seguir de perto a conta que segura a lente.
    z += limitar((z < BAIA + 6 ? 0.4 : 1.15) / (1 + inclina * 0.8), 0.25, 1.15);
  }
  const alturas: number[] = [];
  for (let y = -60; y < -4; y += y > -38 && y < -18 ? 0.55 : 1.4) alturas.push(y);
  const andares = alturas.length;
  for (const lado of [-1, 1]) {
    const p = new Float32Array(zs.length * andares * 3);
    zs.forEach((z, j) => {
      const c = fundo.centro(z);
      const crista = misturar(-28.5 + ruido(z / 4.5, lado * 3, fundo.semente + 12) * 5, 0, degrau(5, 14, z));
      for (let i = 0; i < andares; i++) {
        // Na boca a parede é baixa: por cima dela se vê o azul, e a pedra vira recorte.
        const y = Math.min(alturas[i]!, crista);
        p.set([c + lado * fundo.parede(z, y, lado), y, z], (j * andares + i) * 3);
      }
    });
    grupo.add(new Mesh(malhaDaGrade(p, zs.length, andares, lado > 0), material));
  }
  for (const m of grupo.children) m.receiveShadow = true;
  // A sombra das paredes acabaria numa linha reta, na beira do quadro de sombra do sol: só o chão projeta.
  grupo.children[0]!.castShadow = true;
  return grupo;
}

const FORMAS = 6;
/** O desenho da pedra nunca passa da forma que segura o jogador, e fica no máximo 24% para dentro. */
function formaDaPedra(semente: number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, 15).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes['position']!;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const a = fractal(v.x * 1.7 + v.z * 0.9 + 5, v.y * 1.9 + v.z * 1.3, 4, semente) * 1.4;
    const b = Math.abs(ruido(v.x * 3 + v.y, v.z * 3 - v.y * 1.4, semente + 5));
    // Degraus e sulcos, para a silhueta não ser a de um ovo.
    const c = Math.abs(ruido(v.x * 5.5 + 2, v.y * 7 + v.z * 5, semente + 9));
    v.multiplyScalar(1 - 0.24 * limitar(0.34 + a * 0.75 + b * 0.4 - c * 0.35, 0, 1));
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
    }, '', 0.4);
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
      const centro = new Vector3(x, fundo.piso(x, z) + alto, z);
      this.#grupos.push({ malha, centro, raio: new Vector3(...raio), ritmo: s.entre(0.12, 0.2), fase: s.valor() * TAU, peixes });
      this.add(malha);
    };
    cardume(9, 5.4, 40, 0.42, '#d99a3a', [4, 1.2, 5]);
    cardume(24, 4.4, 26, 0.34, '#e0b04a', [1.6, 1, 6]);
    cardume(44, 4.6, 30, 0.44, '#b9c9bd', [1.2, 1.2, 6]);
    cardume(92, 9, 60, 0.4, '#a9c0c4', [13, 3, 10]);
    cardume(140, 5, 40, 0.5, '#d2a04a', [11, 2, 10]);
    cardume(182, 6, 46, 0.38, '#b9c9c0', [6, 2, 9]);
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
