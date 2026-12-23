import { Fog, Group, PointLight, type Texture, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar, TAU } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { criarEstrela } from '../../motor/estrela';
import { noDesenho } from '../../motor/laco';
import { luzAmbiente, Sol } from '../../motor/luz';
import { OLHAR_A_PE } from '../../motor/olhar';
import { Sismografo } from '../../motor/painel/instrumentos';
import type { Personagem } from '../../motor/personagem';
import type { Contexto, Fase, IdPersonagem } from '../../motor/tipos';
import { lavaLisa } from '../centro/lava';
import { Perseguidora, type Vista } from '../floresta/camera';
import { type Abalo, Abalos, ALTO_DA_TORRE } from './abalos';
import { Chao, FUNDO_DA_RACHA, type Racha } from './chao';
import { criarPredios, type Ondulado, type Tombado, type Tombo } from './cidade';
import { ABERTURA, abertura, caminhoLivre, CORRIDA_DA_ABERTURA, deFrente, DO_ONIBUS, doOnibus, entre, entreCarros, NO_VAO, PARA_CIMA, porCimaDosCarros, vistaDeCostas } from './camera';
import { Corredor, type Ordens, type Pe, piso, PULO, TROTE } from './corredor';
import { Destrocos, type Efeitos } from './destrocos';
import { chamarOsQuatro, endireitar, passada, piscar, protegerACabeca, separarMateriais, sombraDeUmLado } from './elenco';
import { Entulho } from './entulho';
import { criarFachadas } from './fachadas';
import { criarLava } from './lava';
import { carregarTextura, CEU, comum, NEBLINA, pintarGrao, SOL } from './materiais';
import { criarMobiliario } from './mobiliario';
import { onda, ondaEm } from './onda';
import { Pedestres } from './pedestres';
import { pilotar } from './piloto';
import { Cacos, Poeira } from './poeira';
import { Faiscas } from '../ponte/faiscas';
import { noCaminho, QUEDA_DO_PREDIO, ROSCA, sortearPercurso } from './roteiro';
import { ensinarSons } from './sons';
import { FASE_DA_FENDA, FENDA, MARGEM, naReta, noMundo, PAREDE, ruaEm, TRECHOS } from './trajeto';

/** O que a câmera mostra enquanto o jogador só assiste. */
type CenaAssistida = 'abertura' | 'onibus' | 'fim';
type Momento = 'corrida' | 'buraco' | 'fenda' | 'desmaio';

const LONGITUDE = -118.25;
const LATITUDE = 34.05;
/** Metro da primeira rua em que o jogador assume. */
const COMECO = 4;
/** Metros antes e depois da esquina em que um corredor passa a vez para o outro. */
const TROCA = { de: -9, ate: 5 };
/** De quantos metros mais atrás BUCK e DUTCH vêm: entram pela borda do quadro, em vez de aparecer nele. */
const DE_TRAS = 5;
/** Metros antes da fenda em que a cinemática do fim começa: DUTCH vai sozinho e a câmera sobe. */
const SOZINHO = 27;
const MEIA_FENDA = 8.5;
/** Queda na fenda: quanto o corpo gira para a frente, em quantos segundos e em volta de que altura. */
const MERGULHO = { giro: 2.55, dura: 0.55, quadril: 0.97 };
/** Até onde se vai na calçada do prédio que tombou: dali para fora a parede inclinada pega a cabeça. */
const DEBAIXO_DO_TOMBADO = 6.3;
/** Força do terremoto em cada rua. */
const RICHTER = [3.3, 5.1, 6.4, 7.6];

