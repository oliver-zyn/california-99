import { Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { CENAS, MAQUINA, NAVE_MAE, SALTO } from './cenas';
import { type Solido, Solidos } from './solidos';
import { CEU, CIDADE, FIM, type Trajeto } from './trajeto';
import { SOBRA, type Vao } from './voo';

export type Estilo =
  | 'vidro'
  | 'faixas'
  | 'furos'
  | 'persianas'
  | 'rosa'
  | 'verde'
  | 'marrom'
  | 'branca'
  | 'pilares'
  | 'noite'
  | 'preto'
  | 'liso';

export interface Predio {
  s: number;
  /** Centro, em metros para a esquerda do trajeto. */
  u: number;
  largura: number;
  fundo: number;
  altura: number;
  forma: 'caixa' | 'degraus' | 'redondo' | 'chanfrado' | 'inclinado';
  estilo: Estilo;
  /** Giro extra em relação ao trajeto. */
  giro: number;
  /** Fila de trás: menos detalhe e sem colisão. */
  longe: boolean;
  sorte: number;
}

/** `y` são altitudes no mundo; `giro` soma ao rumo do trajeto. */
export type Estrutura =
  | { tipo: 'guindaste'; s: number; lado: 1 | -1; u: number; y: number; alcance: number; giro: number; carga: number; cor: 'verde' | 'laranja' }
  | { tipo: 'passarela'; s: number; y: number; giro: number; arco: boolean }
  | { tipo: 'tubo'; s: number; y: number; desnivel: number; giro: number; raio: number }
  | { tipo: 'trelica'; s: number; y: number; giro: number }
  | { tipo: 'andaime'; s: number; torres: readonly number[]; vigas: readonly number[] }
  | { tipo: 'torre'; s: number; u: number; raio: number; altura: number }
  | { tipo: 'fenda'; s: number; u: number; abertura: number; fundo: number; altura: number }
  | { tipo: 'colunata'; s: number; y: number; abertura: number; coluna: number; fundo: number; alto: number };

export type Voador =
  | { tipo: 'balao'; s: number; u: number; v: number; raio: number; cor: number; sorte: number }
  | { tipo: 'dirigivel'; s: number; u: number; v: number; giro: number; tamanho: number }
  | { tipo: 'disco'; s: number; u: number; v: number; raio: number; sorte: number };

/** Ponto por onde o piloto passa. */
export interface Passagem {
  s: number;
  u: number;
  v: number;
  /** 1 ou -1: só cabe de lado. */
  tombo: 0 | 1 | -1;
}

/** Meias-medidas do dirigível de tamanho 1: comprimento e grossura. */
export const DIRIGIVEL = { meio: 30, raio: 7.6 };
/** Quanto o disco voador sobe, em relação ao raio. */
export const DISCO_ALTO = 0.36;
/** Número de balões diferentes. */
export const CORES_DE_BALAO = 5;

export interface Percurso {
  predios: Predio[];
  estruturas: Estrutura[];
  voadores: Voador[];
  passagens: Passagem[];
  estrelas: { s: number; u: number; v: number }[];
  solidos: Solidos;
}

const ESTILOS: readonly Estilo[] = ['vidro', 'furos', 'marrom', 'verde', 'faixas', 'rosa', 'pilares', 'noite', 'branca', 'preto', 'persianas', 'vidro', 'pilares', 'preto'];

export function sortearPercurso(t: Trajeto, semente: number): Percurso {
  const s = new Sorteio(semente * 53 + 11);
  const solidos = new Solidos();
  const passagens: Passagem[] = [{ s: 0, u: 0, v: 0, tombo: 0 }];
  const estruturas: Estrutura[] = [];
  const lado = (): 1 | -1 => (s.chance(0.5) ? 1 : -1);
  const passar = (onde: number, u: number, v: number, tombo: Passagem['tombo'] = 0) => passagens.push({ s: onde, u, v, tombo });
  // Cada obstáculo da cidade, na ordem em que o clipe os mostra, e por onde se passa.
  // O do salto de RAY: alto demais para bater, com a lança na frente da torre branca.
  estruturas.push({ tipo: 'guindaste', s: 64, lado: 1, u: 23, y: t.altura(64) + 29, alcance: 62, giro: -0.12, carga: 4, cor: 'verde' });
  {
    const l = lado();
    const v = s.entre(5.5, 8);
    estruturas.push({ tipo: 'guindaste', s: 158, lado: l, u: l * 21, y: t.altura(158) + v, alcance: 52, giro: s.entre(-0.25, 0.25), carga: s.entre(9, 15), cor: 'verde' });
    // Do lado oposto ao da carga pendurada.
    passar(158, -l * s.entre(1, 5), v - s.entre(8, 9.5));
  }
  {
    const alto = s.chance(0.5);
    const [y1, y2] = alto ? [-9, 12] : [9, -11];
    estruturas.push({ tipo: 'trelica', s: 218, y: t.altura(218) + y1, giro: s.entre(-0.35, 0.35) });
    estruturas.push({ tipo: 'trelica', s: 262, y: t.altura(262) + y2, giro: s.entre(-0.4, 0.4) });
    passar(218, s.entre(-8, 8), alto ? 1 : -1.5);
    passar(262, s.entre(-8, 8), alto ? 1.5 : -0.5);
  }
  {
    const porCima = s.chance(0.5);
    estruturas.push({ tipo: 'trelica', s: 346, y: t.altura(346) + (porCima ? -9 : 10), giro: s.entre(-0.3, 0.3) });
    passar(346, s.entre(-7, 7), porCima ? 1.5 : -1);
  }
  {
    const l = lado();
    const v = s.entre(5.5, 8);
    estruturas.push({ tipo: 'guindaste', s: 424, lado: l, u: l * 22, y: t.altura(424) + v, alcance: 50, giro: s.entre(-0.2, 0.2), carga: s.entre(9, 15), cor: 'laranja' });
    passar(424, -l * s.entre(1, 5), v - s.entre(8, 9.5));
  }
  {
    const meio = s.entre(-7, 7);
    const v = s.entre(-3, 3);
    const y = t.altura(500) + v;
    estruturas.push({ tipo: 'andaime', s: 500, torres: [meio - 10.5, meio + 10.5], vigas: [y - 9.5, y + 9.5] });
    passar(500, meio, v);
  }
  {
    const porBaixo = s.chance(0.5);
    const v = porBaixo ? 7 : -8;
    estruturas.push({ tipo: 'passarela', s: 564, y: t.altura(564) + v, giro: s.entre(-0.3, 0.3), arco: true });
    passar(564, s.entre(-5, 5), porBaixo ? -7.5 : 3.5);
    estruturas.push({ tipo: 'passarela', s: 620, y: t.altura(620) - v * 0.9, giro: s.entre(-0.3, 0.3), arco: false });
    passar(620, s.entre(-9, 9), porBaixo ? 4 : -5);
  }
  {
    const u = lado() * s.entre(5, 12);
    estruturas.push({ tipo: 'fenda', s: 698, u, abertura: 4.6, fundo: 20, altura: 190 });
    const tombo = u > 0 ? 1 : -1;
    passar(674, u, 0, tombo);
    passar(722, u, 0, tombo);
  }
  {
    const l = lado();
    estruturas.push({ tipo: 'torre', s: 774, u: l * 9, raio: 10, altura: 175 });
    passar(774, -l * 11, s.entre(-5, 6));
  }
  {
    const porBaixo = s.chance(0.5);
    const v = porBaixo ? 8 : -9;
    estruturas.push({ tipo: 'passarela', s: 860, y: t.altura(860) + v, giro: s.entre(-0.25, 0.25), arco: true });
    passar(860, s.entre(-5, 5), porBaixo ? -7 : 3);
    estruturas.push({ tipo: 'tubo', s: 940, y: t.altura(940) + (porBaixo ? -12 : 13), desnivel: 5, giro: s.entre(-0.35, 0.35), raio: 4.2 });
    passar(940, s.entre(-6, 6), porBaixo ? 2 : -2);
  }
  {
    const l = lado();
    estruturas.push({ tipo: 'tubo', s: 1014, y: t.altura(1014) - 1, desnivel: l * 15, giro: s.entre(-0.3, 0.3), raio: 4.2 });
    // Do lado baixo do tubo, por cima dele.
    passar(1014, -l * 13, 5.5);
  }
  {
    const [abertura, coluna] = [4.6, 4.2];
    const vao = s.inteiro(-1, 1);
    const u = vao * (abertura + coluna);
    estruturas.push({ tipo: 'colunata', s: 1090, y: t.altura(1090), abertura, coluna, fundo: 13, alto: 17 });
    const tombo = vao === 0 ? lado() : vao > 0 ? 1 : -1;
    passar(1068, u, 0, tombo);
    passar(1110, u, 0, tombo);
  }
  {
    const l = lado();
    const v = s.entre(5.5, 8);
    estruturas.push({ tipo: 'guindaste', s: 1168, lado: l, u: l * 21, y: t.altura(1168) + v, alcance: 52, giro: s.entre(-0.2, 0.2), carga: s.entre(9, 15), cor: 'verde' });
    passar(1168, -l * s.entre(1, 5), v - s.entre(8, 9.5));
    const porCima = s.chance(0.5);
    estruturas.push({ tipo: 'trelica', s: 1238, y: t.altura(1238) + (porCima ? -9 : 10), giro: s.entre(-0.3, 0.3) });
    passar(1238, s.entre(-7, 7), porCima ? 1.5 : -1);
  }
  {
    const meio = s.entre(-9, 9);
    const v = s.entre(-5, 5);
    const y = t.altura(1312) + v;
    estruturas.push({ tipo: 'andaime', s: 1312, torres: [meio - 9.5, meio + 9.5], vigas: [y - 9, y + 9] });
    passar(1312, meio, v);
  }
  {
    const l = lado();
    estruturas.push({ tipo: 'torre', s: 1372, u: l * 10, raio: 9, altura: 150 });
    passar(1372, -l * 9, s.entre(-3, 6));
  }
  {
    estruturas.push({ tipo: 'passarela', s: 1436, y: t.altura(1436) + 10, giro: s.entre(-0.15, 0.15), arco: true });
    passar(1436, s.entre(-4, 4), -4.5);
  }
  passar(1492, 0, 1);

  // No céu, o caminho serpenteia e os voadores nascem em volta dele.
  const onda = s.entre(0, 6);
  for (let k = CEU + 40; k < FIM + 60; k += 45) {
    const solto = degrau(CEU, CEU + 120, k) * (1 - degrau(FIM - 260, FIM - 170, k));
    passar(k, Math.sin(k / 105 + onda) * 21 * solto, Math.sin(k / 77 + onda * 2) * 11 * solto);
  }

  for (const e of estruturas) colidir(e, t, solidos);
  const predios = levantarPredios(t, s, solidos);
  const voadores = soltarVoadores(s, passagens);
  for (const o of voadores) {
    // Balão e disco balançam: a fase confere a posição deles na hora. O dirigível fica parado.
    if (o.tipo !== 'dirigivel') continue;
    const c = t.ponto(o.s, o.u, o.v, new Vector3());
    const rumo = t.rumo(o.s) + o.giro;
    const longe = new Vector3(Math.sin(rumo), 0, Math.cos(rumo)).multiplyScalar((DIRIGIVEL.meio - DIRIGIVEL.raio) * o.tamanho);
    solidos.por({ forma: 'viga', a: c.clone().sub(longe), b: c.clone().add(longe), raio: DIRIGIVEL.raio * o.tamanho }, o.s, DIRIGIVEL.meio * o.tamanho + 12);
  }

  const estrelas = [190, 590, 698, 1050, 1342, 1720].map((k, i) => {
    const { u, v } = rota(passagens, k);
    // A quinta e a sexta pedem um desvio.
    const desvio = i > 3 ? 6 : 0;
    return { s: k, u: u > 0 ? u - desvio : u + desvio, v: v + desvio * 0.3 };
  });
  return { predios, estruturas, voadores, passagens, estrelas, solidos };
}

/** Lugar do caminho livre em `s`, com curva suave entre uma passagem e outra. */
export function rota(passagens: readonly Passagem[], s: number): { u: number; v: number; tombo: Passagem['tombo'] } {
  let i = 0;
  while (i + 2 < passagens.length && passagens[i + 1]!.s < s) i++;
  const [a, b] = [passagens[i]!, passagens[i + 1]!];
  const k = degrau(a.s, b.s, s);
  const tombo = a.tombo && b.tombo ? a.tombo : 0;
  return { u: misturar(a.u, b.u, k), v: misturar(a.v, b.v, k), tombo };
}

/** Meio da nave-mãe: por baixo do caminho, com a cúpula fora do alcance de quem passa. */
export function naveMae(passagens: readonly Passagem[]): { u: number; v: number } {
  const { u, v } = rota(passagens, NAVE_MAE);
  return { u: u * 0.4, v: v - 22 };
}

/** Quanto dá para sair do caminho onde uma cinemática começa: dali o voo segue sozinho sem nada no alcance. */
const VAO_NA_CENA = { largura: 12, folga: 2 };

/** O vão em `s`: o corredor inteiro e, nas cinemáticas, só a volta do caminho. Fecha e abre aos poucos. */
export function vaoEm(t: Trajeto, passagens: readonly Passagem[], s: number, alvo: Vao): Vao {
  const [largura, folga] = [t.largura(s), t.folga(s)];
  Object.assign(alvo, { u: 0, v: 0, largura, folga });
  for (const c of CENAS) {
    const k = degrau(c.s0 - 110, c.s0, s) * (1 - degrau(c.s1, c.s1 + 15, s));
    if (!k) continue;
    const caminho = rota(passagens, s);
    alvo.u = caminho.u * k;
    alvo.v = caminho.v * k;
    alvo.largura = misturar(largura, VAO_NA_CENA.largura, k);
    alvo.folga = misturar(folga, VAO_NA_CENA.folga, k);
  }
  return alvo;
}

const p1 = new Vector3();
const p2 = new Vector3();

/** Sólidos de cada estrutura, nas mesmas medidas do desenho em `estruturas.ts`. */
function colidir(e: Estrutura, t: Trajeto, solidos: Solidos): void {
  const rumo = t.rumo(e.s);
  const caixa = (u: number, y: number, mx: number, my: number, mz: number, giro = 0, alcance = 45) => {
    t.ponto(e.s, u, 0, p1);
    solidos.por({ forma: 'caixa', x: p1.x, y, z: p1.z, mx, my, mz, giro: rumo + giro }, e.s, alcance);
  };
  switch (e.tipo) {
    case 'guindaste': {
      const { mastro, lanca, contra, carga } = medidasDoGuindaste(e);
      caixa(e.u, mastro.topo / 2, mastro.meio, mastro.topo / 2, mastro.meio, e.giro);
      const base = t.ponto(e.s, e.u, 0, new Vector3()).setY(e.y);
      const [dx, dz] = [Math.cos(rumo + e.giro) * -e.lado, -Math.sin(rumo + e.giro) * -e.lado];
      const em = (d: number, y = 0) => new Vector3(base.x + dx * d, base.y + y, base.z + dz * d);
      solidos.por({ forma: 'viga', a: em(-contra), b: em(e.alcance), raio: lanca }, e.s, 45);
      const c = em(e.carga, -carga.cabo - carga.alto / 2);
      solidos.por({ forma: 'caixa', x: c.x, y: c.y, z: c.z, mx: carga.largo / 2, my: carga.alto / 2, mz: carga.largo / 2, giro: rumo + e.giro }, e.s, 45);
      break;
    }
    case 'passarela':
      caixa(0, e.y, MEIO_VAO, 2.6, 3.2, e.giro);
      if (e.arco) {
        const giro = rumo + e.giro;
        t.ponto(e.s, 0, 0, p1);
        for (const b of [-2.8, 2.8]) {
          const em = ([a, y]: readonly [number, number]) => new Vector3(p1.x + Math.cos(giro) * a + Math.sin(giro) * b, e.y + y, p1.z - Math.sin(giro) * a + Math.cos(giro) * b);
          PONTOS_DO_ARCO.slice(1).forEach((q, i) => solidos.por({ forma: 'viga', a: em(PONTOS_DO_ARCO[i]!), b: em(q), raio: 0.4 }, e.s, 45));
        }
      }
      break;
    case 'trelica':
      caixa(0, e.y, MEIO_VAO, 1.7, 1.5, e.giro);
      break;
    case 'tubo': {
      const [a, b] = pontasDoTubo(e, t);
      solidos.por({ forma: 'viga', a, b, raio: e.raio }, e.s, 45);
      break;
    }
    case 'andaime': {
      const alto = topoDoAndaime(e) / 2;
      for (const u of e.torres) caixa(u, alto, 1.25, alto, 1.25);
      const [t1, t2] = e.torres.map(u => t.ponto(e.s, u, 0, new Vector3())) as [Vector3, Vector3];
      const viga = Math.max(...e.vigas);
      for (const [a, b] of [[t1, t2], [t2, t1]] as const) solidos.por({ forma: 'viga', a: a.clone().setY(alto * 2), b: b.clone().setY(viga), raio: 0.12 }, e.s, 45);
      for (const y of e.vigas) caixa(0, y, MEIO_VAO, 1, 1);
      break;
    }
    case 'torre':
      t.ponto(e.s, e.u, 0, p1);
      solidos.por({ forma: 'cilindro', x: p1.x, z: p1.z, y0: 0, y1: e.altura, raio: e.raio }, e.s, 30);
      break;
    case 'fenda':
      for (const l of [1, -1]) {
        const [de, ate] = [e.u + (l * e.abertura) / 2, l * 46];
        caixa((de + ate) / 2, e.altura / 2, Math.abs(ate - de) / 2, e.altura / 2, e.fundo / 2);
      }
      break;
    case 'colunata': {
      const { pilares, base, teto } = medidasDaColunata(e);
      for (const u of pilares) caixa(u, e.y, e.coluna / 2, e.alto, e.fundo / 2);
      caixa(0, base / 2, LARGURA_DA_COLUNATA / 2, base / 2, e.fundo / 2 + 1.5);
      caixa(0, teto + 30, LARGURA_DA_COLUNATA / 2, 30, e.fundo / 2 + 1.5);
      for (const l of [1, -1]) caixa(l * 40, 90, 40 - LARGURA_DA_COLUNATA / 2 + 6, 90, e.fundo / 2 - 1);
      break;
    }
  }
}

/** Metade do que uma passarela ou viga atravessa: entra nos prédios dos dois lados. */
export const MEIO_VAO = 41;
export const LARGURA_DA_COLUNATA = 53;

export const topoDoAndaime = (e: Extract<Estrutura, { tipo: 'andaime' }>) => Math.max(...e.vigas) + 16;

const VAOS_DO_ARCO = 14;
/** Arco por baixo da passarela: metros a partir do meio e altura em relação ao piso. */
export const PONTOS_DO_ARCO: readonly (readonly [a: number, y: number])[] = Array.from({ length: VAOS_DO_ARCO + 1 }, (_, i) => {
  const k = (i / VAOS_DO_ARCO) * 2 - 1;
  return [k * MEIO_VAO, -2.4 - 5.98 * k * k] as const;
});

/** Um andar do volume do prédio: de `y0` a `y1`, com as meias-medidas e o quanto saiu do centro. */
export interface Corpo {
  y0: number;
  y1: number;
  mx: number;
  mz: number;
  /** Deslocamento para longe do corredor. */
  dx: number;
  chanfro: number;
}

/** Quanto a parede do prédio `inclinado` encolhe e recua até o alto. */
export const INCLINADO = { meio: 0.4, encolhe: 0.72, recua: 0.22 };

/** Volumes de cada forma, os mesmos no desenho e na batida: nada de parede invisível onde o prédio afina. */
export function corposDo({ forma, altura, largura, fundo, sorte }: Pick<Predio, 'forma' | 'altura' | 'largura' | 'fundo' | 'sorte'>): Corpo[] {
  const s = new Sorteio(Math.floor(sorte * 1e6) + 77);
  const [mx, mz] = [fundo / 2, largura / 2];
  const corpo = (y0: number, y1: number, k = 1, chanfro = 0): Corpo => ({ y0, y1, mx: mx * k, mz: mz * k, dx: 0, chanfro });
  switch (forma) {
    case 'caixa': {
      const casa = Math.min(7, altura * 0.08);
      return [corpo(0, altura - casa + 1.4), corpo(altura - casa + 1.4, altura, 0.86)];
    }
    case 'degraus': {
      const cortes = [0, s.entre(0.42, 0.6), s.entre(0.74, 0.86), 1];
      let [ax, az] = [mx, mz];
      return [0, 1, 2].map(i => {
        const andar = { y0: cortes[i]! * altura, y1: cortes[i + 1]! * altura, mx: ax, mz: az, dx: 0, chanfro: 0 };
        ax *= s.entre(0.66, 0.84);
        az *= s.entre(0.66, 0.84);
        return andar;
      });
    }
    case 'chanfrado':
      return [corpo(0, altura, 1, Math.min(mx, mz) * s.entre(0.28, 0.5))];
    case 'redondo':
      return [corpo(0, altura * 0.93 + 1.5), corpo(altura * 0.93 + 1.5, altura, 0.84)];
    case 'inclinado': {
      const { meio, encolhe, recua } = INCLINADO;
      const fatias = 8;
      return [
        corpo(0, altura * meio),
        ...Array.from({ length: fatias }, (_, i) => {
          // Cada fatia usa a medida do próprio meio: erra no máximo meia fatia.
          const k = (i + 0.5) / fatias;
          const y = (j: number) => altura * misturar(meio, 1, j / fatias);
          return { ...corpo(y(i), y(i + 1), misturar(1, encolhe, k)), dx: mx * recua * k };
        }),
      ];
    }
  }
}

export function medidasDoGuindaste(e: Extract<Estrutura, { tipo: 'guindaste' }>) {
  return { mastro: { meio: 1.5, topo: e.y + 13 }, lanca: 1.25, contra: 17, carga: { cabo: 6.5, alto: 2.4, largo: 2.6 } };
}

export function medidasDaColunata(e: Extract<Estrutura, { tipo: 'colunata' }>) {
  const passo = e.abertura + e.coluna;
  // O vão do meio fica em u = 0: os pilares caem nos meios-passos.
  const pilares = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map(k => k * passo);
  return { pilares, base: e.y - e.alto, teto: e.y + e.alto };
}

export function pontasDoTubo(e: Extract<Estrutura, { tipo: 'tubo' }>, t: Trajeto): [Vector3, Vector3] {
  const rumo = t.rumo(e.s) + e.giro;
  t.ponto(e.s, 0, 0, p2);
  const ponta = (l: number) => new Vector3(p2.x + Math.cos(rumo) * l * MEIO_VAO, e.y + l * e.desnivel, p2.z - Math.sin(rumo) * l * MEIO_VAO);
  return [ponta(-1), ponta(1)];
}

interface Marco {
  s: number;
  lado: 1 | -1;
  largura: number;
  fundo: number;
  altura: number;
  forma: Predio['forma'];
  estilo: Estilo;
}

/** Prédios que o clipe mostra de perto, sempre no mesmo trecho. */
const MARCOS: readonly Marco[] = [
  { s: 142, lado: -1, largura: 38, fundo: 38, altura: 205, forma: 'redondo', estilo: 'branca' },
  { s: 150, lado: 1, largura: 58, fundo: 34, altura: 132, forma: 'chanfrado', estilo: 'faixas' },
  { s: 345, lado: -1, largura: 72, fundo: 36, altura: 150, forma: 'inclinado', estilo: 'faixas' },
  { s: 372, lado: 1, largura: 44, fundo: 34, altura: 118, forma: 'degraus', estilo: 'marrom' },
  { s: 790, lado: -1, largura: 30, fundo: 30, altura: 150, forma: 'redondo', estilo: 'persianas' },
  { s: 826, lado: -1, largura: 30, fundo: 30, altura: 172, forma: 'redondo', estilo: 'persianas' },
  { s: 862, lado: -1, largura: 30, fundo: 30, altura: 138, forma: 'redondo', estilo: 'persianas' },
  { s: 806, lado: 1, largura: 32, fundo: 32, altura: 164, forma: 'redondo', estilo: 'persianas' },
  { s: 850, lado: 1, largura: 46, fundo: 32, altura: 96, forma: 'chanfrado', estilo: 'furos' },
  { s: 1165, lado: 1, largura: 44, fundo: 30, altura: 170, forma: 'caixa', estilo: 'vidro' },
  { s: 1170, lado: -1, largura: 48, fundo: 30, altura: 190, forma: 'degraus', estilo: 'furos' },
  { s: 1452, lado: 1, largura: 40, fundo: 40, altura: 150, forma: 'redondo', estilo: 'persianas' },
];

function levantarPredios(t: Trajeto, s: Sorteio, solidos: Solidos): Predio[] {
  const predios: Predio[] = [];
  for (const lado of [1, -1] as const) {
    const marcos = MARCOS.filter(m => m.lado === lado);
    let ultimo: Estilo = 'liso';
    let penultimo: Estilo = 'liso';
    let k = CIDADE - 8;
    while (k < 2180) {
      const noCeu = degrau(CEU - 20, CEU + 260, k);
      let largura = s.entre(24, 46);
      let fundo = s.entre(24, 38);
      let forma: Predio['forma'] = s.escolher(['caixa', 'caixa', 'degraus', 'degraus', 'chanfrado', 'redondo', 'inclinado'] as const);
      // Nem igual ao marco que vem logo depois.
      const seguinte = marcos.find(m => m.s > k && m.s < k + 130)?.estilo;
      let estilo = s.escolher(ESTILOS.filter(e => e !== ultimo && e !== penultimo && e !== seguinte));
      let altura = s.chance(0.22) ? s.entre(48, 74) : s.entre(98, 235);
      const marco = marcos.find(m => m.s > k && m.s - m.largura / 2 - 14 < k + largura);
      let centro = 0;
      if (marco) {
        ({ largura, fundo, altura, forma, estilo } = marco);
        centro = marco.s;
        marcos.splice(marcos.indexOf(marco), 1);
      }
      if (forma === 'redondo') fundo = largura = Math.min(largura, 38);
      const curva = t.curva(centro || k + largura / 2) * lado;
      const recuo = t.largura(k) * (1 - noCeu) + 27 * noCeu + 3.5 + s.entre(0, 5);
      const u = recuo + fundo / 2;
      // Do lado de dentro da curva o fundo do prédio aperta; do de fora, a frente.
      const cabe = Math.max(0.35, 1 - curva * (curva > 0 ? recuo + fundo : recuo));
      const ocupa = largura / cabe;
      if (!centro) centro = k + ocupa / 2;
      if (noCeu > 0) altura = Math.min(altura, t.altura(centro) - 12) * s.entre(0.72, 1) * (1 - 0.35 * degrau(1900, 2180, centro));
      const predio: Predio = { s: centro, u: lado * u, largura, fundo, altura, forma, estilo, giro: 0, longe: false, sorte: s.valor() };
      predios.push(predio);
      t.ponto(centro, predio.u, 0, p1);
      const giro = t.rumo(centro);
      for (const { y0, y1, mx, mz, dx, chanfro } of corposDo(predio)) {
        const [x, z] = [p1.x + Math.cos(giro) * dx * lado, p1.z - Math.sin(giro) * dx * lado];
        const solido: Solido =
          forma === 'redondo'
            ? { forma: 'cilindro', x, z, y0, y1, raio: mz }
            : { forma: 'caixa', x, y: (y0 + y1) / 2, z, mx, my: (y1 - y0) / 2, mz, giro, chanfro };
        solidos.por(solido, centro, ocupa / 2 + 16);
      }
      [penultimo, ultimo] = [ultimo, estilo];
      k = Math.max(k + 8, centro + ocupa / 2 + s.entre(3, 9) / cabe);
    }
    let vizinho: Estilo = 'liso';
    const diferente = () => (vizinho = s.escolher(ESTILOS.filter(e => e !== vizinho)));
    // Filas de trás: fecham o horizonte entre um prédio e outro.
    for (const [longe, passo, alto] of [[100, 52, 1.12], [190, 74, 1.3], [320, 110, 1.45]] as const) {
      for (let j = -140; j < 2260; j += passo * s.entre(0.8, 1.35)) {
        const u = longe + s.entre(-14, 22);
        if (1 - t.curva(j) * lado * u < 0.3) continue;
        const altura = Math.min(s.entre(70, 200) * alto * (1 - 0.45 * degrau(CEU + 200, 2180, j)), j < 60 ? 150 : 400);
        const largura = s.entre(26, 50);
        predios.push({
          s: j, u: lado * u, largura, fundo: s.entre(26, 44), altura,
          forma: s.escolher(['caixa', 'degraus', 'redondo', 'caixa', 'chanfrado'] as const),
          estilo: diferente(), giro: s.entre(-0.5, 0.5), longe: true, sorte: s.valor(),
        });
      }
    }
  }
  // Telhados por baixo do voo, depois que o corredor abre para o céu.
  let telhado: Estilo = 'liso';
  for (let j = CEU + 70; j < 2120; j += s.entre(30, 44)) {
    const altura = limitar(t.altura(j) - 62 - s.entre(0, 50), 30, 118);
    predios.push({
      s: j, u: s.entre(-16, 16), largura: s.entre(20, 32), fundo: s.entre(20, 34), altura,
      forma: s.escolher(['caixa', 'degraus', 'chanfrado'] as const), estilo: (telhado = s.escolher(ESTILOS.filter(e => e !== telhado))), giro: s.entre(-0.4, 0.4), longe: true, sorte: s.valor(),
    });
  }
  return predios;
}

function soltarVoadores(s: Sorteio, passagens: readonly Passagem[]): Voador[] {
  const caminho = (k: number) => rota(passagens, k);
  const voadores: Voador[] = [];
  const emCena = (k: number, folga: number) => CENAS.some(c => k > c.s0 - folga && k < c.s1 + folga);
  /** Perto do caminho, mas com folga: `alcance` é o tamanho do voador. */
  const perto = (k: number, alcance: number, folga: number) => {
    const { u, v } = caminho(k);
    const a = s.entre(0, Math.PI * 2);
    const d = alcance + folga;
    return { u: limitar(u + Math.cos(a) * d, -60, 60), v: v + Math.sin(a) * d * 0.8 };
  };
  const longe = (k: number) => {
    const { v } = caminho(k);
    return { u: (s.chance(0.5) ? 1 : -1) * s.entre(48, 160), v: v + s.entre(-40, 55) };
  };
  // Nas cenas não basta desviar do caminho: nada fica onde o vão ainda deixa chegar.
  const foraDoVao = Math.hypot(VAO_NA_CENA.largura + SOBRA, VAO_NA_CENA.folga + SOBRA) + 4;
  const longeDoCaminho = (k: number, u: number, v: number, raio: number) => {
    const margem = emCena(k, 15) ? foraDoVao : 5.5;
    for (let d = -raio - margem; d <= raio + margem; d += 4) {
      const c = caminho(k + d);
      if (Math.hypot(c.u - u, c.v - v, d) < raio + margem) return false;
    }
    return true;
  };
  const livre = (o: Voador, raio: number) => {
    // O dirigível é comprido e atravessado: confere do bico à cauda.
    const giro = o.tipo === 'dirigivel' ? o.giro : 0;
    const pontas = o.tipo === 'dirigivel' ? [-1, -0.5, 0, 0.5, 1].map(j => j * DIRIGIVEL.meio * o.tamanho) : [0];
    const grosso = o.tipo === 'dirigivel' ? DIRIGIVEL.raio * o.tamanho : raio;
    if (!pontas.every(d => longeDoCaminho(o.s + Math.cos(giro) * d, o.u + Math.sin(giro) * d, o.v, grosso))) return false;
    return voadores.every(b => Math.hypot(b.s - o.s, b.u - o.u, b.v - o.v) > raio + (b.tipo === 'dirigivel' ? DIRIGIVEL.meio * b.tamanho : b.raio) + 3);
  };
  const tentar = (criar: () => Voador, raio: (o: Voador) => number) => {
    for (let i = 0; i < 40; i++) {
      const o = criar();
      if (!livre(o, raio(o))) continue;
      voadores.push(o);
      return;
    }
  };

  voadores.push({ tipo: 'disco', s: NAVE_MAE, ...naveMae(passagens), raio: 24, sorte: 0.3 });
  // Um dirigível de perto no meio do céu, e o balão e o outro atrás do salto: sempre no mesmo lugar, para a câmera achar.
  // Paralelo ao caminho, que ali serpenteia: assim o bico e a cauda não entram no vão.
  const inclina = Math.atan2(caminho(1915).u - caminho(1865).u, 50);
  voadores.push({ tipo: 'dirigivel', s: 1890, u: caminho(1890).u + 36, v: caminho(1865).v - 9, giro: inclina, tamanho: 1.1 });
  voadores.push({ tipo: 'balao', s: SALTO + 34, u: caminho(SALTO + 34).u - 27, v: caminho(SALTO + 34).v + 1, raio: 14, cor: 1, sorte: 0.2 });
  voadores.push({ tipo: 'dirigivel', s: SALTO + 230, u: -70, v: -14, giro: 1.3, tamanho: 1.1 });
  for (const [k, tamanho] of [[1660, 1], [2190, 1.1], [2390, 1]] as const) {
    const l = s.chance(0.5) ? 1 : -1;
    tentar(
      () => ({ tipo: 'dirigivel', s: k + s.entre(-15, 15), u: caminho(k).u + l * s.entre(24, 42), v: caminho(k).v + s.entre(-14, 20), giro: s.entre(-0.7, 0.7), tamanho }),
      o => (o.tipo === 'dirigivel' ? DIRIGIVEL.raio * o.tamanho + 12 : 0),
    );
  }
  for (let k = CEU + 70; k < MAQUINA - 100; k += s.entre(26, 36)) {
    if (emCena(k, 25)) continue;
    const disco = k > 1960 && s.chance(0.62);
    if (disco) {
      const raio = s.entre(5, 8);
      tentar(() => ({ tipo: 'disco', s: k, ...perto(k, raio, s.entre(6.5, 13)), raio, sorte: s.valor() }), () => raio);
    } else {
      const raio = s.entre(4.4, 6);
      tentar(() => ({ tipo: 'balao', s: k, ...perto(k, raio, s.entre(6.5, 14)), raio, cor: s.inteiro(0, CORES_DE_BALAO - 1), sorte: s.valor() }), () => raio * 1.5);
    }
  }
  for (let i = 0; i < 46; i++) {
    const k = s.entre(CEU + 60, FIM + 420);
    if (i % 3 && k > 1900) tentar(() => ({ tipo: 'disco', s: k, ...longe(k), raio: s.entre(8, 17), sorte: s.valor() }), () => 17);
    else if (i % 9 === 0) tentar(() => ({ tipo: 'dirigivel', s: k, u: (s.chance(0.5) ? 1 : -1) * s.entre(110, 230), v: s.entre(-30, 70), giro: s.entre(0, 6), tamanho: s.entre(0.9, 1.4) }), () => 40);
    else tentar(() => ({ tipo: 'balao', s: k, ...longe(k), raio: s.entre(5, 9), cor: s.inteiro(0, CORES_DE_BALAO - 1), sorte: s.valor() }), () => 9);
  }
  return voadores;
}
