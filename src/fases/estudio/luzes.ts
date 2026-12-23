import {
  AdditiveBlending, AmbientLight, Color, ConeGeometry, DirectionalLight, DoubleSide, Group, Mesh, PointLight, ShaderMaterial, SpotLight, Vector3,
} from 'three';
import { aproximar, limitar } from '../../motor/contas';
import { Sol } from '../../motor/luz';
import type { IdSala, Trilho } from './mapa';

type Lugar = readonly [number, number, number];

/** Refletor de teto: cone duro de `de` até `ate`. Força 1 deixa o alvo com a cor exata do material. */
interface Foco {
  de: Lugar;
  ate: Lugar;
  cor: string;
  forca: number;
  /** Meia abertura, em radianos. */
  abre: number;
  borda?: number;
  /** Quanto do facho se vê no ar, de 0 a 1. */
  ar?: number;
}

/**
 * Focos na ordem do caminho. A placa recebe sempre oito por vez, em rodízio, e só o primeiro de cada quatro faz
 * sombra: por isso a luz principal de cada trecho fica nos múltiplos de quatro.
 */
export const FOCOS: readonly Foco[] = [
  // espaço
  { de: [-10.6, 7.4, 112], ate: [-9.2, 0, 104.4], cor: '#dce8ff', forca: 1.25, abre: 0.5, ar: 0.5 },
  { de: [-24, 7.6, 104], ate: [-19, 0, 97.4], cor: '#ffe6c8', forca: 0.95, abre: 0.4, ar: 0.7 },
  { de: [-32, 7.4, 96], ate: [-28.6, 0, 103], cor: '#c8d4ff', forca: 0.8, abre: 0.4, ar: 0.4 },
  { de: [-28, 4.6, 121], ate: [-28, 0, 113.4], cor: '#ffe2a0', forca: 0.9, abre: 0.46 },
  // cozinha
  { de: [-20.9, 6.6, 119.6], ate: [-29.4, 0.9, 128.4], cor: '#fff2d4', forca: 0.92, abre: 0.62, ar: 0.35 },
  { de: [-24.6, 6.4, 127], ate: [-31, 2.2, 136], cor: '#ffe49a', forca: 0.72, abre: 0.6 },
  { de: [-21, 6, 138.4], ate: [-25.6, 0.6, 147], cor: '#e4eeff', forca: 1.15, abre: 0.55, ar: 0.4 },
  { de: [-15, 5.2, 149.6], ate: [-21.4, 0, 146.4], cor: '#ffb478', forca: 0.7, abre: 0.5 },
  // castelo
  { de: [-6.6, 7.6, 150.2], ate: [-10.8, 0, 146], cor: '#d4deff', forca: 1.9, abre: 0.5, ar: 0.7 },
  { de: [-3.4, 6.6, 143.4], ate: [0, 2.2, 151.8], cor: '#ffdcb0', forca: 1.7, abre: 0.52, ar: 0.3 },
  { de: [11.4, 7.6, 150], ate: [7, 0, 145.8], cor: '#c4d0ff', forca: 1.7, abre: 0.48, ar: 0.6 },
  { de: [9.4, 6.4, 149.6], ate: [13.6, 2, 141.3], cor: '#ffb070', forca: 1.2, abre: 0.5 },
  { de: [22.6, 7.6, 143], ate: [18, 0, 147], cor: '#e4eaff', forca: 1.9, abre: 0.5, ar: 0.7 },
  { de: [22.4, 6.6, 144], ate: [26.4, 2.2, 151.8], cor: '#ffdcb0', forca: 1.6, abre: 0.52, ar: 0.3 },
  { de: [38.6, 7, 145], ate: [33.4, 0, 149.4], cor: '#d4deff', forca: 1.7, abre: 0.48, ar: 0.6 },
  { de: [40, 7.4, 158], ate: [34.6, 0, 160.4], cor: '#b8c0ff', forca: 0.9, abre: 0.46 },
  // ateliê
  { de: [38.6, 7.6, 165.4], ate: [36.7, 1.1, 172.8], cor: '#ffe6bc', forca: 1.2, abre: 0.4, ar: 0.4 },
  { de: [36.6, 5.8, 160.4], ate: [29, 2.8, 166], cor: '#eceade', forca: 1.8, abre: 0.66 },
  { de: [31, 8, 173.6], ate: [36.4, 0, 166.4], cor: '#d4d4ff', forca: 1.15, abre: 0.52, ar: 0.3 },
];

