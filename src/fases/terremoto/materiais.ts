import {
  type IUniform,
  MeshPhongMaterial,
  type MeshPhongMaterialParameters,
  RepeatWrapping,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { degrau, limitar } from '../../motor/contas';
import { texturaDeNuvens } from '../../motor/efeitos/ceu';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';
import { ONDA, onda } from './onda';

/** Do chão para o sol: por trás e à direita de quem corre na primeira rua. */
export const SOL = new Vector3(-0.5, 0.74, -0.45).normalize();
export const CEU = { topo: '#3f62c8', horizonte: '#d3dcf6' };
export const NEBLINA = '#b3bde0';

const semNorma = Math.hypot(SOL.x, SOL.z);
const [ladoX, ladoZ] = [SOL.z / semNorma, -SOL.x / semNorma];
/**
 * Sombra dos prédios no chão, de 0 a 1: faixas largas na direção do sol, com beira dura. Os prédios
 * não projetam sombra de verdade, porque aí a rua inteira ficaria no escuro.
 */
export function naSombra(x: number, z: number): number {
  const q = x * ladoX + z * ladoZ;
  return degrau(-0.1, 0.02, Math.sin(q * 0.105) + 0.6 * Math.sin(q * 0.043 + 1.9) - 0.16);
}
export const SOMBRA = /* glsl */ `
  float naSombra(vec2 p) {
    float q = dot(p, vec2(${ladoX.toFixed(5)}, ${ladoZ.toFixed(5)}));
    return smoothstep(-0.1, 0.02, sin(q * 0.105) + 0.6 * sin(q * 0.043 + 1.9) - 0.16);
  }`;

/** No robô não há navegador nem imagem: uma textura de um ponto serve. */
export const semTela = typeof document === 'undefined';
const lado = (n: number) => (semTela ? 2 : n);

/** Valores que todos os materiais da cidade dividem. */
export const comum = {
  tempo: onda.tempo,
  /** De 0 (parado) a 1: quanto os prédios balançam. */
  forca: onda.forca,
  crista: onda.crista,
  nuvens: { value: null as Texture | null },
} satisfies Record<string, IUniform>;

export async function carregarTextura(caminho: string): Promise<Texture> {
  const t = semTela ? pintarTextura(1, 1, () => [0.5, 0.5, 0.5]) : await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}modelos/${caminho}`);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

interface Ajuste extends MeshPhongMaterialParameters {
  /** Reflexo falso do céu, de 0 a 1. Onde a textura tem alfa menor, reflete menos. */
  reflete?: number;
  /** Balança com o terremoto: usa o atributo `mexe` (fase do prédio, tamanho do pano). */
  balanca?: boolean;
  /** Parede de prédio: o lado do sol estoura e o outro fica quase preto. */
  parede?: boolean;
  /** Parado no chão: sobe e desce com a onda da rua. */
  boia?: boolean;
  /** Coisa fina na calçada: colada na lente, vira retícula e some em vez de tapar quem corre. */
  some?: boolean;
  /** Concreto cru: manchas e poros que andam junto com o objeto. */
  aspero?: Texture;
}

/** Brilho duro da época, com o céu refletido na lataria e no vidro. */
export function material({ reflete = 0, balanca = false, parede = false, boia = false, some = false, aspero, ...resto }: Ajuste): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ shininess: 30, specular: '#2a2e3c', ...resto });
  comum.nuvens.value ??= texturaDeNuvens();
  m.customProgramCacheKey = () => `cidade ${reflete} ${balanca} ${parede} ${boia} ${some} ${!!aspero}`;
  if (aspero) m.userData['texturas'] = [aspero];
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, comum);
    p.vertexShader = p.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNoMundo;
        varying vec3 vNormalDoMundo;
        varying vec3 vNoObjeto;
        varying vec3 vNormalNoObjeto;
        uniform float tempo, forca;
        ${ONDA}
        ${balanca ? 'attribute vec2 mexe;\nvarying vec2 vSolta;' : ''}`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${balanca ? BALANCO : ''}\n${boia ? 'transformed.y += ondaEm((modelMatrix * vec4(position, 1.0)).xz, tempo, forca);' : ''}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vNoObjeto = position;
        vNormalNoObjeto = normal;
        vec4 lugarNoMundo = vec4(transformed, 1.0);
        vec3 normalNoMundo = objectNormal;
        #ifdef USE_INSTANCING
          lugarNoMundo = instanceMatrix * lugarNoMundo;
          normalNoMundo = mat3(instanceMatrix) * normalNoMundo;
        #endif
        vNoMundo = (modelMatrix * lugarNoMundo).xyz;
        vNormalDoMundo = mat3(modelMatrix) * normalNoMundo;`,
      );
    p.fragmentShader = p.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vNoMundo;
      varying vec3 vNormalDoMundo;
      varying vec3 vNoObjeto;
      varying vec3 vNormalNoObjeto;
      uniform sampler2D nuvens;
      ${balanca ? 'varying vec2 vSolta;' : ''}
      ${SOMBRA}
      ${aspero ? 'uniform sampler2D aspero;' : ''}`,
    );
    if (aspero) {
      p.uniforms['aspero'] = { value: aspero };
      p.fragmentShader = p.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 qual = abs(normalize(vNormalNoObjeto));
        vec2 folha = qual.y > max(qual.x, qual.z) ? vNoObjeto.xz : qual.x > qual.z ? vNoObjeto.zy : vNoObjeto.xy;
        vec4 poro = texture2D(aspero, folha * 0.45);
        diffuseColor.rgb *= (0.8 + poro.g * 0.28) * (0.92 + texture2D(aspero, folha * 1.3).r * 0.16) * (1.0 - poro.b * 0.3);`,
      );
    }
    p.fragmentShader = p.fragmentShader.replace(
      '#include <opaque_fragment>',
      parede
        ? `float aoSol = smoothstep(-0.3, 0.5, dot(normalize(vNormalDoMundo), vec3(${SOL.x.toFixed(4)}, 0.0, ${SOL.z.toFixed(4)})));
          ${balanca ? 'outgoingLight *= 1.0 + 0.3 * vSolta.x + 0.16 * vSolta.y;' : ''}
          outgoingLight *= mix(0.62, 1.62, aoSol) * (1.0 - 0.42 * naSombra(vNoMundo.xz) * smoothstep(26.0, 4.0, vNoMundo.y));
          #include <opaque_fragment>`
        : 'outgoingLight *= 1.0 - 0.4 * naSombra(vNoMundo.xz);\n#include <opaque_fragment>',
    );
    if (some) {
      p.fragmentShader = p.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 grade = mod(gl_FragCoord.xy, 4.0);
        float reticula = fract(dot(floor(grade), vec2(0.75487, 0.56984)));
        if (smoothstep(1.7, 3.4, length(vNoMundo - cameraPosition)) <= reticula) discard;`,
      );
    }
    if (!reflete) return;
    p.fragmentShader = p.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 deOnde = normalize(vNoMundo - cameraPosition);
      vec3 virada = normalize(vNormalDoMundo);
      ${balanca ? 'virada = normalize(virada + vec3(-virada.z, 0.0, virada.x) * vSolta.y * 0.3 + vec3(0.0, vSolta.x * 0.34, 0.0));' : ''}
      vec3 espelho = reflect(deOnde, virada);
      vec2 noCeu = vec2(atan(espelho.x, espelho.z) * 0.32, espelho.y * 0.42 + 0.1);
      vec4 nuvem = textureLod(nuvens, noCeu, 2.0);
      vec3 ceuVisto = mix(vec3(0.28, 0.31, 0.5), mix(vec3(0.5, 0.57, 0.86), vec3(0.93, 0.95, 1.0), smoothstep(0.38, 0.8, nuvem.r) * nuvem.g), smoothstep(-0.12, 0.3, espelho.y));
      float rasante = pow(1.0 - abs(dot(deOnde, normalize(vNormalDoMundo))), 3.0);
      float vidro = ${reflete.toFixed(3)} * diffuseColor.a * (0.45 + 0.55 * rasante);
      outgoingLight = mix(outgoingLight, ceuVisto, vidro);
      #include <opaque_fragment>`,
    );
  };
  return m;
}

