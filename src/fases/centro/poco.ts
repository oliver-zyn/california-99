import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  type DataTexture,
  Group,
  InstancedMesh,
  type IUniform,
  Matrix4,
  Mesh,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
} from 'three';
import { degrau, limitar, misturar, TAU } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../motor/sorteio';
import { corDoCarro, Garagem } from '../terremoto/carros';
import { tapaALente } from './camera';
import { Fluxo } from './fluxo';
import { clima, cristal, cristalino, FOCOS, incandescente, pedregulho, type Pedraria, rochoso, tufoDeCristais, vigaDePedra } from './rocha';
import { alturaDe, ALTO, BOCA, CRISTAIS, type Descida, GARGANTA, type Perigo, RAIO, RAIO_DA_BOCA } from './roteiro';

/** Altura de um pedaço do poço. O mesmo pedaço se repete: a parede de cima emenda na de baixo. */
const PEDACO = 64;
const [VOLTAS, LINHAS] = [150, 120];
/** Nenhuma pedra da parede chega mais perto do meio que isto. */
const MAIS_PERTO = 8.7;

/** Patamares: a rocha avança em blocos de face reta, com quina viva entre um e outro. */
const blocos = (v: number, passos: number) => {
  const n = v * passos;
  const i = Math.floor(n);
  return (i + degrau(0.62, 1, n - i)) / passos;
};

/** Raio da parede no ângulo `a` e na altura `y`, dentro de um pedaço. */
function raioDaParede(a: number, y: number): number {
  const [u, t] = [a / TAU, y / PEDACO];
  const grande = blocos(fractal(u * 5, t * 5, 3, 71, 5), 5);
  // Lajes deitadas que avançam para dentro, e gretas de cima a baixo.
  const laje = blocos(fractal(u * 8, t * 22, 2, 73, 8, 22), 4);
  const greta = Math.max(0, 1 - Math.abs(fractal(u * 7, t * 3, 3, 79, 7, 3)) * 9);
  return RAIO + 0.9 + grande * 5.6 + laje * 2.1 + greta * 2.2 + fractal(u * 40, t * 40, 2, 83, 40) * 0.5;
}

function pedacoDoPoco(): BufferGeometry {
  const p: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= LINHAS; j++) {
    for (let i = 0; i <= VOLTAS; i++) {
      const a = ((i % VOLTAS) / VOLTAS) * TAU;
      const r = Math.max(MAIS_PERTO, raioDaParede(a, ((j % LINHAS) / LINHAS) * PEDACO));
      p.push(Math.sin(a) * r, (j / LINHAS) * PEDACO, Math.cos(a) * r);
    }
  }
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

