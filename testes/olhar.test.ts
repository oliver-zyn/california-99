import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Olhar, OLHAR_A_PE } from '../src/motor/olhar';

const GRAU = 180 / Math.PI;

function criar(): Olhar {
  const olhar = new Olhar();
  olhar.limites = OLHAR_A_PE;
  return olhar;
}
/** Desenha `segundos` a `hz` quadros. `antes` recebe o instante em que cada quadro começa. */
function passar(olhar: Olhar, segundos: number, hz = 60, antes?: (t: number) => void): void {
  for (let i = 0; i < Math.round(segundos * hz); i++) {
    antes?.(i / hz);
    olhar.atualizar(1 / hz);
  }
}

describe('olhar do jogador', () => {
  it('o mesmo movimento de mouse dá o mesmo giro a 60 e a 240 Hz, no fim e no caminho', () => {
    const giros = [60, 240].map(hz => {
      const olhar = criar();
      const vistos: number[] = [];
      // 300 pixels em 0,4 s, em avisos de 8 ms como os de um mouse comum.
      let avisos = 0;
      passar(olhar, 0.8, hz, t => {
        for (; avisos < 50 && avisos * 0.008 <= t; avisos++) olhar.mexer(6, 1);
        if (Math.abs(t * 60 - Math.round(t * 60)) < 1e-6) vistos.push(olhar.volta);
      });
      return { vistos, volta: olhar.volta, altura: olhar.altura };
    });
    const [lento, rapido] = giros as [(typeof giros)[0], (typeof giros)[0]];
    expect(Math.abs(lento.volta * GRAU)).toBeGreaterThan(25);
    expect(rapido.volta).toBeCloseTo(lento.volta, 4);
    expect(rapido.altura).toBeCloseTo(lento.altura, 4);
    // Entre um aviso e outro os monitores leem o mouse em horas diferentes: até uns 3° de diferença no meio do gesto.
    lento.vistos.forEach((volta, i) => expect(Math.abs(volta - rapido.vistos[i]!) * GRAU).toBeLessThan(3));
  });

  it('a 240 Hz o giro anda em todo quadro, mesmo com o mouse avisando só a cada dois', () => {
    const olhar = criar();
    let quadro = 0;
    let antes = 0;
    passar(olhar, 0.2, 240, () => {
      if (quadro > 0) expect(olhar.volta).toBeLessThan(antes);
      antes = olhar.volta;
      if (quadro++ % 2 === 0) olhar.mexer(4, 0);
    });
  });

  it('espera um pouco depois de solto e volta às costas sem arranco', () => {
    const olhar = criar();
    olhar.mexer(300, 60);
    passar(olhar, 0.5);
    const solto = olhar.volta;
    expect(Math.abs(solto * GRAU)).toBeGreaterThan(25);
    let maior = 0;
    let antes = olhar.volta;
    passar(olhar, 4, 60, () => {
      maior = Math.max(maior, Math.abs(olhar.volta - antes));
      antes = olhar.volta;
    });
    expect(olhar.volta).toBeCloseTo(0, 2);
    expect(olhar.altura).toBeCloseTo(0, 2);
    // Graus por quadro.
    expect(maior * GRAU).toBeLessThan(1.2);
  });

  it('não puxa de volta quem ainda está mexendo', () => {
    const olhar = criar();
    olhar.mexer(-300, 0);
    passar(olhar, 0.3);
    const parado = olhar.volta;
    // Um pixel para lá e outro para cá, a cada meio segundo.
    let vez = 0;
    passar(olhar, 5, 60, t => {
      if (t >= vez * 0.5) olhar.mexer(vez++ % 2 ? 1 : -1, 0);
    });
    expect(olhar.volta).toBeCloseTo(parado, 1);
  });

  it('para no limite de cada lado, e sair dele responde na hora', () => {
    for (const lado of [1, -1]) {
      const olhar = criar();
      for (let i = 0; i < 30; i++) olhar.mexer(200 * lado, -200 * lado);
      passar(olhar, 0.5);
      expect(olhar.volta * -lado * GRAU).toBeCloseTo(70, 1);
      expect(olhar.altura).toBeCloseTo(lado > 0 ? OLHAR_A_PE.cima : -OLHAR_A_PE.baixo, 2);
      olhar.mexer(-60 * lado, 0);
      passar(olhar, 0.2);
      expect(Math.abs(olhar.volta) * GRAU).toBeLessThan(65);
    }
  });

  it('o analógico gira no mesmo ritmo a 60 e a 240 Hz', () => {
    const [a, b] = [60, 240].map(hz => {
      const olhar = criar();
      passar(olhar, 0.3, hz, () => olhar.alavanca(1, 0));
      olhar.alavanca(0, 0);
      passar(olhar, 0.2, hz);
      return olhar.volta;
    }) as [number, number];
    expect(a * GRAU).toBeLessThan(-35);
    expect(Math.abs(a - b) * GRAU).toBeLessThan(0.5);
  });

  it('inverter vira só o eixo vertical, e a sensibilidade muda o quanto gira', () => {
    const girar = (ajuste: Partial<Olhar>) => {
      const olhar = Object.assign(criar(), ajuste);
      olhar.mexer(50, 50);
      passar(olhar, 0.3);
      return [olhar.volta, olhar.altura] as const;
    };
    const [volta, altura] = girar({});
    // Mouse para baixo olha para baixo.
    expect(altura).toBeLessThan(0);
    const invertido = girar({ inverterY: true });
    expect(invertido[0]).toBeCloseTo(volta, 6);
    expect(invertido[1]).toBeGreaterThan(0);
    expect(Math.abs(girar({ sensibilidade: 0.2 })[0])).toBeLessThan(Math.abs(volta) * 0.6);
    expect(Math.abs(girar({ sensibilidade: 0.8 })[0])).toBeGreaterThan(Math.abs(volta) * 1.6);
  });

  it('não gira sem limites da fase, em cinemática nem com o salto que o navegador inventa ao prender o mouse', () => {
    const semLimites = new Olhar();
    semLimites.mexer(100, 100);
    passar(semLimites, 0.2);
    expect(semLimites.volta).toBe(0);
    const olhar = criar();
    olhar.mexer(900, 0);
    passar(olhar, 0.2);
    expect(olhar.volta).toBe(0);
    olhar.solto = false;
    olhar.mexer(100, 0);
    passar(olhar, 0.2);
    olhar.solto = true;
    passar(olhar, 0.2);
    expect(olhar.volta).toBe(0);
  });

  it('gesto muito rápido gira o mesmo a 60, 144 e 240 Hz', () => {
    // 1800 pixels em 0,1 s, num aviso por quadro; o começo de todo gesto é mais lento.
    const giros = [60, 144, 240].map(hz => {
      const olhar = Object.assign(criar(), { sensibilidade: 0 });
      const n = Math.round(0.1 * hz);
      const onde = (i: number) => 1800 * (i / n) ** 2;
      let i = 0;
      passar(olhar, 0.4, hz, () => {
        if (i < n) olhar.mexer(onde(i + 1) - onde(i++), 0);
      });
      return olhar.volta * GRAU;
    });
    expect(giros[0]!).toBeLessThan(-50);
    for (const giro of giros) expect(giro).toBeCloseTo(giros[0]!, 1);
  });

  it('mouse para a direita olha para a direita, na mesma distância do personagem', () => {
    const olhar = criar();
    olhar.mexer(200, 0);
    passar(olhar, 0.3);
    const [olho, mira, pivo] = [new Vector3(0, 1.6, -2.2), new Vector3(0, 1.3, 0), new Vector3(0, 1.35, 0)];
    const antes = olho.distanceTo(pivo);
    olhar.aplicar(olho, mira, pivo);
    // A direita da tela é -X.
    expect(mira.x - olho.x).toBeLessThan(-0.5);
    expect(olho.distanceTo(pivo)).toBeCloseTo(antes, 6);
  });
});
