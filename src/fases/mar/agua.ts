import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  type DataTexture,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  type Material,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderChunk,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import { limitar } from '../../motor/contas';
import { compartilhar, pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { BAIA, NAUFRAGIO } from './fundo';

/** Do fundo para o sol: quase a pino, um pouco à frente de quem nada. */
export const SOL_DO_FUNDO = new Vector3(0.34, 0.9, 0.3).normalize();

/** Relevo em vermelho e verde, a própria altura em azul. `altura` precisa se repetir em 0 a 1. */
export function pintarGrao(tamanho: number, altura: (u: number, v: number) => number, forca: number): DataTexture {
  const h = new Float32Array(tamanho * tamanho);
  for (let j = 0; j < tamanho; j++) for (let i = 0; i < tamanho; i++) h[j * tamanho + i] = altura(i / tamanho, j / tamanho);
  const em = (i: number, j: number) => h[((j + tamanho) % tamanho) * tamanho + ((i + tamanho) % tamanho)]!;
  return pintarTextura(tamanho, tamanho, (u, v) => {
    const i = Math.round(u * tamanho);
    const j = Math.round(v * tamanho);
    const dx = (em(i - 1, j) - em(i + 1, j)) * forca;
    const dy = (em(i, j - 1) - em(i, j + 1)) * forca;
    return [0.5 + limitar(dx, -1, 1) * 0.5, 0.5 + limitar(dy, -1, 1) * 0.5, em(i, j) * 0.5 + 0.5];
  });
}

let ondulacao: DataTexture | null = null;
let rede: DataTexture | null = null;

/** Ondinhas da superfície: relevo em RG, altura em B. */
export const texturaDeOndas = (): DataTexture =>
  (ondulacao ??= compartilhar(
    pintarGrao(
      256,
      (u, v) => {
        const t = ruido(u * 4, v * 4, 71, 4) * 0.5;
        return fractal(u * 6 + t, v * 6 + t, 4, 72, 6) * 1.5;
      },
      2.6,
    ),
  ));

/** Rede de luz que a superfície joga no fundo. */
const texturaDaRede = (): DataTexture =>
  (rede ??= compartilhar(
    pintarTextura(256, 256, (u, v) => {
      const x = u * 7 + ruido(u * 7, v * 7, 81, 7) * 0.55;
      const y = v * 7 + ruido(u * 7, v * 7, 82, 7) * 0.55;
      const fio = 1 - Math.min(1, Math.abs(ruido(x, y, 83, 7)) * 2.3);
      const fino = 1 - Math.min(1, Math.abs(ruido(x * 2, y * 2, 84, 14)) * 2);
      const g = fio ** 2.6 * 0.8 + fino ** 3 * 0.25;
      return [g, g, g];
    }),
  ));

/** Estado da água, comum a todos os materiais da fase. */
export const agua = {
  tempo: { value: 0 },
  /** 1 debaixo d'água, 0 fora: desliga a névoa azul e a rede de luz. */
  imerso: { value: 1 },
  fundo: { value: new Color('#0c1c50') },
  meio: { value: new Color('#1f3f8c') },
  alto: { value: new Color('#3f74c8') },
  /** Quanto a água esconde por metro. */
  turva: { value: 0.026 },
  /** Força da rede de luz. */
  rede: { value: 1 },
  solDaAgua: { value: SOL_DO_FUNDO },
  /** Onde está quem nada: as plantas se abrem entre a câmera e ele. */
  quem: { value: new Vector3() },
  mapaDaRede: { value: null as DataTexture | null },
} satisfies Record<string, IUniform>;

/** O breu da boca e da fenda, de 0 a 1: lá dentro só chega um fio de luz, e a saída é o azul lá fora. */
const BREU = /* glsl */ `
  float breu(vec3 p) { return 1.0 - smoothstep(${(BAIA - 2).toFixed(1)}, ${(BAIA + 8).toFixed(1)}, p.z); }
  // Quanto a câmera já saiu para a água aberta: de lá a fenda é azul como o resto, não um buraco preto.
  float deFora() { return smoothstep(${(BAIA + 8).toFixed(1)}, ${(BAIA + 26).toFixed(1)}, cameraPosition.z); }`;

const DECLARA = /* glsl */ `
  ${BREU}
  uniform float tempo, imerso, turva, rede;
  uniform vec3 fundo, meio, alto, solDaAgua;
  uniform sampler2D mapaDaRede;
  vec3 corDaAgua(vec3 d) {
    vec3 c = mix(fundo, meio, smoothstep(-0.75, 0.05, d.y));
    c = mix(c, alto, smoothstep(0.0, 0.95, d.y) * 0.85);
    return c + alto * 0.35 * pow(max(dot(d, solDaAgua), 0.0), 5.0);
  }
  float redeDeLuz(vec3 p) {
    vec2 q = p.xz - solDaAgua.xz / solDaAgua.y * p.y;
    float a = texture2D(mapaDaRede, q / 9.0 + vec2(tempo * 0.021, tempo * 0.013)).r;
    float b = texture2D(mapaDaRede, q / 7.3 + vec2(0.37 - tempo * 0.017, tempo * 0.023)).r;
    float c = texture2D(mapaDaRede, q / 31.0 + vec2(tempo * 0.006, 0.0)).r;
    float m = min(a, b);
    return (m * 1.5 + m * m * 1.6) * (0.5 + 1.1 * c);
  }
  vec3 turvar(vec3 cor, vec3 desdeACamera) {
    float d = length(desdeACamera);
    float some = 1.0 - exp(-pow(d * turva, 1.25));
    // O vermelho some primeiro.
    vec3 filtrada = cor * mix(vec3(1.0), vec3(0.55, 0.9, 1.0), min(1.0, d * 0.035) * imerso);
    vec3 p = cameraPosition + desdeACamera;
    // O que está muito fundo já não se vê.
    some = max(some, smoothstep(-48.0, -62.0, p.y));
    return mix(filtrada, corDaAgua(desdeACamera / max(d, 0.001)) * (1.0 - 0.88 * breu(p) * (1.0 - deFora())), some * imerso);
  }`;

/** Na água aberta as paredes que seguram o jogador só aparecem de perto, e o alto de todas se desfaz no azul. Depois de `turvar`, no material do fundo. */
export const SOME_NO_AZUL = /* glsl */ `
  float vazio = max(deFora(), smoothstep(${(BAIA + 6).toFixed(1)}, ${(BAIA + 16).toFixed(1)}, noMundo.z)) * smoothstep(${(NAUFRAGIO + 10).toFixed(1)}, ${(NAUFRAGIO - 6).toFixed(1)}, noMundo.z);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, corDaAgua(normalize(daCamera)), max(vazio * smoothstep(9.0, 20.0, length(daCamera)), smoothstep(-17.0, -7.0, noMundo.y)));`;

const uniformes = () => {
  agua.mapaDaRede.value ??= texturaDaRede();
  return agua;
};

type Programa = WebGLProgramParametersWithUniforms;

const LUZ = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$& directLight.color *= mix(1.0, 0.74 + redeDeLuz(noMundo) * rede, imerso);',
);

