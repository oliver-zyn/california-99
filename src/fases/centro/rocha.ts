import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  type IUniform,
  MeshPhongMaterial,
  type MeshPhongMaterialParameters,
  type Texture,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

export interface Pedraria {
  pedra: Texture;
  relevo: Texture;
}

/** Quanto a rocha já está no calor do fundo, de 0 (terra dourada) a 1 (quase preta, com luz de lava). */
export const calor: IUniform<number> = { value: 0 };

/** Rocha com a textura projetada pelos três lados: não estica em parede nenhuma. */
export function rochoso({ pedra, relevo }: Pedraria, porMetro = 0.125, resto: MeshPhongMaterialParameters = {}): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ shininess: 14, specular: '#2a1c12', ...resto });
  m.userData['texturas'] = [pedra, relevo];
  m.customProgramCacheKey = () => `rochoso ${porMetro}`;
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, { pedra: { value: pedra }, relevoDaPedra: { value: relevo }, calor });
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPedra;\nvarying vec3 vEixo;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float maior = 1.0;
        #ifdef USE_INSTANCING
          maior = length(instanceMatrix[0].xyz);
        #endif
        vPedra = position * ${porMetro.toFixed(4)} * maior;
        vEixo = normal;`,
      );
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D pedra, relevoDaPedra;
        uniform float calor;
        varying vec3 vPedra;
        varying vec3 vEixo;
        vec3 pesosDaPedra;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        pesosDaPedra = pow(abs(normalize(vEixo)), vec3(5.0));
        pesosDaPedra /= pesosDaPedra.x + pesosDaPedra.y + pesosDaPedra.z;
        vec3 cor = texture2D(pedra, vPedra.zy).rgb * pesosDaPedra.x + texture2D(pedra, vPedra.xz).rgb * pesosDaPedra.y + texture2D(pedra, vPedra.xy).rgb * pesosDaPedra.z;
        // Manchas largas quebram a repetição.
        float mancha = texture2D(pedra, vPedra.xy * 0.13 + vPedra.z * 0.11).g;
        cor *= 0.55 + mancha * 1.3;
        diffuseColor.rgb *= mix(cor * vec3(1.15, 0.98, 0.72), cor * vec3(0.62, 0.46, 0.4), calor);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 ex = texture2D(relevoDaPedra, vPedra.zy).xy * 2.0 - 1.0;
        vec2 ey = texture2D(relevoDaPedra, vPedra.xz).xy * 2.0 - 1.0;
        vec2 ez = texture2D(relevoDaPedra, vPedra.xy).xy * 2.0 - 1.0;
        vec3 torce = vec3(0.0, ex.y, ex.x) * pesosDaPedra.x + vec3(ey.x, 0.0, ey.y) * pesosDaPedra.y + vec3(ez.x, ez.y, 0.0) * pesosDaPedra.z;
        normal = normalize(normal + (viewMatrix * vec4(torce, 0.0)).xyz * 1.1);`,
      );
  };
  return m;
}

/** Pedregulho de raio 1: bojos, fendas e lados chapados. */
export function pedregulho(semente: number, detalhe = 5): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, detalhe).deleteAttribute('uv').deleteAttribute('normal'));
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

/** Cristal roxo com miolo claro: a borda acende e as faces brilham como vidro. */
export function cristalino(cor: ColorRepresentation = '#8f7be8'): MeshPhongMaterial {
  const m = new MeshPhongMaterial({ color: cor, flatShading: true, shininess: 120, specular: '#ffffff', transparent: true, opacity: 0.94 });
  const base = new Color(cor);
  m.customProgramCacheKey = () => `cristalino ${base.getHexString()}`;
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDentro;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDentro = position;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDentro;')
      .replace(
        '#include <opaque_fragment>',
        `float frente = abs(dot(normal, normalize(vViewPosition)));
        // Planos internos: riscos claros que mudam com o ângulo, como falhas dentro do vidro.
        float falha = abs(sin(vDentro.y * 2.3 + vDentro.x * 4.0 + frente * 5.0));
        float miolo = smoothstep(1.3, 0.0, length(vDentro.xz)) * smoothstep(1.7, -0.6, vDentro.y);
        vec3 dentro = mix(vec3(0.2, 0.14, 0.5), vec3(0.98, 0.95, 1.0), clamp(miolo * 0.75 + pow(falha, 6.0) * 0.45, 0.0, 1.0));
        outgoingLight = outgoingLight * 0.45 + dentro * (0.34 + 0.4 * frente) + vec3(0.55, 0.42, 1.0) * pow(1.0 - frente, 2.5) * 0.7;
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
  for (let i = 0; i < 9; i++) lasca(s.entre(0.24, 0.52), comprido * s.entre(0.3, 0.72), s.entre(-0.9, 0.9), s.entre(-0.8, 0.8), s.entre(-0.3, 0.3), s.entre(-0.3, 0.3));
  const g = mergeGeometries(partes).toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

