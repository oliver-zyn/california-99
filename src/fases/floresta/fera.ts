import {
  type Bone,
  Color,
  Group,
  type Material,
  type MeshPhongMaterial,
  type Object3D,
  Quaternion,
  SkinnedMesh,
  type Texture,
  Vector3,
} from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import type { Modelo } from '../../motor/modelos';
import { copiarModelo } from '../../motor/modelos';
import { Sorteio } from '../../motor/sorteio';
import type { Mapa } from './mapa';
import { ajustar, semTela } from './materiais';
import { alcancar, virarNoMundo } from './membros';
import { ERGUER, type Urso } from './urso';

const CAMADAS = 9;
/** De pé, passa da cabeça de quem joga por quase um metro. */
const PORTE = 1.3;
/** Pelo dourado, para se destacar da mata escura. */
const PELO = new Color(2.1, 1.62, 0.95);
const EIXO_X = new Vector3(1, 0, 0);
const CIMA = new Vector3(0, 1, 0);

interface Pata {
  alto: Object3D;
  meio: Object3D;
  ponta: Object3D;
  lado: 1 | -1;
  frente: boolean;
  /** Lugar do tornozelo com o urso parado. */
  casa: Vector3;
  /** Momento da passada, no andar e no galope. */
  fase: [number, number];
}

/** O corpo do urso: galope com as patas presas ao chão, urro em pé e patada. */
export class Fera {
  readonly raiz = new Group();
  readonly #ossos = new Map<string, Object3D>();
  readonly #patas: Pata[] = [];
  #fase = 0;
  #empe = 0;
  #boca = 0;
  #pasto = 1;
  #patada = 0;
  #rapidez = 0;
  #tempo = 0;
  readonly #antes = { x: 0, y: 0, z: 0, rumo: 0 };
  readonly #agora = { x: 0, y: 0, z: 0, rumo: 0 };

  constructor(
    private readonly mapa: Mapa,
    modelo: Modelo,
  ) {
    const corpo = copiarModelo(modelo);
    this.raiz.add(corpo);
    this.raiz.name = 'urso';
    this.raiz.scale.setScalar(PORTE);
    corpo.traverse(o => {
      if ((o as Bone).isBone) this.#ossos.set(o.name, o);
      o.frustumCulled = false;
    });
    const pele: SkinnedMesh[] = [];
    corpo.traverse(o => {
      if (!(o instanceof SkinnedMesh)) return;
      o.material = (o.material as Material).clone();
      o.material.userData = {};
      if (o.material.name === 'pelo') (o.material as MeshPhongMaterial).color.multiply(PELO);
      ajustar(o.material, { preenche: 0.24, perto: true });
      if (o.material.name === 'pelo') pele.push(o);
    });
    const fios = pintarFios();
    for (const p of pele) for (let i = 1; i <= CAMADAS; i++) p.parent!.add(criarCamada(p, i / CAMADAS, fios));
    for (const [l, lado] of [['E', 1], ['D', -1]] as const) {
      const direito = lado < 0 ? 1 : 0;
      this.#porPata(`coxa_${l}`, `canela_${l}`, `pe_${l}`, lado, false, [direito * 0.5, direito * 0.12]);
      this.#porPata(`braco_${l}`, `antebraco_${l}`, `pata_${l}`, lado, true, [0.25 + direito * 0.5, 0.5 + direito * 0.13]);
    }
  }

  #porPata(alto: string, meio: string, ponta: string, lado: 1 | -1, frente: boolean, fase: [number, number]): void {
    const [a, m, p] = [alto, meio, ponta].map(n => this.#ossos.get(n)!) as [Object3D, Object3D, Object3D];
    this.raiz.updateMatrixWorld(true);
    this.#patas.push({ alto: a, meio: m, ponta: p, lado, frente, fase, casa: this.raiz.worldToLocal(p.getWorldPosition(new Vector3())) });
  }

