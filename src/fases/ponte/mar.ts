import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  type Object3D,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { degrau } from '../../motor/contas';
import { pintarRelevo } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { FIM, MAR } from './cabo';
import { PISTA } from './estrutura';

/** Cor em que tudo se perde ao longe: a mesma do pé do céu. */
export const LONGE = '#8eabfb';

/** Metros em que a névoa cobre dois terços do que está atrás dela. */
const NEVOA = 1150;

/** Da metade do vão em diante, o aço da ponte perde o laranja e fica violeta: é o que dá o tamanho dela. */
const AR = /* glsl */ `gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.24, 0.2, 0.58), 0.8 * smoothstep(70.0, 360.0, vFogDepth));`;

/** Claridade fria que volta do mar e do céu para a face do aço que está na sombra. */
const REBOTE = /* glsl */ `
  vec3 nRebote = inverseTransformDirection(normal, viewMatrix);
  float rebote = 0.5 + 0.5 * dot(nRebote, normalize(vec3(0.2, -0.45, 0.86)));
  totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.24, 0.29, 0.48) + vec3(0.016, 0.018, 0.06)) * rebote * rebote;`;

/**
 * Troca a névoa em linha reta do Three.js por uma que começa perto e nunca acaba: a torre do fundo fica violeta.
 * O que é do motor (personagens) serve a outras cenas e fica como está.
 */
export function enevoar(raiz: Object3D): void {
  const feitos = new Set<Material>();
  raiz.traverse(o => {
    const m = (o as Mesh).material as Material | undefined;
    if (!m || Array.isArray(m) || feitos.has(m) || !('fog' in m) || !m.fog || m.userData['compartilhado']) return;
    feitos.add(m);
    const { ar, rebote } = m.userData;
    m.onBeforeCompile = p => {
      if (rebote) p.fragmentShader = p.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${REBOTE}`);
      p.fragmentShader = p.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          ${ar ? AR : ''}
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-vFogDepth / ${NEVOA.toFixed(1)}));
        #endif`,
      );
    };
    m.customProgramCacheKey = () => `nevoa-da-ponte${ar ? '-ar' : ''}${rebote ? '-rebote' : ''}`;
  });
}

