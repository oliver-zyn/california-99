import { Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import { BAIA, FLORESTA, type Fundo, NAUFRAGIO } from './fundo';

export interface Vista {
  /** Ângulo em volta do jogador, a partir das costas. */
  volta: number;
  distancia: number;
  altura: number;
  /** Quanto o jogador sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
  /** Metros à frente do quadril, no rumo do corpo, em que a lente mira. */
  adiante?: number;
}

/** Eixo do corpo do tubarão, do rabo ao focinho. */
export interface Eixo {
  posicao: Vector3;
  frente: Vector3;
}

const CORPO_DO_TUBARAO = 1.7;
const RAIO_DA_LENTE = 0.42;
const MAIS_ALTO = -0.75;
const PERTO_DEMAIS = 0.12;
const LONGE_DA_PERNA = 0.85;
/** Radianos para cada lado em que a câmera procura a pedra que vem. */
const ESPIA = 0.35;

/** Câmera que nada atrás do jogador. Encurta a distância quando há pedra no caminho. */
export class Mergulhadora {
  readonly #vista: Required<Vista> = { volta: 0.5, distancia: 3.4, altura: 0.9, desvio: 0.5, campo: 60, adiante: 0 };
  #rumo = 0;
  #subida = 0;
  #rolagem = 0;
  /** Quanto da distância está livre, de 0 a 1. */
  #folga = 1;
  /** Metros que a lente está saindo de cima das pernas dele. */
  #aperto = 0;
  /** Quanto a lente deu a volta para fugir da pedra. */
  #contorno = 0;
  readonly posicao = new Vector3();
  readonly #olhar = new Vector3();
  /** Quanto a lente já saiu do caminho do tubarão. */
  readonly #desvio = new Vector3();

  constructor(private readonly fundo: Fundo) {}

  /** O próximo `mirar` já começa em `vista`, sem deslizar até ela. */
  cortar(rumo: number, subida = 0, vista?: Vista): void {
    if (vista) Object.assign(this.#vista, { adiante: 0 }, vista);
    this.#desvio.set(0, 0, 0);
    this.#rumo = rumo;
    this.#subida = subida;
    this.#rolagem = 0;
    this.#folga = 1;
    this.#aperto = this.#contorno = 0;
  }

  /** Onde a lente ficaria se nada atrapalhasse, `mais` radianos além da vista pedida. */
  #lugar(mais: number, alvo: Vector3, p: Vector3): Vector3 {
    const v = this.#vista;
    const a = this.#rumo + Math.PI + v.volta + mais;
    const plano = Math.cos(this.#subida * 0.8) * v.distancia;
    p.set(alvo.x + Math.sin(a) * plano, alvo.y + v.altura - Math.sin(this.#subida * 0.8) * v.distancia, alvo.z + Math.cos(a) * plano);
    p.y = Math.min(p.y, MAIS_ALTO);
    return p;
  }

  /** Quanto estaria livre se a lente estivesse `mais` radianos ao lado. Na fenda a parede é sempre rente: não conta. */
  #aoLado(mais: number, alvo: Vector3): number {
    return this.fundo.fecha(alvo.z) > 0 ? 1 : this.fundo.alcance(alvo, this.#lugar(this.#contorno + mais, alvo, prova), RAIO_DA_LENTE);
  }

  /** Com pedra chegando atrás da lente, para que lado dar a volta antes de precisar encurtar. */
  #desviar(alvo: Vector3): number {
    // Na fenda não há para onde ir, e a parede rente é o quadro.
    if (this.fundo.fecha(alvo.z) > 0) return 0;
    const cabe = (mais: number) => this.fundo.alcance(alvo, this.#lugar(mais, alvo, prova), RAIO_DA_LENTE + 0.3);
    let [melhor, quanto] = [0, cabe(0)];
    if (quanto > 0.95) return 0;
    for (const mais of this.#contorno < 0 ? [-0.6, 0.6, -1.2, 1.2] : [0.6, -0.6, 1.2, -1.2]) {
      const k = cabe(mais);
      if (k > quanto + 0.15) [melhor, quanto] = [mais, k];
    }
    return melhor;
  }

  mirar(camera: CameraJogo, alvo: Vector3, rumo: number, subida: number, rolagem: number, vista: Vista, dt: number, tubarao?: Eixo): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k] ?? 0, 2.2, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-3.4 * dt));
    this.#subida = aproximar(this.#subida, subida, 3, dt);
    this.#rolagem = aproximar(this.#rolagem, rolagem, 4, dt);

    this.#contorno = aproximar(this.#contorno, this.#desviar(alvo), 3.5, dt);
    const p = this.#lugar(this.#contorno, alvo, this.posicao);
    // Encurta antes de a pedra ao lado entrar na frente, estica devagar: nunca a atravessa nem fica pulando.
    const livre = this.fundo.alcance(alvo, p, RAIO_DA_LENTE);
    const logo = Math.min(livre, this.#aoLado(-ESPIA, alvo), this.#aoLado(ESPIA, alvo));
    this.#folga = Math.min(livre, aproximar(this.#folga, logo, logo < this.#folga ? 7 : 2.2, dt));
    // Colada no jogador, a lente ainda cabe na bola livre em volta dele.
    p.lerpVectors(alvo, p, Math.max(this.#folga, PERTO_DEMAIS / p.distanceTo(alvo)));
    // Encurtada, a lente iria parar entre as botas: sai para cima e para o lado das pernas esticadas.
    const deitado = Math.cos(subida);
    perna.set(-Math.sin(rumo) * deitado, -Math.sin(subida), -Math.cos(rumo) * deitado);
    sai.copy(p).sub(alvo);
    sai.addScaledVector(perna, -limitar(sai.dot(perna), 0, 1.25));
    sai.y += 0.25;
    const daPerna = sai.length();
    this.#aperto = aproximar(this.#aperto, Math.max(0, LONGE_DA_PERNA - daPerna), 14, dt);
    if (this.#aperto > 0.01) {
      p.addScaledVector(sai, this.#aperto / Math.max(daPerna, 0.1));
      p.y = Math.min(p.y, MAIS_ALTO);
      p.lerpVectors(alvo, p, this.fundo.alcance(alvo, p, RAIO_DA_LENTE));
    }

    // O tubarão que passa rente empurra a câmera para o lado, em vez de atravessá-la.
    sai.set(0, 0, 0);
    if (tubarao) {
      sai.copy(p).sub(tubarao.posicao);
      sai.addScaledVector(tubarao.frente, -limitar(sai.dot(tubarao.frente), -2.6, 2.6));
      const perto = sai.length();
      sai.multiplyScalar(perto < CORPO_DO_TUBARAO ? (CORPO_DO_TUBARAO - perto) / Math.max(perto, 0.1) : 0);
    }
    this.#desvio.lerp(sai, 1 - Math.exp(-(sai.lengthSq() > this.#desvio.lengthSq() ? 22 : 3) * dt));
    if (this.#desvio.lengthSq() > 1e-4) {
      p.add(this.#desvio);
      p.lerpVectors(alvo, p, this.fundo.alcance(alvo, p, RAIO_DA_LENTE));
    }

    // `perna` aponta para trás: o contrário dela é o peito.
    this.#olhar.copy(alvo).addScaledVector(perna, -v.adiante);
    const [dx, dz] = [alvo.x - p.x, alvo.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    // De muito perto, o mesmo desvio viraria a câmera de lado.
    const desvio = v.desvio * limitar(d / 1.6, 0, 1);
    this.#olhar.x += (dz / d) * desvio;
    this.#olhar.z -= (dx / d) * desvio;
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}

const sai = new Vector3();
const perna = new Vector3();
const prova = new Vector3();

export interface Plano extends Vista {
  /** Só começa entre `de` e `ate`, em metros de percurso. */
  de: number;
  ate: number;
  dura: number;
  rolagem: number;
}

/**
 * Planos curtos do mergulho, como os do clipe. Só entram com o tubarão longe; se ele se mexer, a câmera volta para as
 * costas na hora.
 */
export const PLANOS: readonly Plano[] = [
  // Rente ao chão da fenda, olhando para cima: ele é a silhueta contra a fresta.
  { de: 27, ate: 38, dura: 2.2, volta: 0.32, distancia: 1.7, altura: -0.62, desvio: 0.25, campo: 64, rolagem: -0.12 },
  // Saiu para o azul: por cima, com a tela virada até o corpo ficar na horizontal.
  { de: BAIA + 9, ate: BAIA + 18, dura: 2.1, volta: 0.2, distancia: 1.75, altura: 0.75, desvio: 0.1, campo: 66, rolagem: 1.25 },
  // De frente, com a fenda ficando para trás.
  { de: BAIA + 28, ate: BAIA + 42, dura: 1.7, volta: 2.75, distancia: 2, altura: -0.1, desvio: 0.25, campo: 58, rolagem: -0.35 },
  // De lado, em diagonal.
  { de: BAIA + 48, ate: BAIA + 62, dura: 1.8, volta: 1.35, distancia: 1.8, altura: 0.25, desvio: 0, campo: 62, rolagem: 0.6 },
  // No naufrágio, do chão, com ele chegando.
  { de: NAUFRAGIO + 8, ate: NAUFRAGIO + 24, dura: 1.8, volta: 2.35, distancia: 2.1, altura: -0.55, desvio: 0.25, campo: 58, rolagem: 0.16 },
  // Quase de cima, contra o fundo rasgado.
  { de: NAUFRAGIO + 28, ate: FLORESTA + 6, dura: 1.8, volta: 0.9, distancia: 1.65, altura: 1.15, desvio: 0.1, campo: 62, rolagem: -0.5 },
];

/** Escolhe o plano do mergulho e traduz o comando lateral, que segue a câmera. */
export class Diretor {
  plano: Plano | null = null;
  #tempo = 0;
  #feitos = 0;
  #sinal: 1 | -1 = 1;
  /** Direção que estava apertada quando a câmera virou: continua valendo até soltar. */
  #presa = 0;

  /** Devolve `true` no passo em que a câmera corta. `livre`: não há perigo nem pedra logo à frente. */
  passo(dt: number, z: number, livre: boolean): boolean {
    this.#tempo += dt;
    if (this.plano) {
      if (livre && this.#tempo < this.plano.dura) return false;
      this.plano = null;
      return true;
    }
    while (this.#feitos < PLANOS.length && PLANOS[this.#feitos]!.ate < z) this.#feitos++;
    const p = PLANOS[this.#feitos];
    if (!p || z < p.de || !livre) return false;
    this.#feitos++;
    this.plano = p;
    this.#tempo = 0;
    return true;
  }

  /** Volta para as costas: tombo, carona, recomeço. */
  parar(): void {
    this.plano = null;
  }

  /** De frente para a lente, direita e esquerda trocam. Quem já vinha apertando não vira de repente no corte. */
  lateral(x: number): number {
    this.#sinal = this.#sinalPara(x);
    this.#presa = sentido(x);
    return x * this.#sinal;
  }

  /** O comando que resulta em `x` no mundo, para o piloto. Se nenhum serve, é preciso soltar antes. */
  comando(x: number): number {
    return [x, -x].find(c => c * this.#sinalPara(c) === x) ?? 0;
  }

  #sinalPara(x: number): 1 | -1 {
    const quer = this.plano && Math.cos(this.plano.volta) < -0.3 ? -1 : 1;
    const lado = sentido(x);
    return lado === 0 || lado !== this.#presa ? quer : this.#sinal;
  }
}

const sentido = (x: number) => (Math.abs(x) < 0.25 ? 0 : Math.sign(x));
