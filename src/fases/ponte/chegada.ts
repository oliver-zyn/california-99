import { Group, type Object3D } from 'three';
import { carregarModelo, copiarModelo, existeModelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import { CARRO } from '../carro/carro';
import { BANCO, Conversivel, ESCALA } from '../carro/conversivel';
import { pintarReflexo, semTela } from '../carro/modelos';

/** O conversível da fase seguinte, com RAY ao volante, ou MILO quando RAY é quem desce. Passa no fim e puxa a cena. */
export class CarroDaChegada extends Group {
  readonly #carro = new Conversivel();
  #motorista: Personagem | null = null;
  #rodas: Object3D[] = [];

  async montar(quemDesce: string): Promise<void> {
    await this.#carro.montar(pintarReflexo());
    // O primeiro filho é a carroceria; os outros, as rodas.
    this.#rodas = this.#carro.children.slice(1).map(manga => manga.children[0]!);
    const motorista = await criarMotorista(quemDesce === 'ray' ? 'milo' : 'ray');
    motorista.raiz.position.copy(BANCO);
    motorista.raiz.scale.setScalar(ESCALA);
    motorista.misturar({ dirigir: 1 }, 0);
    motorista.atualizar(0.1);
    this.#carro.corpo.add(motorista.raiz);
    this.#motorista = motorista;
    this.add(this.#carro);
  }

  atualizar(velocidade: number, dt: number): void {
    for (const roda of this.#rodas) roda.rotation.x += (velocidade / CARRO.raio) * dt;
    this.#motorista?.atualizar(dt);
  }
}

async function criarMotorista(id: 'ray' | 'milo'): Promise<Personagem> {
  const [corpo, gestos] = [`personagens/${id}.glb`, 'personagens/animacoes.glb'] as const;
  if (semTela || !existeModelo(corpo) || !existeModelo(gestos)) return new Personagem(id);
  const [modelo, { animacoes }] = await Promise.all([carregarModelo(corpo), carregarModelo(gestos)]);
  const motorista = new Personagem(id, { objeto: copiarModelo(modelo), animacoes });
  motorista.raiz.traverse(o => (o.frustumCulled = false));
  return motorista;
}
