import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshPhongMaterial, Vector3 } from 'three';
import { CARRO, type Carro } from './carro';

/** Onde o motorista senta e onde fica o volante, no corpo do carro (X é a esquerda). */
export const BANCO = new Vector3(0.38, 0.1, -0.35);

/** O carro na cena: carroceria sobre molas, quatro rodas e o lugar do motorista. */
export class Conversivel extends Group {
  readonly corpo = new Group();
  readonly #rodas: Group[] = [];

  async montar(): Promise<void> {
    this.add(this.corpo);
    const azul = new MeshPhongMaterial({ color: '#10107a', shininess: 90 });
    const caixa = new Mesh(new BoxGeometry(1.86, 0.55, 4.7).translate(0, 0.62, 0), azul);
    caixa.castShadow = true;
    this.corpo.add(caixa);
    for (const z of [1, -1]) {
      for (const x of [1, -1]) {
        const roda = new Group();
        const pneu = new Mesh(new CylinderGeometry(CARRO.raio, CARRO.raio, 0.24, 24).rotateZ(Math.PI / 2), new MeshPhongMaterial({ color: '#111111' }));
        pneu.castShadow = true;
        roda.add(pneu);
        roda.position.set((x * CARRO.bitola) / 2, CARRO.raio, (z * CARRO.entreEixos) / 2);
        this.#rodas.push(roda);
        this.add(roda);
      }
    }
  }

  atualizar(carro: Carro): void {
    const { sobe, arfa, rola } = carro.balanco;
    this.corpo.position.y = sobe;
    this.corpo.rotation.set(arfa, 0, rola);
    this.#rodas.forEach((roda, i) => {
      roda.position.y = CARRO.raio - (carro.noAr ? 0.1 : 0);
      roda.rotation.set(0, i < 2 ? -carro.volante * 0.42 : 0, 0);
      roda.children[0]!.rotation.x = carro.rodando;
    });
  }
}
