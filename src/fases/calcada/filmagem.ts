import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, limitar } from '../../motor/contas';
import type { Corredor } from './corredor';
import { DEPOIS_DO_TRECHO, FIM, MARCOS, type Trecho, TRECHOS } from './mapa';
import type { Pessoa } from './multidao';

/** Até onde a câmera vai para cada lado: fora das vitrines e dos postes do meio-fio. */
export const LIMITES: readonly [number, number] = [-1.75, 1.7];
/** Segundos em que nada pune o jogador depois que a câmera volta para as costas dele. */
const FOLGA = 0.8;
/** Metros do começo do trecho em que a tomada ainda pode abrir. */
const ENTRADA = 4;
const DEMAIS = 5;
const FIM_DA_TOMADA = new Vector3();

type Tomada = Trecho['tomada'] | 'salto';

const direcao = (x: number) => (Math.abs(x) < 0.25 ? 0 : Math.sign(x));

/** Lugar da câmera em volta de quem corre, sempre à frente dele. */
interface Pose {
  raio: number;
  /** Quanto a câmera sai para o lado, em metros. */
  lado: number;
  altura: number;
  mira: number;
  campo: number;
}

/** Começo e fim de cada tomada: a câmera vai de um ao outro enquanto ele corre. */
const POSES: Readonly<Record<Exclude<Tomada, 'final' | 'salto'>, readonly [Pose, Pose]>> = {
  frente: [
    { raio: 2.3, lado: 0.35, altura: 1.5, mira: 1.34, campo: 48 },
    { raio: 1.6, lado: 0.55, altura: 1.42, mira: 1.42, campo: 48 },
  ],
  lado: [
    { raio: 2.0, lado: 1.75, altura: 1.05, mira: 1.2, campo: 50 },
    { raio: 1.75, lado: 1.3, altura: 1.3, mira: 1.32, campo: 48 },
  ],
  chao: [
    { raio: 2.2, lado: 1.2, altura: 0.32, mira: 1.12, campo: 62 },
    { raio: 1.9, lado: 0.6, altura: 0.6, mira: 1.2, campo: 58 },
  ],
};

/** Escolhe quando a câmera sai das costas do jogador e mostra ele de frente, em corte seco. */
export class Filmagem {
  tomada: Tomada | null = null;
  #trecho: Trecho | null = null;
  #tempo = 0;
  #lado = 1;
  #palco = 0;
  readonly #feitas = new Set<Trecho>();
  /** O que está na tela agora: muda no desenho, para o corte cair junto. */
  #naTela: Tomada | null = null;
  #x = 0;
  #y = 0;
  /** Sinal do comando de lado: de frente, a direita da tela é a esquerda dele. */
  #sinal = 1;
  #segurando = 0;
  #fecho = 0;
  readonly #olho = new Vector3();
  readonly #olhar = new Vector3();

