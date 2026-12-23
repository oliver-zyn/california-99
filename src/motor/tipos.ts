import type { Scene } from 'three';
import type { CameraJogo } from './camera';
import type { Cinematica } from './cinema';
import type { Controles, ModosDaFase } from './controles';
import type { Comandos, Entrada } from './entrada';
import type { Fisica } from './fisica';
import type { Olhar } from './olhar';
import type { Painel } from './painel/painel';
import type { Personagem } from './personagem';
import type { Placar } from './placar';
import type { Som } from './som';
import type { Sorteio } from './sorteio';

export type IdPersonagem = 'ray' | 'dutch' | 'milo' | 'buck';
/** Quem o jogador escolheu. Com `elenco`, cada fase usa o personagem da ficha dela, como no clipe. */
export type Escolha = IdPersonagem | 'elenco';

export interface FichaPersonagem {
  nome: string;
  /** Primeiro atributo da tela de escolha. */
  talento: 'VOCALS' | 'BASS' | 'GUITAR' | 'DRUMS';
  /** De 0 a 20, na ordem: talento, força, fôlego, agilidade, carisma, ritmo. */
  atributos: readonly [number, number, number, number, number, number];
  /** Animação da tela de escolha e do cubo do painel. */
  toca: string;
}

export const PERSONAGENS: Record<IdPersonagem, FichaPersonagem> = {
  ray: { nome: 'RAY', talento: 'VOCALS', atributos: [20, 18.6, 19.4, 19.7, 19.3, 18.5], toca: 'cantar' },
  buck: { nome: 'BUCK', talento: 'DRUMS', atributos: [20, 19.9, 19.1, 19, 18.4, 19.8], toca: 'tocar_bateria' },
  dutch: { nome: 'DUTCH', talento: 'BASS', atributos: [20, 19.4, 19.6, 19.5, 18.7, 19.9], toca: 'tocar_baixo' },
  milo: { nome: 'MILO', talento: 'GUITAR', atributos: [20, 18.3, 19, 19.2, 19.6, 19.1], toca: 'tocar_guitarra' },
};

/** O que o menu precisa saber da fase sem carregá-la. Fica em `src/fases/<id>/ficha.ts`. */
export interface FichaFase {
  /** Igual ao nome da pasta. */
  id: string;
  /** Nome curto em inglês que o jogador lê. */
  nome: string;
  /** Posição no jogo, de 1 a 11. */
  ordem: number;
  /** Personagem da fase no clipe: joga quando a escolha é o elenco e quando a fase abre pelo endereço. */
  personagem: IdPersonagem;
  /** O que cada comando faz em cada modo da fase, para a indicação na tela e para a pausa. */
  controles: Controles;
  /** Fase de exemplo ou em obras: abre só com `?fase=<id>`. */
  oculta?: boolean;
}

/** Tudo o que uma fase recebe do motor. */
export interface Contexto {
  /** Cena só desta fase. O motor descarta tudo o que estiver nela no fim. */
  readonly cena: Scene;
  readonly camera: CameraJogo;
  /** Mundo do Rapier só desta fase. O motor dá o passo dele logo antes do `passo` da fase. */
  readonly fisica: Fisica;
  readonly entrada: Entrada;
  /** Giro da câmera pelo jogador. Só funciona na fase que lhe der `limites`. */
  readonly olhar: Olhar;
  /** Cenas com faixas pretas, em que o jogador assiste. */
  readonly cinema: Cinematica;
  /** Diga em que modo o jogador está: os controles dele aparecem por alguns segundos. */
  readonly controles: ModosDaFase;
  readonly painel: Painel;
  readonly som: Som;
  /** Personagem escolhido, já fora da cena: ponha `personagem.raiz` onde quiser. */
  readonly personagem: Personagem;
  /** Pontos, tempo, vida e estrelas do jogo inteiro. O motor conta o tempo. */
  readonly placar: Placar;
  readonly semente: number;
  /** Sorteio que começa sempre igual para a mesma semente. Não use `Math.random` na fase. */
  readonly sorteio: Sorteio;
  /** Sem abertura filmada, para testes. */
  readonly quieto: boolean;
  /** Segura o jogo por alguns centésimos, para dar peso a uma batida. */
  congelar(segundos: number): void;
  /** Fase vencida: o motor passa para a próxima ou para o fim do jogo. */
  concluir(): void;
  /** Fim de jogo: acabou a vida. Tombo com volta é assunto da fase, com `placar.ferir`. */
  falhar(): void;
}

/** Uma fase do jogo. O motor chama os métodos nesta ordem; `encerrar` sempre roda uma vez. */
export interface Fase {
  /** Monta a cena. `progresso` vai de 0 a 1. */
  carregar(progresso: (parte: number) => void): Promise<void>;
  /** Tudo pronto: ponha o jogador no lugar e comece. */
  iniciar(): void;
  /** Um passo de 1/60 s. Toda a lógica fica aqui, nunca em `desenhar`. */
  passo(dt: number): void;
  /**
   * Uma vez por quadro. `alfa` (0 a 1) é quanto do próximo passo já correu: mostre
   * posição = anterior + (atual - anterior) × alfa. `dt` é o tempo real do quadro, até 0,25 s.
   */
  desenhar(alfa: number, dt: number): void;
  /** Solte o que não está na cena: sons contínuos, ouvintes, temporizadores. */
  encerrar(): void;
  /** Joga sozinha: o teste do robô usa para terminar a fase em várias sementes. */
  piloto(): Partial<Comandos>;
}

/** `src/fases/<id>/index.ts` exporta por padrão uma função destas. */
export type CriarFase = (contexto: Contexto) => Fase;