interface Ponto {
  em: Lugar;
  cor: string;
  forca: number;
  alcance: number;
  /** Tremula como fogo, pisca como luz de aviso ou anda com a nave. */
  vida?: 'fogo' | 'pisca' | 'nave';
}

/** Luzes curtas, também na ordem do caminho: quatro por vez. */
export const PONTOS: readonly Ponto[] = [
  { em: [-4.2, 3.6, 43], cor: '#ff2a14', forca: 9, alcance: 7 },
  { em: [-4.2, 3.6, 74], cor: '#ff2a14', forca: 9, alcance: 7, vida: 'pisca' },
  { em: [-4.2, 4, 101], cor: '#ff2a14', forca: 11, alcance: 8 },
  { em: [-23.8, 3, 94.6], cor: '#30ff70', forca: 9, alcance: 6.5 },
  { em: [-31.6, 4, 104], cor: '#ff3626', forca: 10, alcance: 8 },
  { em: [0, 1.4, 0], cor: '#30ff70', forca: 8, alcance: 5.5, vida: 'nave' },
  { em: [-26, 3.2, 142], cor: '#ffb060', forca: 5, alcance: 7 },
  { em: [-14, 3.3, 142.2], cor: '#ff7a1e', forca: 20, alcance: 9, vida: 'fogo' },
  { em: [-1.4, 3.3, 150.8], cor: '#ff7a1e', forca: 20, alcance: 9, vida: 'fogo' },
  { em: [9.4, 3.3, 142.2], cor: '#ff7a1e', forca: 20, alcance: 9, vida: 'fogo' },
  { em: [25.6, 3.3, 150.8], cor: '#ff7a1e', forca: 20, alcance: 9, vida: 'fogo' },
  { em: [36, 3.3, 142.2], cor: '#ff7a1e', forca: 20, alcance: 9, vida: 'fogo' },
  { em: [38, 7.4, 173.6], cor: '#ff3a16', forca: 8, alcance: 6 },
  { em: [32, 7.4, 173.6], cor: '#ff3a16', forca: 8, alcance: 6 },
  { em: [43.4, 2.6, 172], cor: '#ff9a40', forca: 7, alcance: 6, vida: 'fogo' },
];

export interface Clima {
  ambiente: string;
  forcaAmbiente: number;
  chave: string;
  forcaChave: number;
  /** Do chão para a luz principal. */
  direcao: Lugar;
  /** Segunda direcional. Nas salas é contraluz: vem de onde a câmera olha e só acende as bordas. */
  contorno: string;
  forcaContorno: number;
  /** De onde ela vem, em radianos a partir do rumo da câmera. */
  ladoContorno: number;
  /** Luz curta ao lado da câmera: a pele de quem joga se lê, o cenário segue escuro. */
  rosto: number;
  /** Contorno frio de quem joga, por trás e por cima: fora dos fachos ele não some no preto. */
  beira: number;
}

