import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  type ColorRepresentation,
  CylinderGeometry,
  type DataTexture,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { comReflexo } from './fachadas';
import { CORES_DE_BALAO, DIRIGIVEL, DISCO_ALTO, type Voador } from './percurso';

const m4 = new Matrix4();
const q4 = new Quaternion();
const e4 = new Euler();
const um = new Vector3();
const lugar = new Vector3();

/** Pinta a peça inteira de uma cor, ou ponto a ponto, e tira o que atrapalha a junção. */
function pintada(g: BufferGeometry, cor: ColorRepresentation | ((x: number, y: number, z: number, i: number) => Color)): BufferGeometry {
  const solta = g.index ? g.toNonIndexed() : g;
  solta.deleteAttribute('uv');
  const pos = solta.attributes['position']!;
  const cores = new Float32Array(pos.count * 3);
  const c = typeof cor === 'function' ? null : new Color(cor);
  for (let i = 0; i < pos.count; i++) (c ?? (cor as (x: number, y: number, z: number, i: number) => Color)(pos.getX(i), pos.getY(i), pos.getZ(i), i)).toArray(cores, i * 3);
  solta.setAttribute('color', new BufferAttribute(cores, 3));
  return solta;
}

function haste(a: Vector3, b: Vector3, r0: number, r1 = r0, lados = 8): BufferGeometry {
  const d = b.clone().sub(a);
  const g = new CylinderGeometry(r1, r0, d.length(), lados);
  q4.setFromUnitVectors(um.set(0, 1, 0), d.normalize());
  return g.applyMatrix4(m4.makeRotationFromQuaternion(q4)).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Peça brilhante com reflexo do panorama, colorida por vértice. */
const lustroso = (panorama: DataTexture, forca: number, liso = 40) =>
  comReflexo(new MeshPhongMaterial({ vertexColors: true, shininess: liso, specular: '#777f98' }), panorama, `lustroso-${forca}`, q => {
    q.fragmentShader = q.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      vec3 olhar = normalize(vMundo - cameraPosition);
      vec3 nM = normalize(vNormalDoMundo) * (gl_FrontFacing ? 1.0 : -1.0);
      float rasante = pow(1.0 - clamp(-dot(olhar, nM), 0.0, 1.0), 3.0);
      outgoingLight += refletir(reflect(olhar, nM), 3.0) * (${forca.toFixed(2)} + ${(forca * 2).toFixed(2)} * rasante);
      #include <opaque_fragment>`,
    );
  });

const PALETAS: readonly (readonly string[])[] = [
  ['#c4122f', '#1e2fb8', '#8a1590', '#e8447a', '#1b1c86', '#c4122f', '#6fd0d8'],
  ['#25d22a', '#0f3fd0', '#b8ee20', '#12a35c', '#0a2a9c', '#5cf03a'],
  ['#f2701c', '#e23a1a', '#f9a52a', '#e8541c'],
  ['#e01e86', '#7a1fb4', '#f4d3ee', '#c1107a', '#5a1aa0'],
  ['#17b2a4', '#eef6ea', '#1c62d6', '#2fd08a'],
];

/** Balão de raio 1, com gomos estufados, saia e cesto. */
function geometriaDoBalao(paleta: number): BufferGeometry {
  const gomos = 24;
  const cores = PALETAS[paleta]!.map(c => new Color(c));
  const perfil: Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI;
    // Redondo em cima e afunilado embaixo.
    const baixo = degrau(0.45, 1, i / 26);
    const y = Math.cos(a) * (1 + 0.42 * baixo);
    const r = Math.sin(a) * (1 - 0.12 * baixo) + 0.24 * degrau(0.86, 1, i / 26);
    perfil.push(new Vector2(Math.max(0.001, r), y));
  }
  const pano = new LatheGeometry(perfil.reverse(), gomos * 4);
  const pos = pano.attributes['position']!;
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = [pos.getX(i), pos.getZ(i)];
    const estufa = Math.abs(Math.sin((Math.atan2(x, z) * gomos) / 2));
    const k = 1 + 0.055 * (estufa ** 0.7 - 0.6);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  pano.computeVertexNormals();
  const cor = new Color();
  const azul = new Color('#26209c');
  const solto = pano.toNonIndexed();
  const centro = (i: number) => {
    // Cor por triângulo: a costura entre gomos fica reta.
    const p = solto.attributes['position']!;
    const t = Math.floor(i / 3) * 3;
    return [(p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3] as const;
  };
  const partes = [
    pintada(solto, (_x, y, _z, i) => {
      const [cx, cz] = centro(i);
      const gomo = Math.floor(((Math.atan2(cx, cz) + TAU) / TAU) * gomos) % gomos;
      cor.copy(cores[gomo % cores.length]!);
      if (paleta === 2) cor.lerp(azul, degrau(0.25, -0.75, y));
      if (paleta === 1) cor.lerp(azul, 0.7 * degrau(0.55, 0.05, Math.abs(y - 0.15)));
      return cor;
    }),
    pintada(new CylinderGeometry(0.25, 0.2, 0.16, 20, 1, true).translate(0, -1.5, 0), '#e07a1c'),
    pintada(new BoxGeometry(0.34, 0.26, 0.34).translate(0, -2.02, 0), '#4a3a2c'),
    pintada(new BoxGeometry(0.38, 0.045, 0.38).translate(0, -1.88, 0), '#8c7352'),
  ];
  for (const a of [-1, 1]) for (const b of [-1, 1]) partes.push(pintada(haste(v3(a * 0.16, -1.88, b * 0.16), v3(a * 0.15, -1.52, b * 0.15), 0.008, 0.008, 5), '#2c2c34'));
  return mergeGeometries(partes);
}

