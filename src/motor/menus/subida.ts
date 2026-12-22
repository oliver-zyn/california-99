import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { distanciaDaBorda, relevoDaCalifornia } from '../california';
import { degrau, entradaSaida, limitar, misturar } from '../contas';
import { criarCeu } from '../efeitos/ceu';
import { luzAmbiente } from '../luz';
import { descartar } from '../descarte';
import { pintarTextura, repetir } from '../efeitos/texturas';
import { fractal, ruido, Sorteio } from '../sorteio';

/** Segundos: sobe da folha até as nuvens, mostra a ilha, desce o olhar para o céu. */
const SUBIR = 3.3;
const ILHA = 1.9;
const VIRAR = 0.75;
const NEVOA = '#a4acf2';
export const DURACAO_DA_SUBIDA = SUBIR + ILHA + VIRAR;

/** Folha com lóbulos largos e tortos, cada um de um tamanho, meio dobrados sobre a nervura. */
function folhaDeSamambaia(comprimento: number, sorteio: Sorteio): BufferGeometry {
  const pontos: number[] = [];
  const pares = 34;
  const eixo = (t: number): [number, number, number] => [
    t * comprimento,
    0.25 * Math.sin(t * 2.4) - t * t * 0.95,
    torto * Math.sin(t * 2.6) * 0.16,
  ];
  const torto = sorteio.entre(-1, 1);
  const triangulo = (...p: [number, number, number][]) => {
    for (const q of [...p, p[2]!, p[1]!, p[0]!]) pontos.push(...q);
  };
  for (const s of [-1, 1]) {
    for (let i = 1; i < pares; i++) {
      // Falta um lóbulo aqui e ali, como em folha de verdade.
      if (sorteio.chance(0.05)) continue;
      const t = (i + sorteio.entre(-0.3, 0.3)) / pares;
      const [x, y, z] = eixo(t);
      const tamanho = 0.4 * Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.14)) ** 0.7 * sorteio.entre(0.72, 1.12);
      const largo = (comprimento / pares) * sorteio.entre(0.42, 0.62);
      const avanco = tamanho * sorteio.entre(0.28, 0.62);
      const cai = tamanho * sorteio.entre(0.05, 0.34);
      const meio: [number, number, number] = [x + avanco * 0.45, y + tamanho * 0.07, z + s * tamanho * 0.52];
      const ponta: [number, number, number] = [x + avanco, y - cai, z + s * tamanho];
      const antes: [number, number, number] = [x - largo, y, z];
      const depois: [number, number, number] = [x + largo, y, z];
      const a1: [number, number, number] = [meio[0] - largo * 0.95, meio[1] - 0.012, meio[2]];
      const b1: [number, number, number] = [meio[0] + largo * 0.85, meio[1] - 0.012, meio[2]];
      triangulo(antes, a1, b1);
      triangulo(antes, b1, depois);
      triangulo(a1, ponta, b1);
    }
  }
  // Nervura: uma fita fina por cima.
  for (let i = 0; i < 16; i++) {
    const [x1, y1, z1] = eixo(i / 16);
    const [x2, y2, z2] = eixo((i + 1) / 16);
    const g1 = 0.022 * (1 - i / 17);
    triangulo([x1, y1 + 0.012, z1 - g1], [x2, y2 + 0.012, z2 - g1], [x2, y2 + 0.012, z2 + g1]);
    triangulo([x1, y1 + 0.012, z1 - g1], [x2, y2 + 0.012, z2 + g1], [x1, y1 + 0.012, z1 + g1]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pontos), 3));
  g.computeVertexNormals();
  return g;
}

function palmeira(folhas: number, comprimento: number, sorteio: Sorteio): BufferGeometry {
  const partes = Array.from({ length: folhas }, (_, i) => {
    const g = folhaDeSamambaia(comprimento * sorteio.entre(0.82, 1.1), sorteio);
    g.rotateZ(sorteio.entre(-0.1, 0.35));
    g.rotateY((i / folhas) * Math.PI * 2 + sorteio.entre(-0.12, 0.12));
    return g;
  });
  return mergeGeometries(partes);
}

/** Carro visto de cima: carroceria, teto e vidros, com 4,4 m. O teto recebe a cor da instância. */
function carro(): BufferGeometry {
  const pedaco = (l: number, a: number, c: number, y: number, z: number, cor: string) => {
    const g = new BoxGeometry(l, a, c, 2, 1, 2);
    const p = g.attributes['position']!;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) * 0.93);
    }
    g.translate(0, y, z);
    g.computeVertexNormals();
    const c3 = new Color(cor);
    const cores = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c3.toArray(cores, i * 3);
    g.setAttribute('color', new BufferAttribute(cores, 3));
    return g;
  };
  return mergeGeometries([
    pedaco(1.8, 0.7, 4.4, 0.55, 0, '#ffffff'),
    pedaco(1.6, 0.5, 2.3, 1.05, -0.25, '#10131a'),
    pedaco(1.42, 0.16, 1.5, 1.33, -0.3, '#ffffff'),
  ]);
}

