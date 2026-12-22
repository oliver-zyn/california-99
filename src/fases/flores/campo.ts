import {
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  type IUniform,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { limitar } from '../../motor/contas';
import { criarCanteiro, type Detalhe, pintarDeCima } from './planta';

const LADO = 4;
/** Até quantos metros da câmera vai cada nível de detalhe. */
const ALCANCE = [8.5, 34, 112] as const;
const VARIANTES = 2;
/** Canteiros à vista ao mesmo tempo, por nível e variante. */
const VAGAS = [28, 110, 900] as const;
/** Pontos do corpo que deitam as flores. */
const TOQUES = 5;

/** Elipse da mata no chão: meio e meias-medidas. */
export const MATA = { x: 0, z: 196, meiaX: 82, meiaZ: 104 };

const uniformes = {
  tempo: { value: 0 } as IUniform<number>,
  /** Centro (x, z) e raio da florada, em metros. */
  florada: { value: new Vector3(0, 0, -30) },
  toques: { value: Array.from({ length: TOQUES }, () => new Vector4(0, 0, 0.001, 0)) },
  /** Quanto a mata escurece o chão dela. */
  breu: { value: 0.3 } as IUniform<number>,
  mata: { value: new Vector4(MATA.x, MATA.z, MATA.meiaX, MATA.meiaZ) },
  verde: { value: null } as IUniform<unknown>,
  florido: { value: null } as IUniform<unknown>,
};

const COMUM = /* glsl */ `
  uniform vec3 florada;
  uniform vec4 mata;
  uniform float breu;
  /** 1 dentro da mata, 0 fora. */
  float naMata(vec2 p) {
    return 1.0 - smoothstep(0.86, 1.06, length((p - mata.xy) / mata.zw));
  }`;

function vestirPlantas(p: WebGLProgramParametersWithUniforms): void {
  Object.assign(p.uniforms, uniformes);
  p.vertexShader = p.vertexShader
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
      attribute vec4 centro;
      uniform float tempo;
      uniform vec4 toques[${TOQUES}];
      varying float vSombra, vPetala;
      ${COMUM}`,
    )
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `
      vec3 transformed = position;
      vec2 pe = (instanceMatrix * vec4(centro.x, 0.0, centro.z, 1.0)).xz;
      // A florada abre em onda, a partir de onde ele cai. Cada flor tem a sua pressa.
      float sorte = fract(sin(dot(pe, vec2(12.9898, 78.233))) * 43758.5453);
      float aberta = smoothstep(0.0, 9.0, florada.z - distance(pe, florada.xy) - sorte * 7.0);
      // No fim do alcance ela murcha: canteiro nenhum aparece de repente.
      aberta *= 1.0 - smoothstep(86.0, 106.0, distance(cameraPosition, vec3(pe.x, 0.0, pe.y)));
      float some = mix(1.0, step(sorte, 0.62), naMata(pe));
      // Do vermelho ao amarelo, e folhas mais novas ou mais velhas.
      vColor.rgb *= mix(vec3(mix(0.75, 1.5, fract(sorte * 5.3))), vec3(1.0, mix(0.62, 1.4, pow(fract(sorte * 9.7), 1.6)), 1.0), centro.w);
      // De longe a flor cresce: do tamanho certo, sumiria entre as folhas.
      transformed = mix(transformed, centro.xyz + (transformed - centro.xyz) * aberta * some * (1.0 + 2.4 * smoothstep(5.0, 45.0, cameraPosition.y)), centro.w);
      float alto = transformed.y;
      // Lufadas largas que correm pelo campo e um tremor de cada planta.
      float lufada = 0.5 + 0.5 * sin(pe.x * 0.21 + pe.y * 0.33 - tempo * 1.9 + sin(pe.y * 0.11) * 2.0);
      vec2 anda = vec2(0.5, 0.86) * (lufada * lufada * 0.34 + 0.05) + vec2(sin(tempo * 4.3 + sorte * 40.0), cos(tempo * 3.7 + sorte * 60.0)) * 0.045;
      anda *= alto * smoothstep(0.03, 0.5, alto);
      float baixa = 0.0;
      for (int i = 0; i < ${TOQUES}; i++) {
        vec4 t = toques[i];
        vec2 d = pe - t.xy;
        float dist = length(d);
        float f = (1.0 - smoothstep(t.z * 0.45, t.z, dist)) * t.w;
        anda += d / max(dist, 0.05) * f * alto * 0.85;
        baixa = max(baixa, f);
      }
      vec3 mexe = vec3(anda.x, 0.0, anda.y);
      transformed += mexe * mat3(instanceMatrix);
      transformed.y = alto * (1.0 - baixa * 0.72) - dot(anda, anda) * 0.6;
      vSombra = 1.0 - naMata(pe) * breu;
      vPetala = centro.w;`,
    );
  p.fragmentShader = p.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSombra, vPetala;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vSombra;')
    // A pétala é fina: a luz passa por ela e nem o miolo fica escuro.
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vPetala * mix(0.34, 0.2, 1.0 - vSombra);')
    // Os dois lados da pétala e da folha recebem a mesma luz: elas deixam o sol passar.
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
}

function vestirChao(p: WebGLProgramParametersWithUniforms): void {
  Object.assign(p.uniforms, uniformes);
  p.vertexShader = p.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vChao;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChao = (modelMatrix * vec4(position, 1.0)).xz;');
  p.fragmentShader = p.fragmentShader
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
      varying vec2 vChao;
      uniform sampler2D verde, florido;
      ${COMUM}
      float acaso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float manchas(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + vec2(1, 1)), f.x), f.y);
      }
      vec3 relva(vec2 p, float passo, float flor) {
        // Cada oitava gira um pouco: a repetição não forma linha.
        float a = passo * 1.7;
        vec2 uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / (12.0 * exp2(passo));
        return mix(texture2D(verde, uv).rgb, texture2D(florido, uv).rgb, flor);
      }`,
    )
    .replace(
      '#include <color_fragment>',
      /* glsl */ `
      float d = distance(cameraPosition, vec3(vChao.x, 0.0, vChao.y));
      float flor = smoothstep(0.0, 12.0, florada.z - distance(vChao, florada.xy));
      // O grão tem sempre o mesmo tamanho na tela: conforme ele cai, uma escala dá lugar à outra.
      float nivel = max(0.0, log2(max(d, 1.0) / mix(30.0, 9.0, flor)));
      float n0 = floor(nivel);
      vec3 cor = mix(relva(vChao, n0, flor), relva(vChao, n0 + 1.0, flor), smoothstep(0.25, 1.0, nivel - n0));
      cor += vec3(1.3, 0.36, 0.0) * max(0.0, cor.r - cor.g) * flor;
      float grande = manchas(vChao / 170.0) * 0.6 + manchas(vChao / 47.0) * 0.4;
      cor *= 0.62 + 0.85 * grande;
      cor = mix(cor, cor * vec3(1.25, 1.12, 0.6), smoothstep(0.5, 0.8, manchas(vChao / 330.0 + 7.0)) * 0.7);
      float m = naMata(vChao);
      vec3 copa = vec3(0.02, 0.075, 0.03) * (0.4 + 1.6 * manchas(vChao / 4.5));
      cor = mix(cor, copa, m * smoothstep(24.0, 70.0, d));
      cor *= (1.0 - m * breu) * mix(0.32, 1.0, smoothstep(5.0, 16.0, d));
      diffuseColor.rgb = cor * 1.25;`,
    );
}

