import {
  Color,
  type ColorRepresentation,
  DoubleSide,
  type IUniform,
  type Material,
  MeshPhongMaterial,
  type MeshPhongMaterialParameters,
  RepeatWrapping,
  ShaderChunk,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { limitar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal } from '../../motor/sorteio';

/** Do chão para o sol: por trás e à direita de quem corre, para os troncos aparecerem acesos. */
export const SOL = new Vector3(-0.62, 0.66, -0.5).normalize();
export const COR_DO_SOL = '#ffd2a0';

const NOMES = [
  'casca', 'casca_relevo', 'musgo', 'musgo_relevo', 'terra', 'pedra', 'pedra_relevo', 'mina', 'mina_relevo', 'tabua',
  'tabua_relevo', 'ramos', 'galho', 'samambaia', 'capim', 'tufo', 'parede',
] as const;
export type Texturas = Record<(typeof NOMES)[number], Texture>;

/** No robô não há navegador nem imagem: uma textura lisa de um ponto serve. */
export const semTela = typeof document === 'undefined';

export async function carregarTexturas(avisar: () => void): Promise<Texturas> {
  const carregador = new TextureLoader();
  const prontas = await Promise.all(
    NOMES.map(async nome => {
      const textura = semTela
        ? pintarTextura(1, 1, () => [0.5, 0.5, 0.5])
        : await carregador.loadAsync(`${import.meta.env.BASE_URL}modelos/floresta/${nome}.webp`);
      textura.wrapS = textura.wrapT = RepeatWrapping;
      textura.anisotropy = 8;
      avisar();
      return [nome, textura] as const;
    }),
  );
  return Object.fromEntries(prontas) as Texturas;
}

/** Uniforms que todos os materiais da fase dividem. */
export const comum = {
  /** Segundos, para o vento. */
  tempo: { value: 0 },
  mancha: { value: null as Texture | null },
  /** Do chão para o sol. */
  dirSol: { value: SOL },
  /** Quem joga: o sol só bate a partir de `sombra.x` metros dele, e cheio de `sombra.y` em diante. */
  quem: { value: new Vector3() },
  sombra: { value: new Vector2(5, 13) },
  /** Z em que a mina começa e termina: lá dentro o sol não entra. */
  dentro: { value: [0, 0] as [number, number] },
  /** Altura acima da qual as copas já não fazem sombra. */
  acimaDaCopa: { value: 1e6 },
  /** Lâmpada mais perto de quem anda: direção × força, no mundo. */
  lampada: { value: new Vector3() },
  /** Quanto do preenchimento e do sol chega a quem tem `preenche`: na mina e no alto da árvore ele já se vê demais. */
  noCorpo: { value: new Vector2(1, 1) },
  corDaLampada: { value: new Color('#ff6f1e') },
} satisfies Record<string, IUniform>;

/** Buracos de luz entre as copas: grandes em vermelho, folhas soltas em verde. */
export function pintarManchas(): Texture {
  return pintarTextura(256, 256, (u, v) => {
    const grande = fractal(u * 6, v * 6, 3, 71, 6) * 0.9 + 0.5;
    const miudo = fractal(u * 24, v * 24, 3, 83, 24) * 0.9 + 0.5;
    return [limitar(grande, 0, 1), limitar(miudo, 0, 1), 0];
  });
}

const SOL_FILTRADO = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$& directLight.color *= UNROLLED_LOOP_INDEX == 0 ? solFiltrado(vMundo) : foraDaMina(vMundo.z);',
);

const FILTRO = /* glsl */ `
  uniform sampler2D mancha;
  uniform vec3 dirSol;
  uniform vec2 dentro;
  uniform vec3 quem;
  uniform vec2 sombra;
  uniform float acimaDaCopa;
  float foraDaMina(float z) {
    return 1.0 - smoothstep(dentro.x, dentro.x + 5.0, z) * (1.0 - smoothstep(dentro.y - 5.0, dentro.y, z));
  }
  float solFiltrado(vec3 p) {
    vec2 q = p.xz - dirSol.xz * (p.y / dirSol.y);
    float m = texture2D(mancha, q / 62.0).r * 0.78 + texture2D(mancha, q / 21.0).g * 0.22;
    float luz = mix(0.03, 1.0, smoothstep(0.4, 0.5, m));
    luz *= mix(0.16, 1.0, smoothstep(sombra.x, sombra.y, distance(p.xz, quem.xz)));
    luz = mix(luz, 1.0, smoothstep(acimaDaCopa - 9.0, acimaDaCopa, p.y));
    return luz * foraDaMina(p.z);
  }`;

