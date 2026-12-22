import { Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

/**
 * Trechos ao longo de +Z, em metros: a boca escura, a fenda de teto fechado, a água aberta sem chão à vista, o
 * naufrágio e a mata de algas e pedras.
 */
export const FENDA = 12;
export const BAIA = 56;
export const NAUFRAGIO = 124;
export const FLORESTA = 158;
export const FIM = 214;
export const COMECO = -16;
/** A superfície da água fica em Y = 0. Quem nada para bem abaixo dela, onde ela já sumiu no azul. */
export const TETO = -15;
/** Na água aberta o chão está fundo demais para se ver: ninguém desce além daqui. */
export const SOLEIRA = -42;

type Chave = readonly [z: number, valor: number];

/** Meia largura da passagem. */
const LARGURAS: Chave[] = [
  [-26, 2], [-14, 9], [-2, 11], [8, 7.5], [16, 4.4], [46, 3.4], [56, 3.6], [62, 24], [72, 38], [118, 36], [146, 26],
  [162, 20], [198, 19], [210, 10], [222, 0],
];
const PISOS: Chave[] = [
  [-20, -31], [0, -32], [20, -34], [50, -34.5], [58, -37], [70, -80], [108, -80], [128, -38.5], [160, -37.5], [214, -35.5],
];

function entreChaves(chaves: readonly Chave[], z: number): number {
  if (z <= chaves[0]![0]) return chaves[0]![1];
  for (let i = 1; i < chaves.length; i++) {
    const [z1, v1] = chaves[i]!;
    if (z > z1) continue;
    const [z0, v0] = chaves[i - 1]!;
    return misturar(v0, v1, degrau(z0, z1, z));
  }
  return chaves[chaves.length - 1]![1];
}

/** Pedra redonda, de eixos alinhados ao mundo: é a forma que segura o jogador e a câmera. */
export interface Pedra {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  /** Qual das malhas usar e quanto girar o desenho. */
  forma: number;
}

export interface Lugar {
  x: number;
  y: number;
  z: number;
}

const FOLGA_DO_CAMINHO = 2.6;
/** Até onde se sobe dentro da fenda, um pouco antes de as paredes se tocarem. */
const TETO_DA_FENDA = -23.5;

/** O fundo do mar inteiro como contas: o desenho, o jogador, o tubarão e a câmera leem as mesmas. */
export class Fundo {
  readonly pedras: Pedra[] = [];
  readonly estrelas: Lugar[] = [];
  /** Frestas que soltam bolhas de ar. */
  readonly bolsoes: Lugar[] = [];

  constructor(readonly semente: number) {
    this.#sortear();
  }

  centro(z: number): number {
    const s = this.semente % 97;
    // Na fenda a passagem quase não vira: a fresta azul do fim fica à vista desde a boca.
    const calmo = degrau(BAIA - 4, BAIA + 34, z) * (1 - degrau(FIM - 26, FIM, z));
    return (Math.sin(z / 31 + s) * 4.2 + Math.sin(z / 13 + s * 2.1) * 1.5) * calmo + Math.sin(z / 17 + s) * 0.7 * degrau(4, 20, z) * (1 - calmo);
  }

  meiaLargura(z: number): number {
    return entreChaves(LARGURAS, z);
  }

  /** Onde o robô e as estrelas passam: um fio livre de pedra do começo ao fim. */
  caminho(z: number): number {
    const largo = this.meiaLargura(z);
    return this.centro(z) + ruido(z / 34, 3.3, this.semente + 9) * Math.max(0, largo - 5) * 0.55;
  }

  /** Quanto o teto da fenda está fechado em `z`, de 0 a 1. */
  fecha(z: number): number {
    return degrau(FENDA - 4, FENDA + 6, z) * (1 - degrau(BAIA - 5, BAIA + 2, z));
  }

  /** Distância do centro até a parede na altura `y`. Ela tem barrigas; na fenda as duas se encontram no alto. */
  parede(z: number, y: number, lado: number): number {
    const w = this.meiaLargura(z);
    const s = this.semente + (lado > 0 ? 40 : 60);
    const barriga = Math.min(3.4, w * 0.3);
    const h = y - entreChaves(PISOS, z);
    const alto = limitar(h / 26, 0, 1);
    const fecha = this.fecha(z);
    return (
      (w +
      alto * alto * Math.min(4, w * 0.35) +
      ruido(z / 7.5, y / 5.2, s) * barriga +
      Math.abs(ruido(z / 3.1, y / 2.6, s + 3)) * Math.min(0.9, w * 0.14)) *
        (1 - fecha * degrau(5, 13.5, h)) -
      fecha * degrau(10, 14, h) * 1.2
    );
  }

  altura(x: number, z: number): number {
    const u = Math.abs(x - this.centro(z));
    const w = this.meiaLargura(z);
    const beira = degrau(w * 0.45, w + 2, u);
    return (
      entreChaves(PISOS, z) +
      fractal(x / 19, z / 19, 3, this.semente + 5) * 2.6 +
      Math.abs(ruido(x / 6, z / 4.4, this.semente + 6)) * 0.8 +
      beira * Math.min(4.5, w * 0.5)
    );
  }

  /** O mais fundo a que se chega: o chão ou, na água aberta, o limite antes do escuro. */
  piso(x: number, z: number): number {
    return Math.max(this.altura(x, z), SOLEIRA);
  }

  normalDoPiso(x: number, z: number, alvo: Vector3): Vector3 {
    const e = 0.4;
    return alvo
      .set(this.altura(x - e, z) - this.altura(x + e, z), 2 * e, this.altura(x, z - e) - this.altura(x, z + e))
      .normalize();
  }

  /**
   * Tira a bola de raio `raio` de dentro do chão, das paredes e das pedras. Muda `p` e soma em
   * `normal` a direção do empurrão. Diz se encostou em algo.
   */
  empurrar(p: Vector3, raio: number, normal?: Vector3): boolean {
    if (!this.#afastar(p, raio, normal)) return false;
    // Onde pedra e parede se cruzam, sair de uma entra na outra: repete até ficar livre das duas.
    for (let i = 0; i < 24 && this.#afastar(p, raio, normal); i++);
    return true;
  }

  #afastar(p: Vector3, raio: number, normal?: Vector3): boolean {
    let bateu = false;
    const soma = (x: number, y: number, z: number) => {
      bateu = true;
      if (normal) normal.set(normal.x + x, normal.y + y, normal.z + z);
    };
    for (const r of this.pedras) {
      const [ax, ay, az] = [r.rx + raio, r.ry + raio, r.rz + raio];
      const [dx, dy, dz] = [(p.x - r.x) / ax, (p.y - r.y) / ay, (p.z - r.z) / az];
      const k = Math.hypot(dx, dy, dz);
      if (k >= 1) continue;
      if (k < 1e-4) {
        p.y = r.y + ay;
        soma(0, 1, 0);
        continue;
      }
      p.set(r.x + (dx / k) * ax, r.y + (dy / k) * ay, r.z + (dz / k) * az);
      const n = Math.hypot(dx / ax, dy / ay, dz / az);
      soma(dx / ax / n, dy / ay / n, dz / az / n);
    }
    if (p.z < COMECO) {
      p.z = COMECO;
      soma(0, 0, 1);
    }
    if (p.z > FIM) {
      p.z = FIM;
      soma(0, 0, -1);
    }
    const c = this.centro(p.z);
    const lado = p.x > c ? 1 : -1;
    // A parede é medida na vizinhança, para a barriga ao lado não entrar no corpo.
    let limite = Infinity;
    for (const d of [-0.8, 0, 0.8]) {
      limite = Math.min(limite, this.parede(p.z + d * raio, p.y, lado), this.parede(p.z, p.y + d * raio, lado));
    }
    limite = Math.max(0.4, limite - raio);
    if (Math.abs(p.x - c) > limite) {
      p.x = c + lado * limite;
      soma(-lado, 0, 0);
    }
    // Desce antes de as paredes se juntarem: entre as duas não sobra canto dentro da pedra.
    const teto = misturar(4, TETO_DA_FENDA, degrau(0, 0.45, this.fecha(p.z))) - raio;
    if (p.y > teto) {
      p.y = teto;
      soma(0, -1, 0);
    }
    const chao = this.piso(p.x, p.z) + raio;
    if (p.y < chao) {
      p.y = chao;
      soma(0, 1, 0);
    }
    return bateu;
  }

  /** Quanto dá para andar de `de` até `ate` sem que uma bola de raio `raio` encoste em nada, de 0 a 1. */
  alcance(de: Vector3, ate: Vector3, raio: number): number {
    const passos = Math.max(4, Math.ceil(de.distanceTo(ate) / 0.25));
    for (let i = 1; i <= passos; i++) {
      teste.lerpVectors(de, ate, i / passos);
      if (this.#afastar(teste, raio)) return (i - 1) / passos;
    }
    return 1;
  }

  livre(x: number, y: number, z: number, raio: number): boolean {
    return !this.#afastar(teste.set(x, y, z), raio);
  }

  #sortear(): void {
    const s = new Sorteio(this.semente * 13 + 5);
    const por = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
      this.pedras.push({ x, y, z, rx, ry, rz, forma: s.inteiro(0, 5) });
    };
    const longeDoCaminho = (x: number, z: number, raio: number) => {
      for (let d = -raio - 2; d <= raio + 2; d += 1) {
        if (Math.abs(x - this.caminho(z + d)) < raio + FOLGA_DO_CAMINHO) return false;
      }
      return true;
    };
    const longeDasOutras = (x: number, z: number, raio: number) =>
      this.pedras.every(o => Math.hypot(o.x - x, o.z - z) > Math.max(o.rx, o.rz) + raio + 2.4);

    // Pedras baixas do naufrágio: dá para passar por cima.
    for (let z = NAUFRAGIO + 6; z < FLORESTA; z += s.entre(5, 9)) {
      const x = this.centro(z) + s.entre(-1, 1) * (this.meiaLargura(z) - 3);
      const r = s.entre(1.2, 3.1);
      if (!longeDoCaminho(x, z, r) || !longeDasOutras(x, z, r)) continue;
      const h = r * s.entre(0.6, 1.1);
      por(x, this.altura(x, z) + h * 0.35, z, r, h, r * s.entre(0.75, 1.2));
    }
    // Mata: pilares altos que obrigam a serpentear.
    for (let z = FLORESTA + 2; z < FIM - 12; z += s.entre(2.8, 4.6)) {
      const x = this.centro(z) + s.entre(-1, 1) * (this.meiaLargura(z) - 2);
      const r = s.entre(1.5, 2.7);
      if (!longeDoCaminho(x, z, r) || !longeDasOutras(x, z, r)) continue;
      const h = s.entre(6, 11.5);
      por(x, this.altura(x, z) + h * 0.55, z, r, h, r * s.entre(0.8, 1.15));
    }

    const perto = (z: number, desvio: number, alto: number): Lugar => {
      const x = this.caminho(z) + desvio;
      return { x, y: this.piso(x, z) + alto, z };
    };
    this.estrelas.push(
      perto(28, 0, s.entre(3, 5)),
      perto(88, s.entre(-3, 3) * 2, s.entre(6, 13)),
      perto(143, s.entre(-2, 2), s.entre(3, 6)),
      perto(178, 0, s.entre(3, 6)),
    );
    for (const z of [18, 45, 74, 102, 132, 160, 190]) {
      const lugar = perto(z + s.entre(-2, 2), z < BAIA ? 0.6 : s.entre(1.4, 2.4) * (s.chance(0.5) ? 1 : -1), 0);
      this.bolsoes.push(lugar);
    }
    for (const e of this.estrelas) {
      teste.set(e.x, e.y, e.z);
      for (let i = 0; i < 4 && this.empurrar(teste, 1.4); i++);
      e.x = teste.x;
      e.y = teste.y;
      e.z = teste.z;
    }
  }

  /** Lugar sorteado no chão, com o ângulo do caminho livre entre as pedras. */
  semear(s: Sorteio, de: number, ate: number, borda = 1): { x: number; y: number; z: number; giro: number } {
    const z = s.entre(de, ate);
    const x = this.centro(z) + s.entre(-1, 1) * (this.meiaLargura(z) + borda);
    return { x, y: this.altura(x, z), z, giro: s.valor() * TAU };
  }
}

const teste = new Vector3();
