import { degrau, limitar, misturar, saidaCubica } from '../../motor/contas';
import type { Buraco, Corredor, Terreno } from './corredor';
import { type Caixa, caixasDe, caixasDoCarro, ONIBUS, type Perigo, POSTE, ROSCA } from './roteiro';
import { PAREDE } from './trajeto';

/** Segundos antes do fim em que o bloco se solta lá do alto. */
export const QUEDA_DO_BLOCO = 0.95;
/** Quando ele tomba, em segundos depois de aparecer. */
export const TOMBO_DO_ONIBUS = 5.7;
/** Até aqui ele vem no encalço de RAY, na frente da câmera; depois acelera e passa. */
const PASSA = 3.9;

export interface Abalo {
  readonly p: Perigo;
  /** Segundos desde o começo; -1 antes. */
  t: number;
  /** Já se assentou. */
  feito: boolean;
  /** O jogador já passou por ele. */
  passou: boolean;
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

/** O ônibus passa ao lado do jogador, tomba e desliza até fechar um lado da rua. */
export function onibus(a: Abalo): { s: number; u: number; giro: number; tomba: number } {
  const { p, t } = a;
  const freia = saidaCubica(limitar((t - TOMBO_DO_ONIBUS) / (p.dura - TOMBO_DO_ONIBUS), 0, 1));
  const ateOTombo = p.s - 13;
  const [encalco, emparelha] = [p.s - 63 - 13, p.s - 63 + 14];
  const v = (emparelha - encalco) / (PASSA - 1.8);
  const resta = TOMBO_DO_ONIBUS - PASSA;
  const q = limitar(t - PASSA, 0, resta);
  // Aceleração constante que leva de um ponto ao outro sem tranco.
  const s = t < PASSA ? emparelha - (PASSA - t) * v
    : t < TOMBO_DO_ONIBUS ? emparelha + v * q + ((ateOTombo - emparelha - v * resta) / resta ** 2) * q ** 2
    : misturar(ateOTombo, p.s, freia);
  const tomba = limitar((t - TOMBO_DO_ONIBUS + 0.25) / 0.85, 0, 1) ** 2;
  // Vem bem atrás dele e sai para o lado na hora de passar.
  const u = misturar(p.lado * 1.1, p.u, degrau(2.5, 3.4, t));
  return { s, u, giro: p.lado * 0.42 * limitar((t - TOMBO_DO_ONIBUS + 0.5) / 1.6, 0, 1), tomba };
}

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
    this.todos = perigos.map(p => ({ p, t: p.gatilho ? -1 : 0, feito: !p.gatilho, passou: false, caixas: p.gatilho ? [] : caixasDe(p) }));
  }

  achar(tipo: Perigo['tipo']): Abalo {
    return this.todos.find(a => a.p.tipo === tipo)!;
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
      const o = onibus(a);
      return [{ s: o.s, u: o.u, hs: ONIBUS.hs, hu: ONIBUS.hu, giro: o.giro, y0: 0, y1: 3, suave: true }];
    }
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
