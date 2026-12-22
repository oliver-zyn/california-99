import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type Object3D, type Texture, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Abalo, type Abalos, aberta, carroArrastado, carroLancado, onibus, parteDe, QUEDA_DO_BLOCO, rosca, TOMBO_DO_ONIBUS, tomboDoPoste } from './abalos';
import { corDoCarro, criarOnibus, Garagem } from './carros';
import type { Chao } from './chao';
import { Obra } from './cidade';
import type { Entulho } from './entulho';
import type { Fachadas } from './fachadas';
import { comum, material } from './materiais';
import { criarPoste, criarRosca } from './mobiliario';
import { pintada } from './montagem';
import type { Cacos, Poeira } from './poeira';
import { MEDIDAS, ONIBUS, type Perigo, POSTE, ROSCA, VAO } from './roteiro';
import { CALCADA, noMundo, PAREDE, ruaEm, TRECHOS } from './trajeto';

/** Altura em que a passarela liga os dois prédios. */
const ALTO_DA_PASSARELA = 12.5;
const PASSARELA = { comprida: PAREDE * 2 - VAO, alta: 4.3, funda: 3.7 };
/** Pedaço de prédio que cai atrás do jogador. */
const QUEDA = { largo: 17, alto: 15, fundo: 9, y: 26 };

export interface Efeitos {
  poeira: Poeira;
  cacos: Cacos;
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

/** Põe o objeto em (s, u), virado para a frente da rua mais `giro` para a direita. */
function por(o: Object3D, s: number, u: number, y: number, giro = 0): void {
  noMundo(s, u, lugar);
  o.position.set(lugar.x, y, lugar.z);
  o.rotation.set(0, lugar.rumo - giro, 0);
}

function ponto(s: number, u: number, y: number, alvo = v): Vector3 {
  noMundo(s, u, lugar);
  return alvo.set(lugar.x, y, lugar.z);
}

/** Bloco de concreto lascado, com ferros à mostra. */
function bloco(largo: number, alto: number, fundo: number, semente: number, grao: Texture): Mesh {
  const s = new Sorteio(semente);
  const g = new BoxGeometry(largo, alto, fundo, 6, 4, 4).toNonIndexed();
  const p = g.attributes['position']!;
  const amassa = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const chave = [p.getX(i), p.getY(i), p.getZ(i)].map(n => n.toFixed(2)).join();
    let d = amassa.get(chave);
    if (!d) {
      const naQuina = [Math.abs(p.getX(i)) > largo * 0.45, Math.abs(p.getY(i)) > alto * 0.45, Math.abs(p.getZ(i)) > fundo * 0.45].filter(Boolean).length;
      const k = naQuina > 1 ? 0.13 : 0.03;
      d = [-Math.sign(p.getX(i)) * s.valor() * k, -Math.sign(p.getY(i)) * s.valor() * k, -Math.sign(p.getZ(i)) * s.valor() * k];
      amassa.set(chave, d);
    }
    p.setXYZ(i, p.getX(i) + d[0]!, p.getY(i) + d[1]!, p.getZ(i) + d[2]!);
  }
  g.computeVertexNormals();
  const ferros = Array.from({ length: 6 }, () =>
    pintada(new CylinderGeometry(0.018, 0.018, s.entre(0.3, 0.7), 5).rotateZ(Math.PI / 2 + s.entre(-0.5, 0.5)).translate((s.chance(0.5) ? 1 : -1) * (largo / 2 + 0.12), s.entre(-0.3, 0.3) * alto, s.entre(-0.3, 0.3) * fundo), '#5a3526'));
  const m = new Mesh(mergeGeometries([pintada(g, '#8a8d9a'), ...ferros]), material({ vertexColors: true, shininess: 6, specular: '#101116', aspero: grao }));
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
  /** Pedaço do prédio e quanto dele já caiu, de 0 a 1. */
  queda = 0;

