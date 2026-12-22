import {
  DirectionalLight,
  Group,
  Mesh,
  MeshPhongMaterial,
  MixOperation,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { limitar, misturar, saidaCubica } from '../contas';
import { luzAmbiente } from '../luz';
import { criarCeuDosMenus, reflexoDoCeu } from './ceuDosMenus';
import { estrela3d, letra3d } from './letras3d';

const TEXTO = 'CALIFORNIA 99 ';
/** Vão entre letras e entre palavras, na medida das letras (altura 1). */
const VAO = 0.19;
const ESPACO = 0.42;
const RAIO = 1.7;
/** Onde a largura da letra é contada: por dentro do meio, para os pés dos A não se tocarem. */
const RAIO_DA_LARGURA = 1.44;

export const vermelhoDePlastico = () =>
  new MeshPhongMaterial({
    color: '#d40d06',
    emissive: '#4a0502',
    shininess: 40,
    specular: '#4a1c16',
    envMap: reflexoDoCeu(),
    combine: MixOperation,
    reflectivity: 0.2,
  });

/** Estrela vermelha com `CALIFORNIA 99` girando em volta, contra o céu. */
export class Titulo {
  readonly #cena = new Scene();
  readonly #camera = new PerspectiveCamera(40, 1, 0.1, 100);
  readonly #estrela: Mesh;
  readonly #anel = new Group();
  readonly #ceu = criarCeuDosMenus();
  #tempo = 0;

  constructor() {
    const sol = new DirectionalLight('#ffffff', 3.4);
    sol.position.set(-3, 2.5, 5);
    this.#cena.add(this.#ceu, sol, luzAmbiente('#8f95e0', 0.42));
    this.#estrela = new Mesh(estrela3d(), vermelhoDePlastico());
    this.#cena.add(this.#estrela);
    const prata = new MeshPhongMaterial({
      color: '#d6d8f6',
      shininess: 50,
      specular: '#ffffff',
      envMap: reflexoDoCeu(),
      combine: MixOperation,
      reflectivity: 0.35,
    });
    // Cada letra ocupa a parte do anel que a largura dela pede: o I não abre buraco e o O não aperta.
    const letras = [...TEXTO].map(letra3d);
    const total = letras.reduce((soma, l) => soma + (l ? l.largura + VAO : ESPACO), 0);
    const porUnidade = (Math.PI * 2) / total;
    let andado = 0;
    for (const letra of letras) {
      const passo = letra ? letra.largura + VAO : ESPACO;
      if (letra) {
        const a = -(andado + passo / 2) * porUnidade;
        const m = new Mesh(letra.geometria, prata);
        m.position.set(-Math.sin(a) * RAIO, Math.cos(a) * RAIO, 0);
        m.rotation.z = a;
        m.scale.set(porUnidade * RAIO_DA_LARGURA, 0.72, 1);
        this.#anel.add(m);
      }
      andado += passo;
    }
    this.#cena.add(this.#anel);
  }

  iniciar(): void {
    this.#tempo = 0;
  }

  desenhar(renderer: WebGLRenderer, aspecto: number, dt: number): void {
    this.#tempo += dt;
    const t = this.#tempo;
    const entra = saidaCubica(limitar(t / 0.9, 0, 1));
    const camera = this.#camera;
    camera.aspect = aspecto;
    camera.position.set(0, misturar(-4.5, -0.12, entra), 7.3);
    camera.rotation.set(0, 0, 0);
    camera.updateProjectionMatrix();
    this.#ceu.material.uniforms['deslocar']!.value = 0.16 + t * 0.006;
    this.#estrela.rotation.y = -0.2 + t * 1.15;
    this.#anel.rotation.z = 0.35 - t * 0.32;
    this.#anel.rotation.y = Math.sin(t * 0.5) * 0.12;
    renderer.render(this.#cena, camera);
  }
}
