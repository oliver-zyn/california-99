import { Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Trilho } from './trilho';

/** Um obstáculo redondo. `topo` é a altura acima do chão: dá para pular o que é baixo. */
export interface Pilar {
  x: number;
  z: number;
  raio: number;
  topo: number;
}

export interface Arvore extends Pilar {
  /** Qual dos troncos: vizinhas nunca repetem. */
  tipo: number;
  giro: number;
  escala: number;
  /** Tom da casca, de 0 a 1. */
  tom: number;
}

export interface Pedra extends Pilar {
  tipo: number;
  giro: number;
  achatada: number;
}

/** Tronco caído, de ponta a ponta. */
export interface Tora {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  raio: number;
}

/** Parede ou cerca, de ponta a ponta. Diferente da tora, ninguém pisa nela nem tropeça. */
export interface Muro extends Tora {
  topo: number;
}

export interface Moita {
  x: number;
  z: number;
  tipo: 'moita' | 'samambaia' | 'capim';
  escala: number;
  giro: number;
  tom: number;
}

/** Marcos da primeira mata, em metros de Z. */
export const URSO = { z: 60, gatilho: 51.5 };
export const CACADOR = { z: 98, gatilho: 84 };
export const BOCA = 138;
export const EMBARQUE = BOCA - 11;
/** Marcos da segunda mata, contados da saída da mina. */
export const LONGE = { queda: 15, cabana: 38, clareira: 97, arvore: 111, fim: 146 };
export const RAIO_DA_CLAREIRA = 12;
/** A quantos metros da árvore gigante a roda de lenhadores se fecha. */
export const CERCO = 7.2;
export const TIPOS_DE_ARVORE = 6;
/** Meia largura em que se anda. */
const LARGURA = 5.4;
/** Até onde há mata dos dois lados. */
export const MATA = 58;

export type Mata = 'primeira' | 'segunda';

/** Para onde se vira quem chega ao topo: o lado da encosta cortada. */
export const MORRO = -1.25;

/** Frente e fundo da cabana. */
export const CABANA = { largura: 8.4, fundo: 6 };

const CELULA = 8;

/** Onde fica cada coisa da fase. Só contas: o robô, as colisões e o desenho leem daqui. */
export class Mapa {
  readonly trilho: Trilho;
  /** Por onde o carrinho sai da montanha. */
  readonly saida: Vector3;
  readonly arvores: Record<Mata, Arvore[]>;
  readonly pedras: Record<Mata, Pedra[]>;
  readonly moitas: Record<Mata, Moita[]>;
  readonly toras: Tora[];
  readonly estrelas: Vector3[] = [];
  readonly urso: { x: number; z: number; lado: number };
  /** O tronco de trás do qual o caçador sai, e para que lado da trilha ele fica. */
  readonly cacador: { x: number; z: number; lado: number };
  readonly cabana: { x: number; z: number; giro: number };
  /** A árvore que se escala. */
  readonly gigante: Arvore;
  readonly moradora: { x: number; z: number };
  /** Mourões da cerca na beira da trilha. Entre um e o próximo há tela, menos onde `aberta`. */
  readonly cerca: { x: number; z: number; aberta: boolean }[];
  readonly #fase: [number, number];
  readonly #grade = new Map<number, (Pilar | Tora | Muro)[]>();

