import type { Jogo } from './jogo';
import type { Tela } from './tela';
import type { Comandos } from './entrada';

export interface Ferramentas {
  estado(): Record<string, unknown>;
  /** Segura o relógio: daí em diante só `avancar` move o jogo. */
  parar(sim: boolean): void;
  /** Anda tantos passos de 1/60 s e desenha só os últimos. */
  avancar(passos: number): void;
  /** Liga o piloto da fase, ou comandos fixos. */
  piloto(modo: boolean | Partial<Comandos>): void;
  /** PNG da tela inteira, com painel e menu. */
  capturar(): string;
  jogo: Jogo;
}

declare global {
  interface Window {
    __jogo?: Ferramentas;
  }
}

/** `window.__jogo`: estado, passo a passo e captura, só fora da produção. */
export function instalarFerramentas(jogo: Jogo, tela: Tela): void {
  const quadro = jogo.quadro.bind(jogo);
  let parado = false;
  jogo.quadro = dt => {
    if (!parado) quadro(dt);
  };
  window.__jogo = {
    jogo,
    estado: () => ({
      tela: jogo.telaAtual,
      pausado: jogo.pausado,
      fase: jogo.ficha?.id ?? null,
      pontos: jogo.placar.pontos,
      tempo: jogo.placar.tempo,
      vida: jogo.placar.vida,
      estrelas: jogo.placar.estrelas,
      posicao: jogo.personagem?.raiz.position.toArray() ?? null,
      desenhos: tela.renderer.info.render.calls,
      triangulos: tela.renderer.info.render.triangles,
      geometrias: tela.renderer.info.memory.geometries,
      texturas: tela.renderer.info.memory.textures,
    }),
    parar: sim => (parado = sim),
    avancar(passos) {
      const { renderer } = tela;
      const { render } = renderer;
      if (passos > 4) renderer.render = () => undefined;
      for (let i = passos; i > 0; i--) {
        // O cubo do painel não é redesenhado em todo quadro.
        if (i === 4) renderer.render = render;
        quadro(1 / 60);
      }
      renderer.render = render;
    },
    piloto(modo) {
      jogo.entrada.piloto = modo === true ? () => jogo.fase?.piloto() ?? {} : modo ? () => modo : null;
    },
    capturar() {
      quadro(0);
      const { width, height } = tela.painel;
      const saida = document.createElement('canvas');
      saida.width = width;
      saida.height = height;
      const g = saida.getContext('2d')!;
      for (const camada of [tela.renderer.domElement, tela.painel, tela.menu]) g.drawImage(camada, 0, 0, width, height);
      return saida.toDataURL('image/png');
    },
  };
}
