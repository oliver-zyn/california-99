/** Preferências do jogador, guardadas no navegador dele. */
export interface Ajustes {
  /** Volumes de 0 a 1. */
  musica: number;
  efeitos: number;
  quatroPorTres: boolean;
  /** Tremor e empurrões de câmera. */
  tremor: boolean;
  /** Do giro da câmera, de 0 a 1. */
  sensibilidade: number;
  /** Mouse para cima olha para baixo. */
  inverterY: boolean;
}

const CHAVE = 'california99.ajustes';

const padrao = (): Ajustes => ({
  musica: 0.6,
  efeitos: 0.8,
  quatroPorTres: false,
  tremor: typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches,
  sensibilidade: 0.5,
  inverterY: false,
});

const parte = (v: unknown, reserva: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : reserva;

export function lerAjustes(): Ajustes {
  const base = padrao();
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Ajustes>;
    return {
      musica: parte(salvo.musica, base.musica),
      efeitos: parte(salvo.efeitos, base.efeitos),
      quatroPorTres: typeof salvo.quatroPorTres === 'boolean' ? salvo.quatroPorTres : base.quatroPorTres,
      tremor: typeof salvo.tremor === 'boolean' ? salvo.tremor : base.tremor,
      sensibilidade: parte(salvo.sensibilidade, base.sensibilidade),
      inverterY: typeof salvo.inverterY === 'boolean' ? salvo.inverterY : base.inverterY,
    };
  } catch {
    return base;
  }
}

export function gravarAjustes(ajustes: Ajustes): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(ajustes));
  } catch {
    // Armazenamento bloqueado ou cheio: o ajuste vale só até fechar a página.
  }
}
