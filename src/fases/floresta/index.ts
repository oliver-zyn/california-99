import { Quaternion, Vector3 } from 'three';
import { TAU, aproximar, degrau, limitar, misturar } from '../../motor/contas';
import { manterMirado } from '../../motor/enquadrar';
import { noDesenho } from '../../motor/laco';
import { OLHAR_A_PE } from '../../motor/olhar';
import { criarEstrela } from '../../motor/estrela';
import type { Contato } from '../../motor/painel/instrumentos';
import type { Comandos } from '../../motor/entrada';
import type { Contexto, Fase } from '../../motor/tipos';
import { Andarilho, type ComandosAPe } from './andar';
import { Cacador } from './cacador';
import { type Livre, Perseguidora, sairDoTronco } from './camera';
import { CAIXA, type Batida, Carrinho } from './carrinho';
import { Cenario } from './cenario';
import { Escalada, TOPO, VOLTA, raioDaGigante } from './escalada';
import { fecharDedos, giroDoPunho, segurar } from './gente';
import { Turma } from './lenhadores';
import { BOCA, CACADOR, CERCO, EMBARQUE, LONGE, MORRO, Mapa, RAIO_DA_CLAREIRA, URSO, ehMuro, ehTora } from './mapa';
import { foraDoTunel } from './mina';
import { OLHAR_NA_ARVORE, OLHAR_NA_MINA, VISTA } from './planos';
import { Agarra, Poses } from './poses';
import { RadarDaMata } from './radar';
import { ensinarSons, ouvir } from './sons';
import { direitaDe, giroNoTrilho } from './trilho';
import { Urso } from './urso';

type Momento = 'abertura' | 'mata' | 'embarque' | 'mina' | 'capotou' | 'voo' | 'cerco' | 'escalada' | 'topo';
/** Os da ficha. Nos outros momentos o jogador só assiste. */
const MODOS: Partial<Record<Momento, string>> = { mata: 'a pé', mina: 'carrinho', cerco: 'cerco', escalada: 'escalada' };

