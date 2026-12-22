import {
  type AnimationClip,
  AnimationMixer,
  CapsuleGeometry,
  Group,
  type Material,
  Mesh,
  type MeshLambertMaterial,
  MeshPhongMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { TAU, degrau, misturar } from '../../motor/contas';
import type { Modelo } from '../../motor/modelos';
import { Sorteio } from '../../motor/sorteio';
import { molhar, molharVivo } from './agua';
import type { CorpoDeTubarao } from './bicho';
import { BAIA, FIM, FLORESTA, type Fundo, NAUFRAGIO } from './fundo';
import { duplicar } from './modelos';

type Tipo = 'sereia' | 'mergulhador' | 'escafandro';

class Corpo {
  readonly raiz = new Group();
  readonly #cauda: (Object3D | undefined)[] = [];
  #mixer: AnimationMixer | null = null;

  constructor(objeto: Object3D, animacoes: readonly AnimationClip[], clipe: string | null, s: Sorteio, readonly tipo: Tipo, readonly fase: number) {
    this.raiz.add(objeto);
    const nomes = new Map<string, Object3D>();
    objeto.traverse(o => {
      if (o.name) nomes.set(o.name, o);
      o.frustumCulled = o.castShadow = false;
    });
    if (tipo === 'sereia') for (let i = 1; i <= 5; i++) this.#cauda.push(nomes.get(`cauda_${i}`));
    const achado = animacoes.find(a => a.name === clipe);
    if (!achado) return;
    // A sereia não tem pernas: ficam só as trilhas dos ossos que existem.
    const meu = achado.clone();
    meu.tracks = meu.tracks.filter(t => nomes.has(t.name.split('.')[0]!));
    this.#mixer = new AnimationMixer(objeto);
    const acao = this.#mixer.clipAction(meu);
    acao.time = s.valor() * meu.duration;
    acao.timeScale = tipo === 'sereia' ? 0.6 : 0.5;
    acao.play();
  }

  animar(tempo: number, dt: number): void {
    this.#mixer?.update(dt);
    // A cauda empurra para cima e para baixo, como a de um golfinho.
    this.#cauda.forEach((osso, i) => {
      if (osso) osso.rotation.x = Math.sin(tempo * 3.1 + this.fase * 3 - (i + 1) * 0.75) * (0.115 + i * 0.045);
    });
  }
}

interface Morador {
  corpo: Corpo;
  centro: Vector3;
  raio: number;
  ritmo: number;
}

interface Passagem {
  raiz: Group;
  animar(tempo: number, dt: number): void;
  /** Quanto o corpo deita, a partir de como ele foi modelado. */
  deita: number;
  /** Metros à frente do jogador em que cruza, e quanto se afasta da linha entre ele e a câmera. */
  longe: number;
  folga: number;
}

interface Fila {
  espera: number;
  dura: number;
  tempo: number;
  quem: Passagem | null;
  de: Vector3;
  ate: Vector3;
}

const D = new Vector3();
const P = new Vector3();
const FRENTE = new Vector3();
const LADO = new Vector3();

/** Tira `p` da linha entre a câmera e o jogador: ninguém passa na frente dele. A saída é contínua, sem pulo. */
export function abrirCaminho(p: Vector3, camera: Vector3, jogador: Vector3, folga: number): void {
  D.copy(jogador).sub(camera);
  const comprimento = D.length() || 1;
  D.divideScalar(comprimento);
  P.copy(p).sub(camera);
  const ao = P.dot(D);
  // Mais atrás da câmera ou mais à frente do jogador, a folga some aos poucos.
  const perto = degrau(-folga, 0, ao) * degrau(comprimento + folga * 1.6, comprimento + folga * 0.4, ao);
  if (perto <= 0) return;
  P.addScaledVector(D, -ao);
  const d = P.length();
  const quer = folga * perto;
  if (d >= quer) return;
  if (d < 0.05) P.set(-D.z, 0.4, D.x).normalize();
  else P.divideScalar(d);
  p.addScaledVector(P, quer - d);
}

/**
 * Quem vive na água: sereias e mergulhadores espalhados pelo percurso, escafandristas que andam no fundo, e as
 * passagens, em que alguém cruza o quadro de ponta a ponta, perto de quem nada.
 */
