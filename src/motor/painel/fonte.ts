/**
 * Letra do painel, desenhada por traços: caixa de 4 × 6 unidades, cantos arredondados, inclinada.
 * Cada letra é uma lista de traços; um traço que termina onde começou é fechado.
 */
type Traco = number[];
type Letra = [largura: number, ...tracos: Traco[]];

const O: Traco = [0, 0, 4, 0, 4, 6, 0, 6, 0, 0];

const LETRAS: Record<string, Letra> = {
  '0': [4, O],
  '1': [1.6, [0, 0, 1.6, 0, 1.6, 6]],
  '2': [4, [0, 0, 4, 0, 4, 2.8, 0, 3.6, 0, 6, 4, 6]],
  '3': [4, [0, 0, 4, 0, 4, 6, 0, 6], [1.2, 3, 4, 3]],
  '4': [4, [0.4, 0, 0, 3.6, 4, 3.6], [3.4, 0, 3.4, 6]],
  '5': [4, [4, 0, 0, 0, 0, 2.7, 4, 2.7, 4, 6, 0, 6]],
  '6': [4, [4, 0, 0, 0, 0, 6, 4, 6, 4, 2.9, 0, 2.9]],
  '7': [4, [0, 1.5, 0, 0, 4, 0, 3.2, 6]],
  '8': [4, O, [0, 2.9, 4, 2.9]],
  '9': [4, [4, 3.1, 0, 3.1, 0, 0, 4, 0, 4, 6, 0, 6]],
  A: [4, [0, 6, 0, 2.4, 2, 0, 4, 0, 4, 6], [0, 3.9, 4, 3.9]],
  B: [4, [0, -0.6, 0, 6.6], [0, 0, 3.6, 0, 3.6, 2.9, 0, 2.9], [3, 2.9, 4, 2.9, 4, 6, 0, 6]],
  C: [3.8, [3.8, 0, 0, 0, 0, 6, 3.8, 6]],
  D: [4, [0, -0.6, 0, 6.6], [0, 0, 2.6, 0, 4, 1.5, 4, 4.5, 2.6, 6, 0, 6]],
  E: [3.5, [3.5, 0, 0, 0, 0, 6, 3.5, 6], [0, 2.9, 3, 2.9]],
  F: [3.5, [3.5, 0, 0, 0, 0, 6], [0, 2.9, 3, 2.9]],
  G: [4, [4, 0, 0, 0, 0, 6, 4, 6, 4, 3.2, 2.2, 3.2]],
  H: [4, [0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  I: [0.4, [0.2, 2.1, 0.2, 6], [0.2, -0.4, 0.2, 0.8]],
  J: [3.4, [3.4, 0, 3.4, 6, 0, 6, 0, 4.2]],
  K: [4, [0, 0, 0, 6], [3.8, 0, 0.9, 3, 4, 6]],
  L: [3.3, [0, 0, 0, 6, 3.3, 6]],
  M: [5.2, [0, 6, 0, 0, 2.6, 3.4, 5.2, 0, 5.2, 6]],
  N: [4, [0, 6, 0, 0, 4, 6, 4, 0]],
  O: [4, O],
  P: [4, [0, 6, 0, 0, 4, 0, 4, 3.4, 0, 3.4]],
  Q: [4, O, [2.4, 4.2, 4.4, 6.6]],
  R: [4, [0, 6, 0, 0, 4, 0, 4, 3.2, 0, 3.2], [1.8, 3.2, 4, 6]],
  S: [4, [4, 0, 0, 0, 0, 2.7, 4, 3.3, 4, 6, 0, 6]],
  T: [3.8, [0, 0, 3.8, 0], [1.9, 0, 1.9, 6]],
  U: [4, [0, 0, 0, 6, 4, 6, 4, 0]],
  V: [4, [0, 0, 1.6, 6, 4, 0]],
  W: [5.4, [0, 0, 0.8, 6, 2.7, 2.2, 4.6, 6, 5.4, 0]],
  X: [4, [0, 0, 4, 6], [4, 0, 0, 6]],
  Y: [4, [0, 0, 2, 3.3, 4, 0], [2, 3, 2, 6.6]],
  Z: [4, [0, 0, 4, 0, 0, 6, 4, 6], [1, 3, 3.2, 3]],
  '.': [1.2, [0, 5.4, 1.2, 5.4]],
  ',': [0.4, [0.4, 5.6, 0, 6.8]],
  ':': [1.2, [0, 1.7, 1.2, 1.7], [0, 4.7, 1.2, 4.7]],
  '-': [2.4, [0, 3, 2.4, 3]],
  '+': [2.8, [0, 3, 2.8, 3], [1.4, 1.6, 1.4, 4.4]],
  '/': [2.8, [2.8, 0, 0, 6]],
  '!': [1, [0.5, -0.4, 0.5, 3.8], [0, 5.5, 1, 5.5]],
  '?': [3.8, [0, 1.2, 0, 0, 3.8, 0, 3.8, 2.8, 1.9, 3, 1.9, 4.2], [1.3, 5.6, 2.5, 5.6]],
  '°': [1.4, [0, 0, 1.4, 0, 1.4, 1.4, 0, 1.4, 0, 0]],
  $: [4, [4, 0.6, 0, 0.6, 0, 2.8, 4, 3.2, 4, 5.4, 0, 5.4], [2, -0.4, 2, 6.4]],
  '%': [4, [4, 0, 0, 6], [0, 0.6, 1.1, 0.6], [2.9, 5.4, 4, 5.4]],
  "'": [0, [0, 0, 0, 1.2]],
  '(': [1.4, [1.4, -0.3, 0, 1.4, 0, 4.6, 1.4, 6.3]],
  ')': [1.4, [0, -0.3, 1.4, 1.4, 1.4, 4.6, 0, 6.3]],
  '×': [2.6, [0, 1.8, 2.6, 4.6], [2.6, 1.8, 0, 4.6]],
  '←': [4.4, [4.4, 3, 0, 3], [2, 1, 0, 3, 2, 5]],
  '→': [4.4, [0, 3, 4.4, 3], [2.4, 1, 4.4, 3, 2.4, 5]],
  '↑': [3.6, [1.8, 5.6, 1.8, 0.6], [0, 2.4, 1.8, 0.6, 3.6, 2.4]],
  '↓': [3.6, [1.8, 0.4, 1.8, 5.4], [0, 3.6, 1.8, 5.4, 3.6, 3.6]],
  ' ': [1.6],
};

const ACENTOS: Record<string, Traco> = {
  '\u0301': [1.8, -1.2, 2.9, -2],
  '\u0300': [1.4, -1.3, 2.4, -1.9],
  '\u0302': [1, -1.2, 2, -2, 3, -1.2],
  '\u0303': [0.8, -1.3, 1.7, -1.8, 2.3, -1.3, 3.2, -1.8],
  '\u0327': [2, 6.6, 2.2, 7.2, 1.4, 7.6],
};

const INCLINACAO = 0.17;
const ESPACO = 2;

export interface Estilo {
  /** Altura da letra maiúscula em pixels. */
  altura: number;
  cor?: string;
  /** `cheia`; `vazada`, com um corte claro no meio do traço; `contorno`, borda clara e miolo escuro. */
  tipo?: 'cheia' | 'vazada' | 'contorno';
  /** Espessura do traço em unidades da letra (a altura tem 6). */
  peso?: number;
  /** Cor do halo em volta. */
  brilho?: string;
  /** Sombra dura para baixo e para a direita, como relevo. */
  relevo?: string;
  /** Fio escuro em volta da letra, para ela se ler também sobre neve, espuma e nuvem. */
  fio?: string;
  /** Mancha escura e macia atrás das letras: some no fundo escuro e segura o texto no claro. */
  sombra?: string;
  alinhar?: 'esquerda' | 'centro' | 'direita';
  /**
   * Quantas vezes maior que o normal a letra está neste instante, se ela cresce ou encolhe. A imagem
   * é feita no tamanho normal e esticada: uma por tamanho seriam dezenas, e a letra mudaria aos pulos.
   */
  ampliado?: number;
}

const letrasDe = (texto: string) =>
  [...texto.toUpperCase().normalize('NFD')].reduce<{ letra: Letra; acentos: Traco[] }[]>((lista, c) => {
    const acento = ACENTOS[c];
    if (acento) lista.at(-1)?.acentos.push(acento);
    else lista.push({ letra: LETRAS[c] ?? LETRAS['-']!, acentos: [] });
    return lista;
  }, []);

/** Largura do texto em pixels, sem halo. */
export function larguraDoTexto(texto: string, altura: number): number {
  let x = 0;
  for (const { letra } of letrasDe(texto)) x += letra[0] + ESPACO;
  return ((x - ESPACO) * altura) / 6;
}

function riscar(g: CanvasRenderingContext2D, traco: Traco, x0: number, e: number): void {
  const n = traco.length / 2;
  const px = (i: number) => (x0 + traco[i * 2]! + (6 - traco[i * 2 + 1]!) * INCLINACAO) * e;
  const py = (i: number) => traco[i * 2 + 1]! * e;
  // Quina reta é bem redonda; quina de diagonal, quase viva.
  const dobrar = (a: number, b: number, c: number) => {
    const ux = px(a) - px(b);
    const uy = py(a) - py(b);
    const vx = px(c) - px(b);
    const vy = py(c) - py(b);
    const reta = 1 - Math.min(1, Math.abs((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))) * 1.7);
    g.arcTo(px(b), py(b), px(c), py(c), (0.12 + 0.95 * reta) * e);
  };
  const fechado = n > 2 && traco[0] === traco[n * 2 - 2] && traco[1] === traco[n * 2 - 1];
  if (fechado) {
    g.moveTo((px(0) + px(1)) / 2, (py(0) + py(1)) / 2);
    for (let i = 1; i < n; i++) {
      dobrar(i - 1, i, i === n - 1 ? 1 : i + 1);
    }
    g.closePath();
    return;
  }
  g.moveTo(px(0), py(0));
  for (let i = 1; i < n - 1; i++) dobrar(i - 1, i, i + 1);
  g.lineTo(px(n - 1), py(n - 1));
}

/** Atrás das letras do painel, para elas se lerem sobre fachada branca, nuvem e cristal. Letra grande pede menos. */
export const SOMBRA = 'rgba(8,12,30,.8)';
export const SOMBRA_LEVE = 'rgba(8,12,30,.6)';

const MARGEM = 0.5;
/** Até onde a mancha da sombra se espalha, em alturas de letra. Com menos, ela acabaria cortada em caixa. */
const MARGEM_DA_SOMBRA = 1;
/** Miolo das letras de contorno: some no escuro e segura a letra no claro, como no clipe. */
const MIOLO = 'rgba(26,30,48,.62)';
const guardados = new Map<string, HTMLCanvasElement>();
const LIMITE_GUARDADOS = 500;
let rascunho: HTMLCanvasElement | undefined;
/** Altitude, coordenada, velocidade: mudam a cada quadro. */
const NUMERO = /^[-+\d.,:° ]{2,}$/;

type Pintura = Required<Omit<Estilo, 'alinhar' | 'ampliado'>>;

/** Com `sombra`, só a mancha; sem ela, só as letras. São imagens separadas: a mancha de um algarismo sujaria o vizinho. */
function pintar(texto: string, estilo: Pintura): HTMLCanvasElement {
  const { altura, cor, tipo, peso, brilho, relevo, fio, sombra } = estilo;
  const e = altura / 6;
  const borda = Math.ceil(altura * (sombra ? MARGEM_DA_SOMBRA : MARGEM));
  const folha = (tela = document.createElement('canvas')) => {
    tela.width = Math.ceil(larguraDoTexto(texto, altura) + altura * INCLINACAO + borda * 2);
    tela.height = Math.ceil(altura + borda * 2);
    return { tela, g: tela.getContext('2d')! };
  };
  const tracar = (g: CanvasRenderingContext2D, desvio = 0) => {
    g.translate(borda + desvio, borda + desvio);
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    g.beginPath();
    let x = 0;
    for (const { letra, acentos } of letrasDe(texto)) {
      const [largura, ...tracos] = letra;
      for (const traco of [...tracos, ...acentos]) riscar(g, traco, x, e);
      x += largura + ESPACO;
    }
  };
  if (sombra) {
    const { tela, g } = folha();
    // As letras ficam fora da folha e só a sombra delas cai aqui dentro.
    const fora = tela.width + borda * 2;
    g.translate(-fora, 0);
    tracar(g, e * 0.2);
    g.shadowOffsetX = fora;
    g.strokeStyle = g.shadowColor = sombra;
    g.lineWidth = (peso + 2.2) * e;
    for (const espalha of [0.8, 0.4]) {
      g.shadowBlur = altura * espalha;
      g.stroke();
    }
    return tela;
  }
  const enfeitado = !!(brilho || relevo || fio);
  // O rascunho é um só: jogado fora a cada texto, ele pesa na coleta de lixo do navegador.
  const { tela, g } = folha(enfeitado ? (rascunho ??= document.createElement('canvas')) : undefined);
  tracar(g);
  g.strokeStyle = cor;
  g.lineWidth = peso * e;
  g.stroke();
  if (tipo !== 'cheia') {
    const oco = Math.max(0.8, (tipo === 'contorno' ? peso - 0.62 : peso * 0.34) * e);
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = tipo === 'contorno' ? 1 : 0.55;
    g.lineWidth = oco;
    g.stroke();
    g.globalAlpha = 1;
    if (tipo === 'contorno') {
      g.globalCompositeOperation = 'destination-over';
      g.strokeStyle = MIOLO;
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }
  if (!enfeitado) return tela;

  const { tela: final, g: f } = folha();
  if (fio) {
    f.save();
    // Um pouco para baixo e para a direita: de um lado é contorno, do outro vira sombra.
    tracar(f, e * 0.14);
    f.strokeStyle = fio;
    f.lineWidth = Math.max(2, (peso + 0.62) * e);
    f.stroke();
    f.restore();
  }
  if (relevo) {
    f.shadowColor = relevo;
    f.shadowOffsetX = altura * 0.05;
    f.shadowOffsetY = altura * 0.05;
    f.shadowBlur = altura * 0.03;
    f.drawImage(tela, 0, 0);
    f.shadowOffsetX = f.shadowOffsetY = 0;
  }
  if (brilho) {
    f.shadowColor = brilho;
    f.shadowBlur = altura * 0.32;
    f.drawImage(tela, 0, 0);
    f.shadowBlur = altura * 0.12;
  }
  f.drawImage(tela, 0, 0);
  return final;
}

/** Largura que o texto ocupa na tela, com a inclinação da letra. */
export const larguraInclinada = (texto: string, altura: number): number =>
  larguraDoTexto(texto, altura) + altura * INCLINACAO;

/**
 * Desenha com o topo da letra em `y`. Textos repetidos saem de imagens guardadas, feitas no
 * tamanho real da tela mesmo quando o contexto está escalado. Número é montado com as imagens dos
 * algarismos: uma imagem por valor seriam centenas para o navegador jogar fora, e ele para o jogo
 * por 50 a 90 ms quando faz isso.
 */
export function escrever(g: CanvasRenderingContext2D, texto: string, x: number, y: number, estilo: Estilo): void {
  if (!texto) return;
  if (estilo.sombra) por(g, texto, x, y, estilo, true);
  por(g, texto, x, y, estilo, false);
}

function por(g: CanvasRenderingContext2D, texto: string, x: number, y: number, estilo: Estilo, sombra: boolean): void {
  // Pela altura: na troca de instrumento o quadro só estreita, e medir a largura refaria cada letra em todo quadro.
  const { c, d } = g.getTransform();
  const escala = (Math.hypot(c, d) || 1) / (estilo.ampliado ?? 1);
  // A folga evita que a letra ampliada oscile entre dois tamanhos quando o normal dela cai em meio pixel.
  const pixels = Math.max(4, Math.round(estilo.altura * escala + 1e-6));
  const largura = larguraInclinada(texto, pixels) / escala;
  const recuo = estilo.alinhar === 'direita' ? largura : estilo.alinhar === 'centro' ? largura / 2 : 0;
  // A mancha é a mesma para toda cor e todo enfeite: só o tamanho e o traço contam.
  const completo = sombra ? {
    altura: pixels, cor: '', tipo: 'cheia' as const, peso: estilo.peso ?? 1.25, brilho: '', relevo: '', fio: '', sombra: estilo.sombra!,
  } : {
    altura: pixels,
    cor: estilo.cor ?? '#ffffff',
    tipo: estilo.tipo ?? ('cheia' as const),
    peso: estilo.peso ?? 1.25,
    brilho: estilo.brilho ?? '',
    relevo: estilo.relevo ?? '',
    fio: estilo.fio ?? '',
    sombra: '',
  };
  const borda = Math.ceil(pixels * (sombra ? MARGEM_DA_SOMBRA : MARGEM)) / escala;
  let onde = x - recuo - borda;
  for (const pedaco of NUMERO.test(texto) ? texto : [texto]) {
    const imagem = imagemDe(pedaco, completo);
    g.drawImage(imagem, onde, y - borda, imagem.width / escala, imagem.height / escala);
    onde += (larguraDoTexto(pedaco, pixels) + (ESPACO * pixels) / 6) / escala;
  }
}

function imagemDe(texto: string, estilo: Pintura): HTMLCanvasElement {
  const chave = `${texto}|${Object.values(estilo).join('|')}`;
  let imagem = guardados.get(chave);
  if (!imagem) {
    imagem = pintar(texto, estilo);
    if (guardados.size >= LIMITE_GUARDADOS) guardados.delete(guardados.keys().next().value!);
  } else {
    guardados.delete(chave);
  }
  guardados.set(chave, imagem);
  return imagem;
}

/** Escreve algarismo por algarismo em casas fixas, para o número não tremer ao mudar. */
export function escreverNumero(
  g: CanvasRenderingContext2D,
  texto: string,
  direita: number,
  y: number,
  estilo: Omit<Estilo, 'alinhar'>,
): void {
  const casa = (6 * estilo.altura) / 6;
  // Primeiro a mancha de todos, depois os algarismos.
  for (const sombra of estilo.sombra ? [true, false] : [false]) {
    let x = direita;
    for (const c of [...texto].reverse()) {
      const estreito = c === '.' || c === ':' || c === '°' || c === ' ';
      const passo = estreito ? casa * 0.5 : casa;
      // O 1 é fino: no meio da casa, não abre um buraco antes dele.
      por(g, c, c === '1' ? x - casa * 0.2 : x, y, { ...estilo, alinhar: 'direita' }, sombra);
      x -= passo;
    }
  }
}
