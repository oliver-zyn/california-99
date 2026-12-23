import { Group, type Object3D, Scene, type Vector3 } from 'three';
import { expect } from 'vitest';
import { PENHASCO, Relevo } from '../src/fases/neve/relevo';
import { CameraJogo } from '../src/motor/camera';
import { Cinema } from '../src/motor/cinema';
import { Indicacao } from '../src/motor/controles';
import type { Acao, Comandos, Entrada } from '../src/motor/entrada';
import { acharFase, carregarCodigo } from '../src/motor/fases';
import { Fisica, prepararFisica } from '../src/motor/fisica';
import { PASSO } from '../src/motor/laco';
import { Olhar } from '../src/motor/olhar';
import type { Instrumento } from '../src/motor/painel/instrumentos';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { SOM_MUDO } from '../src/motor/som';
import { Sorteio } from '../src/motor/sorteio';
import type { Contexto, Fase } from '../src/motor/tipos';

/** Entrada movida pelo piloto da fase, com os mesmos "apertou" e "soltou" do jogo. */
export class EntradaDoRobo implements Entrada {
  mover = { x: 0, y: 0 };
  #agora: Partial<Comandos> = {};
  #antes: Partial<Comandos> = {};
  ler(comandos: Partial<Comandos>): void {
    this.#antes = this.#agora;
    this.#agora = comandos;
    this.mover = { x: comandos.x ?? 0, y: comandos.y ?? 0 };
  }
  #vale = (c: Partial<Comandos>, acao: Acao) => acao !== 'pausar' && !!c[acao];
  segurando = (acao: Acao) => this.#vale(this.#agora, acao);
  apertou = (acao: Acao) => this.#vale(this.#agora, acao) && !this.#vale(this.#antes, acao);
  soltou = (acao: Acao) => !this.#vale(this.#agora, acao) && this.#vale(this.#antes, acao);
  vibrar(): void {}
}

/** As peças que o motor põe entre o jogador e a fase, montadas como no jogo. */
export function montarPecas(id: string, crua: Entrada, placar: Placar) {
  const olhar = new Olhar();
  const cinema = new Cinema(crua, placar, olhar);
  const controles = new Indicacao(acharFase(id)!.controles, () => olhar.ativo);
  return { entrada: cinema.entrada, olhar, cinema, controles };
}

export type Lido = Acao | 'x' | 'y';

/** A mesma entrada, anotando em `lidos` cada comando que a fase consulta. */
function anotar(entrada: Entrada, lidos: Set<Lido>): Entrada {
  const ver = (qual: 'segurando' | 'apertou' | 'soltou') => (acao: Acao) => {
    lidos.add(acao);
    return entrada[qual](acao);
  };
  const mover = {
    get x() {
      lidos.add('x');
      return entrada.mover.x;
    },
    get y() {
      lidos.add('y');
      return entrada.mover.y;
    },
  };
  return { mover, segurando: ver('segurando'), apertou: ver('apertou'), soltou: ver('soltou'), vibrar: entrada.vibrar };
}

export interface Corrida {
  fim: 'concluir' | 'falhar' | 'tempo';
  segundos: number;
  /** Quantos deles foram de cinemática: o relógio do jogo não anda. */
  assistidos: number;
  placar: Placar;
  /** Posição do personagem a cada décimo de segundo. */
  trilha: { x: number; y: number; z: number }[];
  /** Avisos grandes do painel, na ordem: `+10 SEC`, `-2 SEC`. */
  avisos: string[];
  /** Comandos que a fase consultou, e os modos por que o jogador passou. */
  lidos: Set<Lido>;
  modos: Set<string>;
}

export interface Partida {
  fase: Fase;
  cena: Scene;
  fisica: Fisica;
  camera: CameraJogo;
  personagem: Personagem;
  placar: Placar;
  olhar: Olhar;
  cinema: Cinema;
  controles: Indicacao;
  /** O radar ou medidor que a fase pôs no painel. */
  instrumento: Instrumento | null;
}

