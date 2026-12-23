import { degrau, limitar, misturar, saidaCubica } from '../../motor/contas';
import { type Buraco, type Corredor, type Terreno, TROTE } from './corredor';
import { BATIDA_DA_TORRE, type Caixa, caixasDe, caixasDoCarro, ONIBUS, type Perigo, POSTE, ROSCA, VAO } from './roteiro';
import { PAREDE } from './trajeto';

/** Segundos antes do fim em que o bloco se solta lá do alto. */
export const QUEDA_DO_BLOCO = 0.95;
/** Quando o ônibus quebra no meio, em segundos depois de aparecer, e metros entre o nariz dele e RAY. */
export const QUEBRA_DO_ONIBUS = 1.65;
/** Segundos da quebra até a frente do ônibus ter ficado para trás. */
const DEPOIS_DA_QUEBRA = 1.25;
const ENCALCO = { de: 6.5, ate: 1.9, dura: 1.4 };

export interface Abalo {
  readonly p: Perigo;
  /** Segundos desde o começo; -1 antes. */
  t: number;
  /** Já se assentou. */
  feito: boolean;
  /** O jogador já passou por ele. */
  passou: boolean;
  /** `s` do jogador no passo anterior e neste. O do ônibus para de andar quando ele quebra. */
  seguiu: [number, number];
  caixas: Caixa[];
}

export const parteDe = (a: Abalo) => (a.p.dura ? limitar(a.t / a.p.dura, 0, 1) : a.t >= 0 ? 1 : 0);

/** Onde está o carro arrastado: vem do cruzamento, derrapa e para. */
export function carroArrastado(a: Abalo): { u: number; giro: number } {
  if (a.p.tipo !== 'cruza') throw new Error('não é um carro arrastado');
  const k = 1 - (1 - parteDe(a)) ** 2;
  return { u: misturar(a.p.lado * (PAREDE + 9), a.p.u, k), giro: a.p.giro + (1 - k) * a.p.lado * -0.9 };
}

/** Carro lançado: sobe do lado, dá uma volta e meia e cai de rodas ou de teto. */
export function carroLancado(a: Abalo): { u: number; y: number; gira: number } {
  const k = parteDe(a);
  return { u: misturar(a.p.lado * PAREDE * 0.92, a.p.u, k), y: 4 * 6.2 * k * (1 - k), gira: (1 - k) * -a.p.lado * Math.PI * 2 };
}

/** Um pedaço do ônibus: meio dele em (s, u), para onde aponta e quanto já tombou, de -1 a 1 (positivo é para a direita). */
export interface MeioOnibus {
  s: number;
  u: number;
  giro: number;
  tomba: number;
}

/**
 * O ônibus chega no encalço de RAY, quebra no meio e se separa: a frente trava torta atrás dele e a
 * traseira passa pelo lado, de barriga para a rua, até fechar metade da pista. `atras` é o `s` de
 * RAY, ou o que ele tinha na hora da quebra.
 */
export function onibus({ p, t }: Pick<Abalo, 'p' | 't'>, atras: number): { frente: MeioOnibus; tras: MeioOnibus } {
  const meio = ONIBUS.hs / 2;
  const nariz = atras - misturar(ENCALCO.de, ENCALCO.ate, saidaCubica(limitar(t / ENCALCO.dura, 0, 1)));
  const u = p.lado * 0.5;
  const q = t - QUEBRA_DO_ONIBUS;
  if (q <= 0) {
    // Antes de quebrar ele já serpenteia, e a sanfona do meio dobra junto.
    const s = Math.sin(t * 4.2) * 0.05 * limitar(t, 0, 1);
    return { frente: { s: nariz - meio, u, giro: s, tomba: 0 }, tras: { s: nariz - meio * 3, u: u - s * 5, giro: -s, tomba: 0 } };
  }
  const freia = Math.min(q, 2.2);
  const vira = degrau(0, 1.1, q);
  const k = limitar(q / (p.dura - QUEBRA_DO_ONIBUS), 0, 1);
  const passa = Math.sin(Math.min(1, k * 1.25) * Math.PI);
  return {
    frente: { s: nariz - meio + 7.6 * freia - 1.72 * freia ** 2, u: u - p.lado * 2.7 * vira, giro: -p.lado * 0.62 * vira, tomba: -p.lado * 0.3 * degrau(0.2, 1.3, q) },
    tras: {
      s: misturar(nariz - meio * 3, p.s, 1 - (1 - k) ** 1.3),
      u: misturar(u, p.u, degrau(0, 0.25, k)) + p.lado * 1.3 * passa,
      giro: p.lado * (0.34 * k - 0.5 * passa * (1 - k)),
      tomba: p.lado * limitar((q - 0.15) / 1.05, 0, 1) ** 1.8,
    },
  };
}

/** A torre: escorrega do alto do prédio vizinho, tomba com a ponta solta para baixo e bate de pé na rua. */
export function torre({ p, t }: Pick<Abalo, 'p' | 't'>): { u: number; y: number; inclina: number } {
  const largo = PAREDE - VAO / 2;
  const k = limitar(t / BATIDA_DA_TORRE, 0, 1);
  const y = ALTO_DA_TORRE * (1 - limitar((k - 0.22) / 0.78, 0, 1) ** 2);
  const solta = 0.66 * Math.sin(Math.PI * limitar((k - 0.02) / 0.98, 0, 1)) ** 0.8;
  return {
    u: -p.lado * misturar(PAREDE + largo, VAO / 2, degrau(-0.1, 0.8, k)),
    y,
    // A ponta solta encosta primeiro; daí em diante ela se deita até assentar.
    inclina: p.lado * Math.min(solta, Math.asin(limitar(y / largo, 0, 1))),
  };
}

