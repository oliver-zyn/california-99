import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { comSombraDaCidade } from './fachadas';
import type { SombraDaCidade } from './sombra';
import { CEU, FIM, type Trajeto } from './trajeto';

const m4 = new Matrix4();
const q4 = new Quaternion();
const cima = new Vector3(0, 1, 0);
const p = new Vector3();
const escala = new Vector3();

/** Pedras do desfiladeiro, por onde o voo começa. `s`, `u`, altura e tamanho. */
const PEDRAS: readonly (readonly [s: number, u: number, meiaLargura: number, alto: number, meioFundo: number])[] = [
  // Baixas dali para a frente: do salto já se veem a torre branca e o guindaste.
  [-46, 27, 13, 72, 22], [-42, -28, 13, 74, 24], [4, 30, 13, 60, 20], [10, -28.5, 11, 52, 18], [48, 34, 13, 46, 18], [54, -33, 13, 48, 17], [90, 38, 12, 40, 14], [84, -36, 10, 38, 13],
  [30, 4, 14, 33, 17], [-90, 6, 30, 118, 14],
];

/** Moitas e árvores agarradas nas pedras. */
function sortearMata(t: Trajeto, s: Sorteio): { onde: Vector3; tamanho: number }[] {
  const lista: { onde: Vector3; tamanho: number }[] = [];
  for (const [k, u, largo, alto, fundo] of PEDRAS) {
    const quantas = u === 6 ? 0 : u === 4 ? 9 : 12;
    for (let i = 0; i < quantas; i++) {
      const l = Math.sign(u);
      // Metade no alto, metade nas beiradas viradas para o corredor.
      const naBeira = i % 2 === 1 && u !== 4;
      const x = naBeira ? u - l * largo * s.entre(0.72, 0.92) : u + s.entre(-0.75, 0.75) * largo;
      const onde = t.ponto(k + s.entre(-0.8, 0.8) * fundo, x, 0, new Vector3());
      onde.y = naBeira ? alto * s.entre(0.45, 0.92) : alto * 0.96;
      lista.push({ onde, tamanho: s.entre(3.4, 7) });
    }
  }
  return lista;
}