/** Perfil do disco de raio 1, da borda ao alto: prato em cima, cúpula em degraus e casco raso embaixo. */
const PRATO: readonly (readonly [number, number])[] = [
  [0.001, -0.15], [0.16, -0.149], [0.3, -0.145], [0.46, -0.13], [0.62, -0.11], [0.76, -0.08], [0.86, -0.052], [0.92, -0.032], [0.955, -0.016], [0.976, -0.004], [0.985, 0.006], [0.985, 0.049], [0.972, 0.061], [0.93, 0.077], [0.72, 0.125],
  [0.7, 0.14], [0.5, 0.185], [0.34, 0.215], [0.31, 0.222], [0.3, 0.25], [0.27, 0.29], [0.2, 0.33], [0.18, 0.335], [0.17, 0.352], [0.09, 0.375], [0.001, 0.38],
];

export function geometriaDoDisco(): BufferGeometry {
  // Perfil repetido nas quinas: o Lathe daria normal macia onde o clipe tem aresta.
  const pontos = PRATO.flatMap(([r, y], i) => (i > 10 && i < PRATO.length - 1 ? [new Vector2(r, y), new Vector2(r + 1e-4, y + 1e-4)] : [new Vector2(r, y)]));
  const casco = new LatheGeometry(pontos, 120);
  const claro = new Color('#454954');
  const fundo = new Color('#a3b0b4');
  const verde = new Color('#58d468');
  const cor = new Color();
  const partes = [pintada(casco, (x, y, z) => {
    const r = Math.hypot(x, z);
    if (y < 0) {
      // Chapa cinza que clareia para a borda, onde apanha o verde das lâmpadas; as nervuras saltam um pouco.
      const nervura = Math.abs(((Math.atan2(x, z) / TAU + 1) * 24) % 1 - 0.5) > 0.4 ? 1 : 0;
      const anel = Math.abs(r - 0.46) < 0.02 || Math.abs(r - 0.76) < 0.02 ? 0.72 : 1;
      cor.copy(fundo).multiplyScalar((0.62 + 0.5 * degrau(0.1, 0.95, r)) * anel * (1 + 0.16 * nervura) * misturar(1.35, 1, degrau(0.12, 0.17, r)));
      return cor.lerp(verde, 0.6 * degrau(0.72, 0.98, r));
    }
    const anel = Math.abs(r - 0.5) < 0.012 || Math.abs(r - 0.71) < 0.02 ? 0.55 : 1;
    return cor.copy(claro).multiplyScalar(anel * misturar(0.74, 1, degrau(0.95, 0.3, r)));
  })];
  return mergeGeometries(partes);
}

/** Luzes do disco: a faixa da borda em gomos que correm e os faróis da cúpula. */
function materialDasLuzes(tempo: { value: number }, clarao = false): ShaderMaterial {
  return new ShaderMaterial({
    ...(clarao && { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }),
    uniforms: { tempo },
    vertexShader: /* glsl */ `
      attribute float farol;
      varying vec3 vP;
      varying float vFarol, vSorte;
      void main() {
        vP = position;
        vFarol = farol;
        vSorte = fract(instanceMatrix[3].x * 0.013 + instanceMatrix[3].z * 0.017);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float tempo;
      varying vec3 vP;
      varying float vFarol, vSorte;
      vec3 lampada(float gomo) {
        float qual = mod(gomo, 3.0);
        return qual < 0.5 ? vec3(0.62, 0.9, 0.16) : qual < 1.5 ? vec3(0.04, 0.95, 0.2) : vec3(0.34, 0.14, 0.62);
      }
      void main() {
        if (vFarol > 0.5 && vFarol < 1.5) { gl_FragColor = vec4(1.0, 1.0, 0.96, 1.0); return; }
        float volta = atan(vP.x, vP.z) / 6.2831853 * 24.0 + tempo * 2.2 + vSorte * 24.0;
        // Blocos largos de luz, de borda macia, com um vão escuro entre eles.
        float meio = smoothstep(0.5, 0.24, abs(fract(volta) - 0.5));
        vec3 cor = lampada(floor(volta));
        float brilho = 0.1 + 0.95 * meio;
        if (vFarol > 1.5) {
          // Clarão em volta da borda, somado ao céu.
          float some = pow(max(0.0, 1.0 - abs(vP.y - 0.0275) / 0.13), 2.2);
          gl_FragColor = vec4(cor * brilho, some * 0.5);
          return;
        }
        float miolo = 1.0 - pow(abs(vP.y - 0.0275) / 0.031, 2.0) * 0.55;
        gl_FragColor = vec4((cor * brilho + vec3(0.22) * smoothstep(0.32, 0.0, abs(fract(volta) - 0.5))) * miolo, 1.0);
      }`,
  });
}

