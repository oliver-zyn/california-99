import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, Deslize, limitar } from '../../motor/contas';
import { manterMirado, manterRumo } from '../../motor/enquadrar';
import type { Olhar } from '../../motor/olhar';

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

/** Nunca chega mais perto dele que esta parte da distância. */
const COLADA = 0.3;
/** Metros à frente em que ela já conta com o que vai encontrar, para desfazer o giro antes. */
const ADIANTE = [0, 0.9, 1.8];

/** Empurra `p` para fora de um tronco redondo, o caminho mais curto. */
export function sairDoTronco(p: Vector3, x: number, z: number, raio: number): void {
  const [dx, dz] = [p.x - x, p.z - z];
  const d = Math.hypot(dx, dz);
  if (d >= raio || d < 0.01) return;
  p.x = x + (dx / d) * raio;
  p.z = z + (dz / d) * raio;
}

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
  readonly #antesDeEncolher = new Vector3();
  readonly #ponto = new Vector3();
  readonly #mira = new Vector3();
  /** O giro que o jogador dá na câmera. Não entra em `rumo`: o comando de andar segue o caminho. */
  olhar: Olhar | null = null;
  readonly #cede = new Deslize(1);
  /** Acabou de cortar: já nasce encolhida, se for o caso. */
  #cortou = true;

  get rumo(): number {
    return this.#rumo.valor;
  }

  /** Para onde ela olha. */
  get mira(): Readonly<Vector3> {
    return this.#olhar;
  }

  /** De 0 a 1, que parte da distância dela sobrou entre ele e o que está atrás. */
  get perto(): number {
    return this.#perto;
  }

  cortar(alvo: Vector3, rumo: number, vista?: Vista): void {
    this.#rumo.parar(rumo);
    this.#rolagem = 0;
    this.#perto = 1;
    this.#cede.parar(1);
    this.#cortou = true;
    this.#y = alvo.y;
    this.#antes = null;
    this.#resto = 0;
    if (vista) for (const k of Object.keys(this.#indo) as (keyof Vista)[]) this.#indo[k].parar(this.vista[k] = vista[k]);
  }

  /**
   * `base`: de onde conta a altura da câmera, quando não é dos pés do alvo. `encolhe`: que parte da distância ela perde
   * por segundo, no máximo. `gira`: de 0 a 1, quanto do giro do jogador cabe ali. `livrar`: tira o ponto de dentro da peça
   * em que ele está encostado, quando nem colada nele a câmera cabe.
   */
  mirar(
    camera: CameraJogo,
    alvo: Vector3,
    rumo: number,
    vista: Vista,
    {
      taxa = 3, taxaDoRumo = 4, rolagem = 0, chao, livre, taxaDaAltura = 9, teto, base, encolhe = 1e6, gira = 1, livrar,
    }: { taxa?: number; taxaDoRumo?: number; rolagem?: number; chao?: (x: number, z: number) => number; livre?: Livre; taxaDaAltura?: number; teto?: number; base?: number; encolhe?: number; gira?: number; livrar?: (p: Vector3) => void },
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
    this.#peito.copy(alvo).setY(this.#y + 1.3);
    const girada = this.olhar !== null && (this.olhar.volta !== 0 || this.olhar.altura !== 0);
    if (girada) this.#girar(this.olhar!, livre, gira, dt);
    // Sem nada que a segure ela também se abre aos poucos: solta de uma vez, daria um salto.
    if (livre || this.#perto < 0.999) {
      const sobra = livre ? livre(this.#peito, p) : 1;
      const solta = Math.max(sobra, this.#perto - encolhe * dt);
      this.#perto = this.#cortou ? sobra : aproximar(this.#perto, solta, solta < this.#perto ? 11 : 2.5, dt);
      // Num giro rápido não dá para chegar aos poucos: a câmera atravessaria a parede.
      const aqui = this.#ponto.lerpVectors(this.#peito, p, this.#perto);
      if (girada && sobra < this.#perto && livre && livre(aqui, aqui) < 1) this.#perto = sobra;
      if (this.#perto < 0.999) {
        this.#antesDeEncolher.copy(p);
        p.lerpVectors(this.#peito, p, Math.max(COLADA, this.#perto));
        livrar?.(p);
        manterRumo(p, this.#olhar, this.#antesDeEncolher);
      }
    }
    this.#cortou = false;
    if (teto !== undefined) p.y = Math.min(p.y, teto);
    if (chao) p.y = Math.max(p.y, chao(p.x, p.z) + 0.55);
    if (girada || this.#perto < 0.999) manterMirado(p, this.#olhar, alvo, v.campo);
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }

  /** Gira até onde o lugar deixa: onde ela ficaria colada nele, gira menos em vez de chegar mais perto. */
  #girar(olhar: Olhar, livre: Livre | undefined, gira: number, dt: number): void {
    let cabe = gira;
    if (livre) {
      while (cabe > 0) {
        const ponto = this.#ponto.copy(this.posicao);
        olhar.aplicar(ponto, this.#mira.copy(this.#olhar), this.#peito, olhar.volta * cabe);
        const [x, z] = [ponto.x, ponto.z];
        if (ADIANTE.every(d => livre(this.#peito, ponto.setX(x + Math.sin(this.rumo) * d).setZ(z + Math.cos(this.rumo) * d)) > 0.45)) break;
        cabe = Math.max(0, cabe - 0.25);
      }
    }
    olhar.aplicar(this.posicao, this.#olhar, this.#peito, olhar.volta * this.#cede.passo(cabe, cabe < this.#cede.valor ? 6 : 2, dt));
  }
}
