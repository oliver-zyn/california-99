import { Color, Fog, type Group, type Mesh, type Object3D, PointLight, Quaternion, Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Lente } from '../../motor/efeitos/lente';
import { Flocos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { Malha } from '../../motor/painel/instrumentos';
import { Sorteio } from '../../motor/sorteio';
import type { Contexto, Fase } from '../../motor/tipos';
import { Borrifo } from './borrifo';
import { OLHAR_NA_PRANCHA, OLHAR_NO_VALE, Perseguidora, PLANOS_DO_ARCO, type Vista, vistaDaDescida } from './camera';
import { desfazer, materialDaMontanha, pararFlocos, SOL, SOL_DE_LADO, SOL_DO_VALE } from './materiais';
import { criarArcos, criarBalizas, criarCordilheira, criarMorros, criarPedras, criarPinheiros, criarTerreno } from './montanha';
import { APERTOS, corredorEm, criarColisores, type Obstaculo, type Percurso, sortearPercurso } from './percurso';
import { GRAVIDADE, nomeDoTruque, pontosDoPouso, type Pouso, Prancha } from './prancha';
import { ARCOS, CRISTA, FENDAS, PENHASCO, Relevo, TROCA_DO_SOL, TUNEL } from './relevo';
import { criarPrancha, enterrada } from './tabua';
import {
  alturaDaAbobada,
  ALTURA_DA_ESCOTILHA,
  BOCA,
  chapaDoTanque,
  criarCarreta,
  criarVale,
  ESCOTILHAS,
  pontoDoTeto,
  RAIO_DA_ESCOTILHA,
  Rastro,
  TANQUE,
} from './vale';

/** Prancha no teto do tanque: de lado para a viagem. */
const ATRAVESSADA = -Math.PI / 2 + 0.12;

type Momento = 'abertura' | 'descida' | 'tombo' | 'queda' | 'teto';

const LONGITUDE = -119;
const LATITUDE = 37.6;
const VELOCIDADE_DA_CARRETA = 22;
/** Onde a queda termina: longe o bastante do penhasco, com estrada até o túnel. */
const POUSO = PENHASCO + 118;
const ABERTURA = 3.6;
const BATIDA_FORTE = 6.5;
/** Segundos sem outro dano depois de um raspão. */
const PROTEGIDO_DO_RASPAO = 0.4;
/** A passagem pelo segundo arco, filmada. É na sombra dele que o sol troca de lado. */
const CENA_DO_ARCO = 2.7;
const NO_TUNEL = 3;
/** Quase a prumo: de mais longe, a parede da fenda taparia o corpo. */
const VISTA_DO_BURACO: Vista = { volta: 0, distancia: 1.1, altura: 4.5, mira: 0.3, desvio: 0.2, campo: 62 };
/** De trás e do alto, com a estrada e o tanque crescendo embaixo. */
const VISTA_DA_QUEDA: Vista = { volta: 0, distancia: 2.6, altura: 2.7, mira: 0.6, desvio: 0.5, campo: 62 };
/** Atrás dele, por cima da cabeça: as escotilhas aparecem à frente. */
const VISTA_DO_TETO: Vista = { volta: 0, distancia: 3, altura: 1.7, mira: 0.7, desvio: 0.5, campo: 62 };
const RAIO_DO_CORPO = 0.42;
/** Vão entre a sola e a neve ou a chapa, para uma não riscar a outra. */
const FOLGA_DA_SOLA = 0.012;
/** No pouso de bico e rolando, a ponta chega bem antes do meio: é o corpo que sobe, não ela que entra na neve. */
const SUBIDA_DA_SOLA = 0.8;
/** Junto da fenda, mais que isto é a parede ao lado, não chão embaixo da prancha. */
const SUBIDA_NA_FENDA = 0.4;
const FORCA_DO_SOL = 0.92;
/** De lado o sol pega a pista de raspão: mais forte, para a neve ficar branca e a encosta estourar. */
const FORCA_DE_LADO = 1.24;

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Cores de cada trecho: do azul-noite do topo ao azul vivo da crista e ao breu do vale. */
const TRECHOS: [z: number, topo: string, horizonte: string, nevoa: string, cobertura: number][] = [
  [0, '#141d5c', '#4a55a8', '#28315f', 0.62],
  [150, '#0f1950', '#2b3c86', '#1d2752', 0.45],
  [620, '#0e1b56', '#2f4796', '#202c5c', 0.4],
  [690, '#1f3f9e', '#6f92dc', '#3a5296', 0.52],
  [780, '#234aae', '#7fa2e6', '#44619f', 0.55],
  [1040, '#1c3a92', '#4d70bd', '#30488c', 0.45],
  [1120, '#101f56', '#26397a', '#18224c', 0.3],
  [1175, '#03040c', '#0a1130', '#05070f', 0.2],
];

/** Descida de prancha do topo ao túnel: pista, penhasco, teto da carreta. */
export default function neve(ctx: Contexto): Fase {
  const { cena, camera, cinema, olhar, entrada, controles, painel, placar, som, personagem, semente, sorteio } = ctx;
  const relevo = new Relevo(semente);
  const prancha = new Prancha(relevo);
  const topo = relevo.altura(0, 0);
  const vale = relevo.altura(0, PENHASCO + 60);
  let percurso: Percurso;
  /** Pedras por faixa de 8 m da descida. */
  const pedras = new Map<number, Obstaculo[]>();
  /** Pinheiros por faixa de 8 m: a lente girada não passa por dentro deles. */
  const arvores = new Map<number, Obstaculo[]>();
  /** Qual dos planos da cena do arco está na tela. */
  let planoDoArco = 0;
  /** Caiu na fenda: até voltar, a câmera olha para dentro dela. */
  let noBuraco = false;
  let rumoDaCamera = 0;

  const tela = new Perseguidora(olhar);
  const malha = new Malha((x, z) => alturaVista(x, z));
  // Um de cada vez aceso: o da crista entra no corte da cena do arco, e na queda gira até virar o do vale.
  const [solDeLado, solDaCrista, solDoVale] = ([SOL_DE_LADO, SOL, SOL_DO_VALE] as const).map(
    direcao => new Sol({ direcao, sombra: 80, resolucao: 4096, forca: FORCA_DO_SOL, cor: '#fff4e2' }),
  ) as [Sol, Sol, Sol];
  let sol = solDeLado;
  const ambiente = luzAmbiente('#5a6494', 0.3);
  /** Luz curta do lado da câmera: tira o corpo do preto total sem clarear o cenário. */
  const rebatida = new PointLight('#ffe8d2', 0, 5, 1);
  /** Luz fria por trás do corpo na sombra do primeiro arco: sem ela ele some na rocha escura. */
  const contorno = new PointLight('#a8c6ff', 0, 7, 1);
  const nevoa = new Fog('#28315f', 60, 1100);
  const flocos = new Flocos();
  const borrifo = new Borrifo(new Sorteio(semente + 5));
  const lente = new Lente(SOL);
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  let ceu: Ceu;
  let cordilheira: ReturnType<typeof criarCordilheira>;
  let carreta: Group;
  let rastro: Rastro;
  let tabua: Mesh;
  /** O que o túnel esconde: do lado de dentro só existem ele, a estrada e a carreta. */
  const deFora: Object3D[] = [];
  let sons: Record<'vento' | 'neve' | 'motor', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let protegido = 0;
  /** Do piloto: para que lado ele gira neste salto. */
  let ladoDoGiro = 0;
  let parado = 0;
  let acabou = false;
  let solAqui = 1;
  let rumoVisto = 0;
  let inclinado = 0;
  let animacaoDeTombo = 0;
  const normalVista = new Vector3(0, 1, 0);
  const antes = { posicao: new Vector3(), giro: new Quaternion() };
  const agora = { posicao: new Vector3(), giro: new Quaternion() };
  /** Último lugar de onde dá para recomeçar. */
  const seguro = { z: 5, u: 0 };
  /** Andar no teto do tanque. */
  const teto = { s: 0, vs: 0, a: 0, va: 0, h: 0, vh: 0, giro: 0, vgiro: 0, carga: 0, escotilha: 0, tropeco: 0 };
  let carretaZ = 0;
  let noTunel = false;

  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const cor = new Color();
  const cor2 = new Color();
  const visto = new Vector3();
  const emissao = { posicao: new Vector3(), velocidade: new Vector3() };
  const ao = new Vector3();
  const paraFora = new Vector3();

  const chaoDoTanque = vale + TANQUE.eixo + TANQUE.raio;
  /** O que a malha do painel mostra: o teto do tanque também é relevo. */
  function alturaVista(x: number, z: number): number {
    const chao = relevo.altura(x, z);
    if (momento !== 'teto' && momento !== 'queda') return chao;
    const noTanque = Math.abs(x) < TANQUE.raio && z > carretaZ && z < carretaZ + TANQUE.comprimento;
    return noTanque ? vale + TANQUE.eixo + Math.sqrt(TANQUE.raio ** 2 - x * x) : Math.min(chao, vale + 30);
  }

  prancha.aoPular = carga => {
    som.tocar('pulo', { volume: 0.5 + carga * 0.5 });
    borrifar(16 + carga * 20, 2.6);
  };
  prancha.aoPousar = pousou;

  function borrifar(quantos: number, forca: number): void {
    borrifo.estourar(prancha.posicao, prancha.velocidade, quantos, forca, emissao);
  }

  function pousou(p: Pouso): void {
    const forte = limitar(p.impacto / 13, 0, 1);
    if (p.impacto > 2.2) {
      som.tocar('pouso', { volume: 0.25 + forte * 0.75, tom: 1.15 - forte * 0.3 });
      camera.tremer(0.1 + forte * 0.4);
      entrada.vibrar(0.2 + forte * 0.6, 0.12);
      borrifar(Math.round(10 + forte * 60), 1.5 + forte * 3.5);
    }
    if (p.tombo) {
      cair(false);
      return;
    }
    if (p.torto) camera.tremer(0.25);
    const pontos = pontosDoPouso(p);
    if (!pontos) return;
    placar.somar(pontos);
    painel.bonus(`${nomeDoTruque(p)} +${pontos}`);
    som.tocar('bonus');
  }

  /** Tombo: rola na neve e recomeça um pouco antes. */
  function cair(batida: boolean): void {
    // Na cinemática ele não erra.
    if (cinema.ativa) return;
    momento = 'tombo';
    tempo = 0;
    animacaoDeTombo = 0;
    som.tocar('batida', { volume: batida ? 1 : 0.7 });
    camera.tremer(batida ? 0.75 : 0.5);
    entrada.vibrar(1, 0.3);
    ctx.congelar(batida ? 0.09 : 0.05);
    borrifar(80, 5);
    if (!placar.ferir(batida ? 0.2 : 0.12)) acabou = true;
  }

  /** Acabou a abertura. Pulada, a câmera corta para as costas; inteira, ela já está lá. */
  function largar(pulou: boolean): void {
    momento = 'descida';
    tempo = 0;
    prancha.por(prancha.posicao.x, prancha.posicao.z, prancha.rumo, 4);
    painel.aviso('GO!');
    som.tocar('zunido', { volume: 0.5 });
    if (!pulou) return;
    tela.cortar(prancha.rumo, vistaDeCostas());
    camera.cortar();
  }

  function recomecar(): void {
    const { z, u } = seguro;
    const x = relevo.centroEm(z) + u;
    prancha.por(x, z, rumoDaPista(z), 12);
    momento = 'descida';
    tempo = 0;
    protegido = 2.2;
    parado = 0;
    rumoVisto = prancha.rumo;
    relevo.normal(x, z, normalVista);
    posar(1);
    guardar();
    guardar();
    noBuraco = false;
    olhar.zerar();
    tela.cortar(prancha.rumo, vistaDeCostas());
    camera.cortar();
  }

  function rumoDaPista(z: number): number {
    return Math.atan2(relevo.centroEm(z + 8) - relevo.centroEm(z - 4), 12);
  }

  function guardar(): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
  }

  /** Na cinemática ele desce sozinho pelo meio da pista. */
  const comandos = () => (cinema.ativa ? { ...guiar(), pular: false, pegada: false, encolher: false } : {
    x: entrada.mover.x,
    y: entrada.mover.y,
    pular: entrada.segurando('pular'),
    pegada: entrada.segurando('acao'),
    encolher: entrada.segurando('especial'),
  });

  /** Vira o corpo para onde a prancha manda. */
  function posar(dt: number): void {
    const { noAr, quina, freando } = prancha;
    if (noAr) normalVista.lerp(CIMA, 1 - Math.exp(-1.6 * dt)).normalize();
    else normalVista.lerp(prancha.normal, 1 - Math.exp(-16 * dt)).normalize();
    // Freando, a prancha atravessa a descida.
    const alvo = prancha.rumo + prancha.giro + (prancha.trocada ? Math.PI : 0) + freando * 1.15;
    rumoVisto += noAr ? giroCurto(rumoVisto, alvo) : giroCurto(rumoVisto, alvo) * (1 - Math.exp(-18 * dt));
    inclinado = aproximar(inclinado, noAr ? 0 : quina * limitar(prancha.rapidez / 20, 0.3, 1), 13, dt);

    agora.posicao.copy(prancha.posicao);
    q.setFromUnitVectors(CIMA, normalVista);
    agora.giro.copy(q);
    q.setFromAxisAngle(FRENTE, 0).setFromAxisAngle(CIMA, prancha.rumo);
    // Tombar para dentro da curva acontece no sentido da viagem, antes de virar o corpo.
    agora.giro.multiply(q);
    q.setFromAxisAngle(FRENTE, inclinado * 0.42);
    agora.giro.multiply(q);
    q.setFromAxisAngle(ESQUERDA, prancha.mortal + freando * -0.1);
    agora.giro.multiply(q);
    q.setFromAxisAngle(CIMA, rumoVisto - prancha.rumo);
    agora.giro.multiply(q);
    if (momento === 'queda') {
      // A queda gira sozinha uma vez, deitando a prancha para a câmera de cima.
      const falta = tempoAteAltura(chaoDoTanque);
      const t = limitar((tempo - 0.5) / Math.max(1, tempo + falta - 1.4), 0, 1);
      // E chega ao teto já atravessada.
      q.setFromAxisAngle(CIMA, -TAU * degrau(0, 1, t) + ATRAVESSADA * (1 - degrau(0.08, 0.55, falta)));
      agora.giro.multiply(q);
      q.setFromAxisAngle(FRENTE, 0.75 * Math.sin(Math.PI * t) ** 2);
      agora.giro.multiply(q);
    }
    if (prancha.mortal || momento === 'queda') {
      // O mortal gira em volta da cintura, não dos pés.
      v.set(0, 0.85, 0).applyQuaternion(agora.giro);
      agora.posicao.y += 0.85;
      agora.posicao.sub(v);
    }
  }

  function animar(): void {
    if (momento === 'tombo') return personagem.misturar({ prancha_ar: 0.55, prancha_agachar: 0.45 }, 0.08);
    if (momento === 'teto') {
      // Agachado; os braços só abrem no tranco da queda e no pulo.
      const abre = teto.h > 0.05 ? 0.55 : limitar(teto.tropeco - 0.35, 0, 0.5);
      return personagem.misturar({ prancha_agachar: 1 - abre, prancha_ar: abre }, 0.14);
    }
    if (prancha.pegando) return personagem.misturar({ prancha_pegada: 1 }, 0.14);
    if (prancha.noAr && prancha.tempoNoAr > 0.1) return personagem.misturar({ prancha_ar: 1 }, 0.16);
    const curva = inclinado * (prancha.trocada ? -1 : 1);
    const encolhe = entrada.segurando('especial') || entrada.mover.y > 0.3 ? 0.75 : 0;
    const agacha = limitar(Math.max(prancha.carga, encolhe, -prancha.pernas.valor * 2.4), 0, 1);
    const vira = Math.min(1, Math.abs(curva) * 1.15) * (1 - agacha * 0.6);
    personagem.misturar(
      {
        prancha_base: Math.max(0.02, 1 - vira - agacha),
        prancha_esquerda: curva < 0 ? vira : 0,
        prancha_direita: curva > 0 ? vira : 0,
        prancha_agachar: agacha,
      },
      0.07,
    );
  }

  function baterEmPedra(): void {
    if (cinema.ativa) return;
    const { mundo, RAPIER } = ctx.fisica;
    const p = prancha.posicao;
    const centro = { x: p.x, y: p.y + 0.6, z: p.z };
    const reto = { x: 0, y: 0, z: 0, w: 1 };
    const bola = new RAPIER.Ball(RAIO_DO_CORPO);
    let pior = 0;
    mundo.intersectionsWithShape(centro, reto, bola, colisor => {
      const contato = colisor.contactShape(bola, centro, reto, 0);
      if (!contato) return true;
      v.set(contato.normal1.x, contato.normal1.y, contato.normal1.z);
      const deCima = v.y > 0.75;
      if (!deCima) v.setY(0);
      if (v.lengthSq() < 0.01) return true;
      pior = Math.max(pior, prancha.bater(v.normalize(), -contato.distance) * (deCima ? 0.25 : 1));
      return true;
    });
    if (pior < 1.5) return;
    if (pior > BATIDA_FORTE && protegido <= 0) {
      cair(true);
      return;
    }
    som.tocar('batida', { volume: 0.4, tom: 1.3 });
    camera.tremer(0.3);
    entrada.vibrar(0.5, 0.1);
    if (protegido <= 0) {
      placar.ferir(0.04);
      protegido = PROTEGIDO_DO_RASPAO;
      if (placar.vida <= 0) acabou = true;
    }
  }

  /** Quem chega sem embalo não alcança a outra beira. */
  function cairNaFenda(): boolean {
    const { posicao: p, velocidade: vel } = prancha;
    const fenda = relevo.fendaEm(p.z);
    if (!fenda) return false;
    // Já passou da beira para baixo e o voo não chega ao outro lado: cai agora, à vista, e não lá no fundo.
    const falta = (fenda.z + fenda.vao - p.z) / Math.max(vel.z, 1);
    const chegaria = p.y + vel.y * falta - (GRAVIDADE * falta * falta) / 2;
    const perdido = p.y < relevo.altura(p.x, fenda.z - 1.5) - 1 && chegaria < fenda.beira - 6;
    if (!perdido && p.y > fenda.beira - 2.6) return false;
    noBuraco = true;
    cair(true);
    return true;
  }

  /** Lugar de voltar: nunca dentro da fenda nem sem pista para tomar embalo antes dela. */
  function foraDaFenda(z: number): number {
    const fenda = FENDAS.find(f => z > f.z - 34 && z < f.z + f.vao + 7);
    return fenda ? fenda.z + fenda.vao + 7 : z;
  }

  /** Guarda por onde voltar: sempre o corredor livre, mesmo de quem está na encosta. */
  function voltarEm(z: number): void {
    // Visto o arco, o sol já é o da crista: ninguém volta para antes dele.
    seguro.z = foraDaFenda(Math.max(sol === solDeLado ? 5 : TROCA_DO_SOL + 14, z));
    seguro.u = degrau(8, 40, seguro.z) * corredorEm(seguro.z, semente, relevo.larguraEm(seguro.z));
  }

  function pegarEstrelas(): void {
    for (const e of estrelas) {
      if (!e.visible) continue;
      v.copy(prancha.posicao).setY(prancha.posicao.y + 0.9);
      if (v.distanceToSquared(e.position) > 2.3 ** 2) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  function passoDaDescida(dt: number): void {
    protegido -= dt;
    prancha.passo(dt, comandos());
    if (momento !== 'descida') return;
    const { posicao: p, noAr } = prancha;
    pegarEstrelas();
    if (p.z > PENHASCO + 0.5) return despencar();
    if (cairNaFenda()) return;
    if (sol === solDeLado && p.z > TROCA_DO_SOL + 12) passarPeloArco();
    baterEmPedra();
    if (momento !== 'descida') return;

    // Neve que a quina levanta, para fora da curva.
    if (!noAr) {
      const { rapidez, quina, freando } = prancha;
      const raspa = Math.abs(quina) * limitar(rapidez / 16, 0, 1.3) + freando * limitar(rapidez / 9, 0, 1.4);
      const lado = Math.sign(quina || 0.01);
      ao.set(Math.sin(rumoVisto), 0, Math.cos(rumoVisto));
      paraFora.set(Math.cos(prancha.rumo) * lado, 0, -Math.sin(prancha.rumo) * lado);
      if (rapidez > 4) borrifo.leque(p, prancha.velocidade, ao, paraFora, raspa * 0.85, emissao);
      // O pó nasce na cauda, não debaixo dos pés. `agora` ainda é o passo anterior: é ali que ela está desenhada.
      const cauda = agora.posicao;
      const atras = 0.14 + 0.66 * Math.abs(Math.cos(rumoVisto - prancha.rumo));
      v.set(cauda.x - Math.sin(prancha.rumo) * atras, 0, cauda.z - Math.cos(prancha.rumo) * atras);
      v.y = relevo.altura(v.x, v.z);
      borrifo.po(v, prancha.velocidade, rapidez * (1 - Math.min(1, raspa)), emissao);
      // O sulco começa debaixo dela, senão sobra um vão entre os dois.
      v.set(cauda.x, 0, cauda.z);
      rastro.marcar(v, prancha.rumo, 0.15 + freando * 0.3, limitar(0.55 + raspa * 0.45, 0, 1), (x, z) => relevo.altura(x, z));
      if (protegido < 0) voltarEm(p.z - 16);
    }
    if (noAr) voltarParaPista(dt);
    // Preso atrás de uma pedra: volta sozinho.
    parado = prancha.rapidez < 1.6 && !noAr ? parado + dt : 0;
    if (parado > 2) recomecar();
  }

  /** A passagem pelo segundo arco: a câmera corta para baixo, e na sombra da pedra o sol muda de lado. */
  function passarPeloArco(): void {
    planoDoArco = 0;
    tela.cortar(prancha.rumo, PLANOS_DO_ARCO[0]!.vista);
    camera.cortar();
    acender(solDaCrista);
    cinema.comecar({
      duracao: CENA_DO_ARCO,
      aoAcabar() {
        tela.cortar(prancha.rumo, vistaDeCostas());
        camera.cortar();
      },
    });
  }

  /** Voo longo numa curva sai reto da pista: fora dela, o ar traz de volta aos poucos. */
  function voltarParaPista(dt: number): void {
    const { posicao: p, velocidade } = prancha;
    const u = relevo.uEm(p.x, p.z);
    const fora = limitar((Math.abs(u) - relevo.larguraEm(p.z)) / 12, 0, 1);
    if (!fora) return;
    const falta = giroCurto(Math.atan2(velocidade.x, velocidade.z), rumoDaPista(p.z + 6) - Math.sign(u) * 0.35);
    const vira = falta * (1 - Math.exp(-2.2 * fora * dt));
    velocidade.applyAxisAngle(CIMA, vira);
    prancha.rumo += vira;
  }

  function tempoAteAltura(alvo: number): number {
    const falta = prancha.posicao.y - alvo;
    const vy = prancha.velocidade.y;
    return (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAVIDADE * falta))) / GRAVIDADE;
  }

  function despencar(): void {
    momento = 'queda';
    tempo = 0;
    olhar.limites = OLHAR_NO_VALE;
    carreta.visible = true;
    encontrarCarreta();
    som.tocar('zunido', { volume: 0.8, tom: 0.7 });
  }

  /** Acerta a carreta para chegar junto com o jogador, mesmo que ele pule já fora da beira. */
  function encontrarCarreta(): void {
    carretaZ = POUSO - 7 - VELOCIDADE_DA_CARRETA * tempoAteAltura(chaoDoTanque);
  }

  function passoDaQueda(dt: number): void {
    const resta = tempoAteAltura(chaoDoTanque);
    // Quem cai sempre acerta o tanque: a queda é prêmio, não castigo.
    prancha.velocidade.z = (POUSO - prancha.posicao.z) / Math.max(resta, dt);
    prancha.velocidade.x = aproximar(prancha.velocidade.x, -prancha.posicao.x / Math.max(resta * 0.6, 0.1), 3, dt);
    prancha.passo(dt, comandos());
    encontrarCarreta();
    if (prancha.posicao.y > chaoDoTanque) return;

    // Os truques do voo contam como em qualquer pouso, mas sem tombo.
    const meias = Math.round(prancha.giro / Math.PI);
    const mortais = Math.abs(Math.round(prancha.mortal / TAU));
    pousou({ impacto: 9, tempoNoAr: tempo, giro: Math.abs(meias) * 180, mortais, pegada: 0, torto: false, tombo: false });
    if (meias % 2) prancha.trocada = !prancha.trocada;
    prancha.giro = prancha.mortal = 0;
    prancha.noAr = prancha.pegando = false;
    momento = 'teto';
    tempo = 0;
    Object.assign(teto, { s: prancha.posicao.z - carretaZ, vs: 7, a: 0, va: 0, h: 0, vh: 0, tropeco: 0.9, carga: 0 });
    teto.escotilha = ESCOTILHAS.findIndex(e => e > teto.s + 1);
    som.tocar('lataria');
    camera.tremer(0.7);
    camera.empurrar(6);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.07);
  }

  function passoDoTeto(dt: number): void {
    carretaZ += VELOCIDADE_DA_CARRETA * dt;
    teto.tropeco = Math.max(0, teto.tropeco - dt * 2.2);
    teto.vs = aproximar(teto.vs, 5.6, 1.4, dt);
    teto.s = Math.min(teto.s + teto.vs * dt, TANQUE.comprimento - 4);

    // Equilíbrio no cilindro: ele puxa para fora de leve e o jogador corrige. Na cinemática, corrige sozinho.
    const lado = cinema.ativa ? limitar(teto.a * 5, -1, 1) : entrada.mover.x;
    teto.va += (-lado * 3.4 + teto.a * 1.5 + Math.sin(tempo * 1.7) * 0.25 - teto.va * 4.5) * dt;
    teto.a += teto.va * dt;
    if (Math.abs(teto.a) > 0.42) {
      teto.a = Math.sign(teto.a) * 0.42;
      teto.va = -teto.va * 0.4;
    }

    if (teto.h > 0 || teto.vh > 0) {
      teto.vh -= GRAVIDADE * dt;
      teto.h += teto.vh * dt;
      teto.vgiro = aproximar(teto.vgiro, -lado * 7, 8, dt);
      teto.giro += teto.vgiro * dt;
      if (teto.h <= 0) {
        teto.h = teto.vh = teto.vgiro = 0;
        teto.tropeco = 0.6;
        const meias = Math.round(teto.giro / Math.PI);
        if (meias) pousou({ impacto: 3, tempoNoAr: 0.8, giro: Math.abs(meias) * 180, mortais: 0, pegada: 0, torto: false, tombo: false });
        if (meias % 2) prancha.trocada = !prancha.trocada;
        teto.giro = 0;
        som.tocar('lataria', { volume: 0.4, tom: 1.2 });
        camera.tremer(0.2);
      }
    } else if (entrada.segurando('pular')) {
      teto.carga = Math.min(1, teto.carga + dt / 0.35);
    } else if (teto.carga > 0) {
      teto.vh = 4.4 + 2.2 * teto.carga;
      teto.carga = 0;
      som.tocar('pulo');
    }

    const proxima = ESCOTILHAS[teto.escotilha];
    if (proxima !== undefined && teto.s > proxima - RAIO_DA_ESCOTILHA) {
      const desvio = Math.abs(Math.sin(teto.a) * TANQUE.raio);
      if (teto.h < ALTURA_DA_ESCOTILHA && desvio < RAIO_DA_ESCOTILHA) {
        teto.vs = 1.5;
        teto.vh = 3.2;
        teto.h = ALTURA_DA_ESCOTILHA;
        teto.tropeco = 1;
        som.tocar('lataria', { volume: 0.9, tom: 0.9 });
        camera.tremer(0.5);
        entrada.vibrar(0.8, 0.2);
        ctx.congelar(0.05);
        if (!placar.ferir(0.08)) acabou = true;
      } else {
        placar.somar(100);
      }
      teto.escotilha++;
    }

    pontoDoTeto(carretaZ, vale, teto.s, teto.a, prancha.posicao);
    prancha.posicao.y += teto.h;
    agora.posicao.copy(prancha.posicao);
    q.setFromAxisAngle(FRENTE, -teto.a * 0.8 + teto.va * 0.12);
    agora.giro.copy(q);
    // Prancha atravessada no teto, com o peito para quem olha.
    q.setFromAxisAngle(CIMA, ATRAVESSADA + teto.giro + (prancha.trocada ? Math.PI : 0));
    agora.giro.multiply(q);

    if (prancha.posicao.z > TUNEL + 1 && !noTunel) entrarNoTunel();
  }

  function entrarNoTunel(): void {
    noTunel = true;
    painel.cabecas(personagem.id);
    som.tocar('zunido', { volume: 0.7, tom: 0.5 });
    tela.cortar(0, vistaNoTunel(0));
    camera.cortar();
    cinema.comecar({
      duracao: NO_TUNEL,
      aoAcabar() {
        placar.devolverTempo(20);
        ctx.concluir();
      },
    });
  }

  function passoDoTombo(dt: number): void {
    animacaoDeTombo += dt;
    // O corpo escorrega e para; quem o segura é o próprio terreno.
    const p = prancha.posicao;
    const vel = prancha.velocidade;
    vel.y -= GRAVIDADE * dt;
    if (noBuraco) {
      // A parede da fenda não é ladeira: o corpo bate nela e continua caindo, sem entrar na rocha.
      for (const lado of [-1, 1]) {
        if (relevo.altura(p.x, p.z + lado * 0.9) > p.y + 1.2) vel.z = -lado * Math.max(1.5, Math.abs(vel.z) * 0.3);
      }
    }
    p.addScaledVector(vel, dt);
    const chao = relevo.altura(p.x, p.z);
    if (p.y < chao || p.z > PENHASCO - 4) {
      p.y = Math.max(p.y, chao);
      relevo.normal(p.x, p.z, v);
      vel.addScaledVector(v, -vel.dot(v)).multiplyScalar(Math.exp(-3.2 * dt));
      if (vel.lengthSq() > 9 && sorteio.chance(0.7)) borrifar(4, 2.4);
    }
    p.z = Math.min(p.z, PENHASCO - 3);
    prancha.giro = prancha.mortal = 0;
    agora.posicao.copy(p);
    const gira = 9 * (1 - Math.exp(-animacaoDeTombo * 1.5));
    q.setFromAxisAngle(CIMA, prancha.rumo);
    agora.giro.copy(q);
    q.setFromAxisAngle(ESQUERDA, gira);
    agora.giro.multiply(q);
    v.set(0, 0.55, 0).applyQuaternion(agora.giro);
    agora.posicao.sub(v).setY(agora.posicao.y + 0.5);
    if (tempo > 1.25) {
      if (acabou) ctx.falhar();
      else recomecar();
    }
  }

  function linhas(): void {
    const p = prancha.posicao;
    // A abertura mostra as coordenadas; depois, altitude e tempo, como no clipe.
    if (momento === 'abertura' || (momento === 'descida' && p.z < 60)) {
      painel.linhas([
        [(460 + p.z * 0.9).toFixed(1), 'X-COORD'],
        [(375.3 + p.x * 0.9).toFixed(1), 'Y-COORD'],
        [(114.5 - (p.y - topo) * 0.5).toFixed(1), 'Z-COORD'],
      ]);
      return;
    }
    const altitude = momento === 'teto' ? 94 : Math.max(94, ((p.y - vale) / (topo - vale)) * 10400 + 94);
    painel.linhas([
      [String(Math.round(altitude)).padStart(5, '0'), 'ALTITUDE'],
      ['16980', 'MAX'],
      ['17°', 'TEMP'],
      [`-${Math.round(2 + prancha.rapidez * 0.35)}°`, 'WIND CHL'],
    ]);
  }

  function acender(qual: Sol): void {
    if (sol === qual) return;
    sol.visible = false;
    qual.visible = true;
    sol = qual;
    // Luz nova, sombra nova: sem isto o corpo levaria um instante para se acertar com ela.
    solAqui = luzAqui();
  }

  /** Caindo do penhasco, o sol da crista gira até o do vale: sem corte, ninguém pode ver a troca. */
  function virarOSol(): void {
    if (sol === solDoVale) return;
    const k = degrau(0, 1.1, tempo);
    sol.apontar(v.lerpVectors(SOL, SOL_DO_VALE, k));
    if (k === 1) acender(solDoVale);
  }

  const luzAqui = () => relevo.luzDoSol(visto.x, visto.y + 1, visto.z, sol.direcao);

  function pintarAmbiente(dt: number): void {
    const z = visto.z;
    let i = 0;
    while (i + 2 < TRECHOS.length && TRECHOS[i + 1]![0] < z) i++;
    const [z0, topo0, horizonte0, nevoa0, cobertura0] = TRECHOS[i]!;
    const [z1, topo1, horizonte1, nevoa1, cobertura1] = TRECHOS[i + 1]!;
    const t = limitar((z - z0) / (z1 - z0), 0, 1);
    const u = ceu.material.uniforms;
    (u['topo']!.value as Color).copy(cor.set(topo0)).lerp(cor2.set(topo1), t);
    (u['horizonte']!.value as Color).copy(cor.set(horizonte0)).lerp(cor2.set(horizonte1), t);
    u['cobertura']!.value = misturar(cobertura0, cobertura1, t);
    nevoa.color.copy(cor.set(nevoa0)).lerp(cor2.set(nevoa1), t);
    const breu = degrau(PENHASCO + 4, PENHASCO + 40, z);
    u['forcaDoSol']!.value = 1 - breu;
    // O disco no céu só muda de lugar depois de apagado.
    (u['sol']!.value as Vector3).copy(breu < 1 ? (sol === solDeLado ? SOL_DE_LADO : SOL) : SOL_DO_VALE);
    cordilheira.material.uniforms['claro']!.value = misturar(1, 0.12, breu);
    cordilheira.material.uniforms['noite']!.value = 1 - degrau(TROCA_DO_SOL, CRISTA - 30, z);
    ceu.material.uniforms['deslocar']!.value += dt * 0.0012;

    // A luz do jogador é a do lugar onde ele está; o cenário desfaz isso no material.
    const noTunel = degrau(TUNEL - 6, TUNEL + 6, z);
    if (momento === 'queda') virarOSol();
    const claro = momento === 'teto' || momento === 'queda' ? 1 : luzAqui();
    solAqui = aproximar(solAqui, claro, 9, dt);
    const forca = Math.max(0.14, solAqui);
    sol.intensity = (sol === solDeLado ? FORCA_DE_LADO : FORCA_DO_SOL) * Math.PI * (sol === solDoVale ? misturar(1, 0.3, noTunel) : forca);
    solDoVale.color.set('#fff4e2').lerp(cor.set('#ff9a3c'), noTunel);
    // No vale a única luz é a do tubo: a sombra fica quase preta.
    ambiente.intensity = Math.PI * misturar(0.3, 0.13, degrau(PENHASCO + 70, PENHASCO + 125, z));
    // O sulco não recebe luz: escurece junto com o lugar.
    rastro.material.color.setScalar(misturar(0.3, 1, solAqui));
    desfazer.value = sol === solDoVale ? 1 : 1 / forca;
  }

  function filmarAbertura(alfa: number, dt: number): void {
    const t = noDesenho(cinema.tempo, alfa);
    const p = visto;
    const alvo = w;
    if (t < 1.25) {
      // Por cima do ombro, com o morro na frente.
      v.set(p.x + 0.75 - t * 0.12, p.y + 1.55, p.z - 1.25 + t * 0.1);
      alvo.set(p.x - 0.35, p.y + 1.42, p.z + 3);
      camera.mirar({ posicao: v, olhar: alvo, campo: 52, taxa: Infinity }, dt);
    } else if (t < 2.5) {
      // Rosto de frente, com a neve atrás.
      const k = t - 1.25;
      personagem.posicaoDoOsso('cabeca', alvo);
      v.set(alvo.x - 0.95 + k * 0.12, alvo.y + 0.1, alvo.z + 1.5 - k * 0.2);
      alvo.set(alvo.x - 0.3, alvo.y - 0.2, alvo.z);
      camera.mirar({ posicao: v, olhar: alvo, campo: 46, taxa: Infinity }, dt);
    } else {
      tela.mirar(camera, p, rumoVisto, vistaDaDescida(4, false, 0), { chao: chaoDaCamera }, dt);
    }
  }

  /** Sempre atrás. Nos apertos entre as pedras ela recua e sobe um pouco, para a passagem caber na tela. */
  function vistaDeCostas(): Vista {
    const vista = vistaDaDescida(prancha.rapidez, prancha.noAr, prancha.tempoNoAr, inclinado);
    const { z } = visto;
    const aperto = Math.max(...APERTOS.map(([de, ate]) => degrau(de - 30, de + 5, z) * (1 - degrau(ate - 10, ate + 20, z))));
    vista.distancia += aperto * 0.7;
    vista.altura += aperto * 0.6;
    return vista;
  }

  /** Na chegada a câmera vai de trás dele para o lado, com as lâmpadas correndo no fundo. */
  const vistaNoTunel = (t: number): Vista => ({ volta: misturar(0.35, 1, degrau(0, NO_TUNEL, t)), distancia: 2.4, altura: 0.7, mira: 0.72, desvio: 0.42, campo: 62 });

  function filmar(alfa: number, dt: number): void {
    if (momento === 'abertura') return filmarAbertura(alfa, dt);
    if (momento === 'teto') {
      const vista = cinema.ativa ? vistaNoTunel(noDesenho(cinema.tempo, alfa)) : VISTA_DO_TETO;
      return tela.mirar(camera, visto, 0, vista, { taxa: cinema.ativa ? 12 : 3, forro: forroDoTunel }, dt);
    }
    // Na beira a lente ainda está em cima da neve, não dentro dela.
    if (momento === 'queda') return tela.mirar(camera, visto, 0, VISTA_DA_QUEDA, { taxa: 2.2, chao: chaoDaCamera, folga: 0.3 }, dt);
    const { rapidez, noAr } = prancha;
    const treme = limitar((rapidez - 20) / 14, 0, 1) * 0.035;
    if (!noAr && treme) camera.tremer(treme * dt * 12);
    const chao = chaoDaCamera;
    const velocidadeY = prancha.velocidade.y;
    if (cinema.ativa) {
      // Quem vem devagar fica no primeiro plano: o segundo não pode ser um pisco.
      if (visto.z > PLANOS_DO_ARCO[planoDoArco]!.ate && CENA_DO_ARCO - cinema.tempo > 0.8) {
        tela.cortar(prancha.rumo, PLANOS_DO_ARCO[++planoDoArco]!.vista);
        camera.cortar();
      }
      const { vista, folga } = PLANOS_DO_ARCO[planoDoArco]!;
      return tela.mirar(camera, visto, prancha.rumo, vista, { chao, velocidadeY, folga }, dt);
    }
    // No tombo a câmera fica onde estava: a batida vira a prancha, não a vista.
    if (momento === 'descida') rumoDaCamera = prancha.rumo;
    const vista = noBuraco ? VISTA_DO_BURACO : vistaDeCostas();
    tela.mirar(camera, visto, rumoDaCamera, vista, { taxa: noBuraco ? 6 : 3, rolagem: -inclinado * 0.11, chao, velocidadeY, livre: noBuraco ? () => false : cabeALente }, dt);
  }

  /** Se a lente cabe ali sem entrar numa copa nem ter de subir muito por cima de uma pedra. */
  const cabeALente = (x: number, y: number, z: number): boolean =>
    chaoDaCamera(x, z) < y + 1 && !(arvores.get(Math.floor(z / 8)) ?? []).some(o => Math.hypot(x - o.x, z - o.z) < o.altura * 0.2 + 0.4);

  /** A lente nunca sobe além do tijolo. A folga abre antes da boca, para a câmera descer sem degrau. */
  const forroDoTunel = (x: number, z: number) =>
    vale + alturaDaAbobada(Math.min(Math.abs(x), 7)) - 0.8 + 6 * (1 - degrau(BOCA - 14, BOCA - 1, z));

  /** Põe corpo e prancha em cima do que há embaixo dela, medindo a sola de ponta a ponta. */
  function assentarPrancha(raiz: Object3D): void {
    const noTanque = momento === 'teto' || momento === 'queda';
    const z0 = carreta.position.z;
    const falta = enterrada(tabua, noTanque
      ? s => (s.z > z0 && s.z < z0 + TANQUE.comprimento ? vale + chapaDoTanque(s.z - z0, s.x) - s.y : -Infinity)
      : s => relevo.altura(s.x, s.z) - s.y);
    const { z } = raiz.position;
    const naFenda = !!relevo.fendaEm(z - 2) || !!relevo.fendaEm(z + 2);
    raiz.position.y += limitar(falta + FOLGA_DA_SOLA, 0, naFenda ? SUBIDA_NA_FENDA : SUBIDA_DA_SOLA);
  }

  /** A neve com as pedras em cima: a câmera passa por cima delas, nunca por dentro. */
  function chaoDaCamera(x: number, z: number): number {
    let y = relevo.alturaTapada(x, z);
    for (const o of pedras.get(Math.floor(z / 8)) ?? []) {
      // Em rampa, começando antes da pedra: a prumo, a lente daria um pulo ao cruzar a beira.
      const perto = (o.raio + 1.5 - Math.hypot(x - o.x, z - o.z)) / (o.raio * 0.6 + 1.5);
      if (perto > 0) y = Math.max(y, misturar(y, o.y + o.altura, Math.min(1, perto)));
    }
    return y;
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      percurso = sortearPercurso(relevo, semente);
      for (const o of percurso.obstaculos) {
        const [faixas, em] = o.tipo === 'pedra' ? [pedras, o.raio + 1.5] : [arvores, 3];
        for (let n = Math.floor((o.z - em) / 8); n <= Math.floor((o.z + em) / 8); n++) faixas.set(n, [...(faixas.get(n) ?? []), o]);
      }
      await pausa(0.15);
      const material = materialDaMontanha();
      deFora.push(criarTerreno(relevo, material), criarMorros(relevo, material));
      await pausa(0.5);
      deFora.push(criarPedras(relevo, percurso, material));
      await pausa(0.7);
      deFora.push(criarPinheiros(relevo, percurso), criarBalizas(relevo, semente), criarArcos(relevo, material));
      await pausa(0.8);
      criarColisores(ctx.fisica.mundo, ctx.fisica.RAPIER, relevo, percurso);
      ceu = criarCeu({ topo: '#141d5c', horizonte: '#4a55a8', sombraDaNuvem: '#6f7fc4', sol: SOL_DE_LADO, repeticao: 2 });
      cordilheira = criarCordilheira();
      carreta = criarCarreta();
      carreta.visible = false;
      rastro = new Rastro();
      deFora.push(ceu, cordilheira, rastro);
      const fundoDoVale = criarVale(relevo, material);
      cena.add(...deFora, fundoDoVale, carreta);
      deFora.push(fundoDoVale.getObjectByName('paredao')!);
      for (const s of [solDeLado, solDaCrista, solDoVale]) cena.add(s, s.target);
      pararFlocos(flocos.material, BOCA);
      cena.add(ambiente, rebatida, contorno, flocos, borrifo, lente);
      solDaCrista.visible = solDoVale.visible = false;
      cena.fog = nevoa;
      for (const lugar of percurso.estrelas) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.y, lugar.z);
        estrelas.push(e);
        cena.add(e);
      }
      tabua = criarPrancha();
      (personagem.osso('encaixe_pes') ?? personagem.raiz).add(tabua);
      cena.add(personagem.raiz);
      sons = { vento: som.continuo('vento'), neve: som.continuo('neve'), motor: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      prancha.por(relevo.centroEm(0), 0, rumoDaPista(0), 0);
      rumoVisto = prancha.rumo;
      posar(1);
      guardar();
      guardar();
      visto.copy(agora.posicao);
      solAqui = relevo.luzDoSol(visto.x, visto.y + 1, visto.z, SOL_DE_LADO);
      tela.cortar(prancha.rumo);
      olhar.limites = OLHAR_NA_PRANCHA;
      momento = ctx.quieto ? 'descida' : 'abertura';
      if (!ctx.quieto) cinema.comecar({ duracao: ABERTURA, aoAcabar: largar });
      painel.localizar(LONGITUDE, LATITUDE, malha);
      personagem.misturar({ prancha_base: 1 }, 0);
    },

    passo(dt) {
      guardar();
      tempo += dt;
      controles.modo(cinema.ativa ? null : momento === 'teto' ? 'no teto' : momento === 'descida' || momento === 'queda' ? momento : null);
      if (momento === 'descida') passoDaDescida(dt);
      else if (momento === 'queda') passoDaQueda(dt);
      else if (momento === 'teto') passoDoTeto(dt);
      else if (momento === 'tombo') passoDoTombo(dt);

      if (momento === 'abertura' || momento === 'descida' || momento === 'queda') posar(dt);
      if (acabou && momento !== 'tombo') ctx.falhar();
      animar();
      linhas();
      for (const e of estrelas) e.rotation.y += dt * 2.6;

      const { rapidez, noAr, quina, freando } = prancha;
      const v01 = limitar(rapidez / 32, 0, 1);
      const noTeto = momento === 'teto';
      sons.vento.ajustar(noTeto ? 0.3 : v01 ** 1.6 * 0.55 + (noAr ? 0.12 : 0), 0.75 + v01 * 0.8);
      sons.neve.ajustar(noAr || noTeto || momento === 'tombo' ? 0 : v01 * 0.14 + (Math.abs(quina) * 0.32 + freando * 0.5) * Math.min(1, rapidez / 12), 0.8 + v01 * 0.45);
      sons.motor.ajustar(noTeto ? 0.4 : momento === 'queda' ? degrau(2, 4.2, tempo) * 0.3 : 0, 1);

      const grau = ((prancha.rumo + prancha.giro + teto.giro) * 180) / Math.PI;
      malha.angulo = (((180 - grau) % 360) + 360) % 360;
      malha.velocidade = noTeto ? 0 : rapidez * 3.2;
      malha.nivel = limitar((agora.posicao.y - vale) / (topo - vale), 0.02, 0.98);
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      // Acabou de voltar de um tombo: pisca enquanto está protegido.
      raiz.visible = !(momento === 'descida' && protegido > 0.4 && Math.floor(protegido * 12) % 3 === 2);
      visto.copy(raiz.position);
      if (momento === 'descida' && prancha.mortal) visto.lerpVectors(antes.posicao, prancha.posicao, 1);
      carreta.position.set(0, vale, carretaZ - VELOCIDADE_DA_CARRETA * (1 - alfa) * (1 / 60));
      personagem.atualizar(dt);
      assentarPrancha(raiz);
      flocos.atualizar(dt);
      borrifo.atualizar(dt);
      pintarAmbiente(dt);
      filmar(alfa, dt);

      const c = camera.three.position;
      const dentro = c.z > TUNEL + 3;
      for (const o of deFora) o.visible = !dentro;
      cordilheira.position.set(c.x, c.y - 20, c.z);
      const { rumo } = prancha;
      v.set(visto.x + Math.sin(rumo) * 22, visto.y, visto.z + Math.cos(rumo) * 22);
      sol.seguir(v);
      const deFrente = momento === 'abertura' ? 2.4 : sol === solDaCrista ? 0.75 : 0.5;
      rebatida.intensity = deFrente * misturar(1, 0.55, solAqui * (sol === solDeLado && momento !== 'abertura' ? 1 : 0));
      rebatida.position.copy(visto).lerp(c, 0.62).setY(Math.max(visto.y + 1.5, misturar(visto.y + 1, c.y, 0.62)));
      const doArco = visto.z - ARCOS[0]!;
      // Sobe aos poucos: na chegada ainda há sol e a pele estouraria.
      contorno.intensity = misturar(4 * degrau(-40, -30, doArco), 11, degrau(-13, -1, doArco)) * (1 - degrau(9, 18, doArco));
      v.set(visto.x - c.x, 0, visto.z - c.z).normalize();
      contorno.position.set(visto.x - v.x * 0.5 + v.z * 2.2, visto.y + 1.6, visto.z - v.z * 0.5 - v.x * 2.2);
      Object.assign(malha.olho, { x: visto.x, y: visto.y + 1, z: visto.z, rumo: momento === 'teto' ? 0 : rumo });
      if (sol === solDaCrista) lente.atualizar(camera.three, relevo.luzDoSol(c.x, c.y, c.z, SOL), dt);
      else lente.visible = false;
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
      desfazer.value = 1;
    },

    piloto() {
      if (cinema.ativa) return {};
      const p = prancha.posicao;
      if (momento === 'teto') {
        const proxima = ESCOTILHAS[teto.escotilha] ?? Infinity;
        const falta = proxima - RAIO_DA_ESCOTILHA - teto.s;
        return { x: limitar(teto.a * 5, -1, 1), pular: falta > 1 && falta < 3.4 };
      }
      if (momento !== 'descida') return {};
      // Pula de vez em quando, para o robô também passar pelos pousos.
      const pular = !prancha.noAr && Math.floor(p.z / 40) % 4 === 1 && p.z % 40 < 14;
      return { ...guiar(), pular };
    },
  };

  /** Vira para o corredor livre, no chão e no ar. */
  function guiar() {
    const p = prancha.posicao;
    const frente = p.z + 7 + prancha.rapidez * 0.55;
    const u = frente > 60 && frente < PENHASCO - 60 ? corredorEm(frente, semente, relevo.larguraEm(frente)) : 0;
    const rumo = Math.atan2(relevo.centroEm(frente) + u - p.x, frente - p.z);
    if (prancha.noAr) {
      // No ar o lado também empurra: gira para onde fica o corredor.
      const chegando = prancha.tempoAteOChao();
      const gira = chegando > 0.8;
      const z = p.z + prancha.velocidade.z * chegando;
      const sobra = p.x + prancha.velocidade.x * chegando - relevo.centroEm(z) - corredorEm(z, semente, relevo.larguraEm(z));
      if (gira) ladoDoGiro ||= Math.sign(sobra) || 1;
      return { x: gira ? ladoDoGiro : 0, y: 0, acao: gira && prancha.tempoNoAr > 0.3 };
    }
    ladoDoGiro = 0;
    const erro = giroCurto(prancha.rumo, rumo);
    return { x: limitar(-erro * 3.2, -1, 1), y: prancha.rapidez > 27 ? -0.4 : 0, acao: false };
  }
}