function geometriaDasLuzes(): BufferGeometry {
  // Cinta abaulada: reta, a borda do disco parecia cortada a faca.
  const faixa = new LatheGeometry([-1, -0.72, -0.36, 0, 0.36, 0.72, 1].map(k => new Vector2(0.982 + 0.02 * Math.sqrt(1 - 0.92 * k * k), 0.0275 + k * 0.031)), 96);
  const partes: BufferGeometry[] = [faixa];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    partes.push(new SphereGeometry(0.02, 10, 8).translate(Math.sin(a) * 0.315, 0.232, Math.cos(a) * 0.315));
  }
  const farol = partes.flatMap((g, i) => Array.from({ length: g.attributes['position']!.count }, () => (i ? 1 : 0)));
  const g = mergeGeometries(partes);
  g.setAttribute('farol', new BufferAttribute(new Float32Array(farol), 1));
  return g;
}

function geometriaDoClarao(): BufferGeometry {
  const g = new CylinderGeometry(1.03, 1.03, 0.26, 96, 1, true).translate(0, 0.0275, 0);
  g.setAttribute('farol', new BufferAttribute(new Float32Array(g.attributes['position']!.count).fill(2), 1));
  return g;
}

/** Facho azul no alto de cada disco e o clarão em volta, sempre de frente para a câmera. */
function materialDoFacho(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 2.0;
        vec4 meio = modelViewMatrix * instanceMatrix * vec4(0.0, 0.42, 0.0, 1.0);
        float t = length(instanceMatrix[0].xyz);
        meio.xy += position.xy * vec2(2.7, 1.9) * t;
        gl_Position = projectionMatrix * meio;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float halo = pow(max(0.0, 1.0 - length(vUv * vec2(1.0, 1.25) + vec2(0.0, 0.18))), 2.4) * 0.5;
        float alto = vUv.y + 0.06;
        float facho = exp(-abs(vUv.x) * 48.0) * smoothstep(-0.05, 0.03, alto) * pow(max(0.0, 1.0 - alto * 1.7), 1.6);
        gl_FragColor = vec4(vec3(0.35, 0.72, 1.0) * halo + vec3(0.75, 0.95, 1.0) * facho * 1.6, 1.0);
      }`,
  });
}

/** Dirigível cinza-azulado de gomos, com gôndola, motores e leme. Bico em +Z. */
function criarDirigivel(): BufferGeometry {
  const { meio, raio } = DIRIGIVEL;
  const perfil: Vector2[] = [];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    perfil.push(new Vector2(raio * Math.sin(Math.PI * t ** 0.88) ** 0.6 * (1 - 0.2 * t) + 0.001, (0.5 - t) * -2 * meio));
  }
  const casco = new LatheGeometry(perfil, 96).rotateX(-Math.PI / 2);
  const cor = new Color();
  const partes = [
    pintada(casco.toNonIndexed(), (x, y) => {
      const gomo = Math.abs((((Math.atan2(x, y) / TAU) * 32 + 32) % 1) - 0.5) * 2;
      return cor.set('#5a6180').multiplyScalar(0.62 + 0.5 * (1 - gomo ** 3) + 0.12 * degrau(-raio, raio, y));
    }),
  ];
  for (let k = 0; k < 4; k++) {
    const asa = new Shape();
    asa.moveTo(0, 0);
    asa.lineTo(0, 9);
    asa.lineTo(5.6, 7.4);
    asa.lineTo(7.4, 1.4);
    const placa = new ExtrudeGeometry(asa, { depth: 0.34, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.14, bevelSegments: 2 });
    const naCauda = (g: BufferGeometry) => g.rotateY(-Math.PI / 2).translate(0, 2.2, -meio + 1.2).rotateZ((k * Math.PI) / 2);
    partes.push(pintada(naCauda(placa.translate(0, 0, -0.17)), '#6c7492'));
    // Nervuras de um lado ao outro e a fenda do leme: lisa, a aleta parecia uma chapa recortada.
    for (const y of [2.5, 4.1, 5.7, 7.3]) {
      const ate = 7.2 - (y - 1.4) * 0.3;
      partes.push(pintada(naCauda(new BoxGeometry(ate, 0.16, 0.74).translate(ate / 2, y, 0)), '#8b93b0'));
    }
    partes.push(pintada(naCauda(new BoxGeometry(0.2, 7.2, 0.78).translate(2.3, 4.6, 0)), '#363c52'));
  }
  partes.push(
    pintada(new CapsuleGeometry(1.15, 7.5, 6, 16).rotateX(Math.PI / 2).translate(0, -raio * 1.03, 8), '#aeb5c8'),
    pintada(new BoxGeometry(2.36, 0.7, 7).translate(0, -raio * 1.01, 8), '#1a2036'),
  );
  for (const l of [-1, 1]) {
    for (const z of [-2, -10]) {
      partes.push(
        pintada(new CapsuleGeometry(0.62, 1.7, 5, 14).rotateX(Math.PI / 2).translate(l * 3.6, -raio * 0.98, z), '#8d94ab'),
        pintada(haste(v3(l * 3.6, -raio * 0.98, z), v3(l * 2.4, -raio * 0.78, z), 0.12), '#50566c'),
        pintada(new RingGeometry(0.12, 1.25, 20).translate(l * 3.6, -raio * 0.98, z - 1.55), '#3a4054'),
      );
    }
  }
  return mergeGeometries(partes.map(g => (g.index ? g.toNonIndexed() : g)));
}

/** Balões, dirigíveis e discos do céu, cada família numa chamada de desenho. */
export class Voadores extends Group {
  readonly #baloes: { malha: InstancedMesh; lista: { i: number; o: Extract<Voador, { tipo: 'balao' }> }[] }[] = [];
  readonly #discos: InstancedMesh[] = [];
  readonly #tempo = { value: 0 };

  constructor(
    private readonly voadores: readonly Voador[],
    private readonly ponto: (s: number, u: number, v: number, alvo: Vector3) => Vector3,
    rumo: (s: number) => number,
    panorama: DataTexture,
  ) {
    super();
    const brilhante = lustroso(panorama, 0.08, 22);
    for (let cor = 0; cor < CORES_DE_BALAO; cor++) {
      const lista = voadores.flatMap((o, i) => (o.tipo === 'balao' && o.cor === cor ? [{ i, o }] : []));
      if (!lista.length) continue;
      const malha = new InstancedMesh(geometriaDoBalao(cor), brilhante, lista.length);
      this.#baloes.push({ malha, lista });
      this.#juntar(malha);
    }
    const dirigiveis = voadores.filter(o => o.tipo === 'dirigivel');
    const frota = new InstancedMesh(criarDirigivel(), lustroso(panorama, 0.1, 30), dirigiveis.length);
    dirigiveis.forEach((o, k) => {
      ponto(o.s, o.u, o.v, lugar);
      frota.setMatrixAt(k, m4.compose(lugar, q4.setFromAxisAngle(um.set(0, 1, 0), rumo(o.s) + o.giro), new Vector3().setScalar(o.tamanho)));
    });
    this.#juntar(frota);
    const quantos = voadores.filter(o => o.tipo === 'disco').length;
    this.#discos = [
      new InstancedMesh(geometriaDoDisco(), lustroso(panorama, 0.08, 46), quantos),
      new InstancedMesh(geometriaDasLuzes(), materialDasLuzes(this.#tempo), quantos),
      new InstancedMesh(new PlaneGeometry(1, 1), materialDoFacho(), quantos),
      new InstancedMesh(geometriaDoClarao(), materialDasLuzes(this.#tempo, true), quantos),
    ];
    this.#discos.forEach((malha, k) => this.#juntar(malha, k === 0));
    this.#discos[2]!.renderOrder = this.#discos[3]!.renderOrder = 20;
    this.atualizar(0);
  }

  #juntar(malha: InstancedMesh, sombra = true): void {
    malha.castShadow = malha.receiveShadow = sombra;
    malha.frustumCulled = false;
    this.add(malha);
  }

  /** Lugar do voador neste instante: balões e discos sobem e descem devagar. */
  onde(o: Voador, tempo: number, alvo: Vector3): Vector3 {
    if (o.tipo === 'dirigivel') return this.ponto(o.s, o.u, o.v, alvo);
    const [amplitude, ritmo] = o.tipo === 'balao' ? [0.9, 0.5] : [0.7, 0.9];
    return this.ponto(o.s, o.u, o.v + Math.sin(tempo * ritmo + o.sorte * TAU) * amplitude, alvo);
  }

  atualizar(tempo: number): void {
    this.#tempo.value = tempo;
    for (const { malha, lista } of this.#baloes) {
      lista.forEach(({ o }, k) => {
        this.onde(o, tempo, lugar);
        q4.setFromEuler(e4.set(Math.sin(tempo * 0.6 + o.sorte * 9) * 0.05, o.sorte * TAU + tempo * 0.06, 0));
        malha.setMatrixAt(k, m4.compose(lugar, q4, um.setScalar(o.raio)));
      });
      malha.instanceMatrix.needsUpdate = true;
    }
    let k = 0;
    for (const o of this.voadores) {
      if (o.tipo !== 'disco') continue;
      this.onde(o, tempo, lugar);
      q4.setFromEuler(e4.set(Math.sin(tempo * 0.8 + o.sorte * 20) * 0.06, tempo * 0.35, Math.cos(tempo * 0.7 + o.sorte * 11) * 0.06));
      m4.compose(lugar, q4, um.setScalar(o.raio));
      for (const malha of this.#discos) malha.setMatrixAt(k, m4);
      k++;
    }
    for (const malha of this.#discos) malha.instanceMatrix.needsUpdate = true;
  }
}

/** Meia altura do sólido em que se bate: cúpula e casco, sem o facho. */
export const altoDoVoador = (o: Voador) => (o.tipo === 'disco' ? o.raio * DISCO_ALTO : o.tipo === 'balao' ? o.raio * 1.25 : 0);

/** Jato branco de três motores e cauda em T, nariz em +Z, com 34 m. */
function geometriaDoJato(): BufferGeometry {
  const perfil = ([[0.001, 17], [0.7, 16.2], [1.35, 14.2], [1.75, 11], [1.8, 4], [1.8, -6], [1.5, -11], [0.75, -15.5], [0.25, -17]] as const).map(([r, z]) => new Vector2(r, -z));
  const corpo = new LatheGeometry(perfil, 22).rotateX(-Math.PI / 2);
  const placa = (pontos: readonly (readonly [number, number])[], grossa: number) => {
    const s = new Shape(pontos.map(([a, b]) => new Vector2(a, b)));
    return new ExtrudeGeometry(s, { depth: grossa, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1 }).translate(0, 0, -grossa / 2);
  };
  const asa = (l: number) => placa(l > 0 ? [[1, 3.5], [15, -5.5], [15, -7], [1, -3.5]] : [[-1, -3.5], [-15, -7], [-15, -5.5], [-1, 3.5]], 0.3).rotateX(Math.PI / 2).translate(0, -0.8, 0);
  const rabo = placa([[-5.6, -15.5], [0, -13], [5.6, -15.5], [5.6, -16.6], [0, -15.6], [-5.6, -16.6]], 0.16).rotateX(Math.PI / 2).translate(0, 6.3, -0.8);
  const leme = placa([[-11.5, 1.2], [-15.6, 6.4], [-17.4, 6.4], [-16.2, 0.6]], 0.22).rotateY(-Math.PI / 2);
  const cor = new Color();
  return mergeGeometries(
    [
      pintada(corpo, (x, y, z) => cor.set(y > 0.2 && y < 0.75 && z < 14 && z > -11 && Math.abs(x) > 1 ? '#39425e' : '#f1f3f9')),
      pintada(asa(1), '#d3d8e6'),
      pintada(asa(-1), '#d3d8e6'),
      pintada(rabo, '#e6e9f2'),
      pintada(leme, '#e6e9f2'),
      ...[-1, 1].map(l => pintada(new CapsuleGeometry(0.72, 3, 5, 14).rotateX(Math.PI / 2).translate(l * 2.6, 0.7, -10.5), '#c2c8d8')),
      pintada(new CapsuleGeometry(0.72, 3.4, 5, 14).rotateX(Math.PI / 2).translate(0, 2.2, -13.5), '#c2c8d8'),
    ].map(g => (g.index ? g.toNonIndexed() : g)),
  );
}

/** Aviãozinho de asa alta, nariz em +Z, com 8 m. */
function geometriaDoAviaozinho(): BufferGeometry {
  const perfil = ([[0.001, 3.6], [0.42, 3.4], [0.62, 2.5], [0.66, 0.8], [0.5, -1.4], [0.24, -4], [0.08, -4.6]] as const).map(([r, z]) => new Vector2(r, -z));
  const corpo = new LatheGeometry(perfil, 16).rotateX(-Math.PI / 2);
  return mergeGeometries(
    [
      pintada(corpo, '#aeb4c6'),
      pintada(new BoxGeometry(1, 0.62, 2).translate(0, 0.62, 0.6), '#232a40'),
      pintada(new CapsuleGeometry(0.5, 10, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.17, 1.5).translate(0, 1.02, 0.7), '#c6ccdc'),
      pintada(new CapsuleGeometry(0.4, 3, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.16, 1.1).translate(0, 0.2, -4.1), '#c6ccdc'),
      pintada(new BoxGeometry(0.1, 1.5, 1).translate(0, 0.85, -4.3), '#c6ccdc'),
      ...[-1, 1].flatMap(l => [
        pintada(haste(v3(l * 0.5, -0.3, 0.7), v3(l * 2.6, 0.95, 0.7), 0.045), '#80879c'),
        pintada(haste(v3(l * 0.35, -0.45, 0.8), v3(l * 1.1, -1.15, 0.8), 0.05), '#80879c'),
        pintada(new CylinderGeometry(0.3, 0.3, 0.18, 14).rotateZ(Math.PI / 2).translate(l * 1.15, -1.2, 0.8), '#1c1e28'),
      ]),
    ].map(g => (g.index ? g.toNonIndexed() : g)),
  );
}

/** Esquadrilha que cruza o céu: a formação inteira anda junta. */
export class Esquadrilha extends Group {
  constructor(tipo: 'jato' | 'aviaozinho', quantos: number, panorama: DataTexture) {
    super();
    const malha = new InstancedMesh(tipo === 'jato' ? geometriaDoJato() : geometriaDoAviaozinho(), lustroso(panorama, 0.08, 40), quantos);
    const folga = tipo === 'jato' ? 34 : 17;
    for (let i = 0; i < quantos; i++) {
      const fila = Math.ceil(i / 2);
      const l = i % 2 ? 1 : -1;
      malha.setMatrixAt(i, m4.makeTranslation(l * fila * folga, (i % 3) * folga * 0.12, -fila * folga * 0.8));
    }
    malha.frustumCulled = false;
    this.add(malha);
    if (tipo === 'jato') return;
    const helices = new InstancedMesh(
      new RingGeometry(0.1, 1.1, 24),
      new MeshBasicMaterial({ color: '#30333f', transparent: true, opacity: 0.25, side: DoubleSide, depthWrite: false }),
      quantos,
    );
    const m = new Matrix4();
    for (let i = 0; i < quantos; i++) {
      malha.getMatrixAt(i, m);
      helices.setMatrixAt(i, m.multiply(m4.makeTranslation(0, 0, 3.7)));
    }
    helices.frustumCulled = false;
    this.add(helices);
  }
}

/** Helicóptero branco que passa entre as torres. Nariz em +Z. */
export class Helicoptero extends Group {
  readonly #rotor: Mesh;
  readonly #cauda: Mesh;

  constructor(panorama: DataTexture) {
    super();
    const cabine = new SphereGeometry(1, 26, 18).scale(1.05, 1.15, 2.3);
    const cor = new Color();
    const corpo = mergeGeometries(
      [
        pintada(cabine, (_x, y, z) => cor.set(z > 0.55 && y > -0.35 ? '#1d2740' : y > -0.5 && y < -0.2 ? '#2f56b8' : '#f3f5fb')),
        pintada(haste(v3(0, 0.35, -1.4), v3(0, 0.75, -6.4), 0.42, 0.16, 14), '#f3f5fb'),
        pintada(new BoxGeometry(0.12, 1.7, 0.9).translate(0, 1.4, -6.4), '#2f56b8'),
        pintada(new BoxGeometry(2, 0.09, 0.5).translate(0, 0.75, -5.3), '#f3f5fb'),
        pintada(new CapsuleGeometry(0.45, 1.3, 4, 12).rotateX(Math.PI / 2).translate(0, 1.2, -0.3), '#dfe3ee'),
        pintada(haste(v3(0, 1.3, -0.1), v3(0, 1.95, -0.1), 0.1), '#4a5064'),
        ...[-1, 1].flatMap(l => [
          pintada(haste(v3(l * 1.05, -1.65, -1.7), v3(l * 1.05, -1.65, 1.8), 0.06), '#4a5064'),
          pintada(haste(v3(l * 1.05, -1.65, -0.9), v3(l * 0.6, -0.9, -0.7), 0.05), '#4a5064'),
          pintada(haste(v3(l * 1.05, -1.65, 1), v3(l * 0.6, -0.9, 0.8), 0.05), '#4a5064'),
        ]),
      ].map(g => (g.index ? g.toNonIndexed() : g)),
    );
    this.add(new Mesh(corpo, lustroso(panorama, 0.12, 60)));
    const pa = new MeshBasicMaterial({ color: '#2a2f3e', transparent: true, opacity: 0.75, side: DoubleSide });
    this.#rotor = new Mesh(mergeGeometries([new BoxGeometry(10.4, 0.05, 0.3), new BoxGeometry(0.3, 0.05, 10.4)]), pa);
    this.#rotor.position.set(0, 1.98, -0.1);
    this.#cauda = new Mesh(mergeGeometries([new BoxGeometry(0.04, 1.9, 0.14), new BoxGeometry(0.04, 0.14, 1.9)]), pa);
    this.#cauda.position.set(0.24, 0.8, -6.5);
    this.add(this.#rotor, this.#cauda);
    this.traverse(o => (o.castShadow = true));
  }

  girar(dt: number): void {
    this.#rotor.rotation.y += dt * 27;
    this.#cauda.rotation.x += dt * 41;
  }
}

const POR_BANDO = 9;

/** Bandos de pássaros brancos. As asas batem na placa de vídeo. */
export class Passaros extends InstancedMesh<BufferGeometry, MeshLambertMaterial> {
  readonly #tempo = { value: 0 };
  readonly #soltos: Vector3[] = [];

  constructor(bandos: number) {
    const p: number[] = [];
    const c: number[] = [];
    const tri = (cor: readonly [number, number, number], ...v: [number, number, number][]) => {
      for (const q of v) {
        p.push(...q);
        c.push(...cor);
      }
    };
    const claro = [0.97, 0.97, 1] as const;
    const cinza = [0.72, 0.76, 0.88] as const;
    for (const l of [-1, 1]) {
      tri(claro, [0, 0.09, 0.5], [l * 0.1, 0, 0.1], [0, 0.13, -0.25]);
      tri(cinza, [0, -0.09, 0.1], [0, 0.09, 0.5], [l * 0.1, 0, 0.1]);
      tri(cinza, [0, -0.09, 0.1], [l * 0.1, 0, 0.1], [0, 0.02, -0.45]);
      tri(claro, [0, 0.13, -0.25], [l * 0.1, 0, 0.1], [l * 0.15, 0.02, -0.65]);
      tri(claro, [l * 0.07, 0.05, 0.25], [l * 0.6, 0.07, 0.34], [l * 0.07, 0.05, -0.16]);
      tri(claro, [l * 0.6, 0.07, 0.34], [l * 0.6, 0.07, -0.05], [l * 0.07, 0.05, -0.16]);
      tri([0.4, 0.43, 0.52], [l * 0.6, 0.07, 0.34], [l * 1.3, 0.05, -0.12], [l * 0.6, 0.07, -0.05]);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    g.computeVertexNormals();
    const s = new Sorteio(41);
    const total = bandos * POR_BANDO;
    g.setAttribute('fase', new InstancedBufferAttribute(Float32Array.from({ length: total }, () => s.entre(0, TAU)), 1));
    super(g, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), total);
    this.material.onBeforeCompile = q => {
      q.uniforms['tempo'] = this.#tempo;
      q.vertexShader = q.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float fase;\nuniform float tempo;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float asa = max(0.0, abs(position.x) - 0.12);
          transformed.y += asa * sin(tempo * 8.5 + fase) * 0.8 + max(0.0, asa - 0.45) * sin(tempo * 8.5 + fase - 0.9) * 0.6;`,
        );
    };
    for (let i = 0; i < POR_BANDO; i++) this.#soltos.push(new Vector3(s.entre(-6, 6), s.entre(-2.5, 2.5), s.entre(-6, 6)));
    this.frustumCulled = false;
  }

  por(bando: number, onde: Vector3, rumo: number): void {
    const [c, s] = [Math.cos(rumo), Math.sin(rumo)];
    this.#soltos.forEach((l, i) => {
      m4.makeRotationY(rumo).setPosition(onde.x + l.x * c + l.z * s, onde.y + l.y, onde.z - l.x * s + l.z * c);
      this.setMatrixAt(bando * POR_BANDO + i, m4);
    });
    this.instanceMatrix.needsUpdate = true;
  }

  atualizar(dt: number): void {
    this.#tempo.value += dt;
  }
}

