import type { Som } from '../../motor/som';

export function ensinarSons(som: Som): void {
  som.receita('desaba', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 1, 0.7), t, 74 * tom, 26, 0.6, 'triangle');
    a.chiado(a.envelope(s, t, 1, 1.1, 0.01), t, 1.1, 'lowpass', 900 * tom, 90, 0.9);
    for (const d of [0.1, 0.19, 0.31, 0.46]) a.chiado(a.envelope(s, t + d, 0.4, 0.16), t + d, 0.16, 'bandpass', 700 * tom, 260, 1.4);
  });
  som.receita('vidraca', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.7, 0.35, 0.002), t, 0.35, 'highpass', 3200 * tom, 5200);
    for (let i = 0; i < 12; i++) {
      const quando = t + 0.03 + i * 0.05 + (i % 3) * 0.017;
      const f = (2400 + ((i * 617) % 2600)) * tom;
      a.nota(a.envelope(s, quando, 0.1, 0.16, 0.002), quando, f, f * 0.98, 0.14, 'triangle');
    }
  });
  som.receita('ronco', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 1, 2.2, 0.5), t, 2.2, 'lowpass', 150 * tom, 60, 1.5);
    a.nota(a.envelope(s, t, 0.8, 2.2, 0.4), t, 48 * tom, 30, 2.1, 'triangle');
  });
  som.receita('rasga', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 1, 0.9, 0.05), t, 0.9, 'bandpass', 380 * tom, 120, 0.8);
    for (let i = 0; i < 6; i++) a.chiado(a.envelope(s, t + i * 0.09, 0.6, 0.07, 0.002), t + i * 0.09, 0.07, 'bandpass', 1500 * tom, 500, 1.5);
  });
  som.receita('buzina', (a, s, t, tom) => {
    for (const f of [311, 392]) a.nota(a.envelope(s, t, 0.13, 0.9, 0.03), t, f * tom, f * tom, 0.85, 'sawtooth');
  });
  som.receita('passo', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.35, 0.07, 0.003), t, 0.07, 'lowpass', 1300 * tom, 380, 0.8);
  });
  som.receita('grito', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.1, 0.5, 0.05), t, 740 * tom, 980 * tom, 0.18, 'sawtooth');
    a.nota(a.envelope(s, t + 0.16, 0.09, 0.4, 0.02), t + 0.16, 980 * tom, 560 * tom, 0.34, 'sawtooth');
  });
}
