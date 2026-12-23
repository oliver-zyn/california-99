import type { Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { GRAVIDADE } from '../neve/prancha';

/** Raio do cabo principal. */
export const RAIO = 0.55;
/** Metros de torre a torre. */
export const VAO = 430;
/** Alturas a partir da pista de carros. */
export const ALTO = 76;
export const BAIXO = 7;
export const MAR = -67;
export const TORRES = [0, VAO, VAO * 2, VAO * 3] as const;
/** Onde o último cabo chega à pista. */
export const FIM = VAO * 3 + 250;
/** Do cabo do jogador (x = 0) ao outro, que fica à esquerda dele. */
export const LARGURA = 27;
const CHEGADA = 6.5;

/** O terceiro vão se desce pelo outro cabo: os saltos da segunda e da terceira torre atravessam a pista. */
export const xDoCabo = (z: number) => (z > TORRES[2] && z <= TORRES[3] ? LARGURA : 0);

function parabola(z: number): number {
  if (z > TORRES[3]) {
    const t = (z - TORRES[3]) / (FIM - TORRES[3]);
    return ALTO + (CHEGADA - ALTO) * t - 4 * 7 * t * (1 - t);
  }
  const t = (((z % VAO) + VAO) % VAO) / VAO;
  return ALTO - 4 * (ALTO - BAIXO) * t * (1 - t);
}

/** Altura do meio do cabo. No alto da torre ele dobra numa sela, sem quina. */
export function eixo(z: number): number {
  const daTorre = Math.abs(z - Math.round(limitar(z / VAO, -1, 3)) * VAO);
  if (daTorre > 10) return parabola(z);
  const w = 6 * (1 - degrau(4, 10, daTorre)) + 0.001;
  let soma = 0;
  for (let i = -4; i <= 4; i++) soma += parabola(z + (i / 4) * w);
  return soma / 9;
}

/** Quanto o cabo sobe por metro. */
export const ladeira = (z: number) => eixo(z + 0.5) - eixo(z - 0.5);

/** Metros entre os pares de pendurais, cada um com a sua braçadeira. */
export const PASSO_DO_PENDURAL = 12.5;
/** Quanto a braçadeira engrossa o cabo. */
export const BRACADEIRA = { grossura: 0.045, meia: 0.36 };

/** Raio do que está por baixo da prancha. A braçadeira entra em rampa: a prancha a galga, não salta. */
export function raioEm(z: number): number {
  const daBracadeira = Math.abs(z - Math.round(z / PASSO_DO_PENDURAL) * PASSO_DO_PENDURAL);
  return RAIO + BRACADEIRA.grossura * (1 - degrau(BRACADEIRA.meia, BRACADEIRA.meia + 0.6, daBracadeira));
}

/** Metros de um ponto até o aço do cabo mais perto, na perpendicular dele. Negativo é dentro. */
export function alturaSobreOCabo({ x, y, z }: { x: number; y: number; z: number }): number {
  const lado = Math.min(Math.abs(x), Math.abs(x - LARGURA));
  const raio = raioEm(z);
  return (y - eixo(z)) / Math.hypot(1, ladeira(z)) - (lado < raio ? Math.sqrt(raio ** 2 - lado ** 2) : -Infinity);
}

/** Altura do aço em cima do cabo mais perto, com a braçadeira. Fora da largura dele, a do meio. */
export function cascaEm(x: number, z: number): number {
  const lado = Math.min(Math.abs(x), Math.abs(x - LARGURA));
  return eixo(z) + Math.sqrt(Math.max(0, raioEm(z) ** 2 - lado ** 2)) * Math.hypot(1, ladeira(z));
}

/** O cabo visto como o chão que a prancha da neve conhece. O equilíbrio de lado é da fase. */
export const chaoDoCabo = {
  // O cabo é inclinado: na vertical, a casca fica um pouco mais longe do meio que o raio.
  altura: (_x: number, z: number) => eixo(z) + RAIO * Math.hypot(1, ladeira(z)),
  normal(_x: number, z: number, alvo: Vector3): Vector3 {
    return alvo.set(0, 1, -ladeira(z)).normalize();
  },
  centroEm: () => 0,
  uEm: (x: number) => x,
  larguraEm: () => 1000,
};

/** Como a torre lança o jogador: impulso para cima e a faixa de velocidade para a frente. */
export const SALTO = { impulso: 2, devagar: 15.5, depressa: 18 };

export interface Salto {
  de: number;
  y: number;
  vy: number;
  vz: number;
  /** Metros até o cabo do outro lado. */
  alcance: number;
  segundos: number;
}

/** Salto de torre que sai do ponto `de`. Quem sai cedo ganha mais impulso, para passar por cima do aço. */
export function calcularSalto(de: number, vz: number): Salto {
  const y = chaoDoCabo.altura(0, de);
  const torre = TORRES[Math.round(de / VAO)]!;
  // As duas beiradas do aço, com a folga de cada uma.
  const passar = (z: number, folga: number) => {
    const ate = (z - de) / vz;
    return (chaoDoCabo.altura(0, z) + folga - y + (GRAVIDADE * ate * ate) / 2) / ate;
  };
  const antes = de < torre - 4 ? passar(torre - 2.8, 0.65) : 0;
  const vy = Math.max(ladeira(de) * vz + SALTO.impulso, antes, passar(torre + 3.5, 1.3));
  let t = 1;
  while (y + vy * t - (GRAVIDADE * t * t) / 2 > chaoDoCabo.altura(0, de + vz * t)) t += 1 / 60;
  return { de, y, vy, vz, alcance: vz * t, segundos: t };
}

export function alturaNoSalto(s: Salto, z: number): number {
  const t = (z - s.de) / s.vz;
  return s.y + s.vy * t - (GRAVIDADE * t * t) / 2;
}

/** Quem troca de cabo no ar sai e chega de lado, sem quina. */
export function xNoSalto(s: Salto, z: number): number {
  const torre = Math.round(s.de / VAO) * VAO;
  return misturar(xDoCabo(torre), xDoCabo(torre + 9), degrau(0.04, 0.94, (z - s.de) / s.alcance));
}

export interface Obstaculo {
  z: number;
  /** Lâmpada e barreira se pulam; da placa se desvia inclinando. */
  tipo: 'lampada' | 'barreira' | 'placa';
  altura: number;
  /** Só na placa: o lado que ela tapa, 1 à direita da tela. */
  lado: -1 | 0 | 1;
}
export interface Rajada {
  /** Onde o vento pega. A névoa que ele traz se vê de longe. */
  z: number;
  /** 1 empurra para a direita da tela. */
  lado: -1 | 1;
}
export interface Percurso {
  obstaculos: Obstaculo[];
  rajadas: Rajada[];
  estrelas: { z: number; x: number; y: number }[];
  gaivotas: number[];
}

/** Trecho depois da torre em que o jogador ainda está no ar ou acabou de pousar. */
export const LIVRE_DEPOIS = 142;
/** Trecho antes da torre só para armar o salto. */
const LIVRE_ANTES = 70;
/** Onde o salto da torre ganha impulso. */
export const RAMPA = 17;
/** Metros, uma vez por vão, que ficam para o fim do sorteio, e onde neles entra o perigo. */
const RESERVA = 74;
const NA_RESERVA = 34;
/** Metros antes da torre do último perigo da subida. */
const NA_SUBIDA = 58;
/** O menor vão entre um perigo e o seguinte, em metros. */
export const ENTRE_PERIGOS = 39;
/** Metros que cada perigo ainda ocupa depois de passar. A rajada sopra por mais de um segundo. */
const RASTRO = { vento: 32, pulo: 8, placa: 5 };
/** Inclinação que livra o corpo da placa, em radianos. */
export const DESVIO = 0.12;

type Problema = 'vento' | 'pulo' | 'placa';

export function sortearPercurso(semente: number): Percurso {
  const s = new Sorteio(semente * 13 + 7);
  const p: Percurso = { obstaculos: [], rajadas: [], estrelas: [], gaivotas: [] };
  const perigos: { z: number; qual: Problema }[] = [];
  const por = (dado: Sorteio, qual: Problema, z: number, comGaivotas: boolean) => {
    perigos.push({ z, qual });
    const lado = dado.chance(0.5) ? 1 : -1;
    if (qual === 'vento') p.rajadas.push({ z, lado });
    else if (qual === 'placa') p.obstaculos.push({ z, tipo: 'placa', altura: 2.4, lado });
    else {
      const tipo = dado.chance(0.5) ? 'lampada' : 'barreira';
      p.obstaculos.push({ z, tipo, altura: tipo === 'lampada' ? 0.5 : 0.62, lado: 0 });
      if (comGaivotas && dado.chance(0.7)) p.gaivotas.push(z - dado.entre(18, 23));
    }
  };
  // Um problema de cada vez: os três passam, fora de ordem, antes de algum voltar.
  const fila: Problema[] = [];
  let ultimo: Problema | null = null;
  const proximo = (): Problema => {
    if (!fila.length) {
      const resto: Problema[] = ['vento', 'pulo', 'placa'];
      while (resto.length) {
        const qual = s.escolher(resto.filter(q => fila.length || q !== ultimo));
        fila.push(...resto.splice(resto.indexOf(qual), 1));
      }
    }
    return (ultimo = fila.shift()!);
  };
  const reservas: number[] = [];
  for (let n = 0; n < 4; n++) {
    const de = TORRES[n]! + (n ? LIVRE_DEPOIS : 112);
    const ate = n < 3 ? TORRES[n + 1]! - LIVRE_ANTES : FIM - 62;
    let quantos = 0;
    let passou = 0;
    for (let z = de + s.entre(0, 8); z < ate; z += 47 - n * 2 + s.entre(0, 11)) {
      if (++quantos === 3) {
        reservas.push(passou + NA_RESERVA);
        z = passou + RESERVA;
        if (z >= ate) break;
      }
      const qual = proximo();
      passou = z + RASTRO[qual];
      por(s, qual, z, n > 0);
    }
  }
  // Estrelas: por cima de um obstáculo de pular em cada vão e no caminho do salto de duas torres.
  for (let n = 0; n < 4; n++) {
    const doVao = p.obstaculos.filter(o => o.tipo !== 'placa' && o.z > TORRES[n]! && o.z < TORRES[n]! + VAO);
    const escolhido = doVao[s.inteiro(0, doVao.length - 1)];
    if (escolhido) p.estrelas.push({ z: escolhido.z, x: xDoCabo(escolhido.z), y: chaoDoCabo.altura(0, escolhido.z) + 2.1 });
  }
  for (const t of [TORRES[1], TORRES[2]]) {
    const z = t + 24;
    const salto = calcularSalto(t - 5, 17);
    p.estrelas.push({ z, x: xNoSalto(salto, z), y: alturaNoSalto(salto, z) + 0.9 });
  }
  p.estrelas.sort((a, b) => a.z - b.z);

  // Por último e com outro dado, para o resto da descida continuar igual: a reserva de cada vão e a subida das torres.
  const outro = new Sorteio(semente * 13 + 8);
  const encaixar = (z: number, servem: Problema[]) => {
    const antes = perigos.filter(o => o.z < z).sort((a, b) => b.z - a.z)[0];
    const depois = perigos.filter(o => o.z > z).sort((a, b) => a.z - b.z)[0];
    if (antes && z - antes.z < ENTRE_PERIGOS) return;
    por(outro, outro.escolher(servem.filter(q => q !== antes?.qual && (q !== depois?.qual || servem.length < 3))), z, false);
  };
  for (const z of reservas) encaixar(z, ['vento', 'pulo', 'placa']);
  for (const t of TORRES.slice(1)) encaixar(t - NA_SUBIDA, ['pulo', 'placa']);
  p.obstaculos.sort((a, b) => a.z - b.z);
  p.rajadas.sort((a, b) => a.z - b.z);
  return p;
}
