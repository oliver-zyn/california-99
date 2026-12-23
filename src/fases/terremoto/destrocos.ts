import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type Object3D, type Texture, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Abalo, type Abalos, aberta, ALTO_DA_TORRE, carroArrastado, carroLancado, onibus, parteDe, QUEBRA_DO_ONIBUS, QUEDA_DO_BLOCO, rosca, tomboDoPoste, torre } from './abalos';
import { corDoCarro, criarOnibus, Garagem } from './carros';
import type { Chao } from './chao';
import { Obra, type Tombado } from './cidade';
import type { Entulho } from './entulho';
import type { Fachadas } from './fachadas';
import { comum, material } from './materiais';
import { criarPoste, criarRosca } from './mobiliario';
import { pintada } from './montagem';
import type { Faiscas } from '../ponte/faiscas';
import { ondaEm } from './onda';
import type { Cacos, Poeira } from './poeira';
import { BATIDA_DA_TORRE, carroDaTorre, MEDIDAS, type ModeloDeCarro, ONIBUS, QUEDA_DO_PREDIO, type Perigo, POSTE, ROSCA, TORRE, VAO } from './roteiro';
import { CALCADA, naReta, noMundo, PAREDE, ruaEm, TRECHOS } from './trajeto';

/** Pedaço de prédio que cai atrás do jogador. */
const QUEDA = { largo: 17, alto: 15, fundo: 9, y: 26 };

/** `d` negativo é para trás da esquina. O vermelho atravessado fica no meio do quadro. */
export const TRANSITO_DE_TRAS: readonly { modelo: ModeloDeCarro; d: number; u: number; giro: number; cor?: string }[] = [
  { modelo: 'cupe', d: -21.5, u: 2.1, giro: 1.05, cor: '#b3141c' },
  { modelo: 'kombi', d: -22, u: -4.3, giro: Math.PI + 0.12 },
  { modelo: 'sedan', d: -28, u: -1.4, giro: 2.5 },
  { modelo: 'perua', d: -29, u: 4.2, giro: -0.08 },
  { modelo: 'fusca', d: -35, u: -4.4, giro: Math.PI },
  { modelo: 'sedan', d: -38, u: 2.4, giro: 0.4 },
  { modelo: 'cupe', d: -46, u: -2.2, giro: 0.2 },
];

export interface Efeitos {
  poeira: Poeira;
  cacos: Cacos;
  faiscas: Faiscas;
  entulho: Entulho;
  tremer(quanto: number): void;
  tocar(nome: string, volume: number, tom?: number): void;
}

interface Peca {
  a: Abalo;
  rua: number;
  objeto: Object3D | null;
  mover(a: Abalo, dt: number): void;
}

const lugar = { x: 0, z: 0, rumo: 0 };
const v = new Vector3();
const w = new Vector3();

/** Põe o objeto em (s, u), em cima da onda, virado para a frente da rua mais `giro` para a direita. */
function por(o: Object3D, s: number, u: number, y: number, giro = 0): void {
  noMundo(s, u, lugar);
  o.position.set(lugar.x, y + ondaEm(lugar.x, lugar.z), lugar.z);
  o.rotation.set(0, lugar.rumo - giro, 0);
}

function ponto(s: number, u: number, y: number, alvo = v): Vector3 {
  noMundo(s, u, lugar);
  return alvo.set(lugar.x, y, lugar.z);
}