/**
 * Põe um material de luz (Lambert ou Phong) debaixo d'água: rede de luz do sol, vermelho que some
 * e névoa azul com a mesma conta do fundo. `mais` ajusta o programa depois; os números que ele
 * escreve no programa vão também em `chave`, senão o Three reaproveita o programa de outro material.
 * `noBreu` é quanto da luz sobra na fenda.
 */
export function molhar<T extends Material>(material: T, mais?: (p: Programa) => void, chave = '', noBreu = 0.1): T {
  material.customProgramCacheKey = () => `molhar ${chave} ${noBreu} ${mais ?? ''}`;
  material.onBeforeCompile = p => {
    Object.assign(p.uniforms, uniformes());
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', `#include <common>\n${DECLARA}`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        vec3 daCamera = -vViewPosition * mat3(viewMatrix);
        vec3 noMundo = cameraPosition + daCamera;`,
      )
      .replace('#include <lights_fragment_begin>', LUZ)
      .replace('#include <opaque_fragment>', `outgoingLight *= mix(1.0, ${noBreu.toFixed(3)}, breu(noMundo) * imerso);\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = turvar(gl_FragColor.rgb, daCamera);');
    mais?.(p);
  };
  return material;
}

/** Limiar pontilhado da tela: some aos poucos sem precisar de transparência. */
export const GRADE = 'fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))';

/**
 * Pele e bicho debaixo d'água. A luz azul que vem de todo lado de cima desenha o corpo, e a cor
 * quente da pele vira ciano, como no clipe. Na fenda sobra só o contorno. Quem encosta na lente some em `some` metros:
 * é a última defesa, porque a câmera e os bichos já se desviam um do outro. `seco` escurece o corpo fora d'água.
 */
