import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type IUniform,
  LatheGeometry,
  MeshPhongMaterial,
  type MeshPhongMaterialParameters,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { BOCA, LAVA, RAIO, RAIO_DA_BOCA } from './roteiro';

export interface Pedraria {
  pedra: Texture;
  relevo: Texture;
  /** Camadas deitadas, para a rocha fria do alto. */
  camadas: Texture;
  relevoDasCamadas: Texture;
}

/** Quantas luzes soltas cada pedra soma: cristais, rachaduras e brasas em volta de quem cai. */
export const FOCOS = 10;

/** O que todas as rochas dividem. */
export const clima = {
  /** De 0 (rocha fria do alto) a 1 (junto da lava). */
  calor: { value: 0 },
  /** Altura, no mundo, em que a boca aparece: ali o poço se alarga e acaba. */
  boca: { value: -1e4 },
  /** Luz da rua que ainda entra por cima. */
  dia: { value: 0 },
  /** Clarão da lava subindo pela parede. */
  clarao: { value: 0 },
  /** De 0 a 1: a gruta vista do poço, por dentro da boca, fica no preto. */
  breu: { value: 0 },
  /** Posição no mundo e alcance de cada luz solta. */
  focos: { value: Array.from({ length: FOCOS }, () => new Vector4(0, -1e4, 0, 1)) },
  coresDosFocos: { value: Array.from({ length: FOCOS }, () => new Color(0, 0, 0)) },
} satisfies Record<string, IUniform>;

/** O módulo sobrevive à fase: a próxima partida começa do zero. */
export function apagarClima(): void {
  clima.calor.value = clima.dia.value = clima.clarao.value = clima.breu.value = 0;
  clima.boca.value = -1e4;
  for (const c of clima.coresDosFocos.value) c.setRGB(0, 0, 0);
}

export interface OpcoesDaRocha extends MeshPhongMaterialParameters {
  /** Voltas da textura por metro. */
  porMetro?: number;
  /** Parede do poço: alarga e acaba na boca. */
  poco?: boolean;
  /** Parede da gruta: some no breu e só a linha que encosta na lava pega o laranja. */
  gruta?: boolean;
  /** Contorno aceso, para o que vem de encontro ser visto a tempo. */
  contorno?: number;
}

/**
 * Rocha com a textura projetada pelos três lados. Fica no preto e só acende onde bate uma mancha de
 * luz do dia, um foco solto ou o clarão da lava.
 */
