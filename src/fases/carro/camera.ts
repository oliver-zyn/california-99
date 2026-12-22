import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, giroCurto, limitar, misturar } from '../../motor/contas';
import type { Carro } from './carro';
import type { Percurso } from './percurso';

export interface Vista {
  /** Ângulo em volta do carro, a partir de trás. Positivo mostra o lado direito dele. */
  volta: number;
  distancia: number;
  altura: number;
  /** Metros acima do chão do carro para onde a câmera olha. */
  mira: number;
  /** Quanto o carro sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
}

/** Atrás e perto, como no clipe: o carro enche um terço da tela. Afasta e abre a lente com a velocidade. */
export function vistaDeCorrida(carro: Carro): Vista {
  const v = limitar((carro.rapidez - 12) / 38, 0, 1.25);
  return {
    volta: 0,
    distancia: misturar(5.3, 6.1, v),
    altura: misturar(2.25, 1.95, v),
    mira: misturar(0.75, 0.95, v),
    desvio: 0.5,
    campo: misturar(52, 65, v) + (carro.turbo ? 5 : 0),
  };
}

/** Persegue por ângulos, então não fica para trás por mais rápido que o carro ande. */
export class Perseguidora {
  readonly #vista: Vista = { volta: 0, distancia: 6, altura: 2.2, mira: 0.9, desvio: 0.5, campo: 56 };
  #rumo = 0;
  #y = 0;
  #rola = 0;
  #puxa = 0;
  #antes = 0;
  #livre = 0;
  #s = 0;
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();

  constructor(private readonly pista: Percurso) {}

  cortar(carro: Carro, vista?: Vista): void {
    this.#rumo = carro.rumo;
    this.#y = carro.posicao.y;
    this.#rola = this.#puxa = this.#livre = 0;
    this.#antes = carro.rapidez;
    this.#s = carro.lugar.s;
    if (vista) Object.assign(this.#vista, vista);
  }

  /** `alvo` é a posição desenhada do carro neste quadro. */
  mirar(camera: CameraJogo, alvo: Vector3, carro: Carro, vista: Vista, taxa: number, dt: number): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], taxa, dt);
    // Fica entre o bico e a viagem: na derrapagem a lateral do carro aparece.
    const rumo = carro.rumo - carro.deriva * 0.62;
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-7.5 * dt));
    this.#y = aproximar(this.#y, alvo.y, carro.noAr ? 7 : 13, dt);
    // Numa queda a mola não pode deixar o carro sair do quadro.
    this.#y = limitar(this.#y, alvo.y - 1, alvo.y + 1.7);
    this.#rola = aproximar(this.#rola, limitar(carro.guinada * carro.rapidez * 0.0016, -0.055, 0.055), 4, dt);
    // Arrancada afasta a câmera; freada aproxima.
    if (dt > 0) {
      const empurra = limitar((carro.rapidez - this.#antes) / dt / 30, -1, 1);
      this.#antes = carro.rapidez;
      this.#puxa = aproximar(this.#puxa, empurra * 0.55, 3.2, dt);
    }

    const a = this.#rumo + Math.PI + v.volta;
    const d = v.distancia + this.#puxa;
    const p = this.#posicao.set(alvo.x + Math.sin(a) * d, this.#y + v.altura, alvo.z + Math.cos(a) * d);
    this.#caber(p, carro, dt);
    const o = this.#olhar.copy(alvo);
    o.y = misturar(this.#y, alvo.y, 0.6) + v.mira;
    const [dx, dz] = [o.x - p.x, o.z - p.z];
    const longe = Math.hypot(dx, dz) || 1;
    o.x += (dz / longe) * v.desvio;
    o.z -= (dx / longe) * v.desvio;
    camera.mirar({ posicao: p, olhar: o, campo: v.campo, rolagem: this.#rola, taxa: Infinity }, dt);
  }

  /** Dentro das muretas e acima do chão. */
  #caber(p: Vector3, carro: Carro, dt: number): void {
    const { pista } = this;
    const lugar = pista.achar(p.x, p.z, Math.abs(this.#s - carro.lugar.s) > 40 ? carro.lugar.s : this.#s);
    this.#s = lugar.s;
    const limite = pista.meia(lugar.s) - 0.45;
    if (Math.abs(lugar.u) > limite) {
      const { y } = p;
      pista.ponto(lugar.s, Math.sign(lugar.u) * limite, p);
      p.y = y;
      lugar.u = Math.sign(lugar.u) * limite;
    }
    // Lombada entre a câmera e o carro também conta, para o chão não tampar.
    const noMeio = (lugar.s + carro.lugar.s) / 2;
    const chao = Math.max(pista.chao(lugar.s, lugar.u) + 0.75, pista.chao(noMeio, carro.lugar.u) + 0.65);
    const falta = Math.max(0, chao - p.y);
    this.#livre = falta > this.#livre ? falta : aproximar(this.#livre, falta, 5, dt);
    p.y += this.#livre;
  }
}