/** Corrida pela avenida enquanto a cidade desaba. Cada rua é de um dos quatro. */
export default function terremoto(ctx: Contexto): Fase {
  const { cena, camera, cinema, olhar, entrada, controles, painel, placar, som, semente, sorteio } = ctx;
  const percurso = sortearPercurso(semente);
  const abalos = new Abalos(percurso.perigos);
  const quem = new Corredor();
  const postes: Pe[] = [];
  const sismografo = new Sismografo();
  const tela = new Perseguidora();
  const estrelas = percurso.estrelas.map(e => ({ ...e, pega: false, malha: criarEstrela() }));
  const sol = new Sol({ direcao: SOL, sombra: 56, forca: 0.9, cor: '#fff2dc' });
  const ambiente = luzAmbiente('#a2acd8', 0.5);
  const lanterna = new PointLight('#fff0e0', 7, 9, 1.2);
  const brasa = new PointLight('#ff7a1e', 0, 9, 1.3);
  const ruas: Group[] = [];
  const chaos: Chao[] = [];
  /** A estrela que ele quase alcança lá embaixo: só cenário, não conta ponto. */
  const doFundo = criarEstrela();
  let quatro: Record<IdPersonagem, Personagem>;
  let grao: Texture;
  let destrocos: Destrocos;
  let poeira: Poeira;
  let cacos: Cacos;
  let entulho: Entulho;
  let faiscas: Faiscas;
  let pedestres: Pedestres;
  let fenda: Racha;
  let sons: Record<'terra' | 'vento', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'corrida';
  let assistindo: CenaAssistida | null = null;
  let tempo = 0;
  let desdeOComeco = 0;
  let rua = 0;
  let prejuizo = 0.54;
  let empuxo = 122.9;
  let forca = 3.3;
  let surto = 0;
  let susto = 0;
  let passo = 0;
  let marcado = 0;
  let avisado = 0;
  let quedaDoPredio = 0;
  let inclina = 0;
  let desmaiou = false;
  /** Quanto a câmera já subiu para ele atravessar a fila de carros. */
  let sobe = 0;
  /** A cinemática acabou de entrar: o plano dela nasce no lugar. */
  let cortouAgora = true;
  /** Quando a onda que corre agora saiu, de onde e com que altura. */
  const crista = { desde: -99, de: 0, altura: 0, proxima: 2.5 };
  const antes = { s: 0, u: 0, y: 0, t: 0 };
  const agora = { s: 0, u: 0, y: 0, t: 0 };
  /** Quem já passou a vez e ainda está na tela. */
  const saindo = { id: null as IdPersonagem | null, s: 0, u: 0, y: 0, t: 0, antes: { s: 0, u: 0, y: 0 } };
  const visto = new Vector3();
  const foco = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const lugar = { x: 0, z: 0, rumo: 0 };
  const olha = { rumo: 0 };

  ensinarSons(som);

  /** Colada no corpo, a câmera multiplica qualquer tranco: aqui ele vale menos que nas outras fases. */
  const tremer = (quanto: number) => camera.tremer(quanto * 0.66);

  /** De 1 a 0: quanto falta para quem recebeu a vez chegar ao meio da rua. */
  const chegando = (s: number) => (rua > 0 ? degrau(TROCA.ate, TROCA.de, s - TRECHOS[rua]!.de) : 0);
  /** Metros por segundo de quem passou a vez. */
  const rapidezDeSaida = () => misturar(TROTE + 0.9, 3, degrau(1.2, 3, saindo.t));
  const daVez = () => quatro[TRECHOS[rua]!.rua.quem];
  const ponto = (s: number, u: number, y: number, alvo = v) => {
    noMundo(s, u, lugar);
    return alvo.set(lugar.x, y, lugar.z);
  };

  function trocar(): void {
    const t = TRECHOS[rua + 1];
    if (!t || quem.s < t.de + TROCA.de) return;
    saindo.id = TRECHOS[rua]!.rua.quem;
    Object.assign(saindo, { s: quem.s, u: quem.u, y: quem.y });
    Object.assign(saindo.antes, { s: antes.s, u: antes.u, y: antes.y });
    saindo.t = 0;
    rua++;
    prejuizo += 0.3;
    const id = t.rua.quem;
    painel.cabecas(id);
    painel.aviso(`GO, ${quatro[id].id.toUpperCase()}!`, 1.6);
    som.tocar('zunido', { volume: 0.7 });
    quatro[id].raiz.visible = true;
    quatro[id].misturar({ correr: 1 }, 0);
    placar.somar(250);
    if (id === 'ray') verOOnibus();
  }

  /** Corta de volta para as costas de quem corre. */
  function paraAsCostas(): void {
    assistindo = null;
    olhar.zerar();
    camera.cortar();
    tela.cortar(visto, olha.rumo, vista());
  }

  /** Quem pula a cena cai num ponto em que já comanda: o corte esconde o avanço. */
  function adiantar(s: number): void {
    if (quem.s >= s) return;
    quem.s = s;
    gravar();
    Object.assign(antes, agora);
    ponto(quem.s, quem.u, quem.y, visto);
    olha.rumo = agora.t;
  }

  function abrir(): void {
    assistindo = 'abertura';
    cinema.comecar({
      duracao: ABERTURA,
      aoAcabar(pulou) {
        if (pulou) adiantar(COMECO);
        paraAsCostas();
      },
    });
  }

  /** RAY entra de frente para a câmera, com o ônibus se desfazendo atrás dele. */
  function verOOnibus(): void {
    assistindo = 'onibus';
    cinema.comecar({
      duracao: DO_ONIBUS,
      aoAcabar(pulou) {
        if (pulou) {
          adiantar(TRECHOS[1]!.de);
          abalos.adiantarOnibus(quem);
        }
        paraAsCostas();
      },
    });
    // O corte já cai em RAY: MILO ficou para trás da câmera.
    quatro.milo.raiz.visible = false;
    saindo.id = null;
    camera.cortar();
    cortouAgora = true;
  }

  /** Dos últimos metros até o fundo da fenda ninguém comanda. */
  function verOFim(): void {
    assistindo = 'fim';
    cinema.comecar({
      aoAcabar() {
        placar.somar(1000);
        placar.devolverTempo(25);
        ctx.concluir();
      },
    });
  }

  function ferir(quanto: number): void {
    placar.ferir(quanto);
    if (placar.vida <= 0 && !desmaiou) {
      desmaiou = true;
      if (momento !== 'buraco') {
        momento = 'desmaio';
        tempo = 0;
        daVez().tocar('cair_no_chao', { transicao: 0.12 });
      }
    }
  }

  quem.aoTrombar = () => {
    som.tocar('batida', { volume: 0.8 });
    tremer(0.5);
    entrada.vibrar(0.9, 0.22);
    ctx.congelar(0.05);
    daVez().tocar('tropecar', { transicao: 0.06 });
    ferir(0.13);
  };
  function cairNaFenda(): void {
    momento = 'fenda';
    tempo = 0;
    som.tocar('grito');
    painel.cabecas(null);
    daVez().misturar({ queda_livre: 1 }, 0.5);
  }
  quem.aoCair = buraco => {
    if (momento === 'fenda') return;
    if (buraco.s === FENDA) return cairNaFenda();
    momento = 'buraco';
    tempo = 0;
    som.tocar('grito', { volume: 0.8 });
    tremer(0.3);
    daVez().misturar({ ar: 1 }, 0.15);
  };
  quem.aoPular = () => som.tocar('pulo', { volume: 0.6 });
  quem.aoRolar = () => {
    som.tocar('zunido', { volume: 0.4, tom: 1.3 });
    daVez().tocar('rolar', { transicao: 0.08, velocidade: 1.15 });
  };
  quem.aoPousar = impacto => {
    som.tocar('pouso', { volume: limitar(impacto / 14, 0.15, 0.8) });
    if (impacto < 4) return;
    tremer(limitar(impacto / 40, 0, 0.3));
    for (let i = 0; i < 5; i++) poeira.soltar(ponto(quem.s, quem.u, quem.y + 0.1), 0, 0.4, 0, 0.6, 0.6, 0.35);
  };

  abalos.aoComecar = a => {
    const { p } = a;
    prejuizo += 0.09;
    surto = 1;
    if (p.tipo === 'racha') {
      som.tocar('rasga');
      tremer(0.4);
    } else if (p.tipo === 'torre') {
      som.tocar('ronco');
      tremer(0.35);
      painel.aviso('LOOK OUT!', 1.4);
      susto = 1.8;
    } else if (p.tipo === 'onibus') som.tocar('buzina', { volume: 1 });
    else if (p.tipo === 'rosca') som.tocar('ronco', { tom: 1.5, volume: 0.8 });
    else if (p.tipo === 'predio') {
      som.tocar('ronco');
      susto = 2.4;
    } else if (p.tipo === 'viga') painel.aviso('ROLL!', 1.1);
    else if (p.tipo === 'vidro') painel.aviso(p.lado > 0 ? 'KEEP LEFT!' : 'KEEP RIGHT!', 1.6);
    else if (p.tipo === 'poste') som.tocar('lataria', { volume: 0.35, tom: 0.5 });
  };
  abalos.aoAssentar = a => {
    prejuizo += 0.11;
    surto = Math.max(surto, 0.8);
    if (Math.abs(a.p.s - quem.s) < 60) destrocos.assentar(a);
  };

  function ordens(): Ordens {
    const { x, y } = entrada.mover;
    return {
      x, y,
      pular: entrada.apertou('pular'),
      segurandoPulo: entrada.segurando('pular') || abalos.porDentro,
      rolar: entrada.apertou('acao'),
      disparar: entrada.segurando('especial') && quem.solto,
    };
  }

  /** Do pulo na rosquinha até a câmera, que vem atrás dele, também ter passado. */
  let noFuro = false;

  /** Pulo por dentro do furo: a altura é calculada para os pés passarem raspando a borda de baixo. */
  function pularNaRosca(o: Ordens): void {
    const a = abalos.achar('rosca');
    const d = a.p.s - quem.s;
    noFuro &&= d > -5.2;
    if (abalos.porDentro) {
      quem.u = aproximar(quem.u, 0, 6, 1 / 60);
      if (d < -2.4) {
        abalos.porDentro = false;
        placar.somar(500);
        painel.bonus('DONUT +500');
        som.tocar('bonus');
      }
      return;
    }
    if (!o.pular || quem.noAr || a.t < 0 || d < 2.8 || d > 9.5 || Math.abs(quem.u) > 4.2) return;
    const t = d / Math.max(6, quem.v);
    const pes = ROSCA.raio + ROSCA.tubo - ROSCA.furo + 0.22;
    o.pular = false;
    abalos.porDentro = noFuro = true;
    quem.saltar(Math.max(PULO, pes / t + 8.5 * t));
    camera.empurrar(5);
  }

  /** Uma onda sai lá da frente e corre pela rua na direção do jogador. */
  function ondular(): void {
    if (desdeOComeco < crista.proxima || desdeOComeco - crista.desde < 5.4) return;
    const { rumo } = TRECHOS[rua]!;
    const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
    noMundo(quem.s, 0, lugar);
    Object.assign(crista, { desde: desdeOComeco, de: lugar.x * dx + lugar.z * dz + 62, altura: 0.26 + rua * 0.06, proxima: desdeOComeco + sorteio.entre(5.6, 8) });
    onda.crista.value.set(dx, dz, crista.de, 0);
    som.tocar('ronco', { volume: 0.5, tom: 0.8 });
  }

  /** Pedaços caem o tempo todo em volta de quem corre, sem machucar. */
  function chover(dt: number): void {
    // O que cai vem das paredes: sai de cima e se espalha para o meio da rua.
    if (sorteio.chance(dt * (6 + rua * 2))) {
      const beira = sorteio.chance(0.5) ? 1 : -1;
      const [s, u] = [quem.s + sorteio.entre(5, 30), beira * (PAREDE - 0.6)];
      ponto(s, u, sorteio.entre(9, 22));
      ponto(s, 0, 0, w).sub(v).setY(0).normalize().multiplyScalar(sorteio.entre(0.5, 4.5));
      entulho.soltar(v, w.x, -4, w.z, 1.4);
    }
    // Pó saindo do pé das paredes.
    if (sorteio.chance(dt * 11)) poeira.soltar(ponto(quem.s + sorteio.entre(3, 34), (sorteio.chance(0.5) ? 1 : -1) * (PAREDE - 0.2), 0.3), 0, 0.9, 0, 2.2, 2, 0.32, 1.2);
    const vidro = abalos.achar('vidro');
    if (vidro.p.tipo === 'vidro' && vidro.t >= 0 && quem.s < vidro.p.ate + 4) {
      for (let i = 0; i < 3; i++) {
        const s = Math.max(quem.s - 4, misturar(vidro.p.s, vidro.p.ate, sorteio.valor()));
        cacos.soltar(ponto(s, vidro.p.lado * sorteio.entre(2.2, PAREDE - 0.4), sorteio.entre(6, 13)), 0, -5, 0, 1.6);
      }
      const embaixo = quem.s > vidro.p.s && quem.s < vidro.p.ate && quem.u * vidro.p.lado > 1.4;
      if (embaixo && desdeOComeco - marcado > 0.75) {
        marcado = desdeOComeco;
        som.tocar('vidraca', { volume: 0.7 });
        entrada.vibrar(0.4, 0.12);
        susto = 0.9;
        ferir(0.05);
      }
    }
  }

  function voltar(): void {
    const b = quem.caiu!;
    const s = b.s - b.meia - 6.5;
    let u = 0;
    for (const quer of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
      u = quer;
      if (!abalos.caixas.some(c => Math.hypot(c.s - s - 1, c.u - quer) < c.hs + c.hu + 0.6 && c.y0 < 1)) break;
    }
    quem.por(s, u, TROTE * 0.6);
    quem.protegido = 1.6;
    momento = 'corrida';
    tempo = 0;
    olhar.zerar();
    camera.cortar();
    gravar();
    Object.assign(antes, agora);
    tela.cortar(ponto(quem.s, quem.u, quem.y), agora.t, vista());
  }

  function gravar(): void {
    Object.assign(agora, { s: quem.s, u: quem.u, y: quem.y });
    noMundo(quem.s, quem.u, lugar);
    agora.t = lugar.rumo;
  }

  function passoDaCorrida(dt: number): void {
    const t = TRECHOS[rua]!;
    const faltaDaFenda = FENDA - quem.s;
    if (faltaDaFenda < SOZINHO && assistindo !== 'fim') verOFim();
    quem.solto = !cinema.ativa && !(quem.s > t.ate && t.rua.vira) && quem.s > t.de - 1;
    const o = ordens();
    if (quem.solto) pularNaRosca(o);
    else Object.assign(o, { x: 0, y: 0, disparar: false, rolar: false });
    abalos.passo(dt, quem);
    const buracos = fenda.meia > 0 ? [...abalos.buracos, { s: FENDA, meia: fenda.meia, fase: fenda.fase }] : abalos.buracos;
    const [s0, y0] = [quem.s, quem.y];
    quem.passo(dt, o, { caixas: abalos.caixas, buracos, postes });
    if (momento !== 'corrida') return;
    trocar();

    if (faltaDaFenda < SOZINHO + 8) {
      if (fenda.meia === 0) {
        som.tocar('rasga', { tom: 0.6 });
        som.tocar('ronco');
        tremer(0.7);
        surto = 1;
      }
      fenda.meia = Math.min(MEIA_FENDA, fenda.meia + dt * misturar(1.2, 4.4, degrau(0, 4, fenda.meia)));
      chaos[3]!.atualizar();
      tremer(dt * 0.8);
      const u = sorteio.entre(-PAREDE, PAREDE);
      for (const lado of [-1, 1]) {
        // Pouco pó: o que tem que aparecer é a rua se abrindo.
        if (sorteio.chance(0.4)) poeira.soltar(ponto(FENDA + lado * fenda.meia, u, 0.1), 0, 1.4, 0, 1.8, 1.1, 0.24);
        if (sorteio.chance(0.055)) entulho.soltar(ponto(FENDA + lado * (fenda.meia + 0.6), u, 0.3), 0, 1.5, 0, 1.5);
      }
    }

    const andou = quem.s - s0;
    if (Math.floor(quem.s / 10) !== Math.floor((quem.s - andou) / 10)) placar.somar(quem.v > 8.4 ? 30 : 20);
    if (!quem.noAr && y0 === quem.y && quem.rolando < 0) {
      const p = passo;
      passo += andou / 1.6;
      if (Math.floor(passo) !== Math.floor(p)) som.tocar('passo', { volume: 0.4 });
    }
    for (const a of abalos.todos) {
      if (a.passou || a.t < 0 || !a.p.gatilho || a.p.s - quem.s >= -1.9) continue;
      a.passou = true;
      esquivou(a);
    }
    // Quem parou na viga não entendeu o aviso: repete.
    const naViga = quem.v < 3 && abalos.todos.some(a => a.p.tipo === 'viga' && a.feito && a.p.s > quem.s && a.p.s - quem.s < 1.5);
    if (naViga && quem.tropeco > 1 && desdeOComeco - avisado > 2) {
      avisado = desdeOComeco;
      painel.aviso('ROLL!', 1.1);
    }
    for (const e of estrelas) {
      if (e.pega || Math.abs(e.s - quem.s) > 1.3 || Math.abs(e.u - quem.u) > 1.5 || Math.abs(e.y - quem.y - 0.9) > 1.7) continue;
      e.pega = true;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
    chover(dt);
    ondular();
    placar.curar(dt * 0.005);
    const predio = abalos.achar('predio');
    if (predio.t >= 0) {
      const k = limitar((quem.s - predio.p.s + QUEDA_DO_PREDIO.de) / (QUEDA_DO_PREDIO.de + QUEDA_DO_PREDIO.ate), 0, 1);
      if (quedaDoPredio < QUEDA_DO_PREDIO.engancha && k >= QUEDA_DO_PREDIO.engancha) enganchou(predio);
      if (quedaDoPredio < 1 && k >= 1) desabou(predio);
      quedaDoPredio = Math.max(quedaDoPredio, k);
    }
  }

  function esquivou({ p }: Abalo): void {
    if (p.tipo === 'vidro' || p.tipo === 'predio' || quem.tropeco < 1.4 || !noCaminho(p)) return;
    placar.somar(100);
  }

  /** Bateu na fachada da frente e ficou atravessado lá em cima. */
  function enganchou({ p }: Abalo): void {
    tremer(0.5);
    entrada.vibrar(0.7, 0.3);
    som.tocar('desaba', { tom: 0.8 });
    for (let d = -8; d <= 8; d += 4) {
      poeira.baque(ponto(p.s + d, -p.lado * (PAREDE - 0.6), 13), 1.8, 6);
      for (let i = 0; i < 8; i++) cacos.soltar(ponto(p.s + d, -p.lado * (PAREDE - 1), 13, w), 0, 1, 0, 4);
    }
  }

  function desabou({ p }: Abalo): void {
    surto = 1;
    prejuizo += 0.5;
    tremer(0.8);
    entrada.vibrar(1, 0.5);
    som.tocar('desaba', { tom: 0.6 });
    som.tocar('vidraca');
    for (let u = -10; u <= 10; u += 2.5) {
      poeira.baque(ponto(p.s + 6, u, 0.6), 2.4, 7);
      for (let i = 0; i < 12; i++) cacos.soltar(ponto(p.s + 7, u, 2.5, w), 0, 4, 0, 5);
      entulho.soltar(ponto(p.s + 8.5, u, 1, w), 0, 4, 0, 5);
    }
    painel.bonus('ESCAPED +500');
    placar.somar(500);
  }

  function animar(): void {
    const p = daVez();
    if (momento === 'corrida') {
      if (quem.noAr) p.misturar({ ar: 1 }, 0.12);
      else if (quem.rolando < 0 && quem.tropeco > 0.6) passada(p, Math.max(quem.v, 2) + (rua > 1 ? 3.5 * chegando(quem.s) : 0));
    }
    inclina = aproximar(inclina, limitar(quem.vu / 6, -1, 1), 8, 1 / 60);
  }

  const sacudir = () => (comum.forca.value = limitar((forca - 0.5) / 6.5, 0, 1));

  function medir(dt: number): void {
    surto = Math.max(0, surto - dt * 0.55);
    susto = Math.max(0, susto - dt);
    const alvo = Math.min(9.6, RICHTER[rua]! + surto * 1.9 + (fenda.meia > 0 ? 1.4 : 0) + Math.sin(desdeOComeco * 2.3) * 0.3);
    forca = aproximar(forca, alvo, 4, dt);
    sismografo.forca = forca;
    sacudir();
    empuxo = aproximar(empuxo, 110 + 100 * Math.sin(desdeOComeco * 3.1) * Math.sin(desdeOComeco * 1.3 + 1) + surto * 60, 6, dt);
    prejuizo += dt * 0.012;
    const s = Math.floor(desdeOComeco) + 4;
    painel.linhas([
      ['HLWOOD', 'EPICNTR'],
      [`$${prejuizo.toFixed(2)}BIL`, 'DAMAGE'],
      [Math.abs(empuxo).toFixed(1).padStart(5, '0'), 'THRUST'],
      [`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, 'DURATN'],
    ]);
    tremer(dt * (0.55 + comum.forca.value * 0.75));
  }

  function vista(): Vista {
    // No salto pela rosquinha a câmera também passa pelo furo.
    // Ele já desce do outro lado quando ela chega: ela fica no alto, longe da massa.
    if (noFuro) return { volta: 0, altura: 1.5 + 1.4 * degrau(0, 2, quem.s - abalos.achar('rosca').p.s), mira: 1.1, desvio: 0, distancia: 3.2, campo: 66 };
    const corre = degrau(TROTE + 0.6, 9.4, quem.v);
    const alto = assistindo === 'fim' ? degrau(FENDA - SOZINHO, FENDA - 8, quem.s) : 0;
    const abre = abertura(abalos.todos, quem.s);
    // Logo depois da rosquinha a rua inteira aparece por um instante.
    const rosquinha = abalos.achar('rosca').p.s;
    const respiro = degrau(rosquinha, rosquinha + 4, quem.s) * degrau(rosquinha + 16, rosquinha + 9, quem.s);
    const { t, p: { s: daTorre } } = abalos.achar('torre');
    const noVao = degrau(daTorre - 13, daTorre - 7, quem.s) * degrau(daTorre + 10, daTorre + 6, quem.s);
    const doPredio = abalos.achar('predio').p.s;
    const olhaParaCima = Math.max(degrau(0, 0.6, t) * degrau(3.1, 2.4, t), 0.7 * degrau(doPredio - 32, doPredio - 24, quem.s) * degrau(doPredio - 4, doPredio - 11, quem.s));
    const v = porCimaDosCarros(entre(entre(vistaDeCostas(Math.max(abre, respiro), corre), PARA_CIMA, olhaParaCima), NO_VAO, noVao), sobe * (1 - Math.max(olhaParaCima, noVao)));
    // Espremida por um carro ou uma parede, ela traz o corpo de volta para o meio do quadro.
    const aperto = 1 - tela.perto;
    Object.assign(v, { desvio: v.desvio * (1 - 0.8 * aperto), mira: misturar(v.mira, 1.2, aperto) });
    if (alto) return { ...v, altura: misturar(v.altura, 6.4, alto), distancia: misturar(v.distancia, 6.2, alto), mira: misturar(v.mira, 0.2, alto), campo: misturar(v.campo, 62, alto) };
    return v;
  }

  /** Na fenda o corpo vira de cabeça para baixo em volta do quadril, que segue na mesma queda. */
  function mergulhar(raiz: Personagem['raiz'], t: number): void {
    raiz.rotateX(MERGULHO.giro * degrau(0, MERGULHO.dura, t) + 0.16 * Math.sin(t * 3.1) * degrau(MERGULHO.dura, 1, t));
    w.set(0, MERGULHO.quadril, 0).applyQuaternion(raiz.quaternion);
    raiz.position.sub(w).y += MERGULHO.quadril;
  }

  function filmar(alfa: number, dt: number): void {
    if (momento === 'fenda') {
      // De cima, vendo a lava lá embaixo, enquanto ele cai de braços abertos.
      const k = degrau(0, 1.4, tempo);
      const t = TRECHOS[3]!;
      const [dx, dz] = [Math.sin(t.rumo), Math.cos(t.rumo)];
      // Ela entra atrás dele e gira, até a lava virar um risco em pé.
      const atras = misturar(6.6, 1.1, k);
      v.set(visto.x - dx * atras, misturar(6.4, Math.max(-8, visto.y) + 8.5, k), visto.z - dz * atras);
      w.set(visto.x + dx * 0.5, visto.y - 2 * k, visto.z + dz * 0.5);
      return camera.mirar({ posicao: v, olhar: w, campo: 60, rolagem: -1.15 * degrau(0.25, 1.9, tempo), taxa: 6, taxaOlhar: 12 }, dt);
    }
    // Girada para o lado, quem está por cima da fila de carros é ela.
    const deLado = olhar.volta ? quem.u + Math.sin(olhar.volta) * tela.vista.distancia : quem.u;
    sobe = aproximar(sobe, momento === 'corrida' ? Math.max(entreCarros(quem.s, quem.u), entreCarros(quem.s, deLado)) : 0, 9, dt);
    const alvo = momento === 'buraco' ? w.copy(visto).setY(Math.max(visto.y, -0.6)) : visto;
    if (assistindo === 'abertura' || assistindo === 'onibus') {
      const relogio = noDesenho(cinema.tempo, alfa);
      const plano = assistindo === 'abertura' ? deFrente(relogio / ABERTURA) : doOnibus(relogio / DO_ONIBUS, abalos.achar('onibus').p.lado);
      if (cortouAgora) tela.cortar(alvo, olha.rumo, plano);
      cortouAgora = false;
      return tela.mirar(camera, alvo, olha.rumo, plano, { taxa: 9, taxaDoRumo: 5, taxaDaAltura: 7 }, dt);
    }
    tela.mirar(camera, alvo, olha.rumo, vista(), {
      livre: noFuro ? undefined : caminhoLivre(quem, abalos.caixas, olhar.volta),
      // Encolhe em rampa: um carro que entra na frente dela não pode dar um tranco.
      encolhe: 2.6,
      // Pelo furo da rosquinha só passa a câmera que está reta atrás dele.
      gira: noFuro ? 0 : 1,
      taxa: assistindo === 'fim' ? 2 : misturar(3.4, 8, noFuro ? 1 : sobe), taxaDoRumo: 5, taxaDaAltura: noFuro ? 14 : 7, rolagem: inclina * 0.03,
    }, dt);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      grao = pintarGrao();
      const [pedra, relevo] = await Promise.all([carregarTextura('terremoto/estrato.webp'), carregarTextura('terremoto/estrato_relevo.webp')]);
      await pausa(0.2);
      const fachadas = criarFachadas();
      await pausa(0.5);
      const vidro = percurso.perigos.find(p => p.tipo === 'vidro')!;
      fenda = { s: FENDA - TRECHOS[3]!.de, meia: 0, fase: FASE_DA_FENDA, fundo: 34, pedras: true };
      const tombados: (Tombado & { s: number })[] = [];
      TRECHOS.forEach((t, i) => {
        const g = new Group();
        g.position.set(t.x, 0, t.z);
        g.rotation.y = t.rumo;
        const rachas: Racha[] = percurso.perigos
          .filter(p => p.tipo === 'racha' && ruaEm(p.s) === i)
          .map(p => ({ s: p.s - t.de, meia: 0, fase: p.s * 0.37, fundo: FUNDO_DA_RACHA }));
        if (i === 3) rachas.push(fenda);
        const chao = new Chao(i, { grao, pedra, relevo, lava: fundo => (fundo > 20 ? lavaLisa(grao, comum.tempo, true) : criarLava(grao, comum.tempo, 0.06)) }, rachas);
        const ondulado: Ondulado | null =
          i === 1 && vidro.tipo === 'vidro' ? { lado: vidro.lado, de: vidro.s - t.de, ate: vidro.ate - t.de }
          : i === 3 ? { lado: -abalos.achar('predio').p.lado as -1 | 1, de: 4, ate: 38 } : null;
        const queda = abalos.achar('torre').p;
        const tombos: Tombo[] = percurso.tombos.filter(x => ruaEm(x.s) === i).map(x => ({ d: x.s - t.de, lado: x.lado }));
        if (ruaEm(queda.s) === i) tombos.push({ d: queda.s - t.de, lado: -queda.lado as -1 | 1, corta: ALTO_DA_TORRE });
        const predios = criarPredios(i, fachadas, semente, ondulado, tombos);
        tombados.push(...predios.tombados.map(x => ({ ...x, s: x.d + t.de, fachada: [x.fachada[0] + t.de, x.fachada[1] + t.de] as [number, number] })));
        g.add(chao, predios, criarMobiliario(i, semente, percurso.perigos, postes));
        ruas.push(g);
        chaos.push(chao);
        cena.add(g);
      });
      await pausa(0.7);
      poeira = new Poeira(420, grao);
      cacos = new Cacos(420);
      entulho = new Entulho(ctx.fisica, 24, semente, grao);
      faiscas = new Faiscas(300);
      const efeitos: Efeitos = { poeira, cacos, faiscas, entulho, tremer, tocar: (nome, volume, tom = 1) => som.tocar(nome, { volume, tom }) };
      destrocos = new Destrocos(abalos, fachadas, efeitos, chaos, grao, tombados);
      destrocos.distancia = s => s - agora.s;
      cena.add(destrocos, poeira, cacos, faiscas, entulho);
      quatro = await chamarOsQuatro();
      for (const p of Object.values(quatro)) {
        separarMateriais(p.raiz);
        sombraDeUmLado(p.raiz);
        cena.add(p.raiz);
      }
      quem.beirada = (s, lado) => {
        const k = Math.max(...tombados.map(t => (t.lado === lado ? degrau(t.fachada[0] - 6, t.fachada[0] - 0.5, s) * degrau(t.fachada[1] + 5, t.fachada[1] + 0.5, s) : 0)));
        return misturar(MARGEM, DEBAIXO_DO_TOMBADO, k);
      };
      pedestres = new Pedestres(semente, percurso.perigos, quem.beirada);
      await pedestres.carregar(cena);
      await pausa(0.9);
      const ceu = criarCeu({ topo: CEU.topo, horizonte: CEU.horizonte, nuvem: '#eef2ff', sombraDaNuvem: '#a9b6ea', cobertura: 0.35, sol: SOL, repeticao: 2 });
      cena.add(ceu, sol, sol.target, ambiente, lanterna, brasa);
      cena.fog = new Fog(NEBLINA, 55, 330);
      for (const e of estrelas) {
        e.malha.position.copy(ponto(e.s, e.u, e.y));
        cena.add(e.malha);
      }
      doFundo.scale.setScalar(1.7);
      cena.add(doFundo);
      ctx.personagem.raiz.visible = false;
      cena.add(ctx.personagem.raiz);
      sons = { terra: som.continuo('motor'), vento: som.continuo('vento') };
      progresso(1);
    },

    iniciar() {
      olhar.limites = OLHAR_A_PE;
      tela.olhar = olhar;
      quem.por(ctx.quieto ? COMECO : COMECO - CORRIDA_DA_ABERTURA, 0, TROTE);
      sacudir();
      gravar();
      Object.assign(antes, agora);
      for (const [id, p] of Object.entries(quatro)) p.raiz.visible = id === 'milo';
      quatro.milo.misturar({ correr: 1 }, 0);
      painel.localizar(LONGITUDE, LATITUDE, sismografo);
      painel.cabecas('milo');
      painel.aviso('RUN!', 1.8);
      som.tocar('ronco');
      tremer(0.6);
      olha.rumo = agora.t;
      tela.cortar(ponto(quem.s, quem.u, quem.y, visto), agora.t, vista());
      if (!ctx.quieto) abrir();
    },

    passo(dt) {
      Object.assign(antes, agora);
      Object.assign(saindo.antes, { s: saindo.s, u: saindo.u, y: saindo.y });
      tempo += dt;
      controles.modo(momento === 'corrida' && quem.solto ? 'a pé' : null);
      desdeOComeco += dt;
      if (saindo.id) {
        // Passou a vez: ainda corre na frente da câmera até o outro chegar, e só então freia para a calçada.
        saindo.t += dt;
        const lado = TRECHOS[rua - 1]!.rua.vira;
        saindo.s += rapidezDeSaida() * dt;
        saindo.u = aproximar(saindo.u, lado * (MARGEM - 1.4), 1.3 * degrau(0.4, 1.5, saindo.t), dt);
        saindo.y = aproximar(saindo.y, piso(saindo.s, saindo.u), 12, dt);
        if (saindo.t > 4 || quem.s > TRECHOS[rua]!.de + 24) {
          quatro[saindo.id].raiz.visible = false;
          saindo.id = null;
        }
      }
      if (momento === 'corrida') passoDaCorrida(dt);
      else if (momento === 'buraco') {
        quem.passo(dt, { x: 0, y: 0, pular: false, segurandoPulo: false, rolar: false, disparar: false }, { caixas: [], buracos: abalos.buracos });
        if (tempo > 0.85) {
          som.tocar('batida', { volume: 0.7, tom: 0.7 });
          ferir(0.16);
          if (desmaiou) {
            momento = 'desmaio';
            tempo = 0;
          } else voltar();
        }
      } else if (momento === 'fenda') {
        quem.vy -= 9 * dt;
        quem.y += quem.vy * dt;
        quem.s = Math.min(FENDA, quem.s + Math.max(1.5, quem.v * Math.exp(-tempo * 1.2)) * dt);
        tremer(dt * 1.4);
        if (tempo > 2.1) cinema.terminar();
      } else {
        quem.v = aproximar(quem.v, 0, 5, dt);
        if (quem.caiu) quem.y -= 9 * dt;
        else {
          quem.s += quem.v * dt;
          quem.y = aproximar(quem.y, piso(quem.s, quem.u), 8, dt);
        }
        if (tempo > 1.4) ctx.falhar();
      }
      gravar();
      noMundo(quem.s, quem.u, lugar);
      entulho.passo(dt, lugar.x, quem.y, lugar.z, Math.sin(lugar.rumo) * quem.v, Math.cos(lugar.rumo) * quem.v);
      animar();
      medir(dt);
      sons.terra.ajustar(0.22 + comum.forca.value * 0.4, 0.4 + surto * 0.12);
      sons.vento.ajustar(momento === 'fenda' ? 0.6 : 0.1, 0.5);
    },

    desenhar(alfa, dt) {
      comum.tempo.value = desdeOComeco - (1 - alfa) / 60;
      onda.crista.value.z = crista.de - (comum.tempo.value - crista.desde) * 17;
      onda.crista.value.w = crista.altura * degrau(0, 0.7, comum.tempo.value - crista.desde);
      const [s, u] = [misturar(antes.s, agora.s, alfa), misturar(antes.u, agora.u, alfa)];
      const y = misturar(antes.y, agora.y, alfa);
      destrocos.distancia = x => x - s;
      destrocos.queda = quedaDoPredio;
      const p = daVez();
      const t = TRECHOS[rua]!;
      const chega = chegando(s);
      // Em RAY o corte já cai nele; para BUCK e DUTCH ela desliza de um para o outro.
      const desliza = rua === 1 ? 0 : chega;

      // A câmera desliza de um corredor para o outro enquanto os dois correm juntos.
      noMundo(s, u, lugar);
      const rumo = lugar.rumo;
      v.set(lugar.x, y, lugar.z);
      if (chega) naReta(rua, s - t.de - (rua > 1 ? DE_TRAS * chega : 0), u - TRECHOS[rua - 1]!.rua.vira * chega * 1.2, lugar);
      // Ele sobe e desce com a onda do chão; a câmera vai junto.
      visto.set(lugar.x, y + ondaEm(lugar.x, lugar.z), lugar.z);
      p.raiz.position.copy(visto);
      p.raiz.rotation.set(0, lugar.rumo - Math.atan2(misturar(0, quem.vu, 0.8), Math.max(3, quem.v)), 0);
      if (momento === 'fenda') mergulhar(p.raiz, tempo - (1 - alfa) / 60);
      ctx.personagem.raiz.position.copy(visto).lerp(v, chega);
      foco.copy(visto).lerp(v, desliza);
      olha.rumo = rumo + giroCurto(rumo, t.rumo) * (1 - desliza);
      endireitar();
      p.atualizar(dt);
      protegerACabeca(p, momento === 'corrida' && quem.rolando < 0 && !quem.noAr ? degrau(0, 0.5, susto) * 0.8 : 0);
      piscar(p.raiz, quem.protegido > 0 && quem.tropeco > 0.6 && Math.floor(quem.protegido * 12) % 3 === 2);
      if (saindo.id) {
        const outro = quatro[saindo.id];
        noMundo(misturar(saindo.antes.s, saindo.s, alfa), misturar(saindo.antes.u, saindo.u, alfa), lugar);
        outro.raiz.position.set(lugar.x, misturar(saindo.antes.y, saindo.y, alfa) + ondaEm(lugar.x, lugar.z), lugar.z);
        outro.raiz.rotation.y = lugar.rumo;
        passada(outro, rapidezDeSaida());
        outro.atualizar(dt);
      }

      const abertos = [...abalos.buracos.map(o => ({ s: o.s, meia: o.meia })), { s: FENDA, meia: fenda.meia }];
      pedestres.desenhar(dt, comum.tempo.value, { s, u }, abertos, camera.posicao);
      ruas.forEach((g, i) => (g.visible = Math.abs(i - rua) <= 1));
      destrocos.desenhar(alfa, dt, rua);
      for (const e of estrelas) {
        e.malha.visible = !e.pega && Math.abs(e.s - s) < 90;
        e.malha.rotation.y = (comum.tempo.value * 2.4) % TAU;
      }
      doFundo.visible = fenda.meia > 5;
      if (doFundo.visible) {
        doFundo.position.copy(ponto(FENDA + 0.9, momento === 'fenda' ? u : 0, -23));
        doFundo.rotation.set(-1.1, comum.tempo.value * 1.6, 0);
      }
      poeira.atualizar(dt);
      cacos.atualizar(dt);
      faiscas.atualizar(dt);
      entulho.desenhar(alfa);
      visto.copy(foco);
      filmar(alfa, dt);
      // De perto ela estoura a pele; com o ônibus ou o teto de um carro por perto, estoura a lataria.
      const perto = limitar(camera.three.position.distanceTo(visto) * 1.45, 0, 7) * (rua === 2 ? 0.45 : 1) * (1 - 0.7 * sobe);
      const comOnibus = rua === 1 && s < abalos.achar('onibus').p.s + 8;
      lanterna.intensity = aproximar(lanterna.intensity, abalos.porDentro ? 0.4 : comOnibus ? 1.8 : perto, 9, dt);
      lanterna.position.copy(camera.three.position).lerp(visto, 0.35).y += 0.9;
      // Clarão da lava por baixo quando há uma racha aberta perto.
      const b = abertos.sort((m, n) => Math.abs(m.s - s) - Math.abs(n.s - s))[0]!;
      brasa.intensity = (b.s === FENDA ? 9 : 14) * degrau(0, 1.5, b.meia) * degrau(24, 6, Math.abs(b.s - s));
      brasa.position.copy(ponto(b.s, 0, -4));
      noMundo(s + 13, 0, lugar);
      sol.seguir(v.set(lugar.x, 0, lugar.z));
    },

    encerrar() {
      for (const x of Object.values(sons ?? {})) x.parar();
      ctx.personagem.raiz.visible = true;
      comum.forca.value = 0;
      onda.crista.value.w = 0;
      endireitar();
    },

    piloto() {
      if (momento !== 'corrida') return {};
      return pilotar(quem, abalos, estrelas);
    },
  };
}
