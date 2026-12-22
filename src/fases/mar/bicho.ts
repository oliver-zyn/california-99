import {
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  Group,
  DoubleSide,
  type Material,
  Mesh,
  MeshPhongMaterial,
  type Object3D,
  SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { aproximar, misturar } from '../../motor/contas';
import type { Modelo } from '../../motor/modelos';
import { molhar, molharVivo } from './agua';
import { duplicar } from './modelos';

/** Altura das costas do tubarão, logo à frente da barbatana, onde RAY pisa. */
export const COSTAS = { y: 0.575, z: 0.42 };

/** Corpo do tubarão: 5 m, origem no meio, olhando para +Z. Ondula sozinho conforme nada. */
export class CorpoDeTubarao {
  readonly raiz = new Group();
  readonly #ossos = new Map<string, Object3D>();
  #fase = 0;
  #amplitude = 0.4;
  #curva = 0;

  constructor(modelo: Modelo | null, feitos: Map<Material, Material>) {
    const objeto = modelo ? duplicar(modelo, m => molharVivo(m, 0.2, 1.4, 0.62), feitos) : simples(feitos);
    objeto.traverse(o => {
      if (o.name) this.#ossos.set(o.name, o);
      (o as Mesh).frustumCulled = false;
    });
    this.raiz.add(objeto);
  }

  /** `duro` segura o corpo, para quem vai em pé nele. */
  animar(dt: number, rapidez: number, curva: number, boca: number, duro = 0): void {
    this.#fase += dt * (2.6 + rapidez * 0.62);
    this.#amplitude = aproximar(this.#amplitude, (0.5 + Math.min(0.6, rapidez * 0.05)) * (1 - duro * 0.7), 3, dt);
    this.#curva = aproximar(this.#curva, curva, 5, dt);
    const { sin } = Math;
    const [f, a, c] = [this.#fase, this.#amplitude, this.#curva];
    const girar = (nome: string, y: number, x = 0) => this.#ossos.get(nome)?.rotation.set(x, y, 0);
    girar('cabeca', sin(f + 1.2) * 0.07 * a + c * 0.12, -boca * 0.12);
    girar('cauda_1', sin(f) * 0.13 * a - c * 0.1);
    girar('cauda_2', sin(f - 0.8) * 0.24 * a - c * 0.14);
    girar('cauda_3', sin(f - 1.6) * 0.42 * a - c * 0.14);
    girar('mandibula', 0, boca * 0.62);
    girar('focinho', 0, -boca * 0.2);
  }
}

function simples(feitos: Map<Material, Material>): Object3D {
  const chave = 'tubarao' as unknown as Material;
  const pele = feitos.get(chave) ?? molhar(new MeshPhongMaterial({ color: '#2f78a8', shininess: 40 }));
  feitos.set(chave, pele);
  const corpo = new SphereGeometry(1, 24, 16).scale(0.62, 0.62, 2.5);
  const dorso = new ConeGeometry(0.4, 1, 8).scale(0.2, 1, 1).translate(0, 1, -0.4);
  const rabo = new ConeGeometry(0.5, 1.7, 8).scale(0.15, 1, 0.6).translate(0, 0.3, -2.5);
  return new Mesh(mergeGeometries([corpo, dorso, rabo] as BufferGeometry[])!, pele);
}

/** Barbatana de outro tubarão cortando a onda: 1,1 m para fora da água, inclinada para trás. */
export function criarBarbatana(feitos: Map<Material, Material>): Mesh {
  const chave = 'barbatana' as unknown as Material;
  const pele = feitos.get(chave) ?? molhar(new MeshPhongMaterial({ color: '#1f4f78', shininess: 60, side: DoubleSide }));
  feitos.set(chave, pele);
  const [andares, fatias] = [12, 10];
  const p: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= andares; i++) {
    const t = i / andares;
    // Borda da frente em arco, borda de trás quase reta e côncava.
    const frente = 0.62 - 1.05 * t ** 1.5;
    const tras = misturar(-0.42, -0.5, t) + 0.16 * Math.sin(t * Math.PI);
    for (let j = 0; j <= fatias * 2; j++) {
      const a = (j / (fatias * 2)) * Math.PI * 2;
      const k = Math.cos(a) * 0.5 + 0.5;
      const grosso = 0.075 * (1 - t * 0.8) * Math.sin(Math.sqrt(1 - k) * Math.PI) ** 0.8;
      p.push(Math.sign(Math.sin(a)) * grosso, -0.5 + t * 1.6, misturar(tras, Math.max(frente, tras + 0.015), k));
    }
  }
  const volta = fatias * 2 + 1;
  for (let i = 0; i < andares; i++) {
    for (let j = 0; j < volta - 1; j++) {
      const k = i * volta + j;
      indices.push(k, k + volta, k + 1, k + 1, k + volta, k + volta + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Sem `castShadow`: a onda não recebe sombra, e ligar isso compilaria um programa no meio do surfe.
  return new Mesh(g, pele);
}
