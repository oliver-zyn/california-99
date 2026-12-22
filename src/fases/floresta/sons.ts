import type { Som } from '../../motor/som';

/** Efeitos que só esta fase usa. */
export function ensinarSons(som: Som): void {
  som.receita('rugido', (a, s, t, tom) => {
    for (const [f, v] of [[88, 0.5], [131, 0.34], [177, 0.2]] as const) {
      a.nota(a.envelope(s, t, v, 1.35, 0.16), t, f * 1.35 * tom, f * 0.62 * tom, 1.3, 'sawtooth');
    }
    a.chiado(a.envelope(s, t, 0.9, 1.4, 0.18), t, 1.4, 'bandpass', 620 * tom, 210, 0.9);
    a.chiado(a.envelope(s, t + 0.08, 0.4, 1.1, 0.2), t + 0.08, 1.1, 'bandpass', 1500, 640, 2.4);
  });
  som.receita('rosnado', (a, s, t, tom) => {
    for (let i = 0; i < 9; i++) {
      a.nota(a.envelope(s, t + i * 0.055, 0.42, 0.075, 0.012), t + i * 0.055, 96 * tom, 58, 0.07, 'sawtooth');
    }
    a.chiado(a.envelope(s, t, 0.4, 0.55, 0.05), t, 0.55, 'bandpass', 420, 260, 1.4);
  });
  som.receita('acelera', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.4, 0.85, 0.06), t, 92 * tom, 236 * tom, 0.6, 'sawtooth');
    a.nota(a.envelope(s, t, 0.2, 0.85, 0.06), t, 185 * tom, 476 * tom, 0.6, 'square');
    a.chiado(a.envelope(s, t, 0.3, 0.8, 0.08), t, 0.8, 'bandpass', 1400, 3600, 1.8);
  });
  som.receita('tiro', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 1, 0.42, 0.002), t, 0.42, 'lowpass', 3800 * tom, 240, 0.7);
    a.nota(a.envelope(s, t, 0.8, 0.24, 0.002), t, 150 * tom, 42, 0.2, 'triangle');
  });
  som.receita('estalo', (a, s, t, tom) => {
    for (const [d, v] of [[0, 0.8], [0.07, 0.45], [0.19, 0.7]] as const) {
      a.chiado(a.envelope(s, t + d, v, 0.09, 0.002), t + d, 0.09, 'bandpass', 1900 * tom, 700, 1.6);
      a.nota(a.envelope(s, t + d, v * 0.5, 0.07, 0.002), t + d, 320 * tom, 120, 0.05, 'triangle');
    }
  });
  som.receita('folhas', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.4, 0.26, 0.02), t, 0.26, 'bandpass', 3100 * tom, 1500, 0.7);
    a.chiado(a.envelope(s, t, 0.3, 0.16, 0.005), t, 0.16, 'lowpass', 420, 150, 0.8);
  });
}

/** Os sons que não param. O motor só tem três: aqui cada um ganha outro tom. */
export const ouvir = (som: Som) => ({
  vento: som.continuo('vento'),
  trilho: som.continuo('neve'),
  serra: som.continuo('motor'),
});
