import { Sorteio } from '../../motor/sorteio';
import { FENDA, MEIO_FIO, naEsquina, PAREDE, TRECHOS } from './trajeto';

/** Caixa sólida em (s, u), girada. `y0` acima do chão deixa passar por baixo. */
export interface Caixa {
  s: number;
  u: number;
  /** Meias medidas: ao longo da rua e para o lado, antes do giro. */
  hs: number;
  hu: number;
  /** Radianos: 0 aponta para a frente, positivo vira para a direita. */
  giro: number;
  y0: number;
  y1: number;
  /** Poste fino: só desvia, não derruba. */
  suave?: boolean;
  /** Só raspa: segura um pouco e joga para o lado, sem tombo. */
  raspa?: boolean | undefined;
}

export type ModeloDeCarro = 'fusca' | 'sedan' | 'esporte' | 'kombi' | 'perua' | 'cupe' | 'conversivel';
/** Meio comprimento, meia largura, altura do capô e do teto. */
export const MEDIDAS: Record<ModeloDeCarro, { hs: number; hu: number; capo: number; teto: number; cabine: [number, number] }> = {
  fusca: { hs: 2.04, hu: 0.8, capo: 0.86, teto: 1.5, cabine: [-1.3, 0.72] },
  sedan: { hs: 2.35, hu: 0.89, capo: 0.93, teto: 1.42, cabine: [-1.45, 0.9] },
  esporte: { hs: 2.25, hu: 0.97, capo: 0.84, teto: 1.18, cabine: [-1.3, 0.35] },
  kombi: { hs: 2.14, hu: 0.86, capo: 1.94, teto: 1.94, cabine: [-2.1, 2.1] },
  perua: { hs: 2.5, hu: 0.94, capo: 0.98, teto: 1.52, cabine: [-2.35, 0.85] },
  cupe: { hs: 2.45, hu: 0.93, capo: 0.96, teto: 1.42, cabine: [-1.2, 0.7] },
  conversivel: { hs: 2.9, hu: 1.0, capo: 0.95, teto: 0.95, cabine: [-1.2, 0.6] },
};
const MODELOS = Object.keys(MEDIDAS) as ModeloDeCarro[];
const MAIS_COMPRIDO = Math.max(...Object.values(MEDIDAS).map(m => m.hs));

interface Comum {
  /** Onde o perigo fica quando se assenta. */
  s: number;
  u: number;
  /** 1 vem da direita (ou é do lado direito), -1 da esquerda. Na torre, é o lado que fica livre. */
  lado: -1 | 1;
  /** A câmera pode não mostrá-lo a tempo: ele só desvia quem encosta, sem derrubar nem ferir. */
  raspa?: boolean;
  /** Metros antes de `s` em que ele começa. */
  gatilho: number;
  /** Segundos até ficar parado e do tamanho final. */
  dura: number;
}
export type Perigo = Comum &
  (
    | { tipo: 'carro'; modelo: ModeloDeCarro; giro: number; cor: number }
    | { tipo: 'cruza'; modelo: ModeloDeCarro; giro: number; cor: number }
    | { tipo: 'voador'; modelo: ModeloDeCarro; giro: number; cor: number }
    | { tipo: 'bloco'; tamanho: number; altura: number; giro: number }
    | { tipo: 'poste' }
    | { tipo: 'viga' }
    | { tipo: 'torre' }
    | { tipo: 'onibus' }
    | { tipo: 'rosca' }
    | { tipo: 'racha'; largura: number }
    | { tipo: 'vidro'; ate: number }
    | { tipo: 'predio' }
  );
export type Tipo = Perigo['tipo'];

/** Metros por segundo de quem corre no máximo. Toda distância de aviso é calculada para ele. */
export const DISPARADA = 9.6;
/** Segundos que sobram para reagir depois de o perigo se assentar, mesmo na disparada. */
export const REACAO = 1.3;
/** Metros da rua de RAY em que ele corre sozinho, filmado de frente, com o ônibus atrás. */
export const SEM_COMANDO = 30;
const aviso = (dura: number, folga = REACAO) => DISPARADA * (dura + folga);

