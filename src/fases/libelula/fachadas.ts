import { type DataTexture, type IUniform, MeshLambertMaterial, MeshPhongMaterial, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import type { Estilo } from './percurso';

/** À frente, alto e à esquerda de quem voa: as asas acendem contra a luz e os vidros devolvem o sol. */
export const SOL = new Vector3(0.62, 0.86, 0.42).normalize();

type Cor = readonly [number, number, number];
type Pintura = (u: number, v: number) => readonly [number, number, number, number];

const acaso = (i: number, j: number, k = 0) => {
  const n = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const mescla = (a: Cor, b: Cor, t: number): [number, number, number] => [misturar(a[0], b[0], t), misturar(a[1], b[1], t), misturar(a[2], b[2], t)];
const vezes = (c: Cor, k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];

/** Quantas janelas cabem numa volta da textura, em largura e altura. */
const CELULAS = 8;

/** Caixilho em volta de um vidro. `x` e `y` vão de 0 a 1 dentro da célula. */
const borda = (x: number, y: number, bx: number, by: number) =>
  Math.min(degrau(0, 0.03, Math.min(x, 1 - x) - bx), degrau(0, 0.03, Math.min(y, 1 - y) - by));

function celula(u: number, v: number, nx = CELULAS, ny = CELULAS) {
  const [a, b] = [u * nx, v * ny];
  const [i, j] = [Math.floor(a), Math.floor(b)];
  return { x: a - i, y: b - j, i, j };
}

/** Vidro com persiana baixada pela metade, sala acesa ou escura: cada janela é uma. */
function vidro(base: Cor, i: number, j: number, y: number, varia: number): [number, number, number] {
  const sorte = acaso(i, j, 3);
  const tom = 1 + (acaso(i, j) - 0.5) * varia;
  const cor = vezes(base, tom * (0.86 + 0.28 * y));
  const cortina = 1 - acaso(i, j, 5) * 0.75;
  return sorte > 0.72 && y > cortina ? mescla(cor, [0.74, 0.76, 0.84], 0.55) : cor;
}

const PINTURAS: Record<Estilo, Pintura> = {
  /** Cortina de vidro azul-violeta com fios claros. */
  vidro(u, v) {
    const { x, y, i, j } = celula(u, v);
    const dentro = borda(x, y, 0.025, 0.03);
    const faixa = j % 4 === 0 && y < 0.34 ? 1 : 0;
    const cor = vidro([0.48, 0.55, 0.78], i, j, y, 0.3);
    return [...mescla([0.78, 0.82, 0.97], mescla(cor, [0.3, 0.35, 0.58], faixa), dentro), misturar(0.12, faixa ? 0.4 : 0.85, dentro)];
  },
  /** Aletas brancas deitadas, cada uma com luz em cima e sombra funda embaixo. */
  faixas(u, v) {
    const { y, j } = celula(u, v, 1, 12);
    const onda = ruido(u * 10, j * 3.1, 4, 10) * 0.05;
    const luz = y < 0.2 ? misturar(0.5, 0.62, y * 5) : misturar(0.84, 1.04, degrau(0.2, 0.92, y + onda));
    return [luz * 0.965, luz * 0.97, Math.min(1, luz * 1.03 + 0.04), 0.05];
  },
  /** Concreto lilás com janelas aos pares. */
  furos(u, v) {
    const { x, y, i, j } = celula(u, v);
    const par = Math.min(borda(x, y, 0.1, 0.2), degrau(0.02, 0.05, Math.abs(x - 0.5)));
    const parede = 0.94 + ruido(u * 32, v * 32, 9, 32) * 0.05 + (y < 0.2 ? 0.1 : 0) - (y > 0.8 && y < 0.86 ? 0.22 : 0);
    const cor = vidro([0.34, 0.4, 0.58], i * 2 + (x > 0.5 ? 1 : 0), j, y, 0.6);
    return [...mescla(vezes([0.86, 0.86, 0.95], parede), cor, par), 0.75 * par];
  },
  /** Faixas de vidro azul vivo entre lajes escuras, para as torres redondas. */
  persianas(u, v) {
    const { x, y, i, j } = celula(u, v, 16, 8);
    const laje = degrau(0.26, 0.2, y);
    const fio = degrau(0.05, 0.02, Math.min(x, 1 - x));
    const cor = mescla(vidro([0.36, 0.58, 1], i, j, y, 0.2), [0.2, 0.34, 0.7], fio * 0.6);
    const claro = y > 0.9 ? 1.25 : 1;
    return [...mescla(vezes(cor, claro), [0.17, 0.22, 0.44], laje), misturar(0.9, 0.25, laje)];
  },
  /** Reboco rosado com janelas de moldura clara. */
  rosa(u, v) {
    const { x, y, i, j } = celula(u, v);
    const moldura = borda(x, y, 0.2, 0.17);
    const dentro = Math.min(borda(x, y, 0.26, 0.23), degrau(0.012, 0.03, Math.abs(y - 0.55)));
    const parede = 0.95 + ruido(u * 24, v * 24, 11, 24) * 0.06 - (y > 0.93 ? 0.13 : 0);
    const cor = vidro([0.4, 0.5, 0.66], i, j, y, 0.6);
    return [...mescla(mescla(vezes([0.86, 0.57, 0.64], parede), [0.95, 0.9, 0.9], moldura), cor, dentro), 0.7 * dentro];
  },
  /** Vidro verde-mar em quadrados miúdos. */
  verde(u, v) {
    const { x, y, i, j } = celula(u, v, 16, 16);
    const dentro = borda(x, y, 0.07, 0.07);
    const cor = vidro([0.24, 0.58, 0.66], i, j, y, 0.25);
    return [...mescla([0.5, 0.84, 0.86], cor, dentro), misturar(0.1, 0.7, dentro)];
  },
  /** Pedra castanha com janelas verde-água. */
  marrom(u, v) {
    const { x, y, i, j } = celula(u, v);
    const dentro = Math.min(borda(x, y, 0.15, 0.19), degrau(0.012, 0.03, Math.abs(x - 0.5)));
    const parede = 0.92 + ruido(u * 28, v * 28, 13, 28) * 0.08 + (x < 0.05 || x > 0.95 ? 0.14 : 0) - (y < 0.05 ? 0.2 : 0);
    const cor = vidro([0.36, 0.56, 0.58], i, j, y, 0.5);
    return [...mescla(vezes([0.66, 0.6, 0.6], parede), cor, dentro), 0.7 * dentro];
  },
  /** Torre clara com fileiras de janelas em pé. */
  branca(u, v) {
    const { x, y, i, j } = celula(u, v, 16, 8);
    const vao = i % 4 === 3 ? 0 : Math.min(borda(x, y, 0.16, 0.2), 1);
    const parede = 0.95 + ruido(u * 20, v * 20, 17, 20) * 0.04 - (y > 0.94 ? 0.16 : 0) - (i % 4 === 3 && Math.abs(x - 0.5) < 0.06 ? 0.2 : 0);
    const cor = vidro([0.24, 0.28, 0.38], i, j, y, 0.7);
    return [...mescla(vezes([0.97, 0.97, 0.93], parede), cor, vao), 0.6 * vao];
  },
  /** Vidro largo entre colunas de tijolo claro. */
  terracota(u, v) {
    const { x, y, i, j } = celula(u, v, 8, 8);
    const coluna = degrau(0.1, 0.07, Math.min(x, 1 - x));
    const viga = degrau(0.2, 0.17, y);
    const cor = vidro([0.48, 0.55, 0.72], i, j, y, 0.45);
    const fio = degrau(0.02, 0.008, Math.abs(x - 0.5));
    const barro: Cor = [0.83, 0.56, 0.43];
    return [...mescla(mescla(cor, [0.7, 0.62, 0.62], Math.max(viga * 0.85, fio * 0.6)), vezes(barro, 0.96 + ruido(u * 40, v * 10, 19, 40) * 0.08), coluna), misturar(0.75, 0, Math.max(coluna, viga))];
  },
  /** Placas azul-escuras com janelas quadradas claras. */
  noite(u, v) {
    const { x, y, i, j } = celula(u, v);
    const dentro = borda(x, y, 0.17, 0.2);
    const junta = degrau(0.03, 0.012, Math.min(x, 1 - x, y, 1 - y));
    const cor = vidro([0.66, 0.73, 0.9], i, j, y, 0.5);
    return [...mescla(vezes([0.52, 0.55, 0.7], 1 - junta * 0.45), cor, dentro), misturar(0.28, 0.6, dentro)];
  },
  /** Concreto claro, para telhados, pilares e lajes. */
  liso(u, v) {
    const { x, y } = celula(u, v, 4, 4);
    const junta = degrau(0.012, 0.004, Math.min(x, 1 - x, y, 1 - y));
    const k = 0.95 + fractal(u * 8, v * 8, 4, 23, 8) * 0.11 - junta * 0.14;
    return [k * 0.97, k * 0.97, k, 0.06];
  },
};

/** O que o vidro e o metal refletem: céu, nuvens e a silhueta dos prédios em volta. */
export function pintarPanorama(): DataTexture {
  const predios = Array.from({ length: 64 }, (_, i) => 0.44 + acaso(i, 1) * 0.17 + (acaso(i, 2) > 0.8 ? 0.09 : 0));
  return pintarTextura(1024, 512, (u, v) => {
    const alto = limitar((v - 0.5) * 2, 0, 1);
    const n = fractal(u * 9 + ruido(u * 9, v * 9, 6, 9) * 0.4, v * 13, 5, 41, 9);
    const nuvem = degrau(0.02, 0.4, n + 0.08) * (1 - alto * 0.4);
    const ceu = mescla(mescla([0.62, 0.74, 1], [0.2, 0.33, 0.86], alto ** 0.7), [1, 1, 1], nuvem * 0.92);
    const i = Math.floor(u * 64);
    if (v > predios[i]!) return ceu;
    const [x, y] = [u * 64 - i, v * 90 - Math.floor(v * 90)];
    const janela = (x * 5) % 1 > 0.35 && y > 0.4 ? 0.12 + acaso(Math.floor(u * 320), Math.floor(v * 90)) * 0.2 : 0;
    const tom = 0.2 + acaso(i, 4) * 0.22 + janela;
    const chao = degrau(0.2, 0.44, v);
    return [tom * 0.72 * chao + 0.08, tom * 0.84 * chao + 0.1, tom * 1.3 * chao + 0.18];
  });
}

/** Conta do reflexo falso: a direção refletida lê o panorama. `lod` borra. */
const REFLEXO = /* glsl */ `
  uniform sampler2D panorama;
  uniform vec3 direcaoDoSol;
  vec3 refletir(vec3 r, float lod) {
    vec2 onde = vec2(atan(r.x, r.z) / 6.2831853, 0.5 + asin(clamp(r.y, -1.0, 1.0)) / 3.14159265);
    vec3 cor = textureLod(panorama, onde, lod).rgb;
    float sol = max(dot(r, direcaoDoSol), 0.0);
    return cor + vec3(1.0, 0.95, 0.84) * (pow(sol, 260.0) * 2.2 + pow(sol, 22.0) * 0.4);
  }`;

type Programa = WebGLProgramParametersWithUniforms;
type Refletor = MeshLambertMaterial | MeshPhongMaterial;

export function comReflexo<T extends Refletor>(material: T, panorama: DataTexture, chave: string, mudar: (p: Programa) => void): T {
  material.userData['texturas'] = [...((material.userData['texturas'] as unknown[]) ?? []), panorama];
  material.onBeforeCompile = p => {
    p.uniforms['panorama'] = { value: panorama };
    p.uniforms['direcaoDoSol'] = { value: SOL } satisfies IUniform<Vector3>;
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;\nvarying vec3 vNormalDoMundo;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Em peça repetida, o lugar de cada uma também entra na conta.
        #ifdef USE_INSTANCING
          vMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vNormalDoMundo = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
        #else
          vMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vNormalDoMundo = mat3(modelMatrix) * objectNormal;
        #endif`,
      );
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vMundo;\nvarying vec3 vNormalDoMundo;\n${REFLEXO}`);
    mudar(p);
  };
  material.customProgramCacheKey = () => `libelula-${chave}`;
  return material;
}

/** Fachada: a transparência da textura diz onde é vidro, e cada vidro reflete um pouco torto. */
export function materialDaFachada(estilo: Estilo, panorama: DataTexture): MeshLambertMaterial {
  const mapa = pintarTextura(512, 512, PINTURAS[estilo]);
  return comReflexo(new MeshLambertMaterial({ map: mapa, vertexColors: true }), panorama, 'fachada', p => {
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec4 pintado = texture2D(map, vMapUv);
        float vidro = pintado.a;
        // Manchas de chuva e desbotado, em escala bem maior que a janela.
        float mancha = sin(vMundo.x * 0.071 + vMundo.y * 0.031) * sin(vMundo.z * 0.063 - vMundo.y * 0.047);
        diffuseColor.rgb *= pintado.rgb * (1.13 + 0.08 * mancha);`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 olhar = normalize(vMundo - cameraPosition);
        vec3 nM = normalize(vNormalDoMundo);
        vec2 pedaco = floor(vMapUv * ${CELULAS.toFixed(1)});
        vec2 torto = fract(sin(vec2(dot(pedaco, vec2(12.99, 78.23)), dot(pedaco, vec2(39.35, 11.14)))) * 43758.55) - 0.5;
        vec3 nV = normalize(nM + vec3(torto.x * nM.z, torto.y, -torto.x * nM.x) * 0.055);
        vec3 r = reflect(olhar, nV);
        // Prédio em volta não está no infinito: o reflexo corre com a posição.
        r = normalize(r + vec3(sin(vMundo.z * 0.021), 0.35 * sin(vMundo.y * 0.017 + vMundo.x * 0.01), sin(vMundo.x * 0.023)) * 0.16);
        float rasante = pow(1.0 - clamp(-dot(olhar, nV), 0.0, 1.0), 3.0);
        vec3 espelho = refletir(r, 1.2) * mix(vec3(0.8, 0.86, 1.02), vec3(1.0), rasante);
        outgoingLight = mix(outgoingLight, espelho, vidro * (0.3 + 0.55 * rasante));
        // Vista do alto, a cidade se perde na claridade.
        outgoingLight = mix(outgoingLight, vec3(0.55, 0.7, 1.0), 0.86 * smoothstep(110.0, 300.0, cameraPosition.y - vMundo.y));
        #include <opaque_fragment>`,
      );
  });
}

/** Aço pintado das estruturas. A cor vem nos vértices. */
export const materialDoAco = () => new MeshPhongMaterial({ vertexColors: true, shininess: 34, specular: '#5a6078' });
