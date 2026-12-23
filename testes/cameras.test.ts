import { Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Comandos } from '../src/motor/entrada';
import { Personagem } from '../src/motor/personagem';
import type { Fase } from '../src/motor/tipos';
import { montarFase } from './taxa';

/** Quantos segundos dura a abertura de cada fase em que a câmera anda com o tempo. */
const ABERTURAS = { flores: 3.1, carro: 5.2, calcada: 3.4, estudio: 3, ponte: 3.4, neve: 3.6, floresta: 4.2, terremoto: 2.8 };
const HZ = 240;

/**
 * Quanto a câmera andou em volta do jogador e virou em cada quadro entre os segundos `de` e `ate`, em metros. O giro conta como um
 * ponto a 12 m. Sem descontar o jogador, o passo de uma queda a 40 m/s esconderia o da câmera.
 */
async function andar(id: string, de: number, ate: number, comandos: (fase: Fase) => Partial<Comandos> = () => ({})): Promise<number[]> {
  const { laco, camera, personagem, encerrar } = await montarFase(id, 3, comandos);
  camera.intensidade = 0;
  const onde = new Vector3();
  const giro = new Quaternion();
  const passos: number[] = [];
  for (let quadro = 0; quadro < ate * HZ; quadro++) {
    laco.quadro(1 / HZ);
    const { quaternion } = camera.three;
    const agora = camera.three.position.clone().sub(personagem.raiz.position);
    if (quadro > de * HZ) passos.push(agora.distanceTo(onde) + 12 * quaternion.angleTo(giro));
    onde.copy(agora);
    giro.copy(quaternion);
  }
  encerrar();
  return passos;
}

/** Quadros que andam mais de 50% diferente dos oito vizinhos, fora dos cortes. */
function trancos(passos: number[]): number {
  let total = 0;
  for (let i = 4; i < passos.length - 4; i++) {
    const janela = passos.slice(i - 4, i + 5);
    // Um salto de mais de um metro é troca de plano.
    if (janela.some(d => d > 1.2)) continue;
    const vizinhos = janela.filter((_, k) => k !== 4).sort((a, b) => a - b);
    const tipico = vizinhos[3]!;
    if (Math.abs(passos[i]! - tipico) > Math.max(tipico * 0.5, 0.004)) total++;
  }
  return total;
}

describe('câmera de abertura num monitor de 240 Hz', () => {
  it.each(Object.entries(ABERTURAS))('a da fase %s anda em todo quadro, sem tranco', async (id, segundos) => {
    expect(trancos(await andar(id, 0, segundos))).toBeLessThanOrEqual(10);
  }, 60_000);
});

it('a câmera da abertura da floresta emenda os trechos e entra na trilha sem saltar', async () => {
  // Parado: só ela anda, e até a trilha começar.
  const passos = await andar('floresta', 0.1, 4.2);
  const saltos = passos.map((d, i) => d - Math.max(passos[i - 1] ?? d, passos[i + 1] ?? d));
  expect(Math.max(...saltos)).toBeLessThan(0.01);
}, 60_000);

describe('câmera da queda das flores num monitor de 240 Hz', () => {
  it('anda sem tranco com o jogador desviando, freando e mergulhando', async () => {
    let passo = 0;
    // Um segundo de mergulho, um de freada: a velocidade da queda muda o tempo todo.
    const comandos = (fase: Fase): Partial<Comandos> => {
      const freia = Math.floor(passo++ / 60) % 2 === 1;
      return { ...fase.piloto(), especial: !freia, pular: freia };
    };
    expect(trancos(await andar('flores', ABERTURAS.flores, 13, comandos))).toBeLessThanOrEqual(10);
  }, 60_000);
});

describe('câmera da mina da floresta num monitor de 240 Hz', () => {
  it('anda sem tranco atrás do carrinho e presa a ele', async () => {
    // Com o piloto, o carrinho anda no trilho deste segundo até o outro.
    // Cada troca de plano arranca ou freia num quadro só; a câmera aos pulos passaria de cem.
    expect(trancos(await andar('floresta', 30, 46, fase => fase.piloto()))).toBeLessThanOrEqual(30);
  }, 60_000);
});

/** Os giros que a fase pede para um osso em volta de um eixo, um por quadro de 240 Hz, depois que ele começa a se mexer. */
async function girosDoOsso(id: string, osso: string, comandos: (fase: Fase, passo: number) => Partial<Comandos>, segundos: number): Promise<number[]> {
  const girar = vi.spyOn(Personagem.prototype, 'girarOsso');
  let passo = 0;
  const { laco, encerrar } = await montarFase(id, 3, fase => comandos(fase, passo++));
  const pediu = () => girar.mock.calls.find(([nome]) => nome === osso)?.[2];
  const giros: number[] = [];
  for (let quadro = 0; quadro < 60 * 240 && giros.length < segundos * HZ; quadro++) {
    girar.mockClear();
    // Até lá basta um desenho por passo.
    laco.quadro(1 / (giros.length ? HZ : 60));
    const giro = pediu();
    if (giro !== undefined) giros.push(giro);
    else giros.length = 0;
  }
  encerrar();
  girar.mockRestore();
  return giros;
}

describe('corpo num monitor de 240 Hz', () => {
  it.each([
    // Largado no cabo, ele tomba e roda os braços.
    ['ponte', 'braco_E', (fase: Fase, passo: number) => (passo < 200 ? fase.piloto() : { x: 0.4 }), 0.5],
    ['estudio', 'coluna', (fase: Fase) => fase.piloto(), 0.9],
  ] as const)('na fase %s, %s gira em todo quadro', async (id, osso, comandos, segundos) => {
    const giros = await girosDoOsso(id, osso, comandos, segundos);
    expect(giros.length).toBe(segundos * HZ);
    const parados = giros.filter((g, i) => i > 0 && g === giros[i - 1]).length;
    expect(parados).toBeLessThan(giros.length * 0.05);
  }, 60_000);
});