  constructor(readonly semente: number) {
    const s = new Sorteio(semente * 7 + 3);
    this.#fase = [s.entre(0, TAU), s.entre(0, TAU)];
    this.trilho = new Trilho(semente, new Vector3(0, this.altura(0, BOCA - 8), BOCA - 8));
    this.saida = this.trilho.em(this.trilho.fim, 1).posicao.clone();
    const Z = this.saida.z;
    const lado = s.chance(0.5) ? 1 : -1;
    this.urso = { x: this.centro(URSO.z) + lado * 0.8, z: URSO.z, lado };
    this.cacador = { x: this.centro(CACADOR.z) - lado * 5.2, z: CACADOR.z, lado: -lado };
    this.cabana = { x: this.centro(Z + LONGE.cabana) + 12.5, z: Z + LONGE.cabana + 8, giro: -2.05 };
    this.moradora = { x: this.centro(Z + LONGE.cabana + 1) + 3.4, z: Z + LONGE.cabana + 1 };
    // Aberta na frente da moradora.
    this.cerca = [...Array(7).keys()].map(i => {
      const z = this.cabana.z - 9.5 + i * 2.6;
      return { x: this.centro(z) + 5.1, z, aberta: i === 1 };
    });
    const zg = Z + LONGE.arvore;
    this.gigante = { x: this.centro(zg), z: zg, raio: 2.2, topo: Infinity, tipo: 0, giro: 0.4, escala: 1, tom: 0.6 };

    this.toras = this.#sortearToras(s);
    this.arvores = {
      primeira: this.#sortearArvores(s, -26, BOCA - 9, [
        this.#fincar(4.1, -5.2, 2.5, 1), this.#fincar(-4.6, -9.5, 2.6, 3), this.#fincar(-0.2, -14, 2.8, 2),
        this.#fincar(this.cacador.x + this.cacador.lado * 0.8, CACADOR.z - 4.4, 2.6, 0),
      ]),
      segunda: this.#sortearArvores(s, Z + 2, Z + LONGE.fim + 34, [
        this.gigante,
        this.#fincar(this.centro(Z + 26) - 5.4, Z + 26, 3.1, 2), this.#fincar(this.centro(Z + 19) + 6.2, Z + 19, 2.4, 4),
      ]),
    };
    this.pedras = {
      primeira: this.#sortearPedras(s, 6, BOCA - 16, this.arvores.primeira),
      segunda: this.#sortearPedras(s, Z + 14, Z + LONGE.fim, this.arvores.segunda),
    };
    this.moitas = {
      primeira: this.#sortearMoitas(s, -22, BOCA - 7, 'primeira'),
      segunda: this.#sortearMoitas(s, Z + 3, Z + LONGE.fim + 20, 'segunda'),
    };
    for (const a of [...this.arvores.primeira, ...this.arvores.segunda]) this.#guardar(a, a.x, a.z, a.raio);
    for (const p of [...this.pedras.primeira, ...this.pedras.segunda]) this.#guardar(p, p.x, p.z, p.raio);
    for (const t of [...this.toras, ...this.#levantarMuros()]) {
      this.#guardar(t, (t.x1 + t.x2) / 2, (t.z1 + t.z2) / 2, Math.hypot(t.x1 - t.x2, t.z1 - t.z2) / 2 + t.raio);
    }
    this.#guardar({ ...this.moradora, raio: 0.35, topo: Infinity }, this.moradora.x, this.moradora.z, 0.35);

    const alto = (x: number, z: number, h: number) => new Vector3(x, this.altura(x, z) + h, z);
    const tora = this.toras[0]!;
    this.estrelas.push(
      alto((tora.x1 + tora.x2) / 2, (tora.z1 + tora.z2) / 2, 1.9),
      alto(this.centro(114) - lado * 1.6, 114, 1.1),
      this.#noTrilho(this.trilho.bifurca + 46, this.trilho.ramoDaEstrela, 1.5),
      this.#noTrilho(this.trilho.vao + 6, 1, 3.2),
      alto(this.moradora.x - 1.6, this.moradora.z + 5.5, 1.15),
    );
  }

  #noTrilho(s: number, ramo: 1 | -1, h: number): Vector3 {
    return this.trilho.em(s, ramo).posicao.clone().setY(this.trilho.em(s, ramo).posicao.y + h);
  }

  /** Em que mata está este ponto. */
  mata(z: number): Mata {
    return z < BOCA + 40 ? 'primeira' : 'segunda';
  }

  /** Meio da trilha. */
  centro(z: number): number {
    const [f1, f2] = this.#fase;
    const torto = (t: number) => 6.2 * Math.sin(t / 18 + f1) + 1.8 * Math.sin(t / 9.5 + f2);
    if (z < BOCA + 40) return torto(z) * degrau(6, 32, z) * (1 - degrau(BOCA - 48, BOCA - 18, z));
    const t = z - this.saida.z;
    return this.saida.x + torto(t + 300) * degrau(24, 48, t) * (1 - degrau(68, 90, t));
  }

  /** Rumo de quem segue a trilha. */
  rumo(z: number): number {
    return Math.atan2(this.centro(z + 5) - this.centro(z - 3), 8);
  }

  /** Metade da largura em que se anda. */
  largura(z: number): number {
    const t = this.saida ? z - this.saida.z : -999;
    if (t < -60) return LARGURA + 2.4 * degrau(URSO.z - 16, URSO.z - 4, z) * (1 - degrau(URSO.z + 12, URSO.z + 28, z)) - 1.6 * degrau(BOCA - 30, BOCA - 8, z);
    const naClareira = Math.sqrt(Math.max(0, 1 - ((t - LONGE.clareira - 3) / (RAIO_DA_CLAREIRA + 6)) ** 2));
    // Antes da árvore a passagem afunila: quem vem pela beirada também cai no meio da roda.
    const falta = t - LONGE.arvore + CERCO;
    const funil = falta > 0 ? Infinity : 2.4 - falta * 0.8;
    return Math.min(funil, Math.max(LARGURA - 1.6 * (1 - degrau(6, 22, t)), (RAIO_DA_CLAREIRA - 2) * naClareira));
  }

  /** Começo e fim do que se anda a pé na mata deste ponto, em Z. */
  limites(z: number): [number, number] {
    return this.mata(z) === 'primeira' ? [-6, BOCA - 4] : [this.saida.z + 4, this.gigante.z + 16];
  }

  altura(x: number, z: number): number {
    const segunda = z >= BOCA + 40;
    const base = segunda ? this.saida.y : 0;
    const u = Math.abs(x - this.centro(z));
    const fora = degrau(3, 14, u);
    let h = base + ruido(x * 0.16, z * 0.16, 11) * misturar(0.16, 0.42, fora) + fractal(x * 0.035, z * 0.035, 3, 5) * misturar(0.5, 3.4, fora);
    // Sobe dos lados: fecha o horizonte sem precisar de neblina.
    h += Math.max(0, u - 13) ** 1.5 * 0.055;
    // Raízes levantam o chão em volta das maiores.
    const reto = segunda ? 1 - degrau(3, 14, z - this.saida.z) : degrau(BOCA - 24, BOCA - 13, z);
    const nivel = segunda ? this.saida.y - 0.32 : -0.32;
    return misturar(h, nivel + Math.max(0, u - 5) ** 1.5 * 0.12, reto);
  }

  /** Posição lateral: 0 no meio da trilha, positiva para +X. */
  desvio(x: number, z: number): number {
    return x - this.centro(z);
  }

  naClareira(x: number, z: number): boolean {
    return Math.hypot(x - this.centro(z), z - this.saida.z - LONGE.clareira) < RAIO_DA_CLAREIRA;
  }

  *perto(x: number, z: number): Generator<Pilar | Tora | Muro> {
    const lista = this.#grade.get(chave(Math.floor(x / CELULA), Math.floor(z / CELULA)));
    if (lista) yield* lista;
  }

  /** Paredes da cabana e a tela da cerca. */
  #levantarMuros(): Muro[] {
    const { x, z, giro } = this.cabana;
    const [X, Z] = [CABANA.largura / 2, CABANA.fundo / 2];
    const [c, s] = [Math.cos(giro), Math.sin(giro)];
    const cantos = [[-X, -Z], [X, -Z], [X, Z], [-X, Z]].map(([a, b]) => ({ x: x + a! * c + b! * s, z: z - a! * s + b! * c }));
    const muro = (p: { x: number; z: number }, q: { x: number; z: number }, raio: number, topo: number) =>
      ({ x1: p.x, z1: p.z, x2: q.x, z2: q.z, raio, topo });
    return [
      ...cantos.map((p, i) => muro(p, cantos[(i + 1) % 4]!, 0.3, Infinity)),
      ...this.cerca.slice(0, -1).flatMap((p, i) => (p.aberta ? [] : [muro(p, this.cerca[i + 1]!, 0.08, 1.1)])),
    ];
  }

  #guardar(coisa: Pilar | Tora, x: number, z: number, raio: number): void {
    const r = raio + 1.2;
    for (let i = Math.floor((x - r) / CELULA); i <= Math.floor((x + r) / CELULA); i++) {
      for (let j = Math.floor((z - r) / CELULA); j <= Math.floor((z + r) / CELULA); j++) {
        const k = chave(i, j);
        const lista = this.#grade.get(k);
        if (lista) lista.push(coisa);
        else this.#grade.set(k, [coisa]);
      }
    }
  }

  #sortearToras(s: Sorteio): Tora[] {
    const Z = this.saida.z;
    return [22, 36, 45, 80, Z + 58, Z + 73, Z + 82].map(z => {
      const zz = z + s.entre(-1.5, 1.5);
      const c = this.centro(zz);
      const torta = s.entre(-0.28, 0.28);
      const [a, b] = [s.entre(5.5, 8), s.entre(5.5, 8)];
      return { x1: c - a, z1: zz - a * torta, x2: c + b, z2: zz + b * torta, raio: s.entre(0.36, 0.43) };
    });
  }

  /** Livre para andar: a faixa do meio, as clareiras, a cabana e a frente dos túneis. */
  #livre(x: number, z: number, raio: number): boolean {
    const u = Math.abs(this.desvio(x, z));
    if (u < raio + 2.2) return false;
    const t = z - this.saida.z;
    if (t < -60) {
      if (Math.hypot(x - this.centro(URSO.z), z - URSO.z) < raio + 6.5) return false;
      if (Math.abs(z - CACADOR.z) < raio + 3.5 && u < raio + 4) return false;
      return !(z > BOCA - 24 && u < raio + 3.6) && !(z > BOCA - 14 && u < 17);
    }
    if (t < 18 && u < raio + 4.2) return false;
    if (Math.hypot(x - this.cabana.x, z - this.cabana.z) < raio + 10.5) return false;
    if (Math.abs(t - LONGE.cabana - 2) < 12 && u < raio + 4.5) return false;
    return !this.naClareira(x, z) && !(Math.abs(t - LONGE.arvore) < 11 && u < raio + 7.5);
  }

  /** Troncos com lugar certo: atrás de quem começa, o esconderijo do caçador e o que recebe quem sai da mina. */
  #fincar(x: number, z: number, raio: number, tipo: number): Arvore {
    return { x, z, raio, topo: Infinity, tipo, giro: x + z, escala: 1.05, tom: 0.7 };
  }

  #sortearArvores(s: Sorteio, z0: number, z1: number, postas: Arvore[]): Arvore[] {
    const livreDaTora = (x: number, z: number, r: number) =>
      this.toras.every(t => distanciaAoSegmento(x, z, t) > r + t.raio + 0.5);
    const total = Math.round((z1 - z0) * 6.2);
    for (let i = 0; i < total; i++) {
      const z = s.entre(z0, z1);
      // Na beira da trilha ficam as maiores: a câmera passa rente a elas.
      const u = s.chance(0.5) ? s.entre(4, 14) : s.entre(11, MATA);
      const x = this.centro(z) + (s.chance(0.5) ? u : -u);
      const perto = u < 14;
      const raio = perto ? s.entre(1.9, 3.3) : s.entre(1.5, 3);
      if (!this.#livre(x, z, raio * 1.25) || !livreDaTora(x, z, raio)) continue;
      const folga = perto ? 1.5 : 1.3;
      if (postas.some(a => Math.hypot(a.x - x, a.z - z) < a.raio + raio + folga)) continue;
      const vizinhas = [...postas]
        .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
        .slice(0, TIPOS_DE_ARVORE - 2)
        .map(a => a.tipo);
      const tipos = [...Array(TIPOS_DE_ARVORE).keys()].filter(t => !vizinhas.includes(t));
      postas.push({
        x, z, raio, topo: Infinity, tipo: s.escolher(tipos), giro: s.entre(0, TAU), escala: s.entre(0.85, 1.2), tom: s.valor(),
      });
    }
    return postas;
  }

  #sortearPedras(s: Sorteio, z0: number, z1: number, arvores: Arvore[]): Pedra[] {
    const pedras: Pedra[] = [];
    for (let i = 0; i < (z1 - z0) * 0.9; i++) {
      const z = s.entre(z0, z1);
      const u = s.entre(2.4, 24) * (s.chance(0.5) ? 1 : -1);
      const x = this.centro(z) + u;
      const raio = s.entre(0.35, 1) * (Math.abs(u) > 7 ? 1.7 : 1);
      if (Math.abs(u) < raio + 1.9 || (this.naClareira(x, z) && raio > 0.7)) continue;
      if (z < BOCA && z > BOCA - 24 && Math.abs(u) < 4) continue;
      if (Math.hypot(x - this.cabana.x, z - this.cabana.z) < 9 || Math.hypot(x - this.moradora.x, z - this.moradora.z) < 3) continue;
      if (Math.hypot(x - this.gigante.x, z - this.gigante.z) < 6) continue;
      if (arvores.some(a => Math.hypot(a.x - x, a.z - z) < a.raio + raio * 0.6)) continue;
      if (pedras.some(p => Math.hypot(p.x - x, p.z - z) < p.raio + raio + 0.8)) continue;
      if (this.toras.some(t => distanciaAoSegmento(x, z, t) < raio + t.raio + 0.3)) continue;
      const achatada = s.entre(0.55, 0.85);
      pedras.push({ x, z, raio, topo: raio * achatada, tipo: s.inteiro(0, 3), giro: s.entre(0, TAU), achatada });
    }
    return pedras;
  }

  #sortearMoitas(s: Sorteio, z0: number, z1: number, mata: Mata): Moita[] {
    const moitas: Moita[] = [];
    const arvores = this.arvores[mata];
    const pedras = this.pedras[mata];
    const livre = (x: number, z: number, r: number) =>
      arvores.every(a => Math.hypot(a.x - x, a.z - z) > a.raio * 0.95 + r * 0.45) &&
      pedras.every(p => Math.hypot(p.x - x, p.z - z) > p.raio * 0.8 + r * 0.3) &&
      Math.hypot(x - this.cabana.x, z - this.cabana.z) > 7.5 &&
      Math.hypot(x - this.moradora.x, z - this.moradora.z) > 2;
    const area = z1 - z0;
    const por = (tipo: Moita['tipo'], quantos: number, uMin: number, uMax: number, e0: number, e1: number) => {
      for (let i = 0; i < quantos; i++) {
        const z = s.entre(z0, z1);
        // O quadrado do sorteio junta mais plantas perto da trilha.
        const u = misturar(uMin, uMax, s.valor() ** 1.5) * (s.chance(0.5) ? 1 : -1);
        const x = this.centro(z) + u;
        const escala = s.entre(e0, e1);
        // Em manchas: planta de verdade nasce junto de outra.
        if (fractal(x * 0.11, z * 0.11, 2, tipo.length) < s.entre(-0.5, 0.25)) continue;
        if (this.naClareira(x, z) && tipo !== 'capim' && s.chance(0.85)) continue;
        if (z < BOCA + 1 && z > BOCA - 24 && Math.abs(u) < 3) continue;
        if (!livre(x, z, escala)) continue;
        moitas.push({ x, z, tipo, escala, giro: s.entre(0, TAU), tom: s.valor() });
      }
    };
    por('moita', area * 2.6, 3.6, 34, 0.75, 1.45);
    por('samambaia', area * 3, 2.4, 22, 0.7, 1.35);
    por('capim', area * 13, 0.4, 20, 0.7, 1.4);
    return moitas;
  }
}

