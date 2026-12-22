import { Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Solido, Solidos } from './solidos';
import { CEU, CIDADE, FIM, type Trajeto } from './trajeto';

export type Estilo =
  | 'vidro'
  | 'faixas'
  | 'furos'
  | 'persianas'
  | 'rosa'
  | 'verde'
  | 'marrom'
  | 'branca'
  | 'terracota'
  | 'noite'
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

/** Trecho sem obstáculo em que a câmera do clipe entra. */
export interface Cena {
  s0: number;
  s1: number;
  vista: 'lado' | 'frente' | 'recuo' | 'maquina';
}

export const CENAS: readonly Cena[] = [
  { s0: 306, s1: 412, vista: 'lado' },
  { s0: 806, s1: 912, vista: 'frente' },
  { s0: 1124, s1: 1232, vista: 'recuo' },
  { s0: 1985, s1: 2085, vista: 'lado' },
  { s0: 2628, s1: 2722, vista: 'maquina' },
];
export const NAVE_MAE = 2330;
export const MAQUINA = 2676;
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

const ESTILOS: readonly Estilo[] = ['vidro', 'furos', 'marrom', 'verde', 'faixas', 'rosa', 'terracota', 'noite', 'branca', 'furos', 'persianas'];

export function sortearPercurso(t: Trajeto, semente: number): Percurso {
  const s = new Sorteio(semente * 53 + 11);
  const solidos = new Solidos();
  const passagens: Passagem[] = [{ s: 0, u: 0, v: 0, tombo: 0 }];
  const estruturas: Estrutura[] = [];
  const lado = (): 1 | -1 => (s.chance(0.5) ? 1 : -1);
  const passar = (onde: number, u: number, v: number, tombo: Passagem['tombo'] = 0) => passagens.push({ s: onde, u, v, tombo });

  // Cada obstáculo da cidade, na ordem em que o clipe os mostra, e por onde se passa.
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
    estruturas.push({ tipo: 'trelica', s: 222, y: t.altura(222) + y1, giro: s.entre(-0.35, 0.35) });
    estruturas.push({ tipo: 'trelica', s: 268, y: t.altura(268) + y2, giro: s.entre(-0.4, 0.4) });
    passar(222, s.entre(-8, 8), alto ? 1 : -1.5);
    passar(268, s.entre(-8, 8), alto ? 1.5 : -0.5);
  }
  passar(CENAS[0]!.s0 + 20, 0, 1);
  passar(CENAS[0]!.s1, 0, 1);
  {
    const meio = s.entre(-7, 7);
    const v = s.entre(-3, 3);
    const y = t.altura(462) + v;
    estruturas.push({ tipo: 'andaime', s: 462, torres: [meio - 10.5, meio + 10.5], vigas: [y - 9.5, y + 9.5] });
    passar(462, meio, v);
  }
  {
    const porBaixo = s.chance(0.5);
    const v = porBaixo ? 7 : -8;
    estruturas.push({ tipo: 'passarela', s: 540, y: t.altura(540) + v, giro: s.entre(-0.3, 0.3), arco: true });
    passar(540, s.entre(-5, 5), porBaixo ? -7.5 : 3.5);
    estruturas.push({ tipo: 'passarela', s: 604, y: t.altura(604) - v * 0.9, giro: s.entre(-0.3, 0.3), arco: false });
    passar(604, s.entre(-9, 9), porBaixo ? 4 : -5);
  }
  {
    const u = lado() * s.entre(5, 12);
    estruturas.push({ tipo: 'fenda', s: 690, u, abertura: 4.6, fundo: 20, altura: 190 });
    const tombo = u > 0 ? 1 : -1;
    passar(664, u, 0, tombo);
    passar(716, u, 0, tombo);
  }
  {
    const l = lado();
    estruturas.push({ tipo: 'torre', s: 772, u: l * 9, raio: 10, altura: 175 });
    passar(772, -l * 11, s.entre(-5, 6));
  }
  passar(CENAS[1]!.s0 + 14, 0, 0);
  passar(CENAS[1]!.s1, 0, 0);
  {
    const l = lado();
    estruturas.push({ tipo: 'tubo', s: 966, y: t.altura(966) - 1, desnivel: l * 15, giro: s.entre(-0.3, 0.3), raio: 4.2 });
    // Do lado baixo do tubo, por cima dele.
    passar(966, -l * 13, 5.5);
  }
  {
    const l = lado();
    const v = s.entre(8, 11);
    estruturas.push({ tipo: 'guindaste', s: 1030, lado: l, u: l * 20, y: t.altura(1030) + v, alcance: 50, giro: s.entre(-0.2, 0.2), carga: s.entre(12, 17), cor: 'laranja' });
    passar(1030, -l * s.entre(4, 8), s.entre(-4, -1));
  }
  {
    const [abertura, coluna] = [4.6, 4.2];
    const vao = s.inteiro(-1, 1);
    const u = vao * (abertura + coluna);
    estruturas.push({ tipo: 'colunata', s: 1098, y: t.altura(1098), abertura, coluna, fundo: 13, alto: 17 });
    const tombo = vao === 0 ? lado() : vao > 0 ? 1 : -1;
    passar(1076, u, 0, tombo);
    passar(1118, u, 0, tombo);
  }
  passar(CENAS[2]!.s0 + 34, 0, 1);
  passar(CENAS[2]!.s1, 0, 1);
  {
    const meio = s.entre(-9, 9);
    const v = s.entre(-5, 5);
    const y = t.altura(1282) + v;
    estruturas.push({ tipo: 'andaime', s: 1282, torres: [meio - 9.5, meio + 9.5], vigas: [y - 9, y + 9] });
    passar(1282, meio, v);
  }
  {
    const l = lado();
    estruturas.push({ tipo: 'torre', s: 1350, u: l * 10, raio: 9, altura: 150 });
    passar(1350, -l * 9, s.entre(-3, 6));
  }
  {
    estruturas.push({ tipo: 'passarela', s: 1424, y: t.altura(1424) + 10, giro: s.entre(-0.15, 0.15), arco: true });
    passar(1424, s.entre(-4, 4), -4.5);
  }

  // No céu, o caminho serpenteia e os voadores nascem em volta dele.
  const onda = s.entre(0, 6);
  for (let k = CEU + 40; k < FIM + 60; k += 45) {
    const solto = degrau(CEU, CEU + 120, k) * (1 - degrau(FIM - 260, FIM - 170, k));
    passar(k, Math.sin(k / 105 + onda) * 21 * solto, Math.sin(k / 77 + onda * 2) * 11 * solto);
  }

  for (const e of estruturas) colidir(e, t, solidos);
  const caminho = (k: number) => rota(passagens, k);
  const predios = levantarPredios(t, s, solidos);
  const voadores = soltarVoadores(s, caminho);
  for (const o of voadores) {
    // Balão e disco balançam: a fase confere a posição deles na hora. O dirigível fica parado.
    if (o.tipo !== 'dirigivel') continue;
    const c = t.ponto(o.s, o.u, o.v, new Vector3());
    const rumo = t.rumo(o.s) + o.giro;
    const longe = new Vector3(Math.sin(rumo), 0, Math.cos(rumo)).multiplyScalar((DIRIGIVEL.meio - DIRIGIVEL.raio) * o.tamanho);
    solidos.por({ forma: 'viga', a: c.clone().sub(longe), b: c.clone().add(longe), raio: DIRIGIVEL.raio * o.tamanho }, o.s, DIRIGIVEL.meio * o.tamanho + 12);
  }

  const estrelas = [190, 572, 690, 1016, 1390, 1840, 2215].map((k, i) => {
    const { u, v } = caminho(k);
    // A quarta e a sexta pedem um desvio.
    const desvio = i === 3 || i === 5 ? 7 : 0;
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
      caixa(e.u, (e.y + mastro.topo) / 2, mastro.meio, (e.y + mastro.topo) / 2, mastro.meio, e.giro);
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
      break;
    case 'trelica':
      caixa(0, e.y, MEIO_VAO, 1.7, 1.5, e.giro);
      break;
    case 'tubo': {
      const [a, b] = pontasDoTubo(e, t);
      solidos.por({ forma: 'viga', a, b, raio: e.raio }, e.s, 45);
      break;
    }
    case 'andaime':
      for (const u of e.torres) caixa(u, 60, 1.25, 60, 1.25);
      for (const y of e.vigas) caixa(0, y, MEIO_VAO, 1, 1);
      break;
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
  { s: 352, lado: 1, largura: 62, fundo: 36, altura: 150, forma: 'inclinado', estilo: 'faixas' },
  { s: 372, lado: -1, largura: 44, fundo: 34, altura: 118, forma: 'degraus', estilo: 'marrom' },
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
    while (k < 2330) {
      const noCeu = degrau(CEU - 20, CEU + 260, k);
      let largura = s.entre(24, 46);
      let fundo = s.entre(24, 38);
      let forma: Predio['forma'] = s.escolher(['caixa', 'caixa', 'degraus', 'degraus', 'chanfrado', 'redondo', 'inclinado'] as const);
      let estilo = s.escolher(ESTILOS.filter(e => e !== ultimo && e !== penultimo));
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
      if (noCeu > 0) altura = Math.min(altura, t.altura(centro) - 12) * s.entre(0.72, 1) * (1 - 0.35 * degrau(1950, 2300, centro));
      const predio: Predio = { s: centro, u: lado * u, largura, fundo, altura, forma, estilo, giro: 0, longe: false, sorte: s.valor() };
      predios.push(predio);
      t.ponto(centro, predio.u, 0, p1);
      const solido: Solido =
        forma === 'redondo'
          ? { forma: 'cilindro', x: p1.x, z: p1.z, y0: 0, y1: altura, raio: largura / 2 }
          : { forma: 'caixa', x: p1.x, y: altura / 2, z: p1.z, mx: fundo / 2, my: altura / 2, mz: largura / 2, giro: t.rumo(centro) };
      solidos.por(solido, centro, ocupa / 2 + 16);
      [penultimo, ultimo] = [ultimo, estilo];
      k = Math.max(k + 8, centro + ocupa / 2 + s.entre(3, 9) / cabe);
    }
    // Filas de trás: fecham o horizonte entre um prédio e outro.
    for (const [longe, passo, alto] of [[100, 52, 1.12], [190, 74, 1.3], [320, 110, 1.45]] as const) {
      for (let j = -140; j < 2420; j += passo * s.entre(0.8, 1.35)) {
        const u = longe + s.entre(-14, 22);
        if (1 - t.curva(j) * lado * u < 0.3) continue;
        const altura = Math.min(s.entre(70, 200) * alto * (1 - 0.45 * degrau(CEU + 200, 2300, j)), j < 60 ? 150 : 400);
        const largura = s.entre(26, 50);
        predios.push({
          s: j, u: lado * u, largura, fundo: s.entre(26, 44), altura,
          forma: s.escolher(['caixa', 'degraus', 'redondo', 'caixa', 'chanfrado'] as const),
          estilo: s.escolher(ESTILOS), giro: s.entre(-0.5, 0.5), longe: true, sorte: s.valor(),
        });
      }
    }
  }
  // Telhados por baixo do voo, depois que o corredor abre para o céu.
  for (let j = CEU + 70; j < 2260; j += s.entre(30, 44)) {
    const altura = limitar(t.altura(j) - 62 - s.entre(0, 50), 30, 118);
    predios.push({
      s: j, u: s.entre(-16, 16), largura: s.entre(20, 32), fundo: s.entre(20, 34), altura,
      forma: s.escolher(['caixa', 'degraus', 'chanfrado'] as const), estilo: s.escolher(ESTILOS), giro: s.entre(-0.4, 0.4), longe: true, sorte: s.valor(),
    });
  }
  return predios;
}