/** Joga a fase inteira sem navegador: com o piloto dela ou com os comandos de `mandar`. `opcoes` troca peças do contexto. */
export async function correr(
  id: string,
  semente: number,
  mandar?: (passo: number, partida: Partida) => Partial<Comandos>,
  opcoes: Partial<Pick<Contexto, 'painel' | 'placar' | 'quieto'>> = {},
): Promise<Corrida> {
  await prepararFisica();
  const fisica = new Fisica();
  const entrada = new EntradaDoRobo();
  const placar = opcoes.placar ?? new Placar();
  const pecas = montarPecas(id, entrada, placar);
  const { olhar, cinema, controles } = pecas;
  const lidos = new Set<Lido>();
  const modos = new Set<string>();
  const camera = new CameraJogo();
  const personagem = new Personagem('buck');
  let fim: Corrida['fim'] = 'tempo';
  let instrumento: Instrumento | null = null;
  const avisos: string[] = [];
  const contexto: Contexto = {
    cena: new Scene(), camera, fisica, ...pecas, entrada: anotar(pecas.entrada, lidos), personagem, placar, semente,
    // Anota e repassa: há teste que espia o `PAINEL_NULO`.
    painel: {
      ...PAINEL_NULO,
      aviso(...a) {
        avisos.push(a[0]);
        PAINEL_NULO.aviso(...a);
      },
      localizar(...a) {
        instrumento = a[2];
        PAINEL_NULO.localizar(...a);
      },
    },
    som: SOM_MUDO, sorteio: new Sorteio(semente), quieto: true,
    ...opcoes,
    congelar() {},
    concluir: () => (fim = 'concluir'),
    falhar: () => (fim = 'falhar'),
  };
  const fase: Fase = (await carregarCodigo(id))(contexto);
  await fase.carregar(() => undefined);
  fase.iniciar();
  const trilha: Corrida['trilha'] = [];
  let passos = 0;
  let assistidos = 0;
  for (; passos < 60 * 240 && fim === 'tempo'; passos++) {
    entrada.ler(mandar ? mandar(passos, { fase, cena: contexto.cena, fisica, camera, personagem, placar, olhar, cinema, controles, instrumento }) : fase.piloto());
    fisica.passo();
    cinema.passo(PASSO);
    fase.passo(PASSO);
    if (cinema.ativa) assistidos += PASSO;
    else controles.passo(PASSO);
    if (controles.atual) modos.add(controles.atual);
    if (placar.passo(PASSO)) fim = 'falhar';
    if (passos % 6) continue;
    olhar.atualizar(PASSO * 6);
    fase.desenhar(1, PASSO * 6);
    const { x, y, z } = personagem.raiz.position;
    trilha.push({ x, y, z });
  }
  fase.encerrar();
  fisica.liberar();
  return { fim, segundos: passos * PASSO, assistidos, placar, trilha, avisos, lidos, modos };
}

/** Nunca mais de 6 s no mesmo lugar, e sempre numa posição que existe. */
export function semTravar(trilha: Corrida['trilha']): void {
  for (const p of trilha) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  for (let i = 60; i < trilha.length; i++) {
    const b = trilha[i]!;
    // Quem caiu e voltou pode cruzar o mesmo ponto: preso é quem não saiu dali em nenhum momento.
    const saiu = trilha.slice(i - 60, i).some(a => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 1);
    expect(saiu, `parado em z ${b.z.toFixed(0)}`).toBe(true);
  }
}

/**
 * Quantas vezes algo em cena não começou o passo de onde o anterior o deixou. Entre dois passos a fase desenha no meio
 * do caminho: quem para de receber passo e guarda o ponto antigo fica tremendo entre os dois num monitor rápido.
 */
export function vigiarTremida(): { olhar(partida: Partida): void; tremidas: number } {
  const vistos = new Map<Object3D, Vector3>();
  return {
    tremidas: 0,
    olhar({ fase, cena }) {
      fase.desenhar(0, 0);
      for (const [o, onde] of vistos) {
        const d = o.visible ? o.position.distanceTo(onde) : 0;
        // Mais que isso é alguém posto em outro lugar, de propósito.
        if (d > 0.002 && d < 0.3) this.tremidas++;
      }
      vistos.clear();
      fase.desenhar(1, 0);
      for (const o of cena.children) if (o.visible && o instanceof Group) vistos.set(o, o.position.clone());
    },
  };
}

/** Na descida da neve: nunca longe da pista nem por baixo da montanha. */
export function dentroDoMapa(semente: number, trilha: Corrida['trilha']): void {
  const relevo = new Relevo(semente);
  // No mortal os pés giram até quase 1 m para trás da cintura: na beirada, não conta.
  for (const p of trilha.filter(p => p.z < PENHASCO - 3)) {
    // Dentro da fenda o corpo rola pela parede, quase a prumo, até a fase o pôr do outro lado.
    if (relevo.fendaEm(p.z + 3) || relevo.fendaEm(p.z - 10)) continue;
    expect(Math.abs(relevo.uEm(p.x, p.z))).toBeLessThan(relevo.larguraEm(p.z) + 32);
    expect(p.y).toBeGreaterThan(relevo.altura(p.x, p.z) - 1.2);
  }
}
