import { AnimationClip, Bone, Group, QuaternionKeyframeTrack } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Personagem, piscada } from '../src/motor/personagem';

const DIREITO = [0, 0, 0, 1];
const DEITADO = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];

const corpo = (...ossos: string[]) => {
  const objeto = new Group();
  for (const nome of ossos) {
    const osso = new Bone();
    osso.name = nome;
    objeto.add(osso);
  }
  const trilha = (osso: string) => new QuaternionKeyframeTrack(`${osso}.quaternion`, [0, 1], [...DIREITO, ...DEITADO]);
  const clipe = new AnimationClip('parado', 1, [trilha('cabeca'), trilha('queixo')]);
  clipe.userData = { repete: true, velocidade: 2 };
  return { objeto, animacoes: [clipe] };
};

describe('ossos miúdos', () => {
  it('quem não tem queixo toca o mesmo clipe, sem aviso e com as notas', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const c = corpo('cabeca');
    const p = new Personagem('milo', c);
    p.atualizar(0.5);
    expect(aviso).not.toHaveBeenCalled();
    aviso.mockRestore();
    expect(p.osso('cabeca')!.quaternion.x).toBeGreaterThan(0.2);
    expect(p.notas('parado')).toEqual({ repete: true, velocidade: 2 });
    expect(c.animacoes[0]!.tracks, 'o clipe é de todos: não pode perder trilha').toHaveLength(2);
  });

  it('quem tem queixo mexe o queixo', () => {
    const p = new Personagem('ray', corpo('cabeca', 'queixo'));
    p.atualizar(0.5);
    expect(p.osso('queixo')!.quaternion.x).toBeGreaterThan(0.2);
  });
});

describe('piscada', () => {
  const minuto = Array.from({ length: 6000 }, (_, i) => piscada(i / 100));

  it('fecha de vez em quando, por pouco tempo, e abre inteira', () => {
    const vezes = minuto.filter((x, i) => x > 0 && !(minuto[i - 1]! > 0)).length;
    expect(vezes).toBeGreaterThanOrEqual(15);
    expect(vezes).toBeLessThanOrEqual(19);
    expect(Math.max(...minuto)).toBeGreaterThan(0.85);
    expect(minuto.filter(x => x === 0).length / minuto.length).toBeGreaterThan(0.9);
  });

  it('gira só a pálpebra, e cada um na sua hora', () => {
    const [ray, buck] = (['ray', 'buck'] as const).map(id => new Personagem(id, corpo('cabeca', 'palpebras')));
    const fechados = [ray!, buck!].map(p => {
      const quando: number[] = [];
      for (let i = 0; i < 1800; i++) {
        p.atualizar(1 / 60);
        if (p.osso('palpebras')!.quaternion.x > 0.1) quando.push(i);
      }
      return quando;
    });
    for (const quando of fechados) expect(quando.length).toBeGreaterThan(5);
    expect(fechados[0]).not.toEqual(fechados[1]);
  });
});
