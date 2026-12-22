import { Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';

/** Trechos ao longo de +Z, em metros: jardim de algas, fenda, baía e floresta de pedras. */
export const FENDA = 46;
export const BAIA = 82;
export const FLORESTA = 186;
export const FIM = 262;
export const COMECO = -16;
/** A superfície da água fica em Y = 0. */
export const TETO = -1.1;

type Chave = readonly [z: number, valor: number];

/** Meia largura da passagem. */
const LARGURAS: Chave[] = [
  [-26, 2], [-14, 11], [6, 17], [32, 16], [44, 6.5], [50, 4.6], [62, 3.9], [74, 4.6], [80, 7.5], [94, 30], [180, 33],
  [200, 22], [244, 20], [258, 10], [270, 2],
];
const PISOS: Chave[] = [[-20, -12], [0, -13.5], [30, -17.5], [48, -21], [78, -22.5], [100, -25], [180, -26], [215, -23.5], [262, -22]];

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
    const calmo = degrau(4, 40, z) * (1 - degrau(236, 262, z));
    return (Math.sin(z / 31 + s) * 4.2 + Math.sin(z / 13 + s * 2.1) * 1.5) * calmo;
  }

  meiaLargura(z: number): number {
    return entreChaves(LARGURAS, z);
  }

  /** Onde o robô e as estrelas passam: um fio livre de pedra do começo ao fim. */
  caminho(z: number): number {
    const largo = this.meiaLargura(z);
    return this.centro(z) + ruido(z / 34, 3.3, this.semente + 9) * Math.max(0, largo - 5) * 0.55;
  }

  /** Distância do centro até a parede na altura `y`. Ela abre para cima e tem barrigas. */
  parede(z: number, y: number, lado: number): number {
    const w = this.meiaLargura(z);
    const s = this.semente + (lado > 0 ? 40 : 60);
    const barriga = Math.min(3.4, w * 0.3);
    const alto = limitar((y + 26) / 26, 0, 1);
    return (
      w +
      alto * alto * Math.min(4, w * 0.35) +
      ruido(z / 7.5, y / 5.2, s) * barriga +
      Math.abs(ruido(z / 3.1, y / 2.6, s + 3)) * Math.min(0.9, w * 0.14)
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
    const chao = this.altura(p.x, p.z) + raio;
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

    // Boca da fenda e saída: dois arcos de pedra.
    for (const [z, abre] of [[40, 6.6], [92, 9]] as const) {
      const c = this.caminho(z);
      const chao = this.altura(c, z);
      for (const lado of [-1, 1]) por(c + lado * (abre + 2.8), chao + 4, z + lado, 3, 8, 3.2);
      por(c, chao + 12, z, abre + 5.5, 3.2, 3.4);
    }
    // Pedras baixas do jardim e da baía: dá para passar por cima.
    for (let z = 4; z < FLORESTA; z += s.entre(5, 9)) {
      if (z > FENDA - 10 && z < BAIA + 16) continue;
      const x = this.centro(z) + s.entre(-1, 1) * (this.meiaLargura(z) - 3);
      const r = s.entre(1.2, 3.1);
      if (!longeDoCaminho(x, z, r) || !longeDasOutras(x, z, r)) continue;
      const h = r * s.entre(0.6, 1.1);
      por(x, this.altura(x, z) + h * 0.35, z, r, h, r * s.entre(0.75, 1.2));
    }
    // Floresta de pedras: pilares altos que obrigam a serpentear.
    for (let z = FLORESTA + 6; z < FIM - 12; z += s.entre(3.2, 5)) {
      const x = this.centro(z) + s.entre(-1, 1) * (this.meiaLargura(z) - 2);
      const r = s.entre(1.5, 2.7);
      if (!longeDoCaminho(x, z, r) || !longeDasOutras(x, z, r)) continue;
      const h = s.entre(6, 11.5);
      por(x, this.altura(x, z) + h * 0.55, z, r, h, r * s.entre(0.8, 1.15));
    }

    const perto = (z: number, desvio: number, alto: number): Lugar => {
      const x = this.caminho(z) + desvio;
      return { x, y: this.altura(x, z) + alto, z };
    };
    this.estrelas.push(
      perto(24, s.entre(-2, 2), 3),
      perto(64, 0, s.entre(4, 9)),
      perto(140, s.entre(-3, 3) * 2, s.entre(5, 12)),
      perto(214, 0, s.entre(3, 6)),
    );
    for (const z of [36, 72, 104, 142, 178, 206, 236]) {
      const lugar = perto(z + s.entre(-2, 2), z === 72 ? 0 : s.entre(1.4, 2.4) * (s.chance(0.5) ? 1 : -1), 0);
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