export const CLIMAS: Record<IdSala, Clima> = {
  // Na rua a segunda luz vem de trás, pela direita: clareia os galpões da esquerda e deixa os da direita no escuro.
  patio: { ambiente: '#8c94b4', forcaAmbiente: 0.5, chave: '#fff0d6', forcaChave: 1.12, direcao: [-0.3, 0.88, 0.3], contorno: '#c0ccf0', forcaContorno: 0.42, ladoContorno: -2.3, rosto: 0.22, beira: 0 },
  espaco: { ambiente: '#46507c', forcaAmbiente: 0.1, chave: '#7088d0', forcaChave: 0.05, direcao: [0.5, 0.8, -0.35], contorno: '#9ab0ff', forcaContorno: 0.2, ladoContorno: 0.7, rosto: 0.42, beira: 2.2 },
  cozinha: { ambiente: '#8c7c64', forcaAmbiente: 0.17, chave: '#ffe8c0', forcaChave: 0.06, direcao: [0.55, 0.75, -0.4], contorno: '#ffe0b0', forcaContorno: 0.12, ladoContorno: 0.7, rosto: 0.16, beira: 0.3 },
  // A luz fria corre rente à parede da direita, do fundo para cá: a da esquerda fica com as tochas.
  castelo: { ambiente: '#586088', forcaAmbiente: 0.22, chave: '#b8c6f0', forcaChave: 0.72, direcao: [0.5, 0.36, -0.6], contorno: '#b0bcff', forcaContorno: 0.22, ladoContorno: 0.7, rosto: 0.4, beira: 1 },
  atelie: { ambiente: '#4c4e88', forcaAmbiente: 0.13, chave: '#8088e0', forcaChave: 0.05, direcao: [0.35, 0.8, -0.6], contorno: '#a8acff', forcaContorno: 0.18, ladoContorno: 0.7, rosto: 0.34, beira: 0.9 },
};

const ORDEM: readonly IdSala[] = ['patio', 'espaco', 'cozinha', 'castelo', 'atelie'];
const VAGAS = 8;
const VAGAS_DE_PONTO = 4;
const QUEDA = 1.2;
const LONGE = new Vector3(0, -4000, 0);
const w = new Vector3();

/** Em que vaga do rodízio cada item da lista fica, dado o primeiro que ainda interessa. */
export function rodizio(primeiro: number, vagas: number, quantos: number): number[] {
  const inicio = limitar(primeiro, 0, Math.max(0, quantos - vagas));
  const saida: number[] = [];
  for (let i = inicio; i < inicio + vagas; i++) saida[i % vagas] = i;
  return saida;
}

