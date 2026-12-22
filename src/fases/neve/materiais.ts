import {
  type DataTexture,
  DoubleSide,
  type IUniform,
  type Material,
  MeshLambertMaterial,
  ShaderChunk,
  ShaderMaterial,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { limitar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

/** Primeira metade: baixo e da esquerda. Encosta e pinheiro atravessam a pista com a sombra. */
export const SOL_DE_LADO = new Vector3(0.82, 0.58, 0.04).normalize();
/** Da crista ao penhasco: à frente e baixo, com o jogador contra a luz. */
export const SOL = new Vector3(0.5, 0.56, 0.86).normalize();
/** Depois do penhasco a luz vem do lado e de cima, para o vale aparecer claro lá embaixo. */
export const SOL_DO_VALE = new Vector3(0.7, 0.72, -0.22).normalize();

/**
 * O sol da cena tem a força do ponto onde o jogador está. O cenário traz a sua própria sombra
 * em `sol`, por vértice, e desfaz aqui a parte do jogador.
 */
export const desfazer: IUniform<number> = { value: 1 };

const SOL_POR_PONTO = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$& directLight.color *= vSol * desfazer;',
).replace(
  // A luz curta que acompanha a câmera é só do jogador: na neve ela pareceria uma lanterna.
  'getPointLightInfo( pointLight, geometryPosition, directLight );',
  '$& directLight.color = vec3( 0.0 );',
);

type Programa = WebGLProgramParametersWithUniforms;

function comSol<T extends Material>(material: T, mais?: (p: Programa) => void): T {
  material.onBeforeCompile = p => {
    p.uniforms['desfazer'] = desfazer;
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sol;\nvarying float vSol;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = sol;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float desfazer;\nvarying float vSol;')
      .replace('#include <lights_fragment_begin>', SOL_POR_PONTO);
    mais?.(p);
  };
  return material;
}

/** Relevo em vermelho e verde, tom em azul. Lê a mesma altura para os dois. */
function pintarGrao(tamanho: number, altura: (u: number, v: number) => number, forca: number): DataTexture {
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

/** Covinhas redondas e soltas numa superfície lisa: marcas da neve batida, furos do concreto. */
export function covinhas(casas = 14, quantas = 0.15): (u: number, v: number) => number {
  const s = new Sorteio(31);
  const pontos = Array.from({ length: casas * casas }, () => ({
    x: s.valor(), y: s.valor(), raio: s.entre(0.14, 0.42), fundo: s.chance(quantas) ? s.entre(0.3, 1) : 0,
  }));
  return (u, v) => {
    const [x, y] = [u * casas, v * casas];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let h = 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const p = pontos[((j + dj + casas) % casas) * casas + ((i + di + casas) % casas)]!;
        const d = Math.hypot(x - i - di - p.x, y - j - dj - p.y) / p.raio;
        if (d < 1) h -= p.fundo * (1 - d * d) ** 2 * 0.6;
      }
    }
    return h;
  };
}

