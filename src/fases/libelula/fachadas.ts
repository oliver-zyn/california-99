import { type DataTexture, type IUniform, MeshLambertMaterial, MeshPhongMaterial, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import type { Estilo } from './percurso';
import { CONTA_DA_SOMBRA, type SombraDaCidade } from './sombra';

/** À frente, alto e à esquerda de quem voa: as asas acendem contra a luz e os vidros devolvem o sol. */
export const SOL = new Vector3(0.44, 0.9, 0.38).normalize();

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
  /** Cortina de vidro ardósia: placas altas e fios claros bem finos. */
  vidro(u, v) {
    const { x, y, i, j } = celula(u, v, 8, 4);
    const dentro = borda(x, y, 0.012, 0.007);
    const cor = vidro([0.25, 0.35, 0.56], i, j, y, 0.35);
    return [...mescla([0.6, 0.66, 0.86], mescla(cor, [0.17, 0.23, 0.38], degrau(0.16, 0.14, y)), dentro), misturar(0.15, 0.95, dentro)];
  },
  /** Aletas brancas deitadas, finas, cada uma com luz em cima e fresta preta embaixo. */
  faixas(u, v) {
    const { y, j } = celula(u, v, 1, 14);
    const onda = ruido(u * 10, j * 3.1, 4, 10) * 0.05;
    const luz = y < 0.32 ? misturar(0.1, 0.26, y * 3) : misturar(0.8, 1.06, degrau(0.3, 0.9, y + onda));
    return [luz * 0.97, luz * 0.97, Math.min(1, luz * 1.02 + 0.03), y < 0.3 ? 0.35 : 0.03];
  },
  /** Concreto claro com seteiras estreitas e fundas. */
  furos(u, v) {
    const { x, y, i, j } = celula(u, v, 14, 8);
    const vao = borda(x, y, 0.29, 0.17);
    const beira = borda(x, y, 0.23, 0.13);
    const parede = 0.95 + ruido(u * 32, v * 32, 9, 32) * 0.05 - (y > 0.95 ? 0.2 : 0);
    const cor = vidro([0.13, 0.17, 0.3], i, j, y, 0.7);
    return [...mescla(vezes([0.9, 0.9, 0.95], parede * misturar(1, 0.72, beira)), cor, vao), 0.7 * vao];
  },
  /** Vidro azul vivo cortado por uma faixa preta fina em cada andar, para as torres redondas. */
  persianas(u, v) {
    const { x, y, i, j } = celula(u, v, 12, 8);
    const laje = degrau(0.2, 0.15, y);
    const fio = degrau(0.03, 0.01, Math.min(x, 1 - x));
    const cor = mescla(vidro([0.13, 0.36, 0.92], i, j, y, 0.16), [0.06, 0.16, 0.5], fio * 0.7);
    return [...mescla(vezes(cor, y > 0.93 ? 1.3 : 1), [0.03, 0.045, 0.13], laje), misturar(1, 0.3, laje)];
  },
  /** Tijolo rosado com janelas pequenas de moldura creme. */
  rosa(u, v) {
    const { x, y, i, j } = celula(u, v);
    const moldura = borda(x, y, 0.22, 0.16);
    const dentro = Math.min(borda(x, y, 0.28, 0.22), degrau(0.012, 0.03, Math.abs(y - 0.55)));
    const fiada = Math.abs(((v * 96) % 1) - 0.5) > 0.42 ? 0.07 : 0;
    const parede = 0.95 + ruido(u * 24, v * 24, 11, 24) * 0.08 - fiada;
    const cor = vidro([0.16, 0.24, 0.4], i, j, y, 0.7);
    return [...mescla(mescla(vezes([0.8, 0.42, 0.5], parede), [0.96, 0.88, 0.84], moldura), cor, dentro), 0.75 * dentro];
  },
  /** Vidro verde-mar em quadrados miúdos. */
  verde(u, v) {
    const { x, y, i, j } = celula(u, v, 16, 16);
    const dentro = borda(x, y, 0.045, 0.045);
    const cor = vidro([0.04, 0.34, 0.42], i, j, y, 0.35);
    return [...mescla([0.45, 0.82, 0.84], cor, dentro), misturar(0.1, 0.8, dentro)];
  },
  /** Pedra bege com vãos largos de vidro verde-água. */
  marrom(u, v) {
    const { x, y, i, j } = celula(u, v, 5, 8);
    const dentro = Math.min(borda(x, y, 0.13, 0.2), degrau(0.008, 0.018, Math.abs(x - 0.38)));
    const parede = 0.92 + ruido(u * 28, v * 28, 13, 28) * 0.1 - (y < 0.05 ? 0.24 : 0) - (y > 0.8 && y < 0.86 && x > 0.12 && x < 0.88 ? 0.3 : 0);
    const cor = vidro([0.16, 0.4, 0.42], i, j, y, 0.6);
    return [...mescla(vezes([0.64, 0.56, 0.47], parede), cor, dentro), 0.7 * dentro];
  },
  /** Torre clara com fileiras de janelas pretas em pé. */
  branca(u, v) {
    const { x, y, i, j } = celula(u, v, 16, 8);
    const vao = i % 4 === 3 ? 0 : Math.min(borda(x, y, 0.14, 0.2), 1);
    const parede = 0.98 + ruido(u * 20, v * 20, 17, 20) * 0.04 - (y > 0.94 ? 0.2 : 0) - (i % 4 === 3 && Math.abs(x - 0.5) < 0.08 ? 0.35 : 0);
    const cor = vidro([0.09, 0.11, 0.18], i, j, y, 0.8);
    return [...mescla(vezes([1, 0.99, 0.93], parede), cor, vao), 0.6 * vao];
  },
  /** Pilares claros de cima a baixo, com vidro preto no fundo do vão. */
  pilares(u, v) {
    const { x, y, i, j } = celula(u, v, 10, 8);
    const pilar = degrau(0.36, 0.33, Math.min(x, 1 - x) * 1.6);
    const quina = degrau(0.05, 0.02, Math.abs(Math.min(x, 1 - x) * 1.6 - 0.36));
    const cor = mescla(vidro([0.14, 0.20, 0.36], i, j, y, 0.5), [0.26, 0.31, 0.44], degrau(0.2, 0.17, y));
    return [...mescla(cor, vezes([0.86, 0.87, 0.95], 1 - quina * 0.5 + ruido(u * 40, v * 6, 19, 40) * 0.06), pilar), 0.85 * (1 - pilar)];
  },
  /** Parede azul-escura com uma fita de janela corrida por andar. */
  noite(u, v) {
    const { x, y, i, j } = celula(u, v, 10, 8);
    const fita = Math.min(degrau(0.3, 0.33, y), degrau(0.8, 0.77, y));
    const fio = degrau(0.05, 0.03, Math.min(x, 1 - x));
    const cor = mescla(vidro([0.46, 0.55, 0.78], i, j, y, 0.7), [0.24, 0.30, 0.44], fio);
    return [...mescla(vezes([0.33, 0.40, 0.56], 0.95 + ruido(u * 30, v * 30, 23, 30) * 0.1), cor, fita), misturar(0.2, 0.8, fita)];
  },
  /** Vidro fumê quase preto, com fios que mal se veem. */
  preto(u, v) {
    const { x, y, i, j } = celula(u, v, 6, 8);
    const dentro = borda(x, y, 0.015, 0.03);
    return [...mescla([0.24, 0.28, 0.38], vidro([0.085, 0.11, 0.18], i, j, y, 0.6), dentro), misturar(0.2, 0.8, dentro)];
  },
  /** Concreto claro, para telhados, pilares e lajes. */
  liso(u, v) {
    const { x, y } = celula(u, v, 4, 4);
    const junta = degrau(0.012, 0.004, Math.min(x, 1 - x, y, 1 - y));
    const k = 0.95 + fractal(u * 8, v * 8, 4, 23, 8) * 0.11 - junta * 0.14;
    return [k * 0.97, k * 0.97, k, 0.04];
  },
};