export function rochoso({ pedra, relevo, camadas, relevoDasCamadas }: Pedraria, { porMetro = 0.125, poco = false, gruta = false, contorno = 0, ...resto }: OpcoesDaRocha = {}): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ shininess: 14, specular: '#2a1c12', ...resto });
  m.userData['texturas'] = [pedra, relevo, camadas, relevoDasCamadas];
  m.customProgramCacheKey = () => `rochoso ${porMetro} ${poco} ${gruta} ${contorno}`;
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, { pedra: { value: pedra }, relevoDaPedra: { value: relevo }, camadas: { value: camadas }, relevoDasCamadas: { value: relevoDasCamadas } }, clima);
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float boca;\nvarying vec3 vPedra;\nvarying vec3 vEixo;\nvarying vec3 vMundo;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${poco ? `float alto = (modelMatrix * vec4(position, 1.0)).y - boca;
        transformed.xz *= 1.0 + ${(RAIO_DA_BOCA / RAIO - 1).toFixed(3)} * smoothstep(75.0, 0.0, alto);` : ''}
        float maior = 1.0;
        vec4 noMundo = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          maior = length(instanceMatrix[0].xyz);
          noMundo = instanceMatrix * noMundo;
        #endif
        vMundo = (modelMatrix * noMundo).xyz;
        vPedra = position * ${porMetro.toFixed(4)} * maior;
        vEixo = normal;`,
      );
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D pedra, relevoDaPedra, camadas, relevoDasCamadas;
        uniform float calor, boca, dia, clarao, breu;
        uniform vec4 focos[${FOCOS}];
        uniform vec3 coresDosFocos[${FOCOS}];
        varying vec3 vPedra;
        varying vec3 vEixo;
        varying vec3 vMundo;
        vec3 pesosDaPedra;
        float friaDaPedra;
        float acasoDaPedra(vec3 p) { return fract(sin(dot(p, vec3(12.71, 78.23, 37.72))) * 43758.5); }
        float manchaDaPedra(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(acasoDaPedra(i), acasoDaPedra(i + vec3(1, 0, 0)), f.x), mix(acasoDaPedra(i + vec3(0, 1, 0)), acasoDaPedra(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(acasoDaPedra(i + vec3(0, 0, 1)), acasoDaPedra(i + vec3(1, 0, 1)), f.x), mix(acasoDaPedra(i + vec3(0, 1, 1)), acasoDaPedra(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${poco ? 'if (vMundo.y < boca - 1.5) discard;' : ''}
        friaDaPedra = 1.0 - smoothstep(0.1, 0.45, calor);
        pesosDaPedra = pow(abs(normalize(vEixo)), vec3(5.0));
        pesosDaPedra /= pesosDaPedra.x + pesosDaPedra.y + pesosDaPedra.z;
        vec3 cor = texture2D(pedra, vPedra.zy).rgb * pesosDaPedra.x + texture2D(pedra, vPedra.xz).rgb * pesosDaPedra.y + texture2D(pedra, vPedra.xy).rgb * pesosDaPedra.z;
        vec3 deitada = texture2D(camadas, vPedra.zy).rgb * pesosDaPedra.x + texture2D(camadas, vPedra.xz).rgb * pesosDaPedra.y + texture2D(camadas, vPedra.xy).rgb * pesosDaPedra.z;
        cor = mix(cor, deitada, friaDaPedra);
        float cinza = dot(cor, vec3(0.4, 0.4, 0.2));
        vec3 fria = mix(vec3(cinza), cor, 0.2) * vec3(1.68, 1.72, 1.62);
        vec3 quente = mix(vec3(cinza), cor, 0.3) * mix(vec3(1.1, 1.15, 1.4), vec3(1.35, 1.15, 1.05), smoothstep(0.5, 0.75, calor));
        diffuseColor.rgb *= mix(quente, fria, friaDaPedra);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 ex = mix(texture2D(relevoDaPedra, vPedra.zy).xy, texture2D(relevoDasCamadas, vPedra.zy).xy, friaDaPedra) * 2.0 - 1.0;
        vec2 ey = mix(texture2D(relevoDaPedra, vPedra.xz).xy, texture2D(relevoDasCamadas, vPedra.xz).xy, friaDaPedra) * 2.0 - 1.0;
        vec2 ez = mix(texture2D(relevoDaPedra, vPedra.xy).xy, texture2D(relevoDasCamadas, vPedra.xy).xy, friaDaPedra) * 2.0 - 1.0;
        vec3 torce = vec3(0.0, ex.y, ex.x) * pesosDaPedra.x + vec3(ey.x, 0.0, ey.y) * pesosDaPedra.y + vec3(ez.x, ez.y, 0.0) * pesosDaPedra.z;
        normal = normalize(normal + (viewMatrix * vec4(torce, 0.0)).xyz * 1.3);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 paraOlho = normalize(vViewPosition);
        vec3 solta = vec3(0.0);
        float ardendo = 0.0;
        // Luz do dia: entra de viés e só pega um terço da parede, em manchas de borda dura.
        float recorte = smoothstep(0.54, 0.7, manchaDaPedra(vMundo * vec3(0.13, 0.07, 0.13)) + (manchaDaPedra(vMundo * 0.5) - 0.5) * 0.26);
        vec3 deCima = (viewMatrix * vec4(normalize(vec3(0.5, 0.62, 0.6)), 0.0)).xyz;
        vec3 deLado = (viewMatrix * vec4(normalize(vec3(-0.75, 0.5, -0.42)), 0.0)).xyz;
        solta += vec3(0.96, 0.92, 0.8) * dia * (0.03 + recorte) * (pow(max(0.0, dot(normal, deCima)), 1.5) * 1.5 + pow(max(0.0, dot(normal, deLado)), 1.5) * 1.1);
        for (int i = 0; i < ${FOCOS}; i++) {
          vec3 ate = focos[i].xyz - vMundo;
          float longe = length(ate);
          if (longe > focos[i].w) continue;
          vec3 dir = (viewMatrix * vec4(ate / longe, 0.0)).xyz;
          float perto = 1.0 - longe / focos[i].w;
          solta += coresDosFocos[i] * max(0.0, dot(normal, dir)) * perto * perto * 2.6;
          ardendo += step(coresDosFocos[i].b * 2.0, coresDosFocos[i].r) * coresDosFocos[i].r * smoothstep(0.5, 0.95, perto);
        }
        // Rachaduras acesas em volta dos bolsões de lava.
        float racha = abs(manchaDaPedra(vMundo * vec3(0.9, 0.55, 0.9)) - 0.5 + (manchaDaPedra(vMundo * 3.1) - 0.5) * 0.34);
        float grossa = 0.03 + 0.09 * manchaDaPedra(vMundo * 0.7 + 3.0);
        outgoingLight += mix(vec3(0.9, 0.2, 0.01), vec3(1.0, 0.5, 0.08), smoothstep(grossa, 0.0, racha)) * ardendo * smoothstep(grossa, grossa * 0.35, racha);
        // Clarão da lava: vem de baixo, morre em poucos metros e também só pega manchas.
        vec3 daLava = vec3(0.0, boca - 6.0, 0.0) - vMundo;
        float altura = length(daLava);
        float brilhoDaLava = clarao * exp(-altura / 26.0) * (0.06 + 0.94 * smoothstep(0.5, 0.72, manchaDaPedra(vMundo * 0.15 + 7.0)));
        solta += vec3(1.0, 0.36, 0.06) * brilhoDaLava * max(0.0, dot(normal, (viewMatrix * vec4(daLava / altura, 0.0)).xyz) + 0.12);
        ${poco ? 'outgoingLight *= 0.08;' : ''}
        outgoingLight += diffuseColor.rgb * solta;
        ${contorno ? `float beira = pow(1.0 - clamp(dot(normalize(vNormal), paraOlho), 0.0, 1.0), 2.4);
        vec3 corDaBeira = mix(mix(vec3(0.5, 0.4, 1.0), vec3(1.0, 0.36, 0.05), smoothstep(0.55, 0.72, calor)), vec3(0.75, 0.78, 0.86), friaDaPedra);
        outgoingLight += corDaBeira * beira * ${contorno.toFixed(2)} * (0.45 + 0.9 * diffuseColor.g);` : ''}
        #include <opaque_fragment>`,
      );
    // Depois da névoa, que pintaria a parede de marrom.
    if (gruta) {
      p.fragmentShader = p.fragmentShader.replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        float daLinha = max(0.0, vMundo.y - boca + ${(BOCA - LAVA - 1.2).toFixed(2)});
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.7, 0.26, 0.02) * exp(-daLinha * 0.9) + vec3(0.012, 0.006, 0.006), breu);`,
      );
    }
  };
  return m;
}

/** Pedra em brasa: crosta preta rachada, com a lava viva por dentro. */
export function incandescente(grao: Texture, tempo: IUniform<number>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { grao: { value: grao }, tempo },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vOlho;
      void main() {
        vP = position;
        vec4 visao = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vOlho = normalize(-visao.xyz);
        gl_Position = projectionMatrix * visao;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D grao;
      uniform float tempo;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vOlho;
      void main() {
        vec3 w = pow(abs(normalize(vP)), vec3(4.0));
        w /= w.x + w.y + w.z;
        vec4 t = texture2D(grao, vP.zy * 0.21) * w.x + texture2D(grao, vP.xz * 0.21) * w.y + texture2D(grao, vP.xy * 0.21) * w.z;
        vec4 t2 = texture2D(grao, vP.zy * 0.47 + 0.3) * w.x + texture2D(grao, vP.xz * 0.47 + 0.3) * w.y + texture2D(grao, vP.xy * 0.47 + 0.3) * w.z;
        float fenda = 1.0 - smoothstep(0.0, 0.13, abs(t.g - 0.5 + (t2.g - 0.5) * 0.45));
        float quente = fenda * (0.82 + 0.18 * sin(tempo * 7.0 + t.g * 30.0));
        float frente = clamp(dot(normalize(vN), normalize(vOlho)), 0.0, 1.0);
        vec3 crosta = vec3(0.085, 0.03, 0.02) * (0.5 + t2.r) + vec3(0.5, 0.09, 0.01) * smoothstep(0.62, 0.35, t.g) * 0.5;
        vec3 cor = mix(crosta, vec3(1.0, 0.34, 0.03), smoothstep(0.1, 0.55, quente));
        cor = mix(cor, vec3(1.0, 0.86, 0.45), smoothstep(0.6, 1.0, quente));
        cor += vec3(1.0, 0.3, 0.04) * pow(1.0 - frente, 2.0) * 0.8;
        gl_FragColor = vec4(cor, 1.0);
      }`,
  });
}

