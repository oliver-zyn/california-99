import { BackSide, type Material, type Mesh, type Object3D, Quaternion, Vector3 } from 'three';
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

