import { Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import type { Fundo } from './fundo';

export interface Vista {
  /** Ângulo em volta do jogador, a partir das costas. */
  volta: number;
  distancia: number;
  altura: number;
  /** Quanto o jogador sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
}

const RAIO_DA_LENTE = 0.42;
const MAIS_ALTO = -0.75;
const PERTO_DEMAIS = 0.12;

/** Câmera que nada atrás do jogador. Encurta a distância quando há pedra no caminho. */
export class Mergulhadora {
  readonly #vista: Vista = { volta: 0.5, distancia: 3.4, altura: 0.9, desvio: 0.5, campo: 60 };
  #rumo = 0;
  #subida = 0;
  #rolagem = 0;
  /** Quanto da distância está livre, de 0 a 1. */
  #folga = 1;
  readonly posicao = new Vector3();
  readonly #olhar = new Vector3();

  constructor(private readonly fundo: Fundo) {}

  cortar(rumo: number, subida = 0): void {
    this.#rumo = rumo;
    this.#subida = subida;
    this.#rolagem = 0;
    this.#folga = 1;
  }

  mirar(camera: CameraJogo, alvo: Vector3, rumo: number, subida: number, rolagem: number, vista: Vista, dt: number): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], 2.2, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-3.4 * dt));
    this.#subida = aproximar(this.#subida, subida, 3, dt);
    this.#rolagem = aproximar(this.#rolagem, rolagem, 4, dt);

    const a = this.#rumo + Math.PI + v.volta;
    const p = this.posicao;
    const plano = Math.cos(this.#subida * 0.8) * v.distancia;
    p.set(alvo.x + Math.sin(a) * plano, alvo.y + v.altura - Math.sin(this.#subida * 0.8) * v.distancia, alvo.z + Math.cos(a) * plano);
    p.y = Math.min(p.y, MAIS_ALTO);
    // Encurta na hora, estica devagar: nunca atravessa a pedra nem fica pulando.
    const livre = this.fundo.alcance(alvo, p, RAIO_DA_LENTE);
    this.#folga = livre < this.#folga ? livre : aproximar(this.#folga, livre, 2.2, dt);
    // Colada no jogador, a lente ainda cabe na bola livre em volta dele.
    p.lerpVectors(alvo, p, Math.max(this.#folga, PERTO_DEMAIS / p.distanceTo(alvo)));

    this.#olhar.copy(alvo);
    const [dx, dz] = [alvo.x - p.x, alvo.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    // De muito perto, o mesmo desvio viraria a câmera de lado.
    const desvio = v.desvio * limitar(d / 1.6, 0, 1);
    this.#olhar.x += (dz / d) * desvio;
    this.#olhar.z -= (dx / d) * desvio;
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}
