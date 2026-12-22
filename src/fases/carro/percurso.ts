import { degrau, limitar, misturar } from '../../motor/contas';

/** Onde cada trecho começa, em metros de pista. Um emenda no outro sem corte. */
export const PONTE = 0;
export const PEDAGIO = 640;
export const VIADUTO = 800;
export const SALTO = 1500;
export const LADEIRAS = 1632;
export const PARQUE = 2184;
export const RIO = 2274;
export const SAIDA = 2474;
export const ROSQUINHA = SAIDA + 44;
export const COLINA = 2684;
export const MIRANTE = 3274;
/** Um pouco de chão além do fim, para o voo final e para a câmera. */
export const FIM = MIRANTE + 130;

export const NIVEL_DA_PONTE = 97;
const RUA_ALTA = 80;
const RUA_BAIXA = 4;
export const FUNDO_DO_RIO = -7;
/** Quanto a rua sobe na beira do rio. */
const MARGEM = 1.7;

/** De ré, o carro para aqui: atrás da largada não há mais jogo. */
export const COMECO = -30;
/** Fileiras de cancelas do pedágio coberto: onde o braço fecha a faixa, entre dois pilares. */
export const CANCELAS = [705.4, 741.4] as const;
export const COBERTURA = { de: 694, ate: 748, altura: 9 };
/** Vigas de viaduto que passam por cima da pista. */
export const PASSARELAS = [905, 1080, 1262, 1385] as const;
/** Pista elevada sobre a primeira travessa, com `ALTURA_DA_VIGA` metros livres embaixo. */
export const VIGA_DA_RUA = LADEIRAS + 8.5;
export const ALTURA_DA_VIGA = 7.6;
export const PORTICOS = [610, 1010, 1330, SALTO + 12] as const;
export const TORRES = [150, 470] as const;

/** Cruzamentos planos entre uma ladeira e outra: dali o carro sai voando. */
export const CRUZAMENTO = 17;
export const QUADRA = 92;
export const CRUZAMENTOS = Array.from({ length: 6 }, (_, i) => LADEIRAS + i * QUADRA);
/** Quanto o asfalto sobe do começo ao fim do cruzamento, em metros. */
const LOMBADA = 0.9;
/** O último cruzamento já é plano: logo depois dele a rua dobra. */
const QUADRAS_EM_LADEIRA = CRUZAMENTOS.length - 1;
const QUEDA_POR_QUADRA = (RUA_ALTA - RUA_BAIXA) / QUADRAS_EM_LADEIRA;

/** Esquina de 90 graus no pé das ladeiras, de frente para o paredão. */
export const ESQUINA = { de: CRUZAMENTOS[5]! + CRUZAMENTO + 3, ate: CRUZAMENTOS[5]! + CRUZAMENTO + 44, raio: 26 };

/** Cavaletes que fecham a rua do parque, logo depois da esquina. */
export const SEM_SAIDA = PARQUE + 3;

/**
 * Pedras no leito do rio, no caminho do carro: quem segue reto pelo meio bate na primeira. Ficam depois de onde pousa quem
 * entra na água com turbo, para dar tempo de ver e desviar. `alto` fica abaixo da câmera do fundo, que passa por cima delas.
 */
export const PEDRAS_DO_LEITO = [{ s: RIO + 122, u: 0.6, raio: 1.7, alto: 1.7 }, { s: RIO + 139, u: -8, raio: 1.6, alto: 1.7 }] as const;

/** Trechos de curva: metros e raio (positivo vira para a esquerda; 0 é reta). */
const CURVAS: [metros: number, raio: number][] = [
  [840, 0],
  [150, 340], [40, 0], [190, -300], [50, 0], [150, 320], [80, 0],
  [ESQUINA.de - SALTO, 0], [ESQUINA.ate - ESQUINA.de, -ESQUINA.raio], [COLINA - ESQUINA.ate, 0],
  [70, 95], [18, 0], [85, -72], [22, 0], [110, 84], [24, 0], [92, -90], [18, 0], [90, -105], [300, 0],
];

/** Altura do eixo da pista: pontos ligados por curvas suaves. */
const ALTURAS: [s: number, y: number][] = [
  [-200, NIVEL_DA_PONTE], [760, NIVEL_DA_PONTE], [980, NIVEL_DA_PONTE - 3], [1200, NIVEL_DA_PONTE], [1400, NIVEL_DA_PONTE - 1], [SALTO, NIVEL_DA_PONTE - 1],
];

const VAO = 1;
const ANTES = 200;

/** Subida da estrada da colina, com patamares nas curvas. */
function alturaDaColina(s: number): number {
  const t = limitar((s - COLINA - 20) / (MIRANTE - 30 - COLINA - 20), 0, 1);
  return RUA_BAIXA + 62 * (t * 0.86 + 0.14 * degrau(0, 1, t)) + 1.6 * Math.sin(t * 26) * Math.sin(t * Math.PI);
}

