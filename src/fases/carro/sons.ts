import type { Som } from '../../motor/som';

/** Efeitos só desta fase. */
export function ensinarSons(som: Som): void {
  som.receita('buzina', (a, s, t, tom) => {
    for (const f of [392, 494]) a.nota(a.envelope(s, t, 0.13, 0.42, 0.02), t, f * tom, f * tom * 0.985, 0.38, 'sawtooth');
  });
  som.receita('madeira', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.7, 0.14), t, 260 * tom, 90, 0.12, 'triangle');
    a.chiado(a.envelope(s, t, 0.8, 0.12), t, 0.12, 'bandpass', 1900 * tom, 700, 1.2);
    a.chiado(a.envelope(s, t + 0.07, 0.35, 0.2), t + 0.07, 0.2, 'bandpass', 1200 * tom, 500, 1.6);
  });
  som.receita('vidro', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.4, 0.4), t, 0.4, 'highpass', 3800 * tom);
    [2900, 3700, 4600].forEach((f, i) => a.nota(a.envelope(s, t + i * 0.035, 0.07, 0.3), t + i * 0.035, f * tom, f * tom * 0.97, 0.26));
  });
  som.receita('mergulho', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.8, 0.4), t, 110 * tom, 32, 0.34);
    a.chiado(a.envelope(s, t, 0.9, 0.9, 0.02), t, 0.9, 'lowpass', 4200 * tom, 300, 0.7);
    a.chiado(a.envelope(s, t + 0.12, 0.4, 1.3, 0.2), t + 0.12, 1.3, 'bandpass', 1500 * tom, 260, 0.8);
  });
}
