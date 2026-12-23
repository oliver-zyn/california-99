import { PointLight, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { sortearPercurso } from '../src/fases/neve/percurso';
import { desfazer, SOL, SOL_DE_LADO } from '../src/fases/neve/materiais';
import { CRISTA, FENDAS, PENHASCO, Relevo, TROCA_DO_SOL, TUNEL } from '../src/fases/neve/relevo';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import { Sol } from '../src/motor/luz';
import type { Fase } from '../src/motor/tipos';
import { correr } from './robo';

describe('câmera da neve', () => {
  const naFenda = (z: number) => FENDAS.some(f => z > f.z - 80 && z < f.z + f.vao);
  const COMANDOS: Record<string, (z: number, piloto: Partial<Comandos>) => Partial<Comandos>> = {
    'bem jogado': (_, c) => c,
    'raspando nas pedras': () => ({ y: 1 }),
    'torto na pista, para a direita': (z, c) => (z % 200 > 60 && z % 200 < 110 ? { ...c, x: 1 } : c),
    'torto na fenda, para a esquerda': (z, c) => (naFenda(z) ? { ...c, x: -1 } : c),
    'torto na fenda, para a direita': (z, c) => (naFenda(z) ? { ...c, x: 1 } : c),
    'freando na fenda': (z, c) => (naFenda(z) ? { ...c, pular: false, y: -1 } : c),
    'direita presa': () => ({ x: 1 }),
    'fora da pista antes da fenda': (z, c) => (z > 220 && z < 320 ? { ...c, x: -1 } : c),
    'tombo depois do arco': (z, c) => (z > 780 && z < 900 ? { x: 1 } : c),
    'olhando para a direita': (_, c) => c,
    'olhando para a esquerda e para baixo': (_, c) => c,
  };
  const OLHAR: Record<string, [x: number, y: number]> = { 'olhando para a direita': [10, 0], 'olhando para a esquerda e para baixo': [-10, 7] };
  it.each([
    [2, 'bem jogado'], [3, 'bem jogado'],
    [1, 'raspando nas pedras'], [2, 'raspando nas pedras'], [3, 'raspando nas pedras'], [5, 'raspando nas pedras'],
    [6, 'torto na pista, para a direita'],
    [1, 'torto na fenda, para a esquerda'], [3, 'torto na fenda, para a esquerda'],
    [5, 'torto na fenda, para a direita'], [6, 'torto na fenda, para a direita'],
    [2, 'freando na fenda'], [5, 'freando na fenda'],
    [1, 'direita presa'], [5, 'direita presa'], [7, 'direita presa'],
    [8, 'fora da pista antes da fenda'], [2, 'tombo depois do arco'],
    [1, 'olhando para a direita'], [4, 'olhando para a direita'], [2, 'olhando para a esquerda e para baixo'], [5, 'olhando para a esquerda e para baixo'],
  ] as const)('na semente %i, %s: a câmera e a luz só mudam em corte, e a lente fica fora da neve e da pedra', async (semente, jeito) => {
    const relevo = new Relevo(semente);
    const pedras = sortearPercurso(relevo, semente).obstaculos.filter(o => o.tipo === 'pedra');
    const mirar = vi.spyOn(CameraJogo.prototype, 'mirar');
    const cortar = vi.spyOn(CameraJogo.prototype, 'cortar');
    const lente = new Vector3();
    const lenteAntes = new Vector3();
    const corpoAntes = new Vector3();
    let desenhar: Fase['desenhar'] = () => undefined;
    let cortes = 0;
    let ultimoCorte = -Infinity;
    let menorPlano = Infinity;
    let maior = 0;
    let neve = Infinity;
    let pedra = Infinity;
    let aceso: Sol | undefined;
    const trocasSemCorte: number[] = [];
    const solErrado: number[] = [];
    let tapado = 0;
    const clarao: number[] = [];
    await correr('neve', semente, (passo, { fase, cena, personagem, olhar }) => {
      const [x, y] = OLHAR[jeito] ?? [0, 0];
      olhar.mexer(x, y);
      olhar.atualizar(PASSO);
      // O robô também desenha, com um passo seis vezes maior: aqui só vale um quadro por passo.
      if (!passo) {
        desenhar = fase.desenhar;
        fase.desenhar = () => undefined;
      }
      desenhar(1, PASSO);
      lente.copy((mirar.mock.contexts.at(-1) as CameraJogo).three.position);
      mirar.mockClear();
      const corpo = personagem.raiz.position;
      const { z } = corpo;
      const cortou = cortar.mock.calls.length > cortes;
      cortes = cortar.mock.calls.length;
      if (cortou) {
        menorPlano = Math.min(menorPlano, passo - ultimoCorte);
        ultimoCorte = passo;
      } else if (passo > 1) maior = Math.max(maior, lente.distanceTo(lenteAntes) - corpo.distanceTo(corpoAntes));
      lenteAntes.copy(lente);
      corpoAntes.copy(corpo);

      const sol = cena.children.find((o): o is Sol => o instanceof Sol && o.visible)!;
      // Na queda um sol vira o outro aos poucos: só troca quando já vêm do mesmo lugar.
      if (aceso && sol !== aceso && !cortou && sol.direcao.distanceTo(aceso.direcao) > 0.001) trocasSemCorte.push(z);
      aceso = sol;
      // De lado na primeira metade, de frente da crista ao penhasco.
      if (z < TROCA_DO_SOL - 60 && sol.direcao.distanceTo(SOL_DE_LADO) > 0.01) solErrado.push(z);
      // Quem cai logo depois da troca volta para antes dela: a volta também é um corte.
      if (cortou && z < TROCA_DO_SOL + 12 && sol.direcao.distanceTo(SOL_DE_LADO) > 0.01) solErrado.push(z);
      if (z > CRISTA && z < PENHASCO && sol.direcao.distanceTo(SOL) > 0.01) solErrado.push(z);
      // O cenário desfaz a sombra do jogador: para ele, a força do sol não muda.
      const forca = (sol.intensity * desfazer.value) / Math.PI;
      if (z < TUNEL - 8 && Math.min(Math.abs(forca - 0.92), Math.abs(forca - 1.24)) > 0.01) clarao.push(z);

      // Caindo na fenda pela pista, o corpo segue à vista: nada de parede entre ele e a lente.
      const fenda = relevo.fendaEm(z);
      if (fenda && Math.abs(relevo.uEm(corpo.x, z)) < relevo.larguraEm(z) && corpo.y < relevo.altura(corpo.x, fenda.z - 1.5) - 2) {
        const meio = new Vector3(0, 0.9, 0).applyQuaternion(personagem.raiz.quaternion).add(corpo);
        const ponto = new Vector3();
        for (let t = 0.05; t < 1; t += 0.05) {
          ponto.lerpVectors(meio, lente, t);
          if (relevo.altura(ponto.x, ponto.z) > ponto.y) {
            tapado++;
            break;
          }
        }
      }

      if (z < PENHASCO + 20) {
        neve = Math.min(neve, lente.y - relevo.alturaLivre(lente.x, lente.z));
        for (const o of pedras) {
          if (Math.abs(o.z - lente.z) > 8) continue;
          const [ex, ey, ez] = o.escala;
          pedra = Math.min(pedra, Math.hypot((o.x - lente.x) / ex, (o.y - lente.y) / ey, (o.z - lente.z) / ez));
        }
      }
      return COMANDOS[jeito]!(z, fase.piloto());
    });
    vi.restoreAllMocks();
    // Dois ou três da cena do arco e a chegada ao túnel; os outros são voltas de tombo.
    expect(cortes).toBeGreaterThanOrEqual(3);
    // Um quarto de segundo: menos que isso é um pisco.
    expect(menorPlano).toBeGreaterThan(15);
    expect(trocasSemCorte).toEqual([]);
    expect(solErrado).toEqual([]);
    expect(clarao).toEqual([]);
    expect(neve).toBeGreaterThan(0.05);
    expect(pedra).toBeGreaterThan(0.95);
    expect(maior).toBeLessThan(1.3);
    expect(tapado).toBeLessThan(15);
  });
});

// Nas sementes 4, 5 e 6, quem sai da pista por volta de z=70 volta e passa pelo arco sem o corte.
it.each([4, 5, 6])('depois de um tombo, a luz debaixo do arco sobe aos poucos: só muda de repente num corte, na semente %i', async semente => {
  let [quadro, corte, antes, zAntes, caiu] = [0, 0, 0, 0, false];
  let [maior, luz] = [0, undefined as PointLight | undefined];
  const pulos: string[] = [];
  const { cortar } = CameraJogo.prototype;
  const espia = vi.spyOn(CameraJogo.prototype, 'cortar').mockImplementation(function (this: CameraJogo) {
    corte = quadro;
    cortar.call(this);
  });
  await correr('neve', semente, (_, { cena, personagem, fase }) => {
    quadro++;
    luz ??= cena.children.find((o): o is PointLight => o instanceof PointLight && o.color.getHexString() === 'a8c6ff');
    const { z } = personagem.raiz.position;
    const agora = luz?.intensity ?? 0;
    maior = Math.max(maior, agora);
    if (z < zAntes - 3) caiu = true;
    // O robô desenha de seis em seis passos: um décimo de segundo entre uma luz e a outra.
    if (agora - antes > 4 && quadro - corte > 7) pulos.push(`z=${z.toFixed(1)}: ${antes.toFixed(1)} para ${agora.toFixed(1)}`);
    [antes, zAntes] = [agora, z];
    return { ...fase.piloto(), ...(!caiu && z > 70 && z < 95 ? { x: 1 } : {}) };
  });
  espia.mockRestore();
  expect(caiu).toBe(true);
  expect(maior, 'a luz não acende debaixo da pedra').toBeGreaterThan(9);
  expect(pulos).toEqual([]);
});