function alturaDaRua(s: number): number {
  if (s < LADEIRAS) return RUA_ALTA;
  if (s < LADEIRAS + QUADRAS_EM_LADEIRA * QUADRA) {
    const n = Math.floor((s - LADEIRAS) / QUADRA);
    const dentro = s - LADEIRAS - n * QUADRA;
    const base = RUA_ALTA - n * QUEDA_POR_QUADRA;
    if (dentro < CRUZAMENTO) {
      // O asfalto sobe um pouco no meio do cruzamento: é ele que joga o carro para cima.
      return base + LOMBADA * (dentro / CRUZAMENTO) ** 1.6;
    }
    const t = (dentro - CRUZAMENTO) / (QUADRA - CRUZAMENTO);
    // A ladeira começa de uma vez e chega macia no cruzamento de baixo.
    return base + LOMBADA * (1 - Math.min(1, t * 6)) - QUEDA_POR_QUADRA * (t < 0.82 ? t * 1.099 : 0.901 + 0.099 * (1 - ((1 - t) / 0.18) ** 2));
  }
  return RUA_BAIXA;
}

/** Altura do chão no eixo, sem as emendas entre os trechos. */
function alturaEm(s: number): number {
  if (s <= SALTO) {
    let i = 0;
    while (i + 2 < ALTURAS.length && ALTURAS[i + 1]![0] < s) i++;
    const [a, ya] = ALTURAS[i]!;
    const [b, yb] = ALTURAS[i + 1]!;
    // Rampa da obra no fim do viaduto.
    return misturar(ya, yb, degrau(a, b, s)) + 2.6 * limitar((s - SALTO + 26) / 26, 0, 1) ** 1.5;
  }
  // A margem empina: o carro voa antes de bater na água.
  if (s < RIO) return alturaDaRua(s) + MARGEM * limitar((s - RIO + 24) / 24, 0, 1) ** 1.5;
  if (s < SAIDA) {
    const desce = degrau(RIO - 4, RIO + 34, s);
    const sobe = limitar((s - (SAIDA - 52)) / 52, 0, 1);
    return misturar(RUA_BAIXA + MARGEM, FUNDO_DO_RIO, desce) + 0.5 * Math.sin((s - RIO) / 13) * desce * (1 - sobe) + (6.4 - FUNDO_DO_RIO) * sobe ** 1.35;
  }
  if (s < COLINA) return RUA_BAIXA;
  if (s <= MIRANTE) return alturaDaColina(s);
  return alturaDaColina(MIRANTE) - 62 * degrau(0, 6, s - MIRANTE);
}

/** Meia largura por onde o carro anda, da mureta ou da fachada até o eixo. */
const LARGURAS: [s: number, meia: number][] = [
  [-ANTES, 11.4], [560, 11.4], [670, 17], [770, 17], [860, 11.6], [1400, 11.6], [1440, 7.2], [SALTO, 7.2], [SALTO + 6, 10.6], [RIO, 10.6], [RIO + 40, 13],
  [SAIDA - 60, 13], [SAIDA - 30, 7.5], [SAIDA + 2, 7.5], [SAIDA + 3, 10.6], [COLINA - 40, 10.6], [COLINA + 20, 5.9], [MIRANTE - 40, 5.9], [MIRANTE, 9], [FIM, 9],
];

/** Pilares do pedágio coberto: separam as faixas e são sólidos. */
export const PILARES = CANCELAS.flatMap(s => [-11.3, -5.7, 0, 5.7, 11.3].map(u => ({ s, u, raio: 0.62 })));

export interface Lugar {
  s: number;
  /** Metros à direita do eixo. */
  u: number;
}

/** A pista inteira numa linha só, medida em metros: tudo na fase se acha por `s` e `u`. */
export class Percurso {
  readonly #n = Math.ceil((FIM + ANTES) / VAO) + 1;
  readonly #x = new Float64Array(this.#n);
  readonly #z = new Float64Array(this.#n);
  readonly #y = new Float64Array(this.#n);
  readonly #rumo = new Float64Array(this.#n);
  readonly #meia = new Float64Array(this.#n);