/**
 * Cada prédio se inclina inteiro para um lado da rua e volta, com um resto torto que não volta.
 * `mexe.x` guarda a fase; os de `mexe.y` ainda ondulam como pano.
 */
const BALANCO = /* glsl */ `
  float alto = max(position.y, 0.0);
  float torto = sin(mexe.x * 7.0) * 0.045;
  float vaivem = 0.07 * sin(tempo * 1.75 + mexe.x) + 0.022 * sin(tempo * 4.3 + mexe.x * 2.0);
  transformed.x += (torto + vaivem) * forca * alto;
  transformed.z += 0.03 * sin(tempo * 1.4 + mexe.x * 3.0) * forca * alto;
  vSolta = vec2(0.0, 0.0);
  if (mexe.y > 0.0) {
    float solta = smoothstep(1.0, 9.0, alto) * mexe.y;
    float ao = position.x * 0.42 + position.z * 0.42;
    transformed += objectNormal * solta * (sin(alto * 0.5 - tempo * 4.2 + ao * 0.5) * 0.75 + sin(ao - tempo * 2.7 + alto * 0.21) * 0.5);
    vSolta = vec2(cos(alto * 0.5 - tempo * 4.2 + ao * 0.5), cos(ao - tempo * 2.7 + alto * 0.21)) * solta;
    transformed.y += solta * sin(ao * 0.9 + tempo * 3.1) * 0.42;
    transformed.xz += normalize(vec2(-objectNormal.z, objectNormal.x) + 0.0001) * solta * sin(alto * 0.62 + tempo * 2.6) * 0.38;
  }`;

/** Asfalto, concreto e sujeira: grão fino em vermelho, manchas largas em verde, rachadura fina em azul. */
export function pintarGrao(): Texture {
  return pintarTextura(lado(512), lado(512), (u, v) => {
    const grao = 0.5 + ruido(u * 256, v * 256, 3, 256) * 0.3 + ruido(u * 90, v * 90, 4, 90) * 0.3;
    const mancha = 0.5 + fractal(u * 6, v * 6, 4, 11, 6) * 0.95;
    const veia = Math.abs(fractal(u * 7, v * 7, 4, 29, 7));
    return [limitar(grao, 0, 1), limitar(mancha, 0, 1), limitar(1 - veia * 26, 0, 1) * limitar(mancha * 2 - 0.9, 0, 1)];
  });
}
