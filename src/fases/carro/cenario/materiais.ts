import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, type Texture } from 'three';
import {
  pintarAsfalto, pintarCalcada, pintarConcreto, pintarGrade, pintarListras, pintarLoja, pintarMato, pintarPedra, pintarRocha, pintarSacada, pintarTijolo, pintarTorre,
} from './tintas';

/** Risca as faixas no próprio asfalto: a linha não treme de longe e gasta junto com o piso. */
const FAIXAS = {
  ponte: /* glsl */ `
    amarelo = traco(abs(x) - 0.19, 0.085);
    branco = max(traco(abs(x) - 3.85, 0.075), traco(abs(x) - 7.45, 0.075)) * step(mod(s, 12.2), 4.2);
    branco = max(branco, traco(abs(x) - 11.0, 0.07));
    rasto = max(sulco(abs(abs(x) - 2.05)), max(sulco(abs(abs(x) - 5.65)), sulco(abs(abs(x) - 9.25))));`,
  rua: /* glsl */ `
    float q = mod(s - ${'LADEIRAS'}.0, 92.0);
    float cruza = step(q, 17.0) * step(${'LADEIRAS'}.0, s) * step(s, 2184.0);
    float perto = max(step(q, 23.2), step(87.4, q)) * step(1626.0, s) * step(s, 2184.0);
    amarelo = traco(abs(x) - 0.17, 0.07) * (1.0 - perto);
    // Faixa de pedestres e linha de parada.
    float zebra = step(0.5, fract(x / 1.3)) * max(step(18.0, q) * step(q, 21.2), step(88.6, q) * step(q, 91.4)) * perto;
    branco = max(zebra, (traco(q - 22.4, 0.2) * step(x, 0.0) + traco(q - 87.8, 0.2) * step(0.0, x)) * perto);
    branco = max(branco, traco(abs(x) - 5.1, 0.05) * step(mod(s, 6.4), 0.9) * (1.0 - perto) * (1.0 - cruza));
    rasto = sulco(abs(abs(x) - 2.6));`,
  colina: /* glsl */ `
    amarelo = traco(abs(x) - 0.16, 0.06);
    branco = traco(abs(x) - 4.75, 0.06);
    rasto = sulco(abs(abs(x) - 2.6));`,
  liso: 'rasto = 0.0;',
};

/** `embalo`, de 0 a 1: em velocidade o grão estica no sentido da pista. */
function criarAsfalto(mapa: Texture, tipo: keyof typeof FAIXAS, cor: string, embalo: { value: number }): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ map: mapa, color: cor });
  m.onBeforeCompile = shader => {
    shader.uniforms['embalo'] = embalo;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 pista;\nvarying vec2 vPista;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPista = pista;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec2 vPista;
        uniform float embalo;
        float traco(float d, float meia) { float a = fwidth(vPista.x) * 0.75 + 0.012; return (1.0 - smoothstep(meia - a, meia + a, abs(d))) * min(1.0, meia * 2.0 / a); }
        float sulco(float d) { return smoothstep(0.42, 0.0, abs(d - 0.75)); }`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        {
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(map, vMapUv * vec2(1.0, 0.07)).rgb, embalo * 0.75);
          // Outra amostra bem maior desfaz a repetição, de leve: mancha grande chama mais atenção que o trânsito.
          vec3 largo = texture2D(map, vMapUv * 0.137 + 0.31).rgb;
          diffuseColor.rgb *= 0.93 + 0.2 * largo.g;
          float x = vPista.x, s = vPista.y, amarelo = 0.0, branco = 0.0, rasto = 0.0;
          ${FAIXAS[tipo].replaceAll('LADEIRAS', '1632')}
          diffuseColor.rgb *= 1.0 - 0.15 * rasto;
          float gasto = smoothstep(0.34, 0.62, texture2D(map, vMapUv * 0.61).g + 0.12 * largo.g);
          float sujo = 0.6 + 0.5 * largo.g;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.6, 0.12) * sujo, amarelo * (0.35 + 0.6 * gasto));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.84, 0.88) * sujo, branco * (0.3 + 0.62 * gasto));
        }`);
  };
  m.customProgramCacheKey = () => `asfalto-${tipo}`;
  return m;
}

/** Contra a luz, o ferro da ponte perde a cor depressa e fica lilás com a distância. */
function aoLonge(m: MeshPhongMaterial): MeshPhongMaterial {
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.36, 0.4, 0.61), smoothstep(18.0, 150.0, vFogDepth) * 0.9);\n#include <fog_fragment>');
  };
  m.customProgramCacheKey = () => 'ferro-da-ponte';
  return m;
}

export type Materiais = Omit<ReturnType<typeof criarMateriais>, 'embalo'>;

/** Tudo o que os trechos dividem. A cor de cada peça vem nos vértices. */
export function criarMateriais() {
  const asfalto = pintarAsfalto();
  const embalo = { value: 0 };
  const pintado = (map: Texture) => new MeshLambertMaterial({ map, vertexColors: true });
  /** Torre da cidade do fim: o céu claro ilumina também o lado da sombra. */
  const naBruma = (map: Texture) => new MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#6d749e' });
  return {
    embalo,
    ponte: criarAsfalto(asfalto, 'ponte', '#86848a', embalo),
    rua: criarAsfalto(asfalto, 'rua', '#605e68', embalo),
    estrada: criarAsfalto(asfalto, 'colina', '#6a6870', embalo),
    travessa: criarAsfalto(asfalto, 'liso', '#605e68', embalo),
    concreto: pintado(pintarConcreto()),
    calcada: pintado(pintarCalcada()),
    tijolo: pintado(pintarTijolo('#a4432f')),
    tijoloEscuro: pintado(pintarTijolo('#7a3b34', '#b9b4b0')),
    sacada: pintado(pintarSacada()),
    pedra: pintado(pintarPedra()),
    torreAzul: pintado(pintarTorre('#8f97ae', '#8fb4e6', '#2f4a86')),
    torreClara: pintado(pintarTorre('#c6c6d0', '#8a9cc4', '#3a4668', 2.6)),
    loja: pintado(pintarLoja()),
    mato: pintado(pintarMato()),
    rocha: pintado(pintarRocha()),
    listras: pintado(pintarListras('#e0c51e', '#15151a')),
    liso: new MeshLambertMaterial({ vertexColors: true }),
    metal: new MeshPhongMaterial({ vertexColors: true, specular: '#8a8ea0', shininess: 40 }),
    aceso: new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    /** Prédio visto de longe: um tom só, sem luz nem sombra, com as janelas quase apagadas. */
    silhueta: new MeshBasicMaterial({ map: pintarTorre('#ffffff', '#f4f6ff', '#dfe4ff'), vertexColors: true }),
    fachadaClara: naBruma(pintarGrade('#c9cbe0', '#7686bc', '#38447a')),
    fachadaDeObra: naBruma(pintarGrade('#c07a5c', '#8088b4', '#3a3a5e', { vidros: [0.14, 0.86, 0.14, 0.82], laje: 1.2 })),
    fachadaDeVidro: naBruma(pintarGrade('#b4c4ee', '#9cb8f4', '#4c68b4', { vidros: [0.06, 0.94, 0.3, 0.96], laje: 1 })),
    fachadaRedonda: naBruma(pintarGrade('#e8e8f2', '#7c86ac', '#39406a', { vidros: [0.18, 0.82, 0.3, 0.86], laje: 1.05 })),
    ponteAcima: aoLonge(new MeshPhongMaterial({ vertexColors: true, specular: '#5a4c58', shininess: 40 })),
  };
}