  constructor() {
    const curva = new Float64Array(this.#n);
    for (let i = 0; i < this.#n; i++) {
      let resta = i * VAO - ANTES;
      for (const [metros, raio] of CURVAS) {
        if (resta < 0) break;
        if (resta < metros) {
          curva[i] = raio ? 1 / raio : 0;
          break;
        }
        resta -= metros;
      }
    }
    // Entra e sai da curva aos poucos.
    const janela = 11;
    let rumo = 0;
    for (let i = 0; i < this.#n; i++) {
      let soma = 0;
      for (let k = -janela; k <= janela; k++) soma += curva[limitar(i + k, 0, this.#n - 1)]!;
      const s = i * VAO - ANTES;
      const c = soma / (janela * 2 + 1);
      this.#rumo[i] = rumo;
      if (i) {
        const meio = (rumo + this.#rumo[i - 1]!) / 2;
        this.#x[i] = this.#x[i - 1]! + Math.sin(meio) * VAO;
        this.#z[i] = this.#z[i - 1]! + Math.cos(meio) * VAO;
      }
      rumo += c * VAO;
      this.#y[i] = alturaEm(s);
      let k = 0;
      while (k + 2 < LARGURAS.length && LARGURAS[k + 1]![0] < s) k++;
      const [a, la] = LARGURAS[k]!;
      const [b, lb] = LARGURAS[k + 1]!;
      this.#meia[i] = misturar(la, lb, degrau(a, b, s));
    }
    // A pista começa em (0, 0).
    const i0 = ANTES / VAO;
    const [x0, z0] = [this.#x[i0]!, this.#z[i0]!];
    for (let i = 0; i < this.#n; i++) {
      this.#x[i] = this.#x[i]! - x0;
      this.#z[i] = this.#z[i]! - z0;
    }
  }

  #em(lista: Float64Array, s: number): number {
    const t = limitar((s + ANTES) / VAO, 0, this.#n - 1.001);
    const i = Math.floor(t);
    return lista[i]! + (lista[i + 1]! - lista[i]!) * (t - i);
  }

  rumo = (s: number) => this.#em(this.#rumo, s);
  meia = (s: number) => this.#em(this.#meia, s);
  /** Quanto o rumo muda por metro. Positivo vira para a esquerda. */
  curva = (s: number) => (this.rumo(s + 2) - this.rumo(s - 2)) / 4;

  /** Altura do chão. Emenda os metros com uma curva, para a roda não sentir degrau. */
  chao(s: number, u = 0): number {
    const t = limitar((s + ANTES) / VAO, 1, this.#n - 3.001);
    const i = Math.floor(t);
    const f = t - i;
    const y = this.#y;
    const [a, b, c, d] = [y[i - 1]!, y[i]!, y[i + 1]!, y[i + 2]!];
    // Num degrau de verdade (fim do viaduto) a curva passaria do ponto.
    const reto = Math.abs(c - b) > 0.8 || Math.abs(b - a) > 0.8 || Math.abs(d - c) > 0.8;
    const h = reto
      ? b + (c - b) * f
      : b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    return h + this.calcada(s, u) + this.inclinacao(s) * u;
  }

  /** Meio-fio: 14 cm na rua da cidade. */
  calcada(s: number, u: number): number {
    if (!naRua(s)) return 0;
    return 0.14 * degrau(MEIO_FIO - 0.1, MEIO_FIO + 0.12, Math.abs(u));
  }

  /** Curva inclinada para dentro, em metros por metro de largura. */
  inclinacao(s: number): number {
    const quanto = s > VIADUTO && s < SALTO - 30 ? 9 : s > COLINA && s < MIRANTE - 20 ? 1.6 : 0;
    return quanto ? limitar(this.curva(s) * quanto, -0.05, 0.05) : 0;
  }

  ponto<T extends { x: number; y: number; z: number }>(s: number, u: number, alvo: T): T {
    const r = this.rumo(s);
    alvo.x = this.#em(this.#x, s) - Math.cos(r) * u;
    alvo.z = this.#em(this.#z, s) + Math.sin(r) * u;
    alvo.y = this.chao(s, u);
    return alvo;
  }

  /** Acha `s` e `u` de um ponto, a partir de um `s` próximo. */
  achar(x: number, z: number, perto: number): Lugar {
    let s = perto;
    for (let i = 0; i < 4; i++) {
      const r = this.rumo(s);
      const [dx, dz] = [x - this.#em(this.#x, s), z - this.#em(this.#z, s)];
      const u = -dx * Math.cos(r) + dz * Math.sin(r);
      const anda = (dx * Math.sin(r) + dz * Math.cos(r)) / Math.max(0.3, 1 + u * this.curva(s));
      s = limitar(s + limitar(anda, -30, 30), -ANTES + 2, FIM - 2);
      if (Math.abs(anda) < 0.002) break;
    }
    const r = this.rumo(s);
    return { s, u: -(x - this.#em(this.#x, s)) * Math.cos(r) + (z - this.#em(this.#z, s)) * Math.sin(r) };
  }
}

export const MEIO_FIO = 7.4;
export const naRua = (s: number) => (s > SALTO + 2 && s < RIO - 30) || (s > SAIDA + 4 && s < COLINA - 20);
export const naAgua = (s: number) => s > RIO + 4 && s < SAIDA;
/** Superfície do rio. Só vale dentro do trecho do rio. */
export const NIVEL_DO_RIO = 0;
