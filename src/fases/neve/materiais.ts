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
import { fractal, ruido } from '../../motor/sorteio';

/** À frente e à esquerda de quem desce, baixo: a neve mostra o grão e o jogador fica contra a luz. */
export const SOL = new Vector3(0.5, 0.56, 0.86).normalize();
/** Depois do penhasco a luz vem de trás, para o vale aparecer. */
export const SOL_DO_VALE = new Vector3(0.62, 0.72, -0.5).normalize();

/**
 * O sol da cena tem a força do ponto onde o jogador está. O cenário traz a sua própria sombra
 * em `sol`, por vértice, e desfaz aqui a parte do jogador.
 */
export const desfazer: IUniform<number> = { value: 1 };

const SOL_POR_PONTO = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$& directLight.color *= vSol * desfazer;',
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

/** Neve granulada e rocha no mesmo material, para terreno, pedras e arcos. `rocha` vai por vértice. */
export function materialDaMontanha(): MeshLambertMaterial {
  const grao = pintarGrao(
    512,
    (u, v) => fractal(u * 36, v * 36, 4, 3, 36) + ruido(u * 8 + ruido(u * 8, v * 8, 4, 8), v * 16, 5, 8) * 0.25,
    3.6,
  );
  const pedra = pintarGrao(256, (u, v) => limitar(fractal(u * 6, v * 6, 5, 15, 6) * 1.7, -1, 1), 2.4);
  const material = new MeshLambertMaterial();
  material.userData['texturas'] = [grao, pedra];
  return comSol(material, p => {
    p.uniforms['grao'] = { value: grao };
    p.uniforms['pedra'] = { value: pedra };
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
        uniform sampler2D grao, pedra;
        varying float vRocha;
        varying vec3 vMundo;
        varying vec3 vNormalMundo;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 nM = normalize(vNormalMundo);
        vec4 fino = texture2D(grao, vMundo.xz / vec2(2.6, 3.4));
        vec4 largo = texture2D(grao, vMundo.zx / vec2(23.0, 17.0));
        float deLado = smoothstep(-0.2, 0.2, abs(nM.x) - abs(nM.z));
        float deitada = smoothstep(0.62, 0.86, nM.y);
        vec4 pX = texture2D(pedra, vMundo.zy / vec2(9.0, 13.0));
        vec4 pZ = texture2D(pedra, vMundo.xy / vec2(9.0, 13.0));
        vec4 pY = texture2D(pedra, vMundo.xz / 8.0);
        vec4 veio = mix(mix(pZ, pX, deLado), pY, deitada);
        float rochosa = smoothstep(0.38, 0.62, vRocha + (veio.b - 0.5) * 0.55 + (largo.b - 0.5) * 0.3);
        vec3 neve = vec3(0.975, 0.975, 0.965) * (0.9 + 0.24 * fino.b) * (0.94 + 0.14 * largo.b);
        // Barro que aparece por baixo da neve fina da encosta.
        neve = mix(neve, vec3(0.93, 0.66, 0.46), 0.6 * smoothstep(0.12, 0.5, vRocha + (largo.b - 0.5) * 0.5));
        vec3 terra = mix(vec3(0.19, 0.13, 0.11), vec3(0.5, 0.37, 0.3), smoothstep(0.15, 0.95, veio.b));
        diffuseColor.rgb = mix(neve, terra, rochosa);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 rugaZ = mix(vec3(pZ.r - 0.5, pZ.g - 0.5, 0.0), vec3(0.0, pX.g - 0.5, pX.r - 0.5), deLado);
        vec3 ruga = mix(rugaZ, vec3(pY.r - 0.5, 0.0, pY.g - 0.5), deitada) * 1.9;
        vec3 grumo = vec3(fino.r - 0.5, 0.0, fino.g - 0.5) * 0.62 + vec3(largo.g - 0.5, 0.0, largo.r - 0.5) * 0.35;
        vec3 comRuga = normalize(nM + mix(grumo, ruga, rochosa));
        normal = normalize((viewMatrix * vec4(comRuga, 0.0)).xyz);`,
      );
  });
}

/** Picos do fundo: rocha azul em sombra e placas de neve acesas de um lado. `claro` apaga tudo. */
export function materialDaCordilheira(): ShaderMaterial {
  const pedra = pintarGrao(512, (u, v) => limitar(fractal(u * 5, v * 5, 7, 15, 5) * 1.6, -1, 1), 5);
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { pedra: { value: pedra }, claro: { value: 1 }, luz: { value: new Vector3(0.8, 0.4, -0.45).normalize() } },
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
      uniform float claro;
      uniform vec3 luz;
      varying vec3 vPonto;
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        n *= sign(n.y + 0.0001);
        float volta = atan(vPonto.x, vPonto.z) * 3.0;
        // Lida de frente, para a mancha não esticar na parede do pico.
        vec4 g = texture2D(pedra, vec2(volta, vPonto.y / 1150.0));
        vec4 f = texture2D(pedra, vec2(volta * 3.0, vPonto.y / 380.0));
        vec3 nr = normalize(n + vec3((g.r - 0.5) * 1.5 + (f.r - 0.5) * 0.7, (g.g - 0.5) * 0.9 + (f.g - 0.5) * 0.5, 0.0));
        float lado = smoothstep(0.05, 0.6, dot(nr, luz));
        float alto = smoothstep(-420.0, 420.0, vPonto.y);
        float neve = smoothstep(0.36, 0.52, g.b * 0.6 + f.b * 0.22 + n.y * 0.35 + alto * 0.28 - 0.32);
        vec3 rocha = mix(vec3(0.075, 0.13, 0.33), vec3(0.2, 0.31, 0.6), lado);
        vec3 branca = mix(vec3(0.2, 0.31, 0.63), vec3(0.84, 0.9, 1.0), lado);
        vec3 cor = mix(rocha, branca, neve);
        cor = mix(cor, vec3(0.2, 0.3, 0.6), 0.75 * smoothstep(40.0, -520.0, vPonto.y));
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

export const materialLiso = (cor: string) => comSol(new MeshLambertMaterial({ color: cor }));