  passo(u: Urso): void {
    Object.assign(this.#antes, this.#agora);
    Object.assign(this.#agora, { x: u.x, y: u.y, z: u.z, rumo: u.rumo });
  }

  desenhar(alfa: number, dt: number, u: Urso): void {
    this.#tempo += dt;
    const [a, b] = [this.#antes, this.#agora];
    const rumo = a.rumo + giroCurto(a.rumo, b.rumo) * alfa;
    this.raiz.position.set(misturar(a.x, b.x, alfa), misturar(a.y, b.y, alfa), misturar(a.z, b.z, alfa));
    this.raiz.rotation.y = rumo;
    const { estado, tempo } = u;

    const erguido = (estado === 'erguendo' && tempo < ERGUER - 0.42) || (estado === 'desistiu' && tempo < 1.8);
    this.#empe = aproximar(this.#empe, erguido ? 1 : estado === 'avisando' ? 0.34 : 0, erguido ? 5.5 : 6.5, dt);
    const urra = erguido ? degrau(0.35, 0.6, tempo) : estado === 'avisando' ? 0.7 : estado === 'bote' ? 1 : estado === 'correndo' ? 0.25 : 0.1;
    this.#boca = aproximar(this.#boca, urra, 11, dt);
    this.#pasto = aproximar(this.#pasto, estado === 'pastando' || (estado === 'desistiu' && tempo > 2.4) ? 1 : 0, 5, dt);
    this.#patada = estado === 'bote' ? limitar(tempo / 0.42, 0, 1) : 0;
    this.#rapidez = u.rapidez;

    const v = this.#rapidez;
    const galope = degrau(2.2, 5, v);
    const passada = misturar(1.15 + v * 0.12, 1.3 + v * 0.29, galope);
    this.#fase = (this.#fase + (v * dt) / passada) % 1;
    this.#posarCorpo(galope, degrau(0.1, 1, v));
    this.raiz.updateWorldMatrix(true, true);
    for (const p of this.#patas) this.#posarPata(p, galope, passada, v, rumo);
  }

  #posarCorpo(galope: number, anda: number): void {
    const o = (n: string) => this.#ossos.get(n)!;
    const onda = this.#fase * TAU;
    const k = this.#empe;
    const solto = 1 - k;
    const respira = Math.sin(this.#tempo * 2.1);
    const quadril = o('quadril');
    const balanca = galope * solto;
    quadril.position.set(
      0,
      0.92 + 0.1 * k + balanca * 0.075 * Math.sin(onda - 0.6) - 0.02 * anda * solto + 0.006 * respira,
      -0.58 - 0.06 * k,
    );
    // Negativo ergue o peito.
    quadril.rotation.set(-1.2 * k + balanca * 0.13 * Math.sin(onda + 1.1), 0, 0.03 * anda * Math.sin(onda) * (1 - galope));
    o('coluna').rotation.set(-0.12 * k + balanca * 0.1 * Math.cos(onda), 0, 0);
    o('peito').rotation.set(-0.06 * k - balanca * 0.14 * Math.sin(onda + 0.4) - 0.012 * respira, 0, 0);
    const ruge = this.#boca * k;
    o('pescoco').rotation.set(0.72 * k + this.#pasto * 0.72 - balanca * 0.08 * Math.sin(onda), 0, 0);
    o('cabeca').rotation.set(
      0.8 * k - 0.36 * ruge + this.#pasto * (0.42 + 0.05 * Math.sin(this.#tempo * 5)) - 0.12 * this.#boca * solto,
      0.2 * ruge * Math.sin(this.#tempo * 5.3) + this.#pasto * 0.22 * Math.sin(this.#tempo * 0.7),
      0.14 * ruge * Math.sin(this.#tempo * 3.7),
    );
    o('mandibula').rotation.set(0.08 + 0.5 * this.#boca + this.#pasto * 0.07 * (1 + Math.sin(this.#tempo * 9)), 0, 0);
  }

  #posarPata({ alto, meio, ponta, lado, frente, casa, fase }: Pata, galope: number, passada: number, v: number, rumo: number): void {
    const k = this.#empe;
    const t = (this.#fase + misturar(fase[0], fase[1], galope)) % 1;
    const apoio = misturar(0.62, 0.32, galope);
    const anda = limitar(v, 0, 1);
    // No apoio, a pata recua exatamente o que o corpo avança.
    const meia = (passada * apoio * 0.5) * anda;
    const noAr = t > apoio;
    const s = noAr ? (t - apoio) / (1 - apoio) : t / apoio;
    const z = noAr ? misturar(-meia, meia, degrau(0, 1, s)) : misturar(meia, -meia, s);
    const sobe = noAr ? Math.sin(s * Math.PI) * misturar(0.13, 0.3, galope) * anda : 0;

    const alvo = new Vector3(casa.x, casa.y + sobe, casa.z + z);
    if (frente) {
      const treme = Math.sin(this.#tempo * 6 + lado) * 0.04 * k;
      alvo.lerp(new Vector3(lado * 0.52, 1.72 + treme, 0.5), degrau(0.25, 1, k));
      if (this.#patada > 0 && lado < 0) {
        // A direita sobe, abre e desce cruzando na frente.
        const p = this.#patada;
        const forca = Math.sin(Math.min(1, p * 1.15) * Math.PI) ** 0.6;
        alvo.lerp(new Vector3(misturar(-0.62, 0.3, degrau(0.25, 0.8, p)), misturar(1.5, 0.55, degrau(0.3, 0.85, p)), misturar(0.75, 1.15, p)), forca);
      }
    } else alvo.z = misturar(alvo.z, -0.42, k);
    this.raiz.localToWorld(alvo);
    // Cada pata pisa no chão que está embaixo dela.
    alvo.y += (this.mapa.altura(alvo.x, alvo.z) - this.raiz.position.y) * (frente ? 1 - degrau(0, 0.4, k) : 1);
    const polo = new Vector3(lado * 0.12, 0, frente ? -1 : 1).applyAxisAngle(CIMA, rumo);
    if (frente && k > 0.1) polo.lerp(new Vector3(lado * 0.8, -0.8, 0).applyAxisAngle(CIMA, rumo), k);
    alcancar(alto, meio, ponta, alvo, polo);
    const dobra = (noAr ? Math.sin(s * Math.PI) * misturar(0.7, 1.1, galope) * anda : 0) + (frente ? k * 0.75 : 0);
    virarNoMundo(ponta, new Quaternion().setFromAxisAngle(CIMA, rumo).multiply(new Quaternion().setFromAxisAngle(EIXO_X, dobra)));
  }
}

/** Pontas de pelo soltas numa textura que se repete. */
function pintarFios(): Texture {
  const s = new Sorteio(12);
  const n = semTela ? 1 : 128;
  const sorte = Float32Array.from({ length: n * n }, () => s.valor());
  return pintarTextura(n, n, (u, v) => {
    const f = sorte[Math.floor(v * n) * n + Math.floor(u * n)]!;
    return [f, f, f];
  });
}

/** Uma casca do pelo: a mesma malha afastada da pele, só com as pontas que chegam até ali. */
function criarCamada(pele: SkinnedMesh, k: number, fios: Texture): SkinnedMesh {
  const m = (pele.material as MeshPhongMaterial).clone();
  m.userData = {};
  m.shininess = 4;
  ajustar(m, {
    preenche: 0.24,
    perto: true,
    extras: [fios],
    mais: p => {
      p.uniforms['fios'] = { value: fios };
      p.uniforms['camada'] = { value: k };
      p.vertexShader = p.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float camada;\nvarying vec3 vRepouso;\nvarying vec3 vLado;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vRepouso = position;
          vLado = abs(normal);
          float comprido = 0.05 * (1.0 - 0.72 * smoothstep(1.08, 1.24, position.z)) * smoothstep(0.02, 0.3, position.y);
          transformed += (normal * camada + vec3(0.0, -0.5, -0.45) * camada * camada) * comprido;`,
        );
      p.fragmentShader = p.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D fios;\nuniform float camada;\nvarying vec3 vRepouso;\nvarying vec3 vLado;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 onde = vRepouso * 2.6;
          float fio = vLado.y > vLado.x && vLado.y > vLado.z ? texture2D(fios, onde.xz).r
            : vLado.x > vLado.z ? texture2D(fios, onde.zy).r : texture2D(fios, onde.xy).r;
          if (fio < 0.3 + camada * 0.62) discard;
          diffuseColor.rgb *= 0.42 + 0.48 * camada;`,
        );
    },
  });
  const casca = new SkinnedMesh(pele.geometry, m);
  casca.bind(pele.skeleton, pele.bindMatrix);
  casca.position.copy(pele.position);
  casca.frustumCulled = false;
  casca.receiveShadow = true;
  casca.renderOrder = k;
  return casca;
}