/** Rosquinha: raio do meio do tubo, raio do tubo e altura do centro do furo. */
export const ROSCA = { raio: 2.35, tubo: 0.98, furo: 1.37 };
/** Comprimento do poste até a lâmpada e recuo dele em relação ao meio-fio. */
export const POSTE = { altura: 9.2, u: MEIO_FIO + 0.75 };
/** Largura livre do lado em que a torre não fecha a rua, e meia grossura dela ao longo da rua. */
export const VAO = 5.6;
export const TORRE = { hs: 2.6, alta: 24 };
/** Segundos até a torre bater no chão e lançar o carro que estava na frente dela. */
export const BATIDA_DA_TORRE = 2.3;
export const ONIBUS = { hs: 6.3, hu: 1.32, altura: 3.2 };

/** De onde a câmera filma num trecho sem perigo. */
export type Angulo = 'frente' | 'lado' | 'onibus';
export interface Plano {
  de: number;
  ate: number;
  angulo: Angulo;
  /** Lado para onde a câmera vai: 1 é a direita de quem corre. */
  lado: -1 | 1;
}

export interface Percurso {
  /** Prédios que tombam por cima da rua, sem alcançar o chão: só susto. */
  tombos: { s: number; lado: -1 | 1 }[];
  planos: Plano[];
  /** Onde a câmera de costas corta para outro ângulo, longe de qualquer pulo ou desvio. */
  cortes: number[];
  perigos: Perigo[];
  estrelas: { s: number; u: number; y: number }[];
}

