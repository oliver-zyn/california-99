import { Group, type Object3D } from 'three';
import { carregarModelo, copiarModelo, existeModelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import { CARRO } from '../carro/carro';
import { BANCO, Conversivel, ESCALA } from '../carro/conversivel';
import { pintarReflexo, semTela } from '../carro/modelos';

/** O conversível da fase seguinte, com RAY ao volante. Passa no fim e puxa a cena. */
export class CarroDaChegada extends Group {
  readonly #carro = new Conversivel();
  #ray: Personagem | null = null;
  #rodas: Object3D[] = [];

  async montar(): Promise<void> {
    await this.#carro.montar(pintarReflexo());
    // O primeiro filho é a carroceria; os outros, as rodas.
    this.#rodas = this.#carro.children.slice(1).map(manga => manga.children[0]!);
    const ray = await criarRay();
    ray.raiz.position.copy(BANCO);
    ray.raiz.scale.setScalar(ESCALA);
    ray.misturar({ dirigir: 1 }, 0);
    ray.atualizar(0.1);
    this.#carro.corpo.add(ray.raiz);
    this.#ray = ray;
    this.add(this.#carro);
  }

  atualizar(velocidade: number, dt: number): void {
    for (const roda of this.#rodas) roda.rotation.x += (velocidade / CARRO.raio) * dt;
    this.#ray?.atualizar(dt);
  }
}

async function criarRay(): Promise<Personagem> {
  const [corpo, gestos] = ['personagens/ray.glb', 'personagens/animacoes.glb'] as const;
  if (semTela || !existeModelo(corpo) || !existeModelo(gestos)) return new Personagem('ray');
  const [modelo, { animacoes }] = await Promise.all([carregarModelo(corpo), carregarModelo(gestos)]);
  const ray = new Personagem('ray', { objeto: copiarModelo(modelo), animacoes });
  ray.raiz.traverse(o => (o.frustumCulled = false));
  return ray;
}
