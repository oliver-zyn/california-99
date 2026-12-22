import { CALIFORNIA, COMECO_DA_COSTA } from '../california';
import { limitar } from '../contas';
import { acharFase, FASES, miniaturaDe, TOTAL_DE_FASES } from '../fases';
import { escrever } from '../painel/fonte';

/** Posição do mapa inclinado no quadro de 1440 × 1080. */
const noQuadro = ([x, y]: readonly [number, number]): [number, number] => [
  (163 + x * (203 - 97 * y)) * 3.172,
  (40 + 252 * Math.max(0, (1 - y) / 2) ** 1.25) * 3.172,
];
const ESPESSURA: [number, number] = [-14, 34];

let fundo: { chave: string; imagem: HTMLCanvasElement } | null = null;

/** Azul com favos de mel e a Califórnia de vidro, atrás do carregamento e do NEXT GAME?. */
function pintarFundo(l: number, a: number): HTMLCanvasElement {
  const imagem = document.createElement('canvas');
  imagem.width = l;
  imagem.height = a;
  const g = imagem.getContext('2d')!;
  const u = a / 1080;
  const luz = g.createRadialGradient(l / 2, a * 0.47, 0, l / 2, a * 0.47, a * 0.8);
  luz.addColorStop(0, '#5450cc');
  luz.addColorStop(0.55, '#3b39ab');
  luz.addColorStop(1, '#2c2c8c');
  g.fillStyle = luz;
  g.fillRect(0, 0, l, a);

  g.strokeStyle = 'rgba(20,20,90,.2)';
  g.lineWidth = 2 * u;
  g.beginPath();
  const r = 26 * u;
  for (let j = 0; j * r * 1.5 < a + r; j++) {
    for (let i = 0; i * r * 1.732 < l + r * 2; i++) {
      const cx = i * r * 1.732 + (j % 2) * r * 0.866;
      const cy = j * r * 1.5;
      for (let k = 0; k < 3; k++) {
        const ang = Math.PI / 2 + (k * Math.PI) / 3;
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    }
  }
  g.stroke();

  g.save();
  g.translate(l / 2 - 720 * u, 0);
  g.scale(u, u);
  const topo = CALIFORNIA.map(noQuadro);
  const contorno = (dx = 0, dy = 0) => {
    g.beginPath();
    topo.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
    g.closePath();
  };
  g.fillStyle = 'rgba(16,16,80,.4)';
  contorno(...ESPESSURA);
  g.fill();
  contorno();
  const vidro = g.createLinearGradient(300, 100, 1000, 900);
  vidro.addColorStop(0, 'rgba(150,146,240,.34)');
  vidro.addColorStop(0.5, 'rgba(120,116,235,.42)');
  vidro.addColorStop(1, 'rgba(90,88,200,.2)');
  g.fillStyle = vidro;
  g.fill();

  // Falésia: a costa ganha espessura, riscada na vertical.
  const [ex, ey] = ESPESSURA;
  for (let i = COMECO_DA_COSTA; i < topo.length; i++) {
    const [x1, y1] = topo[i]!;
    const [x2, y2] = topo[(i + 1) % topo.length]!;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.lineTo(x2 + ex, y2 + ey);
    g.lineTo(x1 + ex, y1 + ey);
    g.closePath();
    g.fillStyle = `rgba(28,28,110,${0.35 + (i % 3) * 0.14})`;
    g.fill();
    const riscos = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 13));
    g.beginPath();
    for (let k = 0; k <= riscos; k++) {
      const x = x1 + ((x2 - x1) * k) / riscos;
      const y = y1 + ((y2 - y1) * k) / riscos;
      g.moveTo(x, y);
      g.lineTo(x + ex, y + ey);
    }
    g.strokeStyle = 'rgba(205,205,255,.32)';
    g.lineWidth = 1.6;
    g.stroke();
  }
  g.shadowColor = 'rgba(225,225,255,.95)';
  g.shadowBlur = 26 * u;
  g.strokeStyle = 'rgba(228,228,255,.72)';
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  contorno();
  g.stroke();
  contorno(ex, ey);
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(205,205,255,.4)';
  g.stroke();
  g.restore();
  return imagem;
}

function comecar(g: CanvasRenderingContext2D): void {
  const { width: l, height: a } = g.canvas;
  const chave = `${l}x${a}`;
  if (fundo?.chave !== chave) fundo = { chave, imagem: pintarFundo(l, a) };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(fundo.imagem, 0, 0);
  const u = a / 1080;
  g.setTransform(u, 0, 0, u, l / 2 - 720 * u, 0);
  g.lineJoin = 'round';
}

function linhasDeLuz(g: CanvasRenderingContext2D, desenhar: () => void, cor = '#f3f3ff', brilho = 'rgba(200,205,255,.9)') {
  g.save();
  g.strokeStyle = cor;
  g.shadowColor = brilho;
  g.shadowBlur = 16;
  g.lineWidth = 5;
  g.beginPath();
  desenhar();
  g.stroke();
  g.restore();
}