/** Facho no ar: some nas bordas, na ponta de baixo e para quem olha de dentro. */
const pintarFacho = () => new ShaderMaterial({
  uniforms: { cor: { value: new Color() }, forca: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vP; varying float vY;
    void main() {
      vY = position.y + 1.0;
      vec4 p = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vP = p.xyz;
      gl_Position = projectionMatrix * p;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 cor; uniform float forca;
    varying vec3 vN; varying vec3 vP; varying float vY;
    void main() {
      float lado = abs(dot(normalize(vN), normalize(vP)));
      float perto = smoothstep(0.6, 3.0, length(vP));
      gl_FragColor = vec4(cor * forca * pow(lado, 2.2) * vY * vY * perto, 1.0);
    }`,
  transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
});

interface Vaga {
  luz: SpotLight;
  facho: Mesh<ConeGeometry, ShaderMaterial>;
  /** Item da lista que está nela. */
  item: number;
  /** De 0 a 1: acende aos poucos quando muda de lugar. */
  acesa: number;
}

/** Sol na rua, refletores dentro. O número de luzes nunca muda: elas trocam de lugar conforme o jogador anda. */
export class Luzes {
  readonly raiz = new Group();
  readonly #ambiente = new AmbientLight();
  /** Uma por sala, só a da vez acesa: a direção de um `Sol` não muda depois de criado. */
  readonly #chaves = Object.fromEntries(
    ORDEM.map(id => [id, new Sol({ direcao: new Vector3(...CLIMAS[id].direcao), sombra: id === 'patio' ? 58 : 4, resolucao: id === 'patio' ? 3072 : 64 })]),
  ) as Record<IdSala, Sol>;
  #chave = this.#chaves.patio;
  readonly #contorno = new DirectionalLight();
  readonly #rosto = new PointLight('#fff0e4', 0, 4.2, 1);
  readonly #beira = new PointLight('#a4b8ff', 0, 3.4, 1);
  readonly #vagas: Vaga[];
  readonly #pontos = Array.from({ length: VAGAS_DE_PONTO }, () => ({ luz: new PointLight('#ffffff', 0, 8, 1.4), item: -1, acesa: 0 }));
  /** Metros do trilho em que cada um fica para trás. */
  readonly #doFoco: number[];
  readonly #doPonto: number[];
  #clima = CLIMAS.patio;
  #sala: IdSala = 'patio';
  #jaEstou = true;
  readonly #nave = new Vector3();

  constructor(trilho: Trilho) {
    const onde = (p: Lugar) => trilho.onde(p[0], p[2], 0, trilho.fim);
    this.#doFoco = emOrdem(FOCOS.map(f => onde(f.ate)));
    this.#doPonto = emOrdem(PONTOS.map((p, i) => (p.vida === 'nave' ? onde([-28, 0, 112]) : onde(PONTOS[i]!.em))));
    const cone = new ConeGeometry(1, 1, 40, 1, true);
    // A ponta fica na origem e o facho desce em -Y.
    cone.translate(0, -0.5, 0);
    this.#vagas = Array.from({ length: VAGAS }, (_, i) => {
      const luz = new SpotLight('#ffffff', 0, 20, 0.5, 0.35, QUEDA);
      if (i % 4 === 0) {
        luz.castShadow = true;
        luz.shadow.mapSize.set(1024, 1024);
        luz.shadow.bias = -0.0006;
        luz.shadow.normalBias = 0.03;
        luz.shadow.radius = 1.6;
      }
      const facho = new Mesh(cone, pintarFacho());
      facho.renderOrder = 4;
      facho.frustumCulled = false;
      this.raiz.add(luz, luz.target, facho);
      return { luz, facho, item: -1, acesa: 0 };
    });
    this.raiz.add(this.#ambiente, this.#contorno, this.#rosto, this.#beira, ...this.#pontos.map(p => p.luz));
    for (const c of Object.values(this.#chaves)) this.raiz.add(c, c.target);
    this.trocar('patio', true);
  }

  trocar(sala: IdSala, jaEstou = false): void {
    this.#sala = sala;
    this.#clima = CLIMAS[sala];
    this.#jaEstou = jaEstou;
    const antes = this.#chave;
    this.#chave = this.#chaves[sala];
    this.#chave.color.copy(antes.color);
    // Quem volta para a rua a vê acender aos poucos; o ponto de volta já nasce com o sol cheio.
    this.#chave.intensity = sala !== 'patio' ? 0 : jaEstou ? CLIMAS.patio.forcaChave * Math.PI : antes.intensity;
    for (const c of Object.values(this.#chaves)) c.visible = c === this.#chave;
  }

  /** `corpo` é onde está quem joga; `s`, quanto do trilho já foi andado; `olho` e `rumo`, os da câmera. */
  atualizar(foco: Vector3, corpo: Vector3, s: number, olho: Vector3, rumo: number, nave: Vector3 | null, tempo: number, dt: number): void {
    const c = this.#clima;
    const k = this.#jaEstou ? 1 : 1 - Math.exp(-5 * dt);
    const ir = (de: number, para: number) => de + (para * Math.PI - de) * k;
    this.#ambiente.color.lerp(tinta.set(c.ambiente), k);
    this.#ambiente.intensity = ir(this.#ambiente.intensity, c.forcaAmbiente);
    this.#chave.color.lerp(tinta.set(c.chave), k);
    this.#chave.intensity = ir(this.#chave.intensity, c.forcaChave);
    // Só a rua tem sombra de sol: nas salas, o mapa fica olhando para um lugar vazio.
    this.#chave.seguir(this.#sala === 'patio' ? foco : LONGE);
    this.#contorno.color.lerp(tinta.set(c.contorno), k);
    this.#contorno.intensity = ir(this.#contorno.intensity, c.forcaContorno);
    this.#contorno.position.set(Math.sin(rumo + c.ladoContorno), 0.42, Math.cos(rumo + c.ladoContorno));
    this.#rosto.position.copy(olho).y += 0.25;
    this.#rosto.intensity = ir(this.#rosto.intensity, c.rosto * 1.9);

    // Um palmo acima do ombro e de lado, entre ele e a câmera: acende uma beira das costas, não o chão.
    this.#beira.position.set(corpo.x + Math.sin(rumo - 1.9) * 1.7, corpo.y + 1.9, corpo.z + Math.cos(rumo - 1.9) * 1.7);
    this.#beira.intensity = ir(this.#beira.intensity, c.beira * 0.9);

    if (nave) this.#nave.copy(nave);
    const aqui = ORDEM.indexOf(this.#sala);
    this.#porFocos(rodizio(this.#doFoco.findIndex(d => d > s - 9), VAGAS, FOCOS.length), aqui, dt);
    this.#porPontos(rodizio(this.#doPonto.findIndex(d => d > s - 7), VAGAS_DE_PONTO, PONTOS.length), tempo, dt);
    this.#jaEstou = false;
  }

  #porFocos(quais: number[], aqui: number, dt: number): void {
    for (const [i, vaga] of this.#vagas.entries()) {
      const f = FOCOS[quais[i]!]!;
      const { luz, facho } = vaga;
      if (vaga.item !== quais[i]) {
        vaga.item = quais[i]!;
        vaga.acesa = this.#jaEstou ? 1 : 0;
        const [x, y, z] = f.de;
        luz.position.set(x, y, z);
        luz.target.position.set(...f.ate);
        luz.target.updateMatrixWorld();
        luz.color.set(f.cor);
        luz.angle = f.abre;
        luz.penumbra = f.borda ?? 0.3;
        const longe = luz.position.distanceTo(luz.target.position);
        luz.distance = longe * 2.1;
        luz.userData['cheia'] = f.forca * Math.PI * longe ** QUEDA;
        const abre = Math.tan(f.abre * 0.86) * longe;
        facho.position.copy(luz.position);
        facho.scale.set(abre, longe, abre);
        facho.quaternion.setFromUnitVectors(BAIXO, w.subVectors(luz.target.position, luz.position).normalize());
        facho.material.uniforms['cor']!.value.set(f.cor);
      }
      // Da rua só se vê o primeiro cenário: o resto espera apagado.
      const visto = aqui > 0 || vaga.item < 4;
      vaga.acesa = aproximar(vaga.acesa, visto ? 1 : 0, 7, dt);
      luz.intensity = vaga.acesa * luz.userData['cheia'];
      facho.material.uniforms['forca']!.value = vaga.acesa * (f.ar ?? 0) * 0.16;
      facho.visible = !!f.ar && visto;
      if (luz.castShadow) {
        luz.shadow.autoUpdate = visto;
        if (this.#jaEstou) luz.shadow.needsUpdate = true;
      }
    }
  }

  #porPontos(quais: number[], tempo: number, dt: number): void {
    for (const [i, vaga] of this.#pontos.entries()) {
      const p = PONTOS[quais[i]!]!;
      if (vaga.item !== quais[i]) {
        vaga.item = quais[i]!;
        vaga.acesa = 0;
        vaga.luz.position.set(...p.em);
        vaga.luz.color.set(p.cor);
        vaga.luz.distance = p.alcance;
      }
      if (p.vida === 'nave') vaga.luz.position.set(this.#nave.x, 1.25, this.#nave.z - 1.1);
      vaga.acesa = aproximar(vaga.acesa, 1, 5, dt);
      const n = vaga.item;
      const vida = p.vida === 'fogo' ? 0.85 + 0.15 * Math.sin(tempo * 13 + n * 4) * Math.sin(tempo * 7.3 + n) : p.vida === 'pisca' ? (Math.sin(tempo * 5) > -0.2 ? 1 : 0.15) : 1;
      vaga.luz.intensity = p.forca * vida * vaga.acesa;
    }
  }
}

const BAIXO = new Vector3(0, -1, 0);
const tinta = new Color();

/** O rodízio conta com a lista crescente: quem ficaria antes do anterior sai junto com ele. */
function emOrdem(lista: number[]): number[] {
  let maior = -Infinity;
  return lista.map(s => (maior = Math.max(maior, s)));
}