export function molharVivo<T extends Material>(material: T, forca = 1, some = 0.7, seco = 1): T {
  return molhar(material, p => {
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
        if (imerso > 0.5 && smoothstep(${(some * 0.55).toFixed(2)}, ${some.toFixed(2)}, length(vViewPosition)) < ${GRADE}) discard;`,
      )
      .replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      vec3 paraCima = normalize(normal * mat3(viewMatrix));
      float ceuAzul = paraCima.y * 0.5 + 0.5;
      float beira = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.5);
      float escuro = breu(noMundo);
      vec3 cheia = ${forca.toFixed(2)} * diffuseColor.rgb * vec3(0.42, 0.86, 0.98) * (ceuAzul * ceuAzul * 0.75 + beira * 0.5 * ceuAzul) * (1.0 - 0.72 * escuro);
      // Contraluz: a fresta à frente e o alto acendem só a beira do corpo.
      vec3 contorno = vec3(0.34, 0.80, 0.92) * (diffuseColor.rgb + 0.04) * escuro * (pow(beira, 1.2) * ceuAzul * 3.4 + pow(max(paraCima.y, 0.0), 3.0) * 1.1);
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.66, 0.95, 1.0) + cheia + contorno + ${(forca * 0.22).toFixed(3)} * alto * beira * ceuAzul * (1.0 - 0.7 * escuro), imerso) * mix(${seco.toFixed(2)}, 1.0, imerso);
      #include <opaque_fragment>`,
    );
  }, `${forca} ${some} ${seco}`, 0.12);
}

const NO_MUNDO = /* glsl */ `
  varying vec3 vMundo;
  void main() {
    vec4 m = modelMatrix * vec4(position, 1.0);
    vMundo = m.xyz;
    gl_Position = projectionMatrix * viewMatrix * m;
  }`;

/** O azul sem fim em volta. Anda com a câmera. */
export function criarAzul(): Mesh<SphereGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: uniformes(),
    vertexShader: /* glsl */ `
      varying vec3 vDirecao;
      void main() {
        vDirecao = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      ${DECLARA}
      varying vec3 vDirecao;
      void main() {
        gl_FragColor = vec4(corDaAgua(normalize(vDirecao)), 1.0);
      }`,
  });
  const azul = new Mesh(new SphereGeometry(1, 32, 24), material);
  azul.frustumCulled = false;
  azul.renderOrder = -900;
  return azul;
}

/** Abaixo desta altura a câmera já não vê a superfície. */
export const ESPELHO_SOME = -21;

/** A superfície vista de baixo: janela de céu em cima, espelho azul nas laterais. Siga a câmera em X e Z. */
export function criarEspelho(): Mesh<CircleGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...uniformes(), ondas: { value: texturaDeOndas() } },
    vertexShader: NO_MUNDO,
    fragmentShader: /* glsl */ `
      ${DECLARA}
      uniform sampler2D ondas;
      varying vec3 vMundo;
      void main() {
        vec3 daCamera = vMundo - cameraPosition;
        vec3 d = normalize(daCamera);
        vec2 q = vMundo.xz;
        vec3 a = texture2D(ondas, q / 11.0 + vec2(tempo * 0.03, tempo * 0.018)).rgb;
        vec3 b = texture2D(ondas, q / 4.3 + vec2(-tempo * 0.045, tempo * 0.05)).rgb;
        vec3 g = texture2D(ondas, q / 41.0 + vec2(tempo * 0.008, -tempo * 0.011)).rgb;
        vec2 inclina = (a.rg - 0.5) * 0.9 + (b.rg - 0.5) * 0.45 + (g.rg - 0.5) * 0.8;
        vec3 n = normalize(vec3(inclina.x, 1.0, inclina.y));
        float reto = dot(d, n);
        // Lei de Snell: só se vê o céu a menos de 49 graus da vertical.
        float janela = smoothstep(0.60, 0.80, reto);
        vec3 ceu = mix(vec3(0.42, 0.68, 0.95), vec3(0.82, 0.96, 1.0), smoothstep(0.7, 1.0, reto + (b.b - 0.5) * 0.4));
        ceu += vec3(1.0, 0.97, 0.85) * pow(max(dot(normalize(d + vec3(inclina.x, 0.0, inclina.y) * 0.5), solDaAgua), 0.0), 40.0) * 1.4;
        vec3 espelho = mix(meio, alto, 0.35 + 0.55 * a.b) * (0.75 + 0.5 * b.b);
        espelho += alto * 0.7 * smoothstep(0.62, 0.9, a.b * 0.6 + b.b * 0.5);
        // De muito fundo a superfície não se vê: só aparece na subida.
        float some = smoothstep(${ESPELHO_SOME.toFixed(1)}, ${(ESPELHO_SOME + 9).toFixed(1)}, cameraPosition.y);
        gl_FragColor = vec4(mix(corDaAgua(d), turvar(mix(espelho, ceu, janela), daCamera * 0.8), some), 1.0);
      }`,
  });
  const espelho = new Mesh(new CircleGeometry(170, 48).rotateX(Math.PI / 2), material);
  espelho.frustumCulled = false;
  return espelho;
}

