import {
  Color,
  Group,
  type Material,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { TAU, aproximar, degrau, entradaSaida, giroCurto, limitar, misturar } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { Lente } from '../../motor/efeitos/lente';
import { Discos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { carregarModelo, existeModelo } from '../../motor/modelos';
import { Oxigenio } from '../../motor/painel/instrumentos';
import type { Contexto, Fase } from '../../motor/tipos';
import {
  agua,
  Colunas,
  criarAzul,
  criarEspelho,
  Feixes,
  FRAGMENTO_DE_BOLHA,
  molharVivo,
  Plancton,
  SOL_DO_FUNDO,
} from './agua';
import { CorpoDeTubarao, COSTAS, criarBarbatana } from './bicho';
import { Cacador, FOCINHO } from './cacador';
import { Mergulhadora, type Vista } from './camera';
import { Cardumes, criarFundo, criarPedras, materialDoFundo } from './cenario';
import { criarAlgas, criarFolhas, criarNaufragio } from './plantas';
import { BAIA, FENDA, FIM, FLORESTA, Fundo } from './fundo';
import { buscarModelo, proprio } from './modelos';
import { MAIOR_SUBIDA, Nadador } from './nado';
import { andadoNaFace, Explosao, mundoDaOnda, naFace, nuvensDaOnda, Onda, SOL_DA_ONDA } from './onda';
import { type Encontro, DURACAO, JANELA_DO_SALTO, Surfista, VELOCIDADE_DA_ONDA } from './surfe';
import { Moradores } from './vida';

type Momento = 'abertura' | 'nado' | 'tombo' | 'carona' | 'surfe' | 'caldo' | 'salto';

const LONGITUDE = -119.4;
const LATITUDE = 33.7;
const ABERTURA = 3.4;
const TOMBO = 1.5;
const CARONA = 4.6;
const CALDO = 1.7;
const SALTO = 2.6;
/** Onde a onda está quebrando quando o tubarão sai da água. */
const PRAIA = 330;
/** O quadril fica nesta altura do modelo: é em volta dele que o corpo gira na água. */
const QUADRIL = 0.97;

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Cores da água por trecho: verde-escuro no jardim, breu na fenda, azul aberto na baía, petróleo no fim. */
const TRECHOS: [z: number, fundo: string, meio: string, alto: string, turva: number, sol: number][] = [
  [0, '#0a1b46', '#1d3f86', '#3a72bf', 0.027, 0.85],
  [FENDA, '#081536', '#1a3a80', '#3468b8', 0.026, 0.8],
  [BAIA - 6, '#0a1840', '#1f4392', '#3d76c8', 0.024, 0.85],
  [BAIA + 34, '#10265f', '#23499c', '#4482d4', 0.021, 1],
  [FLORESTA - 10, '#0e2456', '#214690', '#3f7ac6', 0.022, 1.05],
  [FIM - 30, '#081a3c', '#1a3a74', '#3268ae', 0.026, 1.1],
];

/** Do jardim de algas à onda: nadar, escapar do tubarão, montar nele e surfar até o salto. */
export default function mar(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente, sorteio } = ctx;
  const fundo = new Fundo(semente);
  const nadador = new Nadador(fundo);
  const cacador = new Cacador(fundo, sorteio);
  const surfista = new Surfista(sorteio);
  const tela = new Mergulhadora(fundo);
  const instrumento = new Oxigenio();

  const sol = new Sol({ direcao: SOL_DO_FUNDO, sombra: 46, forca: 1, cor: '#d8fbff' });
  const solDaOnda = new Sol({ direcao: SOL_DA_ONDA, sombra: 14, forca: 0.95, cor: '#fff6e6', resolucao: 1024 });
  const ambiente = luzAmbiente('#4f86bc', 1.05);
  const embaixo = new Group();
  const emCima = new Group();
  const bolhas = new Discos(500, '#c4ecff');
  bolhas.material.fragmentShader = FRAGMENTO_DE_BOLHA;
  bolhas.gravidade = 1.6;
  bolhas.arrasto = 1.5;
  const borrifo = new Discos(500, '#f4fcff');
  borrifo.gravidade = -9;
  const lente = new Lente(SOL_DA_ONDA);
  const clarao = criarClarao();
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  const estrelasDaOnda = new Map<Encontro, ReturnType<typeof criarEstrela>>();
  const barbatanas = new Map<Encontro, Mesh>();
  let bicho: CorpoDeTubarao;
  let vigias: { corpo: CorpoDeTubarao; fase: number; z: number }[] = [];
  let cardumes: Cardumes;
  let moradores: Moradores;
  let espelho: ReturnType<typeof criarEspelho>;
  let onda: Onda;
  let explosao: Explosao;
  let ceu: ReturnType<typeof criarCeu>;
  let sons: Record<'vento' | 'neve' | 'motor', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let total = 0;
  let protegido = 0;
  let acabou = false;
  let sufoco = 0;
  let cabecas = 0;
  let avisouMontar = false;
  let avisouSaltar = false;
  let saltou = false;
  let bipe = 0;
  /** Último bolsão tocado: é dali que se recomeça. */
  const seguro = { x: 0, y: 0, z: 0 };
  /** Z do mundo onde a onda quebra. */
  let quebra = PRAIA;
  const rodopio = { giro: 0, inclina: 0 };
  const voo = { posicao: new Vector3(), velocidade: new Vector3(), mortal: 0, giro: 0 };
  const subidaDaCarona = { rumo: 0, subida: 0, rapidez: 0, rola: 0 };

  const antes = { posicao: new Vector3(), giro: new Quaternion(), tubarao: new Vector3(), giroDoTubarao: new Quaternion(), quebra: PRAIA };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), tubarao: new Vector3(), giroDoTubarao: new Quaternion() };
  const visto = new Vector3();
  const vistoTubarao = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const u = new Vector3();
  const q = new Quaternion();
  const matriz = new Matrix4();
  const cor = new Color();

  som.receita('rugido', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.55, 1.1, 0.18), t, 62 * tom, 34, 1, 'sawtooth');
    a.chiado(a.envelope(s, t, 0.5, 1, 0.2), t, 1, 'lowpass', 240 * tom, 90, 2);
  });
  som.receita('mordida', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 1, 0.3), t, 130 * tom, 32, 0.25, 'triangle');
    a.chiado(a.envelope(s, t, 0.8, 0.12), t, 0.12, 'bandpass', 1700, 500, 1.5);
    a.chiado(a.envelope(s, t + 0.05, 0.6, 0.7), t + 0.05, 0.7, 'lowpass', 900, 160, 1);
  });
  som.receita('bolhas', (a, s, t, tom) => {
    for (let i = 0; i < 7; i++) {
      const f = (320 + ((i * 173) % 420)) * tom;
      a.nota(a.envelope(s, t + i * 0.055, 0.13, 0.09), t + i * 0.055, f, f * 1.7, 0.08);
    }
  });
  som.receita('bracada', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.55, 0.55, 0.08), t, 0.55, 'lowpass', 700 * tom, 170, 0.8);
  });
  som.receita('coracao', (a, s, t) => {
    a.nota(a.envelope(s, t, 0.7, 0.16), t, 70, 42, 0.14);
    a.nota(a.envelope(s, t + 0.2, 0.5, 0.16), t + 0.2, 62, 38, 0.14);
  });
  som.receita('estouro', (a, s, t) => {
    a.chiado(a.envelope(s, t, 1, 1.8, 0.03), t, 1.8, 'lowpass', 5200, 320, 0.5);
    a.nota(a.envelope(s, t, 0.8, 0.5), t, 90, 30, 0.45);
  });

  nadador.aoBater = forca => {
    som.tocar('batida', { volume: 0.25, tom: 0.8 });
    camera.tremer(Math.min(0.35, forca * 0.06));
    entrada.vibrar(0.3, 0.08);
  };
  nadador.aoArrancar = () => {
    som.tocar('bracada', { tom: 1.3 });
    soltarBolhas(16, 1.6);
    camera.empurrar(4);
  };
  cacador.aoAnunciar = () => {
    som.tocar('rugido');
    painel.aviso('SHARK!', 1.1);
    entrada.vibrar(0.35, 0.3);
  };
  cacador.aoInvestir = () => som.tocar('zunido', { volume: 0.7, tom: 0.45 });
  cacador.aoMorder = () => {
    if (protegido > 0 || momento !== 'nado') return;
    som.tocar('mordida');
    camera.tremer(0.8);
    entrada.vibrar(1, 0.3);
    ctx.congelar(0.09);
    soltarBolhas(60, 3.4);
    nadador.oxigenio = Math.max(0.12, nadador.oxigenio - 0.12);
    nadador.velocidade.addScaledVector(cacador.frente(v), 7);
    nadador.velocidade.y += 2;
    if (!placar.ferir(0.16)) acabou = true;
    momento = 'tombo';
    tempo = 0;
    rodopio.giro = rodopio.inclina = 0;
  };
  cacador.aoErrar = porPouco => {
    if (momento !== 'nado') return;
    const pontos = porPouco ? 300 : 100;
    placar.somar(pontos);
    if (porPouco) {
      painel.bonus(`DODGE +${pontos}`);
      som.tocar('bonus');
      camera.tremer(0.3);
      soltarBolhas(20, 2);
    }
  };
  cacador.aoBater = () => {
    som.tocar('batida', { volume: 0.9, tom: 0.7 });
    camera.tremer(0.45);
  };
  surfista.aoPular = () => {
    som.tocar('pulo', { volume: 0.7 });
    espirrar(26, 3);
  };
  surfista.aoPousar = () => {
    som.tocar('pouso', { volume: 0.6, tom: 1.2 });
    camera.tremer(0.2);
    espirrar(40, 3.4);
  };
  surfista.aoEncontrar = e => {
    if (e.tipo === 'estrela') {
      estrelasDaOnda.get(e)!.visible = false;
      ganharEstrela();
      return;
    }
    som.tocar('batida', { volume: 0.8 });
    camera.tremer(0.5);
    entrada.vibrar(0.8, 0.2);
    ctx.congelar(0.05);
    espirrar(40, 4);
    if (!placar.ferir(0.08)) acabou = true;
  };

  function ganharEstrela(): void {
    placar.estrela();
    som.tocar('estrela');
    painel.bonus('STAR +250');
  }

  function soltarBolhas(quantas: number, forca: number, de = nadador.posicao): void {
    // Colada na lente, uma bolha tampa a tela.
    if (camera.three.position.distanceToSquared(de) < 1.6 ** 2) return;
    for (let i = 0; i < quantas; i++) {
      v.copy(de);
      v.x += sorteio.entre(-0.4, 0.4);
      v.y += sorteio.entre(-0.3, 0.3);
      v.z += sorteio.entre(-0.4, 0.4);
      w.copy(nadador.velocidade).multiplyScalar(0.35);
      bolhas.emitir({ posicao: v, velocidade: w, espalhar: forca, vida: 1.7, tamanho: sorteio.entre(0.02, 0.075) * (sorteio.chance(0.1) ? 1.8 : 1) });
    }
  }

  function espirrar(quantos: number, forca: number): void {
    for (let i = 0; i < quantos; i++) {
      v.copy(agora.tubarao);
      v.z += sorteio.entre(-1.8, 1.6);
      v.x += sorteio.entre(-0.6, 0.6);
      w.set(sorteio.entre(-1, 0.4) * forca * 0.5, forca * sorteio.entre(0.4, 1), VELOCIDADE_DA_ONDA * 0.55);
      borrifo.emitir({ posicao: v, velocidade: w, espalhar: forca * 0.5, vida: 0.7, tamanho: sorteio.entre(0.05, 0.22), alfa: 0.8 });
    }
  }

  function guardar(): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.tubarao.copy(agora.tubarao);
    antes.giroDoTubarao.copy(agora.giroDoTubarao);
    antes.quebra = quebra;
  }

  /** Giro de quem nada: rumo, subida e tombo para dentro da curva. */
  function giroDe(rumo: number, subida: number, rolagem: number, alvo: Quaternion): Quaternion {
    alvo.setFromAxisAngle(CIMA, rumo);
    alvo.multiply(q.setFromAxisAngle(ESQUERDA, -subida));
    return alvo.multiply(q.setFromAxisAngle(FRENTE, rolagem));
  }

  function posarNadador(): void {
    const embalo = nadador.embalo;
    giroDe(nadador.rumo, nadador.subida, -nadador.rolagem * 1.2, agora.giro);
    if (momento === 'tombo') {
      agora.giro.multiply(q.setFromAxisAngle(FRENTE, rodopio.giro));
      agora.giro.multiply(q.setFromAxisAngle(ESQUERDA, rodopio.inclina));
    } else if (embalo > 0.01 && nadador.desdeArrancada < 0.8) {
      // Parafuso da arrancada.
      agora.giro.multiply(q.setFromAxisAngle(FRENTE, entradaSaida(limitar(nadador.desdeArrancada / 0.7, 0, 1)) * TAU));
    }
    v.set(0, QUADRIL, 0).applyQuaternion(agora.giro);
    agora.posicao.copy(nadador.posicao).sub(v);
  }

  function posarTubarao(): void {
    agora.tubarao.copy(cacador.posicao);
    const tonto = cacador.estado === 'tonto' ? Math.sin(cacador.tempo * 1.4) * 0.35 : 0;
    giroDe(cacador.rumo, cacador.subida, -cacador.curva * 0.35 + tonto, agora.giroDoTubarao);
  }

  /** Põe RAY nas costas do tubarão, `alto` metros abaixo do ponto em que pisaria. */
  function nasCostas(alto: number, frente = COSTAS.z): void {
    v.set(0, COSTAS.y + alto, frente).applyQuaternion(agora.giroDoTubarao);
    agora.posicao.copy(agora.tubarao).add(v);
  }

  function comandosDoNado() {
    return {
      x: entrada.mover.x,
      y: entrada.mover.y,
      arrancar: entrada.apertou('pular'),
      forte: entrada.segurando('especial'),
    };
  }

  function recomecar(): void {
    momento = 'nado';
    tempo = 0;
    protegido = 2.4;
    sufoco = 0;
    nadador.oxigenio = 1;
    nadador.por(seguro.x, seguro.y, seguro.z, rumoDoCaminho(seguro.z), 2);
    cacador.afastar(nadador);
    posarNadador();
    guardar();
    tela.cortar(nadador.rumo);
    camera.cortar();
  }

  const rumoDoCaminho = (z: number) => Math.atan2(fundo.caminho(z + 6) - fundo.caminho(z), 6);

  function cuidarDoAr(dt: number): void {
    const p = nadador.posicao;
    let respira = p.y > -1.5;
    for (const b of fundo.bolsoes) {
      if (Math.hypot(b.x - p.x, b.z - p.z) < 2.6 + (p.y - b.y) * 0.08 && p.y > b.y - 1 && p.y < b.y + 14) {
        respira = true;
        if (b.z > seguro.z) Object.assign(seguro, { x: b.x, y: limitar(p.y, b.y + 2, b.y + 4), z: b.z });
      }
    }
    if (respira) {
      if (nadador.oxigenio < 0.95 && (bipe -= dt) < 0) {
        som.tocar('bolhas');
        bipe = 0.45;
      }
      nadador.respirar(dt);
      sufoco = 0;
      return;
    }
    if (nadador.oxigenio < 0.25 && (bipe -= dt) < 0) {
      som.tocar('coracao', { volume: 1 - nadador.oxigenio * 2 });
      bipe = 0.55 + nadador.oxigenio * 1.6;
    }
    if (nadador.oxigenio > 0) return;
    // Sem ar, a vida escorre: dá tempo de alcançar um bolsão perto.
    sufoco += dt;
    if (!placar.ferir(0.075 * dt)) acabou = true;
    if (sufoco > 4.5 && !acabou) {
      clarear('#02060f', 1);
      recomecar();
    }
  }

  function passoDoNado(dt: number): void {
    protegido -= dt;
    nadador.passo(dt, comandosDoNado());
    cacador.passo(dt, nadador);
    if (momento !== 'nado') return;
    cuidarDoAr(dt);
    if (acabou) return ctx.falhar();
    for (const [i, e] of estrelas.entries()) {
      if (!e.visible || i >= fundo.estrelas.length || nadador.posicao.distanceToSquared(e.position) > 1.9 ** 2) continue;
      e.visible = false;
      ganharEstrela();
    }
    if (sorteio.chance(0.03 + nadador.forca * 0.08)) {
      personagem.posicaoDoOsso('cabeca', u);
      soltarBolhas(sorteio.inteiro(1, 3), 0.5, u);
    }
    if (cacador.estado === 'tonto') {
      if (!avisouMontar && cacador.tempo > 0.4) {
        avisouMontar = true;
        painel.aviso('RIDE THE SHARK!', 2.6);
        som.tocar('confirmar');
      }
      const perto = nadador.posicao.distanceTo(cacador.posicao);
      // Num canto em que o tubarão não cabe, o alcance cresce com a espera.
      const alcance = 1.9 + limitar(cacador.tempo - 4, 0, 4) * 0.8;
      if (cacador.tempo > 0.5 && (perto < alcance || (perto < 4 && (entrada.apertou('acao') || entrada.apertou('pular'))))) montar();
    }
  }

  function passoDoTombo(dt: number): void {
    // O corpo gira solto e a água segura.
    nadador.velocidade.multiplyScalar(Math.exp(-1.6 * dt));
    nadador.posicao.addScaledVector(nadador.velocidade, dt);
    fundo.empurrar(nadador.posicao, 0.6);
    nadador.posicao.y = Math.min(nadador.posicao.y, -1.1);
    const resta = 1 - limitar(tempo / TOMBO, 0, 1);
    rodopio.giro += resta * 9 * dt;
    rodopio.inclina += resta * 6 * dt;
    if (tempo > TOMBO * 0.55) {
      rodopio.giro += giroCurto(rodopio.giro, 0) * (1 - Math.exp(-7 * dt));
      rodopio.inclina += giroCurto(rodopio.inclina, 0) * (1 - Math.exp(-7 * dt));
    }
    cacador.passo(dt, nadador);
    if (sorteio.chance(0.4)) soltarBolhas(1, 1);
    if (tempo < TOMBO) return;
    if (acabou) return ctx.falhar();
    momento = 'nado';
    tempo = 0;
    protegido = 2;
  }

  function montar(): void {
    momento = 'carona';
    tempo = 0;
    placar.somar(500);
    painel.bonus('SHARK RIDE +500');
    som.tocar('bonus');
    som.tocar('rugido', { tom: 1.3 });
    subidaDaCarona.rumo = cacador.rumo;
    subidaDaCarona.subida = cacador.subida;
    subidaDaCarona.rapidez = 1;
    subidaDaCarona.rola = 0;
    personagem.tocar('montar', { transicao: 0.35 });
  }

  function passoDaCarona(dt: number): void {
    const c = subidaDaCarona;
    const p = cacador.posicao;
    // Contorna para o meio da passagem e empina rumo à luz.
    const meio = Math.atan2(fundo.centro(FIM - 28) - p.x, FIM - 28 - p.z);
    c.rumo += limitar(giroCurto(c.rumo, meio), -1, 1) * 2.2 * dt * degrau(0.2, 1, tempo);
    c.rumo -= entrada.mover.x * 0.5 * dt;
    c.subida = aproximar(c.subida, degrau(0.7, 1.7, tempo) * 1.12, 3, dt);
    const falta = Math.max(0.05, CARONA - tempo);
    // Acelera o bastante para furar a superfície na hora certa.
    const precisa = tempo > 1.5 ? (0.6 - p.y) / falta / Math.max(0.35, Math.sin(c.subida)) : 5.5;
    c.rapidez = aproximar(c.rapidez, limitar(precisa, 3, 19), 3.5, dt);
    c.rola = aproximar(c.rola, -entrada.mover.x * 0.6 + Math.sin(tempo * 3.4) * 0.16, 4, dt);
    const k = Math.cos(c.subida);
    v.set(Math.sin(c.rumo) * k, Math.sin(c.subida), Math.cos(c.rumo) * k);
    p.addScaledVector(v, c.rapidez * dt);
    if (p.y < -2.4) fundo.empurrar(p, 1.3);
    cacador.rumo = c.rumo;
    cacador.subida = c.subida;
    agora.tubarao.copy(p);
    giroDe(c.rumo, c.subida, c.rola, agora.giroDoTubarao);
    nasCostas(-0.44, 0.25);
    v.copy(agora.posicao);
    const chega = degrau(0, 0.5, tempo);
    agora.posicao.lerpVectors(antes.posicao, v, chega);
    agora.giro.copy(antes.giro).slerp(agora.giroDoTubarao, chega);
    if (tempo > 0.8 && sorteio.chance(0.7)) soltarBolhas(2, 1.4, p);
    if (p.y > -0.4 || tempo > CARONA + 1.5) sairDaAgua();
  }

  function sairDaAgua(): void {
    clarear('#f2fdff', 1);
    som.tocar('estouro');
    camera.tremer(0.6);
    entrada.vibrar(1, 0.3);
    momento = 'surfe';
    tempo = 0;
    quebra = PRAIA;
    embaixo.visible = false;
    emCima.visible = true;
    sol.visible = false;
    solDaOnda.visible = true;
    agua.imerso.value = 0;
    ambiente.color.set('#8fa6e6');
    ambiente.intensity = 0.52 * Math.PI;
    personagem.tocar('surfar', { transicao: 0 });
    painel.aviso('SURF!', 1.6);
    posarNaOnda(0);
    guardar();
    camera.cortar();
  }

  const lugar = new Vector3();
  const normal = new Vector3();
  /** Lugar da onda no mundo: a origem da malha anda com a quebra. */
  function posarNaOnda(dt: number): void {
    const s = surfista;
    // O primeiro segundo é o tubarão saindo da água, como no clipe.
    const emerge = momento === 'surfe' ? (1 - degrau(0, 0.9, tempo)) * -1.9 : 0;
    const balanco = Math.sin(total * 5.1) * 0.05 + Math.sin(total * 3.3) * 0.04;
    lugar.copy(s.lugar).addScaledVector(s.normal, -0.2 + balanco + emerge);
    lugar.y += s.h;
    lugar.z += quebra;
    agora.tubarao.copy(lugar);
    // Nem deitado na parede nem de pé como no chão: no meio, inclinado para dentro.
    normal.copy(s.normal).lerp(CIMA, 0.42).normalize();
    // O focinho vai levantado, com a barriga batendo na água.
    const sobe = limitar(0.13 + balanco * 0.6 + s.vf * 0.85 + s.vh * 0.045, -0.6, 0.6);
    u.set(0, sobe, 1);
    u.addScaledVector(normal, -u.dot(normal)).normalize();
    v.crossVectors(normal, u).normalize();
    q.setFromRotationMatrix(matriz.makeBasis(v, normal, u));
    if (dt) agora.giroDoTubarao.slerp(q, 1 - Math.exp(-9 * dt));
    else agora.giroDoTubarao.copy(q);
    if (s.tonto > 0) agora.giroDoTubarao.multiply(q.setFromAxisAngle(FRENTE, Math.sin(s.tonto * 14) * 0.22 * s.tonto));
    nasCostas(-0.02);
    // RAY fica mais em pé que o tubarão.
    agora.giro.copy(agora.giroDoTubarao);
    q.setFromAxisAngle(FRENTE, limitar(Math.atan2(-s.normal.x, s.normal.y), 0, 1.2) * -0.12);
    agora.giro.multiply(q);
  }

  function passoDoSurfe(dt: number): void {
    quebra += VELOCIDADE_DA_ONDA * dt;
    // Fora d'água se respira.
    if (nadador.oxigenio < 0.6) nadador.respirar(dt * 0.4);
    const { x, y } = entrada.mover;
    const pular = entrada.apertou('pular');
    const noFim = surfista.tempo > DURACAO - JANELA_DO_SALTO;
    if (noFim && !avisouSaltar) {
      avisouSaltar = true;
      painel.aviso('JUMP!', JANELA_DO_SALTO);
      som.tocar('confirmar');
    }
    if (noFim && (pular || surfista.tempo > DURACAO)) return saltar(pular);
    const engolido = surfista.passo(dt, x, y, pular);
    posarNaOnda(dt);
    if (!surfista.voando && sorteio.chance(0.8)) espirrar(1, 1.6 + Math.abs(surfista.vf) * 3);
    if (acabou) return ctx.falhar();
    if (engolido) tomarCaldo();
  }

  function tomarCaldo(): void {
    momento = 'caldo';
    tempo = 0;
    som.tocar('estouro');
    camera.tremer(0.9);
    entrada.vibrar(1, 0.4);
    ctx.congelar(0.06);
    if (!placar.ferir(0.18)) acabou = true;
  }

  function passoDoCaldo(dt: number): void {
    quebra += VELOCIDADE_DA_ONDA * dt;
    // Rola dentro da espuma; a tela embranquece e ele volta na frente da onda.
    const t = tempo / CALDO;
    surfista.d -= 3.5 * dt;
    naFace(surfista.d, 0.2, surfista.lugar, surfista.normal);
    posarNaOnda(dt);
    agora.posicao.y += Math.sin(t * Math.PI) * 1.2;
    agora.giro.multiply(q.setFromAxisAngle(ESQUERDA, t * 9));
    if (sorteio.chance(0.9)) espirrar(4, 5);
    if (tempo > CALDO * 0.72 && clarao.material.uniforms['forca']!.value < 0.05) clarear('#ffffff', 1);
    if (tempo < CALDO) return;
    if (acabou) return ctx.falhar();
    surfista.recomecar();
    momento = 'surfe';
    // Sem sair da água de novo.
    tempo = 0.9;
    personagem.tocar('surfar', { transicao: 0 });
    posarNaOnda(0);
    guardar();
    camera.cortar();
  }

  function saltar(comEstilo: boolean): void {
    saltou = comEstilo;
    momento = 'salto';
    tempo = 0;
    som.tocar('pulo');
    som.tocar('zunido', { volume: 0.8 });
    espirrar(60, 5);
    voo.posicao.copy(agora.posicao);
    voo.velocidade.set(-1.2, 12.5, VELOCIDADE_DA_ONDA + surfista.vd);
    voo.mortal = voo.giro = 0;
    personagem.tocar('queda_livre', { transicao: 0.35 });
    if (comEstilo) {
      placar.somar(1000);
      painel.bonus('BIG AIR +1000');
      som.tocar('bonus');
    }
    painel.aviso('', 0);
    painel.cabecas(personagem.id);
  }

  function passoDoSalto(dt: number): void {
    quebra += VELOCIDADE_DA_ONDA * dt;
    voo.velocidade.y -= 7.4 * dt;
    voo.posicao.addScaledVector(voo.velocidade, dt);
    // Uma volta inteira, ou duas no salto bem dado: termina sempre de pé, no alto.
    voo.mortal += dt * (saltou ? 2 : 1) * (Math.PI * 2 / (SALTO - 0.425)) * degrau(0.15, 0.7, tempo);
    voo.giro += dt * 1.1;
    agora.giro.setFromAxisAngle(CIMA, voo.giro);
    // O clipe da queda deita o corpo; aqui ele abre de pé e dá o mortal em volta da cintura.
    agora.giro.multiply(q.setFromAxisAngle(ESQUERDA, -1.35 + voo.mortal));
    v.set(0, QUADRIL, 0);
    agora.posicao.copy(voo.posicao).add(v);
    agora.posicao.sub(v.applyQuaternion(agora.giro));
    // O tubarão segue sozinho e mergulha.
    surfista.f = aproximar(surfista.f, 0.1, 1.2, dt);
    naFace(surfista.d, surfista.f, surfista.lugar, surfista.normal);
    lugar.copy(surfista.lugar).setY(surfista.lugar.y - 0.3 - tempo * 0.9);
    lugar.z += quebra;
    agora.tubarao.copy(lugar);
    if (tempo > SALTO) {
      placar.devolverTempo(60);
      ctx.concluir();
    }
  }

  function clarear(qual: string, forca: number): void {
    const { uniforms } = clarao.material;
    (uniforms['cor']!.value as Color).set(qual);
    uniforms['forca']!.value = forca;
  }

  function animar(): void {
    if (momento === 'nado' || momento === 'abertura') {
      const { forca, desdeArrancada } = nadador;
      const rapido = Math.max(forca, desdeArrancada < 0.7 ? 1 : 0);
      personagem.misturar({ nadar: 1 - rapido + 0.01, nadar_rapido: rapido + 0.01 }, 0.25);
      // O clipe foi feito para pouca velocidade: aqui a braçada é mais larga que rápida.
      personagem.acompanhar(1.5 + nadador.rapidez * 0.22);
    } else if (momento === 'tombo') personagem.misturar({ queda_livre: 1 }, 0.12);
    else if (momento === 'caldo') personagem.misturar({ queda_livre: 1 }, 0.1);
  }

  const relogio = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function linhas(): void {
    const p = nadador.posicao;
    // Como no clipe, a barra de profundidade sobe até encher na superfície.
    const y = momento === 'carona' ? cacador.posicao.y : p.y;
    instrumento.oxigenio = nadador.oxigenio;
    instrumento.profundidade = embaixo.visible ? limitar(1 + y / 27, 0.02, 1) : 1;
    if (total < 5) {
      painel.linhas([
        [(492.9 + p.z * 5.2).toFixed(1), 'X-COORD'],
        [(398 + p.x * 4).toFixed(1), 'Y-COORD'],
        [(124.7 - p.y * 1.4).toFixed(1), 'Z-COORD'],
      ]);
      return;
    }
    const ar = nadador.oxigenio;
    painel.linhas([
      [(ar * 75).toFixed(2), 'O2 REM'],
      [(ar * 659.7).toFixed(1), 'RESERVE'],
      [relogio(total), 'ELAPSED'],
    ]);
  }

  function pintarAgua(dt: number): void {
    agua.tempo.value += dt;
    mundoDaOnda.tempo.value += dt;
    const { uniforms } = clarao.material;
    uniforms['forca']!.value = Math.max(0, uniforms['forca']!.value - dt * 1.5);
    clarao.visible = uniforms['forca']!.value > 0.01;
    if (!embaixo.visible) return;
    const z = visto.z;
    let i = 0;
    while (i + 2 < TRECHOS.length && TRECHOS[i + 1]![0] < z) i++;
    const a = TRECHOS[i]!;
    const b = TRECHOS[i + 1]!;
    const t = degrau(a[0], b[0], z);
    // Perto da superfície tudo clareia.
    const alto = degrau(-13, -1, camera.three.position.y) * 0.35;
    agua.fundo.value.set(a[1]).lerp(cor.set(b[1]), t).lerp(cor.set('#2a5fb0'), alto);
    agua.meio.value.set(a[2]).lerp(cor.set(b[2]), t).lerp(cor.set('#3f86d8'), alto);
    agua.alto.value.set(a[3]).lerp(cor.set(b[3]), t);
    agua.turva.value = misturar(a[4], b[4], t);
    sol.intensity = Math.PI * misturar(a[5], b[5], t) * (1 + alto * 0.5);
  }

  function filmarNado(dt: number): void {
    const p = v.copy(visto);
    if (momento === 'abertura') {
      // De frente e de baixo, entre as algas; depois a câmera dá a volta para as costas.
      const k = degrau(0.9, ABERTURA, tempo);
      const vista: Vista = { volta: misturar(2.5, 0.55, k), distancia: misturar(3.2, 3.3, k), altura: misturar(-0.4, 0.7, k), desvio: 0.4, campo: 58 };
      return tela.mirar(camera, p, nadador.rumo, nadador.subida * 0.5, 0, vista, dt);
    }
    if (momento === 'carona') {
      const k = degrau(0, 1.4, tempo);
      const vista: Vista = { volta: 0.55 + tempo * 0.12, distancia: misturar(3.4, 5.6, k), altura: 1, desvio: 0.6, campo: misturar(60, 72, degrau(2, 4, tempo)) };
      return tela.mirar(camera, vistoTubarao, subidaDaCarona.rumo, subidaDaCarona.subida * 0.75, 0, vista, dt);
    }
    // Passeia devagar de um lado para o outro: o corpo aparece de costas e de lado.
    const passeio = Math.sin(total * 0.23 + 0.6);
    const tonto = cacador.estado === 'tonto';
    const perigo = cacador.estado === 'anuncio' || cacador.estado === 'investida';
    // A câmera vira para o tubarão quando quem joga precisa vê-lo: para escapar ou para montar.
    const lado = giroCurto(nadador.rumo, Math.atan2(cacador.posicao.x - p.x, cacador.posicao.z - p.z));
    const vista: Vista = {
      volta: tonto ? limitar(lado * 0.9, -1.7, 1.7) : perigo && Math.abs(lado) < 1.9 ? limitar(lado * 0.85, -0.95, 0.95) : 0.5 * passeio,
      distancia: 2.15 + nadador.forca * 0.45 + nadador.embalo * 0.5,
      altura: 0.62,
      desvio: perigo ? 0.6 : 0.42,
      campo: 60 + nadador.forca * 6,
    };
    tela.mirar(camera, p, nadador.rumo, nadador.subida * 0.75, nadador.rolagem * 0.35, vista, dt);
  }

  const lenteDaOnda = { giro: 0.8, distancia: 6.2, altura: 1.6, desvio: 1.4, campo: 50 };
  function filmarOnda(dt: number): void {
    const s = surfista;
    const L = lenteDaOnda;
    if (momento === 'salto') {
      // De baixo, contra o céu, na frente dele.
      const k = degrau(0, 0.5, tempo);
      // Segue a cintura, porque os pés dão a volta no mortal.
      w.set(0, QUADRIL, 0).applyQuaternion(personagem.raiz.quaternion).add(visto);
      v.set(w.x - 3.3, Math.max(1.6, w.y - 1.2 - k * 0.8), w.z + 2.2);
      camera.mirar({ posicao: v, olhar: w, campo: 54, taxa: 11, taxaOlhar: 20 }, dt);
      return;
    }
    // Começa e acaba como no clipe, de frente; no meio, abre para se ver o que vem.
    const jogando = degrau(3.2, 5.2, s.tempo) * (1 - degrau(DURACAO - 4.2, DURACAO - 2.4, s.tempo));
    const alvo = { giro: misturar(0.86, 0.3, jogando), distancia: misturar(5.6, 6.8, jogando), altura: misturar(1.1, 1.35, jogando), desvio: misturar(0.1, 1.7, jogando), campo: misturar(50, 60, jogando) };
    for (const k of Object.keys(L) as (keyof typeof L)[]) L[k] = dt ? aproximar(L[k], alvo[k], 2, dt) : alvo[k];
    const perna = vistoTubarao.y;
    v.set(vistoTubarao.x - Math.cos(L.giro) * L.distancia, 0, vistoTubarao.z + Math.sin(L.giro) * L.distancia);
    v.y = Math.max(1.15, perna * 0.62 + L.altura);
    // Na hora do salto a mira sobe, para o aviso não cobrir a cabeça.
    w.set(vistoTubarao.x, perna + 1.05 + 0.75 * degrau(DURACAO - 3.6, DURACAO - 2.4, s.tempo), vistoTubarao.z);
    // Desloca a mira na direção da viagem: sobra tela à frente do jogador.
    w.z += L.desvio;
    w.x -= Math.sin(L.giro) * L.desvio;
    camera.mirar({ posicao: v, olhar: w, campo: L.campo, taxa: 9, taxaOlhar: 11 }, dt);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      Object.assign(seguro, { x: fundo.caminho(0), y: fundo.altura(fundo.caminho(0), 0) + 3.4, z: 0 });
      const material = materialDoFundo();
      embaixo.add(criarFundo(fundo, material));
      await pausa(0.25);
      embaixo.add(criarPedras(fundo, material), criarAlgas(fundo), criarFolhas(fundo), criarNaufragio(fundo));
      await pausa(0.45);
      cardumes = new Cardumes(fundo);
      espelho = criarEspelho();
      embaixo.add(criarAzul(), espelho, cardumes, new Colunas(fundo.bolsoes), new Plancton(), new Feixes());
      await pausa(0.55);
      const [tubarao, sereia, mergulhador, animacoes] = await Promise.all([
        buscarModelo('tubarao'),
        buscarModelo('sereia'),
        buscarModelo('mergulhador'),
        typeof document !== 'undefined' && existeModelo('personagens/animacoes.glb') ? carregarModelo('personagens/animacoes.glb') : null,
      ]);
      const peles = new Map<Material, Material>();
      bicho = new CorpoDeTubarao(tubarao, peles);
      vigias = [BAIA + 40, BAIA + 88, FLORESTA + 40].map((z, i) => ({ corpo: new CorpoDeTubarao(tubarao, peles), fase: i * 2.1 + semente, z }));
      moradores = new Moradores(fundo, sereia, mergulhador, animacoes?.animacoes ?? []);
      embaixo.add(...vigias.map(g => g.corpo.raiz), moradores);
      await pausa(0.75);
      onda = new Onda();
      explosao = new Explosao();
      ceu = criarCeu({ topo: '#2f4fc4', horizonte: '#a9b8f8', sombraDaNuvem: '#8fa2ea', sol: SOL_DA_ONDA, cobertura: 0.5, repeticao: 2 });
      ceu.material.uniforms['mapa']!.value = nuvensDaOnda();
      emCima.add(ceu, onda, explosao, lente);
      for (const e of surfista.encontros) {
        if (e.tipo === 'estrela') {
          const estrela = criarEstrela();
          estrelasDaOnda.set(e, estrela);
          emCima.add(estrela);
          continue;
        }
        const barbatana = criarBarbatana(peles);
        barbatanas.set(e, barbatana);
        emCima.add(barbatana);
      }
      emCima.visible = false;
      solDaOnda.visible = false;
      for (const l of fundo.estrelas) {
        const e = criarEstrela();
        e.position.set(l.x, l.y, l.z);
        estrelas.push(e);
        embaixo.add(e);
      }
      proprio(personagem.raiz, m => molharVivo(m, 0.4, 0.5));
      cena.add(embaixo, emCima, personagem.raiz, bicho.raiz, bolhas, borrifo, clarao);
      cena.add(sol, sol.target, solDaOnda, solDaOnda.target, ambiente);
      agua.imerso.value = 1;
      sons = { vento: som.continuo('vento'), neve: som.continuo('neve'), motor: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      nadador.por(seguro.x, seguro.y, seguro.z, rumoDoCaminho(0), 2.5);
      momento = ctx.quieto ? 'nado' : 'abertura';
      personagem.misturar({ nadar: 1 }, 0);
      posarNadador();
      posarTubarao();
      guardar();
      visto.copy(nadador.posicao);
      tela.cortar(nadador.rumo);
      painel.localizar(LONGITUDE, LATITUDE, instrumento);
      painel.cabecas(personagem.id);
      linhas();
    },

    passo(dt) {
      guardar();
      tempo += dt;
      total += dt;
      if (cabecas < 3 && (cabecas += dt) >= 3) painel.cabecas(null);
      switch (momento) {
        case 'abertura': {
          nadador.passo(dt, { x: 0, y: 0, arrancar: false, forte: false });
          nadador.oxigenio = 1;
          const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
          if (tempo < ABERTURA && !pular) break;
          momento = 'nado';
          tempo = 0;
          painel.aviso('GO!');
          break;
        }
        case 'nado': passoDoNado(dt); break;
        case 'tombo': passoDoTombo(dt); break;
        case 'carona': passoDaCarona(dt); break;
        case 'surfe': passoDoSurfe(dt); break;
        case 'caldo': passoDoCaldo(dt); break;
        case 'salto': passoDoSalto(dt); break;
      }
      if (momento === 'abertura' || momento === 'nado' || momento === 'tombo') {
        posarNadador();
        posarTubarao();
      }
      animar();
      linhas();
      const naAgua = embaixo.visible;
      const r = limitar(nadador.rapidez / 9, 0, 1);
      sons.motor.ajustar(naAgua ? 0.1 + (cacador.estado === 'investida' ? 0.35 : 0) : 0, 0.55);
      sons.neve.ajustar(naAgua ? 0.03 + r * 0.05 : 0.34 + (momento === 'surfe' ? surfista.perigo * 0.4 : 0), naAgua ? 0.25 : 0.55);
      sons.vento.ajustar(naAgua ? 0 : 0.2, 0.8);
      for (const e of estrelas) e.rotation.y += dt * 2.4;
      for (const e of estrelasDaOnda.values()) e.rotation.y += dt * 2.8;
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      raiz.visible = !(momento === 'nado' && protegido > 0.3 && Math.floor(protegido * 11) % 3 === 2);
      bicho.raiz.position.lerpVectors(antes.tubarao, agora.tubarao, alfa);
      bicho.raiz.quaternion.slerpQuaternions(antes.giroDoTubarao, agora.giroDoTubarao, alfa);
      vistoTubarao.copy(bicho.raiz.position);
      // O que a câmera segue é o quadril, que não balança com a pose.
      visto.set(0, embaixo.visible ? QUADRIL : 0, 0).applyQuaternion(raiz.quaternion).add(raiz.position);
      personagem.atualizar(dt);
      bolhas.atualizar(dt);
      borrifo.atualizar(dt);
      pintarAgua(dt);

      if (embaixo.visible) {
        const rapidez = momento === 'carona' ? subidaDaCarona.rapidez : cacador.velocidade.length();
        bicho.animar(dt, rapidez, cacador.curva, cacador.boca, momento === 'carona' ? 0.5 : 0);
        for (const g of vigias) rondar(g, dt);
        cardumes.atualizar(total, visto);
        moradores.atualizar(total, dt, visto);
        filmarNado(dt);
        const c = camera.three.position;
        espelho.position.set(c.x, 0, c.z);
        v.copy(visto);
        v.addScaledVector(nadador.frente(w).setY(0), 9);
        sol.seguir(v);
        return;
      }
      bicho.animar(dt, 7, 0, momento === 'salto' ? 0.4 : 0.12, 0.85);
      const z = misturar(antes.quebra, quebra, alfa);
      onda.position.z = explosao.position.z = z;
      mundoDaOnda.quebra.value = z;
      const { d, f, voando, tempo: t } = surfista;
      mundoDaOnda.esteira.value = [d - 1.6, andadoNaFace(d, f), voando || momento !== 'surfe' ? 0 : degrau(0.4, 1.4, tempo), limitar(-surfista.vf * 0.55, -0.5, 0.5)];
      ceu.material.uniforms['deslocar']!.value += dt * 0.0015;
      for (const [e, malha] of [...barbatanas, ...estrelasDaOnda] as [Encontro, Mesh][]) {
        const onde = surfista.distancia(e);
        const vivo = t > 0 && onde > -6 && onde < 60 && momento !== 'salto';
        malha.visible = vivo && !(e.tipo === 'estrela' && e.feito);
        if (!malha.visible) continue;
        naFace(onde, e.f, lugar, normal);
        malha.position.copy(lugar).setZ(z + onde);
        if (e.tipo === 'estrela') malha.position.addScaledVector(normal, 1.25);
        else {
          malha.quaternion.setFromUnitVectors(CIMA, w.copy(normal).lerp(CIMA, 0.4).normalize());
          malha.position.addScaledVector(normal, -0.12 + Math.sin(total * 3 + e.quando) * 0.07);
        }
      }
      filmarOnda(dt);
      solDaOnda.seguir(visto);
      lente.atualizar(camera.three, 0.8, dt);
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
      agua.imerso.value = 1;
    },

    piloto,
  };

  /** Tubarões do fundo da cena: passam longe e não atacam. */
  function rondar(g: (typeof vigias)[number], dt: number): void {
    const { raiz } = g.corpo;
    raiz.visible = Math.abs(g.z - visto.z) < 80;
    if (!raiz.visible) return;
    const a = g.fase + total * 0.24;
    const largo = Math.min(20, fundo.meiaLargura(g.z) - 6);
    raiz.position.set(fundo.centro(g.z) + Math.sin(a) * largo, -10 + Math.sin(a * 2.3) * 3, g.z + Math.cos(a) * 13);
    raiz.rotation.set(0, Math.atan2(Math.cos(a) * largo, -Math.sin(a) * 13), -0.12, 'YXZ');
    g.corpo.animar(dt, 4.5, 0.24, 0.1);
  }

  function piloto() {
    if (momento === 'nado') {
      const p = nadador.posicao;
      const alvo = u;
      if (cacador.estado === 'tonto') alvo.copy(cacador.posicao);
      else {
        const z = p.z + 7;
        alvo.set(fundo.caminho(z), 0, z);
        alvo.y = fundo.altura(alvo.x, z) + misturar(4.5, 8.5, degrau(BAIA + 6, BAIA + 24, z) * (1 - degrau(FLORESTA - 6, FLORESTA + 8, z)));
        // No fim da passagem dá meia-volta, pelo outro lado, enquanto o tubarão não vem.
        if (p.z > FIM - 22 || (p.z > FIM - 40 && Math.cos(nadador.rumo) < 0)) {
          const volta = FIM - 60;
          const c = fundo.centro(volta);
          alvo.set(c + (fundo.caminho(volta) > c ? -10 : 10), alvo.y, volta);
        }
        // Estrela ao lado fica para trás: virar para ela seria andar em círculo.
        const e = estrelas.find(x => x.visible && x.position.z > p.z + 3 && x.position.z < p.z + 18);
        if (e) alvo.copy(e.position);
        const b = fundo.bolsoes.find(x => x.z > p.z + 0.5 && x.z < p.z + 14);
        if (b && nadador.oxigenio < 0.72 && !e) alvo.set(b.x, b.y + 4, b.z);
      }
      const rumo = Math.atan2(alvo.x - p.x, alvo.z - p.z);
      const sobe = Math.atan2(alvo.y - p.y, Math.hypot(alvo.x - p.x, alvo.z - p.z));
      let x = limitar(-giroCurto(nadador.rumo, rumo) * 2.4, -1, 1);
      let y = limitar(sobe / MAIOR_SUBIDA, -1, 1);
      let pular = false;
      if (cacador.estado === 'investida') {
        const d = cacador.posicao.distanceTo(p) - FOCINHO;
        // Escapa para o lado mais livre, na hora em que o tubarão trava.
        const c = fundo.centro(p.z);
        x = p.x > c ? 1 : -1;
        y = 0.3;
        pular = d < 4.8;
      }
      return { x, y, pular, especial: nadador.oxigenio > 0.7 && cacador.estado !== 'tonto' };
    }
    if (momento === 'surfe') {
      const s = surfista;
      let alvo = 0.5;
      const perto = s.encontros.filter(e => !e.feito && s.distancia(e) > s.d - 1.5 && s.distancia(e) < s.d + 13);
      const estrela = perto.find(e => e.tipo === 'estrela');
      if (estrela) alvo = estrela.f;
      const barbatana = perto.filter(e => e.tipo === 'barbatana' && s.distancia(e) < s.d + 9);
      for (const b of barbatana) if (Math.abs(b.f - alvo) < 0.2) alvo = b.f + (b.f > 0.45 ? -0.26 : 0.26);
      const pular = barbatana.some(b => Math.abs(b.f - s.f) < 0.12 && s.distancia(b) - s.d < 1.9 && s.distancia(b) - s.d > 0.4);
      const noFim = s.tempo > DURACAO - JANELA_DO_SALTO + 0.8;
      return { x: limitar((10.5 - s.d) * 0.6, -1, 1), y: limitar((alvo - s.f) * 5 + 0.06, -1, 1), pular: pular || noFim };
    }
    return {};
  }
}

/** Tampa de cor que cobre a tela por um instante: a passagem da água para o ar, um apagão. */
function criarClarao(): Mesh<PlaneGeometry, ShaderMaterial> {
  const clarao = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { cor: { value: new Color('#ffffff') }, forca: { value: 0 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform vec3 cor; uniform float forca; void main() { gl_FragColor = vec4(cor, min(1.0, forca)); }',
    }),
  );
  clarao.frustumCulled = false;
  clarao.renderOrder = 950;
  return clarao;
}
