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

/** Cor em que tudo se perde ao longe: a mesma do pé do céu. */
export const LONGE = '#9aabf4';

/** Mar azul-violeta até o horizonte, com o sol quebrado nas ondas. Anda com a câmera. */
export function criarMar(sol: Vector3): Mesh<PlaneGeometry, ShaderMaterial> {
  const ondas = pintarRelevo(256, (u, v) => fractal(u * 7, v * 7, 5, 61, 7) + 0.35 * Math.abs(ruido(u * 18, v * 9, 62, 9 * 2)), 3.2);
  const material = new ShaderMaterial({
    uniforms: {
      ondas: { value: ondas },
      tempo: { value: 0 },
      sol: { value: sol.clone().normalize() },
      longe: { value: new Color(LONGE) },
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
      uniform float tempo;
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
        float rasante = pow(1.0 - max(dot(n, v), 0.0), 3.6);
        // Fundo violeta, quase preto na sombra da onda; o céu só entra no rasante.
        vec3 fundo = mix(vec3(0.055, 0.04, 0.31), vec3(0.12, 0.12, 0.52), 0.5 + 0.9 * r.y + 0.5 * r.x);
        vec3 cor = mix(fundo, vec3(0.36, 0.44, 0.86), clamp(rasante * 0.85, 0.0, 1.0));
        cor *= 0.94 + 0.12 * c.z + 0.1 * b.x;
        // Riscos brancos onde a onda devolve o sol.
        vec3 meio = normalize(v + sol);
        float brilho = pow(max(dot(n, meio), 0.0), 190.0);
        vec3 largo = normalize(vec3(r.x * 0.35, 1.0, r.y * 0.35));
        brilho = brilho * 1.7 + pow(max(dot(largo, meio), 0.0), 60.0) * 0.16;
        cor += vec3(1.0, 0.97, 0.92) * brilho;
        // O roxo do fundo clareia aos poucos até sumir no pé do céu.
        cor = mix(cor, vec3(0.3, 0.32, 0.8), 0.75 * smoothstep(150.0, 1500.0, d));
        cor = mix(cor, longe, smoothstep(700.0, 4300.0, d));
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

/** Costa ao redor da baía. As duas primeiras recebem as pontas da ponte. */
const COLINAS: Colina[] = [
  { x: -420, z: FIM + 1050, largura: 2700, fundura: 1500, altura: 210 },
  { x: 60, z: -1150, largura: 1900, fundura: 1000, altura: 150 },
  { x: 2500, z: FIM + 2600, largura: 3600, fundura: 1300, altura: 190 },
  { x: -3300, z: 1700, largura: 1500, fundura: 3000, altura: 240 },
  { x: 3900, z: 600, largura: 1400, fundura: 2600, altura: 120 },
  { x: 1150, z: 1650, largura: 520, fundura: 300, altura: 46 },
];

function criarColina(c: Colina, n: number): BufferGeometry {
  const lado = 80;
  const g = new PlaneGeometry(c.largura, c.fundura, lado, lado).rotateX(-Math.PI / 2);
  const p = g.attributes['position']!;
  const cores = new Float32Array(p.count * 3);
  const cor = new Color();
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const r = Math.hypot(x / (c.largura / 2), z / (c.fundura / 2));
    const costa = 1 - degrau(0.42, 0.95, r + 0.34 * fractal(x / 420 + n * 9, z / 420, 4, 71));
    const serra = 0.5 + 0.85 * fractal(x / 520 + n * 5, z / 520, 6, 72);
    // A pista entra no morro por um corte plano.
    const [mx, mz] = [c.x + x - 13.5, c.z + z];
    const corte = n < 2 ? 1 - (1 - degrau(20, 130, Math.abs(mx))) * 0.999 : 1;
    let y = -22 + costa * (16 + Math.max(0, serra) * c.altura);
    const naPista = -MAR - 1.2;
    if (n < 2 && y > naPista) y = naPista + (y - naPista) * corte;
    p.setY(i, y);
    const verde = 0.5 + 0.9 * fractal((mx + 90) / 130, mz / 130, 4, 73);
    const areia = 1 - degrau(3, 11, y);
    cor.set('#45583f').lerp(new Color('#a39b72'), Math.min(1, Math.max(0, verde))).lerp(new Color('#e8e6dc'), areia * 0.8);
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
    const [l, a, f] = [s.entre(24, 60), 30 + (1 - centro) * s.entre(30, 230), s.entre(24, 60)];
    predios.push(new BoxGeometry(l, a, f).translate(3350 + s.entre(-90, 260), MAR + a / 2 + 8, 1050 + (s.chance(0.5) ? 1 : -1) * centro * 1100));
  }
  const cidade = new Mesh(mergeGeometries(predios), new MeshLambertMaterial({ color: '#c9ccd8' }));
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