  /** Sinal que vale se o controle disser `x`: só troca quando o jogador solta ou inverte a direção. */
  #sinalCom(x: number): number {
    const quer = this.tomada ? -1 : 1;
    const agora = direcao(x);
    return !agora || agora !== this.#segurando ? quer : this.#sinal;
  }

  /** Troca o lado do comando quando a câmera vira, sem virar o jogador que segue segurando. */
  comandar(x: number): number {
    this.#sinal = this.#sinalCom(x);
    this.#segurando = direcao(x);
    return x * this.#sinal;
  }

  /** O que apertar para `comandar` devolver `x`. Logo depois de um corte pode pedir para soltar por um passo. */
  traduzir(x: number): number {
    for (const sinal of [1, -1]) if (this.#sinalCom(x * sinal) === sinal) return x * sinal;
    return 0;
  }

  largar(): void {
    this.tomada = this.#trecho = null;
  }

  /** Depois da última estrela: de 0 a 1, a câmera recua e desce até a pose do fim. */
  fechar(t: number): void {
    this.tomada = 'final';
    const k = limitar(t, 0, 1);
    this.#fecho = k * k * (3 - 2 * k);
  }

  passo(dt: number, j: Corredor, pessoas: readonly Pessoa[]): void {
    const { posicao: p } = j;
    this.#tempo += dt;
    if (this.tomada) {
      const acabou = this.#trecho
        ? p.z > this.#trecho.ate || p.z < this.#trecho.de - 2 || (this.tomada !== 'final' && this.#tempo > DEMAIS)
        : !j.noAr;
      if (acabou || (j.estado !== 'livre' && j.estado !== 'tropeco')) this.largar();
      // O salto passa por cima de quem agarra: ali o perigo continua valendo.
      else if (this.#trecho) j.protegido = Math.max(j.protegido, FOLGA);
      return;
    }
    if (j.estado !== 'livre') return;
    const palco = [MARCOS.agentes, MARCOS.agentes3].find(z => p.z > z - 3.6 && p.z < z + 0.5);
    if (j.noAr) {
      // Só quando ele já está por cima do primeiro agente, senão o corte abre com ele escondido atrás do grupo. Rente às
      // lojas os toldos tapam a vista, e a câmera fica nas costas.
      const primeiro = Math.min(palco ?? 0, ...pessoas.filter(q => q.deAgente && !q.fora && q.posicao.z > p.z).map(q => q.posicao.z));
      if (palco && p.x > -0.8 && p.y > 1 && p.z > primeiro - 1.4) this.#abrir('salto', p, palco);
      return;
    }
    for (const t of TRECHOS) {
      if (p.z < t.de || p.z > t.de + ENTRADA || this.#feitas.has(t) || j.rapidez < 3) continue;
      const livre = (q: Pessoa) => {
        if (q.papel === 'parado' || q.papel === 'fileira' || q.posicao.z < p.z - 1.5) return true;
        return q.posicao.z > t.ate + DEPOIS_DO_TRECHO + 2 || Math.abs(q.posicao.x) > 1.2;
      };
      if (!pessoas.every(livre)) continue;
      this.#feitas.add(t);
      this.#trecho = t;
      this.#abrir(t.tomada, p, 0);
    }
  }

  #abrir(tomada: Tomada, p: Vector3, palco: number): void {
    this.tomada = tomada;
    this.#tempo = 0;
    this.#palco = palco;
    // Sai para o lado com mais espaço; perto do meio, para o das lojas, com a rua ao fundo.
    this.#lado = tomada === 'lado' ? (p.x > 0.7 ? -1 : 1) : p.x < -0.4 ? 1 : -1;
  }

  /** Põe a câmera no lugar da tomada. Devolve falso quando a câmera é a das costas. */
  enquadrar(camera: CameraJogo, visto: Vector3, dt: number): boolean {
    const { tomada } = this;
    const cortou = tomada !== this.#naTela;
    this.#naTela = tomada;
    if (cortou) camera.cortar();
    if (!tomada) return false;
    this.#x = cortou ? visto.x : aproximar(this.#x, visto.x, 7, dt);
    this.#y = cortou ? visto.y : aproximar(this.#y, visto.y, 8, dt);
    let campo: number;
    if (tomada === 'salto') {
      // Do chão, atrás dos agentes: ele vem por cima, contra o azul do lado oposto ao sol.
      this.#olho.set(limitar(this.#x * 0.9 + this.#lado * 0.4, ...LIMITES), 0.34, Math.max(this.#palco + 1.7, visto.z + 1.9));
      this.#olhar.set(this.#x * 0.92, 1.15 + this.#y * 0.72, visto.z);
      campo = 64;
    } else if (tomada === 'final') {
      // Recua mais devagar do que ele corre: a fileira de preto passa ao lado, e as luzes por cima.
      const perto = limitar((visto.z - FIM + 8) / 9, 0, 1);
      this.#olho.set(1.25 - perto * 0.55, 0.8 + perto * 0.4, visto.z + 5.2 - perto * 2.6);
      this.#olhar.set(this.#x * 0.6 - 0.5 * (1 - perto), this.#y * 0.6 + 1.75 - perto * 0.35, visto.z);
      campo = 50 + this.#fecho * 6;
      this.#olho.lerp(FIM_DA_TOMADA.set(1.2, 0.7, visto.z + 3.35), this.#fecho);
      this.#olhar.lerp(FIM_DA_TOMADA.set(this.#x * 0.6 - 0.35, this.#y * 0.6 + 1.75, visto.z), this.#fecho);
    } else {
      const [a, b] = POSES[tomada];
      const { de, ate } = this.#trecho ?? { de: 0, ate: 1 };
      const t = limitar((visto.z - de) / (ate - de), 0, 1);
      const m = (k: keyof Pose) => a[k] + (b[k] - a[k]) * t;
      const x = limitar(this.#x + this.#lado * m('lado'), ...LIMITES);
      const raio = m('raio');
      const fora = x - this.#x;
      this.#olho.set(x, m('altura'), visto.z + Math.max(raio * 0.45, Math.sqrt(Math.max(0, raio * raio - fora * fora))));
      this.#olhar.set(this.#x - this.#lado * 0.16, m('mira') + this.#y * 0.6, visto.z);
      campo = m('campo');
    }
    camera.mirar({ posicao: this.#olho, olhar: this.#olhar, campo, taxa: Infinity }, dt);
    return true;
  }
}
