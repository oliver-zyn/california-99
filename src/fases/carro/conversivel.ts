import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshPhongMaterial, type Object3D, type Texture, Vector3 } from 'three';
import { limitar } from '../../motor/contas';
import { CARRO, type Carro } from './carro';
import { abrirModelo, enxugar, materiaisDoCarro } from './modelos';

/** Onde ficam os pés do motorista, no corpo do carro (X é a esquerda). */
export const BANCO = new Vector3(0.38, 0.12, -0.36);
/** O elenco tem 1,80 m: um pouco menor, ele cabe atrás do para-brisa. */
export const ESCALA = 0.93;
/** Folga da carroceria acima das rodas, em metros. */
const ERGUIDO = 0.06;

interface Pose {
  sobe: number;
  arfa: number;
  rola: number;
  volante: number;
  rodando: number;
  rapidez: number;
}
const PARADO: Pose = { sobe: 0, arfa: 0, rola: 0, volante: 0, rodando: 0, rapidez: 0 };

/** O carro na cena: carroceria sobre molas, quatro rodas, volante e o lugar do motorista. */
export class Conversivel extends Group {
  readonly corpo = new Group();
  readonly #rodas: Group[] = [];
  readonly #direcao = new Group();
  #antes = PARADO;
  #agora = PARADO;
  /** O volante e os m/s no instante desenhado, para o corpo e a câmera. */
  volante = 0;
  rapidez = 0;
  /** O mínimo de luz da lataria: sobe nos trechos de sombra fechada. */
  readonly claro = { value: 0 };

  async montar(reflexo: Texture): Promise<void> {
    this.name = 'conversivel';
    this.add(this.corpo);
    this.corpo.position.y = ERGUIDO;
    const modelo = await abrirModelo('conversivel');
    const partes = modelo ? this.#doModelo(modelo, reflexo) : this.#deCaixas();
    this.corpo.add(...partes.corpo, this.#direcao);
    this.#direcao.add(...partes.volante);
    this.#direcao.position.copy(BANCO).add(new Vector3(0, 0.86 * ESCALA, 0.47 * ESCALA));
    this.#direcao.rotation.order = 'XYZ';
    for (const z of [1, -1]) {
      for (const x of [1, -1]) {
        // Vira no eixo de cima e roda no eixo do cubo.
        const manga = new Group();
        const roda = new Group();
        const face = new Group();
        face.add(...partes.roda.map(m => m.clone()));
        if (x < 0) face.rotation.y = Math.PI;
        roda.add(face);
        manga.add(roda);
        manga.position.set((x * (z > 0 ? CARRO.bitola : CARRO.bitolaDeTras)) / 2, CARRO.raio, (z * CARRO.entreEixos) / 2);
        this.#rodas.push(manga);
        this.add(manga);
      }
    }
  }

  #doModelo(modelo: Object3D, reflexo: Texture): Record<'corpo' | 'roda' | 'volante', Mesh[]> {
    let mapa: Texture | null = null;
    modelo.traverse(o => {
      const m = (o as Mesh<never, MeshPhongMaterial>).material;
      if (m?.name === 'pintura') mapa = m.map;
    });
    const materiais = materiaisDoCarro(reflexo, mapa, this.claro);
    const parte = (nome: string) => enxugar(modelo.getObjectByName(nome)!, materiais);
    return { corpo: parte('corpo'), roda: parte('roda'), volante: parte('volante') };
  }

  #deCaixas(): Record<'corpo' | 'roda' | 'volante', Mesh[]> {
    const azul = new MeshPhongMaterial({ color: '#0a0b60' });
    const preto = new MeshPhongMaterial({ color: '#111111' });
    return {
      corpo: [new Mesh(new BoxGeometry(CARRO.meiaLargura * 2, 0.6, CARRO.meioComprimento * 2).translate(0, 0.6, 0), azul)],
      roda: [new Mesh(new CylinderGeometry(CARRO.raio, CARRO.raio, 0.24, 20).rotateZ(Math.PI / 2), preto)],
      volante: [new Mesh(new CylinderGeometry(0.17, 0.17, 0.02, 16).rotateX(Math.PI / 2), preto)],
    };
  }

  /** Fim de um passo: guarda a pose para desenhar entre este e o anterior. */
  guardar({ balanco, volante, rodando, rapidez }: Carro): void {
    this.#antes = this.#agora;
    this.#agora = { ...balanco, volante, rodando, rapidez };
  }

  atualizar(carro: Carro, alfa: number): void {
    const entre = (k: keyof Pose) => this.#antes[k] + (this.#agora[k] - this.#antes[k]) * alfa;
    const [sobe, arfa, rola, volante] = [entre('sobe'), entre('arfa'), entre('rola'), entre('volante')];
    this.volante = volante;
    this.rapidez = entre('rapidez');
    this.corpo.position.y = ERGUIDO + sobe;
    this.corpo.rotation.set(arfa, 0, rola);
    this.#direcao.rotation.set(0.49, 0, volante * 0.5);
    this.#rodas.forEach((manga, i) => {
      const [x, z] = [i % 2 ? -1 : 1, i < 2 ? 1 : -1];
      // Quando o corpo afunda ou inclina, a roda fica no chão; no ar, ela cai.
      const canto = sobe - arfa * z * (CARRO.entreEixos / 2) + rola * x * (CARRO.bitola / 2);
      manga.position.y = CARRO.raio + (carro.noAr ? limitar(canto, -0.05, 0.1) - 0.13 : 0);
      manga.rotation.set(0, i < 2 ? -volante * (0.5 - limitar(this.rapidez / 160, 0, 0.3)) : 0, 0);
      manga.children[0]!.rotation.x = entre('rodando');
    });
  }
}
