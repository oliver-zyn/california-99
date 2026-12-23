import { Fog, type Mesh, type Object3D, PointLight, Quaternion, Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Lente } from '../../motor/efeitos/lente';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { ruido } from '../../motor/sorteio';
import type { Contexto, Fase } from '../../motor/tipos';
import { GRAVIDADE, nomeDoTruque, pontosDoPouso, type Pouso, Prancha } from '../neve/prancha';
import type { Relevo } from '../neve/relevo';
import { criarPrancha, enterrada, TABUA } from '../neve/tabua';
import { ALTO, alturaSobreOCabo, calcularSalto, cascaEm, chaoDoCabo, DESVIO, eixo, FIM, ladeira, LARGURA, MAR, RAIO, RAMPA, SALTO, type Salto, sortearPercurso, TORRES, xDoCabo, xNoSalto } from './cabo';
import { CarroDaChegada } from './chegada';
import { criarCabos, criarObstaculos, criarPista, criarTorres, FAIXAS, materialDaPonte, SELA } from './estrutura';
import { Faiscas } from './faiscas';
import { Gaivotas } from './gaivotas';
import { MalhaDaPonte } from './instrumento';
import { criarBarcos, criarCosta, criarMar, enevoar, LONGE } from './mar';
import { Filmadora, OLHAR_NO_CABO, type Vista } from './planos';
import { abaixo, DE_CIMA, DO_POUSO, NA_CARRETA, PARA_A_CARRETA, POUSANDO } from './roteiro';
import { BAU, criarCaminhao, Transito } from './transito';
import { Nevoa } from './vento';

type Momento = 'abertura' | 'cabo' | 'tombo' | 'salto' | 'teto';