/** Neve e rocha no mesmo material, para terreno, pedras e arcos. `rocha` vai por vértice. */
export function materialDaMontanha(): MeshLambertMaterial {
  const grao = pintarGrao(
    512,
    (u, v) => fractal(u * 36, v * 36, 4, 3, 36) + ruido(u * 8 + ruido(u * 8, v * 8, 4, 8), v * 16, 5, 8) * 0.25,
    3.6,
  );
  // Rocha quebrada: placas com fendas escuras e grão fino por cima.
  const pedra = pintarGrao(
    512,
    (u, v) => {
      const torce = fractal(u * 5, v * 5, 3, 16, 5) * 0.9;
      const placa = fractal(u * 5 + torce, v * 5 - torce, 4, 15, 5) * 1.3;
      const racha = 1 - Math.min(1, Math.abs(fractal(u * 7 - torce, v * 7 + torce, 4, 17, 7)) * 7);
      return limitar(placa + fractal(u * 48, v * 48, 3, 18, 48) * 0.5 - racha * 0.55 + 0.1, -1, 1);
    },
    2.6,
  );
  const marcas = pintarGrao(256, covinhas(), 3.2);
  const material = new MeshLambertMaterial();
  material.userData['texturas'] = [grao, pedra, marcas];
  return comSol(material, p => {
    p.uniforms['grao'] = { value: grao };
    p.uniforms['pedra'] = { value: pedra };
    p.uniforms['marcas'] = { value: marcas };
    p.vertexShader = p.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float rocha;\nvarying float vRocha;\nvarying vec3 vMundo;\nvarying vec3 vNormalMundo;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRocha = rocha;
        vMundo = (modelMatrix * vec4(position, 1.0)).xyz;
        vNormalMundo = mat3(modelMatrix) * normal;`,
      );
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D grao, pedra, marcas;
        varying float vRocha;
        varying vec3 vMundo;
        varying vec3 vNormalMundo;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 nM = normalize(vNormalMundo);
        float longe = length(vViewPosition);
        vec4 fino = texture2D(grao, vMundo.xz / vec2(2.6, 3.4));
        vec4 largo = texture2D(grao, vMundo.zx / vec2(23.0, 17.0));
        vec4 area = texture2D(grao, vMundo.xz / vec2(210.0, 260.0) + 0.37);
        vec4 solta = texture2D(marcas, vMundo.xz / vec2(10.0, 12.0));
        // Neve granulada em alguns trechos e lisa nos outros; de longe o grão some.
        float granulada = smoothstep(0.42, 0.62, area.b + (largo.b - 0.5) * 0.3);
        float forcaDoGrao = mix(0.12, 0.85, granulada) * (1.0 - 0.65 * smoothstep(6.0, 34.0, longe));
        float deLado = smoothstep(-0.2, 0.2, abs(nM.x) - abs(nM.z));
        float deitada = smoothstep(0.62, 0.86, nM.y);
        vec4 pX = texture2D(pedra, vMundo.zy / vec2(9.0, 13.0));
        vec4 pZ = texture2D(pedra, vMundo.xy / vec2(9.0, 13.0));
        vec4 pY = texture2D(pedra, vMundo.xz / 8.0);
        vec4 veio = mix(mix(pZ, pX, deLado), pY, deitada);
        float rochosa = smoothstep(0.38, 0.62, vRocha + (veio.b - 0.5) * 0.55 + (largo.b - 0.5) * 0.3);
        vec3 neve = vec3(0.985, 0.98, 0.965) * (1.0 + 0.26 * forcaDoGrao * (fino.b - 0.5)) * (0.96 + 0.1 * largo.b);
        // Barro por baixo da neve fina: mancha larga na pista, riscos que escorrem na encosta.
        vec4 risco = texture2D(grao, vec2(vMundo.z / 9.0, vMundo.x / 60.0 + vMundo.y / 34.0));
        float ladeira = smoothstep(0.96, 0.8, nM.y);
        float barro = smoothstep(0.6, 0.78, area.r * 0.5 + largo.r * 0.5) * 0.26;
        barro = max(barro, ladeira * smoothstep(0.5, 0.72, risco.b * 0.6 + area.g * 0.5) * 0.4);
        barro = max(barro, 0.6 * smoothstep(0.12, 0.5, vRocha + (largo.b - 0.5) * 0.5));
        neve = mix(neve, vec3(0.95, 0.68, 0.48), barro);
        vec3 terra = mix(vec3(0.17, 0.12, 0.1), vec3(0.5, 0.37, 0.3), smoothstep(0.12, 0.85, veio.b));
        diffuseColor.rgb = mix(neve, terra, rochosa);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 rugaZ = mix(vec3(pZ.r - 0.5, pZ.g - 0.5, 0.0), vec3(0.0, pX.g - 0.5, pX.r - 0.5), deLado);
        vec3 ruga = mix(rugaZ, vec3(pY.r - 0.5, 0.0, pY.g - 0.5), deitada) * 1.9;
        vec3 grumo = vec3(fino.r - 0.5, 0.0, fino.g - 0.5) * 0.66 * forcaDoGrao + vec3(largo.g - 0.5, 0.0, largo.r - 0.5) * mix(0.1, 0.3, granulada);
        grumo += vec3(solta.r - 0.5, 0.0, solta.g - 0.5) * 0.8 * (1.0 - smoothstep(10.0, 45.0, longe));
        vec3 comRuga = normalize(nM + mix(grumo, ruga, rochosa));
        normal = normalize((viewMatrix * vec4(comRuga, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        // Na sombra só a neve recebe a claridade do céu: pedra e jogador ficam recortados nela.
        totalEmissiveRadiance += vec3(0.017, 0.022, 0.046) * (1.0 - rochosa) * (1.0 - vSol) * (0.4 + 0.6 * nM.y);`,
      );
  });
}

/**
 * Fundo que anda com a câmera: morros redondos de neve perto, serra azul longe. `claro` apaga tudo,
 * `noite` deixa os morros azul-marinho, como no alto da montanha.
 */