const imagens = new Map<string, HTMLImageElement>();

/** Baixa as miniaturas das fases para a árvore. */
export async function carregarMiniaturas(): Promise<void> {
  await Promise.all(
    FASES.map(async ({ id }) => {
      const endereco = miniaturaDe(id);
      if (!endereco || imagens.has(id)) return;
      const imagem = new Image();
      imagem.src = endereco;
      await imagem.decode().then(
        () => imagens.set(id, imagem),
        () => undefined,
      );
    }),
  );
}

const TITULO = { altura: 58, cor: '#f1f1ff', tipo: 'vazada', brilho: 'rgba(190,195,255,.8)', peso: 1.45 } as const;

/** NOW LOADING com a barra e a árvore de fases. `parte` de 0 a 1. */
export function desenharCarregando(g: CanvasRenderingContext2D, parte: number, destaque?: string): void {
  comecar(g);
  escrever(g, 'NOW LOADING', 122, 291, TITULO);
  const [bx, by, bl, ba] = [90, 374, 1258, 64];
  g.fillStyle = 'rgba(214,214,246,.84)';
  g.save();
  g.beginPath();
  g.roundRect(bx, by, bl, ba, 14);
  g.clip();
  g.fillRect(bx, by, bl * limitar(parte, 0, 1), ba);
  g.restore();
  linhasDeLuz(g, () => g.roundRect(bx, by, bl, ba, 14));

  const lado = 92;
  const primeiro = bx + lado / 2 + 2;
  const passo = (bl - lado - 4) / (TOTAL_DE_FASES - 1);
  const barra = 508;
  linhasDeLuz(g, () => {
    g.moveTo(720, by + ba);
    g.lineTo(720, barra);
    g.moveTo(primeiro, barra);
    g.lineTo(primeiro + passo * (TOTAL_DE_FASES - 1), barra);
    for (let i = 0; i < TOTAL_DE_FASES; i++) {
      const x = primeiro + passo * i;
      g.moveTo(x, barra);
      g.lineTo(x, i % 2 ? 560 : 614);
    }
  });
  for (let i = 0; i < TOTAL_DE_FASES; i++) {
    const x = primeiro + passo * i - lado / 2;
    const y = i % 2 ? 560 : 614;
    const ficha = FASES.find(f => !f.oculta && f.ordem === i + 1);
    const pronta = ficha && parte >= (i + 0.6) / TOTAL_DE_FASES;
    g.fillStyle = 'rgba(84,80,200,.55)';
    g.beginPath();
    g.roundRect(x, y, lado, lado, 11);
    g.fill();
    const imagem = pronta ? imagens.get(ficha.id) : undefined;
    if (imagem) {
      g.save();
      g.clip();
      g.drawImage(imagem, x, y, lado, lado);
      g.restore();
    }
    const aceso = pronta && (ficha.id === destaque || (!destaque && parte < (i + 1.6) / TOTAL_DE_FASES));
    linhasDeLuz(
      g,
      () => g.roundRect(x, y, lado, lado, 11),
      aceso ? '#e6f58a' : undefined,
      aceso ? 'rgba(215,240,90,.95)' : undefined,
    );
  }
  const nome = destaque ? acharFase(destaque)?.nome : undefined;
  if (nome) {
    escrever(g, nome, 1346, 300, { ...TITULO, altura: 40, alinhar: 'direita' });
  }
}

export const SIM = { x: 440, y: 624, lado: 172 };
export const NAO = { x: 838, y: 624, lado: 172 };

export function desenharProxima(g: CanvasRenderingContext2D, sim: boolean, pergunta = 'NEXT GAME?'): void {
  comecar(g);
  g.fillStyle = 'rgba(70,68,190,.35)';
  g.beginPath();
  g.roundRect(330, 386, 780, 98, 18);
  g.fill();
  linhasDeLuz(g, () => g.roundRect(330, 386, 780, 98, 18));
  escrever(g, pergunta, 720, 400, { ...TITULO, altura: 68, alinhar: 'centro' });
  linhasDeLuz(g, () => {
    g.moveTo(720, 484);
    g.lineTo(720, 574);
    g.moveTo(SIM.x + 86, 624);
    g.lineTo(SIM.x + 86, 574);
    g.lineTo(NAO.x + 86, 574);
    g.lineTo(NAO.x + 86, 624);
  });
  for (const [caixa, texto, ligado] of [[SIM, 'YES', sim], [NAO, 'NO', !sim]] as const) {
    const { x, y, lado } = caixa;
    g.fillStyle = ligado ? 'rgba(170,190,90,.5)' : 'rgba(70,68,190,.35)';
    g.beginPath();
    g.roundRect(x, y, lado, lado, 16);
    g.fill();
    linhasDeLuz(
      g,
      () => g.roundRect(x, y, lado, lado, 16),
      ligado ? '#f0f8b4' : undefined,
      ligado ? 'rgba(210,240,90,1)' : undefined,
    );
    escrever(g, texto, x + lado / 2, y + 56, { ...TITULO, altura: 58, alinhar: 'centro' });
  }
}
