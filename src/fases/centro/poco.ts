import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  type IUniform,
  Mesh,
  type MeshPhongMaterial,
  type Object3D,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
} from 'three';
import { misturar, TAU } from '../../motor/contas';
import { fractal } from '../../motor/sorteio';
import { corDoCarro, Garagem } from '../terremoto/carros';
import { cristalino, pedregulho, type Pedraria, rochoso, tufoDeCristais, vigaDePedra } from './rocha';
import { ALTO, alturaDoCarro, BOCA, type Descida, type Perigo, RAIO_DO_JATO } from './roteiro';

/** Altura de um pedaço do poço. O mesmo pedaço se repete: a parede de cima emenda na de baixo. */
const PEDACO = 64;
const RAIO = 9.6;
const [VOLTAS, LINHAS] = [72, 54];

/** Raio da parede no ângulo `a` e na altura `y`, dentro de um pedaço. */
function raioDaParede(a: number, y: number): number {
  const grande = fractal((a / TAU) * 6, (y / PEDACO) * 6, 4, 71, 6);
  // Degraus: prateleiras de rocha que avançam para dentro.
  const camada = Math.abs(fractal((a / TAU) * 4, (y / PEDACO) * 12, 2, 73, 4));
  return RAIO + grande * 5.2 - camada * 1.6;
}

