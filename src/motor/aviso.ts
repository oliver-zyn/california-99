/** O que se sabe do aparelho antes de o jogo carregar. */
export interface Maquina {
  /** `quieto=1` no endereço: aviso nenhum. */
  quieto: boolean;
  /** `(pointer: coarse)`: o apontador principal é o dedo. */
  toquePrincipal: boolean;
  /** `(any-pointer: fine)`: há mouse, caneta ou touchpad. */
  apontadorFino: boolean;
  /** Nome do desenhista do WebGL; `null` sem WebGL. */
  desenhista: string | null;
  /** `navigator.userAgent`. */
  agente: string;
}

export interface Aviso {
  titulo: string;
  linhas: string[];
}

/** Desenhistas que rodam no processador. Só nomes certos: aviso falso para quem tem placa é pior que faltar um. */
const POR_SOFTWARE = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|apple software renderer/i;

const GERAL = 'Ligue a aceleração gráfica nas configurações do navegador e reinicie o navegador.';

export function comoLigarAceleracao(agente: string): string {
  // Os navegadores do Android se dizem Chrome e Firefox, mas não têm esses menus.
  if (/Android/.test(agente)) return GERAL;
  if (/Firefox\//.test(agente)) return 'Para ligar: Configurações > Geral > Desempenho. Depois reinicie o navegador.';
  // Edge, Opera, Brave e os demais baseados no Chromium também se dizem Chrome.
  if (/Chrome\//.test(agente)) {
    return 'Para ligar: Configurações > Sistema > Usar aceleração gráfica quando disponível. Depois reinicie o navegador.';
  }
  return GERAL;
}

export function escolherAviso({ quieto, toquePrincipal, apontadorFino, desenhista, agente }: Maquina): Aviso | null {
  if (quieto) return null;
  // Android com caneta, como o Galaxy Ultra, declara um apontador fino mesmo sem ela em uso.
  if (toquePrincipal && (!apontadorFino || /Android/.test(agente))) {
    return { titulo: 'Feito para jogar no computador', linhas: ['Você precisa de um teclado ou de um controle.'] };
  }
  if (desenhista !== null && POR_SOFTWARE.test(desenhista)) {
    return {
      titulo: 'Sem aceleração gráfica',
      linhas: ['O navegador está sem aceleração gráfica e o jogo vai ficar lento.', comoLigarAceleracao(agente)],
    };
  }
  return null;
}
