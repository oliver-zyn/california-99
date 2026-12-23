import { BackSide, Color, type Material, type Mesh, type MeshPhongMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { degrau } from '../../motor/contas';
import { Elenco } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { IdPersonagem } from '../../motor/tipos';
import { semTela } from './materiais';

const TODOS: readonly IdPersonagem[] = ['milo', 'ray', 'buck', 'dutch'];
const DE_LADO = new Vector3(1, 0, 0);

/**
 * Roupa e cabelo de dois lados pedem um programa de sombra só deles, montado quando o primeiro entra
 * na luz: um tranco no meio da corrida. Com a face de trás, todos usam o mesmo.
 */
export function sombraDeUmLado(raiz: Object3D): void {
  raiz.traverse(o => {
    const { material } = o as Mesh;
    for (const m of ([] as (Material | undefined)[]).concat(material)) if (m) m.shadowSide = BackSide;
  });
}

const CLARAO = new Color('#7a2418');
const acesos = new WeakMap<Object3D, { m: MeshPhongMaterial; antes: Color }[]>();
/** Dá a cada um os próprios materiais: o clarão da batida não pode acender o mesmo corpo no cubo do painel. */
export function separarMateriais(raiz: Object3D): void {
  const lista: { m: MeshPhongMaterial; antes: Color }[] = [];
  const meus = new Map<Material, Material>();
  const copiar = (m: Material) => {
    let meu = meus.get(m);
    if (!meu) {
      meus.set(m, (meu = m.clone()));
      // A cópia é da fase e sai com ela.
      delete meu.userData['compartilhado'];
      const { emissive } = meu as MeshPhongMaterial;
      if (emissive) lista.push({ m: meu as MeshPhongMaterial, antes: emissive.clone() });
    }
    return meu;
  };
  raiz.traverse(o => {
    const malha = o as Mesh;
    if (malha.isMesh) malha.material = Array.isArray(malha.material) ? malha.material.map(copiar) : copiar(malha.material);
  });
  acesos.set(raiz, lista);
}

/** Pisca de vermelho em vez de sumir: num quadro parado, o corpo que some parece um erro. */
export function piscar(raiz: Object3D, sim: boolean): void {
  for (const { m, antes } of acesos.get(raiz) ?? []) {
    m.emissive.copy(antes);
    if (sim) m.emissive.add(CLARAO);
  }
}

/** Os quatro corredores juntos na cena. No robô são bonecos. */
export async function chamarOsQuatro(): Promise<Record<IdPersonagem, Personagem>> {
  const elenco = new Elenco();
  if (!semTela) await elenco.carregar();
  return Object.fromEntries(TODOS.map(id => [id, semTela ? new Personagem(id) : elenco.criar(id)])) as Record<IdPersonagem, Personagem>;
}

/** Mistura o trote, a corrida e a disparada conforme a rapidez. */
export function passada(p: Personagem, rapidez: number, transicao = 0.16): void {
  const anda = degrau(0.4, 2.6, rapidez);
  const corre = degrau(7.7, 9.2, rapidez);
  p.misturar({ parado: 1.001 - anda, correr: anda * (1 - corre) + 0.001, correr_rapido: anda * corre + 0.001 }, transicao);
  p.acompanhar(Math.max(rapidez, 2));
}

const tortos: { osso: Object3D; giro: Quaternion }[] = [];
/**
 * Desfaz os giros do quadro anterior. Chame antes de `atualizar`: o animador não reescreve o osso
 * que o clipe deixa parado, e o giro ia se somando a cada quadro.
 */
export function endireitar(): void {
  for (const { osso, giro } of tortos) osso.quaternion.copy(giro);
  tortos.length = 0;
}

/** Como `girarOsso`, mas vale só por um quadro. */
export function torcer(p: Personagem, nome: string, eixo: Vector3, angulo: number): void {
  const osso = p.osso(nome);
  if (!osso) return;
  tortos.unshift({ osso, giro: osso.quaternion.clone() });
  p.girarOsso(nome, eixo, angulo);
}

/** Braços por cima da cabeça, de susto. `quanto` de 0 a 1. */
export function protegerACabeca(p: Personagem, quanto: number): void {
  if (quanto <= 0.01) return;
  for (const lado of ['E', 'D'] as const) {
    torcer(p, `braco_${lado}`, DE_LADO, -2.1 * quanto);
    torcer(p, `antebraco_${lado}`, DE_LADO, -1.2 * quanto);
  }
  torcer(p, 'coluna', DE_LADO, 0.25 * quanto);
}