/** Pedregulho de raio 1: bojos, fendas e lados chapados. */
export function pedregulho(semente: number, detalhe = 5, bola: BufferGeometry = new IcosahedronGeometry(1, detalhe)): BufferGeometry {
  const g = mergeVertices(bola.deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes['position'] as BufferAttribute;
  const s = new Sorteio(semente);
  const cortes = Array.from({ length: 9 }, () => ({ n: new Vector3(s.entre(-1, 1), s.entre(-1, 1), s.entre(-1, 1)).normalize(), d: s.entre(0.66, 0.9) }));
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of cortes) {
      const fora = v.dot(n) - d;
      if (fora > 0) v.addScaledVector(n, -fora * 0.85);
    }
    const k = 1 + fractal(v.x * 2.1 + semente, v.y * 2.1 + v.z * 1.7, 4, semente) * 0.34;
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Rocha fina e alta vista de perto e só em silhueta: a beira é lascada, porque um lado chapado viraria um polígono preto. */
export function rochaDaFrente(semente: number, altura: number): BufferGeometry {
  // Noventa anéis no pedaço que aparece, a cada 4 cm, e poucos daí para baixo.
  const aneis = Array.from({ length: 101 }, (_, i) => (i < 90 ? (i / 90) * 1.27 : 1.27 + ((i - 90) / 10) * (Math.PI - 1.27)));
  const g = pedregulho(semente, 0, new LatheGeometry(aneis.map(a => new Vector2(Math.sin(a), Math.cos(a))).reverse(), 28));
  const p = g.attributes['position'] as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const m = y * altura;
    const k = 0.66 + fractal(m * 3 + x, z + semente, 5, semente) * 0.6 + ruido(m * 8 + x * 2, z * 2, semente + 1) * 0.16 + ruido(m * 17 + x * 3, z * 3, semente + 3) * 0.12;
    p.setXYZ(i, x * k, y + (ruido(x * 5, z * 5, semente + 2) * 0.14) / altura, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Viga de rocha deitada no eixo X, com 26 m, mais grossa nas pontas. */
export function vigaDePedra(semente: number): BufferGeometry {
  const g = mergeVertices(new CylinderGeometry(1, 1, 26, 22, 44, true).rotateZ(Math.PI / 2).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes['position'] as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(y, z);
    const grosso = 0.82 + (Math.abs(x) / 13) ** 3 * 1.6 + fractal(x * 0.5 + semente * 3, Math.sin(a) * 1.4 + Math.cos(a) * 1.1, 4, semente) * 0.7;
    p.setXYZ(i, x, y * grosso + ruido(x * 0.3, semente, 3) * 0.3, z * grosso);
  }
  g.computeVertexNormals();
  return g;
}

/** Cristal de pontas: um prisma de seis lados torto, com faces duras. Fica em pé, com raio 1. */
export function cristal(semente: number): BufferGeometry {
  const s = new Sorteio(semente);
  const lados = 6;
  const aneis: [number, number][] = [[-1.9, 0], [-1.05, 0.72], [0.55, 1], [1.7 + s.entre(-0.3, 0.3), 0]];
  const pontos = aneis.map(([y, r], n) =>
    Array.from({ length: lados }, (_, i) => {
      const a = (i / lados) * TAU + n * 0.12;
      const k = r * (0.72 + 0.5 * new Sorteio(semente * 31 + i).valor());
      return new Vector3(Math.cos(a) * k, y + (r ? ruido(i * 3.7, n * 5.1, semente) * 0.35 : 0), Math.sin(a) * k * 0.72);
    }));
  const p: number[] = [];
  for (let n = 0; n < aneis.length - 1; n++) {
    for (let i = 0; i < lados; i++) {
      const [a, b, c, d] = [pontos[n]![i]!, pontos[n + 1]![i]!, pontos[n + 1]![(i + 1) % lados]!, pontos[n]![(i + 1) % lados]!];
      if (aneis[n]![1]) p.push(...a.toArray(), ...b.toArray(), ...d.toArray());
      if (aneis[n + 1]![1]) p.push(...b.toArray(), ...c.toArray(), ...d.toArray());
      else if (!aneis[n]![1]) continue;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Cristal lilás de faces duras, meio transparente, com o miolo aceso. Cada face reflete três janelas de
 * luz fixas no mundo: ao girar, uma face inteira acende de branco e apaga.
 */
export function cristalino(cor: ColorRepresentation = '#a598d8', alfa = 0.8): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ color: cor, flatShading: true, shininess: 90, specular: '#ffffff', transparent: true, opacity: alfa });
  m.customProgramCacheKey = () => 'cristalino';
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, { calor: clima.calor });
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDentro;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDentro = position;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float calor;\nvarying vec3 vDentro;')
      .replace(
        '#include <opaque_fragment>',
        `vec3 olho = normalize(vViewPosition);
        float frente = abs(dot(normal, olho));
        vec3 reflexo = (vec4(reflect(-olho, normal), 0.0) * viewMatrix).xyz;
        float janela = smoothstep(0.62, 1.0, dot(reflexo, normalize(vec3(0.4, 0.8, 0.45))))
          + smoothstep(0.7, 1.0, dot(reflexo, normalize(vec3(-0.75, 0.25, 0.6))))
          + smoothstep(0.7, 1.0, dot(reflexo, normalize(vec3(0.5, 0.1, -0.86)))) * 0.8;
        // Planos internos: falhas claras que mudam com o ângulo, como dentro do quartzo.
        float falha = pow(abs(sin(vDentro.y * 0.8 + vDentro.x * 2.2 + vDentro.z * 0.35 + frente * 5.0)), 9.0);
        float miolo = smoothstep(1.15, 0.0, length(vDentro.xz)) * smoothstep(1.5, -0.4, abs(vDentro.y + 0.3));
        float claro = clamp(miolo * 0.6 * frente + falha * 0.3 + janela, 0.0, 1.0);
        vec3 dentro = mix(diffuseColor.rgb * mix(vec3(0.34, 0.3, 0.62), vec3(0.8, 0.8, 1.05), 0.5 + 0.5 * reflexo.y), vec3(0.97, 0.96, 1.0), claro);
        // A lava aparece pelo lado de baixo.
        dentro += vec3(1.0, 0.34, 0.08) * smoothstep(-0.45, -1.0, reflexo.y) * 0.3 * smoothstep(0.55, 0.8, calor);
        outgoingLight = outgoingLight * 0.1 + dentro * (0.62 + 0.45 * frente) + vec3(0.5, 0.44, 1.0) * pow(1.0 - frente, 2.5) * 0.5;
        diffuseColor.a = clamp(diffuseColor.a * (0.55 + 0.45 * pow(1.0 - frente, 1.5)) + claro * 0.5, 0.0, 1.0);
        #include <opaque_fragment>`,
      );
  };
  return m;
}

/** Tufo de cristais que nasce da parede e aponta para +Z, com `comprido` metros. */
export function tufoDeCristais(semente: number, comprido: number): BufferGeometry {
  const s = new Sorteio(semente);
  const partes: BufferGeometry[] = [];
  const lasca = (raio: number, longo: number, x: number, y: number, tombaX: number, tombaY: number) => {
    const corpo = new CylinderGeometry(raio * 0.8, raio, longo, 6, 1, true).translate(0, longo / 2, 0);
    const ponta = new ConeGeometry(raio * 0.8, raio * 2.1, 6, 1, true).translate(0, longo + raio * 1.05, 0);
    partes.push(mergeGeometries([corpo, ponta]).rotateX(Math.PI / 2).rotateX(tombaX).rotateY(tombaY).translate(x, y, 0));
  };
  lasca(0.78, comprido - 1.6, 0, 0, 0, 0);
  // Num tufo comprido a lasca aberta sairia do volume que bate.
  const abre = Math.min(0.3, 1.1 / comprido);
  for (let i = 0; i < 9; i++) lasca(s.entre(0.24, 0.52), comprido * s.entre(0.3, 0.72), s.entre(-0.9, 0.9), s.entre(-0.8, 0.8), s.entre(-abre, abre), s.entre(-abre, abre));
  const g = mergeGeometries(partes).toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