export function sortearPercurso(semente: number): Percurso {
  const r = new Sorteio(semente * 7 + 10);
  const lado = () => (r.chance(0.5) ? 1 : -1) as -1 | 1;
  const perigos: Perigo[] = [];
  const nasRuas = TRECHOS.map(t => (d: number, folga = 0) => t.de + d + r.entre(-folga, folga));
  const [milo, ray, buck, dutch] = nasRuas as [typeof nasRuas[0], typeof nasRuas[0], typeof nasRuas[0], typeof nasRuas[0]];
  const cor = () => r.valor();
  const modelo = () => r.escolher(MODELOS.filter(m => m !== 'conversivel'));

  const carro = (s: number, u: number, giro: number, qual = modelo()) =>
    perigos.push({ tipo: 'carro', s, u, lado: u > 0 ? 1 : -1, gatilho: 0, dura: 0, modelo: qual, giro, cor: cor() });
  const bloco = (s: number, u: number) => {
    const dura = 1.5;
    perigos.push({ tipo: 'bloco', s, u, lado: u > 0 ? 1 : -1, gatilho: aviso(dura), dura, tamanho: r.entre(1.5, 2.1), altura: r.entre(0.85, 1.15), giro: r.entre(-0.6, 0.6) });
  };
  const poste = (s: number, l = lado()) => {
    const dura = 1.7;
    perigos.push({ tipo: 'poste', s, u: l * POSTE.u, lado: l, gatilho: aviso(dura), dura });
  };
  const viga = (s: number, l = lado()) => perigos.push({ tipo: 'viga', s, u: 0, lado: l, gatilho: aviso(1.6), dura: 1.6 });
  const racha = (s: number, largura: number) => perigos.push({ tipo: 'racha', s, u: 0, lado: 1, gatilho: aviso(1.1), dura: 1.1, largura });
  /** Carro que atravessa o cruzamento arrastado e para no meio do caminho. */
  const cruza = (s: number, l = lado()) =>
    perigos.push({ tipo: 'cruza', s, u: -l * r.entre(1.2, 3.2), lado: l, gatilho: aviso(1.7), dura: 1.7, modelo: r.escolher(['fusca', 'cupe', 'sedan', 'perua'] as const), giro: l * (Math.PI / 2 + r.entre(-0.35, 0.35)), cor: cor() });
  const voador = (s: number, l = lado()) =>
    perigos.push({ tipo: 'voador', s, u: l * r.entre(1.4, 2.6), lado: l, gatilho: aviso(2), dura: 2, modelo: 'esporte', giro: r.entre(-0.7, 0.7), cor: 0 });

  const tombos: Percurso['tombos'] = [];
  const planos: Plano[] = [];
  const plano = (de: number, ate: number, angulo: Angulo, l = lado()) => planos.push({ de, ate, angulo, lado: l });

  // MILO: a cidade começa a cair.
  let l = lado();
  carro(milo(20, 1), l * r.entre(1.5, 2.2), r.entre(-0.5, 0.5));
  poste(milo(33, 1));
  // Daqui até a torre a rua fica livre: a câmera olha para cima e mostra a queda inteira.
  l = lado();
  perigos.push({ tipo: 'torre', s: milo(73), u: 0, lado: l, gatilho: aviso(3.2), dura: 3.2 });
  perigos.push({ tipo: 'rosca', s: milo(94), u: 0, lado: l, gatilho: 30, dura: 0 });
  tombos.push({ s: milo(126), lado: lado() });
  bloco(milo(110, 1), r.entre(-2.8, -1));
  bloco(milo(112, 1), r.entre(1.4, 2.8));
  plano(milo(115), milo(125), 'frente');
  carro(milo(141), lado() * 2.6, r.entre(-0.3, 0.3));

  // RAY: o ônibus vem por trás, quebra no meio e a metade de trás passa por ele de barriga para fora.
  l = lado();
  perigos.push({ tipo: 'onibus', s: ray(55), u: l * 2.6, lado: l, gatilho: 67, dura: 6.9 });
  plano(ray(-9), ray(27), 'onibus', l);
  cruza(ray(74));
  viga(ray(90, 1));
  l = lado();
  perigos.push({ tipo: 'vidro', s: ray(96), ate: ray(119), u: l * 4.4, lado: l, gatilho: aviso(1), dura: 1 });
  poste(ray(110, 1), l);
  tombos.push({ s: ray(104), lado: -l as -1 | 1 });
  plano(ray(121), ray(131), 'lado');

  // BUCK: o chão começa a abrir.
  plano(buck(-9), buck(6), 'frente');
  racha(buck(26, 1), r.entre(2.2, 2.6));
  bloco(buck(41, 1), r.entre(-2.6, -1.2));
  bloco(buck(43, 1), r.entre(1.2, 2.6));
  cruza(buck(62));
  viga(buck(78, 1));
  tombos.push({ s: buck(86), lado: lado() });
  racha(buck(94, 1), r.entre(2.6, 3));

  // DUTCH: o prédio cai atrás dele e a rua acaba.
  plano(dutch(-9), dutch(1), 'lado');
  l = lado();
  perigos.push({ tipo: 'predio', s: dutch(11), u: 0, lado: l, gatilho: 14, dura: 0 });
  // Do lado do prédio que cai, a câmera olha para o de vidro que ondula, na outra calçada.
  plano(dutch(13), dutch(29), 'frente', l);
  // Dois carros largados na saída da esquina: é o que essa câmera vê atrás dele antes de o prédio cair.
  carro(dutch(4.6), MEIO_FIO - 1.1, 0.1, 'fusca');
  carro(dutch(4.8), 1.1 - MEIO_FIO, Math.PI - 0.16, 'cupe');
  cruza(dutch(44));
  poste(dutch(58, 1));
  tombos.push({ s: dutch(82), lado: lado() });
  racha(dutch(71, 1), r.entre(2.8, 3.2));
  voador(dutch(86));

  estacionar(perigos, r);
  despencar(perigos, r);
  for (const p of perigos) {
    const parado = (p.tipo === 'carro' || p.tipo === 'bloco') && !noCaminho(p);
    if (parado && planos.some(o => p.s + MAIS_COMPRIDO > o.de && p.s - MAIS_COMPRIDO < o.ate + DISPARADA * REACAO)) p.raspa = true;
  }
  perigos.sort((a, b) => a.s - b.s);

  const estrelas = [
    { s: milo(44), u: r.entre(-2.6, 2.6), y: 1 },
    { s: milo(94), u: 0, y: ROSCA.furo + 1.4 },
    { s: ray(82), u: r.entre(-2.6, 2.6), y: 1 },
    { s: perigos.filter(p => p.tipo === 'racha')[1]!.s, u: r.entre(-2, 2), y: 2 },
    { s: dutch(37), u: r.entre(-2.6, 2.6), y: 1 },
    { s: dutch(78), u: r.entre(-2.6, 2.6), y: 1 },
  ];
  return { perigos, estrelas, tombos, planos, cortes: cortar(perigos, planos) };
}