/** Pedaço de fachada: caixa de concreto claro, comprida e de quina viva, com uma ponta quebrada e os ferros à mostra. */
function bloco(largo: number, alto: number, fundo: number, semente: number, grao: Texture): Mesh {
  const s = new Sorteio(semente);
  const g = new BoxGeometry(largo, alto, fundo, 5, 2, 2).toNonIndexed();
  const p = g.attributes['position']!;
  const lasca = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    // Só a ponta da direita quebrou; o resto é caixa.
    if (x < largo * 0.29) continue;
    const chave = [x, p.getY(i), p.getZ(i)].map(n => n.toFixed(2)).join();
    const d = lasca.get(chave) ?? s.entre(-0.26, 0.05) * largo * (x > largo * 0.45 ? 1 : 0.3);
    lasca.set(chave, d);
    p.setX(i, x + d);
  }
  g.computeVertexNormals();
  const tom = '#a3a7b6';
  const ferros = Array.from({ length: 7 }, () =>
    pintada(new CylinderGeometry(0.016, 0.016, s.entre(0.35, 0.8), 5).rotateZ(Math.PI / 2 + s.entre(-0.6, 0.6)).rotateY(s.entre(-0.4, 0.4)).translate(largo * 0.4 + 0.12, s.entre(-0.34, 0.34) * alto, s.entre(-0.36, 0.36) * fundo), '#3d2a24'));
  // Moldura e janela partida numa das faces: dá para ver de onde ele caiu.
  const janela = [
    pintada(new BoxGeometry(largo * 0.42, alto * 0.62, 0.04).translate(-largo * 0.18, 0, fundo / 2 + 0.005), '#171c2c'),
    pintada(new BoxGeometry(largo * 0.03, alto * 0.62, 0.06).translate(-largo * 0.18, 0, fundo / 2 + 0.01), '#8c93a8'),
    pintada(new BoxGeometry(largo * 0.5, alto * 0.07, 0.12).translate(-largo * 0.18, -alto * 0.34, fundo / 2 + 0.03), '#b9bdca'),
    pintada(new BoxGeometry(largo * 0.96, alto * 0.08, fundo * 1.06).translate(-largo * 0.02, alto * 0.47, 0), '#b4b8c6'),
  ];
  const m = new Mesh(mergeGeometries([pintada(g, tom), ...janela, ...ferros]), material({ vertexColors: true, shininess: 6, specular: '#101116', aspero: grao }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Sombra que cresce no chão embaixo do que vai cair. */
function mancha(): Mesh<CircleGeometry, MeshBasicMaterial> {
  const m = new Mesh(new CircleGeometry(1, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#05060c', transparent: true, opacity: 0, depthWrite: false }));
  m.renderOrder = 1;
  return m;
}

/** Tudo o que cai, tomba, voa e rola. Cada perigo do roteiro ganha o objeto dele. */
export class Destrocos extends Group {
  readonly #pecas: Peca[] = [];
  readonly #garagem = new Garagem();
  readonly #tombos: ((dt: number) => void)[] = [];
  readonly #sorteio = new Sorteio(23);
  /** Que parte do passo atual já passou, no quadro que se desenha. */
  alfa = 1;
  /** Pedaço do prédio e quanto dele já caiu, de 0 a 1. */
  queda = 0;

  constructor(abalos: Abalos, private readonly fachadas: Fachadas, private readonly efeitos: Efeitos, private readonly chaos: readonly Chao[], private readonly grao: Texture, tombados: readonly (Tombado & { s: number })[]) {
    super();
    for (const a of abalos.todos) this.#montar(a);
    for (const t of tombados) this.#tombo(t);
    TRECHOS.forEach((t, i) => t.rua.vira && this.#esquina(i));
    TRECHOS.forEach((_, i) => this.#atras(i));
  }

  /** Carros batidos e blocos do outro lado de uma esquina: a corrida vira antes, e a vista para na bagunça. */
  #esquina(rua: number): void {
    const s = new Sorteio(rua * 13 + 41);
    const { rua: { comprimento, vira }, ate } = TRECHOS[rua]!;
    const g = new Group();
    const d = comprimento + PAREDE * 2;
    const parados: [Object3D, number][] = [];
    const por_ = (o: Object3D, dd: number, u: number, y: number, giro: number) => {
      naReta(rua, d + dd, u, lugar);
      o.position.set(lugar.x, y, lugar.z);
      o.rotation.set(0, lugar.rumo - giro, 0);
      parados.push([o, y]);
      g.add(o);
    };
    const carros = [['perua', 3.4, -3.6, 1.2], ['fusca', 5.2, 1.4, -0.7], ['sedan', 9.5, -1.6, 0.5], ['kombi', 11, 4.2, 0.15]] as const;
    for (const [modelo, dd, u, giro] of carros) por_(this.#garagem.criar(modelo, corDoCarro(modelo, s.valor())), dd, u * vira, 0, giro * vira);
    for (const [dd, u, tamanho] of [[2.4, 4.4, 2.2], [3.2, -0.6, 1.5], [7, 4, 1.8]] as const) {
      const altura = tamanho * s.entre(0.5, 0.62);
      const pedra = bloco(tamanho, altura, tamanho * 0.72, rua * 10 + Math.round(dd), this.grao);
      por_(pedra, dd, u * vira, altura / 2 - 0.05, s.entre(-1, 1));
      pedra.rotateZ(s.entre(-0.2, 0.2));
    }
    this.add(g);
    this.#tombos.push(() => {
      const falta = this.distancia(ate);
      g.visible = falta > -30 && falta < 120;
      if (!g.visible) return;
      for (const [o, y] of parados) o.position.y = y + ondaEm(o.position.x, o.position.z);
    });
  }

  /**
   * Trânsito largado na rua que segue para trás da esquina: é o fundo da câmera de frente quando um
   * corredor passa a vez ao outro.
   */
  #atras(rua: number): void {
    const s = new Sorteio(rua * 29 + 5);
    const g = new Group();
    g.name = 'trânsito de trás';
    const { de } = TRECHOS[rua]!;
    const parados: Object3D[] = [];
    for (const { modelo, d, u, giro, cor } of TRANSITO_DE_TRAS) {
      // Atrás de MILO a rua acaba numa torre.
      if (!rua && d < -41) continue;
      const carro = this.#garagem.criar(modelo, cor ?? corDoCarro(modelo, s.valor()));
      naReta(rua, d, u, lugar);
      carro.position.set(lugar.x, 0, lugar.z);
      carro.rotation.set(0, lugar.rumo - giro, 0);
      parados.push(carro);
      g.add(carro);
    }
    this.add(g);
    this.#tombos.push(() => {
      const passou = -this.distancia(de);
      g.visible = passou > -40 && passou < 60;
      if (!g.visible) return;
      for (const o of parados) o.position.y = ondaEm(o.position.x, o.position.z);
    });
  }

  #peca(a: Abalo, objeto: Object3D | null, mover: Peca['mover']): void {
    if (objeto) this.add(objeto);
    this.#pecas.push({ a, rua: ruaEm(a.p.s), objeto, mover });
  }

  #montar(a: Abalo): void {
    const { p } = a;
    const { efeitos: e } = this;
    switch (p.tipo) {
      case 'carro': {
        const carro = this.#garagem.criar(p.modelo, corDoCarro(p.modelo, p.cor));
        const treme = p.s * 1.7;
        return this.#peca(a, carro, () => {
          // Parado na rua, ele pula com os trancos.
          const pulo = comum.forca.value * Math.max(0, Math.sin(comum.tempo.value * 9 + treme)) * 0.05;
          por(carro, p.s, p.u, pulo, p.giro);
          carro.rotateZ(Math.sin(comum.tempo.value * 11 + treme) * 0.012 * comum.forca.value);
        });
      }
      case 'cruza': {
        const carro = this.#garagem.criar(p.modelo, corDoCarro(p.modelo, p.cor));
        return this.#peca(a, carro, b => {
          const { u, giro } = carroArrastado(b);
          const k = 1 - parteDe(b);
          por(carro, p.s, u, 0, giro);
          carro.rotateZ(-p.lado * 0.1 * k * Math.sin(b.t * 9));
          if (b.t > 0 && k > 0.08) e.poeira.soltar(ponto(p.s, u + p.lado * 1.4, 0.25), 0, 0.6, 0, 1.1, 0.8, 0.28);
        });
      }
      case 'voador': {
        const carro = this.#garagem.criar(p.modelo, corDoCarro(p.modelo, p.cor));
        const eixo = new Group();
        const meio = MEDIDAS[p.modelo].teto / 2;
        carro.position.y = -meio;
        const gira = new Group();
        gira.position.y = meio;
        gira.add(carro);
        eixo.add(gira);
        return this.#peca(a, eixo, b => {
          const c = carroLancado(b);
          por(eixo, p.s, c.u, c.y, p.giro);
          gira.rotation.set(c.gira * 0.18, 0, c.gira);
        });
      }
      case 'bloco': {
        const pedra = bloco(p.tamanho, p.altura, p.tamanho * 0.72, Math.round(p.s * 10), this.grao);
        const sombra = mancha();
        const g = new Group();
        g.add(pedra, sombra);
        return this.#peca(a, g, b => {
          por(g, p.s, p.u, 0, p.giro);
          const falta = Math.max(0, p.dura - b.t);
          const y = b.t < 0 ? 60 : 0.5 * 2 * (34 / QUEDA_DO_BLOCO ** 2) * Math.max(0, Math.min(falta, 1.6)) ** 2;
          pedra.position.y = p.altura / 2 + y;
          pedra.rotation.set(falta * 3.1, 0, falta * 2.3);
          pedra.visible = b.t >= 0 && y < 46;
          const k = b.t < 0 || falta <= 0 ? 0 : degrau(p.dura, 0.1, falta);
          sombra.visible = k > 0;
          sombra.position.y = 0.03;
          sombra.scale.setScalar(p.tamanho * misturar(1.5, 0.62, k));
          sombra.material.opacity = 0.62 * k;
        });
      }
      case 'poste': {
        const poste = criarPoste();
        const g = new Group();
        g.add(poste);
        return this.#peca(a, g, b => {
          por(g, p.s, p.u, b.t < 0 ? CALCADA : CALCADA * (1 - parteDe(b) * 0.6));
          if (p.lado < 0) g.rotateY(Math.PI);
          poste.rotation.z = b.t < 0 ? Math.sin(comum.tempo.value * 3 + p.s) * 0.012 * comum.forca.value : -tomboDoPoste(b);
        });
      }
      case 'viga': {
        const g = new Group();
        const viga = new Mesh(
          mergeGeometries([
            pintada(new CylinderGeometry(0.17, 0.17, PAREDE * 2 + 2, 14).rotateZ(Math.PI / 2), '#8f97ab'),
            ...[-0.33, 0, 0.33].map(k => pintada(new CylinderGeometry(0.21, 0.21, 0.2, 14).rotateZ(Math.PI / 2).translate(k * PAREDE * 2, 0, 0), '#6d7488')),
          ]),
          material({ vertexColors: true, reflete: 0.35, shininess: 80, specular: '#9aa2c0' }),
        );
        viga.castShadow = viga.receiveShadow = true;
        // Pedaços de parede que seguram as pontas dela.
        const apoios = [-1, 1].map((l, i) => {
          const b = bloco(1.7, 1.02, 1.5, Math.round(p.s) + i, this.grao);
          b.position.set(l * (PAREDE - 1.9), 0.5, 0);
          return b;
        });
        g.add(viga, ...apoios);
        return this.#peca(a, g, b => {
          por(g, p.s, 0, 0);
          const falta = Math.max(0, p.dura - b.t);
          viga.position.y = 1.15 + (b.t < 0 ? 40 : 15 * falta ** 2 * 1.4);
          viga.rotation.z = p.lado * Math.min(0.5, falta * 0.42);
          viga.visible = b.t >= 0;
          for (const b2 of apoios) {
            b2.position.y = 0.5 + (b.t < 0 ? 40 : 20 * Math.max(0, falta - 0.25) ** 2);
            b2.visible = b.t >= 0;
          }
        });
      }
      case 'torre':
        return this.#torre(a);
      case 'onibus':
        return this.#onibus(a);
      case 'rosca': {
        const r = criarRosca();
        const g = new Group();
        g.add(r);
        let some = 0;
        return this.#peca(a, g, (b, dt) => {
          some = b.passou ? some + dt : 0;
          const u = rosca(p, this.distancia(p.s)) - p.lado * some * 7;
          por(g, p.s, u, ROSCA.raio + ROSCA.tubo + Math.abs(Math.sin(u * 0.9)) * 0.12 * limitar(Math.abs(u) / 6, 0, 1));
          r.rotation.z = -u / (ROSCA.raio + ROSCA.tubo);
          g.visible = b.t >= 0 && Math.abs(u) < 30;
          if (g.visible && Math.abs(u) > 0.5 && !b.passou) e.poeira.soltar(ponto(p.s, u, 0.2), 0, 0.7, 0, 1.6, 0.9, 0.22);
        });
      }
      case 'racha': {
        const rua = ruaEm(p.s);
        const chao = this.chaos[rua]!;
        const racha = chao.rachas.find(r => Math.abs(r.s - (p.s - TRECHOS[rua]!.de)) < 0.01)!;
        return this.#peca(a, null, (b, dt) => {
          const meia = aberta(b).meia;
          const mexeu = Math.abs(meia - racha.meia) > 1e-4;
          racha.meia = meia;
          if (!mexeu) return;
          chao.atualizar();
          if (b.t > 0 && dt > 0) {
            const u = (Math.sin(b.t * 47) * 0.5 + Math.sin(b.t * 91) * 0.5) * PAREDE;
            for (const lado of [-1, 1]) e.poeira.soltar(ponto(p.s + lado * meia, u, 0.1), 0, 1.6, 0, 1.3, 1.1, 0.4);
          }
        });
      }
      case 'vidro':
        return this.#peca(a, null, () => undefined);
      case 'predio':
        return this.#predio(a);
    }
  }

  /** Quantos metros faltam do jogador até `s`, no quadro que se desenha. */
  distancia: (s: number) => number = () => 99;

  /** Um pedaço inteiro de prédio de vidro escorrega de cima do vizinho e bate de pé, fechando a rua. */
  #torre(a: Abalo): void {
    const { p } = a;
    const { efeitos: e } = this;
    const [largo, alta] = [PAREDE * 2 - VAO, TORRE.alta];
    const [c, f] = [largo / 2, TORRE.hs];
    const o = new Obra();
    const fase = 0.7;
    o.bloco('ciano', { d0: -f, d1: f, u0: -c, u1: c }, 0.5, alta - 0.4, new Color(1, 1.03, 1.06), [fase, 1.15], 0.9, false);
    for (const y of [0, alta - 0.4]) o.bloco('lisa', { d0: -f - 0.12, d1: f + 0.12, u0: -c - 0.05, u1: c + 0.05 }, y, y + 0.5, new Color('#7f88a4'), [fase, 0], undefined, true);
    // Lajes quebradas por baixo: é o que se vê enquanto ela vem caindo.
    for (let k = 0; k < 7; k++) o.bloco('lisa', { d0: -f, d1: f, u0: -c + 0.3 + (k / 6) * (largo - 1.2), u1: -c + 0.8 + (k / 6) * (largo - 1.2) }, -0.28, 0.05, new Color('#565d74'), [fase, 0], undefined, true);
    const malhas = o.malhas(this.fachadas);
    for (const m of malhas) m.castShadow = m.receiveShadow = true;
    const g = new Group();
    const cai = new Group();
    cai.add(...malhas);
    const carro = this.#garagem.criar('esporte', corDoCarro('esporte', 0));
    const meio = MEDIDAS.esporte.teto / 2;
    const gira = new Group();
    carro.position.y = -meio;
    gira.add(carro);
    g.add(cai, gira);
    const onde = carroDaTorre(p);
    let bateu = false;
    this.#peca(a, g, b => {
      noMundo(p.s, 0, lugar);
      g.position.set(lugar.x, 0, lugar.z);
      g.rotation.set(0, lugar.rumo, 0);
      const { u, y, inclina } = torre(b);
      cai.position.set(-u, y, 0);
      cai.rotation.z = inclina;
      // Parado de frente para ela até a pancada; daí ele voa e cai atravessado.
      const k = limitar((b.t - BATIDA_DA_TORRE) / (p.dura - BATIDA_DA_TORRE), 0, 1);
      gira.position.set(-onde.u + p.lado * 1.2 * (1 - k), meio + 4 * 4.4 * k * (1 - k), onde.s - p.s - 0.7 * (1 - k));
      gira.rotation.set(0, -misturar(0.25, onde.giro, k), 0);
      gira.rotateX(-k * Math.PI * 2);
      gira.rotateZ(Math.sin(k * Math.PI) * 0.7);
      if (b.t >= BATIDA_DA_TORRE && !bateu) {
        bateu = true;
        this.#impacto(p);
      } else if (b.t >= 0 && b.t < 0.7) e.poeira.soltar(ponto(p.s, -p.lado * PAREDE, ALTO_DA_TORRE), p.lado * 1.5, -1, 0, 2.6, 1.3, 0.4, 3);
    });
  }

  #impacto(p: Perigo): void {
    const { poeira, cacos, entulho, tremer, tocar } = this.efeitos;
    for (let k = 0; k <= 6; k++) {
      const u = (-p.lado * VAO) / 2 + (k / 3 - 1) * (PAREDE - VAO / 2);
      poeira.baque(ponto(p.s - TORRE.hs, u, 0.5), 1.9, 6);
      for (let i = 0; i < 16; i++) cacos.soltar(ponto(p.s - TORRE.hs - 0.4, u, 3, w), 0, 4, 0, 6);
      entulho.soltar(ponto(p.s - TORRE.hs - 0.6, u, 1, w), 0, 4, 0, 5);
    }
    tremer(0.85);
    tocar('vidraca', 1);
    tocar('desaba', 1, 0.6);
  }

  #onibus(a: Abalo): void {
    const { p } = a;
    const { efeitos: e } = this;
    const metades = criarOnibus();
    const g = new Group();
    const pecas = (['frente', 'tras'] as const).map(nome => {
      const [chao, quina, deita] = [new Group(), new Group(), metades[nome]];
      quina.add(deita);
      chao.add(quina);
      g.add(chao);
      return { nome, chao, quina, deita };
    });
    const rua = ruaEm(p.s);
    this.#peca(a, g, (b, dt) => {
      g.visible = b.t >= 0;
      if (!g.visible) return;
      const partes = onibus(b, misturar(b.seguiu[0], b.seguiu[1], this.alfa));
      for (const { nome, chao, quina, deita } of pecas) {
        const m = partes[nome];
        naReta(rua, m.s - TRECHOS[rua]!.de, m.u, lugar);
        chao.position.set(lugar.x, ondaEm(lugar.x, lugar.z), lugar.z);
        chao.rotation.set(0, lugar.rumo - m.giro, 0);
        // Tomba em volta da quina de baixo e continua com o meio em `u`.
        const [lado, k] = [Math.sign(m.tomba), Math.abs(m.tomba)];
        quina.position.set(-lado * ONIBUS.hu + lado * k * (ONIBUS.hu + ONIBUS.altura / 2), 0, 0);
        deita.position.set(lado * ONIBUS.hu, 0, 0);
        quina.rotation.z = m.tomba * (Math.PI / 2) + (k ? 0 : Math.sin(b.t * 7) * 0.02);
      }
      const q = b.t - QUEBRA_DO_ONIBUS;
      if (dt <= 0 || q < 0 || b.feito) return;
      const { frente, tras } = partes;
      const de = TRECHOS[rua]!.de;
      const solta = (m: { s: number; u: number }, ds: number, du: number, y: number, alvo = v) => {
        naReta(rua, m.s - de + ds, m.u + du, lugar);
        return alvo.set(lugar.x, y, lugar.z);
      };
      const [fx, fz] = [Math.sin(TRECHOS[rua]!.rumo), Math.cos(TRECHOS[rua]!.rumo)];
      for (let i = 0; i < 5; i++) {
        e.faiscas.emitir(solta(tras, (i / 4 - 0.5) * 6, p.lado * 1.3, 0.12), w.set(fx * 9, 2.6, fz * 9), 4.5, 0.5);
        if (q < 2 && i < 2) e.faiscas.emitir(solta(frente, 3, -p.lado * 1.2, 0.12), w.set(fx * 5, 2.4, fz * 5), 4, 0.45);
      }
      e.poeira.soltar(solta(tras, -2, p.lado * 1.2, 0.3), 0, 0.8, 0, 1.6, 1, 0.3, 2);
      if (q < 0.35) for (let i = 0; i < 6; i++) cacos(solta(frente, -3, 0, 2));
    });
    const cacos = (em: Vector3) => e.cacos.soltar(em, 0, 3, 0, 5);
  }

  /** Prédio que tomba até encostar no da frente, com um repique no fim. */
  #tombo(t: Tombado & { s: number }): void {
    const { poeira, cacos, entulho, tremer, tocar } = this.efeitos;
    const deita = Math.asin(Math.min(0.9, (PAREDE * 2 - 0.6) / t.alto));
    let tempo = 0;
    let bateu = false;
    this.#tombos.push(dt => {
      if (this.distancia(t.s) < 46) tempo += dt;
      const k = limitar(tempo / 3, 0, 1);
      const range = tempo > 0 && k < 0.3 ? Math.sin(tempo * 30) * 0.004 : 0;
      const repique = k < 1 ? 0 : Math.exp(-(tempo - 3) * 3) * Math.sin((tempo - 3) * 9) * 0.02;
      t.grupo.rotation.z = -t.lado * (deita * k ** 2.6 + range - repique);
      t.grupo.position.y = -1.6 * k ** 2;
      if (dt <= 0 || tempo <= 0) return;
      if (k < 1) {
        poeira.soltar(ponto(t.s + this.#sorteio.entre(-9, 9), t.lado * (PAREDE + 0.3), 0.4), 0, 1.2, 0, 2.6, 1.6, 0.42, 3);
        if (this.#sorteio.chance(dt * 9)) entulho.soltar(ponto(t.s + this.#sorteio.entre(-7, 7), t.lado * 4, 14), 0, -3, 0, 2);
      } else if (!bateu) {
        bateu = true;
        const y = t.alto * Math.cos(deita) - 2;
        for (let i = -2; i <= 2; i++) {
          poeira.baque(ponto(t.s + i * 4, -t.lado * (PAREDE - 1), y), 2.6, 6);
          for (let j = 0; j < 10; j++) cacos.soltar(ponto(t.s + i * 4, -t.lado * (PAREDE - 1.5), y - 2, w), 0, 0, 0, 5);
          entulho.soltar(ponto(t.s + i * 3, -t.lado * (PAREDE - 1.6), 20, w), 0, -2, 0, 2);
        }
        tremer(0.6);
        tocar('desaba', 0.9, 0.55);
      }
    });
  }

  /** O alto de um prédio desaba de lado, engancha no da frente e só cede depois que ele passou por baixo. */
  #predio(a: Abalo): void {
    const { largo, alto, fundo, y } = QUEDA;
    const { p } = a;
    const o = new Obra();
    o.bloco('vidro', { d0: -largo / 2, d1: largo / 2, u0: 0, u1: fundo }, 0, alto, new Color('#c3d0f6'), [2.1, 0.5], 1.6, true);
    for (const h of [0, alto - 0.6]) o.bloco('lisa', { d0: -largo / 2 - 0.2, d1: largo / 2 + 0.2, u0: -0.2, u1: fundo + 0.2 }, h, h + 0.6, new Color('#aab2c8'), [2.1, 0], undefined, true);
    const malhas = o.malhas(this.fachadas);
    for (const m of malhas) m.castShadow = true;
    const g = new Group();
    const gira = new Group();
    gira.add(...malhas);
    g.add(gira);
    this.#peca(a, g, () => {
      por(g, p.s, p.lado * PAREDE, 0);
      if (p.lado < 0) g.rotateY(Math.PI);
      const k = this.queda;
      const { engancha, cede } = QUEDA_DO_PREDIO;
      const cai = limitar(k / engancha, 0, 1) ** 2;
      const range = limitar((k - engancha) / (cede - engancha), 0, 1);
      const solta = limitar((k - cede) / (1 - cede), 0, 1) ** 2;
      gira.position.set(2.6 * cai + 2 * solta, misturar(misturar(y, 9, cai) - 1.2 * range, -0.6, solta), 0);
      gira.rotation.z = -0.06 - 1.14 * cai - 0.2 * solta - (range > 0 && range < 1 ? Math.sin(k * 260) * 0.004 : 0);
      g.visible = k > 0.001;
    });
  }

  /** `s` do jogador neste quadro e a rua dele: só as ruas vizinhas aparecem. */
  desenhar(alfa: number, dt: number, rua: number): void {
    this.alfa = alfa;
    for (const tombar of this.#tombos) tombar(dt);
    for (const peca of this.#pecas) {
      const perto = Math.abs(peca.rua - rua) <= 1;
      // O que ficou para trás da câmera ou ainda está longe não gasta desenho.
      const d = this.distancia(peca.a.p.s);
      if (peca.objeto) peca.objeto.visible = perto && d > -46 && d < 130;
      if (!perto) continue;
      const { a } = peca;
      peca.mover(a.t < 0 || a.p.dura === 0 ? a : { ...a, t: Math.max(0, a.t - (1 - alfa) / 60) }, dt);
    }
  }

  /** Barulho, poeira e cacos na hora em que cada coisa bate no chão. */
  assentar({ p }: Abalo): void {
    const { poeira, cacos, entulho, tremer, tocar } = this.efeitos;
    const lascas = (s: number, u: number, quantas: number, forca: number) => {
      for (let i = 0; i < quantas; i++) entulho.soltar(ponto(s, u, 0.8, w), 0, forca * 0.8, 0, forca);
    };
    switch (p.tipo) {
      case 'bloco':
        poeira.baque(ponto(p.s, p.u, 0.3), 1.2);
        lascas(p.s, p.u, 6, 3.4);
        tremer(Math.abs(p.u) > 5 ? 0.14 : 0.35);
        return tocar('desaba', 0.9, 1.1);
      case 'poste':
        for (const k of [0.4, 0.75, 1]) poeira.baque(ponto(p.s, p.u - p.lado * POSTE.altura * k, 0.2), 0.6, 6);
        tremer(0.3);
        return tocar('lataria', 0.9, 0.7);
      case 'viga':
        for (const u of [-9, 0, 9]) poeira.baque(ponto(p.s, u, 0.6), 0.9, 8);
        lascas(p.s, -8, 4, 3);
        lascas(p.s, 8, 4, 3);
        tremer(0.4);
        return tocar('lataria', 1, 0.55);
      case 'torre': {
        const c = carroDaTorre(p);
        poeira.baque(ponto(c.s, c.u, 0.2), 0.8, 8);
        for (let i = 0; i < 18; i++) cacos.soltar(ponto(c.s, c.u, 0.9, w), 0, 2.5, 0, 3);
        tremer(0.35);
        return tocar('lataria', 1);
      }
      case 'cruza':
      case 'voador':
        poeira.baque(ponto(p.s, p.u, 0.2), 0.8, 8);
        for (let i = 0; i < 18; i++) cacos.soltar(ponto(p.s, p.u, 0.9, w), 0, 2.5, 0, 3);
        tremer(0.35);
        return tocar('lataria', 1);
      case 'onibus':
        poeira.baque(ponto(p.s, p.u, 0.5), 1.6, 14);
        tremer(0.4);
        return tocar('batida', 0.8, 0.8);
      default:
    }
  }
}
