import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Corredor } from '../src/fases/calcada/corredor';
import { Mundo } from '../src/fases/calcada/mundo';
import { type Cena, Filmagem } from '../src/fases/estudio/filmagem';
import { FOCOS, rodizio } from '../src/fases/estudio/luzes';
import { CANCELA, Trilho } from '../src/fases/estudio/mapa';
import { CameraJogo } from '../src/motor/camera';
import { PASSO } from '../src/motor/laco';

/** Passa correndo pela cancela, com o perigo a tantos metros, e conta os quadros de cada resposta. */
function passarNaCancela(filmagem: Filmagem, perigo: (z: number) => number) {
  const jogador = new Corredor(new Mundo());
  const camera = new CameraJogo();
  const conta = { corte: 0, volta: 0, atras: 0 };
  filmagem.parar(new Vector3(0, 0, CANCELA - 2));
  for (let z = CANCELA - 2; z < CANCELA + 12; z += 6.6 * PASSO) {
    const cena: Cena = { jogador, visto: new Vector3(0, 0, z), sala: 'patio', perigo: perigo(z) };
    const r = filmagem.filmar(camera, cena, PASSO);
    conta[r === 'volta' ? 'volta' : r ? 'corte' : 'atras']++;
  }
  return conta;
}

describe('cortes de câmera do estúdio', () => {
  it('com o caminho livre corta uma vez, por menos de um segundo, e volta', () => {
    const filmagem = new Filmagem();
    const { corte, volta } = passarNaCancela(filmagem, () => Infinity);
    expect(corte).toBeGreaterThan(30);
    expect(corte).toBeLessThan(60);
    expect(volta).toBe(1);
    expect(passarNaCancela(filmagem, () => Infinity).corte).toBe(0);
  });

  it('não corta com perigo perto, e larga o corte quando ele chega', () => {
    expect(passarNaCancela(new Filmagem(), () => 5).corte).toBe(0);
    const { corte, volta } = passarNaCancela(new Filmagem(), z => CANCELA + 9 - z);
    expect(volta).toBe(1);
    // Sem o perigo a tomada dura 51 quadros.
    expect(corte).toBeLessThan(48);
  });
});

describe('rodízio de luzes do estúdio', () => {
  it('andar um item troca uma vaga só, e a luz principal fica sempre numa vaga com sombra', () => {
    let antes = rodizio(0, 8, FOCOS.length);
    for (let i = 1; i < FOCOS.length; i++) {
      const agora = rodizio(i, 8, FOCOS.length);
      expect(new Set(agora).size).toBe(8);
      expect(agora.filter((item, vaga) => item !== antes[vaga]).length).toBeLessThanOrEqual(1);
      for (const [vaga, item] of agora.entries()) expect(vaga % 4 === 0).toBe(item % 4 === 0);
      antes = agora;
    }
    expect(rodizio(-1, 8, FOCOS.length)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('em todo ponto do caminho há um foco aceso a menos de 11 m', () => {
    const trilho = new Trilho();
    const lugares = FOCOS.map(f => trilho.onde(f.ate[0], f.ate[2], 0, trilho.fim));
    for (let s = 124; s < trilho.fim; s += 1) expect(Math.min(...lugares.map(l => Math.abs(l - s))), `s = ${s}`).toBeLessThan(11);
  });
});