  constructor(abalos: Abalos, private readonly fachadas: Fachadas, private readonly efeitos: Efeitos, private readonly chaos: readonly Chao[], private readonly grao: Texture) {
    super();
    for (const a of abalos.todos) this.#montar(a);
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
      case 'passarela':
        return this.#passarela(a, p);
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

  #passarela(a: Abalo, p: Extract<Perigo, { tipo: 'passarela' }>): void {
    const { comprida, alta, funda } = PASSARELA;
    const caixa = (longa: number): Mesh[] => {
      const o = new Obra();
      const [c, f] = [longa / 2, funda / 2];
      o.bloco('vidro', { d0: -f, d1: f, u0: -c, u1: c }, 0.4, alta - 0.3, new Color(1.35, 1.5, 1.6), [0.7, 0.55], 1.1, false);
      for (const y of [0, alta - 0.35]) o.bloco('lisa', { d0: -f - 0.14, d1: f + 0.14, u0: -c, u1: c }, y, y + 0.42, new Color('#8b95b2'), [0.7, 0], undefined, true);
      for (let k = 0; k <= 5; k++) {
        const u = misturar(-c + 0.15, c - 0.15, k / 5);
        o.bloco('lisa', { d0: -f - 0.08, d1: f + 0.08, u0: u - 0.14, u1: u + 0.14 }, 0.3, alta - 0.1, new Color('#aab4d0'), [0.7, 0]);
      }
      const malhas = o.malhas(this.fachadas);
      for (const m of malhas) m.castShadow = m.receiveShadow = true;
      return malhas;
    };
    const g = new Group();
    const cai = new Group();
    cai.add(...caixa(comprida));
    const fica = new Group();
    const preso = new Group();
    preso.add(...caixa(VAO));
    fica.add(preso);
    g.add(cai, fica);
    // Para a esquerda da tela é +X; o lado livre é `p.lado`.
    const meioDaQueda = p.lado * (PAREDE - comprida / 2);
    this.#peca(a, g, b => {
      por(g, p.s, 0, 0);
      const k = parteDe(b);
      const H = ALTO_DA_PASSARELA;
      const range = b.t >= 0 && k < 0.35 ? Math.sin(b.t * 31) * 0.05 : 0;
      const c = Math.max(0, (k - 0.3) / 0.7);
      const solta = H * (1 - Math.min(1, c * 1.22) ** 2);
      const presa = H * (1 - Math.max(0, (c - 0.24) / 0.76) ** 2);
      cai.position.set(meioDaQueda, (solta + presa) / 2 + range, 0);
      cai.rotation.z = p.lado * Math.asin(limitar((presa - solta) / comprida, -0.95, 0.95)) + (c >= 1 ? p.lado * 0.03 : 0);
      cai.rotation.x = 0.1 * degrau(0.5, 1, c);
      fica.position.set(-p.lado * PAREDE, H, 0);
      preso.position.set(p.lado * (VAO / 2), 0, 0);
      fica.rotation.z = -p.lado * 0.3 * degrau(0, 0.5, c);
    });
  }

  #onibus(a: Abalo): void {
    const o = criarOnibus();
    const g = new Group();
    const deita = new Group();
    deita.add(o);
    g.add(deita);
    const { p } = a;
    this.#peca(a, g, b => {
      const { s, u, giro, tomba } = onibus(b);
      por(g, s, u, 0, giro);
      g.visible = b.t >= 0;
      // Tomba para o meio da rua, girando na quina de baixo: +X é a esquerda.
      const paraOnde = p.lado;
      const quina = paraOnde * ONIBUS.hu;
      deita.position.set(quina, 0, 0);
      o.position.set(-quina, 0, 0);
      deita.rotation.z = -paraOnde * (Math.PI / 2) * tomba;
      o.rotation.z = tomba > 0 ? 0 : Math.sin(b.t * 7) * 0.05;
      // Depois de tombar ele ocupa a faixa em volta de `u`.
      deita.position.x = quina - tomba * paraOnde * (ONIBUS.hu + ONIBUS.altura / 2);
      if (b.t > TOMBO_DO_ONIBUS + 0.3 && !b.feito) {
        for (const d of [-3, 0, 3]) this.efeitos.poeira.soltar(ponto(s + d, u - p.lado * 1.4, 0.3), 0, 0.9, 0, 1.8, 1.1, 0.35, 2);
      } else if (b.t > 0 && b.t < TOMBO_DO_ONIBUS) this.efeitos.poeira.soltar(ponto(s - 5.5, u, 0.3), 0, 0.5, 0, 1.4, 0.7, 0.2);
    });
  }

  /** O alto de um prédio desaba de lado sobre a rua, logo atrás de quem corre. */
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
      const c = Math.max(0, (k - 0.25) / 0.75);
      // Primeiro inclina para a rua; depois escorrega e cai.
      gira.position.set(4.6 * c, misturar(y, -0.6, c ** 2.1), 0);
      gira.rotation.z = -0.12 * degrau(0, 0.3, k) - 1.28 * c ** 1.5;
      g.visible = k > 0.001;
    });
  }

  /** `s` do jogador neste quadro e a rua dele: só as ruas vizinhas aparecem. */
  desenhar(alfa: number, dt: number, rua: number): void {
    for (const peca of this.#pecas) {
      const perto = Math.abs(peca.rua - rua) <= 1;
      if (peca.objeto) peca.objeto.visible = perto;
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
        tremer(0.35);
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
      case 'passarela':
        for (let u = -9; u <= 9; u += 3) {
          const onde = -p.lado * 3 + u * 0.8;
          poeira.baque(ponto(p.s, onde, 0.6), 1.8, 7);
          for (let i = 0; i < 16; i++) cacos.soltar(ponto(p.s - 2, onde, 2, w), 0, 4, 0, 5);
        }
        lascas(p.s - 2, -p.lado * 4, 10, 4.5);
        tremer(0.75);
        tocar('vidraca', 1);
        return tocar('desaba', 1, 0.7);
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