/** Campo de papoulas sem fim em volta da câmera, com vento, florada e flores que se deitam. */
export class Campo extends Group {
  readonly #niveis: InstancedMesh[][] = [];
  readonly #frustum = new Frustum();
  readonly #m = new Matrix4();
  readonly #esfera = new Sphere(new Vector3(), LADO * 0.75);
  readonly uniformes = uniformes;

  constructor() {
    super();
    const plantas = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    plantas.onBeforeCompile = vestirPlantas;
    for (const nivel of [0, 1, 2] as Detalhe[]) {
      const malhas = Array.from({ length: VARIANTES }, (_, variante) => {
        const malha = new InstancedMesh(criarCanteiro(variante + 1, LADO, nivel), plantas, VAGAS[nivel]);
        malha.instanceMatrix.setUsage(DynamicDrawUsage);
        malha.frustumCulled = false;
        malha.receiveShadow = nivel < 2;
        malha.count = 0;
        this.add(malha);
        return malha;
      });
      this.#niveis.push(malhas);
    }

    const chao = new MeshLambertMaterial();
    const verde = pintarDeCima(1024, 12, false);
    const florido = pintarDeCima(1024, 12, true);
    uniformes.verde.value = verde;
    uniformes.florido.value = florido;
    chao.userData['texturas'] = [verde, florido];
    chao.onBeforeCompile = vestirChao;
    const plano = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), chao);
    plano.receiveShadow = true;
    plano.frustumCulled = false;
    this.add(plano);
    uniformes.tempo.value = 0;
    uniformes.florada.value.set(0, 0, -30);
    for (const t of uniformes.toques.value) t.set(0, 0, 0.001, 0);
  }

  /** Deita as flores em volta de um ponto do corpo. `forca` 0 solta. */
  tocar(i: number, x: number, z: number, raio: number, forca: number): void {
    uniformes.toques.value[i]!.set(x, z, raio, forca);
  }

  /** Escolhe os canteiros à vista. Chame depois de mover a câmera. */
  atualizar(camera: PerspectiveCamera, dt: number): void {
    uniformes.tempo.value += dt;
    const usados = this.#niveis.map(() => [0, 0]);
    const olho = camera.position;
    if (olho.y < ALCANCE[2]) {
      camera.updateMatrixWorld();
      this.#frustum.setFromProjectionMatrix(this.#m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const alcance = Math.sqrt(ALCANCE[2] ** 2 - olho.y ** 2);
      const [i0, i1] = [Math.floor((olho.x - alcance) / LADO), Math.ceil((olho.x + alcance) / LADO)];
      const [j0, j1] = [Math.floor((olho.z - alcance) / LADO), Math.ceil((olho.z + alcance) / LADO)];
      const e = this.#m.elements;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * LADO;
          const z = j * LADO;
          const d = Math.hypot(x - olho.x, olho.y, z - olho.z);
          if (d > ALCANCE[2]) continue;
          this.#esfera.center.set(x, 0.3, z);
          this.#esfera.radius = LADO * 0.75;
          if (!this.#frustum.intersectsSphere(this.#esfera)) continue;
          const nivel = d < ALCANCE[0] ? 0 : d < ALCANCE[1] ? 1 : 2;
          const sorte = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1)) >>> 0;
          const variante = (sorte >>> 5) % VARIANTES;
          const malha = this.#niveis[nivel]![variante]!;
          const vaga = usados[nivel]![variante]!;
          if (vaga >= VAGAS[nivel]) continue;
          usados[nivel]![variante] = vaga + 1;
          const quarto = ((sorte >>> 9) % 4) * (Math.PI / 2);
          const [c, s] = [Math.round(Math.cos(quarto)), Math.round(Math.sin(quarto))];
          this.#m.identity();
          e[0] = c;
          e[2] = -s;
          e[8] = s;
          e[10] = c;
          e[12] = x;
          e[14] = z;
          malha.setMatrixAt(vaga, this.#m);
        }
      }
    }
    this.#niveis.forEach((malhas, nivel) =>
      malhas.forEach((malha, variante) => {
        malha.count = usados[nivel]![variante]!;
        malha.instanceMatrix.needsUpdate = true;
      }),
    );
  }
}

/** Quanto um ponto está dentro da mata: 0 fora, 1 bem dentro. */
export function dentroDaMata(x: number, z: number, folga = 0): number {
  const r = Math.hypot((x - MATA.x) / (MATA.meiaX + folga), (z - MATA.z) / (MATA.meiaZ + folga));
  return limitar((1.02 - r) / 0.16, 0, 1);
}
export const aoCentroDaMata = new Vector2(MATA.x, MATA.z);
