import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, Deslize, limitar } from '../../motor/contas';

export interface Vista {
  /** Ângulo em volta do alvo, a partir das costas. */
  volta: number;
  distancia: number;
  altura: number;
  /** Metros acima dos pés para onde a câmera olha. */
  mira: number;
  /** Quanto o alvo sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
}

/** De 0 a 1: que parte do caminho entre o alvo e a câmera está livre. */
export type Livre = (de: Vector3, ate: Vector3) => number;

/** Persegue pelas costas, desvia de tronco e nunca entra no chão. */
export class Perseguidora {
  readonly posicao = new Vector3();
  readonly vista: Vista = { volta: 0, distancia: 4, altura: 1.9, mira: 1.1, desvio: 0.4, campo: 54 };
  readonly #indo = Object.fromEntries(Object.entries(this.vista).map(([k, v]) => [k, new Deslize(v)])) as Record<keyof Vista, Deslize>;
  readonly #rumo = new Deslize();
  #rolagem = 0;
  #perto = 1;
  #y = 0;
  /** De onde a altura contou no quadro anterior, e o que falta descer ou subir desde a última troca de base. */
  #antes: { y: number; presa: boolean } | null = null;
  #resto = 0;
  readonly #olhar = new Vector3();
  readonly #peito = new Vector3();

  get rumo(): number {
    return this.#rumo.valor;
  }

  cortar(alvo: Vector3, rumo: number, vista?: Vista): void {
    this.#rumo.parar(rumo);
    this.#rolagem = 0;
    this.#perto = 1;
    this.#y = alvo.y;
    this.#antes = null;
    this.#resto = 0;
    if (vista) for (const k of Object.keys(this.#indo) as (keyof Vista)[]) this.#indo[k].parar(this.vista[k] = vista[k]);
  }

  /** `base`: de onde conta a altura da câmera, quando não é dos pés do alvo. */
  mirar(
    camera: CameraJogo,
    alvo: Vector3,
    rumo: number,
    vista: Vista,
    {
      taxa = 3, taxaDoRumo = 4, rolagem = 0, chao, livre, taxaDaAltura = 9, teto, base,
    }: { taxa?: number; taxaDoRumo?: number; rolagem?: number; chao?: (x: number, z: number) => number; livre?: Livre; taxaDaAltura?: number; teto?: number; base?: number },
    dt: number,
  ): void {
    const v = this.vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = this.#indo[k].passo(vista[k], taxa, dt);
    this.#rumo.girar(rumo, taxaDoRumo, dt);
    this.#rolagem = aproximar(this.#rolagem, rolagem, 6, dt);
    // Lombada pequena não sacode a imagem.
    this.#y = taxaDaAltura === Infinity ? alvo.y : aproximar(this.#y, alvo.y, taxaDaAltura, dt);
    this.#y = limitar(this.#y, alvo.y - 0.7, alvo.y + 0.7);

    // Subir no carrinho e sair dele trocam a base: a câmera desliza de uma para a outra, sem soluço.
    const y = base ?? this.#y;
    const presa = base !== undefined;
    this.#resto = aproximar(this.#antes && this.#antes.presa !== presa ? this.#resto + this.#antes.y - y : this.#resto, 0, 4, dt);
    this.#antes = { y, presa };

    const a = this.rumo + Math.PI + v.volta;
    const p = this.posicao.set(alvo.x + Math.sin(a) * v.distancia, y + this.#resto + v.altura, alvo.z + Math.cos(a) * v.distancia);
    this.#olhar.set(alvo.x, this.#y + v.mira, alvo.z);
    const [dx, dz] = [alvo.x - p.x, alvo.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    // Mirar à esquerda do jogador põe o jogador à direita, longe do painel.
    this.#olhar.x += (dz / d) * v.desvio;
    this.#olhar.z -= (dx / d) * v.desvio;
    if (livre) {
      this.#peito.copy(alvo).setY(this.#y + 1.3);
      const sobra = livre(this.#peito, p);
      this.#perto = sobra < this.#perto ? aproximar(this.#perto, sobra, 11, dt) : aproximar(this.#perto, sobra, 2.5, dt);
      if (this.#perto < 0.999) p.lerpVectors(this.#peito, p, Math.max(0.3, this.#perto));
    }
    if (teto !== undefined) p.y = Math.min(p.y, teto);
    if (chao) p.y = Math.max(p.y, chao(p.x, p.z) + 0.55);
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}
