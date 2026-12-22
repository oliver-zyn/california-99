import { Fog, Group, PointLight, type Texture, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar, TAU } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { Sismografo } from '../../motor/painel/instrumentos';
import type { Personagem } from '../../motor/personagem';
import type { Contexto, Fase, IdPersonagem } from '../../motor/tipos';
import { Perseguidora, type Vista } from '../floresta/camera';
import { type Abalo, Abalos } from './abalos';
import { Chao, FUNDO_DA_RACHA, type Racha } from './chao';
import { criarPredios, type Ondulado } from './cidade';
import { Corredor, type Ordens, piso, PULO, TROTE } from './corredor';
import { Destrocos, type Efeitos } from './destrocos';
import { chamarOsQuatro, endireitar, passada, protegerACabeca } from './elenco';
import { Entulho } from './entulho';
import { criarFachadas } from './fachadas';
import { criarLava } from './lava';
import { carregarTextura, CEU, comum, NEBLINA, pintarGrao, SOL } from './materiais';
import { criarMobiliario } from './mobiliario';
import { Pedestres } from './pedestres';
import { pilotar } from './piloto';
import { Cacos, Poeira } from './poeira';
import { ROSCA, SEM_COMANDO, sortearPercurso } from './roteiro';
import { ensinarSons } from './sons';
import { FASE_DA_FENDA, FENDA, MARGEM, noMundo, PAREDE, ruaEm, TRECHOS } from './trajeto';

type Momento = 'corrida' | 'buraco' | 'fenda' | 'desmaio';

const LONGITUDE = -118.25;
const LATITUDE = 34.05;
/** Metros antes e depois da esquina em que um corredor passa a vez para o outro. */
const TROCA = { de: -9, ate: 5 };
/** Trecho, na rua de RAY, em que a câmera corre na frente dele. */
const DE_FRENTE = { de: -3, ate: 19 };
/** Metros antes da fenda em que a câmera sobe e DUTCH vai sozinho. */
const SOZINHO = 27;
const MEIA_FENDA = 8.5;
/** Força do terremoto em cada rua. */
const RICHTER = [3.3, 5.1, 6.4, 7.6];