/** Feixes de luz que descem da superfície, em volta da câmera, sem fim. */
export class Feixes extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(quantos = 26) {
    const s = new Sorteio(41);
    const plano = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plano.index;
    g.setAttribute('position', plano.attributes['position']!);
    g.setAttribute('uv', plano.attributes['uv']!);
    const dados = new Float32Array(quantos * 4);
    for (let i = 0; i < quantos; i++) dados.set([s.valor() * 80, s.valor() * 80, s.entre(1.6, 6), s.valor()], i * 4);
    g.setAttribute('dados', new InstancedBufferAttribute(dados, 4));
    g.instanceCount = quantos;
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { ...uniformes(), ondas: { value: texturaDeOndas() }, forca: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute vec4 dados;
          uniform vec3 solDaAgua;
          varying vec2 vUv;
          varying float vPeso;
          varying float vSorte;
          ${BREU}
          void main() {
            vUv = uv;
            vSorte = dados.w;
            vec2 xz = mod(dados.xy - cameraPosition.xz, 80.0) - 40.0 + cameraPosition.xz;
            vec3 topo = vec3(xz.x, min(0.0, cameraPosition.y + 17.0), xz.y);
            float comprimento = 26.0 + dados.w * 10.0;
            vec3 eixo = -solDaAgua;
            vec3 meioDoFeixe = topo + eixo * comprimento * 0.5;
            vec3 deLado = normalize(cross(eixo, cameraPosition - meioDoFeixe));
            vec3 p = topo + eixo * (1.0 - uv.y) * comprimento + deLado * position.x * dados.z * (1.0 + (1.0 - uv.y) * 0.7);
            float d = length(meioDoFeixe.xz - cameraPosition.xz);
            vPeso = smoothstep(4.0, 13.0, d) * (1.0 - smoothstep(26.0, 39.0, d)) * (1.0 - breu(cameraPosition)) * (1.0 - breu(topo));
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D ondas;
          uniform float tempo, forca;
          uniform vec3 alto;
          varying vec2 vUv;
          varying float vPeso;
          varying float vSorte;
          void main() {
            float beira = sin(vUv.x * 3.14159);
            float fios = texture2D(ondas, vec2(vUv.x * 0.45 + vSorte * 7.0 + tempo * 0.012, vSorte + tempo * 0.02)).b;
            // O topo do feixe fica no meio da água, longe da superfície: sem se desfazer ali ele teria um corte reto.
            float a = beira * beira * smoothstep(0.35, 0.8, fios) * vUv.y * vUv.y * smoothstep(1.0, 0.62, vUv.y) * vPeso * forca;
            gl_FragColor = vec4(mix(alto, vec3(0.75, 0.95, 1.0), 0.45) * a * 0.34, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 20;
  }
}

const PIXELS = /* glsl */ `
  uniform float alturaDaTela;
  float pixels(float metros, vec4 visao) {
    return metros * projectionMatrix[1][1] * alturaDaTela * 0.5 / max(0.05, -visao.z);
  }`;
const alturaDaTela = { value: 1080 };
/** Os pontos têm tamanho em pixels: sem isto, encolhem na tela grande e engordam na pequena. */
const medirTela = (renderer: WebGLRenderer): void => {
  alturaDaTela.value = renderer.domElement.height;
};

/** Poeira viva parada na água em volta da câmera: dá a sensação de velocidade. */
export class Plancton extends Points<BufferGeometry, ShaderMaterial> {
  constructor(quantos = 900, lado = 26) {
    const s = new Sorteio(17);
    const g = new BufferGeometry();
    const p = new Float32Array(quantos * 3);
    const sorte = new Float32Array(quantos);
    for (let i = 0; i < quantos; i++) {
      for (let k = 0; k < 3; k++) p[i * 3 + k] = s.valor() * lado;
      sorte[i] = s.valor();
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('sorte', new BufferAttribute(sorte, 1));
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...uniformes(), alturaDaTela, lado: { value: lado } },
        vertexShader: /* glsl */ `
          attribute float sorte;
          uniform float tempo, lado;
          varying float vAlfa;
          ${PIXELS}
          ${BREU}
          void main() {
            vec3 leva = vec3(sin(tempo * 0.4 + sorte * 50.0) * 0.4, sin(tempo * 0.3 + sorte * 90.0) * 0.5 - tempo * 0.06, tempo * 0.12);
            vec3 q = mod(position + leva - cameraPosition, lado) - lado * 0.5 + cameraPosition;
            vec4 visao = viewMatrix * vec4(q, 1.0);
            gl_Position = projectionMatrix * visao;
            float px = pixels(0.012 + sorte * sorte * 0.03, visao);
            float longe = 1.0 - smoothstep(lado * 0.3, lado * 0.5, length(q - cameraPosition));
            vAlfa = q.y > -0.1 ? 0.0 : longe * smoothstep(0.4, 1.4, -visao.z) * min(1.0, px * 0.6) * 0.5 * (1.0 - 0.75 * breu(q));
            gl_PointSize = clamp(px, 1.0, 26.0);
          }`,
        fragmentShader: /* glsl */ `
          varying float vAlfa;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = (1.0 - smoothstep(0.2, 1.0, r)) * vAlfa;
            if (a < 0.004) discard;
            gl_FragColor = vec4(0.62, 0.85, 0.95, a);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.onBeforeRender = medirTela;
  }
}

/** Bolha de ar: aro claro, meio quase transparente e um ponto de luz. Para o material de `Discos`. */
export const FRAGMENTO_DE_BOLHA = /* glsl */ `
  uniform vec3 cor;
  varying float vAlfa;
  void main() {
    vec2 q = (gl_PointCoord - 0.5) * 2.0;
    float r = length(q);
    if (r > 1.0) discard;
    float aro = smoothstep(0.55, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));
    float luz = 1.0 - smoothstep(0.0, 0.3, length(q - vec2(-0.32, -0.38)));
    float cima = smoothstep(0.4, -0.9, q.y) * 0.25;
    float a = clamp(aro * 0.75 + luz + cima + 0.08, 0.0, 1.0) * vAlfa;
    gl_FragColor = vec4(mix(cor, vec3(1.0), luz), a);
  }`;

/** A coluna de ar de cada bolsão, toda na placa: as bolhas sobem, crescem e balançam. */
export class Colunas extends Points<BufferGeometry, ShaderMaterial> {
  constructor(lugares: readonly { x: number; y: number; z: number }[], porColuna = 90) {
    const s = new Sorteio(23);
    const g = new BufferGeometry();
    const base: number[] = [];
    const sorte: number[] = [];
    for (const { x, y, z } of lugares) {
      for (let i = 0; i < porColuna; i++) {
        base.push(x, y, z);
        sorte.push(s.valor(), s.valor(), s.valor());
      }
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(base), 3));
    g.setAttribute('sorte', new BufferAttribute(new Float32Array(sorte), 3));
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...uniformes(), alturaDaTela, cor: { value: new Color('#bfeaff') } },
        vertexShader: /* glsl */ `
          attribute vec3 sorte;
          uniform float tempo, turva;
          varying float vAlfa;
          ${PIXELS}
          void main() {
            float vida = fract(sorte.x + tempo * (0.09 + 0.05 * sorte.y));
            float sobe = vida * 15.0;
            float abre = 0.22 + sobe * 0.075;
            vec3 p = position;
            p.y += sobe;
            float a = sorte.z * 6.2831 + sobe * (0.5 + sorte.y);
            p.xz += vec2(cos(a), sin(a)) * abre * (0.3 + sorte.y);
            vec4 visao = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * visao;
            float grande = pow(sorte.y, 5.0);
            float px = pixels((0.05 + 0.09 * sorte.z + 0.17 * grande) * (0.6 + vida * 0.8), visao);
            float d = length(visao.xyz);
            vAlfa = (1.0 - smoothstep(0.75, 1.0, vida)) * smoothstep(0.0, 0.03, vida) * smoothstep(0.9, 2.8, -visao.z) * exp(-d * turva * 0.9);
            if (p.y > -0.1) vAlfa = 0.0;
            gl_PointSize = clamp(px, 1.5, 150.0);
          }`,
        fragmentShader: FRAGMENTO_DE_BOLHA,
      }),
    );
    this.frustumCulled = false;
    this.onBeforeRender = medirTela;
    this.renderOrder = 10;
  }
}
