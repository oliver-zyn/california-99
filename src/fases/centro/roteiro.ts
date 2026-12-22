import { TAU } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Metros do alto do poço até a plataforma, que fica em y = 0. */
export const ALTO = 960;
/** Onde o poço se abre na caverna. */
export const BOCA = 46;
/** Meia largura em que o jogador se move dentro do poço. */
export const RAIO_LIVRE = 6.6;
export const LAVA = -1.9;
/** Metros por segundo: caindo, de braços abertos e de cabeça. */
export const QUEDA = 23;
export const FREADA = 16;
export const MERGULHO = 35;
/** Raio do corpo de quem cai, em volta do quadril. */
export const CORPO = 0.55;

interface Comum {
  y: number;
}
export type Perigo = Comum &
  (
    | { tipo: 'pedra'; x: number; z: number; raio: number }
    /** Viga de rocha de um lado a outro do poço, a `desvio` metros do meio. */
    | { tipo: 'arco'; angulo: number; desvio: number; raio: number }
    /** Ponta de cristal que sai da parede em `angulo` e chega até `alcance` metros do meio. */
    | { tipo: 'cristal'; angulo: number; alcance: number }
    /** Fio de lava que cai rente a quem cai: começa em `y` e desce `comprido` metros. */
    | { tipo: 'jato'; x: number; z: number; comprido: number }
    /** Carro da rua, caindo mais devagar que o jogador. */
    | { tipo: 'carro'; x: number; z: number; cor: number }
  );
export type Tipo = Perigo['tipo'];

export const RAIO_DO_JATO = 1.25;
export const RAIO_DO_CARRO = 2.1;
export const RAIO_DO_CRISTAL = 0.95;
const PAREDE = 11;

export interface Descida {
  perigos: Perigo[];
  estrelas: { x: number; y: number; z: number }[];
}

export function sortearDescida(semente: number): Descida {
  const r = new Sorteio(semente * 11 + 5);
  const perigos: Perigo[] = [];
  const noPoco = (max: number) => {
    const [a, d] = [r.entre(0, TAU), Math.sqrt(r.valor()) * max];
    return { x: Math.sin(a) * d, z: Math.cos(a) * d };
  };
  const ordem: Tipo[] = ['pedra', 'carro', 'pedra', 'arco', 'cristal', 'pedra', 'arco', 'carro', 'cristal', 'jato', 'arco', 'pedra', 'cristal', 'jato', 'arco', 'pedra'];
  let y = ALTO - 95;
  for (let i = 0; y > BOCA + 45; i++) {
    // Cada vez mais perto um do outro, nunca a menos de um segundo na queda normal.
    const fundo = 1 - y / ALTO;
    const tipo = i < 2 ? ordem[i]! : r.escolher(ordem.slice(fundo < 0.3 ? 0 : fundo < 0.55 ? 2 : 6));
    if (tipo === 'pedra') perigos.push({ tipo, y, ...noPoco(4.6), raio: r.entre(1.5, 2.5) });
    else if (tipo === 'arco') perigos.push({ tipo, y, angulo: r.entre(0, Math.PI), desvio: r.entre(-3, 3), raio: r.entre(0.95, 1.4) });
    else if (tipo === 'cristal') {
      const a = r.entre(0, TAU);
      perigos.push({ tipo, y, angulo: a, alcance: r.entre(-1.6, 1.4) });
      if (fundo > 0.5) perigos.push({ tipo, y: y - 5, angulo: a + r.entre(1.7, 2.6), alcance: r.entre(0.6, 2) });
    } else if (tipo === 'jato') perigos.push({ tipo, y: y + 12, ...noPoco(4), comprido: r.entre(38, 55) });
    else perigos.push({ tipo, y, ...noPoco(4), cor: r.valor() });
    y -= r.entre(37, 44) - fundo * 6;
  }
  const estrelas = [0.16, 0.36, 0.56, 0.74, 0.88].map(k => {
    const alvo = ALTO * (1 - k);
    // No meio do vão entre dois perigos.
    const antes = perigos.findLast(p => p.y >= alvo) ?? perigos[0]!;
    const a = antes.y;
    const b = perigos.find(p => p.y < alvo)?.y ?? a - 36;
    return { ...noPoco(4.5), y: (a + b) / 2 };
  });
  return { perigos, estrelas };
}

