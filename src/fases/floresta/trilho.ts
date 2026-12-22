import { Quaternion, Vector3 } from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Metros entre as amostras da linha. */
const PASSO_DA_LINHA = 0.25;

export type Ramo = -1 | 1;

interface Linha {
  /** x, y, z, rumo, subida: cinco números por amostra. */
  dados: Float64Array;
  comprimento: number;
}

/** Ponto do trilho com tudo o que o carrinho e a mina precisam. */
export interface PontoDoTrilho {
  posicao: Vector3;
  /** Direção no chão: 0 olha para +Z, positivo vira para +X (a esquerda de quem vai). */
  rumo: number;
  /** Ângulo de subida, em radianos. */
  subida: number;
  /** Curva por metro, no chão. Positiva vira para a esquerda. */
  curva: number;
  /** Quanto o trilho dobra para baixo por metro. Positivo é crista. */
  crista: number;
}

export type Perigo = { tipo: 'viga' | 'pedra'; s: number };

const novoPonto = (): PontoDoTrilho => ({ posicao: new Vector3(), rumo: 0, subida: 0, curva: 0, crista: 0 });

/** Vão sem trilho, com rampa antes. */
export const VAO = { rampa: 13, comprimento: 11 };
const RAMO = { comprimento: 92, abre: 0.5, sobe: 0.055 };

/** A linha da mina: um tronco, dois ramos que se juntam de novo, o salto e a saída. Só contas. */
export class Trilho {
  /** Metros em que cada parte começa. */
  readonly bifurca: number;
  readonly junta: number;
  readonly vao: number;
  readonly fim: number;
  readonly perigos: readonly Perigo[];
  readonly lampadas: readonly { s: number; ramo: Ramo; lado: Ramo }[];
  /** O ramo com a estrela. */
  readonly ramoDaEstrela: Ramo;
  readonly #linhas: { comum: Linha; esquerda: Linha; direita: Linha; volta: Linha };

  constructor(semente: number, inicio: Vector3) {
    const s = new Sorteio(semente * 31 + 5);
    const espelho = s.chance(0.5) ? 1 : -1;
    const g = (graus: number) => (graus * espelho * Math.PI) / 180;
    // comprimento, giro, subida no fim do trecho
    const comum = tracar(inicio, 0, -0.03, [
      [26, 0, -0.1],
      [58, g(62), -0.1],
      [24, 0, -0.05],
      [66, g(-88), -0.09],
      [34, 0, -0.03],
    ]);
    this.bifurca = comum.comprimento;
    const bifurcacao = this.#fimDe(comum);
    const ramo = (lado: Ramo) =>
      tracarLivre(bifurcacao, RAMO.comprimento, t => [
        bifurcacao.rumo - lado * RAMO.abre * Math.sin(t * Math.PI * 2),
        bifurcacao.subida + lado * espelho * RAMO.sobe * Math.sin(t * Math.PI * 2) - 0.05 * Math.sin(t * Math.PI),
      ]);
    const [esquerda, direita] = [ramo(-1), ramo(1)];
    this.junta = this.bifurca + RAMO.comprimento;
    const volta = this.#fimDe(direita);
    const depois = tracar(volta.posicao, volta.rumo, volta.subida, [
      [26, 0, -0.15],
      [VAO.rampa, 0, 0.17],
      [VAO.comprimento, 0, -0.34],
      [26, 0, -0.06],
      [56, g(56), -0.08],
      [48, g(-30), -0.04],
      [26, 0, 0.03],
    ]);
    this.vao = this.junta + 26 + VAO.rampa;
    this.fim = this.junta + depois.comprimento;
    this.#linhas = { comum, esquerda, direita, volta: depois };
    this.ramoDaEstrela = s.chance(0.5) ? 1 : -1;

    const j = this.junta;
    const vao = this.vao + VAO.comprimento;
    this.perigos = [
      { tipo: 'viga', s: 97 + s.entre(-3, 3) },
      { tipo: 'pedra', s: this.bifurca - 14 },
      { tipo: this.ramoDaEstrela === 1 ? 'viga' : 'pedra', s: j - 30 },
      { tipo: 'pedra', s: vao + 34 + s.entre(-2, 2) },
      { tipo: 'viga', s: vao + 98 + s.entre(-4, 4) },
    ];
    const lampadas: { s: number; ramo: Ramo; lado: Ramo }[] = [];
    let lado: Ramo = 1;
    for (let m = 5; m < this.fim - 6; m += 13.5) {
      if (m > this.vao - 3 && m < vao + 3) continue;
      lado = lado === 1 ? -1 : 1;
      lampadas.push({ s: m, ramo: 1, lado });
      if (m > this.bifurca && m < this.junta) lampadas.push({ s: m + 4, ramo: -1, lado: lado === 1 ? -1 : 1 });
    }
    this.lampadas = lampadas;
  }

