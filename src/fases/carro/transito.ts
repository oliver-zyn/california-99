import { Vector3 } from 'three';
import { aproximar, limitar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { CARRO, type Carro } from './carro';
import {
  COLINA, CRUZAMENTO, CRUZAMENTOS, LADEIRAS, MIRANTE, PARQUE, PEDAGIO, type Percurso, PILARES, SAIDA, SALTO, VIADUTO,
} from './percurso';

export type Tipo = 'sedan' | 'cupe' | 'compacto' | 'picape' | 'perua' | 'esportivo' | 'jipe' | 'onibus' | 'caminhao' | 'policia';
export const TIPOS: Record<Tipo, { comprimento: number; largura: number; altura: number; massa: number }> = {
  sedan: { comprimento: 4.9, largura: 1.86, altura: 1.4, massa: 1 },
  cupe: { comprimento: 4.6, largura: 1.84, altura: 1.3, massa: 0.95 },
  compacto: { comprimento: 4.0, largura: 1.58, altura: 1.5, massa: 0.7 },
  picape: { comprimento: 5.0, largura: 1.92, altura: 1.72, massa: 1.2 },
  perua: { comprimento: 5.0, largura: 1.88, altura: 1.5, massa: 1.1 },
  esportivo: { comprimento: 4.4, largura: 1.88, altura: 1.18, massa: 0.9 },
  jipe: { comprimento: 4.2, largura: 1.86, altura: 1.85, massa: 1.2 },
  onibus: { comprimento: 11.6, largura: 2.55, altura: 3.3, massa: 4 },
  caminhao: { comprimento: 8.6, largura: 2.45, altura: 3.2, massa: 3 },
  policia: { comprimento: 4.9, largura: 1.86, altura: 1.55, massa: 1 },
};
const CARROS: readonly Tipo[] = ['sedan', 'cupe', 'compacto', 'picape', 'perua', 'esportivo', 'jipe', 'sedan', 'cupe', 'perua'];

/** Faixas da ponte e do viaduto, do eixo para a direita. À esquerda, as mesmas em contramão. */
export const FAIXAS = [2.05, 5.65, 9.25] as const;
export const FAIXA_DA_RUA = 2.25;
export const VAGA = 6.15;
/** Onde a ponte e o viaduto abrem para as alças: quem não vai saltar sai por elas. */
export const ALCAS = 1405;
/** Desvio lateral de quem segue pela alça. */
export const alca = (s: number) => (s < ALCAS ? 0 : 0.0042 * (s - ALCAS) ** 2);
/** Rua que cruza a da rosquinha. */
export const TRAVESSA = SAIDA + 122;

export interface Veiculo {
  tipo: Tipo;
  cor: number;
  s: number;
  u: number;
  /** Para onde aponta, a partir do sentido da pista: 0 vai com o jogador, PI vem contra. Positivo vira à direita. */
  rumo: number;
  v: number;
  /** Velocidade de cruzeiro. */
  passeio: number;
  faixa: number;
  estado: 'anda' | 'estacionado' | 'cruza' | 'vira' | 'batido';
  /** Deslize depois da batida, em m/s ao longo de `s` e de `u`, e giro. */
  ds: number;
  du: number;
  gira: number;
  y: number;
  /** Cambagem visual na manobra. */
  rola: number;
  freia: boolean;
  atento: boolean;
  buzinou: boolean;
  passou: boolean;
}

/** Quem já saiu de cena fica aqui. */
const FORA = -9999;
const ROSQUINHA_LIVRE = SAIDA + 20;
/** No pedágio a pista alarga e as faixas se afastam. */
export const abertura = (pista: Percurso, s: number) => (s > 560 && s < 860 ? pista.meia(s) / 11.4 : 1);

/** Quem vem na contramão ainda tem espaço para trocar de faixa antes do pedágio. */
const ANTES_DOS_PILARES = Math.max(...PILARES.map(p => p.s)) + 62;

export const JANELA = { atras: 70, frente: 430 };

const normal = new Vector3();
const contra = new Vector3();
const meu = new Vector3();
const dele = new Vector3();

/** Carros que andam, seguem o da frente, trocam de faixa e desviam. Nascem todos no sorteio da semente. */
export class Transito {
  readonly veiculos: Veiculo[] = [];
  /** Os que estão perto do jogador neste passo. */
  readonly perto: Veiculo[] = [];
  aoBater: (impacto: number, v: Veiculo, ponto: Vector3) => void = () => undefined;
  aoPassar: (v: Veiculo, folga: number) => void = () => undefined;
  aoBuzinar: (v: Veiculo) => void = () => undefined;

  constructor(
    private readonly pista: Percurso,
    semente: number,
  ) {
    const s = new Sorteio(semente * 31 + 5);
    const por = (tipo: Tipo, onde: number, u: number, estado: Veiculo['estado'], passeio: number, rumo = 0, faixa = u) =>
      this.veiculos.push({
        tipo, cor: s.valor(), s: onde, u, rumo, v: passeio, passeio, faixa, estado,
        ds: 0, du: 0, gira: 0, y: 0, rola: 0, freia: false, atento: s.chance(0.72), buzinou: false, passou: false,
      });
    const sortear = (grande: number): Tipo => (s.chance(grande) ? s.escolher(['onibus', 'caminhao'] as const) : s.escolher(CARROS));

    FAIXAS.forEach((u, i) => {
      for (let z = 62 + i * 27 + s.entre(0, 30); z < ALCAS - 40; z += z < VIADUTO ? s.entre(74, 124) : s.entre(100, 156)) {
        por(sortear(i === 2 ? 0.18 : 0.06), z, u * abertura(pista, z), 'anda', [29, 26, 22.5][i]! + s.entre(-1.5, 1.5), 0, u);
      }
      for (let z = 40 + i * 19 + s.entre(0, 26); z < SALTO; z += s.entre(52, 98)) {
        por(sortear(i === 2 ? 0.2 : 0.07), z, -u * abertura(pista, z) - alca(z), 'anda', [26, 24, 21][i]! + s.entre(-1.5, 1.5), Math.PI, -u);
      }
    });

    // Cidade: mão dupla, carros parados junto do meio-fio e quem atravessa os cruzamentos.
    // Quem vai vira no penúltimo cruzamento: depois dele a rua não tem saída.
    for (let z = LADEIRAS + 8; z < CRUZAMENTOS.at(-2)! - 10; z += s.entre(62, 105)) por(s.chance(0.12) ? 'policia' : sortear(0.05), z, FAIXA_DA_RUA + 0.5, 'anda', s.entre(11, 14));
    for (let z = LADEIRAS + 33; z < PARQUE - 30; z += s.entre(58, 96)) por(sortear(0.05), z, -FAIXA_DA_RUA - 0.5, 'anda', s.entre(11, 15), Math.PI);
    CRUZAMENTOS.slice(0, -1).forEach((c, i) => {
      for (const lado of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          if (s.chance(0.25)) continue;
          por(sortear(0.12), c + (lado > 0 ? 4.6 : 12.4), lado * (15 + k * 17 + s.entre(0, 9)), 'cruza', s.entre(7, 10), lado > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
        for (let z = c + CRUZAMENTO + 9; z < CRUZAMENTOS[i + 1]! - 8; z += s.entre(6.4, 15)) {
          if (s.chance(0.4)) por(s.escolher(CARROS), z, lado * VAGA, 'estacionado', 0, lado > 0 ? 0 : Math.PI);
        }
      }
    });
    for (let z = SALTO + 34; z < CRUZAMENTOS[0]! - 10; z += s.entre(9, 22)) {
      if (s.chance(0.5)) por(s.escolher(CARROS), z, -VAGA, 'estacionado', 0, Math.PI);
    }
    for (let z = ROSQUINHA_LIVRE; z < TRAVESSA - 8; z += s.entre(8, 18)) if (s.chance(0.4)) por(s.escolher(CARROS), z, -VAGA, 'estacionado', 0, Math.PI);
    por(s.escolher(CARROS), TRAVESSA + 4.6, 24, 'cruza', 8, -Math.PI / 2);

    // Colina: pouca gente, nos dois sentidos.
    for (let z = COLINA + 60; z < MIRANTE - 130; z += s.entre(120, 190)) por(s.escolher(CARROS), z, 2.7, 'anda', s.entre(15, 18));
    for (let z = COLINA + 110; z < MIRANTE - 60; z += s.entre(105, 165)) por(s.escolher(CARROS), z, -2.7, 'anda', s.entre(15, 18), Math.PI);

    // Em volta da largada, para a pista vista do alto da torre já estar cheia.
    for (const [i, u] of [2.05, 9.25, 5.65].entries()) {
      for (let z = -58 + i * 9; z < (u === 5.65 ? -12 : 52); z += s.entre(24, 36)) por(sortear(0.12), z, u, 'anda', s.entre(22, 27));
      for (let z = -60 + i * 11; z < 30; z += s.entre(26, 42)) por(sortear(0.12), z, -u, 'anda', s.entre(22, 26), Math.PI);
    }
  }

  /** Ninguém nesta faixa entre um pouco atrás e uns 30 m adiante. */
  livre(s: number, u: number): boolean {
    return this.veiculos.every(o => Math.abs(o.u - u) > 2.2 || o.s < s - 12 || o.s > s + 32);
  }

  /** Tira do caminho quem estiver onde o jogador vai aparecer. */
  abrir(s: number, u: number): void {
    for (const o of this.veiculos) if (Math.abs(o.u - u) < 2.4 && o.s > s - 13 && o.s < s + 26) o.s = FORA;
  }

  /** `fantasma`: o jogador acabou de voltar e ainda não bate em ninguém. */
  passo(dt: number, carro: Carro, fantasma = false): void {
    this.perto.length = 0;
    const eu = carro.lugar.s;
    for (const v of this.veiculos) if (v.s > eu - JANELA.atras && v.s < eu + JANELA.frente) this.perto.push(v);
    for (const v of this.perto) {
      if (v.estado === 'batido') this.#escorregar(v, dt);
      else if (v.estado === 'cruza') this.#cruzar(v, dt, carro);
      else if (v.estado === 'vira') this.#virar(v, dt);
      else if (v.estado === 'anda') this.#andar(v, dt, carro);
      v.y = this.altura(v.s, v.u);
      if (!fantasma) this.#encontrar(v, carro);
    }
  }

  /** As alças seguem na altura do viaduto quando a pista principal acaba. */
  altura(s: number, u: number): number {
    const naAlca = s > ALCAS && s < SALTO + 60 && Math.abs(u) > 11;
    return naAlca ? this.pista.chao(Math.min(s, ALCAS + 66)) : this.pista.chao(s, limitar(u, -14, 14));
  }

  #andar(v: Veiculo, dt: number, carro: Carro): void {
    const ida = Math.abs(v.rumo) < Math.PI / 2;
    const sentido = ida ? 1 : -1;
    const { comprimento } = TIPOS[v.tipo];
    let alvo = v.passeio;
    let atras = 0;
    for (const o of this.perto) {
      if (o === v || o.estado === 'cruza') continue;
      const d = (o.s - v.s) * sentido;
      const meio = (comprimento + TIPOS[o.tipo].comprimento) / 2;
      if (Math.abs(o.u - v.u) > 1.9) continue;
      if (d > 0 && d < 34) {
        const folga = d - meio - 3;
        alvo = Math.min(alvo, Math.max(0, (Math.abs(o.rumo - v.rumo) < 1 && o.estado === 'anda' ? o.v : 0) + folga * 0.9));
      }
      if (d < 0) atras = Math.max(atras, d);
    }

    // O jogador chegando: quem está atento abre espaço; quem vem contra foge para o lado.
    const d = (carro.lugar.s - v.s) * sentido;
    // Onde a pista alarga, a mesma faixa fica mais longe do eixo: compara os dois na largura daqui.
    const largura = abertura(this.pista, v.s);
    const lado = (carro.lugar.u / abertura(this.pista, carro.lugar.s)) * largura - v.u;
    const chega = carro.velocidade.length() - v.v;
    if (ida && d < -6 && d > -52 && Math.abs(lado) < 1.8 && chega > 9 && v.atento && !v.buzinou) {
      const outra = this.#faixaLivre(v, carro);
      if (outra !== null) v.faixa = outra;
      v.buzinou = true;
    }
    const noPedagio = v.s > 690 && v.s < 1040;
    const vemDeFrente = !ida && d > 0 && Math.abs(lado) < 2.1;
    if (vemDeFrente && d < 78) {
      if (!v.buzinou) this.aoBuzinar(v);
      v.buzinou = true;
      // Onde a pista estreita sobra mais folga: o carro demora a acompanhar a mureta.
      const borda = this.pista.meia(v.s) - TIPOS[v.tipo].largura / 2 - (largura > 1 ? 1.6 : 0.5);
      if (!noPedagio) v.faixa = limitar(v.u - (Math.sign(lado) || 1) * 3.2, -borda, Math.min(borda, 0.2)) / largura;
      alvo *= 0.55;
    } else if (!ida && d < -4) v.faixa = Math.min(v.faixa, -FAIXA_DA_RUA);
    if (!ida && noPedagio) {
      // Entre os pilares só cabe a faixa inteira: foge para outra bem antes deles, e lá dentro não troca.
      const foge = vemDeFrente && d < 260 && v.s > ANTES_DOS_PILARES;
      const livres = foge ? FAIXAS.filter(f => Math.abs(-f * largura - v.u - lado) > 2.6) : FAIXAS;
      v.faixa = -livres.reduce((a, b) => (Math.abs(b + v.faixa) < Math.abs(a + v.faixa) ? b : a));
    }
    // Quem vai no mesmo sentido também não atropela o jogador parado.
    if (d > 0 && d < 26 && Math.abs(lado) < 1.9) alvo = Math.min(alvo, Math.max(0, carro.velocidade.length() * 0.8 + (d - 8) * 0.8));

    v.freia = alvo < v.v - 1.5;
    v.v = aproximar(v.v, alvo, v.freia ? 3 : 0.9, dt);

    const desvio = v.s > ALCAS && v.s < SALTO + 40 ? alca(v.s) * Math.sign(v.faixa) : 0;
    const mira = v.faixa * largura + desvio;
    const quer = limitar((mira - v.u) * 0.09, -0.2, 0.2);
    const base = ida ? 0 : Math.PI;
    const torce = (ida ? quer : -quer) + (desvio ? Math.atan(0.0084 * (v.s - ALCAS)) * Math.sign(v.faixa) : 0);
    v.rola = aproximar(v.rola, (torce - (v.rumo - base)) * 0.3, 5, dt);
    v.rumo = aproximar(v.rumo, base + torce, 3.4, dt);
    v.s += Math.cos(v.rumo) * v.v * dt;
    v.u += Math.sin(v.rumo) * v.v * dt;
    if (Math.abs(v.u) > 48) v.s = FORA;

    if (v.s > LADEIRAS - 30 && v.s < MIRANTE) {
      // Rua sem saída, topo da ladeira e beira da rosquinha: vira na travessa.
      const ultima = CRUZAMENTOS.at(-2)!;
      if (ida && v.s < PARQUE && v.s > ultima + 3) this.#comecarVirada(v, 1);
      if (!ida && v.s < CRUZAMENTOS[0]! + 13 && v.s < PARQUE) this.#comecarVirada(v, -1);
      if (!ida && v.s > SAIDA && v.s < TRAVESSA + 13) this.#comecarVirada(v, -1);
    }
    if (ida && v.s > MIRANTE - 70) v.v = 0;
  }

  #comecarVirada(v: Veiculo, sentido: 1 | -1): void {
    v.estado = 'vira';
    v.faixa = sentido;
  }

  /** Curva fechada para a própria direita até sumir na travessa. */
  #virar(v: Veiculo, dt: number): void {
    const alvo = v.faixa > 0 ? Math.PI / 2 : Math.PI * 1.5;
    v.v = aproximar(v.v, 7, 2, dt);
    v.rumo = aproximar(v.rumo, alvo, 1.7, dt);
    v.s += Math.cos(v.rumo) * v.v * dt;
    v.u += Math.sin(v.rumo) * v.v * dt;
    if (Math.abs(v.u) > 85) v.s = FORA;
  }

  #cruzar(v: Veiculo, dt: number, carro: Carro): void {
    const sentido = Math.sin(v.rumo) > 0 ? 1 : -1;
    const falta = v.s - carro.lugar.s;
    const tempo = falta / Math.max(6, carro.velocidade.length());
    // Espera na esquina se o jogador vem vindo; quem já entrou termina de passar.
    const naEsquina = v.u * sentido < -8.4 && v.u * sentido > -15;
    const vem = tempo > -0.4 && tempo < 2.4;
    let alvo = naEsquina && vem ? 0 : v.passeio;
    if (tempo > 5) alvo = naEsquina ? 0 : Math.min(alvo, v.passeio);
    for (const o of this.perto) {
      if (o === v || Math.abs(o.s - v.s) > 2.2 || o.estado === 'estacionado') continue;
      const d = (o.u - v.u) * sentido;
      if (d > 0 && d < 9) alvo = Math.min(alvo, Math.max(0, d - 6.5));
    }
    v.freia = alvo < v.v - 0.5;
    v.v = aproximar(v.v, alvo, v.freia ? 4 : 1.6, dt);
    v.u += sentido * v.v * dt;
    if (v.u * sentido > 85) v.s = FORA;
  }

  #escorregar(v: Veiculo, dt: number): void {
    v.s += v.ds * dt;
    v.u += v.du * dt;
    v.rumo += v.gira * dt;
    const atrito = Math.exp(-1.5 * dt);
    v.ds *= atrito;
    v.du *= atrito;
    v.gira *= Math.exp(-1.9 * dt);
    v.v = Math.hypot(v.ds, v.du);
    v.rola = aproximar(v.rola, limitar(v.du * 0.02, -0.12, 0.12), 6, dt);
    const borda = this.pista.meia(v.s) - TIPOS[v.tipo].largura * 0.62;
    if (Math.abs(v.u) > borda && Math.abs(v.u) < borda + 3) {
      v.u = Math.sign(v.u) * borda;
      v.du *= -0.35;
      v.ds *= 0.9;
    }
  }

  /** Faixa vizinha no mesmo sentido, sem ninguém do lado nem na frente do jogador. */
  #faixaLivre(v: Veiculo, carro: Carro): number | null {
    if (v.s > VIADUTO - 180 && v.s < PEDAGIO + 130) return null;
    const lista = v.s < ALCAS - 60 ? FAIXAS : [];
    for (const f of lista) {
      const longe = Math.abs(f - v.u);
      if (longe < 1 || longe > 4.2 || Math.abs(f - carro.lugar.u) < 2.2) continue;
      if (this.perto.every(o => o === v || Math.abs(o.u - f) > 1.8 || Math.abs(o.s - v.s) > 17)) return f;
    }
    // Sem faixa ao lado, ao menos encosta.
    return v.s > COLINA ? v.u + 0.9 : null;
  }

  /** Batida entre o jogador e um carro, com três bolas em cada um. */
  #encontrar(v: Veiculo, carro: Carro): void {
    const { comprimento, largura, altura, massa } = TIPOS[v.tipo];
    const ds = v.s - carro.lugar.s;
    if (Math.abs(ds) > comprimento / 2 + 4) return;
    if (Math.abs(v.u - carro.lugar.u) > comprimento / 2 + 4) return;
    if (!v.passou && ds < -1 && v.estado === 'anda') {
      v.passou = true;
      this.aoPassar(v, Math.abs(v.u - carro.lugar.u) - largura / 2 - CARRO.meiaLargura);
    }
    if (carro.posicao.y > v.y + altura - 0.15 || carro.posicao.y < v.y - 2) return;

    this.pista.ponto(v.s, v.u, dele);
    const rumoDele = this.pista.rumo(v.s) - v.rumo;
    const raioDele = largura / 2;
    const bolas = Math.max(3, Math.round(comprimento / largura) + 1);
    const vao = comprimento / 2 - raioDele;
    let fundo = 0;
    for (const a of [-1.4, 0, 1.42]) {
      const mx = carro.posicao.x + Math.sin(carro.rumo) * a;
      const mz = carro.posicao.z + Math.cos(carro.rumo) * a;
      for (let i = 0; i < bolas; i++) {
        const b = -vao + (2 * vao * i) / (bolas - 1);
        const dx = mx - dele.x - Math.sin(rumoDele) * b;
        const dz = mz - dele.z - Math.cos(rumoDele) * b;
        const d = Math.hypot(dx, dz);
        const entra = raioDele + CARRO.meiaLargura - d;
        if (entra <= fundo || d < 1e-4) continue;
        fundo = entra;
        normal.set(dx / d, 0, dz / d);
        meu.set(mx - normal.x * CARRO.meiaLargura, carro.posicao.y + 0.6, mz - normal.z * CARRO.meiaLargura);
      }
    }
    if (!fundo) return;
    carro.posicao.addScaledVector(normal, fundo);
    const batido = v.estado === 'batido';
    const r = this.pista.rumo(v.s);
    const [vs, vu] = batido ? [v.ds, v.du] : [Math.cos(v.rumo) * v.v, Math.sin(v.rumo) * v.v];
    contra.set(Math.sin(r) * vs - Math.cos(r) * vu, 0, Math.cos(r) * vs + Math.sin(r) * vu);
    const impacto = carro.bater(normal, contra, massa / (1 + massa));
    if (impacto <= 0) return;
    // Raspão não tira ninguém da rua; pancada solta o carro.
    if (impacto > 3.2 || batido) {
      const leva = (impacto * 1.1) / (1 + massa);
      const paraS = -(normal.x * Math.sin(r) + normal.z * Math.cos(r)) * leva;
      const paraU = -(-normal.x * Math.cos(r) + normal.z * Math.sin(r)) * leva;
      v.estado = 'batido';
      v.ds = vs + paraS;
      v.du = vu + paraU + Math.sign(v.u - carro.lugar.u || 1) * Math.min(2.4, impacto * 0.12);
      v.gira = limitar(v.gira + (Math.sign(v.u - carro.lugar.u) || 1) * impacto * 0.11, -4, 4) / (0.6 + massa * 0.4);
    }
    this.aoBater(impacto, v, meu);
  }
}