/** Onde o carro está quando o jogador passa pela altura `y`. */
export const alturaDoCarro = (o: Perigo, y: number) => o.y + (y - o.y) * 0.42;

/**
 * Metros do ponto até encostar no perigo: negativo é dentro. Escreve em `fora` a direção de saída no
 * plano. Longe na altura devolve um número grande.
 */
export function ateBater(o: Perigo, x: number, y: number, z: number, fora: { x: number; y: number }): number {
  const sair = (dx: number, dz: number) => {
    const d = Math.hypot(dx, dz) || 1;
    fora.x = dx / d;
    fora.y = dz / d;
    return d;
  };
  switch (o.tipo) {
    case 'pedra': {
      const dy = y - o.y;
      if (Math.abs(dy) > o.raio + CORPO) return 99;
      return sair(x - o.x, z - o.z) - Math.sqrt((o.raio + CORPO) ** 2 - dy * dy);
    }
    case 'carro': {
      const dy = y - alturaDoCarro(o, y);
      if (Math.abs(dy) > 1.6) return 99;
      return sair(x - o.x, z - o.z) - RAIO_DO_CARRO - CORPO;
    }
    case 'arco': {
      const dy = y - o.y;
      const r = o.raio + CORPO;
      if (Math.abs(dy) > r) return 99;
      const [s, c] = [Math.sin(o.angulo), Math.cos(o.angulo)];
      const lado = x * c - z * s - o.desvio;
      sair(c * (lado < 0 ? -1 : 1), -s * (lado < 0 ? -1 : 1));
      return Math.abs(lado) - Math.sqrt(r * r - dy * dy);
    }
    case 'cristal': {
      if (Math.abs(y - o.y) > RAIO_DO_CRISTAL + CORPO) return 99;
      const [s, c] = [Math.sin(o.angulo), Math.cos(o.angulo)];
      const ao = Math.min(PAREDE, Math.max(o.alcance, x * s + z * c));
      return sair(x - s * ao, z - c * ao) - RAIO_DO_CRISTAL - CORPO;
    }
    case 'jato':
      if (y > o.y || y < o.y - o.comprido) return 99;
      return sair(x - o.x, z - o.z) - RAIO_DO_JATO - CORPO;
  }
}

const saida = { x: 0, y: 0 };
/** Ponto livre mais perto de (x, z) para atravessar os próximos `alcance` metros. */
export function livre(perigos: readonly Perigo[], y: number, x: number, z: number, alcance = 48, folga = 0.7): { x: number; z: number } {
  let melhor = { x, z };
  let menor = Infinity;
  const perto = perigos.filter(o => (o.tipo === 'jato' ? o.y - o.comprido < y && o.y > y - alcance : o.y < y + 2 && o.y > y - alcance));
  for (let i = -6; i <= 6; i++) {
    for (let k = -6; k <= 6; k++) {
      const [px, pz] = [i, k];
      if (Math.hypot(px, pz) > RAIO_LIVRE - 0.3) continue;
      let custo = Math.hypot(px - x, pz - z) * 0.15;
      for (const o of perto) {
        const d = ateBater(o, px, o.tipo === 'jato' ? Math.min(y, o.y) - 0.01 : o.y, pz, saida);
        if (d < folga) custo += (folga - d + 1) * (60 / (8 + Math.max(0, y - o.y)));
      }
      if (custo < menor) [menor, melhor] = [custo, { x: px, z: pz }];
    }
  }
  return melhor;
}