/** Corrida pela avenida enquanto a cidade desaba. Cada rua é de um dos quatro. */
export default function terremoto(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, semente, sorteio } = ctx;
  const percurso = sortearPercurso(semente);
  const abalos = new Abalos(percurso.perigos);
  const quem = new Corredor();
  const sismografo = new Sismografo();
  const tela = new Perseguidora();
  const estrelas = percurso.estrelas.map(e => ({ ...e, pega: false, malha: criarEstrela() }));
  const sol = new Sol({ direcao: SOL, sombra: 56, forca: 0.72, cor: '#fff4e2' });
  const ambiente = luzAmbiente('#aab2d6', 0.64);
  const lanterna = new PointLight('#fff0e0', 7, 9, 1.2);
  const brasa = new PointLight('#ff7a1e', 0, 17, 1.1);
  const ruas: Group[] = [];
  const chaos: Chao[] = [];
  let quatro: Record<IdPersonagem, Personagem>;
  let grao: Texture;
  let destrocos: Destrocos;
  let poeira: Poeira;
  let cacos: Cacos;
  let entulho: Entulho;
  let pedestres: Pedestres;
  let fenda: Racha;
  let sons: Record<'terra' | 'vento', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'corrida';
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

  const daVez = () => quatro[TRECHOS[rua]!.rua.quem];
  const ponto = (s: number, u: number, y: number, alvo = v) => {
    noMundo(s, u, lugar);
    return alvo.set(lugar.x, y, lugar.z);
  };

  /** Rua reta prolongada para trás: por onde chega quem recebe a vez. */
  function naReta(i: number, d: number, u: number): { x: number; z: number; rumo: number } {
    const t = TRECHOS[i]!;
    lugar.rumo = t.rumo;
    lugar.x = t.x + Math.sin(t.rumo) * d - Math.cos(t.rumo) * u;
    lugar.z = t.z + Math.cos(t.rumo) * d + Math.sin(t.rumo) * u;
    return lugar;
  }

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
    camera.tremer(0.5);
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
    camera.tremer(0.3);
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
    camera.tremer(limitar(impacto / 40, 0, 0.3));
    for (let i = 0; i < 5; i++) poeira.soltar(ponto(quem.s, quem.u, quem.y + 0.1), 0, 0.4, 0, 0.6, 0.6, 0.35);
  };

  abalos.aoComecar = a => {
    const { p } = a;
    prejuizo += 0.09;
    surto = 1;
    if (p.tipo === 'racha') {
      som.tocar('rasga');
      camera.tremer(0.4);
    } else if (p.tipo === 'passarela') {
      som.tocar('ronco');
      camera.tremer(0.35);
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

  /** Pulo por dentro do furo: a altura é calculada para os pés passarem raspando a borda de baixo. */
  function pularNaRosca(o: Ordens): void {
    const a = abalos.achar('rosca');
    const d = a.p.s - quem.s;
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
    abalos.porDentro = true;
    quem.saltar(Math.max(PULO, pes / t + 8.5 * t));
    camera.empurrar(5);
  }

  /** Pedaços caem o tempo todo em volta de quem corre, sem machucar. */
  function chover(dt: number): void {
    if (sorteio.chance(dt * (3 + rua * 1.6))) {
      const [s, u] = [quem.s + sorteio.entre(6, 34), sorteio.entre(-PAREDE, PAREDE)];
      entulho.soltar(ponto(s, u, sorteio.entre(16, 26)), 0, -4, 0, 1.4);
    }
    const vidro = abalos.achar('vidro');
    if (vidro.p.tipo === 'vidro' && vidro.t >= 0 && quem.s < vidro.p.ate + 4) {
      for (let i = 0; i < 3; i++) {
        const s = Math.max(quem.s - 4, misturar(vidro.p.s, vidro.p.ate, sorteio.valor()));
        cacos.soltar(ponto(s, vidro.p.lado * sorteio.entre(2.2, PAREDE - 0.4), sorteio.entre(9, 16)), 0, -5, 0, 1.6);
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
    const naVez = t.rua.quem === 'ray' && quem.s < t.de + SEM_COMANDO;
    const faltaDaFenda = FENDA - quem.s;
    quem.solto = !naVez && !(quem.s > t.ate && t.rua.vira) && quem.s > t.de - 1 && faltaDaFenda > SOZINHO;
    const o = ordens();
    if (quem.solto) pularNaRosca(o);
    else {
      Object.assign(o, { x: 0, y: 0, disparar: false, rolar: false });
      if (faltaDaFenda < SOZINHO) {
        o.pular = false;
        // Daqui até a fenda o jogador só assiste: o relógio espera.
        placar.devolverTempo(dt);
      }
    }
    abalos.passo(dt, quem);
    const buracos = fenda.meia > 0 ? [...abalos.buracos, { s: FENDA, meia: fenda.meia, fase: fenda.fase }] : abalos.buracos;
    const [s0, y0] = [quem.s, quem.y];
    quem.passo(dt, o, { caixas: abalos.caixas, buracos });
    if (momento !== 'corrida') return;
    trocar();

    if (faltaDaFenda < SOZINHO + 8) {
      if (fenda.meia === 0) {
        som.tocar('rasga', { tom: 0.6 });
        som.tocar('ronco');
        camera.tremer(0.7);
        surto = 1;
      }
      fenda.meia = Math.min(MEIA_FENDA, fenda.meia + dt * misturar(1.2, 4.4, degrau(0, 4, fenda.meia)));
      chaos[3]!.atualizar();
      camera.tremer(dt * 1.3);
      const u = sorteio.entre(-PAREDE, PAREDE);
      for (const lado of [-1, 1]) {
        poeira.soltar(ponto(FENDA + lado * fenda.meia, u, 0.1), 0, 2, 0, 2.2, 1.4, 0.34);
        if (sorteio.chance(0.3)) entulho.soltar(ponto(FENDA + lado * (fenda.meia + 0.6), u, 0.3), 0, 1.5, 0, 1.5);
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
    placar.curar(dt * 0.005);
    const predio = abalos.achar('predio');
    if (predio.t >= 0) {
      const k = limitar((quem.s - predio.p.s + 10) / 27, 0, 1);
      if (quedaDoPredio < 1 && k >= 1) desabou(predio);
      quedaDoPredio = Math.max(quedaDoPredio, k);
    }
  }

  function esquivou({ p }: Abalo): void {
    if (p.tipo === 'vidro' || p.tipo === 'predio' || quem.tropeco < 1.4) return;
    placar.somar(100);
  }

  function desabou({ p }: Abalo): void {
    surto = 1;
    prejuizo += 0.5;
    camera.tremer(0.8);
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
      else if (quem.rolando < 0 && quem.tropeco > 0.6) passada(p, Math.max(quem.v, 2));
    }
    inclina = aproximar(inclina, limitar(quem.vu / 6, -1, 1), 8, 1 / 60);
  }

  function medir(dt: number): void {
    surto = Math.max(0, surto - dt * 0.55);
    susto = Math.max(0, susto - dt);
    const alvo = Math.min(9.6, RICHTER[rua]! + surto * 1.9 + (fenda.meia > 0 ? 1.4 : 0) + Math.sin(desdeOComeco * 2.3) * 0.3);
    forca = aproximar(forca, alvo, 4, dt);
    sismografo.forca = forca;
    comum.forca.value = limitar((forca - 2) / 7, 0, 1);
    empuxo = aproximar(empuxo, 110 + 100 * Math.sin(desdeOComeco * 3.1) * Math.sin(desdeOComeco * 1.3 + 1) + surto * 60, 6, dt);
    prejuizo += dt * 0.012;
    const s = Math.floor(desdeOComeco) + 4;
    painel.linhas([
      ['HLWOOD', 'EPICNTR'],
      [`$${prejuizo.toFixed(2)}BIL`, 'DAMAGE'],
      [Math.abs(empuxo).toFixed(1).padStart(5, '0'), 'THRUST'],
      [`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, 'DURATN'],
    ]);
    camera.tremer(dt * (0.55 + comum.forca.value * 0.75));
  }

  function vista(): Vista {
    const t = TRECHOS[rua]!;
    const d = quem.s - t.de;
    const corre = degrau(TROTE + 0.6, 9.4, quem.v);
    const base: Vista = { volta: 0.1, distancia: 3.9 + corre * 0.4, altura: 1.62, mira: 1.24, desvio: 0.45, campo: 60 + corre * 7 };
    if (t.rua.quem === 'ray' && d > DE_FRENTE.de && d < DE_FRENTE.ate) return { ...base, volta: abalos.achar('onibus').p.lado * -3.38, distancia: 3.7, altura: 1.35, mira: 1.35, desvio: 0.35, campo: 62 };
    // No salto pela rosquinha a câmera também passa pelo furo.
    if (abalos.porDentro) return { ...base, volta: 0, altura: 1.5, mira: 1.1, desvio: 0, distancia: 3.4, campo: 66 };
    if (t.rua.quem === 'buck') Object.assign(base, { altura: 1.15, mira: 1.42, campo: 64 + corre * 6, distancia: 3.7 });
    if (t.rua.quem === 'dutch') {
      const predio = abalos.achar('predio').p.s;
      if (quem.s > predio + 7 && quem.s < predio + 25) return { ...base, volta: -2.6, distancia: 4, altura: 1.35, mira: 1.5, desvio: 0.45, campo: 64 };
      const alto = degrau(FENDA - 60, FENDA - SOZINHO, quem.s);
      Object.assign(base, { altura: misturar(2, 6.4, alto), distancia: misturar(4.2, 6.6, alto), mira: misturar(1.2, 0.2, alto), campo: 62 });
    }
    return base;
  }

  function filmar(dt: number): void {
    if (momento === 'fenda') {
      // De cima, vendo a lava lá embaixo, enquanto ele cai de braços abertos.
      const k = degrau(0, 1.4, tempo);
      const t = TRECHOS[3]!;
      const [dx, dz] = [Math.sin(t.rumo), Math.cos(t.rumo)];
      // Ela entra atrás dele e gira, até a lava virar um risco em pé.
      const atras = misturar(6.6, 1.1, k);
      v.set(visto.x - dx * atras, misturar(6.4, Math.max(-8, visto.y) + 8.5, k), visto.z - dz * atras);
      w.set(visto.x + dx * 0.5, visto.y - 2 * k, visto.z + dz * 0.5);
      return camera.mirar({ posicao: v, olhar: w, campo: 60, rolagem: -1.15 * degrau(0.6, 2.1, tempo), taxa: 6, taxaOlhar: 12 }, dt);
    }
    const alvo = momento === 'buraco' ? w.copy(visto).setY(Math.max(visto.y, -0.6)) : visto;
    const alta = rua === 3 && quem.s > FENDA - 60;
    tela.mirar(camera, alvo, olha.rumo, vista(), { taxa: alta ? 2 : 3.4, taxaDoRumo: 5, taxaDaAltura: abalos.porDentro ? 14 : 7, rolagem: inclina * 0.03 }, dt);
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
      fenda = { s: FENDA - TRECHOS[3]!.de, meia: 0, fase: FASE_DA_FENDA, fundo: 34 };
      TRECHOS.forEach((t, i) => {
        const g = new Group();
        g.position.set(t.x, 0, t.z);
        g.rotation.y = t.rumo;
        const rachas: Racha[] = percurso.perigos
          .filter(p => p.tipo === 'racha' && ruaEm(p.s) === i)
          .map(p => ({ s: p.s - t.de, meia: 0, fase: p.s * 0.37, fundo: FUNDO_DA_RACHA }));
        if (i === 3) rachas.push(fenda);
        const chao = new Chao(i, { grao, pedra, relevo, lava: fundo => criarLava(grao, comum.tempo, fundo > 20 ? 0.035 : 0.06, 1, fundo > 20 ? 0.12 : 1) }, rachas);
        const ondulado: Ondulado | null =
          i === 1 && vidro.tipo === 'vidro' ? { lado: vidro.lado, de: vidro.s - t.de, ate: vidro.ate - t.de }
          : i === 3 ? { lado: -abalos.achar('predio').p.lado as -1 | 1, de: 4, ate: 40 } : null;
        g.add(chao, criarPredios(i, fachadas, semente, ondulado), criarMobiliario(i, semente, percurso.perigos));
        ruas.push(g);
        chaos.push(chao);
        cena.add(g);
      });
      await pausa(0.7);
      poeira = new Poeira(320, grao);
      cacos = new Cacos(420);
      entulho = new Entulho(ctx.fisica, 30, semente, grao);
      const efeitos: Efeitos = { poeira, cacos, entulho, tremer: q => camera.tremer(q), tocar: (nome, volume, tom = 1) => som.tocar(nome, { volume, tom }) };
      destrocos = new Destrocos(abalos, fachadas, efeitos, chaos, grao);
      destrocos.distancia = s => s - agora.s;
      cena.add(destrocos, poeira, cacos, entulho);
      quatro = await chamarOsQuatro();
      for (const p of Object.values(quatro)) cena.add(p.raiz);
      pedestres = new Pedestres(semente, percurso.perigos);
      await pedestres.carregar(cena);
      await pausa(0.9);
      const ceu = criarCeu({ topo: CEU.topo, horizonte: CEU.horizonte, nuvem: '#eef2ff', sombraDaNuvem: '#a9b6ea', cobertura: 0.35, sol: SOL, repeticao: 2 });
      cena.add(ceu, sol, sol.target, ambiente, lanterna, brasa);
      cena.fog = new Fog(NEBLINA, 55, 330);
      for (const e of estrelas) {
        e.malha.position.copy(ponto(e.s, e.u, e.y));
        cena.add(e.malha);
      }
      ctx.personagem.raiz.visible = false;
      cena.add(ctx.personagem.raiz);
      sons = { terra: som.continuo('motor'), vento: som.continuo('vento') };
      progresso(1);
    },

    iniciar() {
      quem.por(4, 0, TROTE);
      gravar();
      Object.assign(antes, agora);
      for (const [id, p] of Object.entries(quatro)) p.raiz.visible = id === 'milo';
      quatro.milo.misturar({ correr: 1 }, 0);
      painel.localizar(LONGITUDE, LATITUDE, sismografo);
      painel.cabecas('milo');
      painel.aviso('RUN!', 1.8);
      som.tocar('ronco');
      camera.tremer(0.6);
      tela.cortar(ponto(quem.s, quem.u, quem.y), agora.t, vista());
      olha.rumo = agora.t;
    },

    passo(dt) {
      Object.assign(antes, agora);
      Object.assign(saindo.antes, { s: saindo.s, u: saindo.u, y: saindo.y });
      tempo += dt;
      desdeOComeco += dt;
      if (saindo.id) {
        // Passou a vez: segue mais devagar para a calçada e some da tela.
        saindo.t += dt;
        const lado = TRECHOS[rua - 1]!.rua.vira;
        saindo.s += misturar(6.2, 3, degrau(0, 2, saindo.t)) * dt;
        saindo.u = aproximar(saindo.u, lado * (MARGEM - 1.4), 1.1, dt);
        saindo.y = aproximar(saindo.y, piso(saindo.s, saindo.u), 12, dt);
        if (saindo.t > 3.4 || quem.s > TRECHOS[rua]!.de + 24) {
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
        placar.devolverTempo(dt);
        quem.vy -= 9 * dt;
        quem.y += quem.vy * dt;
        quem.s = Math.min(FENDA, quem.s + Math.max(1.5, quem.v * Math.exp(-tempo * 1.2)) * dt);
        camera.tremer(dt * 1.4);
        if (tempo > 2.1) {
          placar.somar(1000);
          placar.devolverTempo(25);
          ctx.concluir();
        }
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
      const [s, u] = [misturar(antes.s, agora.s, alfa), misturar(antes.u, agora.u, alfa)];
      const y = misturar(antes.y, agora.y, alfa);
      destrocos.distancia = x => x - s;
      destrocos.queda = quedaDoPredio;
      const p = daVez();
      const t = TRECHOS[rua]!;
      const d = s - t.de;
      const chega = rua > 0 ? degrau(TROCA.ate, TROCA.de, d) : 0;

      // A câmera desliza de um corredor para o outro enquanto os dois correm juntos.
      noMundo(s, u, lugar);
      const rumo = lugar.rumo;
      v.set(lugar.x, y, lugar.z);
      if (rua > 0 && d < 0) naReta(rua, d, u - TRECHOS[rua - 1]!.rua.vira * chega * 1.2);
      visto.set(lugar.x, y, lugar.z);
      p.raiz.position.copy(visto);
      p.raiz.rotation.y = lugar.rumo - Math.atan2(misturar(0, quem.vu, 0.8), Math.max(3, quem.v));
      foco.copy(visto).lerp(v, chega);
      ctx.personagem.raiz.position.copy(foco);
      olha.rumo = rumo + giroCurto(rumo, t.rumo) * (1 - chega);
      endireitar();
      p.atualizar(dt);
      protegerACabeca(p, momento === 'corrida' && quem.rolando < 0 && !quem.noAr ? degrau(0, 0.5, susto) * 0.8 : 0);
      if (momento === 'fenda') protegerACabeca(p, 0.5);
      p.raiz.visible = !(quem.protegido > 0 && quem.tropeco > 0.6 && Math.floor(quem.protegido * 12) % 3 === 2);
      if (saindo.id) {
        const outro = quatro[saindo.id];
        noMundo(misturar(saindo.antes.s, saindo.s, alfa), misturar(saindo.antes.u, saindo.u, alfa), lugar);
        outro.raiz.position.set(lugar.x, misturar(saindo.antes.y, saindo.y, alfa), lugar.z);
        outro.raiz.rotation.y = lugar.rumo;
        passada(outro, misturar(6.2, 3, degrau(0, 2, saindo.t)));
        outro.atualizar(dt);
      }

      const abertos = [...abalos.buracos.map(o => ({ s: o.s, meia: o.meia })), { s: FENDA, meia: fenda.meia }];
      pedestres.desenhar(dt, { s, u }, abertos);
      ruas.forEach((g, i) => (g.visible = Math.abs(i - rua) <= 1));
      destrocos.desenhar(alfa, dt, rua);
      for (const e of estrelas) {
        e.malha.visible = !e.pega && Math.abs(e.s - s) < 90;
        e.malha.rotation.y = (desdeOComeco * 2.4) % TAU;
      }
      poeira.atualizar(dt);
      cacos.atualizar(dt);
      entulho.desenhar(alfa);
      visto.copy(foco);
      filmar(dt);
      lanterna.intensity = aproximar(lanterna.intensity, abalos.porDentro ? 0.4 : 7, 9, dt);
      lanterna.position.copy(camera.three.position).lerp(visto, 0.35).y += 0.9;
      // Clarão da lava por baixo quando há uma racha aberta perto.
      const b = abertos.sort((m, n) => Math.abs(m.s - s) - Math.abs(n.s - s))[0]!;
      brasa.intensity = (b.s === FENDA ? 9 : 24) * degrau(0, 1.5, b.meia) * degrau(24, 6, Math.abs(b.s - s));
      brasa.position.copy(ponto(b.s, 0, -2.4));
      noMundo(s + 13, 0, lugar);
      sol.seguir(v.set(lugar.x, 0, lugar.z));
    },

    encerrar() {
      for (const x of Object.values(sons ?? {})) x.parar();
      ctx.personagem.raiz.visible = true;
      comum.forca.value = 0;
      endireitar();
    },

    piloto() {
      return momento === 'corrida' ? pilotar(quem, abalos, estrelas) : {};
    },
  };
}
