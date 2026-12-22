import {
  type IUniform,
  MeshPhongMaterial,
  type MeshPhongMaterialParameters,
  RepeatWrapping,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { limitar } from '../../motor/contas';
import { texturaDeNuvens } from '../../motor/efeitos/ceu';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido } from '../../motor/sorteio';

/** Do chão para o sol: por trás e à direita de quem corre na primeira rua. */
export const SOL = new Vector3(-0.5, 0.74, -0.45).normalize();
export const CEU = { topo: '#3f62c8', horizonte: '#b9c8f6' };
export const NEBLINA = '#a3b2ea';

/** No robô não há navegador nem imagem: uma textura de um ponto serve. */
export const semTela = typeof document === 'undefined';
const lado = (n: number) => (semTela ? 2 : n);

/** Valores que todos os materiais da cidade dividem. */
export const comum = {
  tempo: { value: 0 },
  /** De 0 (parado) a 1: quanto os prédios balançam. */
  forca: { value: 0 },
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
  /** Balança com o terremoto: usa o atributo `mexe` (fase do prédio, tamanho da onda). */
  balanca?: boolean;
  /** Clareia o resultado, para a parede na sombra não apagar. */
  clareia?: number;
  /** Concreto cru: manchas e poros que andam junto com o objeto. */
  aspero?: Texture;
}

/** Brilho duro da época, com o céu refletido na lataria e no vidro. */
export function material({ reflete = 0, balanca = false, clareia = 1, aspero, ...resto }: Ajuste): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ shininess: 30, specular: '#2a2e3c', ...resto });
  comum.nuvens.value ??= texturaDeNuvens();
  m.customProgramCacheKey = () => `cidade ${reflete} ${balanca} ${clareia} ${!!aspero}`;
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
        ${balanca ? 'attribute vec2 mexe;' : ''}`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${balanca ? BALANCO : ''}`)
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
        diffuseColor.rgb *= (0.62 + poro.g * 0.5) * (0.78 + texture2D(aspero, folha * 1.3).r * 0.4) * (1.0 - poro.b * 0.4);`,
      );
    }
    if (clareia !== 1) p.fragmentShader = p.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight *= ${clareia.toFixed(3)};\n#include <opaque_fragment>`);
    if (!reflete) return;
    p.fragmentShader = p.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 deOnde = normalize(vNoMundo - cameraPosition);
      vec3 espelho = reflect(deOnde, normalize(vNormalDoMundo));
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

/** Os prédios balançam inteiros, mais no alto; os de `mexe.y` ondulam como pano. */
const BALANCO = /* glsl */ `
  float alto = max(position.y, 0.0);
  float vaivem = sin(tempo * 2.3 + mexe.x) + 0.45 * sin(tempo * 4.1 + mexe.x * 2.0);
  transformed.xz += vec2(sin(mexe.x * 7.0), cos(mexe.x * 7.0)) * vaivem * forca * 0.55 * pow(alto / 34.0, 1.35);
  if (mexe.y > 0.0) {
    float solta = smoothstep(1.0, 9.0, alto) * mexe.y;
    float ao = position.x * 0.42 + position.z * 0.42;
    transformed += objectNormal * solta * (sin(alto * 0.5 - tempo * 4.2 + ao * 0.5) * 0.75 + sin(ao - tempo * 2.7 + alto * 0.21) * 0.5);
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
