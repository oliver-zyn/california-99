import {
  AnimationClip,
  AnimationMixer,
  type AnimationAction,
  Group,
  LoopOnce,
  LoopRepeat,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { animacoesDoBoneco, criarBoneco } from './boneco';
import type { IdPersonagem } from './tipos';

export interface Corpo {
  objeto: Object3D;
  animacoes: AnimationClip[];
}

/** Notas que vêm com cada clipe. A lista completa está em `blender/personagens/README.md`. */
export interface NotasDoClipe {
  /** Emenda em si mesmo. */
  repete?: boolean;
  /** Metros por segundo em que o pé não escorrega. */
  velocidade?: number;
  [nota: string]: unknown;
}

const q1 = new Quaternion();
const q2 = new Quaternion();
const q3 = new Quaternion();
const v1 = new Vector3();
const EIXO_X = new Vector3(1, 0, 0);

/** Os clipes são de todos, mas só a banda tem dedos, queixo e pálpebras: sem o filtro, o three.js avisa osso por osso. */
function soDosOssos(clipe: AnimationClip, ossos: ReadonlyMap<string, Object3D>): AnimationClip {
  const trilhas = clipe.tracks.filter(t => ossos.has(t.name.slice(0, t.name.lastIndexOf('.'))));
  if (trilhas.length === clipe.tracks.length) return clipe;
  const meu = new AnimationClip(clipe.name, clipe.duration, trilhas, clipe.blendMode);
  meu.userData = clipe.userData;
  return meu;
}

/** Graus que a pálpebra desce para fechar o olho. */
const PALPEBRA = (38 * Math.PI) / 180;

/** Quanto o olho está fechado, de 0 a 1: uma piscada a cada 3,5 s, mais cedo ou mais tarde. */
export function piscada(tempo: number): number {
  const vez = Math.floor(tempo / 3.5);
  const acaso = Math.abs(Math.sin(vez * 12.9898 + 4.1) * 43758.5453) % 1;
  const t = tempo - vez * 3.5 - 0.3 - acaso * 2.8;
  if (t < 0 || t > 0.2) return 0;
  return t < 0.07 ? t / 0.07 : 1 - (t - 0.07) / 0.13;
}

/**
 * Personagem jogável. Mova `raiz` (origem entre os pés, olhando para +Z); as animações usam os
 * nomes do contrato e só mexem nos ossos.
 */
export class Personagem {
  readonly raiz = new Group();
  readonly #mixer: AnimationMixer;
  readonly #acoes = new Map<string, AnimationAction>();
  readonly #ossos = new Map<string, Object3D>();
  /** Peso de cada animação: atual, alvo e pressa por segundo. */
  readonly #pesos = new Map<string, { peso: number; alvo: number; pressa: number }>();
  #aoFim: (() => void) | null = null;
  readonly #palpebras: Object3D | null;
  #relogio: number;

  constructor(
    readonly id: IdPersonagem,
    corpo?: Corpo,
  ) {
    const { objeto, animacoes } = corpo ?? { objeto: criarBoneco(id), animacoes: animacoesDoBoneco() };
    this.raiz.name = `personagem_${id}`;
    this.raiz.add(objeto);
    objeto.traverse(o => {
      if (o.name && !this.#ossos.has(o.name)) this.#ossos.set(o.name, o);
    });
    this.#mixer = new AnimationMixer(objeto);
    for (const clipe of animacoes) {
      this.#acoes.set(clipe.name, this.#mixer.clipAction(soDosOssos(clipe, this.#ossos)));
    }
    this.#palpebras = this.osso('palpebras');
    // Cada um pisca na sua hora.
    this.#relogio = [...id].reduce((soma, letra) => soma + letra.charCodeAt(0), 0) * 3.7;
    this.#mixer.addEventListener('finished', () => {
      const avisar = this.#aoFim;
      this.#aoFim = null;
      avisar?.();
    });
    this.tocar('parado', { transicao: 0 });
  }

  tem(animacao: string): boolean {
    return this.#acoes.has(animacao);
  }

  /** O que o clipe diz de si: `velocidade`, `assento`, `volante`, `parede`… */
  notas(animacao: string): NotasDoClipe {
    return this.#acoes.get(animacao)?.getClip().userData ?? {};
  }

  /**
   * Acerta o passo à velocidade em que o personagem anda, em m/s, para o pé não escorregar.
   * Chame a cada passo; só mexe nos clipes que têm a nota `velocidade`.
   */
  acompanhar(velocidade: number): void {
    for (const nome of this.#pesos.keys()) {
      const propria = this.notas(nome).velocidade;
      if (propria) this.#acoes.get(nome)!.timeScale = velocidade / propria;
    }
  }

  /**
   * Troca a animação. Pedir a que já está tocando não recomeça. Sem `umaVez`, vale o que o
   * clipe diz: `pular`, `levantar` e outros tocam uma vez e param no fim.
   */
  tocar(
    nome: string,
    {
      transicao = 0.2,
      velocidade = 1,
      umaVez = this.notas(nome).repete === false,
      aoFim,
    }: { transicao?: number; velocidade?: number; umaVez?: boolean; aoFim?: () => void } = {},
  ): void {
    const real = this.tem(nome) ? nome : 'parado';
    const acao = this.#acoes.get(real);
    this.#aoFim = aoFim ?? null;
    if (acao) {
      acao.setLoop(umaVez ? LoopOnce : LoopRepeat, Infinity);
      acao.clampWhenFinished = umaVez;
      acao.timeScale = velocidade;
      if (umaVez) acao.reset();
    }
    this.misturar({ [real]: 1 }, transicao);
  }

  /**
   * Toca várias animações juntas, cada uma com um peso, como `prancha_base` e `prancha_esquerda`
   * numa curva. As que ficarem de fora somem. Pode chamar a cada passo.
   */
  misturar(pesos: Readonly<Record<string, number>>, transicao = 0.15): void {
    const pressa = transicao > 0 ? 1 / transicao : Infinity;
    for (const [nome, estado] of this.#pesos) {
      if (nome in pesos) continue;
      estado.alvo = 0;
      estado.pressa = pressa;
    }
    for (const [nome, alvo] of Object.entries(pesos)) {
      const acao = this.#acoes.get(nome);
      if (!acao) continue;
      let estado = this.#pesos.get(nome);
      if (!estado) {
        estado = { peso: 0, alvo, pressa };
        this.#pesos.set(nome, estado);
        acao.play();
      }
      estado.alvo = alvo;
      estado.pressa = pressa;
    }
    if (pressa === Infinity) this.#ajustarPesos(0);
  }

  #ajustarPesos(dt: number): void {
    for (const [nome, estado] of this.#pesos) {
      const passo = estado.pressa === Infinity ? 1 : estado.pressa * dt;
      const falta = estado.alvo - estado.peso;
      estado.peso += Math.sign(falta) * Math.min(Math.abs(falta), passo);
      const acao = this.#acoes.get(nome)!;
      if (estado.peso <= 0 && estado.alvo <= 0) {
        acao.stop();
        this.#pesos.delete(nome);
      } else {
        acao.setEffectiveWeight(estado.peso);
      }
    }
  }

  /** Uma vez por desenho, antes de `girarOsso`. */
  atualizar(dt: number): void {
    this.#ajustarPesos(dt);
    this.#mixer.update(dt);
    this.#relogio += dt;
    this.#palpebras?.quaternion.setFromAxisAngle(EIXO_X, PALPEBRA * piscada(this.#relogio));
  }

  osso(nome: string): Object3D | null {
    return this.#ossos.get(nome) ?? null;
  }

  /** Posição do osso no mundo. */
  posicaoDoOsso(nome: string, alvo = new Vector3()): Vector3 {
    const osso = this.osso(nome);
    return osso ? osso.getWorldPosition(alvo) : alvo.copy(this.raiz.position);
  }

  /**
   * Soma um giro ao osso, por cima da animação deste quadro. O eixo é o do personagem
   * (X esquerda, Y cima, Z frente), qualquer que seja a orientação do osso no arquivo.
   */
  girarOsso(nome: string, eixo: Vector3, angulo: number): void {
    const osso = this.osso(nome);
    if (!osso?.parent) return;
    this.raiz.updateWorldMatrix(true, false);
    osso.parent.updateWorldMatrix(true, false);
    osso.parent.getWorldQuaternion(q1);
    q2.copy(this.raiz.getWorldQuaternion(q3));
    v1.copy(eixo).applyQuaternion(q2).normalize();
    q3.setFromAxisAngle(v1, angulo);
    // giro no mundo levado para dentro do pai: P⁻¹ · A · P · q
    osso.quaternion.premultiply(q1).premultiply(q3).premultiply(q1.invert());
  }

  /** Tira da cena sem descartar: o personagem é do motor e passa para a próxima fase. */
  soltar(): void {
    this.raiz.removeFromParent();
    this.raiz.position.set(0, 0, 0);
    this.raiz.quaternion.identity();
    this.raiz.scale.setScalar(1);
    this.raiz.visible = true;
    this.#aoFim = null;
    this.tocar('parado', { transicao: 0 });
  }
}
