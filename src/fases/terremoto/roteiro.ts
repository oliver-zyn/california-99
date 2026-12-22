import { Sorteio } from '../../motor/sorteio';
import { FENDA, MEIO_FIO, PAREDE, TRECHOS } from './trajeto';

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

interface Comum {
  /** Onde o perigo fica quando se assenta. */
  s: number;
  u: number;
  /** 1 vem da direita (ou é do lado direito), -1 da esquerda. Na passarela, é o lado que fica livre. */
  lado: -1 | 1;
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
    | { tipo: 'passarela' }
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
export const SEM_COMANDO = 20;
const aviso = (dura: number, folga = REACAO) => DISPARADA * (dura + folga);

/** Rosquinha: raio do meio do tubo, raio do tubo e altura do centro do furo. */
export const ROSCA = { raio: 2.35, tubo: 0.98, furo: 1.37 };
/** Comprimento do poste até a lâmpada e recuo dele em relação ao meio-fio. */
export const POSTE = { altura: 9.2, u: MEIO_FIO + 0.75 };
/** Largura livre do lado em que a passarela não fecha a rua. */
export const VAO = 6.4;
export const ONIBUS = { hs: 5.9, hu: 1.28, altura: 3.05 };

export interface Percurso {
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

  // MILO: a cidade começa a cair.
  let l = lado();
  carro(milo(30, 2), l * r.entre(1.6, 3), r.entre(-0.4, 0.4));
  bloco(milo(47, 2), r.entre(-2.4, 2.4));
  poste(milo(64, 2));
  l = lado();
  perigos.push({ tipo: 'passarela', s: milo(92), u: 0, lado: l, gatilho: aviso(2.6), dura: 2.6 });
  perigos.push({ tipo: 'rosca', s: milo(118), u: 0, lado: lado(), gatilho: 34, dura: 0 });
  bloco(milo(139, 1), r.entre(-3, -0.8));
  bloco(milo(141, 1), r.entre(1.8, 3.6));
  l = lado();
  carro(milo(160), l * 3.2, r.entre(-0.3, 0.3));

  // RAY: o ônibus vem por trás e tomba.
  l = lado();
  perigos.push({ tipo: 'onibus', s: ray(50), u: l * 4.6, lado: l, gatilho: 62, dura: 5.6 });
  cruza(ray(84));
  viga(ray(103, 1));
  l = lado();
  perigos.push({ tipo: 'vidro', s: ray(110), ate: ray(141), u: l * 5.6, lado: l, gatilho: aviso(1), dura: 1 });
  poste(ray(131, 2), l);

  // BUCK: o chão começa a abrir.
  racha(buck(24, 1), r.entre(2.2, 2.6));
  bloco(buck(45, 1), r.entre(-3.4, -1.4));
  bloco(buck(47, 1), r.entre(1.2, 3.4));
  cruza(buck(70));
  viga(buck(90, 1));
  racha(buck(110, 1), r.entre(2.6, 3));
  poste(buck(131, 1));

  // DUTCH: o prédio cai atrás dele e a rua acaba.
  perigos.push({ tipo: 'predio', s: dutch(11), u: 0, lado: lado(), gatilho: 14, dura: 0 });
  cruza(dutch(60));
  poste(dutch(80, 1));
  racha(dutch(100, 1), r.entre(2.8, 3.2));
  bloco(dutch(117, 1), r.entre(-2.5, 2.5));
  voador(dutch(134));
  racha(dutch(154, 1), r.entre(2.8, 3.3));

  estacionar(perigos, r);
  perigos.sort((a, b) => a.s - b.s);

  const estrelas = [
    { s: milo(55), u: r.entre(-3.5, 3.5), y: 1 },
    { s: milo(118), u: 0, y: ROSCA.furo + 1.4 },
    { s: ray(94), u: r.entre(-3.5, 3.5), y: 1 },
    { s: perigos.filter(p => p.tipo === 'racha')[1]!.s, u: r.entre(-2.5, 2.5), y: 2 },
    { s: dutch(90), u: r.entre(-3, 3), y: 1 },
    { s: dutch(126), u: r.entre(-3, 3), y: 1 },
  ];
  return { perigos, estrelas };
}

/** Carros parados no meio-fio onde nada mais acontece. */
function estacionar(perigos: Perigo[], r: Sorteio): void {
  const ocupados = perigos.filter(p => p.tipo !== 'carro' || Math.abs(p.u) < 4);
  for (const t of TRECHOS) {
    for (const lado of [-1, 1] as const) {
      for (let s = t.de + 9; s < Math.min(t.ate, FENDA - 14) - 9; s += r.entre(6.4, 9)) {
        const noCruzamento = t.rua.cruzamentos.some(c => Math.abs(t.de + c - s) < PAREDE + 4);
        const perto = ocupados.some(p => {
          const folga = p.tipo === 'onibus' ? 13 : p.tipo === 'passarela' || p.tipo === 'predio' ? 8 : p.tipo === 'racha' ? 5.5 : 4.6;
          return p.tipo !== 'vidro' && Math.abs(p.s - s) < folga;
        });
        // A primeira reta de RAY fica livre: a câmera corre na frente dele e o ônibus vem atrás.
        const doOnibus = t.rua.quem === 'ray' && s < t.de + 66;
        const chance = r.chance(0.62);
        const modelo = r.escolher(MODELOS);
        const cor = r.valor();
        const [torto, vaga] = [r.entre(-0.09, 0.09), r.entre(-0.12, 0.12)];
        if (noCruzamento || perto || doOnibus || !chance) continue;
        perigos.push({ tipo: 'carro', s, u: lado * (MEIO_FIO - 1.12) + vaga, lado, gatilho: 0, dura: 0, modelo, giro: (lado > 0 ? 0 : Math.PI) + torto, cor });
      }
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

/** O que o perigo ocupa depois de assentado. A racha, o vidro, a rosquinha e o prédio têm regra própria. */
export function caixasDe(p: Perigo): Caixa[] {
  switch (p.tipo) {
    case 'carro':
    case 'cruza':
    case 'voador':
      return caixasDoCarro(p);
    case 'bloco':
      return [{ s: p.s, u: p.u, hs: p.tamanho * 0.36, hu: p.tamanho / 2, giro: p.giro, y0: 0, y1: p.altura }];
    case 'poste': {
      const meio = p.lado * (POSTE.u - POSTE.altura / 2);
      return [{ s: p.s, u: meio, hs: 0.17, hu: POSTE.altura / 2, giro: 0, y0: 0, y1: 0.36 }];
    }
    case 'viga':
      return [{ s: p.s, u: 0, hs: 0.17, hu: PAREDE, giro: 0, y0: 0.98, y1: 1.32 }];
    case 'passarela':
      return [{ s: p.s, u: (-p.lado * VAO) / 2, hs: 1.9, hu: PAREDE - VAO / 2, giro: 0, y0: 0, y1: 4 }];
    case 'onibus':
      return [{ s: p.s, u: p.u, hs: ONIBUS.hs, hu: ONIBUS.altura / 2, giro: p.lado * 0.42, y0: 0, y1: 2.55 }];
    default:
      return [];
  }
}
