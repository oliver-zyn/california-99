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
import { criarCanteiro, type Detalhe, pintarDeCima } from './planta';

const LADO = 4;
/** Até quantos metros da câmera vai cada nível de detalhe. */
const ALCANCE = [6, 15, 26, 37, 55, 80, 112] as const;
const LONGE = ALCANCE[6];
const VARIANTES = 2;
/** Canteiros à vista ao mesmo tempo, por nível e variante. */
const VAGAS = [60, 200, 200, 600, 600, 600, 900] as const;
/** O canteiro de perto tem 120 mil triângulos: nos dois primeiros níveis ele vai em quatro partes, cada uma com a sua distância. */
const EM_QUARTOS = 2;
const QUARTOS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
/** Quanto o vento e o corpo empurram uma planta para fora do lugar. */
const BALANCO = 0.4;
/** Altura da câmera em que as plantas começam a sair do chão. */
const NASCEM = 27;
/** Pontos que mexem nas plantas: o corpo que as deita e os brotos que as empurram. */
export const TOQUES = 8;

/** Quanto das flores some depois da primeira clareira. */
const SEM_FLOR = 0.64;

const criarUniformes = () => ({
  tempo: { value: 0 } as IUniform<number>,
  /** Quanto do campo floriu, de 0 a 1. O laranja entra em manchas, pelo campo inteiro. */
  florada: { value: 0 } as IUniform<number>,
  /** x, z, raio e força de cada ponto que deita as plantas. */
  toques: { value: Array.from({ length: TOQUES }, () => new Vector4(0, 0, 0.001, 0)) },
  /** Quanto a mata fechou a luz, de 0 a 1. */
  breu: { value: 0 } as IUniform<number>,
  /** Z em que as flores começam a rarear, passada a clareira do tombo, e onde a mata já é quase só folha. */
  rareia: { value: new Vector2(8, 34) },
  verde: { value: null } as IUniform<unknown>,
  florido: { value: null } as IUniform<unknown>,
});
type Uniformes = ReturnType<typeof criarUniformes>;

const COMUM = /* glsl */ `
  uniform float florada, breu;
  uniform vec2 rareia;
  float acaso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float manchas(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + vec2(1, 1)), f.x), f.y);
  }
  /** Quanto floriu neste ponto; \`sorte\` é a pressa de cada flor. */
  float floriu(vec2 p, float sorte) {
    float demora = manchas(p / 23.0) * 0.45 + manchas(p / 7.0) * 0.3 + sorte * 0.25;
    return smoothstep(0.0, 0.3, florada * 1.3 - demora);
  }
  /** Parte das flores que falta neste ponto: a mata cresce e, longe da clareira, sobram poucas. */
  float rala(vec2 p) {
    return ${SEM_FLOR.toFixed(2)} * breu * smoothstep(rareia.x, rareia.y, p.y + 9.0 * (manchas(p / 5.0) - 0.5));
  }
  /** Luz que sobra embaixo das copas: poças claras no escuro. */
  float clareira(vec2 p) {
    return 1.0 - breu * (0.6 - 0.5 * smoothstep(0.45, 0.85, manchas(p / 3.1 + 5.0)));
  }`;