const LONGITUDE = -118.77;
const LATITUDE = 36.57;
const ABERTURA = 3.8;
const EMBARCAR = 0.62;
const CAPOTAR = 1.35;
/** Joelhos de quem vai em pé no carrinho, em metros. */
const EM_PE = 0.13;
/** Pés de quem vai no carrinho, no comprimento dele. */
const PES = 0.45;
/** Dedos em volta da borda do carrinho e da ponta da árvore. */
const NA_BORDA = [44, 54, 12, 0] as const;
const NO_MASTRO = [34, 58, 14, 22] as const;
const VOO = 1.35;
/** Do meio da roda até o tronco, por cima dos lenhadores. */
const SALTO = 0.85;
/** A cinemática do meio: o salto e os primeiros metros no tronco. */
const FUGA = 2.7;
const NO_TOPO = 5.4;
const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Sequoias, urso, caçador, carrinho na mina, cabana, lenhadores e a subida até a copa. */
export default function floresta(ctx: Contexto): Fase {
  const { cena, camera, cinema, entrada, controles, olhar, painel, placar, som, personagem, semente, sorteio } = ctx;
  const mapa = new Mapa(semente);
  const { trilho } = mapa;
  const andar = new Andarilho(mapa, personagem);
  const urso = new Urso(mapa);
  const cacador = new Cacador(mapa);
  const carrinho = new Carrinho(trilho);
  const turma = new Turma(mapa, sorteio);
  const escalada = new Escalada(mapa, sorteio);
  const tela = new Perseguidora();
  tela.olhar = olhar;
  const radar = new RadarDaMata();
  const cenario = new Cenario(mapa, personagem, escalada);
  const poses = new Poses(personagem);
  const agarra = new Agarra(poses, personagem, new Vector3(mapa.gigante.x, mapa.altura(mapa.gigante.x, mapa.gigante.z), mapa.gigante.z));
  const vivos = { urso, turma, escalada, carrinho, cacador };
  const estrelas = mapa.estrelas.map(lugar => {
    const e = criarEstrela();
    e.position.copy(lugar);
    return e;
  });
  let sons: ReturnType<typeof ouvir>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let parado = 0;
  let acabou = false;
  let premiado = false;
  let segunda = false;
  let avisos = 0;
  let cumprimentou = false;
  let pisca = 0;
  /** Segundos de voadora que faltam. */
  let chute = 0;
  const antes = { posicao: new Vector3(), giro: new Quaternion(), carro: new Vector3(), giroDoCarro: new Quaternion(), agacha: 0, abaixado: 0, pende: 0 };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), carro: new Vector3(), giroDoCarro: new Quaternion(), agacha: 0, abaixado: 0, pende: 0 };
  const de = new Vector3();
  const visto = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const q = new Quaternion();

  const chao = (x: number, z: number) => mapa.altura(x, z);

  /** Tronco entre a câmera e o jogador: até onde dá para recuar. */
  const livre: Livre = (a, b) => {
    let perto = 1;
    for (let i = 1; i <= 8; i++) {
      const [x, z] = [misturar(a.x, b.x, i / 8), misturar(a.z, b.z, i / 8)];
      for (const c of mapa.perto(x, z)) {
        if (ehTora(c) || ehMuro(c) || c.topo < 1.5) continue;
        if (Math.hypot(x - c.x, z - c.z) < c.raio * 1.12 + 0.3) return Math.min(perto, (i - 1) / 8);
      }
    }
    return perto;
  };

  /** O corpo para rente à casca: a câmera colada nele ainda pode cair dentro dela. */
  const livrar = (p: Vector3): void => {
    for (const c of mapa.perto(p.x, p.z)) if (!ehTora(c) && !ehMuro(c) && c.topo >= 1.5) sairDoTronco(p, c.x, c.z, c.raio * 1.12 + 0.1);
  };

  /** Parede e escoras da mina. Na boca, a encosta dos dois lados. */
  const livreNaMina: Livre = (a, b) => {
    const { s } = carrinho;
    for (let i = 1; i <= 8; i++) {
      const p = passagem.lerpVectors(a, b, i / 8);
      // O túnel começa quatro metros antes do paredão.
      const fora = p.z < BOCA - 4
        ? Math.abs(mapa.desvio(p.x, p.z)) - 3.2
        : Math.min(...(s > trilho.bifurca - 6 && s < trilho.junta + 6 ? [1, -1] as const : [carrinho.ramo]).map(ramo => foraDoTunel(trilho, ramo, p, s, true)));
      if (fora > -0.35) return (i - 1) / 8;
    }
    return 1;
  };
  const passagem = new Vector3();

  andar.aoPular = () => som.tocar('pulo', { volume: 0.45 });
  andar.aoRolar = () => som.tocar('folhas', { volume: 0.7 });
  andar.aoPousar = forca => {
    som.tocar('folhas', { volume: 0.4 + forca * 0.5 });
    if (andar.estado === 'solto' && forca > 0.8) camera.tremer(0.15);
    cenario.levantarFolhas(andar.posicao, 6 + forca * 10);
  };
  andar.aoTropecar = () => {
    som.tocar('batida', { volume: 0.45, tom: 1.4 });
    camera.tremer(0.25);
    entrada.vibrar(0.4, 0.12);
  };

  function machucar(quanto: number, tremor: number): void {
    som.tocar('batida', { volume: 0.9 });
    camera.tremer(tremor);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.07);
    if (!placar.ferir(quanto)) acabou = true;
  }

  urso.aoMudar = estado => {
    if (estado === 'erguendo') {
      som.tocar('rugido');
      camera.tremer(0.35);
      if (avisos === 0) painel.aviso('BEAR!');
      avisos++;
    } else if (estado === 'avisando') som.tocar('rosnado');
    else if (estado === 'bote') som.tocar('zunido', { volume: 0.6, tom: 0.6 });
  };
  urso.aoAcertar = (dx, dz) => {
    andar.derrubar(dx, dz, 7);
    machucar(0.24, 0.7);
  };
  cacador.aoMudar = estado => {
    if (estado === 'saindo') som.tocar('folhas', { volume: 0.9 });
    else if (estado === 'mirando') {
      som.tocar('mover', { volume: 0.9, tom: 0.7 });
      painel.aviso('JUMP KICK!', 1.2);
    } else if (estado === 'voando') {
      chute = 0.5;
      som.tocar('batida', { volume: 1, tom: 0.9 });
      camera.tremer(0.45);
      entrada.vibrar(0.8, 0.2);
      ctx.congelar(0.1);
      placar.somar(300);
      painel.bonus('KICK +300');
    }
  };
  cacador.aoAtirar = (acertou, dx, dz) => {
    cenario.disparar();
    som.tocar('tiro');
    camera.tremer(0.4);
    if (!acertou) return;
    andar.derrubar(dx, dz, 5);
    machucar(0.18, 0.6);
  };
  turma.aoFechar = () => machucar(0.16, 0.6);
  turma.aoAvisar = () => som.tocar('acelera');
  turma.aoAcertar = (dx, dz) => {
    andar.derrubar(dx, dz, 6);
    turma.recuar();
    machucar(0.2, 0.6);
  };

  carrinho.aoSaltar = hop => som.tocar(hop ? 'pulo' : 'zunido', { volume: 0.7, tom: hop ? 0.7 : 0.8 });
  carrinho.aoPousar = forca => {
    som.tocar('lataria', { volume: 0.35 + forca * 0.6, tom: 0.8 });
    camera.tremer(0.15 + forca * 0.35);
    entrada.vibrar(0.3 + forca * 0.6, 0.15);
    cenario.faiscar(agora.carro, carrinho.ponto.rumo, 10 + forca * 26);
    if (forca > 0.75) {
      placar.somar(150);
      painel.bonus('JUMP +150');
    }
  };
  carrinho.aoBater = batida => bateu(batida);

  function bateu(batida: Batida): void {
    if (batida === 'viga') {
      // A viga acerta a cabeça, mas o carrinho segue.
      machucar(0.12, 0.6);
      carrinho.velocidade *= 0.75;
      return;
    }
    if (batida === 'pedra' && carrinho.velocidade < 12) {
      machucar(0.08, 0.5);
      carrinho.velocidade *= 0.6;
      return;
    }
    machucar(0.17, 0.85);
    som.tocar('lataria');
    ir('capotou');
    de.copy(agora.carro);
    cenario.faiscar(agora.carro, carrinho.ponto.rumo, 40);
  }

  function ir(novo: Momento): void {
    momento = novo;
    tempo = 0;
  }

  /** Passagens rápidas em que ninguém comanda e o relógio espera. Nas cinemáticas quem o segura é o motor. */
  const semComando = () => momento === 'embarque' || momento === 'capotou' || momento === 'voo';

  /** O que a câmera da mina lê do carrinho. */
  const doCarrinho = () => {
    const { s, velocidade, tombo, ponto: { curva, subida } } = carrinho;
    return { s, velocidade, tombo, curva, subida };
  };
  let carrinhoAntes: ReturnType<typeof doCarrinho>;
  function carrinhoNoDesenho(alfa: number): ReturnType<typeof doCarrinho> {
    const c = doCarrinho();
    for (const k of Object.keys(c) as (keyof typeof c)[]) c[k] = misturar(carrinhoAntes[k], c[k], alfa);
    return c;
  }

  function guardar(): void {
    carrinhoAntes = doCarrinho();
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.carro.copy(agora.carro);
    antes.giroDoCarro.copy(agora.giroDoCarro);
    antes.agacha = agora.agacha;
    antes.abaixado = agora.abaixado;
    antes.pende = agora.pende;
  }

  // ---------------------------------------------------------------- a pé

  /** Direção do controle no mundo: para cima é sempre para o fundo da tela. */
  function comandosAPe(): ComandosAPe {
    const { x, y } = entrada.mover;
    const r = rumoDaTela();
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    return {
      x: seno * y - cosseno * x,
      z: cosseno * y + seno * x,
      pular: entrada.apertou('pular'),
      rolar: entrada.apertou('acao') || entrada.apertou('especial'),
    };
  }

  /** A trilha manda na câmera; na clareira, a árvore gigante. */
  function rumoDaTela(): number {
    const { x, z } = andar.posicao;
    if (segunda && z > mapa.saida.z + LONGE.clareira - RAIO_DA_CLAREIRA) {
      const { gigante } = mapa;
      return limitar(Math.atan2(gigante.x - x, Math.max(2, gigante.z - z)), -1, 1);
    }
    return mapa.rumo(z + 3);
  }

  function posarAPe(): void {
    agora.posicao.copy(andar.posicao);
    agora.giro.setFromAxisAngle(CIMA, andar.rumo);
    if (andar.estado === 'solto') agora.giro.multiply(q.setFromAxisAngle(FRENTE, -andar.inclina));
  }

  function passoNaMata(dt: number): void {
    const p = andar.posicao;
    andar.ritmo = segunda && Math.abs(p.z - mapa.moradora.z) < 6 ? 0.8 : 1;
    if (!segunda && urso.estado === 'erguendo' && avisos === 1) andar.ritmo = 0.25;
    andar.passo(dt, comandosAPe());
    if (!segunda) cacador.passo(dt, andar);
    posarAPe();
    pegarEstrelas(p, 1);
    parado = andar.rapidez < 0.4 ? parado + dt : 0;
    if (!segunda) {
      urso.passo(dt, andar);
      if (p.z > CACADOR.gatilho - 5 && urso.estado !== 'pastando' && urso.estado !== 'desistiu') urso.mudar('desistiu');
      if (p.z > EMBARQUE - 2.3 && andar.firme && !andar.noAr) embarcar();
      return;
    }
    turma.passo(dt, andar);
    if (!cumprimentou && Math.hypot(p.x - mapa.moradora.x, p.z - mapa.moradora.z) < 4.5) {
      cumprimentou = true;
      cenario.acenar();
      placar.curar(0.35);
      placar.somar(200);
      placar.devolverTempo(15);
      som.tocar('bonus');
      painel.bonus('LUNCH +200');
    }
    if (andar.firme && !andar.noAr && p.z > mapa.gigante.z - CERCO) cercar();
  }

  /** A roda se fecha em volta dele: a única saída é para cima. */
  function cercar(): void {
    ir('cerco');
    andar.estado = 'solto';
    const x = limitar(andar.posicao.x, mapa.gigante.x - 2.4, mapa.gigante.x + 2.4);
    turma.cercar(x, andar.posicao.z);
    som.tocar('acelera');
  }

  function passoDoCerco(dt: number): void {
    const { x, z } = comandosAPe();
    andar.ritmo = 0.4;
    andar.passo(dt, { x, z, pular: false, rolar: false });
    turma.passo(dt, andar);
    const { roda } = turma;
    if (roda) {
      const [dx, dz] = [andar.posicao.x - roda.x, andar.posicao.z - roda.z];
      const d = Math.hypot(dx, dz);
      const cabe = Math.max(0.3, roda.raio - 2.1);
      if (d > cabe) {
        const k = (d - Math.min(d - cabe, 4 * dt)) / d;
        andar.posicao.x = roda.x + dx * k;
        andar.posicao.z = roda.z + dz * k;
      }
    }
    posarAPe();
    if (Math.floor((tempo - 0.7) / 2.4) > Math.floor((tempo - dt - 0.7) / 2.4)) painel.aviso('JUMP!', 1.4);
    if (tempo > 0.6 && !acabou && (entrada.apertou('pular') || entrada.apertou('acao'))) agarrar();
  }

  function embarcar(): void {
    ir('embarque');
    if (urso.estado !== 'desistiu') urso.mudar('desistiu');
    de.copy(andar.posicao);
    personagem.tocar('pular', { transicao: 0.08 });
    som.tocar('pulo');
  }

  function passoDoEmbarque(dt: number): void {
    urso.passo(dt, andar);
    cacador.passo(dt, andar);
    const t = limitar(tempo / EMBARCAR, 0, 1);
    assento(v);
    agora.posicao.lerpVectors(de, v, t);
    agora.posicao.y += Math.sin(t * Math.PI) * 1.25;
    agora.giro.slerp(q.setFromAxisAngle(CIMA, carrinho.ponto.rumo), 1 - Math.exp(-10 * dt));
    if (t < 1) return;
    ir('mina');
    olhar.limites = OLHAR_NA_MINA;
    carrinho.velocidade = 4;
    carrinho.balanco.velocidade = -2.6;
    som.tocar('lataria', { volume: 0.6, tom: 0.85 });
    camera.tremer(0.25);
    painel.aviso('HOLD ON!');
  }

  // ---------------------------------------------------------------- na mina

  /** Onde os pés ficam dentro do carrinho. */
  function assento(saida: Vector3): Vector3 {
    return saida.set(0, CAIXA.piso, PES).applyQuaternion(agora.giroDoCarro).add(agora.carro);
  }

  /** O trilho se inclina para dentro da curva. */
  const deitaNaCurva = () => -limitar(carrinho.ponto.curva * 15, -0.44, 0.44);

  function porCarrinho(): void {
    const { ponto, altura, tombo, balanco } = carrinho;
    // O tombo soma por cima da curva, na roda de fora.
    giroNoTrilho(ponto.rumo, ponto.subida, deitaNaCurva() + tombo, agora.giroDoCarro);
    direitaDe(ponto.rumo, v);
    const roda = Math.sign(tombo) * CAIXA.bitola * 0.5;
    agora.carro.copy(ponto.posicao).addScaledVector(v, roda * (1 - Math.cos(tombo)));
    agora.carro.y += altura + Math.abs(Math.sin(tombo)) * CAIXA.bitola * 0.5 + balanco.valor * 0.35;
  }

  function passoNaMina(dt: number): void {
    const { x, y } = entrada.mover;
    carrinho.passo(dt, {
      x,
      y,
      pular: entrada.apertou('pular'),
      abaixar: entrada.segurando('especial') || entrada.segurando('acao') || y < -0.5,
    });
    if (momento !== 'mina') return;
    porCarrinho();
    posarNoCarrinho();
    pegarEstrelas(v.copy(agora.posicao), 1);
    for (let n = carrinho.colher(); n > 0; n--) placar.somar(100);
    const { proximo } = carrinho;
    if (proximo && proximo.falta < 26 && proximo.falta > 24.5) {
      painel.aviso({ viga: 'DUCK!', pedra: 'JUMP!', vao: 'HOLD ON!' }[proximo.tipo], 1);
      som.tocar('mover', { volume: 0.8 });
    }
    const falta = trilho.bifurca - carrinho.s;
    if (falta < 40 && falta + carrinho.velocidade * dt >= 40) painel.aviso('LEFT OR RIGHT?', 1.8);
    if (carrinho.risco > 0.45 && sorteio.chance(0.7)) cenario.faiscar(agora.carro, carrinho.ponto.rumo, 2);
    if (carrinho.s > trilho.fim - 0.5) voar();
  }

  function posarNoCarrinho(): void {
    assento(agora.posicao);
    // Vai com o carrinho: reto dentro da caixa torta, uma das mãos não alcançaria a borda.
    giroNoTrilho(carrinho.ponto.rumo, carrinho.ponto.subida * 0.6, carrinho.pende * 0.02 * (1 - carrinho.abaixado) + deitaNaCurva() + carrinho.tombo, agora.giro);
    personagem.misturar({ parado: 1 }, 0.1);
  }

  /** Quanto os joelhos dobram, em metros. Muda aos poucos ao entrar e ao sair do carrinho: o corpo nunca salta. */
  function agachar(dt: number): void {
    agora.abaixado = carrinho.abaixado;
    agora.pende = carrinho.pende;
    if (momento === 'mina') agora.agacha = EM_PE + 0.38 * carrinho.abaixado + 0.05 * Math.abs(carrinho.pende);
    else if (momento === 'embarque') agora.agacha = EM_PE * limitar(tempo / EMBARCAR, 0, 1);
    else agora.agacha = aproximar(agora.agacha, 0, 10, dt);
  }

  /** Em pé, joelhos dobrados e uma mão em cada borda do lado; agachado, some atrás da madeira. */
  function posarNaBorda(carro: Vector3, giro: Quaternion, alfa: number): void {
    const { raiz } = personagem;
    const abaixado = misturar(antes.abaixado, agora.abaixado, alfa);
    poses.girar('coluna', ESQUERDA, 0.2 + 0.45 * abaixado);
    poses.girar('coluna', FRENTE, misturar(antes.pende, agora.pende, alfa) * 0.1 * (1 - abaixado));
    poses.girar('pescoco', ESQUERDA, -0.16 - 0.3 * abaixado);
    raiz.updateWorldMatrix(true, true);
    for (const [lado, sinal] of [['E', 1], ['D', -1]] as const) {
      const pe = new Vector3(sinal * 0.19, CAIXA.piso + 0.1, PES - 0.02 + sinal * 0.1).applyQuaternion(giro).add(carro);
      poses.perna(lado, pe, new Vector3(sinal * 0.3, 0.1, 1).applyQuaternion(giro), 0);
      poses.braco(lado);
      // Agachado, os ombros vão à frente e abaixo da borda: as mãos escorregam junto e a seguram por dentro.
      const lugar = new Vector3(sinal * (CAIXA.largura / 2 + CAIXA.abre - 0.05 * abaixado), CAIXA.piso + CAIXA.altura + 0.045 - 0.05 * abaixado, PES + 0.1 + 0.26 * abaixado);
      const punho = giroDoPunho({ lugar, polegar: new Vector3(0, 0.1, 1), dedos: new Vector3(sinal, -0.35, 0.15) });
      const polo = new Vector3(sinal * 0.5, 0.1, -1).applyQuaternion(giro);
      segurar(personagem, lado, lugar.applyQuaternion(giro).add(carro), giro.clone().multiply(punho), polo);
      fecharDedos(personagem, lado, NA_BORDA);
    }
  }

  const corpo = trilho.em(0, 1);

  function passoDaCapotagem(): void {
    const t = tempo;
    // Sai do trilho rodando, raspa na parede e a poeira cobre a volta. Segue a curva: reto, sairia do túnel.
    const anda = carrinho.velocidade * 0.42 * (1 - Math.exp(-2.4 * t));
    const lado = Math.sign(carrinho.tombo || 1);
    const noVao = trilho.noVao(carrinho.s);
    const ponto = trilho.em(carrinho.s + anda, carrinho.ramo);
    direitaDe(ponto.rumo, w);
    agora.carro.copy(ponto.posicao).addScaledVector(w, lado * Math.min(0.75, t * 1.6));
    agora.carro.y = (noVao ? de.y : ponto.posicao.y + (de.y - carrinho.ponto.posicao.y) * Math.exp(-4 * t)) + Math.max(0, 2.6 * t - 5 * t * t) + Math.min(0, -(noVao ? 5 * t * t : 0));
    giroNoTrilho(ponto.rumo + lado * -t * 0.5, ponto.subida, carrinho.tombo + lado * 1.5 * (1 - Math.exp(-3.5 * t)), agora.giroDoCarro);
    trilho.em(carrinho.s + 1 + anda * 1.35, carrinho.ramo, corpo);
    direitaDe(corpo.rumo, w);
    agora.posicao.copy(corpo.posicao).addScaledVector(w, lado * Math.min(0.5, t)).setY(Math.max(agora.carro.y, noVao ? -Infinity : corpo.posicao.y));
    agora.posicao.y += 0.3 * (1 - degrau(0.4, 0.62, t)) + Math.max(0, 2.2 * t - 3 * t * t);
    const voa = 1 - degrau(0.4, 0.62, t);
    agora.giro.setFromAxisAngle(CIMA, corpo.rumo).multiply(q.setFromAxisAngle(ESQUERDA, Math.min(1.1, t * 4) * voa));
    personagem.misturar({ queda_livre: voa + 0.001, caido: 1.001 - voa }, 0.1);
    if (sorteio.chance(0.5)) cenario.faiscar(agora.carro, ponto.rumo, 2);
    if (t < CAPOTAR) return;
    if (acabou) return ctx.falhar();
    carrinho.por(carrinho.volta(), 9);
    ir('mina');
    pisca = 1.4;
    porCarrinho();
    posarNoCarrinho();
    agachar(0);
    guardar();
    guardar();
    olhar.zerar();
    tela.cortar(agora.posicao, trilho.em(carrinho.s + 7, carrinho.ramo).rumo, VISTA.mina);
    camera.cortar();
  }

  /** O trilho acaba num batente: o carrinho empina e joga o jogador na mata. */
  function voar(): void {
    ir('voo');
    segunda = true;
    de.copy(agora.posicao);
    cenario.empinar(agora.carro, carrinho.ponto.rumo);
    som.tocar('lataria', { tom: 0.7 });
    som.tocar('zunido', { volume: 0.8 });
    camera.tremer(0.8);
    entrada.vibrar(1, 0.3);
    ctx.congelar(0.08);
    personagem.tocar('queda_livre', { transicao: 0.15 });
    placar.somar(500);
    painel.bonus('RIDE +500');
  }

  function passoDoVoo(): void {
    const t = limitar(tempo / VOO, 0, 1);
    const z = mapa.saida.z + LONGE.queda;
    const x = mapa.centro(z);
    agora.posicao.set(misturar(de.x, x, t), misturar(de.y, chao(x, z), t) + Math.sin(t * Math.PI) * 2.5, misturar(de.z, z, t));
    agora.giro.setFromAxisAngle(CIMA, mapa.rumo(z)).multiply(q.setFromAxisAngle(ESQUERDA, Math.sin(t * Math.PI) * 0.35));
    if (t < 1) return;
    andar.por(x, z, mapa.rumo(z), 5.5);
    andar.protegido = 1;
    ir('mata');
    olhar.limites = OLHAR_A_PE;
    personagem.tocar('cair_no_chao', { transicao: 0.08, velocidade: 1.4 });
    som.tocar('pouso');
    camera.tremer(0.35);
    cenario.levantarFolhas(andar.posicao, 26);
  }

  // ---------------------------------------------------------------- na árvore

  function agarrar(): void {
    ir('escalada');
    escalada.agarrar(andar.posicao);
    de.copy(andar.posicao);
    turma.rodear();
    personagem.tocar('pular', { transicao: 0.08 });
    som.tocar('pulo');
    placar.somar(300);
    painel.bonus('ESCAPE +300');
    camera.cortar();
    cinema.comecar({ duracao: FUGA, aoAcabar: subir });
  }

  /** O jogador assume no alto do tronco, também quando pulou a cena no meio do salto. */
  function subir(pulou: boolean): void {
    escalada.assumir();
    if (pulou) {
      tempo = Math.max(tempo, SALTO);
      personagem.tocar('escalar', { transicao: 0 });
    }
    agora.giro.setFromAxisAngle(CIMA, escalada.a);
    andar.posicao.copy(escalada.ponto(agora.posicao));
    olhar.limites = OLHAR_NA_ARVORE;
    subida.h = escalada.h;
    subida.a = escalada.a;
    camera.cortar();
  }

  escalada.aoSaltar = () => som.tocar('pulo', { volume: 0.5, tom: 1.15 });
  escalada.aoAvisar = () => som.tocar('estalo');
  escalada.aoSoltar = ({ h, a }) => {
    som.tocar('folhas', { volume: 0.5 });
    cenario.levantarFolhas(escalada.ponto(v, h, a), 22);
  };
  escalada.aoAcertar = () => {
    som.tocar('batida', { volume: 0.7 });
    camera.tremer(0.5);
    entrada.vibrar(0.8, 0.2);
    if (!placar.ferir(0.1)) acabou = true;
  };

  function passoDaEscalada(dt: number): void {
    const { x, y } = entrada.mover;
    turma.passo(dt, andar);
    escalada.ponto(v);
    if (tempo < SALTO) {
      const t = tempo / SALTO;
      if (tempo - dt < SALTO * 0.55 && tempo >= SALTO * 0.55) personagem.tocar('escalar', { transicao: 0.2 });
      agora.posicao.lerpVectors(de, v, t * t * (3 - 2 * t));
      // Sobe antes de avançar: passa por cima de quem está entre ele e a árvore.
      agora.posicao.y = misturar(de.y, v.y, 1 - (1 - t) ** 2.2);
      agora.giro.slerp(q.setFromAxisAngle(CIMA, escalada.a), 1 - Math.exp(-9 * dt));
      andar.posicao.copy(agora.posicao);
      return;
    }
    // Na cena ele sobe sozinho.
    escalada.passo(dt, cinema.ativa ? { x: 0, y: 1, pular: false } : { x, y, pular: entrada.apertou('pular') });
    escalada.ponto(agora.posicao);
    andar.posicao.copy(agora.posicao);
    agora.giro.setFromAxisAngle(CIMA, escalada.a);
    personagem.acompanhar(0.2);
    pegarEstrelas(agora.posicao, 1);
    parado = Math.abs(escalada.ritmo) < 0.1 ? parado + dt : 0;
    if (escalada.h < TOPO) return;
    ir('topo');
    de.copy(agora.posicao);
    personagem.tocar('olhar_em_volta', { transicao: 0.5 });
    cinema.comecar({
      duracao: NO_TOPO,
      aoAcabar() {
        premiar();
        ctx.concluir();
      },
    });
  }

  function premiar(): void {
    if (premiado) return;
    premiado = true;
    placar.devolverTempo(15);
    placar.somar(1000);
    painel.bonus('TREE TOP +1000');
    som.tocar('bonus');
  }

  /** Fica no último ramo, com uma mão na ponta da árvore, e se vira para o morro cortado. */
  function passoDoTopo(dt: number): void {
    escalada.ponto(v, TOPO, 0);
    agora.posicao.lerpVectors(de, v, degrau(0, 0.6, tempo));
    agora.giro.setFromAxisAngle(CIMA, misturar(misturar(escalada.a, 0, degrau(0, 0.6, tempo)), MORRO * 0.62, degrau(1.9, 3.7, tempo)));
    if (tempo > 0.75) premiar();
    if (tempo > 3 && tempo - dt <= 3) painel.cabecas(personagem.id);
  }

  // ---------------------------------------------------------------- comum

  function pegarEstrelas(p: Vector3, meio: number): void {
    for (const e of estrelas) {
      if (!e.visible || Math.hypot(p.x - e.position.x, p.y + meio - e.position.y, p.z - e.position.z) > 1.75) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  function linhas(): void {
    const p = agora.posicao;
    const f = (n: number) => {
      const [inteiro, resto] = Math.abs(n % 1000).toFixed(1).split('.');
      return `${inteiro!.padStart(3, '0')}.${resto}`;
    };
    // Como no clipe: a abertura mostra o lugar no estado; depois, o lugar na mata.
    const inicio = momento === 'abertura';
    painel.linhas([
      [f((inicio ? 448.8 : 181) + (inicio ? tempo * 6 : p.x * 0.3)), 'X-COORD'],
      [f((inicio ? 367.6 : 94) + p.z * 0.1 + (inicio ? tempo * 4 : 0)), 'Y-COORD'],
      [f(Math.max(0, (inicio ? 111.1 : 2.3 + (p.y - (segunda ? mapa.saida.y : 0)) * 1))), 'Z-COORD'],
    ]);
  }

  function atualizarRadar(): void {
    const r = tela.rumo;
    radar.rumo = (((180 - (r * 180) / Math.PI) % 360) + 360) % 360;
    const { x, z } = agora.posicao;
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    const noRadar = (px: number, pz: number): [number, number] => {
      const [dx, dz] = [px - x, pz - z];
      return [-dx * cosseno + dz * seno, dx * seno + dz * cosseno];
    };
    const contatos: Contato[] = [];
    const por = (px: number, pz: number, raio: number, tipo: Contato['tipo']) => {
      const [a, b] = noRadar(px, pz);
      if (Math.hypot(a, b) < radar.alcance + raio) contatos.push({ x: a, z: b, raio, tipo: tipo! });
    };
    const naMina = momento === 'mina' || momento === 'capotou';
    radar.alcance = naMina ? 34 : 24;
    if (!naMina) for (const a of mapa.arvores[segunda ? 'segunda' : 'primeira']) por(a.x, a.z, a.raio * 1.1, 'obstaculo');
    if (!segunda && !naMina) {
      por(urso.x, urso.z, 0.8, 'pessoa');
      if (cacador.estado !== 'escondido') por(cacador.x, cacador.z, 0.6, 'pessoa');
    }
    if (segunda) {
      for (const l of turma.todos) por(l.x, l.z, 0.7, 'pessoa');
      por(mapa.moradora.x, mapa.moradora.z, 0.7, 'pessoa');
    }
    const s0 = naMina ? carrinho.s : segunda ? trilho.fim : 0;
    const perto = naMina || z > EMBARQUE - 30 && !segunda || (segunda && z < mapa.saida.z + 26);
    const lados: [number, number][][] = [[], []];
    if (perto) {
      for (let s = s0 - 32; s < s0 + 34; s += 2.5) {
        if (s < -2 || s > trilho.fim || trilho.noVao(s)) continue;
        const ponto = trilho.em(s, carrinho.ramo);
        direitaDe(ponto.rumo, w);
        lados.forEach((lista, i) => lista.push(noRadar(ponto.posicao.x + w.x * (i * 1.8 - 0.9), ponto.posicao.z + w.z * (i * 1.8 - 0.9))));
      }
    }
    radar.trilhos = perto ? lados : [];
    radar.contatos = contatos;
  }

  function filmarAbertura(alfa: number, dt: number): void {
    const t = noDesenho(tempo, alfa);
    if (t < 2.6) {
      // De frente, da cintura para cima, como no clipe.
      const k = degrau(0, 2.6, t);
      v.set(visto.x + misturar(0.5, -0.35, k), visto.y + 1.42, visto.z + misturar(2.15, 1.9, k));
      w.set(visto.x + misturar(0.25, 0.1, k), visto.y + 1.28, visto.z);
      camera.mirar({ posicao: v, olhar: w, campo: 46, taxa: Infinity }, dt);
      return;
    }
    // Dá a volta por ele até as costas.
    // Um passo antes do fim, que é quando a cena passa a vez: cortada no último quadro, ela daria um tranco.
    const k = degrau(2.6, ABERTURA - 1 / 60, t);
    // Acaba onde a câmera da trilha começa: entre as duas não há corte.
    const { volta, distancia, altura, mira, desvio, campo } = VISTA.trilha;
    const costas = mapa.rumo(3) + Math.PI + volta;
    const a = misturar(0, TAU - costas, k);
    const d = misturar(1.9, distancia, k);
    v.set(visto.x - Math.sin(a) * d - (1 - k) * 0.35, visto.y + misturar(1.42, altura, k), visto.z + Math.cos(a) * d);
    w.set(visto.x + misturar(0.1, -Math.cos(costas) * desvio, k), visto.y + misturar(1.28, mira, k), visto.z + Math.sin(costas) * desvio * k);
    camera.mirar({ posicao: v, olhar: w, campo: misturar(46, campo, k), taxa: Infinity }, dt);
  }

  function filmar(alfa: number, dt: number): void {
    switch (momento) {
      case 'abertura':
        return filmarAbertura(alfa, dt);
      case 'mina':
      case 'embarque':
      case 'capotou':
        return filmarMina(alfa, dt);
      case 'voo':
        return tela.mirar(camera, visto, mapa.rumo(mapa.saida.z + 10), VISTA.voo, { chao, taxa: 5, taxaDaAltura: 5, gira: 0 }, dt);
      case 'escalada':
        return escalada.acima ? filmarEscalada(dt) : filmarFuga(alfa, dt);
      case 'topo':
        return filmarTopo(alfa, dt);
      case 'cerco':
      case 'mata':
        return filmarMata(dt);
    }
  }

  /** Sempre pelas costas, no rumo da trilha: perigo por perto só faz a câmera recuar. */
  function filmarMata(dt: number): void {
    const persegue = !segunda && urso.estado !== 'pastando' && urso.estado !== 'desistiu' && !(urso.estado === 'erguendo' && avisos === 1);
    // Só recua com o urso perto: longe, ele ficaria pequeno na tela à toa.
    const vista = segunda && turma.ativa ? VISTA.roda : persegue && Math.hypot(urso.x - visto.x, urso.z - visto.z) < 6.5 ? VISTA.fuga : VISTA.trilha;
    const abre = vista === VISTA.trilha ? degrau(5, 8, andar.rapidez) * 3 : 0;
    tela.mirar(camera, visto, rumoDaTela(), { ...vista, campo: vista.campo + abre }, { chao, livre, livrar, rolagem: andar.inclina * 0.12, taxa: 2.8, taxaDoRumo: 3 }, dt);
  }

  const lugarDoCarro = new Vector3();
  const agoraDoCarro = new Quaternion();
  let noSalto = 0;

  /** Num salto a câmera não sobe pela pedra: o teto é o do trecho em que ela está. No salão do vão há folga. */
  const tetoEm = (s: number): number =>
    trilho.em(s, carrinho.ramo).posicao.y + 2.95 + 5 * Math.exp(-(((s - trilho.vao - 8.5) / 14) ** 4));

  /** Trechos do trilho em que a pedra fecha de repente: girada, a câmera teria de chegar mais de um metro num quadro. */
  const APERTOS = [[1, 10], [193, 214], [269, 278], [328, 337]] as const;
  const giroNaMina = (s: number): number =>
    1 - 0.75 * Math.max(...APERTOS.map(([de, ate]) => degrau(de - 10, de, s) * degrau(ate + 7, ate, s)));

  function filmarMina(alfa: number, dt: number): void {
    const c = carrinhoNoDesenho(alfa);
    const vista = { ...VISTA.mina, campo: VISTA.mina.campo + limitar(c.velocidade - 14, 0, 7) * 1.3 };
    if (momento === 'capotou') {
      // Fica no eixo do túnel, atrás do carrinho: perseguindo o corpo, a câmera sairia pela parede na curva.
      const { posicao } = trilho.em(c.s - 4.6 + 2.6 * degrau(0, CAPOTAR, noDesenho(tempo, alfa)), carrinho.ramo, corpo);
      return camera.mirar({ posicao: v.copy(posicao).setY(posicao.y + 2.1), olhar: w.copy(visto).setY(visto.y + 0.3), campo: vista.campo, taxa: 7 }, dt);
    }
    // Olha um pouco para dentro da curva: dá para ver o que vem.
    const adiante = trilho.em(c.s + 7, carrinho.ramo).rumo;
    const treme = limitar((c.velocidade - 12) / 9, 0, 1) * 0.02;
    if (momento === 'mina' && carrinho.altura <= 0) camera.tremer(treme * dt * 60 * 0.4);
    // Presa à altura do trilho embaixo dela: vê por baixo das escoras, e a tábua de trás do carrinho tapa as pernas dele.
    // Na subida ela vai mais alto, senão a tábua taparia tudo.
    const embaixo = trilho.em(c.s - vista.distancia, carrinho.ramo).posicao.y;
    // No ar o carrinho embica, e a traseira taparia ele inteiro: a câmera sobe o que o teto deixa.
    noSalto = aproximar(noSalto, momento === 'mina' ? Math.min(1.5, carrinho.altura) : 0, 6, dt);
    const noTrilho = limitar(lugarDoCarro.y - 0.1 + noSalto, embaixo, tetoEm(c.s - vista.distancia) - 2.4);
    tela.mirar(camera, visto, adiante, vista, { base: noTrilho, livre: livreNaMina, gira: momento === 'mina' ? giroNaMina(c.s) : 0, rolagem: -c.curva * 3.2 - c.tombo * 0.25, taxa: 4, taxaDoRumo: 6, taxaDaAltura: 14 }, dt);
  }

  /** O salto para a árvore, visto de cima: o rosto dele e a roda de lenhadores lá embaixo. */
  function filmarFuga(alfa: number, dt: number): void {
    const { gigante } = mapa;
    const { a } = escalada;
    // No salto ele ainda está longe do tronco: a câmera vai com ele, não na frente.
    const r = Math.max(raioDaGigante(visto.y - chao(gigante.x, gigante.z)), Math.hypot(visto.x - gigante.x, visto.z - gigante.z) - 0.4);
    const [fora, alvo] = [r + 1.75, r + 0.75];
    v.set(gigante.x - Math.sin(a) * fora - Math.cos(a) * 0.75, visto.y + 4.3 + 1.8 * degrau(SALTO * 1.4, 0, noDesenho(tempo, alfa)), gigante.z - Math.cos(a) * fora + Math.sin(a) * 0.75);
    w.set(gigante.x - Math.sin(a) * alvo, visto.y + 1.9, gigante.z - Math.cos(a) * alvo);
    camera.mirar({ posicao: v, olhar: w, campo: 60, taxa: 5, taxaOlhar: 7 }, dt);
  }

  /** Onde a câmera da subida está: vai atrás dele sem copiar cada puxada de braço. */
  const subida = { h: 0, a: 0 };
  const peito = new Vector3();

  /** Pelas costas de quem sobe, olhando para o tronco acima. */
  function filmarEscalada(dt: number): void {
    const { gigante } = mapa;
    const base = chao(gigante.x, gigante.z);
    subida.h = aproximar(subida.h, visto.y - base, 5, dt);
    subida.a = aproximar(subida.a, escalada.a, 5, dt);
    const { h, a } = subida;
    const r = raioDaGigante(h);
    v.set(gigante.x - Math.sin(a) * (r + 3.3) - Math.cos(a) * 0.85, base + h + 0.75, gigante.z - Math.cos(a) * (r + 3.3) + Math.sin(a) * 0.85);
    w.set(gigante.x - Math.sin(a) * (r + 0.2), base + h + 2.2, gigante.z - Math.cos(a) * (r + 0.2));
    if (olhar.volta || olhar.altura) {
      olhar.aplicar(v, w, peito.copy(visto).setY(visto.y + 1.2));
      manterMirado(v, w, visto, 64);
    }
    camera.mirar({ posicao: v, olhar: w, campo: 64, taxa: Infinity }, dt);
  }

  /** Das costas, da cintura para cima; depois a câmera gira com ele e a mata dá lugar ao morro de tocos. */
  function filmarTopo(alfa: number, dt: number): void {
    const t = noDesenho(tempo, alfa);
    const chega = degrau(0, 1.3, t);
    const r = MORRO * degrau(1.7, 4, t);
    const [d, lado] = [misturar(3.4, 2.15, chega), 0.42];
    v.set(visto.x - Math.sin(r) * d + Math.cos(r) * lado, visto.y + misturar(1.2, 1.62, chega), visto.z - Math.cos(r) * d - Math.sin(r) * lado);
    w.set(visto.x + Math.sin(r) * 2 + Math.cos(r) * lado, visto.y + 1.34, visto.z + Math.cos(r) * 2 - Math.sin(r) * lado);
    camera.mirar({ posicao: v, olhar: w, campo: 52, taxa: misturar(1.2, 12, degrau(0, 1.5, t)) }, dt);
  }

  /** A mão esquerda fica na ponta da árvore; a direita é da animação. */
  function segurarAPonta(): void {
    const { gigante } = mapa;
    const { raiz } = personagem;
    raiz.updateWorldMatrix(true, true);
    poses.braco('E');
    // A palma vem por trás e por fora, e os dedos dão a volta pela frente: o punho fica do lado dele, sem vão até a casca.
    const y = raiz.position.y + 1.42;
    const raio = raioDaGigante(y - chao(gigante.x, gigante.z));
    const fora = new Vector3(0.72, 0, -0.7).normalize().multiplyScalar(raio + 0.012).applyQuaternion(raiz.quaternion);
    const lugar = fora.add(new Vector3(gigante.x, y, gigante.z));
    const punho = giroDoPunho({ lugar, polegar: new Vector3(0, 1, 0), dedos: new Vector3(0.7, 0, 0.72) });
    segurar(personagem, 'E', lugar, raiz.quaternion.clone().multiply(punho), new Vector3(0.6, -1, -0.2).applyQuaternion(raiz.quaternion));
    fecharDedos(personagem, 'E', NO_MASTRO);
  }

  function ajustarSons(): void {
    const naMina = momento === 'mina';
    const v01 = limitar(carrinho.velocidade / 22, 0, 1);
    sons.trilho.ajustar(naMina && carrinho.altura <= 0 ? 0.1 + v01 * 0.4 : 0, 0.6 + v01 * 0.7);
    sons.vento.ajustar(naMina ? v01 * 0.18 : momento === 'topo' || momento === 'escalada' ? degrau(6, TOPO, escalada.h) * 0.3 : 0.06, naMina ? 1 : 0.7);
    let perto = 0;
    let gira = 1;
    if (segunda) {
      for (const l of turma.todos) {
        const d = Math.hypot(l.x - agora.posicao.x, l.z - agora.posicao.z, l.y - agora.posicao.y);
        perto = Math.max(perto, 1 / (1 + (d / 6) ** 2));
        if (l.estado === 'avisando' || l.estado === 'investindo') gira = 1.7;
      }
    }
    sons.serra.ajustar(turma.ativa ? perto * 0.4 : perto * 0.2, gira);
  }

  return {
    async carregar(progresso) {
      await cenario.carregar(progresso);
      cena.add(cenario.raiz, ...estrelas, personagem.raiz);
      cena.fog = cenario.nevoa;
      ensinarSons(som);
      sons = ouvir(som);
      progresso(1);
    },

    iniciar() {
      andar.por(0, 0, 0);
      posarAPe();
      carrinho.por(0, 0);
      porCarrinho();
      // Duas vezes: a tela de abertura já desenha, e o desenho mistura a posição de antes com a de agora.
      for (let i = 0; i < 2; i++) {
        guardar();
        cenario.passo(0, vivos);
      }
      visto.copy(agora.posicao);
      tela.cortar(agora.posicao, 0, VISTA.trilha);
      olhar.limites = OLHAR_A_PE;
      momento = 'mata';
      if (!ctx.quieto) {
        momento = 'abertura';
        cinema.comecar({
          duracao: ABERTURA,
          aoAcabar(pulou) {
            ir('mata');
            painel.aviso('GO!');
            tela.cortar(agora.posicao, mapa.rumo(3), VISTA.trilha);
            // Vista até o fim, a cena já acaba nas costas dele.
            if (pulou) camera.cortar();
          },
        });
      }
      painel.localizar(LONGITUDE, LATITUDE, radar);
    },

    passo(dt) {
      guardar();
      tempo += dt;
      controles.modo(cinema.ativa ? null : MODOS[momento] ?? null);
      pisca = Math.max(0, pisca - dt);
      chute = Math.max(0, chute - dt);
      switch (momento) {
        case 'abertura':
          personagem.misturar({ parado: 1 }, 0.2);
          break;
        case 'mata':
          passoNaMata(dt);
          break;
        case 'embarque':
          passoDoEmbarque(dt);
          break;
        case 'mina':
          passoNaMina(dt);
          break;
        case 'capotou':
          passoDaCapotagem();
          break;
        case 'voo':
          passoDoVoo();
          break;
        case 'cerco':
          passoDoCerco(dt);
          break;
        case 'escalada':
          passoDaEscalada(dt);
          break;
        case 'topo':
          passoDoTopo(dt);
          break;
      }
      agachar(dt);
      if (semComando()) placar.devolverTempo(dt);
      // Quem cai de vez aparece no chão antes do fim de jogo.
      if (acabou && momento !== 'capotou' && (momento !== 'mata' || (andar.estado !== 'caido' && andar.estado !== 'solto') || andar.firme)) ctx.falhar();
      linhas();
      atualizarRadar();
      ajustarSons();
      for (const e of estrelas) e.rotation.y += dt * 2.6;
      cenario.passo(dt, vivos);
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      const protegido = Math.max(pisca, momento === 'mata' && andar.firme ? andar.protegido : 0);
      raiz.visible = !(protegido > 0.2 && Math.floor(protegido * 12) % 3 === 2);
      visto.copy(raiz.position);
      v.lerpVectors(antes.carro, agora.carro, alfa);
      q.slerpQuaternions(antes.giroDoCarro, agora.giroDoCarro, alfa);
      cenario.porCarrinho(v, q);
      lugarDoCarro.copy(v);
      agoraDoCarro.copy(q);
      raiz.position.addScaledVector(v.set(0, -1, 0).applyQuaternion(q), misturar(antes.agacha, agora.agacha, alfa));
      poses.desfazer();
      personagem.atualizar(dt);
      if (momento === 'mina') posarNaBorda(lugarDoCarro, agoraDoCarro, alfa);
      else if (chute > 0 && momento === 'mata') poses.chutar(degrau(0.5, 0.38, chute) * degrau(0, 0.16, chute));
      else if (momento === 'cerco') poses.girar('pescoco', ESQUERDA, -0.5 * degrau(0.4, 1, tempo));
      else if (momento === 'escalada' && tempo > SALTO * 0.5) {
        const base = mapa.altura(mapa.gigante.x, mapa.gigante.z);
        agarra.posar(raiz.position.y - base, escalada.a, escalada.ritmo, degrau(0, 0.12, escalada.saltando), degrau(SALTO * 0.5, SALTO, tempo), dt);
      } else if (momento === 'topo') segurarAPonta();
      filmar(alfa, dt);
      cenario.desenhar(alfa, dt, camera.three, visto, momento, vivos);
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
      cenario.encerrar();
    },

    piloto,
  };

  // ---------------------------------------------------------------- robô

  /** Desvia de pilares no caminho e devolve o comando de tela. */
  function pilotoAPe(alvoX: number, alvoZ: number): Partial<Comandos> {
    const p = andar.posicao;
    let [dx, dz] = [alvoX - p.x, alvoZ - p.z];
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    let pular = false;
    for (const k of [1.6, 3.2]) {
      for (const c of mapa.perto(p.x + dx * k, p.z + dz * k)) {
        if (ehTora(c)) {
          if (k < 2 && Math.abs(p.z - (c.z1 + ((p.x - c.x1) / (c.x2 - c.x1)) * (c.z2 - c.z1))) < 2.3 && p.z < c.z1 + 1.5) pular = true;
          continue;
        }
        if (c === mapa.gigante || ehMuro(c)) continue;
        const [ex, ez] = [p.x - c.x, p.z - c.z];
        const longe = Math.hypot(ex, ez) || 1;
        const folga = longe - c.raio;
        if (folga > 2.4 || ex * dx + ez * dz > 0) continue;
        // Contorna pelo lado em que já está.
        const lado = Math.sign(ex * dz - ez * dx) || 1;
        dx += dz * lado * (2.4 - folga) * 0.7;
        dz += -dx * lado * (2.4 - folga) * 0.15;
      }
    }
    const n = Math.hypot(dx, dz) || 1;
    const r = rumoDaTela();
    const [seno, cosseno] = [Math.sin(r), Math.cos(r)];
    return { x: limitar((-dx * cosseno + dz * seno) / n, -1, 1), y: limitar((dx * seno + dz * cosseno) / n, -1, 1), pular };
  }

  function piloto(): Partial<Comandos> {
    // Assiste às cenas: apertar pulo ali as pularia.
    if (cinema.ativa) return {};
    const p = andar.posicao;
    if (momento === 'mata') {
      if (parado > 2.5) return { x: Math.floor(tempo) % 2 ? 1 : -1, y: -0.5 };
      const z = p.z + 5;
      let x = mapa.centro(z);
      if (!segunda && Math.abs(z - URSO.z) < 12) x -= mapa.urso.lado * 2.6;
      if (segunda && Math.abs(z - mapa.moradora.z) < 9) x = mapa.moradora.x - 1.6;
      for (const e of estrelas) {
        const falta = e.position.z - p.z;
        if (e.visible && falta > 0.3 && falta < 11 && Math.abs(e.position.x - p.x) < 6) x = e.position.x;
      }
      const comandos = segunda && z > mapa.saida.z + LONGE.clareira - RAIO_DA_CLAREIRA
        ? pilotoAPe(mapa.gigante.x, mapa.gigante.z)
        : pilotoAPe(x, z);
      const bote = !segunda && urso.estado === 'bote' && Math.hypot(urso.x - p.x, urso.z - p.z) < 4.2;
      const serra = turma.todos.some(l => l.estado === 'investindo' && Math.hypot(l.x - p.x, l.z - p.z) < 3.4);
      const perto = cacador.estado !== 'escondido' && cacador.ameaca && Math.hypot(cacador.x - p.x, cacador.z - p.z) < 3.3;
      if (perto) return { ...comandos, pular: true };
      return { ...comandos, especial: (bote || serra) && andar.estado === 'solto' };
    }
    if (momento === 'cerco') return { pular: tempo > 2.2 && Math.floor(tempo * 6) % 3 === 0 };
    if (momento === 'mina') {
      const { proximo, ponto, velocidade } = carrinho;
      const forca = velocidade * velocidade * ponto.curva * 0.5;
      let x = limitar(-forca / 3.3 - carrinho.tombo * 2.5, -1, 1);
      if (Math.abs(trilho.bifurca - carrinho.s) < 6) x = trilho.ramoDaEstrela * 0.5;
      return {
        x,
        especial: proximo?.tipo === 'viga' && proximo.falta < 9,
        pular: proximo?.tipo === 'pedra' && proximo.falta < 5.2,
      };
    }
    if (momento === 'escalada') {
      const raio = raioDaGigante(escalada.h) + 0.4;
      const perigosos = [
        ...escalada.tocos.filter(t => t.h > escalada.h - 0.2 && t.h < escalada.h + 4.2),
        ...escalada.quedas.filter(c => !c.passou),
      ];
      const passa = (a: number) => perigosos.every(t => Math.abs(a - t.a) * raio > 0.72);
      let alvo = escalada.a;
      for (let k = 0; k < 26 && !passa(alvo); k++) {
        const a = escalada.a + Math.ceil(k / 2) * 0.1 * (k % 2 ? 1 : -1);
        // Toco na altura do corpo não se atravessa: só vale o lado em que já está.
        const barrado = escalada.tocos.some(t => t.h > escalada.h && t.h < escalada.h + 1.8 && (t.a - escalada.a) * (t.a - a) < 0);
        if (Math.abs(a) <= VOLTA && !barrado) alvo = a;
      }
      const falta = alvo - escalada.a;
      const livre = passa(escalada.a);
      return { x: limitar(falta * 12, -1, 1), y: livre ? 1 : 0.1, pular: livre && Math.floor(tempo * 6) % 8 === 0 };
    }
    return {};
  }
}