export class Moradores extends Group {
  readonly #todos: Morador[] = [];
  readonly #passagens: Passagem[] = [];
  /** Duas passagens de cada vez, desencontradas. */
  readonly #filas: Fila[] = [0.4, 2.1].map(espera => ({ espera, dura: 0, tempo: 0, quem: null, de: new Vector3(), ate: new Vector3() }));
  #vez = 0;

  constructor(
    private readonly fundo: Fundo,
    sereia: Modelo | null,
    mergulhador: Modelo | null,
    animacoes: readonly AnimationClip[],
    tubarao: CorpoDeTubarao,
  ) {
    super();
    const s = new Sorteio(fundo.semente * 5 + 31);
    const claros = new Map<Material, Material>();
    const escuros = new Map<Material, Material>();
    const reserva = molhar(new MeshPhongMaterial({ color: '#5f8f7a' }));
    const criar = (tipo: Tipo, sombra: boolean): Corpo => {
      const modelo = tipo === 'sereia' ? sereia : mergulhador;
      const tratar = (m: Material) => {
        // Metade é quase silhueta, como no clipe: recorta contra a água clara.
        if (sombra) (m as MeshLambertMaterial).color?.multiplyScalar(0.3);
        return molharVivo(m, sombra ? 0.35 : 0.8, 0.6);
      };
      const objeto = modelo ? duplicar(modelo, tratar, sombra ? escuros : claros) : new Mesh(new CapsuleGeometry(0.25, 1.2, 4, 10).translate(0, 0.9, 0), reserva);
      const clipe = tipo === 'sereia' ? 'nadar_parado' : tipo === 'mergulhador' ? 'nadar' : 'andar';
      const corpo = new Corpo(objeto, modelo ? animacoes : [], clipe, s, tipo, s.valor() * TAU);
      this.add(corpo.raiz);
      return corpo;
    };
    const morar = (tipo: Tipo, sombra: boolean, z: number, desvio: number, alto: number) => {
      const x = fundo.caminho(z) + desvio;
      const anda = tipo === 'escafandro';
      this.#todos.push({
        corpo: criar(tipo, sombra),
        centro: new Vector3(x, fundo.piso(x, z) + alto, z),
        raio: anda ? 2.4 : s.entre(2, 4),
        ritmo: (anda ? 0.11 : s.entre(0.24, 0.36)) * (s.chance(0.5) ? 1 : -1),
      });
    };
    // Na saída da fenda, um grupo no meio da fresta: é o que se vê de lá de dentro.
    for (const [z, x, y] of [[66, 1.5, 10], [71, -2.5, 13], [76, 2.8, 8]] as const) morar('sereia', true, z, x, y);
    for (let i = 0; i < 34; i++) {
      // Mais gente na água aberta, onde não há mais nada para ver.
      const z = misturar(BAIA + 14, FIM - 34, (i / 34) ** 1.25);
      const lado = i % 2 ? 1 : -1;
      const aberta = z < NAUFRAGIO - 6;
      morar(i % 5 === 2 ? 'mergulhador' : 'sereia', i % 3 === 0, z, lado * s.entre(2.4, aberta ? 7 : 6), aberta ? s.entre(5, 14) : s.entre(2.5, 8));
    }
    for (const [z, desvio] of [[NAUFRAGIO + 12, -4.5], [NAUFRAGIO + 26, 5], [FLORESTA + 12, -5]] as const) morar('escafandro', false, z, desvio, 0);

    // O clipe `nadar` já deita o corpo; o da sereia a deixa em pé.
    const passar = (corpo: Corpo, longe: number) =>
      this.#passagens.push({ raiz: corpo.raiz, animar: (t, dt) => corpo.animar(t, dt), deita: corpo.tipo === 'sereia' ? 1.25 : 0, longe, folga: 1.15 });
    passar(criar('sereia', false), 2.3);
    passar(criar('mergulhador', true), 2.9);
    this.add(tubarao.raiz);
    this.#passagens.push({ raiz: tubarao.raiz, animar: (_, dt) => tubarao.animar(dt, 5, 0, 0.05), deita: 0, longe: 5, folga: 2 });
    passar(criar('sereia', true), 2.6);
    passar(criar('sereia', false), 3);
    for (const p of this.#passagens) p.raiz.visible = false;
  }

  /** `calmo` diz se pode começar uma passagem: com o tubarão atacando, ninguém rouba a cena. */
  atualizar(tempo: number, dt: number, jogador: Vector3, velocidade: Vector3, camera: Vector3, calmo: boolean): void {
    FRENTE.copy(jogador).sub(camera).normalize();
    for (const { corpo, centro, raio, ritmo } of this.#todos) {
      const { raiz, tipo, fase } = corpo;
      const longe = Math.abs(centro.z - jogador.z) > 46;
      // Bem atrás da câmera ninguém aparece: não vale mover o esqueleto.
      raiz.visible = !longe && P.copy(centro).sub(camera).dot(FRENTE) > -raio - 3;
      if (!raiz.visible) continue;
      corpo.animar(tempo, dt);
      const a = fase + tempo * ritmo;
      const sinal = Math.sign(ritmo);
      const [x, z] = [centro.x + Math.sin(a) * raio, centro.z + Math.cos(a) * raio];
      const rumo = Math.atan2(Math.cos(a) * sinal, -Math.sin(a) * sinal);
      if (tipo === 'escafandro') {
        raiz.position.set(x, this.fundo.altura(x, z), z);
        raiz.rotation.set(0, rumo, 0, 'YXZ');
        continue;
      }
      raiz.position.set(x, Math.max(this.fundo.piso(x, z) + 1.6, centro.y + Math.sin(tempo * 0.5 + fase) * 1.1), z);
      abrirCaminho(raiz.position, camera, jogador, 1.3);
      raiz.rotation.set((tipo === 'sereia' ? 1.05 : 0) + Math.sin(tempo * 0.5 + fase + 1.4) * -0.25, rumo, -0.25 * sinal, 'YXZ');
    }
    for (const f of this.#filas) this.#passar(f, tempo, dt, jogador, velocidade, camera, calmo);
  }

  #passar(f: Fila, tempo: number, dt: number, jogador: Vector3, velocidade: Vector3, camera: Vector3, calmo: boolean): void {
    if (!f.quem) {
      if (!calmo || jogador.z < BAIA + 4 || jogador.z > FIM - 34) return;
      f.espera -= dt;
      if (f.espera > 0) return;
      const vez = this.#vez++;
      f.quem = this.#passagens[vez % this.#passagens.length]!;
      f.dura = 3.4;
      f.tempo = 0;
      const lado = vez % 2 ? 1 : -1;
      // Cruza o quadro de verdade: o lado é o da câmera, e o encontro é onde o jogador vai estar na metade.
      LADO.set(-FRENTE.z, 0, FRENTE.x).normalize();
      P.copy(jogador).addScaledVector(velocidade, f.dura * 0.5).addScaledVector(FRENTE, f.quem.longe);
      P.y += ((vez * 1.7) % 2.2) - 0.7;
      D.copy(LADO).multiplyScalar(lado * 8.5).addScaledVector(FRENTE, 2.5);
      D.y += lado * 1.6;
      f.de.copy(P).add(D);
      f.ate.copy(P).sub(D);
      f.quem.raiz.position.copy(f.de);
      return;
    }
    const { raiz, folga, deita } = f.quem;
    f.tempo += dt;
    const t = f.tempo / f.dura;
    raiz.visible = t < 1;
    if (t >= 1) {
      f.quem = null;
      f.espera = 0.3;
      return;
    }
    raiz.position.lerpVectors(f.de, f.ate, t);
    raiz.position.y = Math.max(raiz.position.y, this.fundo.piso(raiz.position.x, raiz.position.z) + 1.4);
    D.copy(f.ate).sub(f.de);
    raiz.rotation.set(deita - Math.atan2(D.y, Math.hypot(D.x, D.z)), Math.atan2(D.x, D.z), Math.sin(tempo * 0.9) * 0.4, 'YXZ');
    abrirCaminho(raiz.position, camera, jogador, folga);
    f.quem.animar(tempo, dt);
  }
}