  #fimDe(linha: Linha): PontoDoTrilho {
    return ler(linha, linha.comprimento, novoPonto());
  }

  /** Ponto a `s` metros do começo, indo pelo `ramo` escolhido. Fora das pontas, segue reto. */
  em(s: number, ramo: Ramo, saida = novoPonto()): PontoDoTrilho {
    const { comum, esquerda, direita, volta } = this.#linhas;
    if (s < this.bifurca) return ler(comum, s, saida);
    if (s < this.junta) return ler(ramo === 1 ? direita : esquerda, s - this.bifurca, saida);
    return ler(volta, s - this.junta, saida);
  }

  noVao(s: number): boolean {
    return s > this.vao && s < this.vao + VAO.comprimento;
  }
}

/** Direita de quem viaja no rumo dado. */
export const direitaDe = (rumo: number, saida = new Vector3()) => saida.set(-Math.cos(rumo), 0, Math.sin(rumo));

const CIMA = new Vector3(0, 1, 0);
const LADO = new Vector3(1, 0, 0);
const FRENTE = new Vector3(0, 0, 1);
const giro = new Quaternion();

/** Giro de quem viaja no rumo, na subida e tombado `rolagem` radianos para a direita. */
export function giroNoTrilho(rumo: number, subida: number, rolagem: number, saida: Quaternion): Quaternion {
  saida.setFromAxisAngle(CIMA, rumo);
  saida.multiply(giro.setFromAxisAngle(LADO, -subida));
  return saida.multiply(giro.setFromAxisAngle(FRENTE, rolagem));
}

function tracar(inicio: Vector3, rumo: number, subida: number, trechos: [metros: number, giro: number, subida: number][]): Linha {
  const total = trechos.reduce((soma, t) => soma + t[0], 0);
  return tracarLivre({ posicao: inicio }, total, t => {
    const s = t * total;
    let [r, p, m] = [rumo, subida, 0];
    for (const [l, g, alvo] of trechos) {
      const k = degrau(m, m + l, s);
      r += g * k;
      p = misturar(p, alvo, k);
      m += l;
    }
    return [r, p];
  });
}

function tracarLivre(inicio: { posicao: Vector3 }, comprimento: number, angulos: (t: number) => [rumo: number, subida: number]): Linha {
  const n = Math.round(comprimento / PASSO_DA_LINHA);
  const dados = new Float64Array((n + 1) * 5);
  let { x, y, z } = inicio.posicao;
  for (let i = 0; i <= n; i++) {
    const [rumo, subida] = angulos(i / n);
    dados.set([x, y, z, rumo, subida], i * 5);
    // Anda pelo ângulo do meio do passo, para a linha não sair pela tangente.
    const [rm, sm] = angulos(Math.min(1, (i + 0.5) / n));
    x += Math.sin(rm) * Math.cos(sm) * PASSO_DA_LINHA;
    y += Math.sin(sm) * PASSO_DA_LINHA;
    z += Math.cos(rm) * Math.cos(sm) * PASSO_DA_LINHA;
  }
  return { dados, comprimento };
}

function ler({ dados, comprimento }: Linha, s: number, saida: PontoDoTrilho): PontoDoTrilho {
  const n = dados.length / 5 - 1;
  const k = (limitar(s, 0, comprimento) / comprimento) * n;
  const i = Math.min(n - 1, Math.floor(k));
  const t = k - i;
  const em = (c: number, j = i) => misturar(dados[j * 5 + c]!, dados[(j + 1) * 5 + c]!, t);
  saida.posicao.set(em(0), em(1), em(2));
  saida.rumo = em(3);
  saida.subida = em(4);
  const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
  const metros = (b - a) * PASSO_DA_LINHA || 1;
  saida.curva = (em(3, b) - em(3, a)) / metros;
  saida.crista = -(em(4, b) - em(4, a)) / metros;
  const fora = s - limitar(s, 0, comprimento);
  if (fora) {
    saida.posicao.x += Math.sin(saida.rumo) * Math.cos(saida.subida) * fora;
    saida.posicao.y += Math.sin(saida.subida) * fora;
    saida.posicao.z += Math.cos(saida.rumo) * Math.cos(saida.subida) * fora;
  }
  return saida;
}