export interface Receita extends MeshPhongMaterialParameters {
  /** Projeta a textura pelos três eixos do mundo, em metros por repetição: nada estica. */
  triplanar?: number;
  /** Balanço do vento, em metros na ponta (altura 1 da peça). */
  vento?: number;
  perto?: boolean;
  /** Luz de lâmpada calculada no carregamento, no atributo `luz`. */
  assada?: boolean;
  /** Anda com o jogador: recebe a lâmpada mais perto e uma luz de preenchimento. */
  preenche?: number;
  /** Mexe no programa depois dos outros ajustes. */
  mais?: (p: WebGLProgramParametersWithUniforms) => void;
  /** Texturas que só o programa conhece. */
  extras?: Texture[];
}

/** Material da época com os ajustes da mata: sol entre as copas, vento, lâmpada e projeção. */
export function material({ triplanar, vento, assada, preenche, perto, mais, extras, ...resto }: Receita): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ specular: '#16140f', shininess: 12, ...resto });
  ajustar(m, { triplanar, vento, assada, preenche, perto, mais, extras });
  return m;
}

type Ajustes = Partial<Record<'triplanar' | 'vento' | 'preenche', number | undefined>> & {
  assada?: boolean | undefined;
  /** Some aos poucos, em pontinhos, quando encosta na câmera. */
  perto?: boolean | undefined;
  mais?: Receita['mais'] | undefined;
  extras?: Texture[] | undefined;
};

