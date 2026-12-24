import type { Aviso, Maquina } from './aviso';
import { letreiro } from './menus/pausa';
import type { Estilo } from './painel/fonte';

/** `null` sem WebGL 2, que o jogo exige. */
export function lerDesenhista(): string | null {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return null;
  let nome = String(gl.getParameter(gl.RENDERER));
  // O Chrome só conta o nome pela extensão. O Firefox já o dá acima, e reclama no console se ela for pedida.
  if (nome === 'WebKit WebGL') {
    const extensao = gl.getExtension('WEBGL_debug_renderer_info');
    if (extensao) nome = String(gl.getParameter(extensao.UNMASKED_RENDERER_WEBGL));
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return nome;
}

export function lerMaquina(quieto: boolean): Maquina {
  return {
    quieto,
    toquePrincipal: matchMedia('(pointer: coarse)').matches,
    apontadorFino: matchMedia('(any-pointer: fine)').matches,
    desenhista: quieto ? null : lerDesenhista(),
    agente: navigator.userAgent,
  };
}

/** Letra do jogo, com o tamanho dado pelo CSS. */
function desenho(texto: string, estilo: Partial<Estilo>): HTMLCanvasElement {
  const tela = letreiro(texto, 0, estilo);
  tela.style.height = '';
  return tela;
}

/** Cobre a página até o jogador mandar abrir: botão, Enter, espaço ou A do controle. */
export function mostrarAviso(onde: HTMLElement, { titulo, linhas }: Aviso): Promise<void> {
  const caixa = document.createElement('div');
  caixa.className = 'abertura';
  caixa.setAttribute('role', 'alertdialog');
  caixa.setAttribute('aria-modal', 'true');
  caixa.setAttribute('aria-labelledby', 'abertura-titulo');
  caixa.setAttribute('aria-describedby', 'abertura-texto');

  const h = document.createElement('h1');
  h.id = 'abertura-titulo';
  const lido = document.createElement('span');
  lido.className = 'voz';
  lido.textContent = titulo;
  // Uma imagem por palavra, para o título quebrar em tela estreita.
  h.append(lido, ...titulo.split(' ').map(p => desenho(p, { tipo: 'vazada', cor: '#f1f1ff', brilho: 'rgba(190,195,255,.8)', peso: 1.45 })));

  const texto = document.createElement('div');
  texto.id = 'abertura-texto';
  texto.append(
    ...linhas.map(linha => {
      const p = document.createElement('p');
      p.textContent = linha;
      return p;
    }),
  );

  const botao = document.createElement('button');
  botao.type = 'button';
  botao.setAttribute('aria-label', 'Abrir mesmo assim');
  botao.append(...['ABRIR', 'MESMO', 'ASSIM'].map(p => desenho(p, { cor: '#f1f1ff' })));

  caixa.append(h, texto, botao);
  // Um clique fora do botão não pode tirar o foco dele, ou Enter e espaço param de valer.
  caixa.addEventListener('mousedown', e => e.preventDefault());

  return new Promise(pronto => {
    let quadro = 0;
    const fechar = () => {
      cancelAnimationFrame(quadro);
      caixa.remove();
      pronto();
    };
    // Vale ao soltar um aperto começado aqui: assim o mesmo A não chega à abertura do jogo.
    let antes = true;
    let apertou = false;
    const olharControle = () => {
      const a = [...(navigator.getGamepads?.() ?? [])].some(c => c?.buttons[0]?.pressed);
      if (a && !antes) apertou = true;
      antes = a;
      if (apertou && !a) return fechar();
      quadro = requestAnimationFrame(olharControle);
    };
    botao.addEventListener('click', fechar);
    onde.append(caixa);
    botao.focus();
    olharControle();
  });
}
