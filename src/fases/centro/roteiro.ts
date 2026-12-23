import { TAU } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Metros do alto do poço até a plataforma, que fica em y = 0. */
export const ALTO = 640;
/** Onde o poço se abre na caverna. */
export const BOCA = 34;
/** Raio do poço e da boca, em metros. */
export const RAIO = 9.8;
export const RAIO_DA_BOCA = 14.5;
/** Alturas em que a rocha fria vira gruta de cristais, e a gruta vira garganta de lava. */
export const CRISTAIS = 440;
export const GARGANTA = 235;
/** Trechos sem perigo: onde a abertura acaba, e onde a cinemática da garganta passa. Nos dois sobra tempo de reagir depois do corte. */
export const RESPIROS = [
  { de: ALTO, ate: ALTO - 74 },
  { de: GARGANTA + 32, ate: GARGANTA - 42 },
] as const;
/** Entrada na gruta: aqui as peças vêm de outro sorteio, sem mexer no resto da descida. */
const ENTRADA_DA_GRUTA = { de: CRISTAIS + 40, ate: CRISTAIS - 42 };
/** Metros entre duas peças dali. */
const ENTRE_PECAS = 36;
/** Metros do fim do respiro em que fica a estrela que cairia dentro da cinemática. */
const ESTRELA_NO_FIM = 6;
/** Meia largura em que o jogador se move dentro do poço. */
export const RAIO_LIVRE = 6.6;
export const LAVA = -0.75;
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
    /** Pedra em brasa que a lava cospe para cima, ao encontro do jogador. */
    | { tipo: 'brasa'; x: number; z: number; raio: number }
    /** Carro da rua, caindo mais devagar que o jogador. */
    | { tipo: 'carro'; x: number; z: number; cor: number }
  );
export type Tipo = Perigo['tipo'];

export const RAIO_DO_CARRO = 2.1;
export const RAIO_DO_CRISTAL = 0.95;
const PAREDE = 11;

export interface Descida {
  perigos: Perigo[];
  estrelas: { x: number; y: number; z: number }[];
}

export function sortearDescida(semente: number): Descida {
  const doPoco = new Sorteio(semente * 11 + 5);
  const daGruta = new Sorteio(semente * 17 + 3);
  let r = doPoco;
  const perigos: Perigo[] = [];
  const noPoco = (max: number) => {
    const [a, d] = [r.entre(0, TAU), Math.sqrt(r.valor()) * max];
    return { x: Math.sin(a) * d, z: Math.cos(a) * d };
  };
  const noTrecho = (alto: number): readonly Tipo[] =>
    alto > CRISTAIS ? ['pedra', 'carro', 'arco', 'pedra', 'arco'] : alto > GARGANTA ? ['cristal', 'cristal', 'arco', 'cristal', 'pedra'] : ['brasa', 'arco', 'brasa', 'pedra'];
  const novo = (tipo: Tipo, y: number, fundo: number): Perigo[] => {
    if (tipo === 'pedra') return [{ tipo, y, ...noPoco(5.4), raio: r.entre(1.6, 2.6) }];
    if (tipo === 'brasa') return [{ tipo, y, ...noPoco(5.6), raio: r.entre(1.2, 1.9) }];
    if (tipo === 'arco') return [{ tipo, y, angulo: r.entre(0, Math.PI), desvio: r.entre(-5, 5), raio: r.entre(0.95, 1.4) }];
    if (tipo === 'carro') return [{ tipo, y, ...noPoco(5), cor: r.valor() }];
    const a = r.entre(0, TAU);
    const um: Perigo = { tipo, y, angulo: a, alcance: r.entre(-1.6, 1.4) };
    return fundo > 0.45 ? [um, { tipo, y: y - 5, angulo: a + r.entre(1.7, 2.6), alcance: r.entre(0.6, 2) }] : [um];
  };
  // Há quantos metros cada canto do poço não leva nada: ninguém desce ileso parado, nem colado na parede.
  const cantos = [0, 3, RAIO_LIVRE].flatMap(d => Array.from({ length: d ? 12 : 1 }, (_, i) => ({ x: Math.sin((i / 12) * TAU) * d, z: Math.cos((i / 12) * TAU) * d, vale: 1 + d, desde: ALTO })));
  const pontaria = (tipo: Tipo, y: number, fundo: number): Perigo[] => {
    const pega = (o: readonly Perigo[]) => cantos.filter(c => o.some(p => ateBater(p, c.x, p.y, c.z, saida) < 0));
    const peso = (o: readonly Perigo[]) => pega(o).reduce((soma, c) => soma + (c.desde - y) ** 3 * c.vale, 0);
    const melhor = Array.from({ length: 24 }, () => novo(tipo, y, fundo)).reduce((a, b) => (peso(b) > peso(a) ? b : a));
    for (const c of pega(melhor)) c.desde = y;
    return melhor;
  };
  /** Preenche a entrada da gruta, a passos iguais entre a última peça do poço e a primeira dela. */
  const encherAGruta = (ultima: number): void => {
    const [vao, desde] = [ultima - ENTRADA_DA_GRUTA.ate, cantos.map(c => c.desde)];
    const pecas = Math.floor(vao / ENTRE_PECAS) - 1;
    r = daGruta;
    for (let i = 1; i <= pecas; i++) {
      const y = ultima - (vao * i) / (pecas + 1);
      const tipos = noTrecho(y).filter(t => t !== perigos.at(-1)!.tipo);
      perigos.push(...pontaria(r.escolher(tipos), y, 1 - y / ALTO));
    }
    r = doPoco;
    cantos.forEach((c, i) => void (c.desde = desde[i]!));
  };
  let y: number = RESPIROS[0].ate;
  let antes: Tipo | null = null;
  for (let i = 0; y > BOCA + 42; i++) {
    if (y < ENTRADA_DA_GRUTA.de && y > ENTRADA_DA_GRUTA.ate) {
      encherAGruta(perigos.at(-1)!.y);
      y = ENTRADA_DA_GRUTA.ate;
      continue;
    }
    if (y < RESPIROS[1].de + 8 && y > RESPIROS[1].ate) {
      y = RESPIROS[1].ate;
      continue;
    }
    // Cada vez mais perto um do outro, nunca a menos de um segundo na queda normal.
    const fundo = 1 - y / ALTO;
    const tipos = noTrecho(y);
    let tipo: Tipo = i < 2 ? tipos[i]! : r.escolher(tipos);
    // Três iguais seguidos cansam: do mesmo só até dois.
    if (tipo === antes) tipo = r.escolher(tipos);
    antes = tipo;
    perigos.push(...pontaria(tipo, y, fundo));
    y -= r.entre(35, 41) - fundo * 6;
  }
  const estrelas = [0.18, 0.36, 0.52, 0.7, 0.86].map(k => {
    const alvo = ALTO * (1 - k);
    // No meio do vão entre dois perigos.
    const antes = perigos.findLast(p => p.y >= alvo) ?? perigos[0]!;
    const a = antes.y;
    const b = perigos.find(p => p.y < alvo)?.y ?? a - 36;
    const y = (a + b) / 2;
    // Na cinemática ninguém guia: a estrela espera o fim do respiro, a mais de um segundo do corte.
    const respiro = RESPIROS.find(v => y < v.de && y > v.ate);
    return { ...noPoco(4.5), y: respiro ? respiro.ate + ESTRELA_NO_FIM : y };
  });
  return { perigos, estrelas };
}