function geometriaDaPedra(semente: number): BufferGeometry {
  const base = new IcosahedronGeometry(1, 14);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const g = mergeVertices(base, 1e-4);
  const pos = g.attributes['position']!;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    // Bola puxada para um bloco de quinas gastas.
    const quina = 1 / Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
    p.multiplyScalar(misturar(1, quina, 0.72));
    const a = Math.atan2(p.x, p.z) * 2.2;
    const racha = Math.abs(fractal(a + semente * 3.1, p.y * 1.3, 4, semente)) * 0.34;
    const lasca = Math.round(fractal(a * 1.7, p.y * 2.6 + semente, 3, semente + 9) * 7) / 7;
    p.multiplyScalar(1 - racha + lasca * 0.12);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Folhagem em cartões que apontam para fora da copa: a luz passa por cima como numa bola. */
function geometriaDaCopa(): BufferGeometry {
  const s = new Sorteio(77);
  const cartoes: BufferGeometry[] = [];
  for (let i = 0; i < 64; i++) {
    const [a, y] = [s.entre(0, TAU), s.entre(-0.55, 1)];
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const fora = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const g = new PlaneGeometry(0.82, 0.82);
    q4.setFromAxisAngle(p.set(s.entre(-1, 1), s.entre(-1, 1), s.entre(-1, 1)).normalize(), s.entre(0, TAU));
    g.applyQuaternion(q4);
    const onde = fora.clone().multiplyScalar(s.entre(0.5, 0.86));
    onde.y = onde.y * 0.82 + 0.75;
    g.translate(onde.x, onde.y, onde.z);
    const n = g.attributes['normal']!;
    const c = new Float32Array(n.count * 3);
    const sombra = misturar(0.42, 1.12, degrau(-0.6, 1, y)) * s.entre(0.85, 1.12);
    for (let k = 0; k < n.count; k++) {
      n.setXYZ(k, fora.x, fora.y + 0.25, fora.z);
      c.set([sombra, sombra, sombra], k * 3);
    }
    g.setAttribute('color', new BufferAttribute(c, 3));
    cartoes.push(g);
  }
  return mergeGeometries(cartoes);
}

function pintarFolhas() {
  const s = new Sorteio(12);
  const folhas = Array.from({ length: 120 }, () => ({ x: s.entre(0.06, 0.94), y: s.entre(0.06, 0.94), a: s.entre(0, TAU), t: s.entre(0.05, 0.085), k: s.valor() }));
  return pintarTextura(256, 256, (u, v) => {
    let [cor, cheio] = [0, 0];
    for (const f of folhas) {
      const [dx, dy] = [u - f.x, v - f.y];
      if (Math.abs(dx) > f.t || Math.abs(dy) > f.t) continue;
      const ao = (dx * Math.cos(f.a) + dy * Math.sin(f.a)) / f.t;
      const de = (-dx * Math.sin(f.a) + dy * Math.cos(f.a)) / f.t;
      if (Math.abs(ao) > 1 || Math.abs(de) > 0.42 * (1 - ao * ao)) continue;
      cheio = 1;
      cor = 0.55 + f.k * 0.55 - degrau(0.06, 0.02, Math.abs(de)) * 0.2 + ao * 0.12;
    }
    return [0.2 * (cor || 0.7), 0.4 * (cor || 0.7), 0.16 * (cor || 0.7), cheio];
  });
}

export function criarDesfiladeiro(t: Trajeto, semente: number): Group {
  const g = new Group();
  const s = new Sorteio(semente * 13 + 29);
  const rocha = pintarTextura(512, 512, (u, v) => {
    const veio = fractal(u * 6, v * 3, 5, 51, 3) * 1.1;
    const risco = ruido(u * 40 + veio * 6, v * 6, 8, 40) * 0.3;
    const k = limitar(0.5 + veio * 0.55 + risco, 0, 1);
    const barro = degrau(0.05, 0.45, fractal(u * 4, v * 8, 4, 91, 4));
    return [misturar(0.05, 0.22, k) + barro * 0.13, misturar(0.045, 0.16, k) + barro * 0.05, misturar(0.05, 0.15, k)];
  });
  const material = new MeshLambertMaterial();
  material.userData['texturas'] = [rocha];
  material.onBeforeCompile = q => {
    q.uniforms['rocha'] = { value: rocha };
    q.vertexShader = q.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;\nvarying vec3 vNm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(position, 1.0)).xyz;\nvNm = mat3(modelMatrix) * objectNormal;');
    q.fragmentShader = q.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D rocha;\nvarying vec3 vMundo;\nvarying vec3 vNm;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 peso = pow(abs(normalize(vNm)), vec3(4.0));
        peso /= peso.x + peso.y + peso.z;
        vec3 pedra = texture2D(rocha, vMundo.zy / 21.0).rgb * peso.x + texture2D(rocha, vMundo.xz / 17.0).rgb * peso.y + texture2D(rocha, vMundo.xy / 21.0).rgb * peso.z;
        pedra *= 0.6 + texture2D(rocha, (vMundo.xy + vMundo.z) / 83.0).r * 1.5;
        diffuseColor.rgb = pedra;`,
      );
  };
  material.customProgramCacheKey = () => 'libelula-rocha';
  PEDRAS.forEach(([k, u, largo, alto, fundo], i) => {
    const malha = new Mesh(geometriaDaPedra(semente + i * 7), material);
    t.ponto(k, u, 0, malha.position).setY(alto * 0.42);
    malha.scale.set(largo, alto * 0.58, fundo);
    malha.rotation.y = t.rumo(k) + s.entre(-0.2, 0.2);
    malha.castShadow = malha.receiveShadow = true;
    g.add(malha);
  });

  const lista = sortearMata(t, s);
  const folhas = new MeshLambertMaterial({ map: pintarFolhas(), alphaTest: 0.4, side: DoubleSide, vertexColors: true });
  const copas = new InstancedMesh(geometriaDaCopa(), folhas, lista.length);
  const troncos = new InstancedMesh(new CylinderGeometry(0.05, 0.09, 1.2, 7).translate(0, 0.2, 0), new MeshLambertMaterial({ color: '#2e2219' }), lista.length);
  lista.forEach(({ onde, tamanho }, i) => {
    m4.compose(onde, q4.setFromAxisAngle(cima, s.entre(0, TAU)), escala.set(tamanho, tamanho * s.entre(0.85, 1.3), tamanho));
    copas.setMatrixAt(i, m4);
    copas.setColorAt(i, new Color().setHSL(s.entre(0.26, 0.36), 0.25, s.entre(0.72, 0.95)));
    troncos.setMatrixAt(i, m4);
  });
  for (const malha of [copas, troncos]) {
    malha.castShadow = malha.receiveShadow = true;
    g.add(malha);
  }
  return g;
}

/** Do alto o chão vira claridade: no fim da fase só há céu por baixo. */
function sumirNoAlto(material: MeshLambertMaterial, sombra: SombraDaCidade): MeshLambertMaterial {
  material.userData['texturas'] = [sombra.textura];
  material.onBeforeCompile = q => {
    q.vertexShader = q.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMundo;');
    comSombraDaCidade(q, sombra);
    q.fragmentShader = q.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight = reflectedLight.directDiffuse * solNaCidade(vMundo, vec3(0.0)) + reflectedLight.indirectDiffuse * 0.6;
      float longe = max(smoothstep(110.0, 270.0, cameraPosition.y), 0.7 * smoothstep(180.0, 900.0, distance(cameraPosition, vMundo)));
      outgoingLight = mix(outgoingLight, vec3(0.42, 0.58, 0.96), longe);
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'libelula-chao';
  return material;
}

const sorte = (i: number, j: number, k: number) => {
  const n = Math.sin(i * 41.3 + j * 289.1 + k * 73.7) * 43758.5453;
  return n - Math.floor(n);
};

const MEIA_RUA = 13;
const CARROS = 70;

/** Avenida, calçadas e quarteirões lá embaixo, com carros. */
export class Ruas extends Group {
  readonly #carros: InstancedMesh;
  readonly #lista: { s: number; u: number; vel: number }[] = [];

  constructor(private readonly t: Trajeto, sombra: SombraDaCidade) {
    super();
    const s = new Sorteio(8);
    const asfalto = pintarTextura(256, 512, (u, v) => {
      const x = Math.abs(u - 0.5) * 2;
      const grao = fractal(u * 20, v * 40, 3, 3, 20) * 0.05;
      if (x > 0.8) {
        const laje = Math.min((v * 32) % 1, 1 - ((v * 32) % 1)) < 0.04 ? 0.08 : 0;
        return [0.6 + grao - laje, 0.61 + grao - laje, 0.68 + grao - laje];
      }
      const faixa = (Math.abs(x - 0.4) < 0.012 && (v * 10) % 1 < 0.45) || Math.abs(x - 0.03) < 0.012 || Math.abs(x - 0.77) < 0.01;
      const cruza = v < 0.06 && (u * 26) % 1 < 0.5;
      const k = 0.24 + grao;
      return faixa || cruza ? [0.78, 0.76, 0.66] : [k, k * 1.02, k * 1.18];
    });
    const fita = (de: number, ate: number, y: number, volta: number, material: MeshLambertMaterial) => {
      const g = new PlaneGeometry(1, 1, 1, 260);
      const pos = g.attributes['position']!;
      const uv = g.attributes['uv']!;
      const n = g.attributes['normal']!;
      for (let i = 0; i < pos.count; i++) {
        const k = misturar(-300, 2700, pos.getY(i) + 0.5);
        // Largura limitada na parte de dentro das curvas, para a fita não dobrar sobre si.
        t.ponto(k, misturar(ate, de, pos.getX(i) + 0.5), 0, p);
        const u = pos.getX(i) + 0.5;
        pos.setXYZ(i, p.x, y, p.z);
        n.setXYZ(i, 0, 1, 0);
        uv.setXY(i, u, k / volta);
      }
      const malha = new Mesh(g, material);
      malha.receiveShadow = true;
      this.add(malha);
    };
    fita(-MEIA_RUA, MEIA_RUA, 0.06, 64, sumirNoAlto(new MeshLambertMaterial({ map: asfalto, side: DoubleSide }), sombra));
    // Quarteirões vistos do alto: calçada, lotes com telhado e sombra, praças e estacionamentos.
    const quarteirao = pintarTextura(1024, 1024, (u, v) => {
      const [x, y] = [(u * 4) % 1, (v * 4) % 1];
      const beira = Math.min(x, 1 - x, y, 1 - y);
      const [i, j] = [Math.floor(u * 4), Math.floor(v * 4)];
      if (beira < 0.085) {
        const meio = Math.min(Math.abs(x - 0.5), Math.abs(y - 0.5)) < 0.4 && beira < 0.004;
        return meio ? [0.8, 0.78, 0.6] : [0.27, 0.28, 0.34];
      }
      if (beira < 0.105) return [0.5, 0.51, 0.57];
      const [nx, ny] = [2 + Math.floor(sorte(i, j, 1) * 3), 2 + Math.floor(sorte(i, j, 2) * 2)];
      const [a, b] = [((x - 0.105) / 0.79) * nx, ((y - 0.105) / 0.79) * ny];
      const [li, lj] = [i * 8 + Math.floor(a), j * 8 + Math.floor(b)];
      const [p, q] = [a % 1, b % 1];
      const tipo = sorte(li, lj, 3);
      const grao = fractal(u * 40, v * 40, 3, 61, 40);
      if (tipo > 0.8) return [0.2 + grao * 0.12, 0.36 + grao * 0.16, 0.2 + grao * 0.08];
      const dentro = Math.min(p, 1 - p, q, 1 - q);
      if (dentro < 0.05) return [0.33, 0.34, 0.41];
      // Sombra do próprio prédio nos dois lados de dentro da mureta.
      const sombra = p < 0.11 || q < 0.11 ? 0.72 : 1;
      const caixa = Math.abs(p - 0.3 - sorte(li, lj, 5) * 0.4) < 0.1 && Math.abs(q - 0.3 - sorte(li, lj, 6) * 0.4) < 0.13 ? 1.18 : 1;
      const tom = (0.36 + sorte(li, lj, 4) * 0.26 + grao * 0.06) * sombra * caixa;
      return tipo > 0.62 ? [tom * 0.92, tom * 0.74, tom * 0.7] : [tom * 0.94, tom * 0.96, tom * 1.08];
    });
    const chao = new Mesh(new PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2), sumirNoAlto(new MeshLambertMaterial({ map: quarteirao }), sombra));
    quarteirao.repeat.set(15, 15);
    t.ponto(1200, 0, 0, chao.position).setY(0);
    chao.receiveShadow = true;
    this.add(chao);

    const caixa = (mx: number, my: number, mz: number, y: number, z: number, cor: string) => {
      const g = new CylinderGeometry(1, 1, 2, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
      const pos = g.attributes['position']!;
      const cores = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const fino = pos.getY(i) > 0 ? 0.8 : 1;
        pos.setXYZ(i, Math.sign(pos.getX(i)) * mx * fino, pos.getY(i) * my + y, Math.sign(pos.getZ(i)) * mz * fino + z);
        new Color(cor).toArray(cores, i * 3);
      }
      g.deleteAttribute('uv');
      g.setAttribute('color', new BufferAttribute(cores, 3));
      g.computeVertexNormals();
      return g;
    };
    const carro = mergeGeometries([caixa(0.95, 0.38, 2.3, 0.6, 0, '#ffffff'), caixa(0.85, 0.32, 1.25, 1.25, -0.2, '#30364a')]);
    this.#carros = new InstancedMesh(carro, new MeshLambertMaterial({ vertexColors: true }), CARROS);
    const cores = ['#e8e9ee', '#1d2030', '#b3201c', '#d9a81c', '#2f55a8', '#8d93a4', '#f4f4f6'];
    for (let i = 0; i < CARROS; i++) {
      const l = i % 2 ? 1 : -1;
      this.#lista.push({ s: s.entre(-150, 2500), u: l * (i % 4 < 2 ? 2.8 : 7.6), vel: -l * s.entre(9, 15) });
      this.#carros.setColorAt(i, new Color(s.escolher(cores)));
    }
    this.#carros.frustumCulled = false;
    this.add(this.#carros);
  }

  atualizar(tempo: number): void {
    this.#lista.forEach(({ s, u, vel }, i) => {
      const k = ((((s + 200 + vel * tempo) % 2700) + 2700) % 2700) - 200;
      this.t.ponto(k, u, 0, p).setY(0.05);
      this.#carros.setMatrixAt(i, m4.makeRotationY(this.t.rumo(k) + (vel < 0 ? Math.PI : 0)).setPosition(p));
    });
    this.#carros.instanceMatrix.needsUpdate = true;
  }
}

const TUFOS = 14;

/** Nuvens de tufos macios, de frente para a câmera: um tapete que cobre o chão no fim e ilhas em volta. */
export function criarNuvens(t: Trajeto, semente: number): InstancedMesh<PlaneGeometry, ShaderMaterial> {
  const s = new Sorteio(semente * 7 + 71);
  const nuvens: { onde: Vector3; tamanho: number; chata: number }[] = [];
  for (let i = 0; i < 90; i++) {
    const k = s.entre(CEU + 420, FIM + 1000);
    const u = s.entre(-1, 1) * misturar(260, 900, s.valor());
    const onde = t.ponto(k, u, 0, new Vector3());
    // Cada vez mais alto e mais cheio depois que a cidade acaba.
    onde.y = t.altura(k) - misturar(190, 105, degrau(1950, 2450, k)) - s.entre(0, 45);
    nuvens.push({ onde, tamanho: s.entre(50, 130), chata: 0.36 });
  }
  for (let i = 0; i < 26; i++) {
    const k = s.entre(CEU + 160, FIM + 700);
    const l = s.chance(0.5) ? 1 : -1;
    const onde = t.ponto(k, l * s.entre(130, 480), s.entre(-40, 150), new Vector3());
    nuvens.push({ onde, tamanho: s.entre(24, 66), chata: 0.55 });
  }
  const tufo = pintarTextura(128, 128, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    const f = fractal(u * 5 + 3, v * 5, 5, 81);
    const a = limitar((1 - r + f * 0.62) * 1.5, 0, 1) * limitar((1 - r) * 4, 0, 1);
    return [0.5 + f * 0.8 + (v - 0.5) * 0.5, 0, 0, a * a * (3 - 2 * a)];
  });
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { mapa: { value: tufo }, claro: { value: new Color('#ffffff') }, escuro: { value: new Color('#86a6f2') }, ceu: { value: new Color('#8db4ff') } },
    vertexShader: /* glsl */ `
      attribute vec2 jeito;
      varying vec2 vUv;
      varying float vAlfa, vLonge, vLuz;
      void main() {
        vec4 meio = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float t = length(instanceMatrix[0].xyz);
        float c = cos(jeito.x), s = sin(jeito.x);
        meio.xy += mat2(c, s, -s, c) * position.xy * t;
        vUv = uv;
        vLuz = jeito.y;
        vAlfa = smoothstep(2.0, t * 0.7, -meio.z);
        vLonge = smoothstep(200.0, 1700.0, length(meio.xyz));
        gl_Position = projectionMatrix * meio;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D mapa;
      uniform vec3 claro, escuro, ceu;
      varying vec2 vUv;
      varying float vAlfa, vLonge, vLuz;
      void main() {
        vec4 t = texture2D(mapa, vUv);
        vec3 cor = mix(escuro, claro, clamp(t.r * 0.6 + vLuz * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(mix(cor, ceu, vLonge * 0.65), t.a * vAlfa * 0.36);
      }`,
  });
  const malha = new InstancedMesh(new PlaneGeometry(1, 1), material, nuvens.length * TUFOS);
  const jeito = new Float32Array(nuvens.length * TUFOS * 2);
  // De longe para perto no sentido do voo: a ordem de desenho sai certa sem ordenar a cada quadro.
  const tufos = nuvens
    .flatMap(({ onde, tamanho, chata }) =>
      Array.from({ length: TUFOS }, () => {
        const [a, r] = [s.entre(0, TAU), Math.sqrt(s.valor())];
        const alto = s.entre(-0.4, 1) * (1 - r * 0.7);
        const x = onde.x + Math.cos(a) * r * tamanho;
        const z = onde.z + Math.sin(a) * r * tamanho * 0.7;
        return { x, y: onde.y + alto * tamanho * chata, z, t: tamanho * s.entre(0.6, 1.05), giro: s.entre(0, TAU), luz: degrau(-0.4, 0.8, alto) };
      }),
    )
    .sort((a, b) => b.z - a.z);
  tufos.forEach((o, i) => {
    malha.setMatrixAt(i, m4.makeScale(o.t, o.t, o.t).setPosition(o.x, o.y, o.z));
    jeito.set([o.giro, o.luz], i * 2);
  });
  malha.geometry.setAttribute('jeito', new InstancedBufferAttribute(jeito, 2));
  malha.frustumCulled = false;
  malha.renderOrder = 10;
  return malha;
}
