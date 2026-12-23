import { Color, Group, type Material, Matrix4, type Mesh, type MeshPhongMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { type Modelo, copiarModelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { Lenhador } from './lenhadores';
import type { Mapa } from './mapa';
import { ajustar } from './materiais';
import { alcancar, virarNoMundo } from './membros';

const CIMA = new Vector3(0, 1, 0);

/** Corpo do elenco com material da mata. `tinta` troca a cor de um dos panos. */
export function vestir(modelo: Modelo, animacoes: Modelo, tinta: Record<string, Color> = {}): Personagem {
  const p = new Personagem('buck', { objeto: copiarModelo(modelo), animacoes: animacoes.animacoes });
  const copias = new Map<Material, MeshPhongMaterial>();
  p.raiz.traverse(o => {
    o.frustumCulled = false;
    const malha = o as Mesh;
    if (!malha.isMesh) return;
    const original = malha.material as MeshPhongMaterial;
    let m = copias.get(original);
    if (!m) {
      m = original.clone();
      m.userData = {};
      const cor = tinta[m.name];
      if (cor) m.color.copy(cor);
      ajustar(m, { preenche: 0.22, perto: true });
      copias.set(original, m);
    }
    malha.material = m;
  });
  return p;
}

/** Punho, no espaço do objeto segurado: lugar, direção do polegar e dos dedos. */
export interface Punho {
  lugar: Vector3;
  polegar: Vector3;
  dedos: Vector3;
}

export const giroDoPunho = ({ polegar, dedos }: Punho): Quaternion => {
  const z = dedos.clone().normalize();
  const x = polegar.clone().cross(z).normalize();
  const y = z.clone().cross(x);
  return new Quaternion().setFromRotationMatrix(BASE.makeBasis(x, y, z));
};
const BASE = new Matrix4();

/** Leva a palma até o punho: o encaixe da mão coincide com ele. */
export function segurar(p: Personagem, lado: 'E' | 'D', lugar: Vector3, giro: Quaternion | null, polo: Vector3): void {
  const [braco, antebraco, mao, encaixe] = [`braco_${lado}`, `antebraco_${lado}`, `mao_${lado}`, `encaixe_mao_${lado}`].map(n => p.osso(n)) as (Object3D | null)[];
  if (!braco || !antebraco || !mao || !encaixe) return;
  const daMao = giro ? giro.clone().multiply(encaixe.quaternion.clone().invert()) : null;
  const punho = lugar.clone();
  if (daMao) punho.sub(encaixe.position.clone().applyQuaternion(daMao));
  alcancar(braco, antebraco, mao, punho, polo);
  if (daMao) virarNoMundo(mao, daMao);
}

/** Graus na base dos dedos, no meio deles, e do polegar para a palma e para os dedos. */
export type Dedos = readonly [base: number, meio: number, opoe: number, fecha: number];

/** Dobra os dedos por cima da animação deste quadro. Os ossos deles nascem alinhados com o da mão. */
export function fecharDedos(p: Personagem, lado: 'E' | 'D', [base, meio, opoe, fecha]: Dedos): void {
  const encaixe = p.osso(`encaixe_mao_${lado}`);
  if (!encaixe) return;
  const s = lado === 'D' ? 1 : -1;
  const polegar = new Vector3(0, 1, 0).applyQuaternion(encaixe.quaternion);
  const dedos = new Vector3(0, 0, 1).applyQuaternion(encaixe.quaternion);
  const palma = polegar.clone().cross(dedos).multiplyScalar(s);
  const dobrar = (nome: string, eixo: Vector3, graus: number) =>
    p.osso(`${nome}_${lado}`)?.quaternion.premultiply(GIRO.setFromAxisAngle(eixo, (graus * Math.PI) / 180));
  dobrar('falange', polegar.clone().multiplyScalar(s), base);
  dobrar('ponta', polegar.clone().multiplyScalar(s), meio);
  dobrar('polegar', palma, -s * fecha);
  dobrar('polegar', dedos, -s * opoe);
}
const GIRO = new Quaternion();

interface Porte {
  /** Punho de trás, a partir do peito de quem carrega: esquerda, cima, frente. */
  lugar: Vector3;
  /** Para onde o sabre aponta. */
  sabre: Vector3;
}

const PORTES: Record<'peito' | 'alto' | 'golpe' | 'baixo' | 'roda', Porte> = {
  peito: { lugar: new Vector3(-0.2, -0.2, 0.2), sabre: new Vector3(0.62, 0.46, 0.6) },
  alto: { lugar: new Vector3(-0.17, 0.2, 0.26), sabre: new Vector3(0.18, 0.86, 0.45) },
  golpe: { lugar: new Vector3(-0.12, -0.1, 0.36), sabre: new Vector3(0.12, 0.02, 1) },
  // Lâmina deitada, apontada para o meio da roda.
  roda: { lugar: new Vector3(-0.14, -0.06, 0.34), sabre: new Vector3(0.06, 0.1, 1) },
  baixo: { lugar: new Vector3(-0.22, -0.4, 0.2), sabre: new Vector3(0.35, -0.42, 0.8) },
};

const ATRAS: Punho = { lugar: new Vector3(0, 0.035, 0.03), polegar: new Vector3(0, 0, 1), dedos: new Vector3(0.6, -0.8, 0) };
const FRENTE: Punho = { lugar: new Vector3(0, 0.142, 0.25), polegar: new Vector3(-1, 0, 0), dedos: new Vector3(0, -0.45, 0.9) };

/** Um lenhador na tela: pernas no rumo em que anda, tronco virado para o alvo e a serra nas duas mãos. */
export class Serrador {
  readonly raiz = new Group();
  readonly #pessoa: Personagem;
  readonly #serra: Object3D;
  readonly #lugar = PORTES.peito.lugar.clone();
  readonly #sabre = PORTES.peito.sabre.clone();
  readonly #antes = { x: 0, y: 0, z: 0, rumo: 0 };
  readonly #agora = { x: 0, y: 0, z: 0, rumo: 0 };
  #giroDasPernas = 0;
  #tempo: number;

  constructor(modelo: Modelo, animacoes: Modelo, serra: Modelo, private readonly qual: number) {
    const tons = [[1, 1, 1], [1.12, 0.92, 1], [0.8, 0.9, 1.35], [1.1, 1.05, 0.7], [0.85, 0.72, 0.72], [1.15, 1.2, 1.1]][qual % 6] as [number, number, number];
    const boina = [[1, 1, 1], [1.5, 0.5, 0.45], [0.6, 0.6, 1], [0.5, 0.5, 0.5], [1.2, 1, 0.6], [0.6, 0.9, 0.7]][qual % 6] as [number, number, number];
    this.#pessoa = vestir(modelo, animacoes, { camisa: new Color(...tons), bone: new Color(...boina) });
    this.#pessoa.raiz.scale.setScalar(0.97 + ((qual * 0.37) % 1) * 0.1);
    this.#serra = copiarModelo(serra);
    this.#serra.traverse(o => {
      const malha = o as Mesh;
      if (!malha.isMesh) return;
      const m = (malha.material as MeshPhongMaterial).clone();
      m.userData = {};
      ajustar(m, { preenche: 0.3, perto: true });
      malha.material = m;
    });
    this.#tempo = qual * 1.7;
    this.raiz.add(this.#pessoa.raiz, this.#serra);
  }

  passo(l: Lenhador): void {
    Object.assign(this.#antes, this.#agora);
    Object.assign(this.#agora, { x: l.x, y: l.y, z: l.z, rumo: l.rumo });
  }

  desenhar(alfa: number, dt: number, l: Lenhador): void {
    this.#tempo += dt;
    const [a, b] = [this.#antes, this.#agora];
    const p = this.#pessoa;
    const rumo = a.rumo + giroCurto(a.rumo, b.rumo) * alfa;
    p.raiz.position.set(misturar(a.x, b.x, alfa), misturar(a.y, b.y, alfa), misturar(a.z, b.z, alfa));

    // De lado ou de costas, as pernas seguem o caminho e só o tronco encara o alvo.
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const rapidez = Math.hypot(dx, dz) * 60;
    let vira = rapidez > 0.4 ? giroCurto(rumo, Math.atan2(dx, dz)) : 0;
    let sentido = 1;
    if (Math.abs(vira) > 1.75) {
      vira -= Math.sign(vira) * Math.PI;
      sentido = -1;
    }
    this.#giroDasPernas = aproximar(this.#giroDasPernas, limitar(vira, -1.3, 1.3), 9, dt);
    p.raiz.rotation.y = rumo + this.#giroDasPernas;
    const corre = degrau(2.8, 4.6, rapidez);
    const anda = degrau(0.15, 0.7, rapidez);
    p.misturar({ parado: 1 - anda + 0.001, andar: anda * (1 - corre) + 0.001, correr: anda * corre + 0.001 }, 0.14);
    p.acompanhar(rapidez * sentido);
    p.atualizar(dt);
    for (const osso of ['coluna', 'peito', 'pescoco']) p.girarOsso(osso, CIMA, (-this.#giroDasPernas * 0.94) / 3);

    const nome = l.estado === 'avisando' ? 'alto' : l.estado === 'investindo' ? 'golpe' : l.estado === 'cansado' ? 'baixo' : l.estado === 'fechando' ? 'roda'
      : l.estado === 'em_volta' ? (Math.sin(this.#tempo * 1.4 + this.qual * 2) > 0.1 ? 'alto' : 'peito') : 'peito';
    const alvo = PORTES[nome];
    const pressa = nome === 'golpe' ? 16 : 8;
    const k = 1 - Math.exp(-pressa * dt);
    this.#lugar.lerp(alvo.lugar, k);
    this.#sabre.lerp(alvo.sabre, k);
    this.#porSerra(rumo, nome === 'alto' || nome === 'golpe' || nome === 'roda' ? 1 : 0.35);
  }

  #porSerra(rumo: number, giro: number): void {
    const p = this.#pessoa;
    const serra = this.#serra;
    p.raiz.updateWorldMatrix(true, true);
    const peito = p.posicaoDoOsso('peito');
    const treme = (f: number) => Math.sin(this.#tempo * f) * 0.0035 * giro;
    serra.position.copy(this.#lugar).applyAxisAngle(CIMA, rumo).add(peito);
    serra.position.y += treme(97);
    serra.position.x += treme(83);
    const z = this.#sabre.clone().normalize().applyAxisAngle(CIMA, rumo);
    const x = CIMA.clone().cross(z).normalize();
    serra.quaternion.setFromRotationMatrix(BASE.makeBasis(x, z.clone().cross(x), z));
    serra.updateWorldMatrix(true, true);
    const polos = { D: new Vector3(-0.8, -0.7, -0.3), E: new Vector3(0.7, -0.9, 0) };
    for (const [lado, punho] of [['D', ATRAS], ['E', FRENTE]] as const) {
      const lugar = serra.localToWorld(punho.lugar.clone());
      segurar(p, lado, lugar, serra.quaternion.clone().multiply(giroDoPunho(punho)), polos[lado].applyAxisAngle(CIMA, rumo));
    }
  }
}

/** A moradora: mãos na barriga, e um aceno para quem passa. */
export class Moradora {
  readonly raiz: Group;
  readonly #pessoa: Personagem;
  #acena = 0;
  #levanta = 0;
  #tempo = 0;
  #olha = 0;

  constructor(mapa: Mapa, modelo: Modelo, animacoes: Modelo) {
    this.#pessoa = vestir(modelo, animacoes);
    this.raiz = this.#pessoa.raiz;
    const { x, z } = mapa.moradora;
    this.raiz.position.set(x, mapa.altura(x, z), z);
    this.raiz.rotation.y = -2.3;
    this.raiz.scale.setScalar(0.94);
  }

  acenar(): void {
    this.#acena = 2.6;
  }

  desenhar(dt: number, visto: Vector3): void {
    this.#tempo += dt;
    this.#acena = Math.max(0, this.#acena - dt);
    const p = this.#pessoa;
    const { x, z } = this.raiz.position;
    const para = giroCurto(this.raiz.rotation.y, Math.atan2(visto.x - x, visto.z - z));
    this.#olha = aproximar(this.#olha, Math.abs(para) < 1.9 ? limitar(para, -1.1, 1.1) : 0, 4, dt);
    p.atualizar(dt);
    p.girarOsso('peito', CIMA, this.#olha * 0.35);
    p.girarOsso('cabeca', CIMA, this.#olha * 0.6);
    p.raiz.updateWorldMatrix(true, true);
    const r = this.raiz.rotation.y + this.#olha * 0.2;
    const mundo = (px: number, py: number, pz: number) => new Vector3(px, py, pz).applyAxisAngle(CIMA, r).add(this.raiz.position);
    const giro = (punho: Omit<Punho, 'lugar'>) =>
      new Quaternion().setFromAxisAngle(CIMA, r).multiply(giroDoPunho({ ...punho, lugar: CIMA }));
    segurar(p, 'E', mundo(0.1, 0.99, 0.27), giro({ polegar: new Vector3(0.2, 0.9, 0.3), dedos: new Vector3(-0.95, -0.1, 0.25) }), mundo(1, 0, -0.5).sub(this.raiz.position));
    this.#levanta = aproximar(this.#levanta, this.#acena > 0.3 ? 1 : 0, 7, dt);
    const k = this.#levanta;
    const abano = Math.sin(this.#tempo * 9) * 0.11 * k;
    const lugar = mundo(-0.1, 0.99, 0.27).lerp(mundo(-0.42 + abano, 1.62, 0.22), k);
    const solta = giro({ polegar: new Vector3(-0.2, 0.9, 0.3), dedos: new Vector3(0.95, -0.1, 0.25) })
      .slerp(giro({ polegar: new Vector3(1, 0.1 - abano, 0), dedos: new Vector3(abano * 2, 1, 0.1) }), k);
    segurar(p, 'D', lugar, solta, mundo(-1, -0.4, -0.3).sub(this.raiz.position));
  }
}
