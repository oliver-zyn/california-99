import type { CriarFase, FichaFase } from './tipos';

const fichas = import.meta.glob<FichaFase>('../fases/*/ficha.ts', { eager: true, import: 'default' });
const codigos = import.meta.glob<CriarFase>('../fases/*/index.ts', { import: 'default' });
const miniaturas = import.meta.glob<string>('../fases/*/miniatura.webp', {
  eager: true,
  import: 'default',
  query: '?url',
});

/** Fases do roteiro: a árvore do carregamento mostra um quadro para cada uma, pronta ou não. */
export const TOTAL_DE_FASES = 11;

/** As fases que existem, na ordem do jogo. */
export const FASES: readonly FichaFase[] = Object.values(fichas).sort((a, b) => a.ordem - b.ordem);
const visiveis = FASES.filter(f => !f.oculta);

export const acharFase = (id: string) => FASES.find(f => f.id === id);
export const primeiraFase = () => visiveis[0]!;
export const faseDepoisDe = (ficha: FichaFase) => visiveis.find(f => f.ordem > ficha.ordem);
export const miniaturaDe = (id: string) => miniaturas[`../fases/${id}/miniatura.webp`];

export function carregarCodigo(id: string): Promise<CriarFase> {
  const codigo = codigos[`../fases/${id}/index.ts`];
  if (!codigo) throw new Error(`A fase "${id}" não tem index.ts.`);
  return codigo();
}
