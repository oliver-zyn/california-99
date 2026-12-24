import { comoLigarAceleracao, escolherAviso } from './motor/aviso';
import { lerDesenhista, lerMaquina, mostrarAviso } from './motor/avisoTela';
import './motor/cores';
import { Jogo } from './motor/jogo';
import { Tela } from './motor/tela';
import { type IdPersonagem, PERSONAGENS } from './motor/tipos';

function lerEndereco() {
  const busca = new URLSearchParams(location.search);
  const personagem = busca.get('personagem') ?? '';
  const semente = Number.parseInt(busca.get('semente') ?? '', 10);
  return {
    fase: busca.get('fase') ?? undefined,
    semente: Number.isFinite(semente) ? semente : undefined,
    personagem: Object.hasOwn(PERSONAGENS, personagem) ? (personagem as IdPersonagem) : undefined,
    quieto: busca.get('quieto') === '1',
  };
}

function avisarFalha(raiz: HTMLElement, texto: string): void {
  const p = document.createElement('p');
  p.className = 'falha';
  p.setAttribute('role', 'alert');
  p.textContent = texto;
  raiz.append(p);
}

const raiz = document.getElementById('jogo')!;
const parametros = lerEndereco();

// Antes de tudo que baixa modelos: no celular, ninguém gasta dados sem querer.
const aviso = escolherAviso(lerMaquina(parametros.quieto));
if (aviso) await mostrarAviso(document.body, aviso);

try {
  const tela = new Tela(raiz);
  const jogo = new Jogo(tela, parametros);
  if (import.meta.env.DEV) {
    const { instalarFerramentas } = await import('./motor/ferramentas');
    instalarFerramentas(jogo, tela);
  }
  let antes = performance.now();
  tela.renderer.setAnimationLoop(agora => {
    const dt = Math.max(0, (agora - antes) / 1000);
    antes = agora;
    jogo.quadro(dt);
  });
  await jogo.comecar();
} catch (erro) {
  console.error(erro);
  const dica = lerDesenhista() === null ? ` ${comoLigarAceleracao(navigator.userAgent)}` : '';
  // No corpo da página: se a tela não montou, a caixa do jogo não tem tamanho.
  avisarFalha(document.body, `O jogo não abriu. Ele precisa de um navegador atual com WebGL ligado. Recarregue a página para tentar de novo.${dica}`);
}