function pedacoDoPoco(): BufferGeometry {
  const p: number[] = [];
  const indices: number[] = [];
  const no = (i: number, j: number): [number, number, number] => {
    const a = ((i % VOLTAS) / VOLTAS) * TAU;
    const r = Math.max(7.6, raioDaParede(a, (j / LINHAS) * PEDACO));
    return [Math.sin(a) * r, (j / LINHAS) * PEDACO, Math.cos(a) * r];
  };
  for (let j = 0; j <= LINHAS; j++) for (let i = 0; i <= VOLTAS; i++) p.push(...no(i, j % LINHAS === 0 ? 0 : j).map((n, e) => (e === 1 ? (j / LINHAS) * PEDACO : n)));
  for (let j = 0; j < LINHAS; j++) {
    for (let i = 0; i < VOLTAS; i++) {
      const a = j * (VOLTAS + 1) + i;
      // Para dentro: é o lado que se vê.
      indices.push(a, a + VOLTAS + 1, a + 1, a + 1, a + VOLTAS + 1, a + VOLTAS + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  // As normais das emendas valem a média dos dois lados.
  const n = g.attributes['normal'] as BufferAttribute;
  const media = (a: number, b: number) => {
    const m = [0, 1, 2].map(e => n.getComponent(a, e) + n.getComponent(b, e));
    const d = Math.hypot(...m) || 1;
    for (const k of [a, b]) n.setXYZ(k, m[0]! / d, m[1]! / d, m[2]! / d);
  };
  for (let j = 0; j <= LINHAS; j++) media(j * (VOLTAS + 1), j * (VOLTAS + 1) + VOLTAS);
  for (let i = 0; i <= VOLTAS; i++) media(i, LINHAS * (VOLTAS + 1) + i);
  return g;
}

/** Clarão da lava lá embaixo, visto pelo buraco do poço: um disco que não some na névoa. */
function clarao(grao: Texture, tempo: IUniform<number>): Mesh<PlaneGeometry, ShaderMaterial> {
  const m = new Mesh(
    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { grao: { value: grao }, tempo, forca: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D grao;
        uniform float tempo, forca;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          // Borda irregular: é a boca do poço recortando a lava.
          float beira = 0.44 + 0.16 * (texture2D(grao, vec2(a * 0.32, 0.4)).g - 0.5) * 2.0;
          float miolo = smoothstep(beira + 0.06, beira - 0.05, r);
          float halo = pow(max(0.0, 1.0 - r), 2.2);
          float turvo = texture2D(grao, vP * 0.4 + tempo * 0.01).g;
          vec3 cor = vec3(1.0, 0.36, 0.05) * miolo * (0.6 + turvo * 0.7) + vec3(0.85, 0.2, 0.03) * halo * 0.6;
          gl_FragColor = vec4(cor * forca, 1.0);
        }`,
    }),
  );
  m.frustumCulled = false;
  return m;
}

/** Coluna de lava que despenca pelo meio do poço. */
function jato(grao: Texture, tempo: IUniform<number>, comprido: number): Mesh {
  const g = new CylinderGeometry(RAIO_DO_JATO, RAIO_DO_JATO * 0.8, comprido, 18, 30, true).translate(0, -comprido / 2, 0);
  return new Mesh(
    g,
    new ShaderMaterial({
      uniforms: { grao: { value: grao }, tempo, comprido: { value: comprido } },
      vertexShader: /* glsl */ `
        uniform sampler2D grao;
        uniform float tempo, comprido;
        varying vec2 vUv;
        varying float vBorda;
        void main() {
          vUv = uv;
          vec3 p = position;
          float ponta = smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.94, uv.y);
          float bojo = textureLod(grao, vec2(uv.x, uv.y * comprido * 0.03 + tempo * 0.35), 3.0).g;
          p.xz *= mix(0.15, 0.75 + bojo * 0.55, ponta);
          vec4 visao = modelViewMatrix * vec4(p, 1.0);
          vBorda = abs(dot(normalize(normalMatrix * normal), normalize(-visao.xyz)));
          gl_Position = projectionMatrix * visao;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D grao;
        uniform float tempo, comprido;
        varying vec2 vUv;
        varying float vBorda;
        void main() {
          float a = texture2D(grao, vec2(vUv.x * 3.0, vUv.y * comprido * 0.11 + tempo * 0.7)).g;
          float b = texture2D(grao, vec2(vUv.x * 7.0 + 0.4, vUv.y * comprido * 0.05 + tempo * 1.1)).g;
          float quente = a * 0.6 + b * 0.5;
          vec3 cor = mix(vec3(0.7, 0.12, 0.01), vec3(1.0, 0.5, 0.06), smoothstep(0.42, 0.6, quente));
          cor = mix(cor, vec3(1.0, 0.92, 0.55), smoothstep(0.57, 0.75, quente) * vBorda);
          gl_FragColor = vec4(cor, 1.0);
        }`,
    }),
  );
}

/** O poço inteiro: paredes que se repetem, o que flutua no caminho e o clarão no fundo. */
export class Poco extends Group {
  readonly #pedacos: Mesh[] = [];
  readonly #coisas: { o: Perigo; objeto: Object3D; gira: number }[] = [];
  readonly clarao: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor({ perigos }: Descida, pedraria: Pedraria, grao: Texture, tempo: IUniform<number>) {
    super();
    const parede = rochoso(pedraria);
    const g = pedacoDoPoco();
    for (let y = BOCA; y < ALTO + 40; y += PEDACO) {
      const m = new Mesh(g, parede);
      m.position.y = y;
      this.#pedacos.push(m);
      this.add(m);
    }
    // O que está solto é mais claro que a parede: dá para ver de longe.
    const solta = rochoso(pedraria, 0.2, { specular: '#6b4a30' });
    solta.color.setRGB(1.5, 1.42, 1.3);
    const pedras = [1, 2, 3].map(n => pedregulho(n * 7));
    const vigas = [1, 2].map(vigaDePedra);
    const cristais: MeshPhongMaterial = cristalino();
    const garagem = new Garagem();
    const tufos = new Map<number, BufferGeometry>();
    perigos.forEach((o, i) => {
      let objeto: Object3D;
      if (o.tipo === 'pedra') {
        objeto = new Mesh(pedras[i % 3], solta);
        objeto.scale.setScalar(o.raio * 1.04);
        objeto.position.set(o.x, o.y, o.z);
      } else if (o.tipo === 'arco') {
        objeto = new Mesh(vigas[i % 2], solta);
        objeto.scale.set(1, o.raio, o.raio);
        // O eixo X da viga fica perpendicular ao desvio.
        objeto.position.set(Math.cos(o.angulo) * o.desvio, o.y, -Math.sin(o.angulo) * o.desvio);
        objeto.rotation.y = o.angulo + Math.PI / 2;
      } else if (o.tipo === 'cristal') {
        const longo = Math.round(11 - o.alcance);
        let tufo = tufos.get(longo);
        if (!tufo) tufos.set(longo, (tufo = tufoDeCristais(longo, longo)));
        objeto = new Mesh(tufo, cristais);
        objeto.position.set(Math.sin(o.angulo) * (o.alcance + longo), o.y, Math.cos(o.angulo) * (o.alcance + longo));
        objeto.rotation.y = o.angulo + Math.PI;
      } else if (o.tipo === 'jato') {
        objeto = jato(grao, tempo, o.comprido);
        objeto.position.set(o.x, o.y, o.z);
      } else {
        const modelo = (['sedan', 'fusca', 'cupe'] as const)[i % 3]!;
        const carro = garagem.criar(modelo, corDoCarro(modelo, o.cor));
        carro.position.y = -0.7;
        objeto = new Group().add(carro);
        objeto.position.set(o.x, o.y, o.z);
      }
      this.#coisas.push({ o, objeto, gira: ((i * 0.37) % 1) - 0.5 });
      this.add(objeto);
    });
    this.clarao = clarao(grao, tempo);
    this.add(this.clarao);
  }

  /** `y` é a altura de quem cai. */
  desenhar(y: number, tempo: number): void {
    for (const m of this.#pedacos) m.visible = m.position.y < y + 14 && m.position.y + PEDACO > y - 190;
    for (const { o, objeto, gira } of this.#coisas) {
      const alto = o.tipo === 'jato' ? o.y - o.comprido : o.y;
      objeto.visible = alto < y + 12 && o.y > y - 175;
      if (!objeto.visible) continue;
      if (o.tipo === 'pedra') objeto.rotation.set(tempo * gira * 0.7, tempo * gira, gira * 6);
      else if (o.tipo === 'carro') {
        objeto.position.y = alturaDoCarro(o, y);
        objeto.rotation.set(tempo * (0.5 + gira), gira * 9, tempo * 0.8);
      }
    }
    // Longe, o clarão fica a uma distância fixa; perto do fim, a lava de verdade toma o lugar.
    const perto = 1 - y / ALTO;
    this.clarao.position.y = Math.max(BOCA - 6, y - misturar(118, 82, perto));
    this.clarao.scale.setScalar(30 + perto * 20);
    this.clarao.visible = y > BOCA + 30;
    this.clarao.material.uniforms['forca']!.value = (0.32 + perto * 1.0) * Math.min(1, Math.max(0, (y - BOCA - 30) / 90));
  }
}
