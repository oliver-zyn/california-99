import { type Object3D, Vector3 } from 'three';
import { degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import type { IdPersonagem } from '../../motor/tipos';
import { firmarPe, guardar, levarMao, type Pose, QUEDAS, vestir } from './poses';

/** Segundos desde o corte para a plataforma. */
export const RODA = { pousa: 0.34, levanta: 1.15, entram: 1.15, chegam: 2.75, solta: 2.7, maos: 2.75, carga: 3.2, apaga: 3.9, estouro: 6.1 };
/** O cubo no meio da roda, e o tamanho dele. */
export const CUBO = new Vector3(0, 1.32, 0);
export const LADO_DO_CUBO = 0.54;
const QUEDA_FINAL = 7;

type Lugar = readonly [angulo: number, distancia: number];
/** Em volta do cubo, antes do estouro. A câmera olha de `angulo` 0. */
const LUGARES: Record<IdPersonagem, Lugar> = { milo: [Math.PI, 1.12], ray: [-1.85, 1.34], buck: [-0.36, 1.5], dutch: [0.78, 1.42] };
/** Depois dele, numa conversa: dois a dois, ao alcance do braço um do outro. */
const FINAIS: Record<IdPersonagem, Lugar> = { milo: [2.7, 0.82], dutch: [1.55, 0.86], ray: [-0.5, 0.88], buck: [-1.55, 0.82] };
/** De onde vêm os dois que entram pela frente da lente. */
const DE_FORA: Partial<Record<IdPersonagem, { x: number; z: number; atraso: number }>> = { buck: { x: -0.95, z: 5.5, atraso: 0 }, dutch: { x: 1.55, z: 5.9, atraso: 0.3 } };
export const TODOS = Object.keys(LUGARES) as IdPersonagem[];

const DE_PE: Pose = { coluna: [2, 0, 0], peito: [0, 0, 0], pescoco: [2, 0, 0], cabeca: [0, 0, 0] };
/** Braços caídos, com o cotovelo quase reto. */
const SOLTO: Pose = {
  ombro_E: [0, 0, -4], braco_E: [6, 0, -35], antebraco_E: [26, 0, -4], mao_E: [6, 0, 0],
  ombro_D: [0, 0, 4], braco_D: [2, 0, 36], antebraco_D: [20, 0, 4], mao_D: [6, 0, 0],
};
const AGACHADO: Pose = {
  quadril: [46, 0, 0], coluna: [18, 0, 0], peito: [14, 0, 0], pescoco: [-22, 0, 0], cabeca: [-26, 0, 0],
  braco_E: [-34, 0, -8], antebraco_E: [10, 0, 0], braco_D: [52, 0, -24], antebraco_D: [14, 0, 0],
};
const CORRENDO_BAIXO: Pose = { coluna: [16, 0, 0], peito: [10, 0, 0], pescoco: [-12, 0, 0], cabeca: [-10, 0, 0] };

/** O jeito de cada um ficar parado: perna de apoio, abertura e avanço dos pés, giro do quadril. */
const JEITOS: Record<IdPersonagem, { apoio: 1 | -1; abre: number; avanca: number; quadril: number }> = {
  ray: { apoio: 1, abre: 0.13, avanca: 0.1, quadril: 5 },
  dutch: { apoio: -1, abre: 0.17, avanca: 0.13, quadril: 4 },
  milo: { apoio: 1, abre: 0.12, avanca: 0.05, quadril: 5 },
  buck: { apoio: -1, abre: 0.2, avanca: 0.16, quadril: 3 },
};

const no = ([a, d]: Lugar, alvo: Vector3) => alvo.set(Math.sin(a) * d, 0, Math.cos(a) * d);
const v = new Vector3();
const w = new Vector3();
const polo = new Vector3();

/** Janela de tempo que sobe, segura e desce, dentro de um ciclo que se repete. */
const gesto = (t: number, ciclo: number, de: number, ate: number, rampa = 0.35) => {
  const x = ((t % ciclo) + ciclo) % ciclo;
  return degrau(de, de + rampa, x) * degrau(ate, ate - rampa, x);
};
const CICLO = 11;

/** Os quatro na plataforma: a chegada, as mãos no cubo e a conversa do fim. */
export class Roda {
  constructor(private readonly quatro: Record<IdPersonagem, Personagem>) {}

  /** Onde `id` está e para onde olha. `t`: segundos da roda; `depois`: segundos desde o estouro. */
  lugar(id: IdPersonagem, t: number, depois: number, alvo: Vector3): number {
    if (depois > 0) {
      no(FINAIS[id], alvo);
      return FINAIS[id][0] + Math.PI;
    }
    no(LUGARES[id], alvo);
    const rumo = LUGARES[id][0] + Math.PI;
    if (id === 'ray') alvo.y = QUEDA_FINAL * (1 - limitar(t / RODA.pousa, 0, 1) ** 1.15);
    const fora = DE_FORA[id];
    if (!fora) return rumo;
    const k = this.#entrada(id, t);
    const caminho = Math.atan2(alvo.x - fora.x, alvo.z - fora.z);
    alvo.x = misturar(fora.x, alvo.x, k);
    alvo.z = misturar(fora.z, alvo.z, k);
    return caminho + giroCurto(caminho, rumo) * degrau(0.75, 1, k);
  }

  /** De 0 (fora do quadro) a 1 (no lugar). Anda por igual e freia no último passo. */
  #entrada(id: IdPersonagem, t: number): number {
    const fora = DE_FORA[id];
    if (!fora) return 1;
    const x = limitar((t - RODA.entram - fora.atraso) / (RODA.chegam - RODA.entram), 0, 1);
    return x < 0.7 ? x * 1.176 : 1 - (1 - x) ** 2 * 1.96;
  }

  aparece(id: IdPersonagem, t: number, depois: number): boolean {
    return depois > 0 || !DE_FORA[id] || this.#entrada(id, t) > 0;
  }

  /** O cubo: na mão de MILO, depois solto no meio. */
  cubo(t: number, tempo: number, alvo: Vector3): Vector3 {
    no(LUGARES.milo, v).multiplyScalar(1 - 0.44 / LUGARES.milo[1]).setY(1.46);
    const solto = degrau(RODA.solta, RODA.solta + 0.7, t);
    return alvo.copy(v).lerp(CUBO, solto).setY(misturar(v.y, CUBO.y, solto) + Math.sin(tempo * 1.8) * 0.03 * solto);
  }

  /** Quanto o corpo de `id` treme de rir agora, de 0 a 1. */
  #riso(id: IdPersonagem, depois: number): number {
    const n = TODOS.indexOf(id);
    return Math.max(gesto(depois + n * 0.25, CICLO, 2.4, 5.6, 0.6), gesto(depois + n * 0.4, CICLO, 7.6, 10, 0.6));
  }

  /** De pé, com o peso numa perna. `baixa` dobra os joelhos, em metros. */
  #dePe(p: Personagem, tempo: number, baixa = 0, peso = 1): void {
    const jeito = JEITOS[p.id];
    const n = TODOS.indexOf(p.id);
    const quadril = p.osso('quadril') as Object3D | null;
    if (!quadril) return;
    guardar(quadril);
    // O peso passa devagar de uma perna para a outra.
    const balanco = Math.sin(tempo * 0.55 + n * 1.7) * 0.35 + 0.65;
    const lado = jeito.apoio * 0.045 * balanco;
    const respira = Math.sin(tempo * 1.9 + n) * 0.5;
    vestir(p, {
      ...DE_PE, ...SOLTO,
      quadril: [0, jeito.apoio * -6, jeito.apoio * jeito.quadril * balanco],
      coluna: [2 + respira * 0.6, 0, jeito.apoio * -jeito.quadril * balanco * 1.2],
      peito: [respira * -1.2, jeito.apoio * 5, 0],
    }, undefined, 0, peso);
    quadril.position.lerp(v.set(lado, 0.945 - baixa, 0), peso);
    if (peso < 0.5) return;
    for (const l of ['E', 'D'] as const) {
      const s = l === 'E' ? 1 : -1;
      const livre = s !== jeito.apoio;
      const alvo = p.raiz.localToWorld(v.set(s * jeito.abre + lado * 0.6, 0.078, livre ? jeito.avanca : -jeito.avanca * 0.35)).clone();
      const abre = s * (livre ? 0.55 : 0.2);
      polo.set(Math.sin(abre), 0, Math.cos(abre)).applyQuaternion(p.raiz.quaternion);
      firmarPe(p, l, alvo, polo);
    }
  }

  /** Vira a cabeça e um pouco do peito para `alvo`, no mundo. */
  #olhar(p: Personagem, alvo: Vector3, extra = 0): void {
    p.raiz.updateWorldMatrix(true, false);
    p.raiz.worldToLocal(w.copy(alvo));
    const lado = limitar(Math.atan2(w.x, w.z), -1.25, 1.25);
    const graus = (lado * 180) / Math.PI;
    vestir(p, { pescoco: [2, graus * 0.35, 0], cabeca: [extra, graus * 0.42, 0], peito: [0, graus * 0.2, 0] });
  }

  /** Chame depois de `atualizar`, com `raiz` já no lugar. */
  posar(id: IdPersonagem, t: number, depois: number, tempo: number): void {
    const p = this.quatro[id];
    if (depois > 0) return this.#conversar(p, depois, tempo);
    const maos = degrau(RODA.maos, RODA.maos + 0.75, t);
    if (id === 'ray') {
      const pousou = degrau(RODA.pousa - 0.05, RODA.pousa + 0.12, t);
      const sobe = degrau(RODA.levanta, RODA.levanta + 0.85, t);
      if (pousou < 1) vestir(p, QUEDAS[0]!, undefined, 0, 1);
      if (pousou > 0) {
        const fundo = pousou * (1 - sobe);
        this.#dePe(p, tempo, 0.5 * fundo, pousou);
        vestir(p, AGACHADO, undefined, 0, fundo);
        if (fundo > 0) for (const l of ['E', 'D'] as const) this.#pisar(p, l, fundo);
      }
    } else if (DE_FORA[id]) {
      const chegou = degrau(0.86, 1, this.#entrada(id, t));
      vestir(p, CORRENDO_BAIXO, undefined, 0, 1 - chegou);
      this.#dePe(p, tempo, 0.05 * (1 - maos), chegou);
    } else this.#dePe(p, tempo);

    if (id === 'milo') {
      const segura = 1 - degrau(RODA.solta, RODA.solta + 0.6, t);
      this.cubo(t, tempo, w);
      const [x, y, z] = [w.x, w.y, w.z];
      for (const [l, s] of [['E', 1], ['D', -1]] as const) levarMao(p, l, v.set(x + s * 0.3, y - 0.1, z - 0.06), segura, new Vector3(s, -1.2, 0));
    }
    if (maos > 0) {
      vestir(p, { coluna: [9, 0, 0], pescoco: [-4, 0, 0] }, undefined, 0, maos * 0.9);
      const perto = v.copy(p.raiz.position).setY(0).normalize();
      // Quem tem a direita livre estende a direita; MILO, de frente, dá as duas.
      const alvo = new Vector3().copy(perto).multiplyScalar(0.36).add(CUBO);
      const treme = degrau(RODA.carga, RODA.estouro, t) * 0.012;
      alvo.x += Math.sin(tempo * 61 + p.raiz.position.x * 9) * treme;
      alvo.y += Math.sin(tempo * 53 + p.raiz.position.z * 9) * treme;
      levarMao(p, 'D', alvo, maos, polo.set(0, -1, 0));
      if (id === 'milo') levarMao(p, 'E', alvo.add(new Vector3(0.16, -0.1, 0)), maos, polo.set(0.4, -1, 0));
    }
  }

  /** Mantém a sola no chão com o quadril baixo. */
  #pisar(p: Personagem, l: 'E' | 'D', fundo: number): void {
    const s = l === 'E' ? 1 : -1;
    const alvo = p.raiz.localToWorld(v.set(s * misturar(0.13, 0.2, fundo), 0.078, s * 0.14 * fundo)).clone();
    polo.set(s * 0.5, 0, 1).normalize().applyQuaternion(p.raiz.quaternion);
    firmarPe(p, l, alvo, polo);
  }

  #conversar(p: Personagem, depois: number, tempo: number): void {
    const { quatro } = this;
    const id = p.id;
    const n = TODOS.indexOf(id);
    this.#dePe(p, tempo + n * 4);
    // Cada um olha para quem fala; quem fala corre os olhos pelos outros.
    const vez = Math.floor((depois + n * 0.17) / 2.6);
    const falante = TODOS[(vez * 3 + 1) % 4]!;
    const alvoDe = (v0: number) => {
      const fala = TODOS[(v0 * 3 + 1) % 4]!;
      return fala === id ? TODOS[(n + 1 + (v0 % 3)) % 4]! : fala;
    };
    const x = ((depois + n * 0.17) / 2.6) % 1;
    const [a, b] = [quatro[alvoDe(Math.max(0, vez - 1))].raiz.position, quatro[alvoDe(vez)].raiz.position];
    const riso = this.#riso(id, depois);
    const treme = Math.sin(tempo * 21 + n * 2) * riso;
    this.#olhar(p, w.copy(a).lerp(b, degrau(0, 0.22, x)).clone(), -9 * riso + (falante === id ? Math.sin(tempo * 5.3) * 5 : 0));
    vestir(p, { coluna: [4 - 9 * riso * Math.sin(depois * 0.9 + n) + treme * 2.2, 0, 0] }, undefined, 0, 0.8);

    // A boca abre em sílabas para quem fala e fica aberta no riso, com os olhos apertados.
    const silaba = falante === id && riso < 0.3 ? Math.abs(Math.sin(tempo * 9.3) * Math.sin(tempo * 3.7 + n)) * 11 : 0;
    vestir(p, { queixo: [silaba + riso * (11 + 3 * Math.sin(tempo * 21 + n * 2)), 0, 0] });
    if (riso > 0.05) vestir(p, { palpebras: [13, 0, 0] }, undefined, 0, riso);

    const lado = (dx: number, y: number, dz: number, de = p) => de.raiz.localToWorld(new Vector3(dx, y, dz));
    if (id === 'dutch') {
      // Empurra o ombro de MILO, de brincadeira, e volta.
      const vai = gesto(depois, CICLO, 2.5, 4.1, 0.28);
      const { milo } = quatro;
      const perto = this.#lado(p, milo);
      levarMao(p, perto, milo.posicaoDoOsso('peito', new Vector3()).add(w.copy(p.raiz.position).sub(milo.raiz.position).setY(0).normalize().multiplyScalar(0.17)).setY(1.33), vai, polo.set(0, -1, 0));
      if (vai > 0) vestir(p, { coluna: [11, 0, 0] }, undefined, 0, vai * 0.6);
      this.#soltarMao(p, 'E', 1 - (perto === 'E' ? vai : 0));
      this.#soltarMao(p, 'D', 1 - (perto === 'D' ? vai : 0));
    } else if (id === 'buck') {
      // A mão no ombro de RAY.
      const vai = gesto(depois, CICLO, 5.4, 9.4, 0.6);
      const { ray } = quatro;
      const perto = this.#lado(p, ray);
      const ombro = ray.posicaoDoOsso(this.#lado(ray, p) === 'E' ? 'braco_E' : 'braco_D', new Vector3());
      ombro.y += 0.07;
      this.#soltarMao(p, 'E');
      this.#soltarMao(p, 'D');
      levarMao(p, perto, ombro, vai, polo.set(0, -1, 0));
    } else if (id === 'milo') {
      // Mãos nos bolsos da frente; o empurrão o joga para trás.
      const levou = gesto(depois - 0.15, CICLO, 2.5, 3.9, 0.3);
      if (levou > 0) vestir(p, { coluna: [-13, 0, 5], peito: [-6, 8, 0] }, undefined, 0, levou * 0.8);
      for (const [l, s] of [['E', 1], ['D', -1]] as const) levarMao(p, l, lado(s * 0.17, 0.87, 0.1), 1, polo.set(s * 0.8, 0, -1).applyQuaternion(p.raiz.quaternion));
    } else {
      // RAY: uma mão na cintura, a outra fala.
      levarMao(p, 'E', lado(0.2, 1.06, 0.06), 1, polo.set(1, 0, -0.5).applyQuaternion(p.raiz.quaternion));
      const fala = gesto(depois, CICLO, 0.9, 2.6, 0.4);
      const solta = this.#aoLadoDaCoxa(p, 'D');
      levarMao(p, 'D', solta.lerp(lado(-0.24, 1.18 + Math.sin(tempo * 6) * 0.05, 0.36), fala * 0.9), 1, polo.set(0, 0, -1).applyQuaternion(p.raiz.quaternion).lerp(w.set(0, -1, 0), fala));
    }
  }

  /** Lugar da mão caída, do lado de fora da calça, por mais aberta que esteja a perna. */
  #aoLadoDaCoxa(p: Personagem, l: 'E' | 'D'): Vector3 {
    p.raiz.updateWorldMatrix(true, true);
    const [coxa, joelho] = [`coxa_${l}`, `canela_${l}`].map(n => p.raiz.worldToLocal(p.posicaoDoOsso(n, new Vector3()))) as [Vector3, Vector3];
    const lugar = coxa.lerp(joelho, 0.35);
    lugar.x += l === 'E' ? 0.19 : -0.19;
    lugar.z += 0.03;
    return p.raiz.localToWorld(lugar.setY(0.84));
  }

  #soltarMao(p: Personagem, l: 'E' | 'D', quanto = 1): void {
    levarMao(p, l, this.#aoLadoDaCoxa(p, l), quanto, polo.set(0, 0, -1).applyQuaternion(p.raiz.quaternion));
  }

  /** O braço de `p` que fica do lado de `outro`. */
  #lado(p: Personagem, outro: Personagem): 'E' | 'D' {
    p.raiz.updateWorldMatrix(true, false);
    return p.raiz.worldToLocal(w.copy(outro.raiz.position)).x > 0 ? 'E' : 'D';
  }
}
