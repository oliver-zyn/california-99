import {
  BackSide,
  Color,
  type ColorRepresentation,
  type DataTexture,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { limitar } from '../contas';
import { fractal } from '../sorteio';
import { compartilhar, pintarTextura } from './texturas';

let nuvens: DataTexture | null = null;

/** Nuvens gordas com luz de cima. Vermelho é a densidade; verde, a luz. */
export function texturaDeNuvens(): DataTexture {
  if (nuvens) return nuvens;
  const l = 1024;
  const a = 512;
  const densidade = new Float32Array(l * a);
  const altura = new Float32Array(l * a);
  for (let j = 0; j < a; j++) {
    for (let i = 0; i < l; i++) {
      const u = (i / l) * 8;
      const v = (j / a) * 4;
      const torce = fractal(u, v, 3, 5, 8, 4) * 0.5;
      // Bolhas: o módulo do ruído, virado para cima, dá a borda de couve-flor.
      const bolhas = Math.abs(fractal(u + torce, v + torce, 5, 21, 8, 4)) * 1.5;
      const forma = fractal(u * 0.5, v * 0.5, 2, 40, 4, 2) * 1.5 + 0.5;
      const h = forma * 0.8 + bolhas * 0.75 - 0.12 + fractal(u * 4, v * 4, 3, 60, 32, 16) * 0.1;
      altura[j * l + i] = Math.max(h, 0);
      densidade[j * l + i] = limitar(h, 0, 1);
    }
  }
  const ler = (mapa: Float32Array) => (i: number, j: number) => mapa[((j + a) % a) * l + ((i + l) % l)]!;
  const em = ler(densidade);
  // O miolo da nuvem é todo opaco: o relevo dele vem da altura, que não para em 1.
  const alto = ler(altura);
  nuvens = pintarTextura(l, a, (u, v) => {
    const i = Math.round(u * l);
    const j = Math.round(v * a);
    let acima = 0;
    for (let k = 1; k <= 5; k++) acima += em(i - k * 2, j + k * 5);
    const luz = limitar(1.08 - (acima / 5) * 0.75 + (alto(i, j) - alto(i - 2, j + 3)) * 1.6, 0, 1);
    return [em(i, j), luz, 0];
  });
  return compartilhar(nuvens);
}

export interface OpcoesCeu {
  topo: ColorRepresentation;
  horizonte: ColorRepresentation;
  nuvem?: ColorRepresentation;
  sombraDaNuvem?: ColorRepresentation;
  /** De 0 (limpo) a 1 (coberto). */
  cobertura?: number;
  /** Direção até o sol. Sem ela, não há clarão. */
  sol?: Vector3;
  corDoSol?: ColorRepresentation;
  /** Quantas vezes a nuvem se repete em volta. */
  repeticao?: number;
}

export type Ceu = Mesh<SphereGeometry, ShaderMaterial>;

/** Céu com nuvens em volta da câmera. Basta pôr na cena; `material.uniforms.deslocar` move as nuvens. */
export function criarCeu(o: OpcoesCeu): Ceu {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      topo: { value: new Color(o.topo) },
      horizonte: { value: new Color(o.horizonte) },
      nuvem: { value: new Color(o.nuvem ?? '#ffffff') },
      sombra: { value: new Color(o.sombraDaNuvem ?? '#8d97d8') },
      cobertura: { value: o.cobertura ?? 0.5 },
      sol: { value: (o.sol ?? new Vector3(0, -1, 0)).clone().normalize() },
      corDoSol: { value: new Color(o.corDoSol ?? '#fff3da') },
      forcaDoSol: { value: o.sol ? 1 : 0 },
      repeticao: { value: o.repeticao ?? 2 },
      deslocar: { value: 0 },
      mapa: { value: texturaDeNuvens() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirecao;
      void main() {
        vDirecao = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDirecao;
      uniform vec3 topo, horizonte, nuvem, sombra, corDoSol, sol;
      uniform float cobertura, forcaDoSol, repeticao, deslocar;
      uniform sampler2D mapa;
      void main() {
        vec3 d = normalize(vDirecao);
        float alto = clamp(d.y, -0.2, 1.0);
        vec3 cor = mix(horizonte, topo, smoothstep(-0.05, 0.75, alto));
        // As derivadas saltam onde o ângulo dá a volta: o nível de mipmap vem da direção.
        vec2 uv = vec2(atan(d.x, d.z) / 6.2831853 * repeticao + deslocar, asin(clamp(d.y, -1.0, 1.0)) * 0.42 * repeticao + 0.1);
        vec4 n = textureLod(mapa, uv, 0.0);
        // Perto do zênite as voltas se fecham e riscariam a nuvem: ali ela vem de um plano.
        float zenite = smoothstep(0.72, 0.9, d.y);
        if (zenite > 0.0) n = mix(n, textureLod(mapa, d.xz * vec2(0.22, 0.44) * repeticao + vec2(deslocar + 0.37, 0.61), 0.0), zenite);
        float corte = 1.0 - cobertura;
        float densa = smoothstep(corte, corte + 0.45, n.r);
        vec3 corNuvem = mix(sombra, nuvem, n.g);
        float perto = max(dot(d, sol), 0.0);
        corNuvem = mix(corNuvem, corDoSol, forcaDoSol * pow(perto, 6.0) * 0.8);
        cor = mix(cor, corNuvem, densa * smoothstep(-0.12, 0.06, d.y) * 0.95);
        cor += corDoSol * forcaDoSol * (pow(perto, 900.0) * 2.0 + pow(perto, 40.0) * 0.55 + pow(perto, 6.0) * 0.16);
        gl_FragColor = vec4(cor, 1.0);
      }`,
  });
  const ceu = new Mesh(new SphereGeometry(1, 48, 32), material);
  ceu.frustumCulled = false;
  ceu.renderOrder = -1000;
  return ceu;
}
