import { carregarModelo, copiarModelo, existeModelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { IdPersonagem } from '../../motor/tipos';

/** Quem mais aparece na fase. No robô, que roda sem navegador, vem o boneco simples. */
export async function chamar(id: IdPersonagem): Promise<Personagem> {
  const [corpo, gestos] = [`personagens/${id}.glb`, 'personagens/animacoes.glb'];
  if (typeof document === 'undefined' || !existeModelo(corpo) || !existeModelo(gestos)) return new Personagem(id);
  const [modelo, { animacoes }] = await Promise.all([carregarModelo(corpo), carregarModelo(gestos)]);
  const p = new Personagem(id, { objeto: copiarModelo(modelo), animacoes });
  p.raiz.traverse(o => (o.frustumCulled = false));
  return p;
}