/** Metros ao longo da rua, de cada lado do perigo, em que nada mais pode ficar. */
function folgaDe(p: Perigo): number {
  if (p.tipo === 'onibus') return 10;
  if (p.tipo === 'torre') return 8.6;
  if (p.tipo === 'predio') return 7;
  if (p.tipo === 'racha') return 4.8;
  if (p.tipo === 'carro' || p.tipo === 'voador') return 5.5;
  return p.tipo === 'poste' ? 2.9 : 4.2;
}
const noCruzamento = (d: number, t: (typeof TRECHOS)[number], folga: number) => t.rua.cruzamentos.some(c => Math.abs(c - d) < PAREDE + folga);

/** No meio da rua, onde o jogador passa: o que cai na calçada não conta. */
export const noCaminho = (p: Perigo) => p.tipo !== 'predio' && (p.gatilho > 0 || Math.abs(p.u) < 3.4) && !(p.tipo === 'bloco' && Math.abs(p.u) > 5);

function cortar(perigos: readonly Perigo[], planos: readonly Plano[]): number[] {
  const cortes: number[] = [];
  let ultimo = 0;
  for (let s = 14; s < FENDA - 34; s += 1) {
    if (s - ultimo < 13 || naEsquina(s, 6) || planos.some(p => s > p.de - 8 && s < p.ate + 8)) continue;
    // Depois de um corte sobra sempre o tempo de reagir ao que se pula ou se desvia.
    // E com a câmera já aberta para um pulo, os ângulos são quase iguais: o corte pareceria um engasgo.
    const perto = (p: Perigo) => {
      const [antes, depois] = p.tipo === 'poste' || p.tipo === 'viga' || p.tipo === 'racha' ? [18, 8] : p.tipo === 'rosca' ? [DISPARADA * REACAO, 17] : [DISPARADA * REACAO, p.tipo === 'torre' ? 10 : 3];
      // Enquanto a torre cai, a câmera está olhando para cima.
      if (p.tipo === 'torre' && p.s - s > 20 && p.s - s < p.gatilho) return true;
      return p.s - s > -depois && p.s - s < antes;
    };
    if (perigos.some(p => noCaminho(p) && perto(p))) continue;
    cortes.push((ultimo = s));
  }
  return cortes;
}

/** Carros parados dos dois lados, quase encostados: é o que enche a rua na altura da cintura. */
function estacionar(perigos: Perigo[], r: Sorteio): void {
  const ocupados = perigos.filter(p => p.tipo !== 'vidro');
  const doOnibus = perigos.find(p => p.tipo === 'onibus')!.lado;
  for (const t of TRECHOS) {
    for (const lado of [-1, 1] as const) {
      const fim = (t.rua.vira ? t.rua.comprimento : FENDA - t.de - 14) - 6;
      // Onde acaba o carro de trás: o seguinte encosta, mas não entra nele.
      let livre = 4;
      for (let d = 7; d < fim; d += r.entre(5.4, 6.6)) {
        const modelo = r.escolher(MODELOS);
        d = Math.max(d, livre + MEDIDAS[modelo].hs);
        const s = t.de + d;
        const u = lado * (MEIO_FIO - 1.06) + r.entre(-0.14, 0.14);
        const perto = ocupados.some(p => {
          const [ds, du] = [Math.abs(p.s - s), Math.abs(p.u - u)];
          // Do outro lado da rua, só atrapalha o que ocupa a rua inteira.
          const estreito = p.tipo === 'bloco' || p.tipo === 'carro' || p.tipo === 'voador';
          return ds < folgaDe(p) && !(estreito && du > 3.4);
        });
        // Por onde as duas metades do ônibus se arrastam não há carro parado.
        const onibus = t.rua.quem === 'ray' && d < (lado === doOnibus ? 62 : 26);
        const vaga = r.chance(0.94) && !onibus;
        const cor = r.valor();
        const torto = r.chance(0.3) ? r.entre(-0.26, 0.26) : r.entre(-0.06, 0.06);
        if (noCruzamento(d, t, 3.4) || perto || !vaga) continue;
        livre = d + MEDIDAS[modelo].hs + 0.35;
        perigos.push({ tipo: 'carro', s, u, lado, gatilho: 0, dura: 0, modelo, giro: (lado > 0 ? 0 : Math.PI) + torto, cor });
      }
    }
  }
}