function texturaDaIlha() {
  const lado = 640;
  return pintarTextura(lado, lado, (u, v) => {
    const x = (u * 2 - 1) * 1.45;
    const y = (v * 2 - 1) * 1.45;
    const torto = fractal(x * 14, y * 14, 3, 8) * 0.035;
    const d = distanciaDaBorda(x, y) + torto;
    if (d > 0) {
      const h = relevoDaCalifornia(x, y);
      const e = 0.006;
      const luz = 0.72 + (relevoDaCalifornia(x - e, y + e) - relevoDaCalifornia(x + e, y - e)) * 2.6;
      const mato = 0.5 + 0.5 * fractal(x * 60, y * 60, 3, 3);
      const areia = 1 - degrau(0, 0.022, d);
      const rocha = degrau(0.62, 0.92, h);
      const campo = degrau(-0.1, 0.5, ruido(x * 5, y * 5, 31));
      const r = misturar(misturar(0.05, 0.2, campo) + mato * 0.1, 0.5, rocha);
      const g = misturar(misturar(0.2, 0.42, campo) + mato * 0.12, 0.5, rocha);
      const b = misturar(0.03 + mato * 0.04, 0.42, rocha);
      const s = limitar(luz, 0.15, 1.5);
      return [misturar(r * s, 0.86, areia), misturar(g * s, 0.94, areia), misturar(b * s, 0.62, areia)];
    }
    const longe = -d;
    const espuma = Math.exp(-longe * 24);
    const raso = Math.exp(-longe * 9);
    const recife = Math.exp(-(((longe - 0.17 - ruido(x * 3, y * 3, 77) * 0.07) / 0.012) ** 2)) * 0.3;
    const onda = fractal(x * 26, y * 7, 2, 14) * 0.02;
    return [
      0.012 + espuma * 0.75 + recife * 0.15,
      0.05 + raso * 0.6 + espuma * 0.4 + recife * 0.5 + onda,
      0.34 + raso * 0.62 + espuma * 0.2 + recife * 0.75 + onda * 2,
    ];
  });
}

/** A câmera sai de dentro de uma folha, atravessa a cidade e vira a ilha da Califórnia. */
export class Subida {
  readonly #cidade = new Scene();
  readonly #ilha = new Scene();
  readonly #camera = new PerspectiveCamera(58, 1, 0.05, 6000);
  readonly #alvo = new WebGLRenderTarget(4, 4, { samples: 4, minFilter: LinearFilter });
  readonly #borrao: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly #plana = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  #tempo = 0;

