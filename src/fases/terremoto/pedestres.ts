import { Vector3 } from 'three';
import { aproximar, degrau, giroCurto, TAU } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import { Sorteio } from '../../motor/sorteio';
import { type Figura, Gentes, type IdModelo } from '../calcada/gente';
import { type Corredor, piso } from './corredor';
import { passada, protegerACabeca, sombraDeUmLado, torcer } from './elenco';
import { ondaEm } from './onda';
import type { Perigo } from './roteiro';
import { CALCADA, FENDA, MEIO_FIO, naEsquina, naReta, noMundo, TRECHOS } from './trajeto';

const MODELOS: readonly IdModelo[] = ['rapaz', 'moca_jeans', 'executivo', 'moca_saia', 'turista', 'senhor'];
const QUANTOS = 16;
/** Metros atrás do jogador em que a pessoa sai da cena e nasce outra lá na frente. */
const ATRAS = 9;
/**
 * Quem corre de um lado para o outro na rua que segue para trás da esquina, atrás do corredor que entra: as
 * duas pontas (`d`, `u`) do trajeto, metros por segundo e em que ponto da ida começa. Nenhum trajeto cruza os
 * carros largados ali, nem o cruzamento por onde o jogador passa.
 */
export const FIGURANTES: readonly Figurante[] = [
  { de: [-18.5, -4.8], ate: [-18.5, 4.8], passo: 2.6, comeca: 0.2, susto: 'ergue' },
  { de: [-34, 7], ate: [-19, 7], passo: 3.2, comeca: 0.45, susto: 'protege' },
  { de: [-24.6, -1.9], ate: [-19.6, -1.9], passo: 2.2, comeca: 0.1, susto: 'ergue' },
  { de: [-36, -6.8], ate: [-20, -6.8], passo: 3.4, comeca: 0.5, susto: 'corre' },
];
/** Metros antes e depois do começo da rua em que os figurantes aparecem. */
const NA_TROCA = { de: -17, ate: 34 };
const COLADO = 1.6;
const DE_LADO = new Vector3(1, 0, 0);
const DE_FRENTE = new Vector3(0, 0, 1);

type Modo = 'foge' | 'vem' | 'cruza' | 'parado' | 'agachado';

interface Pessoa {
  figura: Figura;
  corpo: Personagem | null;
  modo: Modo;
  s: number;
  u: number;
  /** Faixa da calçada para onde volta depois de desviar. */
  faixa: number;
  y: number;
  vy: number;
  vs: number;
  vu: number;
  rumo: number;
  fase: number;
  /** O que faz com os braços: ergue, protege a cabeça ou só corre. */
  susto: 'ergue' | 'protege' | 'corre';
  /** Já começou a atravessar, e a quantos metros do jogador começa. */
  solta: boolean;
  quando: number;
}

export interface Figurante {
  de: readonly [number, number];
  ate: readonly [number, number];
  passo: number;
  comeca: number;
  susto: Pessoa['susto'];
}

/** Onde está o figurante `t` segundos depois de entrar em cena, e com que rapidez: freia em cada ponta para virar. */
export function trajetoDe({ de, ate, passo, comeca }: Figurante, t: number): { d: number; u: number; vd: number; vu: number } {
  const [dd, du] = [ate[0] - de[0], ate[1] - de[1]];
  const longe = Math.hypot(dd, du);
  const a = Math.PI * (comeca + (passo * t) / longe);
  const k = (1 - Math.cos(a)) / 2;
  const v = (Math.sin(a) * Math.PI * passo) / 2 / longe;
  return { d: de[0] + dd * k, u: de[1] + du * k, vd: dd * v, vu: du * v };
}

/** Gente apavorada na calçada: foge, vem na contramão, atravessa correndo ou se encolhe. Não atrapalha o jogador. */
export class Pedestres {
  readonly #pessoas: Pessoa[] = [];
  readonly #figurantes: Pessoa[] = [];
  /** Rua em que os figurantes estão agora, e desde que segundo da fase. */
  readonly #palco = { rua: -1, desde: 0 };
  readonly #sorteio: Sorteio;
  readonly #paredes: Perigo[];
  readonly #lugar = { x: 0, z: 0, rumo: 0 };

  constructor(semente: number, private readonly perigos: readonly Perigo[], private readonly beirada: Corredor['beirada']) {
    this.#sorteio = new Sorteio(semente * 17 + 9);
    this.#paredes = perigos.filter(p => p.tipo === 'torre' || p.tipo === 'racha' || p.tipo === 'onibus' || p.tipo === 'predio');
  }