const LONGITUDE = -122.48;
const LATITUDE = 37.82;
/** À direita e atrás de quem desce: um lado do cabo queima e o outro some, e o salto da torre fica contra a luz. */
const SOL = new Vector3(-0.62, 0.45, -0.58).normalize();
/** Inclinação, em radianos a partir do alto do cabo, em que o equilíbrio acaba. */
const LIMITE = 0.62;
/** A queda até o cabo e a câmera descendo de cima até as costas dele. */
const ABERTURA = 3.4;
/** Quando ele despenca do alto do quadro. */
const QUEDA = 0.6;
/** Metros antes da rajada em que ela é anunciada. */
const AVISO_DO_VENTO = 27;
const AVISO_DA_PLACA = 40;
const DURA_O_VENTO = 1.15;
const VELOCIDADE_DO_CAMINHAO = 24;
const TEMPO_DO_SALTO = 1.5;
const DURA_O_TETO = 3.2;
const NO_CAMINHAO = 1000;
/** Quando a câmera larga o rosto dele pelo conversível. */
const CORTE_DO_TETO = 1.4;

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Descida de prancha pelo cabo da ponte, de torre em torre, até o teto de um caminhão. */
export default function ponte(ctx: Contexto): Fase {
  const { cena, camera, cinema, olhar, entrada, controles, painel, placar, som, personagem, semente, sorteio } = ctx;
  const percurso = sortearPercurso(semente);
  // Da montanha a prancha só usa estas contas: o cabo entra no lugar dela.
  const prancha = new Prancha(chaoDoCabo as unknown as Relevo);
  const tela = new Filmadora(olhar);
  const malha = new MalhaDaPonte();
  const sol = new Sol({ direcao: SOL, sombra: 60, resolucao: 4096, forca: 1.22, cor: '#fff0d8' });
  /** Clareia o corpo quando a câmera olha contra o sol. */
  const rebatedor = new PointLight('#e3e6ff', 0, 8, 1);
  const lente = new Lente(SOL);
  const faiscas = new Faiscas(1000);
  const nevoa = new Nevoa(percurso.rajadas);
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  let ceu: Ceu;
  let mar: ReturnType<typeof criarMar>;
  let transito: Transito;
  let obstaculos: ReturnType<typeof criarObstaculos>;
  let gaivotas: Gaivotas;
  let caminhao: Mesh;
  let tabua: Mesh;
  const conversivel = new CarroDaChegada();
  let sons: Record<'vento' | 'metal' | 'motor', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let protegido = 0;
  let acabou = false;
  /** Lado do corpo no cabo: radianos a partir do alto, positivo para a direita da tela. */
  let a = 0;
  let va = 0;
  let corpo = 0;
  let rumoVisto = 0;
  /** Índice da torre do salto em andamento, ou -1. */
  let torre = -1;
  let salto: Salto | null = null;
  let desdeATorre = 9;
  let pousado = 9;
  /** A cinemática do pouso é uma só. */
  let jaPousou = false;
  /** Radianos de cambalhota que o salto limpo dá sozinho. */
  let pirueta = 0;
  let piruetaLimpa = false;
  /** Meia-volta a mais, em radianos, para o salto de torre acabar com ele olhando para a frente. */
  let acerto = 0;
  let rajada: { lado: number; tempo: number } | null = null;
  let deslize = 0;
  let cabecas = false;
  const licoes = new Set<number>();
  let caminhaoV = 0;
  let caminhaoZ = -Infinity;
  /** Metros à frente do caminhão. */
  let conversivelZ = -30;
  let conversivelV = 0;
  /** Quanto a espuma do mar corre, de 0 a 1. */
  let espuma = 0;
  const queda = { velocidade: new Vector3(), giro: 0, lado: 1 };
  const teto = { s: 0, vs: 0 };
  const normalVista = new Vector3(0, 1, 0);
  // `pes` é o ponto sem a cambalhota: é ele que a câmera segue.
  const antes = { posicao: new Vector3(), giro: new Quaternion(), pes: new Vector3(), a: 0 };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), pes: new Vector3() };
  const visto = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();

  som.receita('braçadeira', (o, s, t, tom) => {
    o.nota(o.envelope(s, t, 0.3, 0.1), t, 940 * tom, 900 * tom, 0.08, 'triangle');
    o.chiado(o.envelope(s, t, 0.25, 0.05), t, 0.05, 'highpass', 2400);
  });
  som.receita('rajada', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 0.9, 2, 0.8), t, 2, 'bandpass', 300 * tom, 1100 * tom, 1.6);
  });
  som.receita('desequilibrio', (o, s, t, tom) => {
    o.nota(o.envelope(s, t, 0.12, 0.09), t, 1320 * tom, 1100 * tom, 0.07, 'square');
  });

  prancha.aoPular = carga => {
    som.tocar('pulo', { volume: 0.5 + carga * 0.5 });
    const n = TORRES.findIndex((t, i) => i > 0 && prancha.posicao.z > t - RAMPA - 3 && prancha.posicao.z < t + 3);
    if (n > 0) saltarTorre(n, true);
  };
  prancha.aoPousar = pousou;

  /** O cabo é uma rampa: a torre joga o jogador por cima dela, com ou sem pulo. */
  function saltarTorre(n: number, limpo: boolean): void {
    const vel = prancha.velocidade;
    salto = calcularSalto(prancha.posicao.z, limpo ? limitar(vel.z, SALTO.devagar, SALTO.depressa) : SALTO.devagar);
    vel.set(0, salto.vy, salto.vz);
    prancha.noAr = true;
    prancha.tempoNoAr = 0;
    torre = n;
    desdeATorre = 0;
    rajada = null;
    piruetaLimpa = limpo;
    if (limpo) {
      som.tocar('zunido', { volume: 0.8, tom: 0.8 });
      camera.empurrar(5);
    }
  }

  /** O instante depois do pouso filmado de frente. */
  const noClose = () => cinema.ativa && momento === 'cabo' && pousado < DO_POUSO.depois;

  /** O fim do salto da segunda torre, de frente: ele acerta o corpo e o equilíbrio sozinho. */
  function filmarPouso(): void {
    jaPousou = true;
    tela.percorrer(POUSANDO, true);
    camera.cortar();
    cinema.comecar({
      duracao: DO_POUSO.antes + DO_POUSO.depois,
      aoAcabar() {
        protegido = Math.max(protegido, 0.4);
        tela.cortar(vista());
        camera.cortar();
      },
    });
  }

  function faiscar(quantas: number, forca: number, lado = 0): void {
    // Nascem atrás da última borda da prancha, esteja ela reta ou atravessada, rentes ao cabo.
    // `agora` ainda é o passo anterior: o quadro seguinte começa a desenhar a prancha dali.
    // Subindo, o cabo ainda empurra a prancha um pouco para trás no pouso.
    const cauda = TABUA.meio * Math.abs(Math.cos(rumoVisto)) + TABUA.meia * Math.abs(Math.sin(rumoVisto)) + 0.2 * Math.max(0, ladeira(agora.posicao.z));
    // No close, de frente, o corpo tapa a cauda: elas sobem mais e se espalham para aparecer em volta dele.
    const close = noClose();
    for (let i = 0; i < quantas * (close ? 3 : 2.6); i++) {
      v.copy(agora.posicao);
      v.x += lado * 0.1 + sorteio.entre(-0.13, 0.13);
      v.z -= cauda + sorteio.entre(0.02, close ? 0.7 : 0.45);
      v.y = cascaEm(v.x, v.z) + 0.015;
      w.copy(prancha.velocidade).multiplyScalar(0.4);
      w.y += (close ? sorteio.entre(0.5, 2.6) : sorteio.entre(0.2, 1.7)) * forca;
      w.x += lado * sorteio.entre(0, 2.4) * forca;
      faiscas.emitir(v, w, 1.7 * forca, 0.4);
    }
  }

  function pousou(p: Pouso): void {
    const forte = limitar(p.impacto / 16, 0, 1);
    const daTorre = torre >= 0;
    torre = -1;
    pirueta = 0;
    if (daTorre) {
      pousado = 0;
      acerto = 0;
      prancha.trocada = false;
    }
    som.tocar('lataria', { volume: 0.15 + forte * 0.5, tom: 1.5 });
    som.tocar('pouso', { volume: 0.2 + forte * 0.6 });
    camera.tremer(0.08 + forte * 0.4);
    entrada.vibrar(0.2 + forte * 0.6, 0.12);
    faiscar(Math.round(8 + forte * 46), 1 + forte * 1.6);
    prancha.velocidade.x = 0;
    prancha.rumo = 0;
    if (momento === 'abertura') return;
    if (p.tombo && !cinema.ativa) return cair(sorteio.chance(0.5) ? 1 : -1);
    // Pouso torto ou de giro empurra para um lado; o de torre, nem isso.
    if (p.torto) va += (sorteio.chance(0.5) ? 1 : -1) * 0.75;
    else if (!daTorre) va += sorteio.entre(-0.22, 0.22);
    const pontos = pontosDoPouso(p) + (daTorre ? 500 : 0);
    if (!pontos) return;
    placar.somar(pontos);
    painel.bonus(`${daTorre ? 'TOWER ' : ''}${daTorre && nomeDoTruque(p) === 'AIR' ? '' : `${nomeDoTruque(p)} `}+${pontos}`);
    som.tocar('bonus');
  }

  function cair(lado: number): void {
    momento = 'tombo';
    tempo = 0;
    rajada = null;
    torre = -1;
    pirueta = 0;
    pousado = 9;
    queda.lado = lado;
    queda.giro = 0;
    queda.velocidade.copy(prancha.velocidade).multiplyScalar(0.62);
    queda.velocidade.y = Math.max(queda.velocidade.y * 0.4, -3) + 3.2;
    queda.velocidade.x = -lado * 4.6;
    som.tocar('batida', { volume: 0.6 });
    som.tocar('zunido', { volume: 0.8, tom: 0.6 });
    camera.tremer(0.45);
    entrada.vibrar(1, 0.3);
    ctx.congelar(0.05);
    if (!placar.ferir(0.13)) acabou = true;
  }

  /** Encosta a prancha no cabo, ou na braçadeira que passa por baixo, sem deixar o aço atravessar a tábua. */
  function assentarPrancha(raiz: Object3D): void {
    if (momento === 'tombo' || momento === 'teto') return;
    const falta = enterrada(tabua, p => -alturaSobreOCabo(p));
    v.set(0, 1, -ladeira(raiz.position.z)).normalize();
    raiz.position.addScaledVector(v, limitar(falta + 0.006, 0, 0.45));
  }

  function recomecar(): void {
    const caiu = prancha.posicao.z;
    // Nunca volta para antes de uma torre já saltada nem para cima de um obstáculo.
    const passada = TORRES.filter(t => t < prancha.posicao.z - 4).at(-1) ?? 0;
    // Volta um pouco; com um obstáculo logo adiante, volta menos, para depois dele, ou mais, para antes.
    const livre = (onde: number) => percurso.obstaculos.every(o => o.z < onde - 1 || o.z > onde + 27);
    let z = [14, 11, 8, 5, 2].map(m => caiu - m).find(livre) ?? caiu - 17;
    while (!livre(z) && z > passada + 60) z -= 3;
    z = Math.max(z, passada + (passada ? 60 : 20));
    prancha.por(xDoCabo(z), z, 0, 15);
    a = va = corpo = 0;
    rumoVisto = 0;
    momento = 'cabo';
    tempo = 0;
    protegido = 2.4;
    // Reaparece ao lado dele, com a faixa aberta de novo.
    caminhao.visible = false;
    prancha.normal.copy(chaoDoCabo.normal(0, z, normalVista));
    posar(1);
    guardar();
    guardar();
    olhar.zerar();
    tela.cortar(vista());
    camera.cortar();
  }

  function guardar(): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.pes.copy(agora.pes);
    antes.a = a;
  }

  function posar(dt: number): void {
    const { noAr } = prancha;
    if (noAr) normalVista.lerp(CIMA, 1 - Math.exp(-1.4 * dt)).normalize();
    else normalVista.lerp(prancha.normal, 1 - Math.exp(-18 * dt)).normalize();
    // Freando, a prancha atravessa o cabo; andando, ela procura o equilíbrio com o bico.
    if (torre >= 0 && salto) {
      const impar = (Math.round(prancha.giro / Math.PI) + (prancha.trocada ? 1 : 0)) % 2;
      acerto = aproximar(acerto, salto.segundos - desdeATorre < 0.75 && impar ? Math.PI : 0, 7, dt);
    }
    const alvo = prancha.giro + acerto + (prancha.trocada ? Math.PI : 0) + prancha.freando * 1.1 + (noAr ? 0 : limitar(-va * 0.5 - a * 0.35, -0.5, 0.5));
    rumoVisto += giroCurto(rumoVisto, alvo) * (noAr ? 1 : 1 - Math.exp(-12 * dt));
    corpo = aproximar(corpo, noAr ? 0 : a + va * 0.12, 14, dt);

    agora.posicao.copy(prancha.posicao);
    // Em volta do cabo, a partir do alto dele.
    agora.posicao.addScaledVector(noAr ? CIMA : prancha.normal, (Math.cos(a) - 1) * RAIO);
    agora.posicao.x -= Math.sin(a) * RAIO;
    agora.pes.copy(agora.posicao);
    agora.giro.setFromUnitVectors(CIMA, normalVista);
    q.setFromAxisAngle(FRENTE, corpo * 1.1);
    agora.giro.multiply(q);
    const mortal = prancha.mortal + pirueta;
    q.setFromAxisAngle(ESQUERDA, mortal - prancha.freando * 0.1);
    agora.giro.multiply(q);
    q.setFromAxisAngle(CIMA, rumoVisto);
    agora.giro.multiply(q);
    if (mortal) {
      // O mortal gira em volta da cintura, não dos pés.
      v.set(0, 0.85, 0).applyQuaternion(agora.giro);
      agora.posicao.y += 0.85;
      agora.posicao.sub(v);
    }
  }

  function animar(): void {
    if (momento === 'tombo') return personagem.misturar({ queda_livre: 0.6, prancha_ar: 0.4 }, 0.12);
    if (torre >= 0 && piruetaLimpa && !prancha.giro) {
      // A cambalhota do salto limpo: encolhe, pega na prancha e abre para pousar.
      const pega = degrau(0.25, 0.6, desdeATorre) * (1 - degrau(1.7, 2.1, desdeATorre));
      const abre = degrau(1.7, 2.3, desdeATorre) * (1 - degrau(2.7, 3.1, desdeATorre));
      return personagem.misturar({ prancha_pegada: pega + 0.01, prancha_ar: abre + 0.01, prancha_agachar: Math.max(0.01, 1 - pega - abre) }, 0.2);
    }
    // De frente para a lente ele abre os braços.
    if (noClose() && pousado > 0.25) return personagem.misturar({ prancha_base: 0.45, prancha_agachar: 0.2, prancha_ar: 0.35 }, 0.4);
    if (momento === 'salto') return personagem.misturar({ prancha_ar: 0.6, prancha_agachar: 0.4 }, 0.15);
    if (momento === 'teto') {
      const baixo = limitar(1 - tempo * 1.6, 0, 1);
      return personagem.misturar({ prancha_base: 1.01 - baixo, prancha_agachar: baixo + 0.01 }, 0.1);
    }
    if (prancha.pegando) return personagem.misturar({ prancha_pegada: 1 }, 0.14);
    if (prancha.noAr && prancha.tempoNoAr > 0.08) return personagem.misturar({ prancha_ar: 1 }, 0.16);
    const encolhe = entrada.segurando('especial') || entrada.mover.y > 0.3 ? 0.7 : 0;
    const agacha = limitar(Math.max(prancha.carga, encolhe, -prancha.pernas.valor * 2.4), 0, 1);
    const curva = corpo * (prancha.trocada ? -1 : 1);
    const vira = limitar(Math.abs(curva) * 1.9, 0, 1) * (1 - agacha * 0.6);
    personagem.misturar(
      {
        prancha_base: Math.max(0.02, 1 - vira - agacha),
        // O corpo compensa para o lado contrário do tombo.
        prancha_esquerda: curva > 0 ? vira : 0,
        prancha_direita: curva < 0 ? vira : 0,
        prancha_agachar: agacha,
      },
      0.09,
    );
  }

  function pegarEstrelas(): void {
    for (const e of estrelas) {
      if (!e.visible) continue;
      v.copy(prancha.posicao).setY(prancha.posicao.y + 0.9);
      if (v.distanceToSquared(e.position) > (torre >= 0 ? 3.4 : 1.7) ** 2) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  /** Embalo do cabo: sobe sem morrer e desce sem disparar. */
  function embalar(dt: number): void {
    const vel = prancha.velocidade;
    const s = ladeira(prancha.posicao.z);
    const seno = s / Math.hypot(1, s);
    const freia = prancha.freando > 0.4;
    const ajuda = (s > 0 ? GRAVIDADE * seno + (freia ? 0 : 3.1) : freia ? 0 : 1.6) * dt;
    const rapidez = Math.max(9, vel.length() + ajuda);
    vel.set(0, seno, Math.sqrt(1 - seno * seno)).multiplyScalar(rapidez);
  }

  function equilibrar(dt: number): void {
    const longe = Math.abs(a);
    const rapidez = prancha.rapidez;
    // No meio o cabo segura sozinho; passando de um tanto, o peso puxa cada vez mais.
    const puxa = degrau(0.05, 0.2, longe) * (1.5 + limitar((rapidez - 18) / 14, 0, 1) * 0.7) - 1.1 * (1 - degrau(0.05, 0.2, longe));
    let forca = a * puxa + entrada.mover.x * 4.6;
    // Na cinemática ele se segura sozinho.
    if (cinema.ativa) forca = -a * 8;
    else if (protegido <= 0) forca += ruido(tempo * 1.1, 3.3, semente) * 0.85;
    if (rajada) {
      rajada.tempo += dt;
      const t = rajada.tempo;
      if (t > 0) forca += rajada.lado * 3.1 * degrau(0, 0.25, t) * (1 - degrau(DURA_O_VENTO - 0.3, DURA_O_VENTO, t));
      if (t > DURA_O_VENTO) rajada = null;
    }
    va += (forca - va * 2.1) * dt;
    if (protegido > 1.2) va *= Math.exp(-6 * dt);
    a += va * dt;
    if (longe < 0.36) deslize = 0;
    else if ((deslize -= dt) <= 0) {
      deslize = 0.24 - 0.12 * degrau(0.36, LIMITE, longe);
      som.tocar('desequilibrio', { volume: 0.5 + longe });
      entrada.vibrar(0.35 + longe * 0.5, 0.08);
    }
    if (longe > LIMITE) cair(Math.sign(a));
  }

  function baterNoObstaculo(tranco: number): void {
    va += (sorteio.chance(0.5) ? 1 : -1) * tranco;
    prancha.velocidade.multiplyScalar(0.72);
    som.tocar('lataria', { volume: 0.8, tom: 1.1 });
    camera.tremer(0.5);
    entrada.vibrar(0.9, 0.2);
    ctx.congelar(0.05);
    faiscar(40, 2.2);
    protegido = Math.max(protegido, 0.5);
    if (!placar.ferir(0.07)) acabou = true;
  }

  function passoDoCabo(dt: number): void {
    protegido -= dt;
    const p = prancha.posicao;
    const zAntes = p.z;
    const noChao = !prancha.noAr;
    const c = { x: 0, y: 0, pular: entrada.segurando('pular'), pegada: entrada.segurando('acao'), encolher: entrada.segurando('especial') };
    if (noChao) Object.assign(c, { y: entrada.mover.y, pegada: false });
    else Object.assign(c, { x: entrada.mover.x, y: tempo > 0.6 ? entrada.mover.y : 0 });
    prancha.passo(dt, c);
    if (momento !== 'cabo') return;
    prancha.velocidade.x = 0;
    p.x = torre >= 0 && salto ? xNoSalto(salto, p.z) : xDoCabo(p.z);
    prancha.rumo = 0;
    if (torre >= 0) {
      desdeATorre += dt;
      if (piruetaLimpa && salto) pirueta = TAU * degrau(0.3, Math.min(2.15, salto.segundos - 0.2), desdeATorre);
    }
    pegarEstrelas();

    if (prancha.noAr) {
      a = aproximar(a, 0, 2.5, dt);
      va = aproximar(va, 0, 4, dt);
    } else {
      if (noChao) embalar(dt);
      equilibrar(dt);
      if (momento !== 'cabo') return;
      const { rapidez, freando } = prancha;
      const raspa = 1.6 + degrau(0.2, 0.5, Math.abs(a)) * 5 + freando * 5 + (pousado < 0.7 ? 4 : 0);
      const quantas = raspa * limitar(rapidez / 24, 0.3, 1.2);
      faiscar(Math.floor(quantas + sorteio.valor()), 0.7 + Math.abs(a) + freando * 0.5, -Math.sign(a) * Math.min(1, Math.abs(a) * 3));
      if (Math.floor(p.z / 12.5) !== Math.floor(zAntes / 12.5)) som.tocar('braçadeira', { volume: 0.35, tom: 0.8 + rapidez / 80 });
      if (!cinema.ativa && Math.floor(tempo * 3) !== Math.floor((tempo - dt) * 3)) placar.somar(Math.round(rapidez / 2.4));
    }

    const cruzou = (z: number) => zAntes < z && p.z >= z;
    const acima = p.y - chaoDoCabo.altura(0, p.z);
    for (const o of percurso.obstaculos) {
      if (!cruzou(o.z)) continue;
      // Da placa só se livra quem se inclina para o lado aberto.
      if (o.tipo === 'placa' && a * o.lado < -DESVIO) placar.somar(100);
      else if (acima < o.altura && protegido <= 0) baterNoObstaculo(o.tipo === 'lampada' ? 1.15 : 1.35);
      else if (prancha.noAr) placar.somar(100);
    }
    TORRES.forEach((t, n) => {
      if (n && cruzou(t - SELA.meia - 1) && torre !== n) {
        if (acima < SELA.altura && protegido <= 0) {
          baterNoObstaculo(0);
          va = 0;
        }
        saltarTorre(n, false);
      }
      if (n && cruzou(t - 48)) painel.aviso('JUMP!', 1.7);
    });
    for (const r of percurso.rajadas) {
      if (!cruzou(r.z - AVISO_DO_VENTO)) continue;
      rajada = { lado: r.lado, tempo: -AVISO_DO_VENTO / Math.max(prancha.rapidez, 12) };
      if (!placaPerto()) ensinar(-r.lado);
      som.tocar('rajada', { volume: 0.9 });
    }
    const placa = placaPerto();
    if (placa) ensinar(-placa.lado);
    if (torre === 2 && !jaPousou && salto && salto.segundos - desdeATorre < DO_POUSO.antes) filmarPouso();
    gaivotas.espantar(p.z);
    if (p.z > TORRES[3] + 40) chamarCaminhao(dt);
    if (p.z > FIM - 20) saltar();
  }

  const placaPerto = () =>
    percurso.obstaculos.find(o => o.tipo === 'placa' && o.z > prancha.posicao.z && o.z < prancha.posicao.z + AVISO_DA_PLACA);

  /** O texto só aparece nas primeiras vezes; depois bastam a placa, a névoa e as setas do nível. */
  function ensinar(lado: number): void {
    if (licoes.has(lado)) return;
    licoes.add(lado);
    painel.aviso(lado < 0 ? 'LEAN LEFT!' : 'LEAN RIGHT!', 1.5);
  }

  /** O caminhão da chegada acompanha o jogador lá embaixo até a hora do salto. */
  function chamarCaminhao(dt: number): void {
    const z = prancha.posicao.z + 2;
    if (!caminhao.visible) {
      caminhao.visible = true;
      caminhaoZ = z;
      transito.abrirVaga(0, z - 90, z + 40);
    }
    caminhaoV = Math.max(8, prancha.velocidade.z + (z - caminhaoZ) * 1.5);
    caminhaoZ += caminhaoV * dt;
  }

  function saltar(): void {
    momento = 'salto';
    tempo = 0;
    rajada = null;
    caminhaoV = VELOCIDADE_DO_CAMINHAO;
    transito.abrirVaga(1, prancha.posicao.z - 90, prancha.posicao.z + 130);
    transito.abrirVaga(2, prancha.posicao.z - 60, prancha.posicao.z + 130, true);
    tela.percorrer(PARA_A_CARRETA);
    cinema.comecar({
      duracao: TEMPO_DO_SALTO + DURA_O_TETO,
      aoAcabar() {
        if (momento === 'salto') placar.somar(NO_CAMINHAO);
        placar.devolverTempo(20);
        ctx.concluir();
      },
    });
    const T = TEMPO_DO_SALTO;
    teto.s = -1.4;
    const p = prancha.posicao;
    v.set(FAIXAS[0], BAU.topo, caminhaoZ + caminhaoV * T + teto.s).sub(p).divideScalar(T);
    prancha.velocidade.set(v.x, v.y + (GRAVIDADE * T) / 2, v.z);
    som.tocar('pulo');
    som.tocar('zunido', { volume: 0.8, tom: 0.7 });
    camera.empurrar(5);
  }

  function passoDoSalto(dt: number): void {
    caminhaoZ += caminhaoV * dt;
    const vel = prancha.velocidade;
    prancha.posicao.addScaledVector(vel, dt);
    prancha.posicao.y -= (GRAVIDADE * dt * dt) / 2;
    vel.y -= GRAVIDADE * dt;
    a = corpo = 0;
    normalVista.lerp(CIMA, 1 - Math.exp(-4 * dt)).normalize();
    agora.posicao.copy(prancha.posicao);
    agora.pes.copy(prancha.posicao);
    // Uma volta até o teto, ou meia se ele vinha de costas.
    const saida = prancha.trocada ? Math.PI : 0;
    const giro = saida + (TAU - saida) * degrau(0.1, TEMPO_DO_SALTO - 0.15, tempo);
    agora.giro.setFromUnitVectors(CIMA, normalVista).multiply(q.setFromAxisAngle(CIMA, giro));
    if (tempo < TEMPO_DO_SALTO) return;
    momento = 'teto';
    tempo = 0;
    teto.vs = 2.4;
    conversivel.visible = true;
    tela.percorrer(NA_CARRETA, true);
    som.tocar('lataria');
    camera.tremer(0.6);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.06);
    // Pulada no ar, a cena já deu os pontos.
    if (!cinema.ativa) return;
    placar.somar(NO_CAMINHAO);
    painel.bonus(`TRUCK +${NO_CAMINHAO}`);
  }

  function passoDoTeto(dt: number): void {
    caminhaoZ += caminhaoV * dt;
    // Vem depressa por trás, passa ao lado e sai da sombra do baú.
    const alvo = 17 - 34 * Math.exp(-tempo * 0.62);
    conversivelV = caminhaoV + (alvo - conversivelZ) / dt;
    conversivelZ = alvo;
    teto.vs *= Math.exp(-2.2 * dt);
    teto.s += teto.vs * dt;
    prancha.posicao.set(FAIXAS[0], BAU.topo + 0.03, caminhaoZ + teto.s);
    agora.posicao.copy(prancha.posicao);
    agora.pes.copy(prancha.posicao);
    agora.giro.setFromAxisAngle(CIMA, 0.45 * degrau(0, 0.5, tempo));
    if (!cabecas && tempo > 1.9) {
      cabecas = true;
      painel.cabecas(personagem.id);
    }
  }

  function passoDoTombo(dt: number): void {
    const vel = queda.velocidade;
    vel.y -= GRAVIDADE * dt;
    prancha.posicao.z += vel.z * dt * 0.15;
    agora.posicao.addScaledVector(vel, dt);
    agora.pes.copy(agora.posicao);
    queda.giro += dt * 5.2;
    caminhaoZ += caminhaoV * dt;
    q.setFromAxisAngle(FRENTE, queda.lado * queda.giro);
    agora.giro.copy(q).multiply(q.setFromAxisAngle(ESQUERDA, queda.giro * 0.35));
    if (tempo > 1.25) {
      if (acabou) ctx.falhar();
      else recomecar();
    }
  }

  function linhas(): void {
    const altitude = Math.max(0, (agora.posicao.y - MAR) * 3.28);
    painel.linhas([
      [String(Math.round(altitude)).padStart(5, '0'), 'ALTITUDE'],
      ['16980', 'MAX'],
      ['67°', 'TEMP'],
      ['44°', 'WIND CHL'],
    ]);
  }

  /** De trás, perto: o cabo sai do canto de baixo e a torre fica no fundo. No outro cabo, a pista troca de lado. */
  function vista(): Vista {
    const { rapidez, noAr, tempoNoAr, posicao } = prancha;
    const v01 = limitar((rapidez - 14) / 16, 0, 1);
    const s = limitar(ladeira(posicao.z), -0.6, 0.6);
    const ar = noAr ? degrau(0.1, 0.6, tempoNoAr) : 0;
    const lado = xDoCabo(posicao.z) ? -1 : 1;
    return {
      volta: lado * (-0.1 + 0.14 * Math.sin(posicao.z / 70)),
      distancia: 2.6 + v01 * 0.35 + ar * 0.6,
      altura: 1.45 - s * 1.35 + ar * 0.25,
      mira: 1.02 - abaixo(s) * 0.1,
      desvio: lado > 0 ? 0.62 : 0.3,
      campo: 58 + v01 * 8,
      rola: -a * 0.16,
    };
  }

  /** O aço embaixo de um ponto: o alto da torre, com a sela, ou o cabo. */
  function acoEm(x: number, z: number): number {
    const lado = Math.min(Math.abs(x), Math.abs(x - LARGURA));
    const torre = TORRES.find(t => Math.abs(z - t) < SELA.meia + 1);
    if (torre !== undefined && lado < 2.4) return eixo(torre) + RAIO + SELA.altura;
    return lado < 1 ? cascaEm(x, z) : -Infinity;
  }

  /** Acabou a abertura. Pulada, ele já está no cabo e a câmera corta para as costas. */
  function largar(pulou: boolean): void {
    if (prancha.noAr) {
      prancha.por(0, prancha.posicao.z, 0, 14);
      posar(1);
      guardar();
    }
    momento = 'cabo';
    tempo = 0;
    protegido = 2;
    painel.aviso('GO!');
    painel.cabecas(null);
    tela.largar();
    if (!pulou) return;
    tela.cortar(vista());
    camera.cortar();
  }

  function filmar(alfa: number, dt: number): void {
    const relogioDoPlano = noDesenho(tempo, alfa);
    if (momento === 'abertura') {
      // O horizonte vazio; ele cai de cima do quadro para o cabo.
      const { z } = visto;
      const k = degrau(0, 1.25, relogioDoPlano);
      v.set(-0.9, eixo(z - 4) + 3.3 + (1 - k) * 2.2, z - 3.9);
      w.set(2.6, eixo(z + 6) + 1.2 + (1 - k) * 8, z + 6);
      camera.mirar({ posicao: v, olhar: w, campo: 60, taxa: Infinity }, dt);
      return;
    }
    if (momento === 'tombo') {
      // A câmera fica no cabo e olha a queda.
      v.set(xDoCabo(prancha.posicao.z) - queda.lado * 1.6, Math.max(visto.y + 3.4, eixo(prancha.posicao.z) + 1.4), prancha.posicao.z - 3.2);
      camera.mirar({ posicao: v, olhar: visto, campo: 62, taxa: 5, taxaOlhar: 12 }, dt);
      return;
    }
    if (momento === 'teto' && relogioDoPlano > CORTE_DO_TETO) {
      // Ao lado da cabine: o conversível passa rente e segue na luz, para a frente.
      const k = degrau(CORTE_DO_TETO, DURA_O_TETO, relogioDoPlano);
      const c = conversivel.position;
      v.set(FAIXAS[0] + 1.85, 1.75 + 0.5 * k, caminhao.position.z + 4.4 + k);
      w.set(c.x - 0.2, c.y + 0.85, c.z + 0.4);
      camera.mirar({ posicao: v, olhar: w, campo: 58, taxa: Infinity }, dt);
      return;
    }
    const treme = degrau(0.34, LIMITE, Math.abs(a)) * 0.05 + limitar((prancha.rapidez - 24) / 12, 0, 1) * 0.03;
    if (!prancha.noAr && momento === 'cabo') camera.tremer(treme * dt * 14);
    tela.filmar(camera, visto, vista(), prancha.velocidade.y * 0.5, acoEm, dt);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      const aco = materialDaPonte();
      cena.add(criarCabos(), criarTorres(aco));
      await pausa(0.3);
      obstaculos = criarObstaculos(percurso.obstaculos);
      cena.add(criarPista(aco), obstaculos);
      await pausa(0.55);
      mar = criarMar(SOL);
      cena.add(mar, criarCosta(), criarBarcos(semente));
      await pausa(0.8);
      ceu = criarCeu({ topo: '#90aefa', horizonte: LONGE, sombraDaNuvem: '#95a8f2', nuvem: '#c3d0fc', cobertura: 0.46, sol: SOL, corDoSol: '#e6d2b4', repeticao: 2 });
      // Vira o céu até o sol ficar num trecho limpo: nuvem na frente dele estoura em mancha.
      ceu.material.uniforms['deslocar']!.value = 0.3;
      ceu.material.uniforms['forcaDoSol']!.value = 0.38;
      transito = new Transito(semente);
      gaivotas = new Gaivotas(percurso.gaivotas);
      caminhao = criarCaminhao();
      await conversivel.montar(personagem.id);
      caminhao.visible = conversivel.visible = false;
      cena.add(ceu, transito, gaivotas, caminhao, conversivel);
      cena.add(sol, sol.target, luzAmbiente('#8088c4', 0.26), rebatedor, faiscas, nevoa, lente);
      cena.fog = new Fog(LONGE, 120, 2900);
      enevoar(cena);
      for (const lugar of percurso.estrelas) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.y, lugar.z);
        estrelas.push(e);
        cena.add(e);
      }
      (personagem.osso('encaixe_pes') ?? personagem.raiz).add((tabua = criarPrancha()));
      cena.add(personagem.raiz);
      sons = { vento: som.continuo('vento'), metal: som.continuo('neve'), motor: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      prancha.por(0, 26, 0, 14);
      // Chega caindo do céu: em 1,5 s está no cabo.
      prancha.noAr = true;
      prancha.velocidade.set(0, 0, 13);
      prancha.posicao.y += ctx.quieto ? 4 : 7.5;
      posar(1);
      guardar();
      guardar();
      visto.copy(agora.posicao);
      momento = ctx.quieto ? 'cabo' : 'abertura';
      if (momento === 'cabo') tela.cortar(vista());
      painel.localizar(LONGITUDE, LATITUDE, malha);
      olhar.limites = OLHAR_NO_CABO;
      if (!ctx.quieto) {
        painel.cabecas(personagem.id);
        cinema.comecar({ duracao: ABERTURA, aoAcabar: largar });
      }
      malha.camera = camera.three;
      personagem.misturar({ prancha_ar: 1 }, 0);
    },

    passo(dt) {
      guardar();
      tempo += dt;
      controles.modo(momento !== 'cabo' || cinema.ativa ? null : torre >= 0 && prancha.noAr ? 'no ar' : 'no cabo');
      pousado += dt;
      if (momento === 'abertura') {
        // O salto só começa quando a câmera já mostrou o mar.
        if (tempo > QUEDA) {
          prancha.passo(dt, { x: 0, y: 0, pular: false, pegada: false, encolher: false });
          prancha.posicao.x = 0;
        }
        if (!prancha.noAr) {
          // A câmera desce sem corte até as costas dele.
          momento = 'cabo';
          tempo = 0;
          tela.percorrer(DE_CIMA, true);
        }
      } else if (momento === 'cabo') passoDoCabo(dt);
      else if (momento === 'salto') passoDoSalto(dt);
      else if (momento === 'teto') passoDoTeto(dt);
      else passoDoTombo(dt);

      if (momento === 'abertura' || momento === 'cabo') posar(dt);
      if (acabou && momento !== 'tombo') ctx.falhar();
      animar();
      linhas();
      for (const e of estrelas) e.rotation.y += dt * 2.6;

      const { rapidez, noAr, freando } = prancha;
      const v01 = limitar(rapidez / 32, 0, 1);
      const noVento = rajada ? degrau(-0.8, 0.2, rajada.tempo) : 0;
      const solto = momento === 'tombo' || momento === 'salto';
      sons.vento.ajustar(0.1 + v01 ** 1.6 * 0.35 + noVento * 0.35 + (solto || noAr ? 0.2 : 0), 0.75 + v01 * 0.6 + noVento * 0.25);
      sons.metal.ajustar(noAr || momento !== 'cabo' ? 0 : v01 * 0.2 + freando * 0.3 + Math.abs(a) * 0.35, 0.55 + v01 * 0.5);
      sons.motor.ajustar(momento === 'teto' ? 0.35 : 0.06 + 0.1 * degrau(40, 8, agora.posicao.y), 0.9);

      const grau = ((prancha.giro + corpo) * 180) / Math.PI;
      malha.angulo = (((180 - grau) % 360) + 360) % 360;
      malha.velocidade = momento === 'teto' ? caminhaoV * 2.24 : rapidez * 2.24;
      malha.nivel = limitar((agora.posicao.y - MAR) / (ALTO - MAR + 8), 0.02, 0.98);
      malha.tombo = momento === 'cabo' ? a / LIMITE : 0;
      // A placa manda: resistir ao vento bem na frente dela poria o corpo no lado tapado.
      malha.incline = momento === 'cabo' ? ((-(placaPerto()?.lado ?? rajada?.lado ?? 0) || 0) as -1 | 0 | 1) : 0;
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      // Acabou de voltar de um tombo: pisca enquanto está protegido.
      raiz.visible = !(momento === 'cabo' && placar.vida < 1 && protegido > 0.6 && Math.floor(protegido * 12) % 3 === 2);
      // Até a queda começar, ele não fica pendurado no alto do quadro.
      if (momento === 'abertura' && tempo < QUEDA) raiz.visible = false;
      visto.lerpVectors(antes.pes, agora.pes, alfa);
      personagem.atualizar(dt);
      // Perto de cair, os braços rodam para achar o equilíbrio.
      const aperto = momento === 'cabo' && !prancha.noAr ? degrau(0.2, LIMITE, Math.abs(misturar(antes.a, a, alfa))) : 0;
      if (aperto > 0) {
        const t = noDesenho(tempo, alfa) * 13;
        personagem.girarOsso('braco_E', FRENTE, aperto * (0.5 + 0.7 * Math.sin(t)));
        personagem.girarOsso('braco_E', ESQUERDA, aperto * 0.8 * Math.cos(t));
        personagem.girarOsso('braco_D', FRENTE, -aperto * (0.5 + 0.7 * Math.sin(t + 1.9)));
        personagem.girarOsso('braco_D', ESQUERDA, aperto * 0.8 * Math.cos(t + 1.9));
      }
      assentarPrancha(raiz);
      // E levanta o rosto, que a aba do chapéu esconderia.
      const olha = noClose() ? degrau(0.1, 0.5, pousado) : 0;
      if (olha > 0) personagem.girarOsso('pescoco', ESQUERDA, -0.4 * olha);
      const resto = (1 - alfa) / 60;
      caminhao.position.set(FAIXAS[0], 0, caminhaoZ - caminhaoV * resto);
      conversivel.position.set(FAIXAS[1], 0.02, caminhaoZ + conversivelZ - conversivelV * resto);
      conversivel.atualizar(conversivelV, dt);
      transito.atualizar(dt, caminhao.visible ? caminhaoV : undefined);
      gaivotas.atualizar(dt);
      faiscas.atualizar(dt);
      nevoa.atualizar(dt);
      filmar(alfa, dt);
      const c = camera.three.position;
      percurso.obstaculos.forEach(({ tipo, z }, i) => {
        // A placa que ele acabou de passar sumiria atravessando a lente.
        if (tipo === 'placa') obstaculos.children[i]!.visible = !(visto.z > z + 0.2 && z > c.z && z - c.z < 2.5);
      });
      const contraOSol = degrau(0.1, 0.8, camera.three.getWorldDirection(v).setY(0).normalize().dot(w.copy(SOL).setY(0).normalize()));
      rebatedor.position.copy(c);
      rebatedor.position.y += 0.6;
      rebatedor.intensity = (7 + (noClose() ? 4 * degrau(0, 0.5, pousado) : 0)) * contraOSol;
      const passa = momento === 'teto' ? noDesenho(tempo, alfa) - CORTE_DO_TETO : -1;
      if (passa > 0) {
        // O conversível passa na sombra do baú: a luz entra na cabine por cima, até ele sair para o sol.
        const { x, y, z } = conversivel.position;
        rebatedor.position.set(x - (c.x - x) * 0.25, y + 2.6, z + 0.5);
        rebatedor.intensity = 6 * (1 - degrau(0.4, 1, passa));
      }
      mar.position.set(c.x, MAR, c.z);
      const agua = mar.material.uniforms;
      agua['tempo']!.value += dt;
      espuma = aproximar(espuma, noClose() ? 1 : 0, 5, dt);
      agua['riscos']!.value = espuma;
      agua['corrida']!.value = (agua['corrida']!.value + espuma * dt * 130) % 14_000;
      ceu.material.uniforms['deslocar']!.value += dt * 0.0008;
      v.set(visto.x + 2, visto.y - 1, visto.z + 14);
      sol.seguir(v);
      lente.atualizar(camera.three, 0.6, dt);
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
    },

    piloto() {
      if (momento !== 'cabo' || cinema.ativa) return {};
      const p = prancha.posicao;
      if (prancha.noAr) {
        const gira = prancha.tempoAteOChao() > 0.8 && torre >= 0;
        return { x: gira ? 1 : 0, acao: gira && prancha.tempoNoAr > 0.3 };
      }
      const vento = rajada && rajada.tempo > 0 ? -rajada.lado * 0.62 : 0;
      const placa = percurso.obstaculos.find(o => o.tipo === 'placa' && o.z > p.z && o.z < p.z + 24);
      const x = limitar(-((a + (placa?.lado ?? 0) * 0.24) * 3.4 + va * 1.6) + vento, -1, 1);
      const solta = prancha.rapidez * 0.24;
      const alvos = [...percurso.obstaculos.filter(o => o.tipo !== 'placa').map(o => o.z), ...TORRES.slice(1).map(t => t - 5)];
      const falta = Math.min(...alvos.filter(z => z > p.z).map(z => z - p.z), Infinity);
      return { x, pular: falta > solta && falta < solta + 12 };
    },
  };
}