/** Onde o perigo está quando o jogador passa pela altura `y`: o carro cai junto, a brasa vem ao encontro. */
export const alturaDe = (o: Perigo, y: number) => o.y + (y - o.y) * (o.tipo === 'carro' ? 0.42 : o.tipo === 'brasa' ? -0.45 : 0);

/**
 * Metros até a lava que se veem de `y`. De longe ela parece mais perto do que está: assim a boca acesa
 * cresce a queda inteira, em vez de ser um ponto até o último segundo.
 */
export const ateALava = (y: number) => {
  const d = y - BOCA;
  return d <= 0 ? d : d * 0.55 + 11.25 * (1 - Math.exp(-d / 25));
};

/**
 * Metros do ponto até encostar no perigo: negativo é dentro. Escreve em `fora` a direção de saída no
 * plano. Longe na altura devolve um número grande. `alto` é a altura do perigo, quando quem pergunta não é
 * o próprio jogador: a câmera, por exemplo.
 */
export function ateBater(o: Perigo, x: number, y: number, z: number, fora: { x: number; y: number }, alto = alturaDe(o, y)): number {
  const dy = y - alto;
  const sair = (dx: number, dz: number) => {
    const d = Math.hypot(dx, dz) || 1;
    fora.x = dx / d;
    fora.y = dz / d;
    return d;
  };
  switch (o.tipo) {
    case 'pedra':
    case 'brasa':
      if (Math.abs(dy) > o.raio + CORPO) return 99;
      return sair(x - o.x, z - o.z) - Math.sqrt((o.raio + CORPO) ** 2 - dy * dy);
    case 'carro':
      if (Math.abs(dy) > 1.6) return 99;
      return sair(x - o.x, z - o.z) - RAIO_DO_CARRO - CORPO;
    case 'arco': {
      const r = o.raio + CORPO;
      if (Math.abs(dy) > r) return 99;
      const [s, c] = [Math.sin(o.angulo), Math.cos(o.angulo)];
      const lado = x * c - z * s - o.desvio;
      sair(c * (lado < 0 ? -1 : 1), -s * (lado < 0 ? -1 : 1));
      return Math.abs(lado) - Math.sqrt(r * r - dy * dy);
    }
    case 'cristal': {
      if (Math.abs(dy) > RAIO_DO_CRISTAL + CORPO) return 99;
      const [s, c] = [Math.sin(o.angulo), Math.cos(o.angulo)];
      const ao = Math.min(PAREDE, Math.max(o.alcance, x * s + z * c));
      return sair(x - s * ao, z - c * ao) - RAIO_DO_CRISTAL - CORPO;
    }
  }
}

const saida = { x: 0, y: 0 };
/** Ponto livre mais perto de (x, z) para atravessar os próximos `alcance` metros. */
export function livre(perigos: readonly Perigo[], y: number, x: number, z: number, alcance = 48, folga = 0.7): { x: number; z: number } {
  let melhor = { x, z };
  let menor = Infinity;
  const perto = perigos.filter(o => o.y < y + 2 && o.y > y - alcance);
  for (let i = -6; i <= 6; i++) {
    for (let k = -6; k <= 6; k++) {
      const [px, pz] = [i, k];
      if (Math.hypot(px, pz) > RAIO_LIVRE - 0.3) continue;
      let custo = Math.hypot(px - x, pz - z) * 0.15;
      for (const o of perto) {
        const d = ateBater(o, px, o.y, pz, saida);
        if (d < folga) custo += (folga - d + 1) * (60 / (8 + Math.max(0, y - o.y)));
      }
      if (custo < menor) [menor, melhor] = [custo, { x: px, z: pz }];
    }
  }
  return melhor;
}