/** Altura do prédio de onde a torre escorrega. */
export const ALTO_DA_TORRE = 22;

/** Metros para o lado em que a rosquinha está, com o jogador a `d` metros dela. */
export function rosca(p: Perigo, d: number): number {
  const k = limitar((d - 10) / (p.gatilho - 10), 0, 1);
  return p.lado * 21 * k ** 1.25;
}

/** A racha como está agora. */
export function aberta({ p, t }: Abalo): Buraco {
  if (p.tipo !== 'racha') throw new Error('não é uma racha');
  return { s: p.s, meia: t < 0 ? 0 : (p.largura / 2) * limitar(t / p.dura, 0, 1) ** 0.7, fase: p.s * 0.37 };
}

/** Os perigos da rua inteira: começam conforme o jogador chega, contam o tempo e dizem o que é sólido. */
export class Abalos implements Terreno {
  readonly todos: Abalo[];
  caixas: Caixa[] = [];
  buracos: Buraco[] = [];
  /** Passando por dentro da rosquinha. */
  porDentro = false;

  aoComecar: (a: Abalo) => void = () => undefined;
  aoAssentar: (a: Abalo) => void = () => undefined;

  constructor(perigos: readonly Perigo[]) {
    this.todos = perigos.map(p => ({ p, t: p.gatilho ? -1 : 0, feito: !p.gatilho, passou: false, seguiu: [0, 0], caixas: p.gatilho ? [] : caixasDe(p) }));
  }

  achar(tipo: Perigo['tipo']): Abalo {
    return this.todos.find(a => a.p.tipo === tipo)!;
  }

  /** Quem pula a cena do ônibus já o encontra quebrado, com a frente longe da câmera de costas. */
  adiantarOnibus(quem: Corredor): void {
    const a = this.achar('onibus');
    if (a.t > QUEBRA_DO_ONIBUS + DEPOIS_DA_QUEBRA) return;
    a.t = QUEBRA_DO_ONIBUS + DEPOIS_DA_QUEBRA;
    const quebrou = quem.s - TROTE * DEPOIS_DA_QUEBRA;
    a.seguiu = [quebrou, quebrou];
  }

  passo(dt: number, quem: Corredor): void {
    this.caixas = [];
    this.buracos = [];
    for (const a of this.todos) {
      const { p } = a;
      const d = p.s - quem.s;
      if (d > 90 || d < -40) continue;
      if (a.t < 0 && d <= p.gatilho) {
        a.t = 0;
        this.aoComecar(a);
      } else if (a.t >= 0) a.t += dt;
      if (p.tipo === 'onibus' && (a.t < QUEBRA_DO_ONIBUS || !a.seguiu[0])) a.seguiu = [a.seguiu[1] || quem.s, quem.s];
      else a.seguiu[0] = a.seguiu[1];
      if (a.t >= 0 && !a.feito && p.dura && a.t >= p.dura) {
        a.feito = true;
        a.caixas = caixasDe(p);
        this.aoAssentar(a);
      }
      a.passou ||= d < -2;
      if (!a.feito) a.caixas = this.#andando(a);
      if (p.tipo === 'rosca' && a.t >= 0) a.caixas = this.porDentro || a.passou ? [] : [this.#daRosca(a, d)];
      if (p.tipo === 'racha' && a.t > 0) this.buracos.push(aberta(a));
      this.caixas.push(...a.caixas);
    }
  }

  #andando(a: Abalo): Caixa[] {
    const { p } = a;
    if (a.t < 0) return [];
    if (p.tipo === 'cruza') return caixasDoCarro({ ...p, ...carroArrastado(a) });
    if (p.tipo === 'onibus') {
      const { tras } = onibus(a, a.seguiu[1]);
      return a.t < QUEBRA_DO_ONIBUS ? [] : [{ s: tras.s, u: tras.u, hs: ONIBUS.hs / 2, hu: misturar(ONIBUS.hu, ONIBUS.altura / 2, Math.abs(tras.tomba)), giro: tras.giro, y0: 0, y1: 3, suave: true }];
    }
    if (p.tipo === 'torre') return a.t < BATIDA_DA_TORRE ? [] : caixasDe(p).slice(0, 1);
    return [];
  }

  #daRosca(a: Abalo, d: number): Caixa {
    return { s: a.p.s, u: rosca(a.p, d), hs: ROSCA.tubo, hu: ROSCA.raio + ROSCA.tubo * 0.7, giro: 0, y0: 0, y1: 5 };
  }
}

/** Ângulo do poste a partir de pé, com o quique no fim. */
export function tomboDoPoste(a: Abalo): number {
  const deitado = Math.PI / 2 - 0.16 / POSTE.altura;
  const k = parteDe(a);
  // Range e balança no primeiro terço; depois cai como um poste.
  if (k < 0.35) return 0.035 * Math.sin((k / 0.35) * Math.PI * 3) + 0.05 * (k / 0.35);
  const q = (k - 0.35) / 0.65;
  if (q < 0.84) return misturar(0.05, deitado, (q / 0.84) ** 2.4);
  const quique = (q - 0.84) / 0.16;
  return deitado - 0.05 * Math.sin(quique * Math.PI);
}
