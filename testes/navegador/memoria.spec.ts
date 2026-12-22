import { expect } from '@playwright/test';
import type { Material, Mesh, Texture } from 'three';
import { apertar, comecouAFase, estado, naTela, test } from './base';

// No Vitest não há GLB: só aqui a cena tem as malhas, os materiais e as texturas de verdade.
test('calçada, estúdio e carro liberam tudo o que puseram na placa de vídeo', async ({ jogo: p }) => {
  await p.goto('/?quieto=1&semente=3');
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  await apertar(p, 'Enter');
  for (const [id, depois] of [['calcada', 4.5], ['estudio', 6.5], ['carro', 0]] as const) {
    await comecouAFase(p);
    expect((await estado(p))['fase']).toBe(id);
    const marcados = await p.evaluate(depois => {
      type Coisa = Texture | Material | Mesh['geometry'];
      const j = window.__jogo!;
      const vivos = new Set<Coisa>();
      const marcar = (c: Coisa | null | undefined) => {
        if (!c || c.userData['compartilhado'] || vivos.has(c)) return;
        vivos.add(c);
        (c as Texture).addEventListener('dispose', () => vivos.delete(c));
      };
      j.jogo.personagem!.raiz.parent!.traverse(o => {
        const { geometry, material } = o as Mesh;
        marcar(geometry);
        for (const m of [material].flat()) {
          marcar(m);
          for (const v of Object.values(m ?? {})) if ((v as Texture | null)?.isTexture) marcar(v as Texture);
        }
      });
      Object.assign(window, { vivos });
      // O jogo abre a primeira fase de ordem maior que a da que acabou.
      j.jogo.ficha = { ...j.jogo.ficha!, ordem: depois };
      return vivos.size;
    }, depois);
    expect(marcados).toBeGreaterThan(100);
    await p.evaluate(depois => {
      const j = window.__jogo!;
      j.piloto(true);
      for (let i = 1; i < 14_000 && j.jogo.ficha!.ordem === depois; i++) j.jogo.avancar(1);
      j.parar(false);
    }, depois);
    await expect.poll(() => p.evaluate(() => window.__jogo!.jogo.ficha?.ordem), { timeout: 60_000 }).not.toBe(depois);
    const sobras = await p.evaluate(() => [...(window as unknown as { vivos: Set<{ type?: string; name: string }> }).vivos].map(v => `${v.constructor.name} ${v.name}`));
    expect(sobras).toEqual([]);
  }
});
