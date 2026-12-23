import { Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

/** Marcos da descida, em metros a partir do topo. */
export const PENHASCO = 1140;
/** Altura da queda até o vale. */
export const QUEDA = 135;
export const TUNEL = PENHASCO + 330;
export const FUNDO = TUNEL + 130;
const COMECO = -60;

const LINHA = 1.25;
export const LINHAS = Math.round((FUNDO - COMECO) / LINHA) + 1;
/** Colunas finas na pista e largas na encosta. */
const COLUNAS_DA_PISTA = 33;
const COLUNAS_DA_ENCOSTA = 15;
export const COLUNAS = (COLUNAS_DA_PISTA + COLUNAS_DA_ENCOSTA) * 2 + 1;
const PASSO_DA_PISTA = 1.1;
const BORDA_DA_PISTA = COLUNAS_DA_PISTA * PASSO_DA_PISTA;
const CRESCE = 1.17;

const lateral = Float64Array.from({ length: COLUNAS }, (_, i) => {
  const k = i - (COLUNAS - 1) / 2;
  const n = Math.abs(k);
  const fora = Math.max(0, n - COLUNAS_DA_PISTA);
  const u = Math.min(n, COLUNAS_DA_PISTA) * PASSO_DA_PISTA + (PASSO_DA_PISTA * CRESCE * (CRESCE ** fora - 1)) / (CRESCE - 1);
  return Math.sign(k) * u;
});
/** Distância do centro da pista até a borda do terreno. */
export const MEIA_LARGURA = lateral[COLUNAS - 1]!;

function colunaDe(u: number): number {
  const n = Math.abs(u);
  const k =
    n <= BORDA_DA_PISTA
      ? n / PASSO_DA_PISTA
      : COLUNAS_DA_PISTA + Math.log(1 + ((n - BORDA_DA_PISTA) * (CRESCE - 1)) / (PASSO_DA_PISTA * CRESCE)) / Math.log(CRESCE);
  return (COLUNAS - 1) / 2 + Math.sign(u) * k;
}

export interface Rampa {
  z: number;
  /** Distância do centro da pista. */
  u: number;
  largura: number;
  comprimento: number;
  altura: number;
}

/** Trechos em que a pista muda de cara. */
export const ARCOS = [122, 688];
/** Do meio da pista até o meio da pedra do arco. */
export const ARCO = { meiaLargura: 21, altura: 16, voltas: 140, lados: 56 };
export const CRISTA = 765;
/** Aqui o sol passa de lado para a frente: é a sombra do segundo arco, que esconde a troca. */
export const TROCA_DO_SOL = ARCOS[1]! - 30;
const DEGRAUS: [z: number, altura: number][] = [[372, 4], [618, 4.5]];

export interface Fenda {
  /** Onde o chão acaba. */
  z: number;
  /** Metros até a outra beira. */
  vao: number;
}
/** Fendas de lado a lado: a pista sobe até a beira e quem vem embalado passa voando. */
export const FENDAS: readonly Fenda[] = [{ z: 300, vao: 15 }, { z: 1006, vao: 17 }];
const FUNDURA = 38;
/** Subida que antecede a fenda, em metros. */
const LANCE = 17;

/**
 * O vale ao longo da descida: metade da largura da pista e altura das encostas de cada lado. O sol da
 * primeira metade vem da esquerda, então encosta alta desse lado é sombra atravessada na pista.
 */
const VALE: readonly (readonly [z: number, largura: number, esquerda: number, direita: number])[] = [
  [-60, 18, 0.5, 0.3],
  [50, 17, 0.12, 0.8],
  [122, 14, 1, 1],
  [175, 13, 0.1, 1.3],
  [250, 15, 0.4, 0.9],
  [300, 17, 0.12, 0.7],
  [370, 15, 0.1, 1.3],
  [430, 11.5, 1.35, 1.3],
  [478, 11.5, 1.1, 1.5],
  [540, 16, 0.1, 0.9],
  [640, 16, 0.12, 0.9],
  [690, 13, 0.9, 1],
  [765, 24, 0.12, 0.12],
  [870, 20, 0.35, 0.3],
  [945, 15, 0.3, 1],
  [1006, 18, 0.5, 0.5],
  [1070, 18, 0.7, 0.4],
  [1140, 27, 0.45, 0.45],
];

function noVale(z: number, coluna: 1 | 2 | 3): number {
  let i = 0;
  while (i + 2 < VALE.length && VALE[i + 1]![0] < z) i++;
  const [a, b] = [VALE[i]!, VALE[i + 1]!];
  return misturar(a[coluna], b[coluna], degrau(a[0], b[0], z));
}

/**
 * Montanha da fase: uma calha larga que serpenteia para +Z. Tudo é medido em `u` (metros do
 * centro da pista, positivo para a esquerda de quem desce) e `z`. A altura que o jogador pisa é
 * exatamente a da malha desenhada.
 */
export class Relevo {
  readonly rampas: Rampa[] = [];
  /** Por ponto da malha: altura, e quanto de rocha aparece (0 a 1). */
  readonly alturas = new Float32Array(LINHAS * COLUNAS);
  readonly centros = new Float32Array(LINHAS);
  readonly #fases: number[];
  readonly #semente: number;
  readonly #perfil = new Float64Array(LINHAS);

  constructor(semente: number) {
    this.#semente = semente;
    const s = new Sorteio(semente * 31 + 5);
    this.#fases = Array.from({ length: 4 }, () => s.entre(0, Math.PI * 2));
    // As que têm fenda adiante são mais baixas: o voo mais longo tem de acabar antes dela.
    for (const [z, solta, baixa] of [[204, 8, 0.6], [552, 12, 0], [896, 8, 0.6]] as const) {
      this.rampas.push({
        z: z + s.entre(-solta, solta) * 0.5,
        u: s.entre(-5, 5),
        largura: s.entre(9, 11),
        comprimento: s.entre(13, 17),
        altura: s.entre(2, 2.9) - baixa,
      });
    }

    let y = 0;
    for (let j = 0; j < LINHAS; j++) {
      const z = this.zDe(j);
      this.centros[j] = this.#centro(z);
      this.#perfil[j] = y;
      y -= this.#ladeira(z) * LINHA;
    }
    for (let j = 0; j < LINHAS; j++) {
      for (let i = 0; i < COLUNAS; i++) this.alturas[j * COLUNAS + i] = this.#desenhar(lateral[i]!, this.zDe(j));
    }
  }

  zDe(linha: number): number {
    return COMECO + linha * LINHA;
  }

  uDe(coluna: number): number {
    return lateral[coluna]!;
  }

  /** Quanto a pista desce por metro. */
  #ladeira(z: number): number {
    if (z > PENHASCO) return 0;
    let d = 0.34 + 0.07 * Math.sin(z / 71 + this.#fases[2]!) + 0.05 * Math.sin(z / 29);
    d = d * degrau(-25, 12, z) + 0.02;
    for (const [onde, altura] of DEGRAUS) d += (altura / 5) * degrau(onde, onde + 1, z) * (1 - degrau(onde + 4, onde + 6, z));
    // Depois de cada rampa a pista cai mais, para o pouso ser macio.
    for (const r of this.rampas) d += 0.2 * degrau(r.z + 4, r.z + 10, z) * (1 - degrau(r.z + 26, r.z + 40, z));
    // A crista: a pista sobe, vira no horizonte contra o sol e despenca.
    const c = z - CRISTA;
    d += -0.5 * degrau(-44, -22, c) * (1 - degrau(-3, 0, c));
    d += 0.62 * degrau(0, 5, c) * (1 - degrau(46, 78, c));
    for (const f of FENDAS) {
      // Embalo na chegada, plano no lance; do outro lado a pista cai mais, para o pouso ser macio.
      d += 0.1 * degrau(f.z - 70, f.z - 45, z) * (1 - degrau(f.z - LANCE - 4, f.z - LANCE + 4, z));
      d -= 0.16 * degrau(f.z - LANCE - 4, f.z - LANCE + 4, z) * (1 - degrau(f.z - 2, f.z, z));
      d += 0.16 * degrau(f.z, f.z + 6, z) * (1 - degrau(f.z + 34, f.z + 56, z));
    }
    // Embalo reto antes do penhasco.
    d += 0.06 * degrau(PENHASCO - 70, PENHASCO - 40, z);
    return d;
  }

  #centro(z: number): number {
    const [a, b, c] = this.#fases as [number, number, number, number];
    const curvas = 26 * Math.sin(z / 84 + a) + 11 * Math.sin(z / 41 + b) + 3 * Math.sin(z / 23 + c);
    const abre = degrau(20, 130, z);
    const naCrista = 1 - 0.55 * degrau(CRISTA - 130, CRISTA - 60, z) * (1 - degrau(CRISTA + 60, CRISTA + 130, z));
    return curvas * abre * naCrista * (1 - degrau(PENHASCO - 190, PENHASCO - 50, z));
  }

  /** Metade da largura da parte lisa da pista. */
  larguraEm(z: number): number {
    if (z > PENHASCO) return 26;
    return noVale(z, 1) + 1.5 * Math.sin(z / 37 + this.#fases[3]!);
  }

  /** Onde a fenda `f` começa e acaba na altura `u` da pista. */
  beiras(f: Fenda, u: number): [de: number, ate: number] {
    const torta = 0.6 + degrau(14, 30, Math.abs(u)) * 5;
    return [f.z + torta * (0.4 + ruido(u / 6, f.z, this.#semente + 11)), f.z + f.vao + torta * 1.6 * ruido(u / 7, f.z + 9, this.#semente + 12)];
  }

  /** A fenda por baixo de `z`, com a altura em que a neve passaria sem ela. */
  fendaEm(z: number): (Fenda & { beira: number }) | null {
    const f = FENDAS.find(f => z > f.z - 1 && z < f.z + f.vao + 1);
    return f ? { ...f, beira: this.#perfilEm(f.z + f.vao) } : null;
  }

  #perfilEm(z: number): number {
    // Antes do topo a montanha continua subindo.
    if (z < COMECO) return this.#perfil[0]! + (COMECO - z) * 0.34;
    const f = limitar((z - COMECO) / LINHA, 0, LINHAS - 1.001);
    const j = Math.floor(f);
    return misturar(this.#perfil[j]!, this.#perfil[j + 1]!, f - j);
  }

  /** Encosta a `fora` metros da pista: calha, morro redondo e, longe, mais morros. */
  #encosta(u: number, z: number, fora: number): number {
    const semente = this.#semente;
    const x = this.#centro(z) + u;
    const fator = noVale(z, u > 0 ? 2 : 3) * (0.85 + 0.3 * ruido(z / 60 + Math.sign(u) * 40, 3.3, semente + 3));
    const parede = fora < 14 ? 0.045 * fora * fora : 8.82 + 1.26 * (fora - 14);
    // Quanto mais baixa a encosta, mais cedo ela vira o topo arredondado do morro.
    const teto = 13 + 29 * fator;
    let h = teto * (1 - Math.exp((-parede * (0.5 + 0.5 * fator)) / teto));
    const longe = degrau(18, 90, fora);
    h += longe * (26 * ruido(x / 95, z / 95, semente + 2) + 12 * ruido(x / 47, z / 47, semente + 5));
    h += degrau(120, 420, fora) * (20 + 60 * ruido(x / 260, z / 260, semente + 13));
    h += ruido(x / 21, z / 21, semente + 4) * Math.min(fora, 24) * 0.11;
    // A rocha exposta das encostas altas é quebrada; a neve é lisa.
    h += fractal(x / 17, z / 17, 3, semente + 14) * Math.min(fora, 20) * 0.22 * limitar(fator - 0.75, 0, 0.8);
    return h;
  }

  #desenhar(u: number, z: number, semFendas = false): number {
    const semente = this.#semente;
    const lado = Math.abs(u);
    if (z > PENHASCO) return this.#desenharVale(u, z);

    const largura = this.larguraEm(z);
    let h = this.#perfilEm(z) + 0.0045 * Math.min(lado, largura) ** 2;
    const curvatura = (this.#centro(z + 12) - 2 * this.#centro(z) + this.#centro(z - 12)) / 144;
    h -= limitar(curvatura * 16, -0.24, 0.24) * limitar(u, -largura, largura);
    h += ruido(u / 26 + 9, z / 27, semente) * 1.15 * degrau(10, 60, z);
    h += ruido(u / 9, z / 11, semente + 1) * 0.14;
    const fora = lado - largura;
    if (fora > 0) h += this.#encosta(u, z, fora);

    for (const r of this.rampas) {
      const t = (z - (r.z - r.comprimento)) / r.comprimento;
      if (t <= 0 || z > r.z) continue;
      const beira = 1 - degrau(r.largura / 2 - 0.6, r.largura / 2 + 1.6, Math.abs(u - r.u));
      h += r.altura * t ** 1.9 * beira;
    }
    for (const f of FENDAS) {
      const t = (z - (f.z - LANCE)) / LANCE;
      if (t <= 0 || z > f.z + f.vao + 8) continue;
      const alcance = 1 - degrau(26, 62, fora);
      const lance = 3 * (1 - degrau(0, 10, fora));
      if (t <= 1) h += lance * t ** 1.9;
      else if (semFendas) h += lance * (1 - degrau(f.z, f.z + f.vao, z));
      if (semFendas) continue;
      const [de, ate] = this.beiras(f, u);
      h -= FUNDURA * degrau(0, 3.2, Math.min(z - de, ate - z)) * alcance;
    }
    return h;
  }

  #desenharVale(u: number, z: number): number {
    const semente = this.#semente;
    const lado = Math.abs(u);
    const base = this.#perfil[LINHAS - 1]! - QUEDA;
    let h = base;
    const fora = Math.max(0, lado - 9);
    // Neve aberta em volta da estrada e, longe, morros.
    h += Math.min(fora, 40) * 0.03 + ruido(u / 30, z / 30, semente + 6) * Math.min(fora, 30) * 0.09;
    const encosta = Math.max(0, fora - 34);
    h += 46 * (1 - Math.exp(-(encosta ** 1.5) / 420)) * (0.8 + 0.5 * ruido(z / 90, Math.sign(u) * 9, semente + 7));
    h += degrau(60, 200, fora) * 40 * ruido(u / 120, z / 120, semente + 15);
    // Ao pé do penhasco e em volta do túnel a rocha sobe.
    h += 26 * (1 - degrau(PENHASCO, PENHASCO + 22, z)) * degrau(10, 40, lado);
    // Sobe por trás do paredão, que é quem se vê.
    const muro = degrau(TUNEL + 12, TUNEL + 36, z - 5 * ruido(u / 13, 4.4, semente + 8) * degrau(9, 16, lado));
    h += muro * (62 + 20 * fractal(u / 30, z / 30, 4, semente + 9)) * (1 - 0.6 * degrau(48, 130, lado));
    // Atrás do túnel a serra segue em morros, não numa mesa.
    h += degrau(TUNEL + 30, TUNEL + 220, z) * (45 * ruido(u / 130, z / 130, semente + 16) - 25);
    return h;
  }

  /** Meio da pista em qualquer `z`, também além das pontas da malha. */
  centroLivre(z: number): number {
    return this.#centro(z);
  }

  /** Altura em qualquer lugar, também fora da malha da pista: é a dos morros em volta. */
  alturaLivre(x: number, z: number): number {
    const u = x - this.#centro(z);
    return Math.abs(u) < MEIA_LARGURA - 1 && z > COMECO && z < FUNDO ? this.altura(x, z) : this.#desenhar(u, z);
  }

  centroEm(z: number): number {
    const f = limitar((z - COMECO) / LINHA, 0, LINHAS - 1.001);
    const j = Math.floor(f);
    return this.centros[j]! + (this.centros[j + 1]! - this.centros[j]!) * (f - j);
  }

  /** Metros do centro da pista, positivo para a esquerda de quem desce. */
  uEm(x: number, z: number): number {
    return x - this.centroEm(z);
  }

  altura(x: number, z: number): number {
    const f = limitar((z - COMECO) / LINHA, 0, LINHAS - 1.001);
    const j = Math.floor(f);
    const tz = f - j;
    const centro = this.centros[j]! + (this.centros[j + 1]! - this.centros[j]!) * tz;
    const c = limitar(colunaDe(limitar(x - centro, -MEIA_LARGURA, MEIA_LARGURA)), 0, COLUNAS - 1.001);
    const i = Math.floor(c);
    const u0 = lateral[i]!;
    const tx = limitar((x - centro - u0) / (lateral[i + 1]! - u0), 0, 1);
    const k = j * COLUNAS + i;
    const a = this.alturas[k]!;
    const b = this.alturas[k + 1]!;
    const d = this.alturas[k + COLUNAS]!;
    const e = this.alturas[k + COLUNAS + 1]!;
    // Os mesmos dois triângulos da malha: a diagonal liga (i + 1, j) a (i, j + 1).
    return tx + tz <= 1 ? a + (b - a) * tx + (d - a) * tz : e + (d - e) * (1 - tx) + (b - e) * (1 - tz);
  }

  /** O chão da câmera: por cima da fenda a neve segue de beira a beira, para a lente não descer pela parede. */
  alturaTapada(x: number, z: number): number {
    const chao = this.altura(x, z);
    const perto = FENDAS.some(f => z > f.z - 6 && z < f.z + f.vao + 12);
    return perto ? Math.max(chao, this.#desenhar(this.uEm(x, z), z, true)) : chao;
  }

  /** Para que lado o chão aponta, medido no tamanho da prancha. */
  normal(x: number, z: number, alvo = new Vector3(), braco = 0.7): Vector3 {
    // Na beira da rampa e da fenda vale a neve de trás, não a parede: a prancha sai reta e não perde o embalo.
    for (const f of FENDAS) if (z > f.z - 2.6 && z < f.z + 4) z = f.z - 2.6;
    for (const r of this.rampas) {
      if (z > r.z - 2.6 && z < r.z + 2.4 && Math.abs(this.uEm(x, z) - r.u) < r.largura / 2 + 0.8) z = r.z - 2.6;
    }
    return alvo
      .set(
        this.altura(x - braco, z) - this.altura(x + braco, z),
        braco * 2,
        this.altura(x, z - braco) - this.altura(x, z + braco),
      )
      .normalize();
  }

  /** Quanto do sol chega ao ponto, de 0 a 1, contando só a sombra da própria montanha. */
  luzDoSol(x: number, y: number, z: number, sol: Vector3): number {
    const plano = Math.hypot(sol.x, sol.z);
    const [dx, dy, dz] = [sol.x / plano, sol.y / plano, sol.z / plano];
    let luz = 1;
    for (let d = 2.5; d < 130; d *= 1.17) {
      const pz = z + dz * d;
      if (pz > FUNDO) break;
      const falta = this.alturaLivre(x + dx * d, pz) - (y + dy * d + 0.25);
      // A penumbra abre com a distância.
      if (falta > -0.05 * d) luz = Math.min(luz, limitar(0.5 - falta / (0.1 * d), 0, 1));
      if (luz === 0) return 0;
    }
    for (const arco of ARCOS) {
      const d = (arco - z) / dz;
      if (d <= 0 || d > 130) continue;
      const lado = (x + dx * d - this.centroEm(arco)) / ARCO.meiaLargura;
      const alto = (y + dy * d - this.altura(this.centroEm(arco), arco) + 1) / ARCO.altura;
      if (alto > -0.2) luz *= degrau(0.22, 0.42, Math.abs(Math.hypot(lado, alto) - 1));
    }
    return luz;
  }
}
