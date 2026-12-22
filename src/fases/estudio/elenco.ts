import type { AnimationClip } from 'three';
import { carregarModelo, copiarModelo, existeModelo, type Modelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { Sorteio } from '../../motor/sorteio';
import { type Figura, Gentes, type IdModelo, SEM_TELA } from '../calcada/gente';
import type { Alguem } from './mapa';
import { POSES, Postura } from './poses';

const MESTRE = 'estudio/mestre.glb';
const CLIPES = 'personagens/animacoes.glb';

/** Quem trabalha no estúdio: a gente da rua, mais o mestre do ateliê, com as poses de quem filma. */
export class Elenco {
  readonly #gentes = new Gentes();
  #mestre: Modelo | null = null;
  #clipes: AnimationClip[] = [];

  async carregar(quais: ReadonlySet<Alguem['modelo']>): Promise<void> {
    await this.#gentes.carregar([...quais].map((q): IdModelo => (q === 'mestre' ? 'senhor' : q)));
    if (SEM_TELA || !existeModelo(CLIPES)) return;
    this.#clipes = (await carregarModelo(CLIPES)).animacoes;
    if (existeModelo(MESTRE)) this.#mestre = await carregarModelo(MESTRE);
  }

  criar(a: Alguem, sorteio: Sorteio): { figura: Figura; postura: Postura | null } {
    const pose = POSES[a.faz ?? ''];
    const figura = this.#gentes.criar(a.modelo === 'mestre' ? 'senhor' : a.modelo, sorteio);
    const objeto = a.modelo === 'mestre' ? this.#mestre && copiarModelo(this.#mestre) : figura.corpo?.raiz.children[0];
    if (!objeto || !pose) return { figura, postura: null };
    const escala = figura.corpo?.raiz.scale;
    figura.corpo?.raiz.removeFromParent();
    const corpo = new Personagem('milo', { objeto, animacoes: this.#clipes.filter(c => c.name === pose.clipe || c.name === 'parado') });
    corpo.raiz.traverse(o => (o.frustumCulled = false));
    if (escala) corpo.raiz.scale.copy(escala);
    corpo.tocar(pose.clipe, { transicao: 0 });
    figura.raiz.add(corpo.raiz);
    figura.corpo = corpo;
    return { figura, postura: new Postura(corpo, pose) };
  }
}