/** Mar azul-violeta até o horizonte, com o sol quebrado nas ondas. Anda com a câmera. */
export function criarMar(sol: Vector3): Mesh<PlaneGeometry, ShaderMaterial> {
  const ondas = pintarRelevo(256, (u, v) => fractal(u * 7, v * 7, 5, 61, 7) + 0.35 * Math.abs(ruido(u * 18, v * 9, 62, 9 * 2)), 3.2);
  const material = new ShaderMaterial({
    uniforms: {
      ondas: { value: ondas },
      tempo: { value: 0 },
      sol: { value: sol.clone().normalize() },
      longe: { value: new Color(LONGE) },
      riscos: { value: 0 },
      corrida: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vMundo;
      void main() {
        vec4 m = modelMatrix * vec4(position, 1.0);
        vMundo = m.xyz;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D ondas;
      uniform float tempo, riscos, corrida;
      uniform vec3 sol, longe;
      varying vec3 vMundo;
      vec3 onda(vec2 p, float metros, vec2 corrente) {
        return texture2D(ondas, p / metros + corrente * tempo).xyz * 2.0 - 1.0;
      }
      void main() {
        vec3 paraOlho = cameraPosition - vMundo;
        float d = length(paraOlho);
        vec3 v = paraOlho / d;
        vec2 p = vMundo.xz;
        vec3 a = onda(p, 38.0, vec2(0.018, 0.026));
        vec3 b = onda(p.yx, 131.0, vec2(-0.008, 0.006));
        vec3 c = onda(p, 640.0, vec2(0.0012, 0.0007));
        float perto = exp(-d / 420.0);
        vec2 r = a.xy * (0.03 + 0.2 * perto) + b.xy * 0.11 + c.xy * 0.07;
        vec3 n = normalize(vec3(r.x, 1.0, r.y));
        // De cima ele é quase preto; quanto mais rasante o olhar, mais céu e mais névoa.
        float desce = v.y / 0.165;
        float ceu = 1.0 / (1.0 + pow(desce, 2.3));
        vec3 fundo = mix(vec3(0.045, 0.035, 0.24), vec3(0.085, 0.085, 0.4), clamp(0.45 + 1.1 * r.y + 0.6 * r.x, 0.0, 1.0));
        float rasante = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 cor = mix(fundo, vec3(0.3, 0.36, 0.8), rasante * 0.5 * perto);
        // Manchas largas de corrente, que quebram o azul por igual.
        cor *= 1.0 + 0.22 * c.z * c.x + 0.16 * b.x;
        cor = mix(cor, longe, ceu * (0.97 + 0.12 * c.x * (1.0 - ceu)));
        // Riscos brancos onde a onda devolve o sol.
        vec3 meio = normalize(v + sol);
        float brilho = pow(max(dot(n, meio), 0.0), 190.0);
        vec3 largo = normalize(vec3(r.x * 0.35, 1.0, r.y * 0.35));
        brilho = brilho * 1.7 + pow(max(dot(largo, meio), 0.0), 60.0) * 0.16;
        cor += vec3(1.0, 0.97, 0.92) * brilho * (1.0 - riscos * 0.6);
        // Na descida, a espuma corre para trás e estica como num borrão.
        if (riscos > 0.003) {
          vec2 e = vec2(p.x, p.y + corrida);
          float fio = texture2D(ondas, vec2(e.x / 88.0, e.y / 1400.0)).x;
          float corte = texture2D(ondas, vec2(e.x / 210.0 + 0.31, e.y / 700.0)).y;
          float onde = smoothstep(0.42, 0.62, texture2D(ondas, vec2(e.x / 1900.0, e.y / 2800.0 + 0.2)).x);
          float espuma = smoothstep(0.56, 0.74, fio) * smoothstep(0.4, 0.56, corte) * (0.3 + 0.7 * onde);
          cor = mix(cor, vec3(0.93, 0.92, 1.0), espuma * riscos * 0.9 * (1.0 - smoothstep(500.0, 1700.0, d)));
        }
        gl_FragColor = vec4(cor, 1.0);
      }`,
  });
  material.userData['texturas'] = [ondas];
  const mar = new Mesh(new PlaneGeometry(18000, 18000, 1, 1).rotateX(-Math.PI / 2), material);
  mar.position.y = MAR;
  mar.frustumCulled = false;
  return mar;
}

interface Colina {
  x: number;
  z: number;
  largura: number;
  fundura: number;
  altura: number;
}

/** Costa ao redor da baía, baixa e larga. As duas primeiras recebem as pontas da ponte. */
const COLINAS: Colina[] = [
  { x: -300, z: FIM + 1250, largura: 3000, fundura: 1900, altura: 84 },
  { x: 60, z: -1250, largura: 2300, fundura: 1200, altura: 70 },
  { x: -1750, z: FIM + 700, largura: 1900, fundura: 1300, altura: 34 },
  { x: 2500, z: FIM + 2300, largura: 3900, fundura: 1500, altura: 70 },
  { x: -3300, z: 1500, largura: 1700, fundura: 3200, altura: 80 },
  { x: 3700, z: 500, largura: 1700, fundura: 2900, altura: 52 },
  { x: 1250, z: 1500, largura: 760, fundura: 420, altura: 22 },
  { x: -980, z: 620, largura: 520, fundura: 300, altura: 15 },
];
const MATA = new Color('#232c4e');
const CAMPO = new Color('#5d7480');
const AREIA = new Color('#e6ecf6');

function criarColina(c: Colina, n: number): BufferGeometry {
  const lado = 110;
  const g = new PlaneGeometry(c.largura, c.fundura, lado, lado).rotateX(-Math.PI / 2);
  const p = g.attributes['position']!;
  const cores = new Float32Array(p.count * 3);
  const cor = new Color();
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const r = Math.hypot(x / (c.largura / 2), z / (c.fundura / 2));
    // Enseadas e pontas: o contorno nunca é uma elipse.
    const recorte = 0.36 * fractal(x / 420 + n * 9, z / 420, 5, 71) + 0.1 * fractal(x / 90 + n * 3, z / 90, 3, 74);
    const costa = 1 - degrau(0.5, 0.92, r + recorte);
    const serra = 0.42 + 0.95 * fractal(x / 560 + n * 5, z / 560, 6, 72);
    // A pista entra no morro por um corte plano.
    const [mx, mz] = [c.x + x - 13.5, c.z + z];
    const corte = n < 2 ? 1 - (1 - degrau(20, 130, Math.abs(mx))) * 0.999 : 1;
    let y = -9 + costa * (13 + Math.max(0, serra) ** 1.4 * c.altura);
    const naPista = -MAR - 1.2;
    if (n < 2 && Math.abs(mx) < 130) y += (naPista - y) * (1 - degrau(20, 130, Math.abs(mx))) * degrau(0.1, 0.5, costa);
    if (n < 2 && y > naPista) y = naPista + (y - naPista) * corte;
    // Onde a pista acaba o morro volta a subir, por cima do túnel.
    if (n === 0) y += 40 * (1 - degrau(24, 260, Math.abs(mx))) * degrau(0, 55, mz - PISTA.ate) * (1 - degrau(180, 460, mz - PISTA.ate));
    p.setY(i, y);
    const mancha = fractal((mx + 90) / 210, mz / 150, 5, 73);
    cor.copy(MATA).lerp(CAMPO, degrau(-0.16, 0.3, mancha));
    cor.lerp(AREIA, (1 - degrau(0.4, 1.6, y)) * 0.85 + 0.22 * degrau(0.3, 0.5, mancha));
    cor.toArray(cores, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(cores, 3));
  g.computeVertexNormals();
  return g.translate(c.x, MAR, c.z);
}

export function criarCosta(): Group {
  const costa = new Group();
  const terra = new Mesh(mergeGeometries(COLINAS.map(criarColina)), new MeshLambertMaterial({ vertexColors: true }));
  terra.frustumCulled = false;
  // Cidade clara no pé das colinas da esquerda.
  const s = new Sorteio(404);
  const predios: BufferGeometry[] = [];
  for (let i = 0; i < 150; i++) {
    const centro = s.valor() ** 2;
    const [l, a, f] = [s.entre(24, 60), 14 + (1 - centro) * s.entre(14, 120), s.entre(24, 60)];
    predios.push(new BoxGeometry(l, a, f).translate(3350 + s.entre(-90, 260), MAR + a / 2 + 8, 1050 + (s.chance(0.5) ? 1 : -1) * centro * 1100));
  }
  const cidade = new Mesh(mergeGeometries(predios), new MeshLambertMaterial({ color: '#aeb6d2' }));
  cidade.frustumCulled = false;
  costa.add(terra, cidade);
  return costa;
}

const CIMA = new Vector3(0, 1, 0);

/** Veleiros e navios cargueiros parados na baía, com esteira. */
export function criarBarcos(semente: number): Group {
  const s = new Sorteio(semente + 88);
  const barcos = new Group();
  const vela = new BufferGeometry();
  vela.setAttribute('position', new BufferAttribute(new Float32Array([0, 1, 0, 0, 12, 0, -5.4, 1, 0, 0.4, 1, 0, 0.4, 10, 0, 3.6, 1, 0]), 3));
  vela.computeVertexNormals();
  const casco = new ConeGeometry(1.3, 11, 6).rotateZ(Math.PI / 2).scale(1, 0.6, 1).toNonIndexed();
  casco.deleteAttribute('uv');
  const veleiro = mergeGeometries([vela, casco]);
  const quantos = 20;
  const velas = new InstancedMesh(veleiro, new MeshBasicMaterial({ color: '#eef0fb', side: DoubleSide }), quantos);
  const m = new Matrix4();
  const q = new Quaternion();
  const esteiras: BufferGeometry[] = [];
  for (let i = 0; i < quantos; i++) {
    const lado = s.chance(0.6) ? -1 : 1;
    const x = lado * s.entre(110, 900) + 13;
    const z = s.entre(-200, FIM + 200);
    q.setFromAxisAngle(CIMA, s.entre(0, 6.3));
    const t = s.entre(0.9, 1.5);
    velas.setMatrixAt(i, m.compose(new Vector3(x, MAR, z), q, new Vector3(t, t, t)));
  }
  const cargueiro = (cor: string) => {
    const g = new Group();
    const parte = (l: number, a: number, f: number, x: number, y: number, tinta: string) => {
      const malha = new Mesh(new BoxGeometry(l, a, f), new MeshLambertMaterial({ color: tinta }));
      malha.position.set(x, y, 0);
      g.add(malha);
    };
    parte(170, 10, 24, 0, 4, cor);
    parte(14, 20, 20, -70, 16, '#d8dbe6');
    for (let i = 0; i < 6; i++) parte(18, 5 + (i % 3) * 3, 20, -44 + i * 21, 12, ['#5a6a9a', '#8a4a44', '#6f7890'][i % 3]!);
    return g;
  };
  for (const [x, z, giro, cor] of [[620, 700, 0.3, '#39406e'], [-900, 1250, -0.5, '#454a78']] as const) {
    const navio = cargueiro(cor);
    navio.position.set(x, MAR, z);
    navio.rotation.y = giro;
    barcos.add(navio);
    esteiras.push(new PlaneGeometry(420, 26).rotateX(-Math.PI / 2).translate(-290, 0, 0).rotateY(giro).translate(x, MAR + 0.4, z));
  }
  const espuma = new Mesh(
    mergeGeometries(esteiras),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; void main() { float l = abs(vUv.y - 0.5) * 2.0; float a = smoothstep(0.0, 1.0, vUv.x) * (1.0 - smoothstep(vUv.x * -0.7 + 0.8, 1.0, l)); gl_FragColor = vec4(0.62, 0.68, 0.98, a * 0.5); }`,
    }),
  );
  velas.frustumCulled = espuma.frustumCulled = false;
  barcos.add(velas, espuma);
  return barcos;
}
