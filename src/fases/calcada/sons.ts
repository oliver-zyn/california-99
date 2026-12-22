import type { Som } from '../../motor/som';

/** Efeitos das duas fases a pé. */
export function ensinarSons(som: Som): void {
  som.receita('passo', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.5, 0.07, 0.002), t, 0.07, 'bandpass', 900 * tom, 380, 0.8);
    a.nota(a.envelope(s, t, 0.3, 0.06), t, 130 * tom, 60, 0.05);
  });
  som.receita('esbarrao', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.9, 0.18), t, 170 * tom, 60, 0.14, 'triangle');
    a.chiado(a.envelope(s, t, 0.5, 0.14), t, 0.14, 'lowpass', 1500, 300, 0.9);
  });
  // Voz sem palavra: um dente de serra que passa por dois formantes.
  som.receita('ei', (a, s, t, tom) => {
    const g = a.envelope(s, t, 0.35, 0.34, 0.03);
    for (const [de, ate] of [[620, 420], [1750, 2100]] as const) {
      const f = a.audio.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 7;
      f.frequency.setValueAtTime(de, t);
      f.frequency.linearRampToValueAtTime(ate, t + 0.25);
      f.connect(g);
      a.nota(f, t, 165 * tom, 118 * tom, 0.3, 'sawtooth');
    }
  });
  som.receita('buzina', (a, s, t, tom) => {
    for (const f of [392, 494]) a.nota(a.envelope(s, t, 0.12, 0.6, 0.02), t, f * tom, f * tom, 0.5, 'sawtooth');
  });
  som.receita('freada', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.35, 0.8, 0.04), t, 0.8, 'bandpass', 2300 * tom, 1500, 9);
  });
  som.receita('flash', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.16, 0.09, 0.002), t, 0.09, 'highpass', 3600 * tom);
    a.nota(a.envelope(s, t, 0.04, 0.5, 0.05), t, 3200 * tom, 6400 * tom, 0.45);
  });
  som.receita('mola', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.4, 0.42), t, 150 * tom, 620 * tom, 0.32, 'triangle');
  });
  som.receita('empurrao', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.4, 0.24, 0.02), t, 0.24, 'bandpass', 420 * tom, 1500 * tom, 1.1);
  });
}