  async carregar(cena: { add(o: Figura['raiz']): unknown }): Promise<void> {
    const gentes = new Gentes();
    await gentes.carregar(MODELOS);
    for (let i = 0; i < QUANTOS; i++) {
      const figura = gentes.criar(MODELOS[i % MODELOS.length]!, this.#sorteio);
      if (!figura.corpo) continue;
      sombraDeUmLado(figura.raiz);
      cena.add(figura.raiz);
      const p: Pessoa = { figura, corpo: figura.corpo, modo: 'foge', s: -99, u: 0, faixa: 0, y: 0, vy: 0, vs: 0, vu: 0, rumo: 0, fase: this.#sorteio.valor() * TAU, susto: 'corre', solta: false, quando: 0 };
      this.#nascer(p, 4, 6 + i * 5);
      this.#pessoas.push(p);
    }
    FIGURANTES.forEach(({ susto }, i) => {
      const figura = gentes.criar(MODELOS[(i * 2 + 1) % MODELOS.length]!, this.#sorteio);
      figura.raiz.name = 'figurante';
      sombraDeUmLado(figura.raiz);
      cena.add(figura.raiz);
      this.#figurantes.push({ figura, corpo: figura.corpo, modo: 'foge', s: 0, u: 0, faixa: 0, y: 0, vy: 0, vs: 0, vu: 0, rumo: 0, fase: i * 1.9, susto, solta: true, quando: 0 });
    });
  }

  #nascer(p: Pessoa, jogador: number, longe: number): void {
    const r = this.#sorteio;
    const lado = r.chance(0.5) ? 1 : -1;
    p.s = jogador + longe;
    p.faixa = p.u = lado * r.entre(6.3, 7.6);
    p.y = p.vy = p.vu = 0;
    p.solta = false;
    p.quando = r.entre(15, 27);
    const sorte = r.valor();
    p.modo = sorte < 0.22 ? 'foge' : sorte < 0.4 ? 'vem' : sorte < 0.64 ? 'cruza' : sorte < 0.76 ? 'parado' : 'agachado';
    // Na frente da câmera que filma RAY de frente ninguém atravessa.
    const naFrente = p.s > TRECHOS[1]!.de - 4 && p.s < TRECHOS[1]!.de + 42;
    if (p.modo === 'cruza' && (naFrente || this.perigos.some(o => Math.abs(o.s - p.s) < 6))) p.modo = 'foge';
    p.susto = r.escolher(['ergue', 'protege', 'corre'] as const);
    if (p.modo === 'parado' && p.susto === 'corre') p.susto = 'ergue';
    if (p.modo === 'agachado') p.susto = 'protege';
    p.vs = p.modo === 'foge' ? r.entre(3.6, 5) : p.modo === 'vem' ? -r.entre(3.4, 4.6) : 0;
    if (p.modo === 'cruza') {
      p.vu = -lado * r.entre(4, 5);
      p.vs = r.entre(-1, 1.4);
    }
    p.rumo = Math.atan2(-p.vu, p.vs || -1);
  }

  /** `agora` é o segundo da fase no quadro. `buracos` já abertos engolem quem estiver em cima. Quem chega colado em `lente` some, para não tapar a corrida. */
  desenhar(dt: number, agora: number, jogador: { s: number; u: number }, buracos: readonly { s: number; meia: number }[], lente: Vector3): void {
    this.#encenar(dt, agora, jogador.s, lente);
    for (const p of this.#pessoas) {
      if (p.s < jogador.s - ATRAS || p.y < -14) this.#nascer(p, jogador.s, this.#sorteio.entre(34, 66));
      const { raiz } = p.figura;
      // Na esquina a calçada faz a curva: ninguém entra nela.
      raiz.visible = p.s < FENDA + 6 && !naEsquina(p.s, 1.5) && p.s < jogador.s + 75 && this.#aVista(p.s, jogador.s);
      if (!raiz.visible && p.s >= jogador.s + 60) continue;
      this.#andar(p, dt, jogador, buracos);
      noMundo(p.s, p.u, this.#lugar);
      const agacha = p.modo === 'agachado' && p.y > -0.05 ? 0.5 * (p.corpo?.raiz.scale.y ?? 1) : 0;
      raiz.position.set(this.#lugar.x, p.y - agacha + ondaEm(this.#lugar.x, this.#lugar.z), this.#lugar.z);
      raiz.rotation.y = this.#lugar.rumo + p.rumo;
      raiz.visible &&= Math.hypot(raiz.position.x - lente.x, raiz.position.z - lente.z) > COLADO;
      if (raiz.visible) this.#animar(p, dt);
    }
  }

  /** Na abertura, no ônibus e nas esquinas se vê a rua que ficou para trás: ela também precisa de gente correndo. */
  #encenar(dt: number, agora: number, jogador: number, lente: Vector3): void {
    const rua = TRECHOS.findIndex(t => jogador > t.de + NA_TROCA.de && jogador < t.de + NA_TROCA.ate);
    // Quem sai de vista e volta à mesma rua continua de onde ia.
    const chegou = rua >= 0 && rua !== this.#palco.rua;
    if (chegou) Object.assign(this.#palco, { rua, desde: agora });
    this.#figurantes.forEach((p, i) => {
      const { raiz } = p.figura;
      raiz.visible = rua >= 0;
      if (rua < 0) return;
      const { d, u, vd, vu } = trajetoDe(FIGURANTES[i]!, agora - this.#palco.desde);
      Object.assign(p, { s: d, u, vs: vd, vu });
      const alvo = Math.atan2(-vu, vd);
      p.rumo = chegou ? alvo : p.rumo + giroCurto(p.rumo, alvo) * (1 - Math.exp(-7 * dt));
      naReta(rua, d, u, this.#lugar);
      raiz.position.set(this.#lugar.x, (Math.abs(u) < MEIO_FIO ? 0 : CALCADA) + ondaEm(this.#lugar.x, this.#lugar.z), this.#lugar.z);
      raiz.rotation.y = this.#lugar.rumo + p.rumo;
      raiz.visible = Math.hypot(raiz.position.x - lente.x, raiz.position.z - lente.z) > COLADO * 2;
      this.#animar(p, dt);
    });
  }

  /** A rua seguinte fica atrás dos prédios até o jogador chegar perto da esquina. */
  #aVista(s: number, jogador: number): boolean {
    const t = TRECHOS.findLast(o => o.de <= s) ?? TRECHOS[0]!;
    return jogador > t.de - 34;
  }

  #andar(p: Pessoa, dt: number, jogador: { s: number; u: number }, buracos: readonly { s: number; meia: number }[]): void {
    const dentro = buracos.some(b => b.meia > 0.4 && Math.abs(p.s - b.s) < b.meia - 0.15);
    if (p.y < -0.05 || dentro) {
      p.vy -= 14 * dt;
      p.y += p.vy * dt;
      return;
    }
    p.y = aproximar(p.y, piso(p.s, p.u), 12, dt);
    // Diante do que barrou a rua, dá meia-volta.
    const barra = this.#paredes.find(o => Math.abs(o.s - p.s) < 7);
    if (barra && (barra.s - p.s) * p.vs > 0) p.vs = -p.vs;
    // Espera na beira e só atravessa quando o jogador já pode ver.
    if (p.modo === 'cruza' && !p.solta) {
      if (p.s - jogador.s > p.quando) return;
      p.solta = true;
    }
    if (p.modo === 'cruza') {
      if (p.u * Math.sign(p.vu) > 6.6) {
        p.modo = 'foge';
        p.faixa = p.u;
        p.vu = 0;
        p.vs = 4.4;
      }
    } else {
      // Abre caminho para quem vem correndo.
      const [ds, du] = [p.s - jogador.s, p.u - jogador.u];
      const perto = ds > -2 && ds < 5 && Math.abs(du) < 1.3;
      const quer = perto ? jogador.u + (du >= 0 ? 1.5 : -1.5) : p.faixa;
      p.vu = aproximar(p.vu, (quer - p.u) * 3, 6, dt);
    }
    p.s += p.vs * dt;
    const beira = this.beirada(p.s, Math.sign(p.u));
    p.u = Math.max(-beira, Math.min(beira, p.u + p.vu * dt));
    // Direita da rua é −X de quem olha para +Z.
    const alvo = Math.hypot(p.vs, p.vu) > 0.8 ? Math.atan2(-p.vu, p.vs) : p.rumo;
    p.rumo += giroCurto(p.rumo, alvo) * (1 - Math.exp(-7 * dt));
  }

  #animar(p: Pessoa, dt: number): void {
    const { corpo } = p;
    if (!corpo) return;
    const rapidez = Math.hypot(p.vs, p.vu);
    if (p.y < -0.05) corpo.misturar({ caido: 1 }, 0.4);
    else if (p.modo === 'parado' || p.modo === 'agachado' || (p.modo === 'cruza' && !p.solta)) corpo.misturar({ olhar_em_volta: 1 }, 0.3);
    else passada(corpo, rapidez / corpo.raiz.scale.y);
    corpo.atualizar(dt);
    p.fase += dt;
    if (p.modo === 'agachado' && p.y > -0.05) {
      // De cócoras, tremendo, com os braços por cima da cabeça.
      for (const lado of ['E', 'D'] as const) {
        torcer(corpo, `coxa_${lado}`, DE_LADO, -1.75);
        torcer(corpo, `canela_${lado}`, DE_LADO, 2.35);
        torcer(corpo, `pe_${lado}`, DE_LADO, -0.55);
      }
      torcer(corpo, 'coluna', DE_LADO, 0.6 + Math.sin(p.fase * 19) * 0.02);
      protegerACabeca(corpo, 1);
    } else if (p.susto === 'protege') protegerACabeca(corpo, 0.85);
    else if (p.susto === 'ergue') {
      // Braços para o alto, sacudindo.
      const k = 0.75 + 0.25 * degrau(-1, 1, Math.sin(p.fase * 1.7));
      for (const [lado, x] of [['E', 1], ['D', -1]] as const) {
        torcer(corpo, `braco_${lado}`, DE_LADO, (-2.55 + 0.25 * Math.sin(p.fase * 9 + x)) * k);
        torcer(corpo, `braco_${lado}`, DE_FRENTE, -x * 0.28 * Math.sin(p.fase * 7 + x));
      }
    }
  }
}