/** Assento do piloto na máquina, a partir da origem dela. */
export const ASSENTO_DA_MAQUINA = new Vector3(0, 0.62, 1.02);

/** Braço da cadeira, do lado esquerdo: distância do meio e altura do topo. */
const BRACO_DA_CADEIRA = { x: 0.42, topo: ASSENTO_DA_MAQUINA.y + 0.345 };
/** Punho de quem segura a ponta dos braços da cadeira, do lado esquerdo; o direito é o espelho. */
export const PUNHO_NA_CADEIRA = new Vector3(BRACO_DA_CADEIRA.x, BRACO_DA_CADEIRA.topo + 0.055, ASSENTO_DA_MAQUINA.z + 0.17);

/** Parafuso aéreo dos cadernos de Da Vinci: vela em espiral, mastro, pernas, prato e cadeira de madeira. */
export class ParafusoAereo extends Group {
  readonly #rotor = new Group();
  readonly #roda: Mesh;

  constructor() {
    super();
    const veio = pintarTextura(256, 256, (u, v) => {
      const onda = ruido(u * 3, v * 3, 4, 3) * 0.6 + fractal(u * 3, v * 22, 4, 9, 3) * 0.6;
      const k = 0.78 + 0.26 * Math.sin((v * 13 + onda * 2.4) * TAU) * 0.5 + fractal(u * 6, v * 70, 2, 2, 6) * 0.3;
      return [0.86 * k, 0.72 * k, 0.5 * k];
    });
    const madeira = new MeshPhongMaterial({ map: veio, shininess: 12, specular: '#3a3024' });
    const escura = new MeshPhongMaterial({ map: veio, color: '#6b4c38', shininess: 14, specular: '#3a3024' });
    const pano = pintarTextura(256, 256, (u, v) => {
      const k = 0.86 + fractal(u * 6, v * 6, 4, 14, 6) * 0.26 - (fractal(u * 24, v * 24, 2, 3, 24) > 0.42 ? 0.06 : 0);
      return [0.94 * k, 0.9 * k, 0.8 * k];
    });
    const vela = new MeshPhongMaterial({ map: pano, side: DoubleSide, shininess: 6, specular: '#222222', emissive: '#6f6a5e', emissiveMap: pano });
    const peca = (g: BufferGeometry, m: MeshPhongMaterial, onde: Group = this) => {
      const malha = new Mesh(g, m);
      malha.castShadow = malha.receiveShadow = true;
      onde.add(malha);
      return malha;
    };

    // Vela: faixa em espiral de três voltas, esticada entre varas, com barriga entre elas.
    const [VOLTAS, POR_VOLTA] = [3, 48];
    const n = Math.round(VOLTAS * POR_VOLTA);
    const g = new PlaneGeometry(1, 1, n, 8);
    const pos = g.attributes['position']!;
    const uv = g.attributes['uv']!;
    const raio = (k: number) => misturar(3.7, 2.2, k);
    const altura = (k: number) => 3.1 + k * 3.4;
    const vara = POR_VOLTA / 7;
    for (let i = 0; i < pos.count; i++) {
      const k = pos.getX(i) + 0.5;
      const r = misturar(0.1, raio(k), pos.getY(i) + 0.5);
      const a = k * VOLTAS * TAU;
      const barriga = Math.abs(Math.sin(((k * n) / vara) * Math.PI)) * 0.13 * (r / 3);
      pos.setXYZ(i, Math.cos(a) * r, altura(k) + r * 0.05 - barriga, Math.sin(a) * r);
      uv.setXY(i, k * 5, r * 0.3);
    }
    g.computeVertexNormals();
    peca(g, vela, this.#rotor);
    for (let i = 0; i * vara <= n; i++) {
      const k = (i * vara) / n;
      const a = k * VOLTAS * TAU;
      const r = raio(k);
      peca(haste(v3(0, altura(k), 0), v3(Math.cos(a) * r, altura(k) + r * 0.05, Math.sin(a) * r), 0.035, 0.02, 7), madeira, this.#rotor);
    }
    peca(new CylinderGeometry(0.08, 0.12, 5.2, 14).translate(0, 4.6, 0), madeira, this.#rotor);
    peca(new CylinderGeometry(0.3, 0.3, 0.34, 20).translate(0, 2.55, 0), madeira, this.#rotor);
    this.add(this.#rotor);

    peca(new CylinderGeometry(0.62, 0.62, 0.09, 32).translate(0, 2.28, 0), madeira);
    peca(new CylinderGeometry(0.22, 0.26, 0.5, 18).translate(0, 2.05, 0), madeira);
    peca(new CylinderGeometry(0.12, 0.12, 2, 12).translate(0, 1.1, 0), madeira);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.6;
      peca(haste(v3(Math.sin(a) * 1.5, 0.1, Math.cos(a) * 1.5), v3(Math.sin(a) * 0.5, 2.26, Math.cos(a) * 0.5), 0.07, 0.055, 10), madeira);
    }
    peca(new CylinderGeometry(1.95, 1.95, 0.1, 48).translate(0, 0.06, 0), escura);
    peca(new CylinderGeometry(0.3, 0.16, 0.5, 18).translate(0, -0.24, 0), madeira);
    peca(new CylinderGeometry(0.55, 0.55, 0.07, 28).translate(0, -0.5, 0), madeira);
    const { y, z } = ASSENTO_DA_MAQUINA;
    peca(new BoxGeometry(0.72, 0.09, 0.66).translate(0, y - 0.05, z), madeira);
    peca(new BoxGeometry(0.98, 1.3, 0.08).rotateX(-0.1).translate(0, y + 0.55, z - 0.36), madeira);
    for (const l of [-1, 1]) {
      peca(haste(v3(l * 0.42, 0.1, z + 0.28), v3(l * 0.42, y + 0.3, z + 0.22), 0.03), madeira);
      peca(new BoxGeometry(0.08, 0.05, 0.62).translate(l * BRACO_DA_CADEIRA.x, BRACO_DA_CADEIRA.topo - 0.025, z - 0.02), madeira);
      // Correia e roldanas de baixo do prato.
      peca(haste(v3(l * 0.5, -0.5, 0), v3(l * 0.12, -0.42, z + 1.5), 0.012, 0.012, 5), escura);
      peca(new CylinderGeometry(0.17, 0.17, 0.07, 18).rotateZ(Math.PI / 2).translate(l * 0.75, -0.16, -0.9), madeira);
    }
    peca(haste(v3(0, 0.05, 1.7), v3(0, -0.12, z + 1.5), 0.05), madeira);
    this.#roda = peca(new CylinderGeometry(0.4, 0.4, 0.08, 28).rotateZ(Math.PI / 2), escura);
    this.#roda.position.set(0, -0.05, z + 1.02);
    peca(new BoxGeometry(0.5, 0.05, 0.2).translate(0, 0.16, z + 0.95), madeira);
  }

  girar(dt: number): void {
    this.#rotor.rotation.y -= dt * 3.4;
    this.#roda.rotation.x += dt * 5;
  }
}

/** Prancha amarela de quem despenca do disco voador, com o topo em Y = 0 e o bico em +Z. */
export function criarPranchaAmarela(): Mesh {
  const s = new Shape();
  const [l, c] = [0.15, 0.78];
  s.moveTo(-l, -c + 0.15);
  s.quadraticCurveTo(-l, -c, 0, -c);
  s.quadraticCurveTo(l, -c, l, -c + 0.15);
  s.lineTo(l, c - 0.15);
  s.quadraticCurveTo(l, c, 0, c);
  s.quadraticCurveTo(-l, c, -l, c - 0.15);
  const g = new ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 10 }).rotateX(Math.PI / 2);
  const pos = g.attributes['position']!;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) - 0.008 + limitar(Math.abs(pos.getZ(i)) - 0.52, 0, 1) ** 2 * 1.6);
  g.computeVertexNormals();
  return new Mesh(g, new MeshPhongMaterial({ color: '#e6d619', shininess: 60, specular: '#8a8650' }));
}