/** O que o vidro e o metal refletem: céu, nuvens e a silhueta dos prédios em volta. */
export function pintarPanorama(): DataTexture {
  const predios = Array.from({ length: 48 }, (_, i) => 0.46 + acaso(i, 1) * 0.2 + (acaso(i, 2) > 0.75 ? 0.12 : 0));
  return pintarTextura(1024, 512, (u, v) => {
    const alto = limitar((v - 0.5) * 2, 0, 1);
    const n = fractal(u * 9 + ruido(u * 9, v * 9, 6, 9) * 0.4, v * 13, 5, 41, 9);
    const nuvem = degrau(0.05, 0.34, n + 0.06) * (1 - alto * 0.4);
    const ceu = mescla(mescla([0.72, 0.84, 1], [0.1, 0.2, 0.66], alto ** 0.6), [1, 1, 1], nuvem * 0.95);
    const i = Math.floor(u * 48);
    if (v > predios[i]!) return ceu;
    // Um prédio aceso para cada três na sombra: é o contraste do metal.
    const aceso = acaso(i, 4) > 0.7 ? 0.75 : 0.1;
    const y = v * 90 - Math.floor(v * 90);
    const tom = aceso * (y > 0.35 ? 1 : 0.72) + acaso(i, 7) * 0.06;
    const chao = degrau(0.24, 0.5, v);
    return [tom * 0.86 * chao + 0.012, tom * 0.92 * chao + 0.02, tom * 1.04 * chao + 0.06];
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

/** Luz da cidade: quanto a sombra dos prédios deixa passar e a claridade que sobra embaixo, entre as paredes. */
export function comSombraDaCidade(p: Programa, sombra: SombraDaCidade): void {
  p.uniforms['sombraDaCidade'] = { value: sombra.textura };
  p.uniforms['molduraDaSombra'] = { value: sombra.moldura };
  p.fragmentShader = p.fragmentShader.replace('void main() {', `${CONTA_DA_SOMBRA}\nvoid main() {`);
}

/** Cor de quem olha a cidade do alto ou de muito longe. */
const AO_LONGE = 'vec3(0.53, 0.70, 0.97)';

/** Fachada: a transparência da textura diz onde é vidro, e cada vidro reflete um pouco torto. */
export function materialDaFachada(estilo: Estilo, panorama: DataTexture, sombra: SombraDaCidade): MeshLambertMaterial {
  const mapa = pintarTextura(512, 512, PINTURAS[estilo]);
  const material = new MeshLambertMaterial({ map: mapa, vertexColors: true });
  material.userData['texturas'] = [sombra.textura];
  // Nas torres redondas o vidro é um cano de metal: em vez de cada janela torta, faixas de luz em pé.
  const cano = estilo === 'persianas';
  return comReflexo(material, panorama, cano ? 'cano' : 'fachada', p => {
    comSombraDaCidade(p, sombra);
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec4 pintado = texture2D(map, vMapUv);
        float vidro = pintado.a;
        // Manchas de chuva e desbotado, em escala bem maior que a janela.
        float mancha = sin(vMundo.x * 0.071 + vMundo.y * 0.031) * sin(vMundo.z * 0.063 - vMundo.y * 0.047);
        diffuseColor.rgb *= pintado.rgb * (1.0 + 0.08 * mancha);`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 olhar = normalize(vMundo - cameraPosition);
        vec3 nM = normalize(vNormalDoMundo);
        float claro = solNaCidade(vMundo, nM);
        // Na sombra a parede só recebe o azul do céu, e cada vez menos perto da rua. A virada para a câmera do jogo é a mais escura.
        float fundo = 0.6 + 0.4 * smoothstep(0.0, 95.0, vMundo.y);
        float virada = 0.96 + 0.3 * nM.x - 0.12 * nM.z + 0.1 * nM.y;
        vec3 naSombra = diffuseColor.rgb * vec3(1.0, 1.05, 1.16) * fundo * virada;
        outgoingLight = reflectedLight.directDiffuse * claro * mix(2.15, 0.8, clamp(nM.y, 0.0, 1.0)) + naSombra;
        vec2 pedaco = floor(vMapUv * ${CELULAS.toFixed(1)});
        vec2 torto = fract(sin(vec2(dot(pedaco, vec2(12.99, 78.23)), dot(pedaco, vec2(39.35, 11.14)))) * 43758.55) - 0.5;
        vec3 nV = normalize(nM + vec3(torto.x * nM.z, torto.y, -torto.x * nM.x) * ${cano ? '0.006' : '0.028'});
        vec3 r = reflect(olhar, nV);
        // Prédio em volta não está no infinito: o reflexo corre com a posição.
        r = normalize(r + vec3(sin(vMundo.z * 0.021), 0.5 * sin(vMundo.y * 0.017 + vMundo.x * 0.01), sin(vMundo.x * 0.023)) * 0.2);
        float rasante = pow(1.0 - clamp(-dot(olhar, nV), 0.0, 1.0), 3.0);
        // Vidro no sol espelha o céu; na sombra, o que está em volta também está escuro.
        vec3 espelho = refletir(r, 1.6) * mix(0.82, 1.0, claro);
        outgoingLight = mix(outgoingLight, espelho * mix(diffuseColor.rgb * 1.7 + 0.1, vec3(1.0), 0.35 + 0.65 * rasante), vidro * (0.42 + 0.5 * rasante));
${cano ? /* glsl */ `
        float volta = atan(r.x, r.z);
        vec3 longeDaLuz = abs(mod(vec3(volta) - vec3(1.0, -1.75, 2.9) + 3.14159265, 6.2831853) - 3.14159265) / vec3(0.42, 0.3, 0.16);
        float faixa = dot(exp(-longeDaLuz * longeDaLuz), vec3(1.0, 0.75, 0.6)) * mix(0.5, 1.0, claro) * fundo;
        outgoingLight = outgoingLight * mix(0.45, 1.0, clamp(-dot(olhar, nM) * 1.4, 0.0, 1.0)) + mix(vec3(0.42, 0.62, 1.0), vec3(1.0), faixa) * faixa * (0.12 + 0.85 * vidro) * 0.8;` : ''}
        float longe = max(0.8 * smoothstep(110.0, 300.0, cameraPosition.y - vMundo.y), 0.66 * smoothstep(60.0, 620.0, distance(cameraPosition, vMundo)));
        outgoingLight = mix(outgoingLight, ${AO_LONGE}, longe);
        #include <opaque_fragment>`,
      );
  });
}

/** Aço pintado das estruturas. A cor vem nos vértices. */
export function materialDoAco(sombra: SombraDaCidade): MeshPhongMaterial {
  const material = new MeshPhongMaterial({ vertexColors: true, shininess: 34, specular: '#5a6078' });
  material.userData['texturas'] = [sombra.textura];
  material.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo;');
    comSombraDaCidade(p, sombra);
    p.fragmentShader = p.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float claro = solNaCidade(vMundo, vec3(0.0));
      outgoingLight = (reflectedLight.directDiffuse * 1.2 + reflectedLight.directSpecular) * mix(0.12, 1.0, claro) + reflectedLight.indirectDiffuse
        // Tinta viva: de dentro da sombra e contra o sol, verde e laranja ainda são verde e laranja.
        + diffuseColor.rgb * 0.42;
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'libelula-aco';
  return material;
}
