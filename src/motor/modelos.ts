import {
  type AnimationClip,
  type BufferAttribute,
  Color,
  type Material,
  type Mesh,
  MeshPhongMaterial,
  type MeshStandardMaterial,
  NoColorSpace,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { compartilhar } from './efeitos/texturas';
import { Personagem } from './personagem';
import { type IdPersonagem, PERSONAGENS } from './tipos';

/** Arquivos GLB que existem em `public/modelos`, listados na hora de montar o jogo. */
declare const __MODELOS__: readonly string[];
const EXISTENTES: ReadonlySet<string> = new Set(typeof __MODELOS__ === 'undefined' ? [] : __MODELOS__);

export interface Modelo {
  objeto: Object3D;
  animacoes: AnimationClip[];
}

const carregador = new GLTFLoader();
const guardados = new Map<string, Promise<Modelo>>();

function semEspacoDeCor(textura: Texture | null): Texture | null {
  if (textura && textura.colorSpace !== NoColorSpace) {
    textura.colorSpace = NoColorSpace;
    textura.needsUpdate = true;
  }
  return textura && compartilhar(textura);
}

/** Troca o material do GLB pelo sombreado liso com brilho duro da época, na cor que se vê na tela. */
function daEpoca(material: Material): Material {
  const m = material as MeshStandardMaterial;
  if (!m.isMeshStandardMaterial) return compartilhar(material);
  const liso = 1 - m.roughness;
  return compartilhar(
    new MeshPhongMaterial({
      name: m.name,
      color: m.color.clone().convertLinearToSRGB(),
      map: semEspacoDeCor(m.map),
      normalMap: semEspacoDeCor(m.normalMap),
      normalScale: m.normalScale.clone(),
      emissive: m.emissive.clone().convertLinearToSRGB(),
      emissiveMap: semEspacoDeCor(m.emissiveMap),
      specular: new Color().setScalar(0.04 + liso * 0.3 + m.metalness * 0.3),
      shininess: 6 + liso * liso * 110,
      vertexColors: m.vertexColors,
      transparent: m.transparent,
      opacity: m.opacity,
      alphaTest: m.alphaTest,
      side: m.side,
    }),
  );
}

function coresDosVertices(cores: BufferAttribute): void {
  if (cores.array.constructor !== Float32Array && !cores.normalized) return;
  const c = new Color();
  for (let i = 0; i < cores.count; i++) {
    c.setRGB(cores.getX(i), cores.getY(i), cores.getZ(i)).convertLinearToSRGB();
    cores.setXYZ(i, c.r, c.g, c.b);
  }
}

/** Carrega `public/modelos/<caminho>` uma vez só. O material já sai com a cara do jogo. */
export function carregarModelo(caminho: string): Promise<Modelo> {
  let pedido = guardados.get(caminho);
  if (!pedido) {
    pedido = carregador.loadAsync(`${import.meta.env.BASE_URL}modelos/${caminho}`).then(({ scene, animations }) => {
      const trocados = new Map<Material, Material>();
      const geometrias = new Set<unknown>();
      const trocar = (m: Material) => {
        if (!trocados.has(m)) trocados.set(m, daEpoca(m));
        return trocados.get(m)!;
      };
      scene.traverse(o => {
        const malha = o as Mesh;
        if (!malha.isMesh) return;
        malha.material = Array.isArray(malha.material) ? malha.material.map(trocar) : trocar(malha.material);
        malha.castShadow = malha.receiveShadow = true;
        if (geometrias.has(malha.geometry)) return;
        geometrias.add(malha.geometry);
        compartilhar(malha.geometry);
        const cores = malha.geometry.attributes['color'] as BufferAttribute | undefined;
        if (cores) coresDosVertices(cores);
      });
      return { objeto: scene, animacoes: animations };
    });
    pedido.catch(() => guardados.delete(caminho));
    guardados.set(caminho, pedido);
  }
  return pedido;
}

export const existeModelo = (caminho: string) => EXISTENTES.has(caminho);

/** Cópia para pôr na cena, dividindo geometria e material com as outras. Serve para esqueleto. */
export const copiarModelo = (modelo: Modelo): Object3D => clone(modelo.objeto);

const PASTA = 'personagens';

/** Os quatro personagens. Usa os GLB quando existem e o boneco simples enquanto não. */
export class Elenco {
  readonly #corpos = new Map<IdPersonagem, Modelo>();
  #animacoes: AnimationClip[] = [];

  async carregar(avisar: () => void = () => undefined): Promise<void> {
    if (!existeModelo(`${PASTA}/animacoes.glb`)) return;
    this.#animacoes = (await carregarModelo(`${PASTA}/animacoes.glb`)).animacoes;
    await Promise.all(
      (Object.keys(PERSONAGENS) as IdPersonagem[]).map(async id => {
        const caminho = `${PASTA}/${id}.glb`;
        if (existeModelo(caminho)) this.#corpos.set(id, await carregarModelo(caminho));
        avisar();
      }),
    );
  }

  criar(id: IdPersonagem): Personagem {
    const corpo = this.#corpos.get(id);
    if (!corpo) return new Personagem(id);
    const personagem = new Personagem(id, { objeto: copiarModelo(corpo), animacoes: this.#animacoes });
    // A caixa do modelo é a da pose parada: na pose de jogo ele sumiria na borda da tela.
    personagem.raiz.traverse(o => (o.frustumCulled = false));
    return personagem;
  }
}