function soltarVoadores(s: Sorteio, caminho: (k: number) => { u: number; v: number }): Voador[] {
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
    return { u: (s.chance(0.5) ? 1 : -1) * s.entre(55, 190), v: v + s.entre(-45, 60) };
  };
  const livre = (k: number, u: number, v: number, raio: number) => {
    for (let d = -raio - 8; d <= raio + 8; d += 4) {
      const c = caminho(k + d);
      if (Math.hypot(c.u - u, c.v - v, d) < raio + 5.5) return false;
    }
    return voadores.every(o => Math.hypot(o.s - k, o.u - u, o.v - v) > raio + (o.tipo === 'dirigivel' ? DIRIGIVEL.meio * o.tamanho : o.raio) + 3);
  };
  const tentar = (criar: () => Voador, raio: (o: Voador) => number) => {
    for (let i = 0; i < 40; i++) {
      const o = criar();
      if (!livre(o.s, o.u, o.v, raio(o))) continue;
      voadores.push(o);
      return;
    }
  };

  const mae = caminho(NAVE_MAE);
  voadores.push({ tipo: 'disco', s: NAVE_MAE, u: mae.u * 0.4, v: mae.v - 17, raio: 24, sorte: 0.3 });
  for (const [k, tamanho] of [[1660, 1], [1900, 1.15], [2180, 1], [2450, 1.1]] as const) {
    const l = s.chance(0.5) ? 1 : -1;
    tentar(
      () => ({ tipo: 'dirigivel', s: k + s.entre(-15, 15), u: caminho(k).u + l * s.entre(24, 42), v: caminho(k).v + s.entre(-14, 20), giro: s.entre(-0.7, 0.7), tamanho }),
      o => (o.tipo === 'dirigivel' ? DIRIGIVEL.raio * o.tamanho + 12 : 0),
    );
  }
  for (let k = CEU + 70; k < 2620; k += s.entre(27, 38)) {
    if (emCena(k, 25)) continue;
    const disco = k > 2080 && s.chance(0.62);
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
    if (i % 3 && k > 1950) tentar(() => ({ tipo: 'disco', s: k, ...longe(k), raio: s.entre(6, 11), sorte: s.valor() }), () => 11);
    else if (i % 9 === 0) tentar(() => ({ tipo: 'dirigivel', s: k, u: (s.chance(0.5) ? 1 : -1) * s.entre(110, 230), v: s.entre(-30, 70), giro: s.entre(0, 6), tamanho: s.entre(0.9, 1.4) }), () => 40);
    else tentar(() => ({ tipo: 'balao', s: k, ...longe(k), raio: s.entre(4.5, 6.5), cor: s.inteiro(0, CORES_DE_BALAO - 1), sorte: s.valor() }), () => 9);
  }
  return voadores;
}