function vestirPlantas(p: WebGLProgramParametersWithUniforms, uniformes: Uniformes): void {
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
      float sorte = fract(sin(dot(pe, vec2(12.9898, 78.233))) * 43758.5453);
      float aberta = floriu(pe, sorte);
      // No fim do alcance ela murcha: canteiro nenhum aparece de repente.
      float ate = distance(cameraPosition, vec3(pe.x, 0.0, pe.y));
      aberta *= (1.0 - smoothstep(86.0, 106.0, ate)) * step(0.62 * smoothstep(22.0, 75.0, ate) * (1.0 - smoothstep(4.0, 16.0, cameraPosition.y)), fract(sorte * 31.7));
      float falta = rala(pe);
      aberta *= smoothstep(falta - 0.08, falta, fract(sorte * 17.3));
      // Do vermelho ao amarelo, e folhas mais novas ou mais velhas. Na mata o verde é mais vivo: é ele que cobre o chão.
      vColor.rgb *= mix(vec3(mix(0.7, 1.35, fract(sorte * 5.3))) * mix(vec3(1.0), vec3(2.0, 3.1, 2.0), breu), vec3(1.0, mix(0.75, 1.3, fract(sorte * 9.7)), 1.0), centro.w);
      // De longe a flor cresce: do tamanho certo, sumiria entre as folhas.
      // Flor colada na lente taparia a tela: a menos de meio metro não há nenhuma.
      float naLente = smoothstep(0.5, 0.75, distance(cameraPosition, (instanceMatrix * vec4(centro.xyz, 1.0)).xyz));
      // Do alto o campo é só a textura do chão: as plantas saem dela, uma a uma, nos últimos metros.
      float saiu = 1.0 - smoothstep(16.0, 26.0, cameraPosition.y + sorte * 9.0);
      transformed = centro.xyz + (transformed - centro.xyz) * saiu * (1.0 + mix(0.35, 2.2, centro.w) * smoothstep(3.0, 18.0, cameraPosition.y)) * mix(1.0, aberta * naLente, centro.w);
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
      vSombra = mix(clareira(pe), 1.0 - breu * 0.15, centro.w * 0.55);
      vPetala = centro.w;`,
    );
  p.fragmentShader = p.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSombra, vPetala;\nuniform float breu;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vSombra;')
    // A pétala é fina: a luz passa por ela e nem o miolo fica escuro.
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.0 + 0.12 * breu, 1.0) * vPetala * (0.34 + 0.22 * breu);')
    // Os dois lados da pétala e da folha recebem a mesma luz: elas deixam o sol passar.
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
}

function vestirChao(p: WebGLProgramParametersWithUniforms, uniformes: Uniformes): void {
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
      float flor = floriu(vChao, 0.5) * (1.0 - rala(vChao)) * (1.0 - 0.6 * smoothstep(25.0, 90.0, d) * (1.0 - smoothstep(4.0, 30.0, cameraPosition.y)));
      // O grão cresce na tela conforme ele cai, mas nunca some de tão miúdo nem vira borrão.
      float nivel = max(0.0, mix(0.72 * log2(max(d, 1.0) / 26.0), 1.0 + 0.5 * log2(max(d, 1.0) / 11.0), smoothstep(6.0, 20.0, cameraPosition.y)));
      float n0 = floor(nivel);
      vec3 cor = mix(relva(vChao, n0, flor), relva(vChao, n0 + 1.0, flor), smoothstep(0.2, 1.0, nivel - n0));
      cor += vec3(1.5, 0.27, 0.0) * max(0.0, cor.r - cor.g) * flor;
      // Manchas de tamanho fixo no chão: são elas que chegam correndo.
      float grande = manchas(vChao / 90.0) * 0.4 + manchas(vChao / 31.0 + 3.0) * 0.32 + manchas(vChao / 9.0 + 9.0) * 0.28;
      cor *= 0.35 + 1.35 * grande;
      cor = mix(cor, cor * vec3(1.35, 1.1, 0.6), smoothstep(0.45, 0.8, manchas(vChao / 55.0 + 7.0)) * 0.7);
      cor *= clareira(vChao) * mix(0.3, 1.0, smoothstep(4.0, 15.0, d)) * mix(vec3(1.0), vec3(1.5, 2.0, 1.4), breu * (1.0 - flor));
      diffuseColor.rgb = cor * mix(vec3(1.25), vec3(3.1, 1.75, 1.4), smoothstep(6.0, 24.0, cameraPosition.y));`,
    );
}

/** Campo de papoulas sem fim em volta da câmera, com vento, florada e flores que se deitam. */
export class Campo extends Group {
  /** Malhas de cada nível e variante: quatro quartos nos níveis de perto, uma só nos outros. */
  readonly #niveis: InstancedMesh[][][] = [];
  readonly #frustum = new Frustum();
  readonly #m = new Matrix4();
  readonly #esfera = new Sphere();
  readonly #frente = new Vector3();
  readonly uniformes = criarUniformes();