  constructor() {
    this.#montarCidade();
    const mapa = texturaDaIlha();
    const mar = new Mesh(new PlaneGeometry(2.9, 2.9), new MeshBasicMaterial({ map: mapa }));
    const fundo = new Mesh(new PlaneGeometry(120, 120), new MeshBasicMaterial({ color: new Color(0.012, 0.05, 0.34) }));
    fundo.position.z = -0.01;
    // Quando a câmera levanta o olhar, o mar acaba numa linha de névoa clara e começa o céu do título.
    const ceu = criarCeu({ topo: '#2a35a8', horizonte: NEVOA, nuvem: '#c3c6f6', sombraDaNuvem: '#6a74cc', cobertura: 0.6, repeticao: 3 });
    // Aqui o alto é +Z: o mapa fica deitado no plano XY.
    ceu.rotation.x = Math.PI / 2;
    this.#ilha.fog = new Fog(NEVOA, 9, 30);
    this.#ilha.add(ceu, fundo, mar);

    this.#borrao = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
        uniforms: { quadro: { value: this.#alvo.texture }, forca: { value: 0 }, claro: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D quadro;
          uniform float forca, claro;
          void main() {
            vec2 d = (vUv - 0.5) * forca;
            vec3 soma = vec3(0.0);
            float ruido = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            for (int i = 0; i < 16; i++) soma += texture2D(quadro, vUv - d * (float(i) + ruido) / 16.0).rgb;
            gl_FragColor = vec4(mix(soma / 16.0, vec3(0.55, 0.85, 0.75), claro), 1.0);
          }`,
      }),
    );
  }

  #montarCidade(): void {
    const cena = this.#cidade;
    const s = new Sorteio(1999);
    const sol = new DirectionalLight('#fff4e0', 5);
    // Alto: a sombra dos viadutos cai perto deles, e o mato em volta da folha fica no sol.
    sol.position.set(-20, 120, 16);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    sol.shadow.bias = -0.0006;
    sol.shadow.normalBias = 0.06;
    // Debaixo das pistas ainda se vê o mato: sombra cheia vira um triângulo preto.
    sol.shadow.intensity = 0.72;
    Object.assign(sol.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 320 });
    cena.add(sol, luzAmbiente('#9aa3c4', 0.34));

    const mato = pintarTextura(512, 512, (u, v) => {
      const moita = 0.5 + 0.9 * fractal(u * 7, v * 7, 3, 4, 7);
      const folha = 0.55 + 1.1 * fractal(u * 44, v * 44, 3, 14, 44) + 0.5 * ruido(u * 170, v * 170, 6, 170);
      const terra = degrau(0.02, 0.34, fractal(u * 4, v * 4, 3, 9, 4)) * 0.85;
      const luz = limitar(moita, 0.2, 1.2) * limitar(folha, 0.15, 1.5);
      const chao = 0.55 + 0.45 * folha;
      return [misturar(0.13 * luz, 0.27 * chao, terra), misturar(0.36 * luz, 0.2 * chao, terra), misturar(0.05 * luz, 0.1 * chao, terra)];
    });
    const chao = new Mesh(new PlaneGeometry(2600, 2600), new MeshPhongMaterial({ map: repetir(mato, 110), shininess: 0 }));
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -2.4;
    chao.receiveShadow = true;
    cena.add(chao);

    const verde = new MeshPhongMaterial({ color: '#1d3a14', shininess: 18, specular: '#22361a' });
    for (const [x, z, folhas, tamanho] of [[0, 0, 13, 2.3], [-5.5, 2.4, 11, 1.5], [-4.2, -3.6, 10, 1.4], [3.8, 5.6, 11, 1.5], [6.5, -5, 10, 1.7]] as const) {
      const planta = new Mesh(palmeira(folhas, tamanho, s), verde);
      planta.position.set(x, x === 0 ? -0.35 : -1.5, z);
      planta.castShadow = planta.receiveShadow = true;
      cena.add(planta);
    }
    const moitas = new InstancedMesh(palmeira(7, 0.62, s), new MeshPhongMaterial({ shininess: 10, specular: '#1c2a14' }), 110);
    const onde = new Matrix4();
    for (let i = 0; i < moitas.count; i++) {
      const [giro, longe, tamanho] = [s.entre(0, 6.28), 1.9 + 15 * s.valor() ** 0.8, s.entre(0.55, 1.5)];
      onde.makeRotationY(s.entre(0, 6.28)).scale(new Vector3(tamanho, tamanho, tamanho));
      onde.setPosition(Math.cos(giro) * longe, -2.3, Math.sin(giro) * longe);
      moitas.setMatrixAt(i, onde);
      moitas.setColorAt(i, new Color('#3d7a24').lerp(new Color('#16330f'), s.valor()));
    }
    moitas.castShadow = moitas.receiveShadow = true;
    cena.add(moitas);
    const pedra = new MeshPhongMaterial({ color: '#6d5238', shininess: 4 });
    for (let i = 0; i < 9; i++) {
      const g = new IcosahedronGeometry(s.entre(0.25, 0.6), 3);
      const p = g.attributes['position']!;
      for (let k = 0; k < p.count; k++) {
        const f = 1 + 0.35 * ruido(p.getX(k) * 4 + i, p.getY(k) * 4 + p.getZ(k) * 3, i);
        p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.7, p.getZ(k) * f);
      }
      g.computeVertexNormals();
      const m = new Mesh(g, pedra);
      const a = s.entre(0, 6.28);
      m.position.set(Math.cos(a) * s.entre(2.6, 8), -2.2, Math.sin(a) * s.entre(2.6, 8));
      m.castShadow = true;
      cena.add(m);
    }

    const asfalto = pintarTextura(256, 256, (u, v) => {
      const grao = 0.36 + ruido(u * 128, v * 128, 2, 128) * 0.05 + fractal(u * 6, v * 6, 3, 5, 6) * 0.12;
      const faixa = Math.abs(((u * 4) % 1) - 0.5) > 0.485 && u > 0.1 && u < 0.9 && (v * 6) % 1 < 0.5 ? 0.42 : 0;
      return [grao + faixa, grao + faixa, grao + 0.01 + faixa];
    });
    const concreto = new MeshPhongMaterial({ color: '#b9b4a6', shininess: 8 });
    const faixas: { grupo: Group; largura: number }[] = [];
    // Cada pista passa por cima da anterior: altura, ângulo, deslocamento e largura.
    for (const [altura, angulo, desvio, largura] of [
      [5, 1.12, 11.5, 13], [10, -0.42, -15, 13], [17, 1.72, 21, 16], [17, 1.6, -23, 15], [29, 0.24, 33, 24], [29, 0.17, -35, 22],
    ] as const) {
      const grupo = new Group();
      const comprimento = 1700;
      const mapa = repetir(asfalto.clone(), 1, comprimento / 24);
      mapa.needsUpdate = true;
      const pista = new Mesh(new BoxGeometry(largura, 0.8, comprimento), [
        concreto, concreto, new MeshPhongMaterial({ map: mapa, shininess: 12 }), concreto, concreto, concreto,
      ]);
      const uv = pista.geometry.attributes['uv']!;
      for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i), uv.getY(i));
      pista.castShadow = pista.receiveShadow = true;
      grupo.add(pista);
      for (const lado of [-1, 1]) {
        const mureta = new Mesh(new BoxGeometry(0.7, 1.3, comprimento), concreto);
        mureta.position.set((lado * largura) / 2, 0.6, 0);
        mureta.castShadow = mureta.receiveShadow = true;
        grupo.add(mureta);
      }
      grupo.position.set(Math.cos(angulo) * desvio, altura, -Math.sin(angulo) * desvio);
      grupo.rotation.y = angulo;
      cena.add(grupo);
      faixas.push({ grupo, largura });
    }
    const quantos = 190;
    const carros = new InstancedMesh(
      carro(),
      new MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: '#ffffff' }),
      quantos,
    );
    const matriz = new Matrix4();
    const cores = ['#e8e8e6', '#b32018', '#23306e', '#17181c', '#6f8f86', '#3f7d3c', '#9aa0aa', '#c9a75a', '#7fa4c4'];
    for (let i = 0; i < quantos; i++) {
      const { grupo, largura } = faixas[i % faixas.length]!;
      grupo.updateMatrixWorld();
      const pistas = Math.floor(largura / 4);
      const x = (Math.floor(s.valor() * pistas) - (pistas - 1) / 2) * 3.9;
      matriz.makeRotationY(x > 0 ? 0 : Math.PI);
      matriz.setPosition(x, 0.4, (Math.floor(i / faixas.length) - 16) * 7.6 + s.entre(-1.4, 1.4));
      carros.setMatrixAt(i, matriz.premultiply(grupo.matrixWorld));
      carros.setColorAt(i, new Color(s.escolher(cores)));
    }
    carros.castShadow = true;
    cena.add(carros);
  }

  iniciar(): void {
    this.#tempo = 0;
  }

  get acabou(): boolean {
    return this.#tempo >= DURACAO_DA_SUBIDA;
  }

  desenhar(renderer: WebGLRenderer, aspecto: number, dt: number): void {
    this.#tempo += dt;
    const { width, height } = renderer.domElement;
    this.#alvo.setSize(width, height);
    const camera = this.#camera;
    camera.aspect = aspecto;
    const u = this.#borrao.material.uniforms;
    const t = this.#tempo;
    let cena: Scene;
    if (t < SUBIR - 0.28) {
      cena = this.#cidade;
      const k = t / SUBIR;
      // A altura cresce aos saltos: devagar entre as folhas, disparada no fim.
      const altura = 1.7 + 5.5 * k + Math.exp(k ** 1.55 * 6.7) - 1;
      const giro = -0.5 + k * 1.5;
      camera.up.set(Math.sin(giro), 0, Math.cos(giro));
      camera.position.set(0.25, altura, 0.2);
      camera.lookAt(0.25 * (1 - k), 0, 0.2 * (1 - k));
      camera.near = Math.max(0.05, altura * 0.02);
      camera.far = altura + 400;
      u['forca']!.value = degrau(0.62, 1, k) * 0.75;
      u['claro']!.value = degrau(0.84, 0.915, k) * 0.5;
    } else {
      cena = this.#ilha;
      const k = limitar((t - SUBIR + 0.28) / 0.75, 0, 1);
      const chegou = 1 - (1 - k) ** 4;
      const vira = entradaSaida(limitar((t - SUBIR - ILHA) / VIRAR, 0, 1));
      const longe = misturar(0.14, 2.35, chegou) + (t - SUBIR) * 0.02;
      camera.up.set(0, 1, 0);
      camera.near = 0.01;
      camera.far = 90;
      camera.position.set(misturar(0.12, 0, chegou), misturar(-0.35, 0, chegou), longe);
      camera.lookAt(camera.position.x, camera.position.y, 0);
      camera.rotateX(vira * 1.35);
      u['forca']!.value = (1 - chegou) * 0.8 + vira * 0.12;
      u['claro']!.value = (1 - degrau(0, 0.5, k)) * 0.5;
    }
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(this.#alvo);
    renderer.clear();
    renderer.render(cena, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.#borrao, this.#plana);
  }

  liberar(): void {
    descartar(this.#cidade);
    descartar(this.#ilha);
    this.#alvo.dispose();
    this.#borrao.geometry.dispose();
    this.#borrao.material.dispose();
  }
}