/** Vapor vermelho em volta da boca, que não some na névoa. */
function halo(): Mesh<PlaneGeometry, ShaderMaterial> {
  const m = new Mesh(
    new PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { forca: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float forca;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          gl_FragColor = vec4(vec3(0.15, 0.036, 0.004) * pow(max(0.0, 1.0 - r), 1.8) * smoothstep(0.1, 0.4, r) * forca, 1.0);
        }`,
    }),
  );
  m.frustumCulled = false;
  return m;
}

/** Bola de luz macia. */
export const pintarBrilho = (): DataTexture =>
  pintarTextura(64, 64, (u, v) => {
    const k = Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2);
    return [k ** 2, k ** 2, k ** 2, 1];
  });

interface Foco {
  y: number;
  lugar: Vector3;
  alcance: number;
  cor: Color;
}

const LILAS = new Color('#a49cf4');
const LAVA_VIVA = new Color('#ff6a14');

/** O poço inteiro: paredes que se repetem, o que vem de encontro, os cristais, as luzes soltas e o pó. */
export class Poco extends Group {
  readonly #pedacos: Mesh[] = [];
  readonly #coisas: { o: Perigo; objeto: Object3D; gira: number; foco: Foco | null; sumiu: boolean }[] = [];
  readonly #focos: Foco[] = [];
  readonly #perto: { f: Foco; d: number }[] = [];
  readonly #halo = halo();
  readonly #fluxo = new Fluxo();
  readonly #soltos: { malha: InstancedMesh; i: number; lugar: Vector3; tamanho: number; giro: number }[] = [];
  readonly #malhasSoltas: InstancedMesh[];
  readonly #m = new Matrix4();
  readonly #q = new Quaternion();
  readonly #e = new Vector3();
  readonly #eixo = new Vector3();

  constructor({ perigos }: Descida, pedraria: Pedraria, grao: Texture, tempo: IUniform<number>, semente: number) {
    super();
    const s = new Sorteio(semente * 3 + 900);
    const parede = rochoso(pedraria, { porMetro: 0.12, poco: true, specular: '#000000' });
    const g = pedacoDoPoco();
    for (let y = BOCA; y < ALTO + 60; y += PEDACO) {
      const m = new Mesh(g, parede);
      m.position.y = y;
      m.frustumCulled = false;
      this.#pedacos.push(m);
      this.add(m);
    }
    this.#montarPerigos(perigos, pedraria, grao, tempo);
    this.#montarCristais(s);
    // O que ainda entra da rua: acende a parede atrás dele na chegada.
    for (const [a, y, x] of [[0.1, ALTO - 9, 1.5], [0.5, ALTO - 24, 1.3], [2.4, ALTO - 38, 0.9], [4.6, ALTO - 46, 1.0], [1.2, ALTO - 62, 0.8]] as const) {
      this.#focos.push({ y, lugar: new Vector3(Math.sin(a) * 4.6, y, Math.cos(a) * 4.6), alcance: 12, cor: new Color('#d9d2bd').multiplyScalar(x) });
    }
    // Bolsões de lava na parede da garganta: só o clarão e as rachaduras, sem objeto.
    for (let y = GARGANTA + 18, a = s.entre(0, TAU); y > BOCA + 12; y -= s.entre(8, 14), a += s.entre(1.6, 3.4)) {
      this.#focos.push({ y, lugar: new Vector3(Math.sin(a) * (RAIO - 0.6), y, Math.cos(a) * (RAIO - 0.6)), alcance: s.entre(6, 9.5), cor: LAVA_VIVA.clone().multiplyScalar(s.entre(0.8, 1.35)) });
    }
    this.add(this.#halo, this.#fluxo);
    this.#malhasSoltas = [...new Set(this.#soltos.map(x => x.malha))];
  }

  #montarPerigos(perigos: readonly Perigo[], pedraria: Pedraria, grao: Texture, tempo: IUniform<number>): void {
    const solta = rochoso(pedraria, { porMetro: 0.2, contorno: 0.95, color: '#d8cfc4', specular: '#3a2c20' });
    const pedras = [1, 2, 3].map(n => pedregulho(n * 7));
    const vigas = [1, 2].map(vigaDePedra);
    const cristais = cristalino('#a598d8', 0.94);
    const brasa = incandescente(grao, tempo);
    const brilho = new SpriteMaterial({ map: pintarBrilho(), color: '#ff5a10', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    const garagem = new Garagem();
    const tufos = new Map<number, BufferGeometry>();
    perigos.forEach((o, i) => {
      let objeto: Object3D;
      let foco: Foco | null = null;
      const ilumina = (lugar: Vector3, alcance: number, cor: Color) => {
        foco = { y: o.y, lugar, alcance, cor };
        this.#focos.push(foco);
      };
      if (o.tipo === 'pedra') {
        objeto = new Mesh(pedras[i % 3], solta);
        objeto.scale.setScalar(o.raio * 1.04);
        objeto.position.set(o.x, o.y, o.z);
      } else if (o.tipo === 'brasa') {
        objeto = new Group();
        const miolo = new Mesh(pedras[i % 3], brasa);
        miolo.scale.setScalar(o.raio * 1.04);
        const luz = new Sprite(brilho);
        luz.scale.setScalar(o.raio * 6.5);
        objeto.add(miolo, luz);
        // Pingos que se soltam dela.
        for (let k = 0; k < 9; k++) {
          const pingo = new Mesh(pedras[k % 3], brasa);
          const a = k * 2.4;
          pingo.position.set(Math.sin(a) * o.raio * (1.1 + (k % 3) * 0.3), -0.6 - k * 0.55, Math.cos(a) * o.raio * (1.1 + (k % 4) * 0.22));
          pingo.scale.set(0.2 - k * 0.013, 0.5 - k * 0.03, 0.2 - k * 0.013);
          objeto.add(pingo);
        }
        objeto.position.set(o.x, o.y, o.z);
        ilumina(objeto.position, 12, LAVA_VIVA.clone().multiplyScalar(1.5));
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
        const [x, z] = [Math.sin(o.angulo), Math.cos(o.angulo)];
        objeto.position.set(x * (o.alcance + longo), o.y, z * (o.alcance + longo));
        objeto.rotation.y = o.angulo + Math.PI;
        ilumina(new Vector3(x * 7, o.y + 1, z * 7), 11, LILAS.clone().multiplyScalar(1.7));
      } else {
        const modelo = (['sedan', 'fusca', 'cupe'] as const)[i % 3]!;
        const carro = garagem.criar(modelo, corDoCarro(modelo, o.cor));
        carro.position.y = -0.7;
        objeto = new Group().add(carro);
        objeto.position.set(o.x, o.y, o.z);
      }
      objeto.name = `perigo_${i}`;
      this.#coisas.push({ o, objeto, gira: ((i * 0.37) % 1) - 0.5, foco, sumiu: false });
      this.add(objeto);
    });
  }

  /** Tufos presos na parede, que são as lâmpadas da gruta, e cristais soltos no ar rente a ela. */
  #montarCristais(s: Sorteio): void {
    const vidro = cristalino();
    const presos = [21, 22, 23].map(n => new InstancedMesh(tufoDeCristais(n, 3.4), vidro, 16));
    const contagem = [0, 0, 0];
    let [y, a] = [CRISTAIS + 34, s.entre(0, TAU)];
    for (let n = 0; y > GARGANTA - 60; n++) {
      const k = n % 3;
      const i = contagem[k]!;
      if (i >= 16) break;
      contagem[k] = i + 1;
      // Depois da gruta sobram poucos, cada vez menores.
      const cheio = degrau(GARGANTA - 70, GARGANTA + 20, y);
      const tamanho = s.entre(0.55, 1.05) * (0.45 + 0.55 * cheio);
      const lugar = new Vector3(Math.sin(a) * (RAIO + 0.9), y, Math.cos(a) * (RAIO + 0.9));
      this.#q.setFromUnitVectors(this.#eixo.set(0, 0, 1), this.#e.set(-lugar.x, s.entre(-3, 6), -lugar.z).normalize());
      presos[k]!.setMatrixAt(i, this.#m.compose(lugar, this.#q, new Vector3().setScalar(tamanho)));
      this.#focos.push({ y, lugar: new Vector3(Math.sin(a) * (RAIO - 2.2), y + 0.6, Math.cos(a) * (RAIO - 2.2)), alcance: s.entre(6.5, 10), cor: LILAS.clone().multiplyScalar((1.25 + tamanho * 0.7) * (0.3 + 0.7 * cheio)) });
      y -= s.entre(5, 9);
      a += s.entre(1.4, 3.2);
    }
    presos.forEach((m, k) => {
      m.count = contagem[k]!;
      m.frustumCulled = false;
      this.add(m);
    });
    const formas = [2, 5].map(n => new InstancedMesh(cristal(n), vidro, 26));
    formas.forEach(malha => {
      malha.frustumCulled = false;
      for (let i = 0; i < 26; i++) {
        const [b, d] = [s.entre(0, TAU), s.entre(7.9, 8.6)];
        this.#soltos.push({ malha, i, lugar: new Vector3(Math.sin(b) * d, s.entre(GARGANTA - 20, CRISTAIS + 40), Math.cos(b) * d), tamanho: s.entre(0.14, 0.4), giro: s.entre(-1, 1) });
      }
      this.add(malha);
    });
  }

  /** `y` é a altura de quem cai; `rapidez`, em m/s; `boca`, a altura em que a lava aparece. */
  desenhar(y: number, tempo: number, olho: Vector3, rapidez: number, boca: number): void {
    for (const m of this.#pedacos) m.visible = m.position.y < olho.y + 26 && m.position.y + PEDACO > Math.max(boca - 2, y - 170);
    for (const coisa of this.#coisas) {
      const { o, objeto, gira, foco } = coisa;
      const alto = alturaDe(o, y);
      // O que some não volta: a lente treme, e a pedra piscaria na frente dela.
      coisa.sumiu ||= tapaALente(o, y, olho);
      objeto.visible = alto < y + 14 && alto > y - 175 && !coisa.sumiu;
      if (!objeto.visible) {
        if (foco && o.tipo === 'brasa') foco.y = -1e4;
        continue;
      }
      if (o.tipo === 'pedra') objeto.rotation.set(tempo * gira * 0.7, tempo * gira, gira * 6);
      else if (o.tipo === 'carro') {
        objeto.position.y = alto;
        objeto.rotation.set(tempo * (0.5 + gira), gira * 9, tempo * 0.8);
      } else if (o.tipo === 'brasa') {
        objeto.position.y = alto;
        objeto.children[0]!.rotation.set(tempo * (1 + gira), tempo * 0.7, 0);
        if (foco) foco.y = alto;
      }
    }
    for (const c of this.#soltos) {
      if (Math.abs(c.lugar.y - y) > 90) continue;
      this.#eixo.set(Math.sin(c.giro * 9), 1.2, Math.cos(c.giro * 7)).normalize();
      this.#q.setFromAxisAngle(this.#eixo, c.giro * 5 + tempo * (0.5 + Math.abs(c.giro)));
      c.malha.setMatrixAt(c.i, this.#m.compose(c.lugar, this.#q, this.#e.setScalar(c.tamanho)));
    }
    for (const m of this.#malhasSoltas) m.instanceMatrix.needsUpdate = true;
    this.#acender(y, tempo);
    this.#halo.position.y = boca + 3;
    this.#halo.scale.setScalar(RAIO_DA_BOCA * 2.7);
    this.#halo.material.uniforms['forca']!.value = degrau(BOCA, BOCA + 26, y) * misturar(1, 0.75, degrau(ALTO, GARGANTA, y));

    const u = this.#fluxo.material.uniforms;
    const cristais = degrau(CRISTAIS + 40, CRISTAIS, y) * degrau(GARGANTA - 25, GARGANTA + 15, y);
    const lava = degrau(GARGANTA + 25, GARGANTA - 25, y);
    (u['olho']!.value as Vector3).copy(olho);
    u['risco']!.value = limitar(rapidez * 0.021, 0.02, 0.9);
    u['sobe']!.value = tempo * lava * 3;
    u['grosso']!.value = misturar(0.016, 0.03, lava);
    (u['cor']!.value as Color).setRGB(misturar(misturar(0.34, 0.55, cristais), 1, lava), misturar(misturar(0.32, 0.48, cristais), 0.42, lava), misturar(misturar(0.27, 1, cristais), 0.08, lava));
    u['forca']!.value = degrau(BOCA - 20, BOCA + 20, y) * misturar(0.55, 1, Math.max(cristais, lava));
  }

  /** As luzes soltas mais perto de quem cai. A última da fila chega apagada, para nenhuma piscar. */
  #acender(y: number, tempo: number): void {
    const fila = this.#perto;
    fila.length = 0;
    // O que está logo abaixo é o que mais se vê.
    for (const f of this.#focos) {
      const d = f.y > y ? (f.y - y) * 2.5 : y - f.y;
      if (d < 90) fila.push({ f, d });
    }
    fila.sort((a, b) => a.d - b.d);
    const limite = fila[FOCOS]?.d ?? 90;
    for (let i = 0; i < FOCOS; i++) {
      const cor = clima.coresDosFocos.value[i]!;
      const x = fila[i];
      if (!x) {
        cor.setRGB(0, 0, 0);
        continue;
      }
      const { f, d } = x;
      clima.focos.value[i]!.set(f.lugar.x, f.y, f.lugar.z, f.alcance);
      cor.copy(f.cor).multiplyScalar(degrau(limite, limite * 0.6, d) * (0.92 + 0.08 * Math.sin(tempo * 3 + f.alcance * 40)));
    }
  }
}