  constructor() {
    super();
    const plantas = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    plantas.onBeforeCompile = p => vestirPlantas(p, this.uniformes);
    for (const nivel of [0, 1, 2, 3, 4, 5, 6] as Detalhe[]) {
      const variantes = Array.from({ length: VARIANTES }, (_, variante) =>
        (nivel < EM_QUARTOS ? QUARTOS : [undefined]).map(quarto => {
          const malha = new InstancedMesh(criarCanteiro(variante + 1, LADO, nivel, quarto), plantas, VAGAS[nivel]);
          malha.geometry.computeBoundingSphere();
          malha.instanceMatrix.setUsage(DynamicDrawUsage);
          malha.frustumCulled = false;
          malha.receiveShadow = nivel < 3;
          malha.count = 0;
          this.add(malha);
          return malha;
        }),
      );
      this.#niveis.push(variantes);
    }

    const chao = new MeshLambertMaterial();
    const verde = pintarDeCima(1024, 12, false);
    const florido = pintarDeCima(1024, 12, true);
    this.uniformes.verde.value = verde;
    this.uniformes.florido.value = florido;
    chao.userData['texturas'] = [verde, florido];
    chao.onBeforeCompile = p => vestirChao(p, this.uniformes);
    const plano = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), chao);
    plano.receiveShadow = true;
    plano.frustumCulled = false;
    this.add(plano);
  }

  /** Deita as flores em volta de um ponto do corpo. `forca` 0 solta. */
  tocar(i: number, x: number, z: number, raio: number, forca: number): void {
    this.uniformes.toques.value[i]!.set(x, z, raio, forca);
  }

  /** Mais uma cópia da malha, no lugar que está em `#m`. */
  #por(nivel: number, malha: InstancedMesh): void {
    if (malha.count < VAGAS[nivel]!) malha.setMatrixAt(malha.count++, this.#m);
  }

  /** Escolhe os canteiros à vista. `nevoa` é a distância em que ela fecha. Chame depois de mover a câmera. */
  atualizar(camera: PerspectiveCamera, dt: number, nevoa = Infinity): void {
    this.uniformes.tempo.value += dt;
    for (const malha of this.#niveis.flat(2)) malha.count = 0;
    const olho = camera.position;
    if (olho.y < NASCEM) {
      camera.updateMatrixWorld();
      this.#frustum.setFromProjectionMatrix(this.#m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const frente = camera.getWorldDirection(this.#frente);
      // Do alto a planta cresce e se vê de cima: as mais simples só entram com a câmera perto do chão.
      const alto = Math.max(0, olho.y - 3) * 4;
      const alcance = Math.sqrt(LONGE ** 2 - olho.y ** 2);
      const [i0, i1] = [Math.floor((olho.x - alcance) / LADO), Math.ceil((olho.x + alcance) / LADO)];
      const [j0, j1] = [Math.floor((olho.z - alcance) / LADO), Math.ceil((olho.z + alcance) / LADO)];
      const e = this.#m.elements;
      const raio = LADO * 0.75;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * LADO;
          const z = j * LADO;
          const d = Math.hypot(x - olho.x, olho.y, z - olho.z);
          if (d > LONGE) continue;
          this.#esfera.center.set(x, 0.3, z);
          this.#esfera.radius = raio;
          // Depois da névoa fechada a planta tem a cor exata do chão atrás dela.
          if ((x - olho.x) * frente.x + (0.3 - olho.y) * frente.y + (z - olho.z) * frente.z - raio > nevoa) continue;
          if (!this.#frustum.intersectsSphere(this.#esfera)) continue;
          const nivel = ALCANCE.findIndex((ate, n) => d <= ate + (n < 3 ? 0 : alto));
          const sorte = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1)) >>> 0;
          const quarto = ((sorte >>> 9) % 4) * (Math.PI / 2);
          const [c, s] = [Math.round(Math.cos(quarto)), Math.round(Math.sin(quarto))];
          this.#m.identity();
          e[0] = c;
          e[2] = -s;
          e[8] = s;
          e[10] = c;
          e[12] = x;
          e[14] = z;
          const variante = (sorte >>> 5) % VARIANTES;
          if (nivel >= EM_QUARTOS) {
            this.#por(nivel, this.#niveis[nivel]![variante]![0]!);
            continue;
          }
          for (const [n, [qx, qz]] of QUARTOS.entries()) {
            const [mx, mz] = [x + (qx * c + qz * s) * (LADO / 4), z + (qz * c - qx * s) * (LADO / 4)];
            const perto = Math.hypot(mx - olho.x, olho.y, mz - olho.z) <= ALCANCE[0] ? 0 : 1;
            const malha = this.#niveis[perto]![variante]![n]!;
            this.#esfera.copy(malha.geometry.boundingSphere!).applyMatrix4(this.#m).radius += BALANCO;
            if (this.#frustum.intersectsSphere(this.#esfera)) this.#por(perto, malha);
          }
        }
      }
    }
    for (const malha of this.#niveis.flat(2)) malha.instanceMatrix.needsUpdate = true;
  }
}