/** Pedaços de fachada que despencam na calçada o tempo todo, bem na frente da câmera. */
function despencar(perigos: Perigo[], r: Sorteio): void {
  const ocupados = perigos.filter(p => p.tipo !== 'vidro' && (p.tipo !== 'carro' || Math.abs(p.u) > 5));
  for (const t of TRECHOS) {
    const fim = (t.rua.vira ? t.rua.comprimento : FENDA - t.de - 14) - 6;
    let lado: -1 | 1 = r.chance(0.5) ? 1 : -1;
    for (let d = 26; d < fim; d += r.entre(9, 14)) {
      lado = -lado as -1 | 1;
      const [s, dura] = [t.de + d, r.entre(1.3, 1.7)];
      const p: Perigo = { tipo: 'bloco', s, u: lado * r.entre(6.5, 7.3), lado, gatilho: aviso(dura), dura, tamanho: r.entre(1.1, 1.7), altura: r.entre(0.7, 1), giro: r.entre(-0.8, 0.8) };
      if ((t.rua.quem === 'ray' && d < 60) || noCruzamento(d, t, 1.5) || ocupados.some(o => Math.abs(o.s - s) < (o.tipo === 'poste' ? 2 : folgaDe(o)) && !(o.tipo === 'bloco' && Math.abs(o.u - p.u) > 3))) continue;
      perigos.push(p);
    }
  }
}

export function caixasDoCarro(p: { s: number; u: number; giro: number; modelo: ModeloDeCarro }, y = 0): Caixa[] {
  const m = MEDIDAS[p.modelo];
  const baixa: Caixa = { s: p.s, u: p.u, hs: m.hs, hu: m.hu, giro: p.giro, y0: y, y1: y + m.capo };
  if (m.teto <= m.capo) return [baixa];
  const [de, ate] = m.cabine;
  const meio = (de + ate) / 2;
  return [
    baixa,
    { s: p.s + Math.cos(p.giro) * meio, u: p.u + Math.sin(p.giro) * meio, hs: (ate - de) / 2, hu: m.hu * 0.86, giro: p.giro, y0: y, y1: y + m.teto },
  ];
}

/**
 * O carro preto que a torre joga para o alto: cai no lado fechado, com um corpo de vão entre os
 * dois: encostado, ele faria um bolsão sem saída para quem vem por aquela calçada.
 */
export const carroDaTorre = (p: Perigo) => ({ s: p.s - TORRE.hs - 2.5, u: -p.lado * 1.2, giro: Math.PI / 2 + 0.2 * p.lado, modelo: 'esporte' as const });

/** O que o perigo ocupa depois de assentado. A racha, o vidro, a rosquinha e o prédio têm regra própria. */
export function caixasDe(p: Perigo): Caixa[] {
  switch (p.tipo) {
    case 'carro':
    case 'cruza':
    case 'voador':
      return caixasDoCarro(p).map(c => ({ ...c, raspa: p.raspa }));
    case 'bloco':
      return [{ s: p.s, u: p.u, hs: p.tamanho * 0.36, hu: p.tamanho / 2, giro: p.giro, y0: 0, y1: p.altura, raspa: p.raspa }];
    case 'poste': {
      const meio = p.lado * (POSTE.u - POSTE.altura / 2);
      return [{ s: p.s, u: meio, hs: 0.17, hu: POSTE.altura / 2, giro: 0, y0: 0, y1: 0.36 }];
    }
    case 'viga':
      return [{ s: p.s, u: 0, hs: 0.17, hu: PAREDE, giro: 0, y0: 0.98, y1: 1.32 }];
    case 'torre':
      return [
        { s: p.s, u: (-p.lado * VAO) / 2, hs: TORRE.hs, hu: PAREDE - VAO / 2, giro: 0, y0: 0, y1: TORRE.alta },
        ...caixasDoCarro(carroDaTorre(p)),
      ];
    case 'onibus':
      return [{ s: p.s, u: p.u, hs: ONIBUS.hs / 2, hu: ONIBUS.altura / 2, giro: p.lado * 0.34, y0: 0, y1: 2.6 }];
    default:
      return [];
  }
}