export function ajustar(m: Material, { triplanar, vento, assada, preenche, perto, mais, extras = [] }: Ajustes): void {
  m.userData['texturas'] = [comum.mancha.value, ...extras];
  m.customProgramCacheKey = () => `mata ${triplanar} ${vento} ${assada} ${preenche} ${perto} ${mais ? mais.toString().length : 0}`;
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, comum);
    p.vertexShader = p.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMundo;
        varying vec3 vNormalDoMundo;
        varying vec3 vLampada;
        uniform vec3 lampada;
        uniform float tempo;
        ${assada ? 'attribute vec3 luz;' : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 noMundo = vec4(transformed, 1.0);
        vec3 normalDoMundo = objectNormal;
        #ifdef USE_INSTANCING
          noMundo = instanceMatrix * noMundo;
          normalDoMundo = mat3(instanceMatrix) * normalDoMundo;
        #endif
        noMundo = modelMatrix * noMundo;
        ${vento ? `float sopro = ${vento.toFixed(3)} * position.y * position.y;
        float onda = tempo * 1.7 + noMundo.x * 0.35 + noMundo.z * 0.27;
        vec3 vai = vec3(sin(onda) + 0.4 * sin(onda * 2.7), 0.0, 0.7 * cos(onda * 0.83)) * sopro;
        noMundo.xyz += vai;` : ''}
        vMundo = noMundo.xyz;
        vNormalDoMundo = normalize(mat3(modelMatrix) * normalDoMundo);
        vLampada = (viewMatrix * vec4(${assada ? 'luz' : 'lampada'}, 0.0)).xyz;
        vec4 mvPosition = viewMatrix * noMundo;
        gl_Position = projectionMatrix * mvPosition;`,
      )
      // A sombra lê a posição já com o vento.
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = noMundo;');
    let f = p.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vMundo;
      varying vec3 vNormalDoMundo;
      varying vec3 vLampada;
      uniform vec3 corDaLampada;
      uniform vec2 noCorpo;
      ${FILTRO}`,
    );
    f = f.replace('#include <lights_fragment_begin>', preenche ? SOL_FILTRADO.replace('solFiltrado(vMundo)', 'solFiltrado(vMundo) * noCorpo.y') : SOL_FILTRADO);
    if (triplanar) {
      const k = (1 / triplanar).toFixed(4);
      f = f
        .replace(
          '#include <map_fragment>',
          `vec3 peso = pow(abs(normalize(vNormalDoMundo)), vec3(5.0));
          peso /= peso.x + peso.y + peso.z;
          vec3 lugar = vMundo * ${k};
          diffuseColor.rgb *= texture2D(map, lugar.zy).rgb * peso.x + texture2D(map, lugar.xz).rgb * peso.y + texture2D(map, lugar.xy).rgb * peso.z;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_TANGENTSPACE
            vec2 nx = (texture2D(normalMap, lugar.zy).xy * 2.0 - 1.0) * normalScale;
            vec2 ny = (texture2D(normalMap, lugar.xz).xy * 2.0 - 1.0) * normalScale;
            vec2 nz = (texture2D(normalMap, lugar.xy).xy * 2.0 - 1.0) * normalScale;
            vec3 torta = vNormalDoMundo * faceDirection + vec3(0.0, nx.y, nx.x) * peso.x + vec3(ny.x, 0.0, ny.y) * peso.y + vec3(nz.x, nz.y, 0.0) * peso.z;
            normal = normalize((viewMatrix * vec4(torta, 0.0)).xyz);
          #endif`,
        );
    }
    if (assada || preenche) {
      f = f.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float forcaDaLampada = length(vLampada);
        if (forcaDaLampada > 0.002) {
          float bate = dot(normal, vLampada / forcaDaLampada);
          float acende = forcaDaLampada * (max(bate, 0.0) * 0.86 + 0.14);
          vec3 quente = mix(corDaLampada, vec3(1.0, 0.86, 0.6), smoothstep(2.2, 6.0, forcaDaLampada));
          reflectedLight.directDiffuse += diffuseColor.rgb * quente * acende;
          vec3 meio = normalize(vLampada / forcaDaLampada + normalize(vViewPosition));
          reflectedLight.directSpecular += quente * specularStrength * specular * pow(max(dot(normal, meio), 0.0), shininess) * forcaDaLampada * 2.0;
        }`,
      );
    }
    if (preenche) {
      f = f.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${preenche.toFixed(3)} * noCorpo.x * vec3(0.92, 0.96, 1.12) * (0.45 + 0.55 * max(normal.z, 0.0));`,
      );
    }
    if (perto) {
      f = f.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float daCamera = distance(vMundo, cameraPosition);
        if (daCamera < 1.7 && fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) > smoothstep(0.6, 1.7, daCamera)) discard;`,
      );
    }
    p.fragmentShader = f;
    mais?.(p);
  };
}

/** Chão: musgo e terra trocam de lugar em manchas grandes, e a escala dupla esconde a repetição. */
export function materialDoChao(t: Texturas): MeshPhongMaterial {
  return material({
    map: t.musgo,
    normalMap: t.musgo_relevo,
    vertexColors: true,
    shininess: 4,
    specular: '#0a0c06',
    extras: [t.terra],
    mais: p => {
      p.uniforms['terra'] = { value: t.terra };
      p.vertexShader = p.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float seco;\nvarying float vSeco;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeco = seco;');
      p.fragmentShader = p.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D terra;\nvarying float vSeco;')
        .replace(
          '#include <map_fragment>',
          `vec2 longe = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.31;
          vec3 verde = mix(texture2D(map, vMapUv).rgb, texture2D(map, longe).rgb, 0.42);
          vec3 marrom = mix(texture2D(terra, vMapUv * 0.8).rgb, texture2D(terra, longe * 1.3).rgb, 0.4);
          float troca = texture2D(mancha, vMapUv * 0.07).g * 0.7 + verde.g * 0.5;
          diffuseColor.rgb *= mix(verde, marrom, smoothstep(0.38, 0.62, vSeco + troca - 0.5));`,
        );
    },
  });
}

/** Folha recortada: aparece dos dois lados e some onde a textura é vazia. */
export const materialDeFolha = (mapa: Texture, cor: ColorRepresentation, vento: number, corte = 0.45) =>
  material({
    map: mapa, color: cor, alphaTest: corte, side: DoubleSide, perto: true, vertexColors: true, vento, shininess: 2, specular: '#080a08',
    // O avesso da folha recebe a mesma luz: com a normal virada, metade da moita sairia preta.
    mais: p => {
      p.fragmentShader = p.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    },
  });

/** Galhos da copa: folha miúda, que de longe sumiria no corte da transparência, e a borda macia do antisserrilhado. */
export function materialDeGalho(mapa: Texture, cor: ColorRepresentation): MeshPhongMaterial {
  return material({
    map: mapa, color: cor, alphaTest: 0.3, alphaToCoverage: true, side: DoubleSide, vertexColors: true, shininess: 2, specular: '#080a08',
    mais: p => {
      p.fragmentShader = p.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 passoDaFolha = fwidth(vMapUv) * 1024.0;
          diffuseColor.a *= 1.0 + 0.3 * max(0.0, log2(max(passoDaFolha.x, passoDaFolha.y)));`,
        );
    },
  });
}