export function materialDaCordilheira(): ShaderMaterial {
  const pedra = pintarGrao(512, (u, v) => limitar(fractal(u * 5, v * 5, 7, 15, 5) * 1.6, -1, 1), 5);
  return new ShaderMaterial({
    side: DoubleSide,
    // Cada volta da malha vai do longe para o perto: a ordem do desenho basta, e o cenário de verdade passa sempre na frente.
    depthTest: false,
    depthWrite: false,
    uniforms: {
      pedra: { value: pedra },
      claro: { value: 1 },
      noite: { value: 1 },
      luz: { value: new Vector3(0.8, 0.4, -0.45).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPonto;
      varying vec3 vN;
      void main() {
        vPonto = position;
        vN = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D pedra;
      uniform float claro, noite;
      uniform vec3 luz;
      varying vec3 vPonto;
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        n *= sign(n.y + 0.0001);
        float raio = length(vPonto.xz);
        float serra = smoothstep(1750.0, 2150.0, raio);
        // Três planos, para a mancha não esticar em lado nenhum.
        vec3 peso = pow(abs(n), vec3(3.0));
        peso /= peso.x + peso.y + peso.z;
        vec3 q = vPonto / mix(330.0, 900.0, serra);
        vec4 g = texture2D(pedra, q.zy) * peso.x + texture2D(pedra, q.xz) * peso.y + texture2D(pedra, q.xy) * peso.z;
        q *= 3.7;
        vec4 f = texture2D(pedra, q.zy) * peso.x + texture2D(pedra, q.xz) * peso.y + texture2D(pedra, q.xy) * peso.z;
        vec3 ruga = vec3((g.r - 0.5) * 0.9 + (f.r - 0.5) * 0.6, 0.0, (g.g - 0.5) * 0.9 + (f.g - 0.5) * 0.6);
        vec3 nr = normalize(n + ruga * mix(0.3, 1.0, serra));
        float lado = smoothstep(0.02, 0.75, dot(nr, luz));

        // Serra: neve onde deita, rocha azul onde é íngreme.
        float neve = smoothstep(0.33, 0.62, n.y * 0.8 + (g.b - 0.5) * 0.42 + (f.b - 0.5) * 0.34 - 0.1 + smoothstep(-150.0, 380.0, vPonto.y) * 0.22 - 0.06);
        vec3 rocha = mix(vec3(0.085, 0.15, 0.36), vec3(0.2, 0.32, 0.6), lado);
        vec3 branca = mix(vec3(0.2, 0.32, 0.62), vec3(0.86, 0.92, 1.0), lado);
        vec3 corSerra = mix(rocha, branca, neve);
        corSerra = mix(corSerra, vec3(0.17, 0.28, 0.58), 0.8 * smoothstep(120.0, -260.0, vPonto.y));

        // Morros: neve cinza-azulada, mais azul quanto mais longe.
        vec3 corMorro = mix(vec3(0.13, 0.16, 0.27), vec3(0.78, 0.82, 0.92), lado);
        corMorro = mix(corMorro, vec3(0.16, 0.25, 0.5), smoothstep(500.0, 1900.0, raio) * 0.62);

        vec3 cor = mix(corMorro, corSerra, serra);
        cor = mix(cor, cor * vec3(0.5, 0.5, 0.58), noite);
        gl_FragColor = vec4(cor * claro, 1.0);
      }`,
  });
}

/** Galho de pinheiro visto de cima: do tronco (u = 0) à ponta. */
export function materialDoPinheiro(): MeshLambertMaterial {
  const galho = pintarTextura(256, 128, (u, v) => {
    const lado = Math.abs(v - 0.5) * 2;
    const largura = (0.24 + 0.76 * Math.sin(Math.min(1, u * 1.9 + 0.12) * Math.PI * 0.5)) * (1 - u ** 2.6);
    const pente = (((u * 8.5 - lado * 1.7 + ruido(u * 9, v * 5, 4) * 0.35) % 1) + 1) % 1;
    const agulha = (((u * 44 - lado * 13 + ruido(u * 30, v * 20, 6)) % 1) + 1) % 1;
    const cheio = lado < largura * (0.42 + 0.58 * (1 - pente)) && (agulha < 0.72 || lado < 0.1);
    const haste = lado < 0.05 && u < 0.9;
    const g = 0.62 + 0.5 * ruido(u * 24, v * 14, 8) + 0.35 * u;
    if (haste && !cheio) return [0.2, 0.15, 0.1, 1];
    return [0.13 * g, 0.27 * g, 0.2 * g, cheio && u < 0.985 ? 1 : 0];
  });
  return comSol(new MeshLambertMaterial({ map: galho, alphaTest: 0.38, side: DoubleSide }), p => {
    // Galho colado na câmera some em pontinhos, para nunca tampar o jogador.
    p.fragmentShader = p.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `#include <alphatest_fragment>
      float grade = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
      if (smoothstep(3.4, 7.0, length(vViewPosition)) < grade) discard;`,
    );
  });
}

/** Os flocos param na boca do túnel: `z` maior que `ate` é debaixo do teto. */
export function pararFlocos(material: ShaderMaterial, ate: number): void {
  material.vertexShader = material.vertexShader.replace('gl_PointSize = clamp(', `vAlfa *= step(p.z, ${ate.toFixed(1)});\n            gl_PointSize = clamp(`);
}

export const materialLiso = (cor: string) => comSol(new MeshLambertMaterial({ color: cor }));
