import { Vector3 } from 'three';
import { degrau, limitar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

/** Marcos da descida, em metros a partir do topo. */
export const PENHASCO = 1500;
/** Altura da queda até o vale. */
export const QUEDA = 135;
export const TUNEL = PENHASCO + 330;
export const FUNDO = TUNEL + 130;
const COMECO = -40;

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
export const ARCOS = [335, 1262];
/** Do meio da pista até o meio da pedra do arco. */
export const ARCO = { meiaLargura: 22, altura: 17, voltas: 44, lados: 22 };
export const CRISTA = 1085;
const DEGRAUS: [z: number, altura: number][] = [[690, 4.5], [838, 6]];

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
    for (const [z, solta] of [[205, 25], [470, 25], [590, 20], [950, 20], [1375, 15]] as const) {
      this.rampas.push({
        z: z + s.entre(-solta, solta) * 0.5,
        u: s.entre(-10, 10),
        largura: s.entre(9, 12),
        comprimento: s.entre(13, 17),
        altura: s.entre(2, 2.9),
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
      for (let i = 0; i < COLUNAS; i++) this.alturas[j * COLUNAS + i] = this.#desenhar(lateral[i]!, this.zDe(j), j);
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
    // Embalo reto antes do penhasco.
    d += 0.06 * degrau(PENHASCO - 70, PENHASCO - 40, z);
    return d;
  }

  #centro(z: number): number {
    const [a, b, c] = this.#fases as [number, number, number, number];
    const curvas = 30 * Math.sin(z / 88 + a) + 13 * Math.sin(z / 41 + b) + 7 * Math.sin(z / 23 + c) * 0.5;
    const abre = degrau(20, 150, z);
    const naCrista = 1 - 0.55 * degrau(CRISTA - 130, CRISTA - 60, z) * (1 - degrau(CRISTA + 60, CRISTA + 130, z));
    return curvas * abre * naCrista * (1 - degrau(PENHASCO - 210, PENHASCO - 70, z));
  }

  /** Metade da largura da parte lisa da pista. */
  larguraEm(z: number): number {
    if (z > PENHASCO) return 26;
    let w = 25 + 7 * Math.sin(z / 97 + this.#fases[3]!);
    for (const arco of ARCOS) w -= (w - 13) * Math.exp(-(((z - arco) / 26) ** 2));
    w += (34 - w) * degrau(PENHASCO - 120, PENHASCO - 30, z);
    return w;
  }

  #desenhar(u: number, z: number, linha: number): number {
    const semente = this.#semente;
    const lado = Math.abs(u);
    if (z > PENHASCO) return this.#desenharVale(u, z);

    const largura = this.larguraEm(z);
    let h = this.#perfil[linha]! + 0.0022 * Math.min(lado, largura) ** 2;
    const curvatura = (this.#centro(z + 12) - 2 * this.#centro(z) + this.#centro(z - 12)) / 144;
    h -= limitar(curvatura * 16, -0.22, 0.22) * limitar(u, -largura, largura);
    h += ruido(u / 34 + 9, z / 30, semente) * 1.1 * degrau(10, 60, z);
    h += ruido(u / 9, z / 11, semente + 1) * 0.14;

    // Encosta: começa curva como uma calha e vira morro com pedra.
    const fora = lado - largura;
    if (fora > 0) {
      const parede = fora < 16 ? 0.036 * fora * fora : 9.2 + 1.15 * (fora - 16) - 0.0052 * (fora - 16) ** 2;
      const x = this.#centro(z) + u;
      const caroco = fractal(x / 42, z / 42, 4, semente + 2);
      const morro = 0.78 + 0.36 * ruido(z / 110 + Math.sign(u) * 40, 3.3, semente + 3);
      h += parede * morro + caroco * Math.min(fora, 40) * 0.34;
      h += Math.max(0, ruido(x / 15, z / 15, semente + 4)) * Math.min(fora, 14) * 0.18;
      // A crista fica aberta dos lados, para o céu aparecer.
      const aberto = Math.exp(-(((z - CRISTA - 6) / 60) ** 2));
      h -= parede * morro * 0.8 * aberto;
    }
    for (const r of this.rampas) {
      const t = (z - (r.z - r.comprimento)) / r.comprimento;
      if (t <= 0 || z > r.z) continue;
      const beira = 1 - degrau(r.largura / 2 - 0.6, r.largura / 2 + 1.6, Math.abs(u - r.u));
      h += r.altura * t ** 1.9 * beira;
    }
    // A última coluna mergulha: de longe a borda do terreno vira crista de morro.
    if (lado > MEIA_LARGURA - 1) h -= 90;
    return h;
  }

  #desenharVale(u: number, z: number): number {
    const semente = this.#semente;
    const lado = Math.abs(u);
    const base = this.#perfil[LINHAS - 1]! - QUEDA;
    let h = base;
    const fora = Math.max(0, lado - 9);
    h += Math.min(fora, 26) * 0.02 + fractal(u / 26, z / 26, 4, semente + 6) * Math.min(fora, 20) * 0.14;
    const encosta = Math.max(0, fora - 26);
    h += (encosta * 0.95 - 0.004 * encosta ** 2) * (0.75 + 0.35 * ruido(z / 80, Math.sign(u) * 9, semente + 7));
    // Ao pé do penhasco e em volta do túnel a rocha sobe.
    h += 26 * (1 - degrau(PENHASCO, PENHASCO + 22, z)) * degrau(10, 40, lado);
    const muro = degrau(TUNEL + 3, TUNEL + 12, z - 5 * ruido(u / 13, 4.4, semente + 8) * degrau(9, 16, lado));
    h += muro * (62 + 20 * fractal(u / 30, z / 30, 4, semente + 9)) * (1 - 0.8 * degrau(48, 98, lado));
    return h;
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

  /** Para que lado o chão aponta, medido no tamanho da prancha. */
  normal(x: number, z: number, alvo = new Vector3(), braco = 0.7): Vector3 {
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
    for (let d = 2.5; d < 150; d *= 1.16) {
      const pz = z + dz * d;
      if (pz > FUNDO) break;
      const falta = this.altura(x + dx * d, pz) - (y + dy * d + 0.25);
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