/** Está no setor da encosta cortada, visto da árvore que se escala? `folga` encolhe o setor, em radianos. */
export function noMorro({ gigante }: Mapa, x: number, z: number, folga = 0): boolean {
  const [dx, dz] = [x - gigante.x, z - gigante.z];
  const a = Math.atan2(dx, dz);
  return Math.hypot(dx, dz) > 13 && a < -0.72 - folga && a > -2.5 + folga;
}

const chave = (i: number, j: number) => (i + 500) * 4096 + (j + 500);

export const ehMuro = (c: Pilar | Tora | Muro): c is Muro => 'x1' in c && 'topo' in c;
export const ehTora = (c: Pilar | Tora | Muro): c is Tora => 'x1' in c && !('topo' in c);

/** Distância de um ponto ao eixo da tora, no chão. */
function distanciaAoSegmento(x: number, z: number, t: Tora): number {
  const [px, pz] = maisPerto(x, z, t);
  return Math.hypot(x - px, z - pz);
}

export function maisPerto(x: number, z: number, t: Tora): [number, number] {
  const [dx, dz] = [t.x2 - t.x1, t.z2 - t.z1];
  const k = limitar(((x - t.x1) * dx + (z - t.z1) * dz) / (dx * dx + dz * dz), 0, 1);
  return [t.x1 + dx * k, t.z1 + dz * k];
}
