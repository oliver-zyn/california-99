import { AdditiveBlending, CylinderGeometry, Group, Matrix4, Mesh, MeshPhongMaterial, Quaternion, Sprite, SpriteMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { giroCurto, misturar } from '../../motor/contas';
import type { Modelo } from '../../motor/modelos';
import type { Personagem } from '../../motor/personagem';
import { Molde } from './arvores';
import type { Cacador } from './cacador';
import { type Punho, giroDoPunho, segurar, vestir } from './gente';
import { ajustar } from './materiais';
import { caixa, pintarHalo } from './mina';

const CIMA = new Vector3(0, 1, 0);
const LADO = new Vector3(1, 0, 0);
const BASE = new Matrix4();

const GATILHO: Punho = { lugar: new Vector3(0, -0.05, -0.02), polegar: new Vector3(0, 0.6, 0.8), dedos: new Vector3(0.5, -0.8, 0.3) };
const CANO: Punho = { lugar: new Vector3(0, -0.035, 0.4), polegar: new Vector3(-0.6, 0.8, 0), dedos: new Vector3(-0.5, -0.4, 0.75) };
const PORTES = {
  correndo: { lugar: new Vector3(-0.16, -0.22, 0.2), cano: new Vector3(0.6, 0.55, 0.55) },
  mirando: { lugar: new Vector3(-0.13, 0.14, 0.3), cano: new Vector3(0.02, -0.03, 1) },
};

/** Espingarda de dois canos: origem na mão do gatilho, cano para +Z. */
function criarEspingarda(): Group {
  const g = new Group();
  const reto = new Quaternion();
  const coronha = new Molde();
  caixa(coronha, new Vector3(0, -0.075, -0.25), new Quaternion().setFromAxisAngle(LADO, 0.22), [0.045, 0.13, 0.32], [0.5, 0.26, 0.13]);
  caixa(coronha, new Vector3(0, -0.02, -0.06), reto, [0.045, 0.07, 0.16], [0.5, 0.26, 0.13]);
  caixa(coronha, new Vector3(0, -0.012, 0.36), reto, [0.052, 0.05, 0.3], [0.5, 0.26, 0.13]);
  const ferro = [-0.013, 0.013].map(x => new CylinderGeometry(0.0125, 0.0125, 0.86, 10).rotateX(Math.PI / 2).translate(x, 0.028, 0.43));
  const cinza = new MeshPhongMaterial({ color: '#2a2c30', specular: '#9aa4b0', shininess: 50 });
  const madeira = new MeshPhongMaterial({ vertexColors: true, specular: '#40281a', shininess: 24 });
  for (const m of [cinza, madeira]) ajustar(m, { preenche: 0.34, perto: true });
  g.add(new Mesh(mergeGeometries(ferro)!, cinza), new Mesh(coronha.geometria(), madeira));
  for (const m of g.children) m.castShadow = true;
  return g;
}

/** O caçador na tela: corre, mira com a arma no ombro e, no chute, voa de costas com a arma rodando no alto. */
export class Atirador {
  readonly raiz = new Group();
  readonly #pessoa: Personagem;
  readonly #arma = criarEspingarda();
  readonly #clarao = new Sprite(new SpriteMaterial({ map: pintarHalo(), color: '#ffd27a', blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  readonly #lugar = PORTES.correndo.lugar.clone();
  readonly #cano = PORTES.correndo.cano.clone();
  readonly #solta = { velocidade: new Vector3(), eixo: new Vector3(0.8, 0.2, 0.5).normalize(), ativa: false };
  #fogo = 0;
  readonly #antes = { x: 0, y: 0, z: 0, rumo: 0, tomba: 0 };
  readonly #agora = { x: 0, y: 0, z: 0, rumo: 0, tomba: 0 };

  constructor(modelo: Modelo, animacoes: Modelo) {
    this.#pessoa = vestir(modelo, animacoes);
    this.#pessoa.raiz.scale.setScalar(1.06);
    this.raiz.add(this.#pessoa.raiz, this.#arma, this.#clarao);
    this.raiz.name = 'cacador';
  }

  passo(c: Cacador): void {
    Object.assign(this.#antes, this.#agora);
    Object.assign(this.#agora, { x: c.x, y: c.y, z: c.z, rumo: c.rumo, tomba: c.tomba });
  }

  disparar(): void {
    this.#fogo = 0.09;
  }

  desenhar(alfa: number, dt: number, c: Cacador, chao: (x: number, z: number) => number): void {
    const [a, b] = [this.#antes, this.#agora];
    const p = this.#pessoa;
    const rumo = a.rumo + giroCurto(a.rumo, b.rumo) * alfa;
    const tomba = misturar(a.tomba, b.tomba, alfa);
    p.raiz.position.set(misturar(a.x, b.x, alfa), misturar(a.y, b.y, alfa) + 0.14 * Math.sin(tomba), misturar(a.z, b.z, alfa));
    p.raiz.quaternion.setFromAxisAngle(CIMA, rumo).multiply(new Quaternion().setFromAxisAngle(LADO, -tomba));
    const naMao = c.estado !== 'voando' && c.estado !== 'caido';
    if (naMao) {
      const corre = Math.min(1, c.rapidez / 3);
      p.misturar({ parado: 1.001 - corre, correr: corre + 0.001 }, 0.14);
      p.acompanhar(c.rapidez);
    } else p.misturar(c.estado === 'voando' ? { ar: 1 } : { parado: 1 }, 0.18);
    p.atualizar(dt);
    this.#fogo = Math.max(0, this.#fogo - dt);
    this.#clarao.visible = this.#fogo > 0;
    if (naMao) this.#segurarArma(rumo, dt, c.estado === 'mirando' || c.estado === 'recarregando');
    else this.#soltarArma(rumo, dt, chao);
  }

  #segurarArma(rumo: number, dt: number, mira: boolean): void {
    const porte = mira ? PORTES.mirando : PORTES.correndo;
    const k = 1 - Math.exp(-11 * dt);
    this.#lugar.lerp(porte.lugar, k);
    this.#cano.lerp(porte.cano, k);
    const p = this.#pessoa;
    p.raiz.updateWorldMatrix(true, true);
    const z = this.#cano.clone().normalize().applyAxisAngle(CIMA, rumo);
    const x = CIMA.clone().cross(z).normalize();
    this.#arma.position.copy(this.#lugar).applyAxisAngle(CIMA, rumo).add(p.posicaoDoOsso('peito'));
    // Coice: a arma recua e levanta o cano.
    this.#arma.position.addScaledVector(z, -this.#fogo * 1.4);
    this.#arma.quaternion.setFromRotationMatrix(BASE.makeBasis(x, z.clone().cross(x), z));
    this.#arma.updateWorldMatrix(true, true);
    this.#clarao.position.copy(this.#arma.localToWorld(new Vector3(0, 0.03, 1)));
    this.#clarao.scale.setScalar(1.5);
    for (const [lado, punho, polo] of [['D', GATILHO, new Vector3(-0.9, -0.5, -0.2)], ['E', CANO, new Vector3(0.5, -1, 0.1)]] as const) {
      segurar(p, lado, this.#arma.localToWorld(punho.lugar.clone()), this.#arma.quaternion.clone().multiply(giroDoPunho(punho)), polo.applyAxisAngle(CIMA, rumo));
    }
  }

  #soltarArma(rumo: number, dt: number, chao: (x: number, z: number) => number): void {
    const { velocidade: v, eixo } = this.#solta;
    const { position: p, quaternion: q } = this.#arma;
    if (!this.#solta.ativa) {
      this.#solta.ativa = true;
      v.set(-Math.sin(rumo) * 1.6, 7.6, -Math.cos(rumo) * 1.6);
    }
    if (v.lengthSq() === 0) return;
    v.y -= 11 * dt;
    p.addScaledVector(v, dt);
    q.premultiply(new Quaternion().setFromAxisAngle(eixo, 8 * dt));
    const base = chao(p.x, p.z) + 0.06;
    if (p.y > base || v.y > 0) return;
    p.y = base;
    q.setFromAxisAngle(CIMA, rumo + 1).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 1.5));
    v.set(0, 0, 0);
  }
}
