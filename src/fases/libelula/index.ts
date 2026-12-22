import { DirectionalLight, Fog, Group, MeshPhongMaterial, type Object3D, PointLight, Quaternion, Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, Mola, misturar, saidaCubica } from '../../motor/contas';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Lente } from '../../motor/efeitos/lente';
import { Discos } from '../../motor/efeitos/particulas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { ALTURA, Esfera, LARGURA } from '../../motor/painel/instrumentos';
import { PASSO } from '../../motor/laco';
import type { Personagem } from '../../motor/personagem';
import type { Contexto, Fase } from '../../motor/tipos';
import { criarDesfiladeiro, criarNuvens, Ruas } from './ambiente';
import { CameraDeVoo, DE_COSTAS, type Vista } from './camera';
import { chamar, Gestos } from './elenco';
import { construir } from './estruturas';
import { comReflexo, materialDaFachada, materialDoAco, pintarPanorama, SOL } from './fachadas';
import { Libelula } from './libelula';
import { Pedreiro } from './pedreiro';
import { CENAS, type Estilo, MAQUINA, NAVE_MAE, type Percurso, rota, sortearPercurso, type Voador } from './percurso';
import { levantar } from './predios';
import { distancia, type Solido } from './solidos';
import { CEU, FIM, Trajeto } from './trajeto';
import { altoDoVoador, ASSENTO_DA_MAQUINA, criarPranchaAmarela, Esquadrilha, Helicoptero, ParafusoAereo, Passaros, Voadores } from './voadores';
import { CORPO, Voo } from './voo';

type Momento = 'abertura' | 'voo' | 'rodopio' | 'despedida';

const LONGITUDE = -118.25;
const LATITUDE = 34.05;
const ABERTURA = 5.4;
/** Quando RAY cai sentado na garupa. */
const ENCAIXE = 2.7;
const DESPEDIDA = 5.6;
/** Velocidade contra a parede, em m/s, que faz a libélula rodopiar. */
const BATIDA_FORTE = 17;
/** Os homens do clipe são grandes perto do bicho: três quartos do molde. */
const PORTE = 0.74;
const LUGAR = { dutch: new Vector3(0, -0.46, 0.02), ray: new Vector3(0, -0.47, -0.62) };

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Voo de libélula: das pedras aos prédios, dos prédios ao céu dos balões e discos voadores. */
export default function libelula(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente } = ctx;
  const trajeto = new Trajeto(semente);
  const voo = new Voo(trajeto);
  const tela = new CameraDeVoo();
  const esfera = new Esfera();
  const sol = new Sol({ direcao: SOL, sombra: 150, resolucao: 3072, forca: 0.85, cor: '#fff2dc' });
  const ambiente = luzAmbiente('#d3d6ea', 0.76);
  /** Claridade que volta dos prédios iluminados: dá volume às faces na sombra. */
  const rebatida = new DirectionalLight('#d6dcff', 0.42 * Math.PI);
  const lanterna = new PointLight('#fff0e0', 0, 13, 1.1);
  const nevoa = new Fog('#8fb0fb', 90, 1700);
  const lente = new Lente(SOL);
  const fiapos = new Discos(260, '#ffffff');
  const montaria = new Group();
  let percurso: Percurso;
  let ceu: Ceu;
  let bicho: Libelula;
  let voadores: Voadores;
  let ruas: Ruas;
  let dutch: Personagem;
  let ray: Personagem;
  let milo: Personagem;
  let buck: Personagem;
  let maquina: ParafusoAereo;
  let helicoptero: Helicoptero;
  let jatos: Esquadrilha;
  let avioes: Esquadrilha;
  let passaros: Passaros;
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  let sons: Record<'vento' | 'asas', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  /** Segundos do momento atual e da fase inteira. */
  let tempo = 0;
  let relogio = 0;
  let protegido = 0;
  let raspou = 0;
  let acabou = false;
  let concluiu = false;
  let luz = 1;
  let giroSolto = 0;
  let dePerfil = 0;
  let quedaDeBuck = -1;
  let avisouTombo = 0;
  let cenaAtual = -1;
  let forcaDasAsas = 1;
  const vista: Vista = { ...DE_COSTAS };
  const bracos = new Mola(60, 11);
  const gestos = new Gestos();
  const passouPor = new Set<object>();
  const antes = { posicao: new Vector3(), giro: new Quaternion(), s: 0, guinada: 0, rolagem: 0 };
  const agora = { posicao: new Vector3(), giro: new Quaternion() };
  /** O que se desenha: entre o passo anterior e o atual, inclusive os relógios. */
  const visto = { posicao: new Vector3(), giro: new Quaternion(), s: 0, guinada: 0, rolagem: 0, tempo: 0, relogio: 0 };
  const inicioDeBuck = new Vector3();
  const lugarDaMaquina = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const fora = new Vector3();
  const pior = new Vector3();
  const ovo: Extract<Solido, { forma: 'ovo' }> = { forma: 'ovo', x: 0, y: 0, z: 0, raio: 1, alto: 1 };

  som.receita('raspao', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 0.5, 0.22, 0.01), t, 0.22, 'bandpass', 3100 * tom, 1100 * tom, 1.6);
    o.nota(o.envelope(s, t, 0.16, 0.12), t, 310 * tom, 160, 0.1, 'triangle');
  });
  som.receita('tombo', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 0.4, 0.4, 0.12), t, 0.4, 'bandpass', 420 * tom, 1900 * tom, 1.3);
  });
  som.receita('disco', (o, s, t, tom) => {
    for (let i = 0; i < 5; i++) o.nota(o.envelope(s, t + i * 0.16, 0.09, 0.3, 0.05), t + i * 0.16, 520 * tom * (i % 2 ? 1.5 : 1), 700 * tom, 0.26, 'sine');
  });

  /** Põe o corpo no mundo a partir do voo. */
  function posar(): void {
    trajeto.ponto(voo.s, voo.u, voo.v, agora.posicao);
    agora.giro.setFromAxisAngle(CIMA, trajeto.rumo(voo.s) + voo.guinada);
    agora.giro.multiply(q.setFromAxisAngle(ESQUERDA, -voo.arfagem));
    agora.giro.multiply(q.setFromAxisAngle(FRENTE, voo.rolagem + giroSolto));
  }

  function guardar(): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.s = voo.s;
    antes.guinada = voo.guinada;
    antes.rolagem = voo.rolagem;
  }

  /** Quanto falta até a coisa mais próxima, com os voadores que se mexem. */
  function livreEm(p: Vector3, s: number, saida: Vector3): number {
    let menor = percurso.solidos.menor(p, s, saida);
    if (s < CEU) return menor;
    for (const o of percurso.voadores) {
      if (o.tipo === 'dirigivel' || Math.abs(o.s - s) > o.raio + 14) continue;
      porOvo(o);
      const d = distancia(ovo, p, w);
      if (d >= menor) continue;
      menor = d;
      saida.copy(w);
    }
    return menor;
  }

  function porOvo(o: Exclude<Voador, { tipo: 'dirigivel' }>): void {
    const { x, y, z } = voadores.onde(o, relogio, v2);
    const alto = altoDoVoador(o);
    Object.assign(ovo, { x, y: y + (o.tipo === 'disco' ? o.raio * 0.08 : -o.raio * 0.3), z, raio: o.raio * 1.02, alto });
  }
  const v2 = new Vector3();

  function conferirBatidas(): void {
    let fundo = 0;
    let deAsa = true;
    for (const { p, raio, asa } of CORPO) {
      v.copy(p).applyQuaternion(agora.giro).add(agora.posicao);
      const d = livreEm(v, voo.s, fora) - raio;
      // Corpo na parede é batida de corpo, mesmo que uma asa tenha entrado mais fundo.
      if (d >= 0 || (asa ? d >= fundo || !deAsa : !deAsa && d >= fundo)) continue;
      fundo = d;
      deAsa = asa;
      pior.copy(fora);
    }
    if (fundo === 0) return;
    const rumo = trajeto.rumo(voo.s);
    const ns = pior.x * Math.sin(rumo) + pior.z * Math.cos(rumo);
    const nu = pior.x * Math.cos(rumo) - pior.z * Math.sin(rumo);
    const forca = voo.bater(ns, nu, pior.y, -fundo);
    // Devagar contra a parede também rodopia: senão ficaria grudada nela.
    const deFrente = ns < -0.5 && (forca > BATIDA_FORTE || voo.vs < 9);
    // Nas cenas não há castigo, mas ela ainda precisa voltar ao caminho livre.
    if (deFrente && naCena() >= 0) return rodopiar(false);
    if (protegido > 0) return;
    if (deFrente) return rodopiar();
    if (forca < 1.5 && raspou > 0) return;
    if (raspou <= 0) {
      som.tocar(deAsa ? 'raspao' : 'batida', { volume: 0.5, tom: 1.2 });
      camera.tremer(deAsa ? 0.2 : 0.35);
      entrada.vibrar(0.4, 0.12);
      soltarFiapos(10, 4);
      if (!placar.ferir(deAsa ? 0.03 : 0.07)) acabou = true;
      voo.vs *= 0.72;
    }
    raspou = 0.55;
    if (acabou) rodopiar();
  }

  /** Batida de frente: rodopia para trás e volta sozinha ao caminho livre. */
  function rodopiar(fere = true): void {
    momento = 'rodopio';
    tempo = 0;
    voo.vs = -36;
    voo.vu *= 0.3;
    voo.vv = 3;
    som.tocar('batida');
    camera.tremer(0.75);
    camera.empurrar(5);
    entrada.vibrar(1, 0.3);
    ctx.congelar(0.08);
    soltarFiapos(46, 9);
    if (fere && !acabou && !placar.ferir(0.18)) acabou = true;
  }

  function passoDoRodopio(dt: number): void {
    const dura = acabou ? 1.7 : 1.25;
    const k = limitar(tempo / dura, 0, 1);
    giroSolto = saidaCubica(k) * TAU * (acabou ? 2.5 : 1);
    forcaDasAsas = acabou ? 0.25 : misturar(0.4, 1, k);
    voo.tombo = aproximar(voo.tombo, 0, 6, dt);
    voo.rolagem = aproximar(voo.rolagem, 0, 5, dt);
    voo.arfagem = aproximar(voo.arfagem, acabou ? -0.7 : 0.25 * (1 - k), 5, dt);
    voo.vs = aproximar(voo.vs, 0, 1.7, dt);
    voo.s = Math.max(0, voo.s + voo.vs * dt);
    // Primeiro recua; depois desliza para o lado por onde dá para passar.
    const livre = rota(percurso.passagens, voo.s + 22);
    const puxa = degrau(0.35, 0.9, k) * 4.5;
    if (acabou) voo.v = Math.max(-trajeto.folga(voo.s), voo.v - 14 * dt * k);
    else {
      voo.u = aproximar(voo.u, livre.u, puxa, dt);
      voo.v = aproximar(voo.v, livre.v, puxa, dt);
    }
    if (tempo < dura) return;
    if (acabou) return ctx.falhar();
    giroSolto = 0;
    forcaDasAsas = 1;
    voo.por(voo.s, voo.u, voo.v, 8);
    momento = 'voo';
    tempo = 0;
    protegido = 1.6;
    // De volta diante do mesmo vão: avisa de novo.
    avisouTombo = Math.min(avisouTombo, voo.s);
  }

  function soltarFiapos(quantos: number, forca: number): void {
    for (let i = 0; i < quantos; i++) {
      w.set(0, 0, 0);
      fiapos.emitir({ posicao: agora.posicao, velocidade: w, espalhar: forca, vida: 0.7, tamanho: 0.14, alfa: 0.7 });
    }
  }

  function pegarEstrelas(): void {
    for (const e of estrelas) {
      if (!e.visible || e.position.distanceToSquared(agora.posicao) > 3.6 ** 2) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  const naCena = () => CENAS.findIndex(c => voo.s > c.s0 && voo.s < c.s1);
  /** Nas cenas o corredor estreita aos poucos: quem não vê a frente não alcança os prédios. */
  const aperto = () => Math.max(...CENAS.map(c => 6 * degrau(c.s0 - 30, c.s0, voo.s) * (1 - degrau(c.s1, c.s1 + 15, voo.s))));

  function passoDoVoo(dt: number): void {
    protegido -= dt;
    raspou -= dt;
    voo.passo(dt, {
      x: entrada.mover.x,
      y: entrada.mover.y,
      tombar: entrada.segurando('pular'),
      acelerar: entrada.segurando('especial'),
    }, aperto());
    if (entrada.apertou('pular')) som.tocar('tombo', { volume: 0.6 });
    if (entrada.apertou('especial')) {
      som.tocar('zunido', { volume: 0.5, tom: 1.3 });
      camera.empurrar(4);
    }
    // Com a câmera de frente ninguém vê o que vem: não há castigo.
    if (naCena() >= 0) protegido = Math.max(protegido, 0.25);
    posar();
    conferirBatidas();
    if (momento !== 'voo') return;
    posar();
    pegarEstrelas();
    avisar();
    if (voo.s > FIM - 62) despedir();
  }

  function avisar(): void {
    for (const e of percurso.estruturas) {
      if (e.tipo !== 'fenda' && e.tipo !== 'colunata') continue;
      const [entra, sai] = [e.s - e.fundo / 2, e.s + e.fundo / 2];
      if (avisouTombo < e.s && voo.s > e.s - 62 && voo.s < e.s) {
        avisouTombo = e.s;
        painel.aviso('TILT!', 1.3);
        som.tocar('bonus', { volume: 0.5, tom: 1.3 });
      }
      if (voo.s > entra + 1 && voo.s < sai && Math.abs(voo.tombo) < 0.75) passouPor.delete(e);
      else if (voo.s > entra && voo.s < sai) passouPor.add(e);
      if (voo.s > sai + 2 && voo.s < sai + 30 && passouPor.has(e)) {
        passouPor.delete(e);
        placar.somar(300);
        painel.bonus('KNIFE EDGE +300');
        som.tocar('bonus');
      }
    }
    if (voo.s > NAVE_MAE - 90 && !passouPor.has(estrelas)) {
      passouPor.add(estrelas);
      som.tocar('disco');
    }
    if (voo.s > NAVE_MAE + 6 && quedaDeBuck < 0) {
      quedaDeBuck = 0;
      const { u, v: alto } = rota(percurso.passagens, voo.s + 60);
      trajeto.ponto(voo.s + 46, u + 5, alto + 6, inicioDeBuck);
      som.tocar('zunido', { volume: 0.6, tom: 0.8 });
    }
  }

  function despedir(): void {
    momento = 'despedida';
    tempo = 0;
    placar.devolverTempo(60);
    painel.aviso('JUMP!', 1.6);
  }

  function passoDaDespedida(dt: number): void {
    voo.passo(dt, { x: limitar(voo.u * 0.12, -1, 1), y: limitar(-voo.v * 0.12, -1, 1), tombar: false, acelerar: false });
    posar();
    if (tempo > DESPEDIDA && !concluiu) {
      concluiu = true;
      ctx.concluir();
    }
  }

  function passoDaAbertura(dt: number): void {
    // Paira no lugar, esperando a garupa.
    voo.vs = aproximar(voo.vs, tempo < ENCAIXE ? 5 : 15, 2, dt);
    voo.s += voo.vs * dt;
    voo.v = Math.sin(tempo * 1.7) * 0.35 - Math.exp(-Math.max(0, tempo - ENCAIXE) * 4) * (tempo > ENCAIXE ? 0.8 : 0) * Math.sin(Math.max(0, tempo - ENCAIXE) * 9);
    voo.rolagem = Math.sin(tempo * 1.3) * 0.06;
    voo.arfagem = tempo < ENCAIXE ? 0.12 : -0.05;
    posar();
    if (tempo >= ENCAIXE && tempo - dt < ENCAIXE) {
      som.tocar('pouso', { volume: 0.8 });
      camera.tremer(0.35);
      pegarRay();
      ray.tocar('montar_garupa', { transicao: 0.18 });
    }
    const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
    if (tempo < ABERTURA && !pular) return;
    decolar();
  }

  let pegou = false;
  function pegarRay(): void {
    if (pegou) return;
    pegou = true;
    placar.somar(500);
    painel.bonus('CATCH +500');
  }

  function decolar(): void {
    momento = 'voo';
    tempo = 0;
    pegarRay();
    const pulou = voo.s < 0;
    ray.tocar('montar_garupa', { transicao: 0.1 });
    voo.por(Math.max(voo.s, 0), 0, 0, 18);
    if (pulou) {
      // Quem pula a abertura já aparece voando: nada de arrastar a libélula e a câmera até lá.
      posar();
      guardar();
      tela.cortar(trajeto.rumo(voo.s));
      camera.cortar();
    }
    protegido = 1;
    painel.aviso('GO!');
    som.tocar('zunido', { volume: 0.5 });
  }

  function linhas(): void {
    const grau = (((-(trajeto.rumo(voo.s) + voo.guinada) * 180) / Math.PI) % 360 + 360) % 360;
    painel.linhas([
      [String(Math.round(agora.posicao.y * 3.28)).padStart(5, '0'), 'ALTITUDE'],
      [String(Math.max(0, Math.round(voo.vs * 2.24))).padStart(3, '0'), 'AIRSPEED'],
      [`${String(Math.round(grau) % 360).padStart(3, '0')}°`, 'HEADING'],
    ]);
    esfera.arfagem = voo.arfagem;
    esfera.rolagem = -(voo.rolagem + giroSolto);
    esfera.rumo = trajeto.rumo(voo.s) + voo.guinada;
  }

  /** Quanto de sol chega ao jogador: caminha até a borda dos prédios em direção à luz. */
  function solEm(p: Vector3): number {
    const rumo = trajeto.rumo(voo.s);
    const avanca = SOL.x * Math.sin(rumo) + SOL.z * Math.cos(rumo);
    let claro = 1;
    for (let d = 5; d < 240; ) {
      v.copy(p).addScaledVector(SOL, d);
      const longe = percurso.solidos.menor(v, voo.s + avanca * d, fora);
      if (longe < 0.05) return 0;
      claro = Math.min(claro, (longe / d) * 14);
      d += Math.max(2.5, Math.min(longe * 0.9, 30));
    }
    return claro;
  }

  /** Câmera do clipe nos trechos livres; de costas no resto. */
  function escolherVista(): { corta: boolean; taxa: number } {
    const i = naCena();
    const mudou = i !== cenaAtual;
    cenaAtual = i;
    Object.assign(vista, DE_COSTAS);
    vista.distancia += voo.acelerando * 0.9;
    vista.campo += voo.acelerando * 9;
    if (i < 0) {
      if (!entrada.segurando('acao') || momento !== 'voo') return { corta: false, taxa: 3.4 };
      Object.assign(vista, { volta: 2.95, distancia: 5.4, altura: 1.6, mira: 0.45, desvio: 0, campo: 52, gira: 0.75 });
      return { corta: false, taxa: 6 };
    }
    const c = CENAS[i]!;
    const k = (visto.s - c.s0) / (c.s1 - c.s0);
    if (c.vista === 'recuo') {
      if (k > 0.8) return { corta: false, taxa: 5 };
      Object.assign(vista, { volta: 3.02, distancia: 4.3, altura: 1.6, mira: 0.45, desvio: 0.2, campo: 56, gira: 0.7 });
      return { corta: mudou, taxa: 2 };
    }
    if (c.vista === 'maquina') return { corta: false, taxa: 4 };
    if (k > 0.8) return { corta: false, taxa: 4.4 };
    const lado = c.vista === 'lado' && k < 0.36;
    if (lado) Object.assign(vista, { volta: 1.3, distancia: 4.2, altura: 0.75, mira: 0.4, desvio: -0.3, campo: 54, gira: 0.6 });
    else Object.assign(vista, { volta: 2.93, distancia: 4.3, altura: 1.25, mira: 0.4, desvio: -0.15, campo: 54, gira: 0.85, torta: c.vista === 'frente' ? 0.3 : 0.12 });
    return { corta: false, taxa: 3.6 };
  }

  function filmar(dt: number): void {
    const { posicao } = visto;
    const rumo = trajeto.rumo(visto.s) + visto.guinada * 0.5;
    const livre = (p: Vector3) => livreEm(p, visto.s - 5, fora);
    if (momento === 'abertura') return filmarAbertura(dt, rumo);
    if (momento === 'despedida') return filmarDespedida(dt, rumo);
    const c = CENAS[4]!;
    if (visto.s > c.s0 && visto.s < MAQUINA - 14 && momento === 'voo') {
      // MILO de perto, com a libélula chegando por trás dele.
      const k = (visto.s - c.s0) / (MAQUINA - 14 - c.s0);
      maquina.updateMatrixWorld();
      v.set(4.2 - k * 6, 1.7 - k * 0.6, 10.4 + k * 0.8).applyMatrix4(maquina.matrixWorld);
      w.set(0.2, 2.35, 0).applyMatrix4(maquina.matrixWorld);
      camera.mirar({ posicao: v, olhar: w, campo: 48, rolagem: 0.05 - k * 0.12, taxa: Infinity }, dt);
      dePerfil = 1;
      return;
    }
    if (dePerfil) {
      dePerfil = 0;
      tela.cortar(rumo);
      camera.cortar();
    }
    const { corta, taxa } = escolherVista();
    if (corta) tela.cortar(rumo, vista);
    if (voo.acelerando > 0.4) camera.tremer(dt * 0.35);
    tela.mirar(camera, posicao, rumo, visto.rolagem, vista, { taxa, livre }, dt);
  }

  function filmarAbertura(dt: number, rumo: number): void {
    const { posicao } = visto;
    const em = (lado: number, alto: number, frente: number, alvo: Vector3) =>
      alvo.set(posicao.x + Math.cos(rumo) * lado + Math.sin(rumo) * frente, posicao.y + alto, posicao.z - Math.sin(rumo) * lado + Math.cos(rumo) * frente);
    if (visto.tempo < ENCAIXE + 0.35) {
      // De frente e de baixo: a cabeça verde no pé da tela e RAY caindo contra o céu, até a garupa.
      const k = degrau(0.6, ENCAIXE, visto.tempo);
      em(misturar(2.6, 2.1, k), misturar(-0.7, 0.75, k), misturar(5.4, 4.3, k), v);
      em(misturar(0.4, 0, k), misturar(3.9, 0.5, k), -0.4, w);
      camera.mirar({ posicao: v, olhar: w, campo: misturar(66, 54, k), rolagem: 0.07 * (1 - k), taxa: Infinity }, dt);
      tela.cortar(rumo, { ...DE_COSTAS, volta: 2.6, distancia: 4.8, altura: 0.75, mira: 0.45, desvio: 0 });
      return;
    }
    Object.assign(vista, DE_COSTAS);
    tela.mirar(camera, posicao, rumo, visto.rolagem, vista, { taxa: 2.6 }, dt);
  }

  function filmarDespedida(dt: number, rumo: number): void {
    if (visto.tempo < 3.3) {
      Object.assign(vista, { volta: 1.75, distancia: 5.4, altura: 0.8, mira: 0.45, desvio: 0.5, campo: 58, gira: 0.4 });
      return tela.mirar(camera, visto.posicao, rumo, visto.rolagem, vista, { taxa: 3.2 }, dt);
    }
    // Olha para baixo e acompanha RAY sumindo nas nuvens.
    v.copy(visto.posicao).addScaledVector(CIMA, 2.6);
    v.x -= Math.sin(rumo) * 5.2;
    v.z -= Math.cos(rumo) * 5.2;
    w.copy(ray.raiz.position);
    w.lerp(visto.posicao, 0.12);
    camera.mirar({ posicao: v, olhar: w, campo: 44, taxa: 4 }, dt);
  }

  /** Senta alguém no lombo, no lugar e no giro da libélula. */
  function sentar(quem: Personagem, lugar: Vector3): void {
    quem.raiz.position.copy(lugar).applyQuaternion(visto.giro).add(visto.posicao);
    quem.raiz.quaternion.copy(visto.giro);
  }

  function animarElenco(dt: number): void {
    sentar(dutch, LUGAR.dutch);
    sentar(ray, LUGAR.ray);
    if (personagem !== dutch && personagem !== ray) personagem.raiz.position.copy(visto.posicao);
    const deLado = Math.abs(voo.tombo);
    const t = visto.tempo;

    if (momento === 'abertura' && t < ENCAIXE) {
      // Cai do carro da fase anterior dando mortais.
      const falta = 1 - t / ENCAIXE;
      v.set(0, falta * 10 + 7 * falta * (1 - falta), -falta * 3).applyAxisAngle(CIMA, trajeto.rumo(visto.s));
      ray.raiz.position.add(v);
      const gira = -TAU * 2 * falta;
      q.setFromAxisAngle(ESQUERDA, gira);
      ray.raiz.quaternion.multiply(q);
      // Em volta da cintura, não dos pés.
      v.set(0, 0.95, 0).applyQuaternion(ray.raiz.quaternion);
      w.set(0, 0.95, 0).applyQuaternion(visto.giro);
      ray.raiz.position.add(w).sub(v);
    }
    if (momento === 'despedida' && t > 1.5) {
      // Passa a perna, acena e se joga para o lado.
      const vira = degrau(1.5, 2.2, t);
      q.setFromAxisAngle(CIMA, vira * 1.35);
      ray.raiz.quaternion.multiply(q);
      v.set(vira * 0.12, 0, 0).applyQuaternion(visto.giro);
      ray.raiz.position.add(v);
      const solto = Math.max(0, t - 2.9);
      if (solto > 0) {
        const rumo = trajeto.rumo(visto.s);
        v.set(Math.cos(rumo) * 3.4 * solto - Math.sin(rumo) * 5 * solto, 2.6 * solto - 7.5 * solto * solto, -Math.sin(rumo) * 3.4 * solto - Math.cos(rumo) * 5 * solto);
        ray.raiz.position.add(v);
        q.setFromAxisAngle(ESQUERDA, -solto * 1.1);
        ray.raiz.quaternion.multiply(q);
        ray.tocar('queda_livre', { transicao: 0.35 });
      }
    }
    gestos.desfazer();
    for (const quem of new Set([dutch, ray, milo, buck])) quem.atualizar(dt);

    const passos = Math.max(1, Math.ceil(dt / 0.02));
    const abrir = momento === 'voo' ? Math.max(deLado, voo.acelerando * 0.45) : momento === 'despedida' && t > 0.5 && t < 2.8 ? 0.8 : 0;
    for (let i = 0; i < passos; i++) bracos.passo(abrir, dt / passos);
    const naGarupa = momento !== 'abertura' || t > ENCAIXE;
    if (naGarupa && !(momento === 'despedida' && t > 2.9)) {
      const abre = Math.max(0, bracos.valor);
      gestos.girar(ray, 'braco_E', FRENTE, abre * 0.95);
      gestos.girar(ray, 'braco_D', FRENTE, -abre * 0.95);
      gestos.girar(ray, 'antebraco_E', FRENTE, abre * 0.35);
      gestos.girar(ray, 'antebraco_D', FRENTE, -abre * 0.35);
      gestos.girar(ray, 'cabeca', CIMA, Math.sin(visto.relogio * 0.7) * 0.35);
    }
    // Os dois jogam o corpo contra a curva e olham para onde vão.
    const inclina = limitar(-voo.vu / 21, -1, 1);
    for (const quem of [dutch, ray]) {
      if (quem === ray && !naGarupa) continue;
      gestos.girar(quem, 'coluna', FRENTE, -inclina * 0.16 - voo.tombo * 0.12);
      gestos.girar(quem, 'pescoco', CIMA, -inclina * 0.3);
    }
    gestos.girar(dutch, 'cabeca', FRENTE, -visto.rolagem * 0.28);
    gestos.girar(dutch, 'cabeca', ESQUERDA, -0.22);
  }

  function moverCoadjuvantes(dt: number): void {
    maquina.girar(dt);
    maquina.position.copy(lugarDaMaquina).addScaledVector(CIMA, Math.sin(visto.relogio * 0.9) * 0.6);
    maquina.updateMatrixWorld();
    milo.raiz.position.copy(ASSENTO_DA_MAQUINA).setY(ASSENTO_DA_MAQUINA.y - 0.44).applyMatrix4(maquina.matrixWorld);
    milo.raiz.quaternion.copy(maquina.quaternion);

    buck.raiz.visible = quedaDeBuck >= 0 && quedaDeBuck < 7;
    if (buck.raiz.visible) {
      quedaDeBuck += dt;
      const t = quedaDeBuck;
      const rumo = trajeto.rumo(NAVE_MAE + 60);
      buck.raiz.position.copy(inicioDeBuck);
      buck.raiz.position.x += Math.sin(rumo) * 20 * t - Math.cos(rumo) * 0.9 * t;
      buck.raiz.position.z += Math.cos(rumo) * 20 * t + Math.sin(rumo) * 0.9 * t;
      buck.raiz.position.y += 2.4 * t - 2.5 * t * t;
      buck.raiz.quaternion.setFromAxisAngle(CIMA, rumo + 2.4 + t * 0.6).multiply(q.setFromAxisAngle(ESQUERDA, -t * 2.9));
    }

    // O helicóptero cruza entre as torres azuis enquanto a câmera olha para trás.
    const kh = visto.s - CENAS[1]!.s0;
    helicoptero.visible = kh > -150 && kh < 220;
    if (helicoptero.visible) {
      helicoptero.girar(dt);
      const s = CENAS[1]!.s0 - 30 + kh * 0.62;
      trajeto.ponto(s, misturar(-17, 15, limitar((kh + 40) / 200, 0, 1)), 7 + Math.sin(visto.relogio) * 1.2, helicoptero.position);
      helicoptero.rotation.set(0.1, trajeto.rumo(s) + 0.5, -0.12);
    }
    const kj = visto.relogio - inicioDosJatos;
    jatos.visible = inicioDosJatos > 0 && kj < 16;
    if (jatos.visible) {
      trajeto.ponto(1990, 520 - kj * 78, 84, jatos.position);
      jatos.rotation.set(0, trajeto.rumo(1990) - Math.PI / 2 + 0.25, 0);
    } else if (visto.s > 1800 && inicioDosJatos < 0) inicioDosJatos = visto.relogio;
    const ka = visto.s - 1560;
    avioes.visible = ka > -260 && ka < 420;
    if (avioes.visible) {
      trajeto.ponto(1760 - ka * 0.35, 34 - ka * 0.03, 26, avioes.position);
      avioes.rotation.set(0, trajeto.rumo(1700) + Math.PI, 0);
    }
    for (let i = 0; i < 3; i++) {
      const s = [1610, 1890, 2160][i]!;
      const longe = s - visto.s;
      trajeto.ponto(s + longe * 0.12, Math.sin(i * 2.4 + visto.relogio * 0.13) * 20 + (i - 1) * 9, 12 + i * 4 + Math.max(0, 40 - Math.abs(longe)) * 0.35, v);
      passaros.por(i, v, trajeto.rumo(s) + Math.PI * 0.8 + Math.sin(visto.relogio * 0.2 + i));
    }
    passaros.atualizar(dt);
  }
  let inicioDosJatos = -1;

  /**
   * Manda malhas e texturas para a placa já no primeiro quadro, coberto pela entrada da fase, e não no meio do voo.
   * A primeira chamada é a da tela de carregamento, que só compila; a segunda desenha tudo; a terceira volta ao normal.
   */
  const foraDaVista: Object3D[] = [];
  let chamadas = 0;
  function aquecerPlaca(): void {
    if (chamadas > 2) return;
    if (++chamadas > 2) {
      for (const o of foraDaVista) o.frustumCulled = true;
      return;
    }
    for (const o of [helicoptero, jatos, avioes, buck.raiz]) o.visible = true;
    cena.traverse(o => {
      if (!('geometry' in o) || !o.frustumCulled) return;
      o.frustumCulled = false;
      foraDaVista.push(o);
    });
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      percurso = sortearPercurso(trajeto, semente);
      const outros = await Promise.all((['dutch', 'ray', 'milo', 'buck'] as const).map(id => (id === personagem.id && (id === 'dutch' || id === 'ray') ? personagem : chamar(id))));
      [dutch, ray, milo, buck] = outros as [Personagem, Personagem, Personagem, Personagem];
      await pausa(0.15);
      const panorama = pintarPanorama();
      await pausa(0.25);

      const obra = new Pedreiro();
      for (const p of percurso.predios) levantar(obra, trajeto, p);
      for (const e of percurso.estruturas) {
        if (e.tipo === 'torre') {
          levantar(obra, trajeto, {
            s: e.s, u: e.u, largura: e.raio * 2, fundo: e.raio * 2, altura: e.altura, forma: 'redondo', estilo: 'persianas', giro: 0, longe: false, sorte: (semente * 0.37) % 1,
          });
        } else construir(obra, trajeto, e);
      }
      await pausa(0.45);
      const materiais: Record<string, ReturnType<typeof materialDaFachada> | MeshPhongMaterial> = { aco: materialDoAco(), tubo: materialDoTubo(panorama) };
      const estilos = new Set<Estilo>(['liso', 'vidro', 'noite', 'furos', 'persianas', ...percurso.predios.map(p => p.estilo)]);
      let feitos = 0;
      for (const estilo of estilos) {
        materiais[estilo] = materialDaFachada(estilo, panorama);
        await pausa(0.45 + (0.25 * ++feitos) / estilos.size);
      }
      cena.add(...obra.entregar(materiais));
      cena.add(criarDesfiladeiro(trajeto, semente), criarNuvens(trajeto, semente));
      ruas = new Ruas(trajeto);
      await pausa(0.78);

      bicho = new Libelula(panorama);
      bicho.scale.setScalar(PORTE);
      montaria.add(bicho);
      voadores = new Voadores(percurso.voadores, (s, u, alto, alvo) => trajeto.ponto(s, u, alto, alvo), s => trajeto.rumo(s), panorama);
      maquina = new ParafusoAereo();
      const caminho = rota(percurso.passagens, MAQUINA);
      trajeto.ponto(MAQUINA, caminho.u + 7.5, caminho.v + 0.5, lugarDaMaquina);
      maquina.position.copy(lugarDaMaquina);
      maquina.rotation.y = trajeto.rumo(MAQUINA) + Math.PI - 0.35;
      helicoptero = new Helicoptero(panorama);
      jatos = new Esquadrilha('jato', 7, panorama);
      avioes = new Esquadrilha('aviaozinho', 4, panorama);
      passaros = new Passaros(3);
      ceu = criarCeu({ topo: '#2f63e4', horizonte: '#8db4ff', nuvem: '#ffffff', sombraDaNuvem: '#a9c4ff', cobertura: 0.32, sol: SOL, corDoSol: '#fffaf0', repeticao: 2 });
      cena.add(ceu, ruas, montaria, voadores, maquina, helicoptero, jatos, avioes, passaros, fiapos, lente);
      rebatida.position.set(-0.45, 0.25, -0.85);
      cena.add(sol, sol.target, ambiente, rebatida, lanterna);
      cena.fog = nevoa;
      await pausa(0.92);

      for (const { s, u, v: alto } of percurso.estrelas) {
        const e = criarEstrela();
        e.scale.setScalar(1.35);
        trajeto.ponto(s, u, alto, e.position);
        e.rotation.y = trajeto.rumo(s);
        estrelas.push(e);
        cena.add(e);
      }
      (buck.osso('encaixe_pes') ?? buck.raiz).add(criarPranchaAmarela());
      cena.add(dutch.raiz, ray.raiz, milo.raiz, buck.raiz);
      if (!cena.children.includes(personagem.raiz)) {
        cena.add(personagem.raiz);
        personagem.raiz.visible = false;
      }
      // A primeira pintura da esfera custa caro ao navegador: sai aqui, numa tela solta, e não quando ela entra no painel.
      if (typeof document !== 'undefined') {
        const solta = Object.assign(document.createElement('canvas'), { width: LARGURA, height: ALTURA }).getContext('2d');
        if (solta) esfera.desenhar(solta);
        solta?.getImageData(0, 0, 1, 1);
      }
      sons = { vento: som.continuo('vento'), asas: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      voo.por(ctx.quieto ? 0 : -30, 0, 0, ctx.quieto ? 18 : 5);
      momento = ctx.quieto ? 'voo' : 'abertura';
      dutch.tocar('montar', { transicao: 0 });
      if (ctx.quieto) ray.tocar('montar_garupa', { transicao: 0 });
      else ray.misturar({ ar: 0.5, queda_livre: 0.5 }, 0);
      milo.tocar('dirigir', { transicao: 0 });
      buck.tocar('prancha_pegada', { transicao: 0 });
      posar();
      guardar();
      visto.posicao.copy(agora.posicao);
      visto.giro.copy(agora.giro);
      tela.cortar(trajeto.rumo(voo.s));
      camera.cortar();
      painel.localizar(LONGITUDE, LATITUDE, esfera);
      linhas();
    },

    passo(dt) {
      guardar();
      tempo += dt;
      relogio += dt;
      if (momento === 'abertura') passoDaAbertura(dt);
      else if (momento === 'voo') passoDoVoo(dt);
      else if (momento === 'rodopio') {
        passoDoRodopio(dt);
        posar();
      } else passoDaDespedida(dt);
      linhas();
      for (const e of estrelas) e.rotation.y += dt * 2.4;
      const k = limitar(Math.abs(voo.vs) / 50, 0, 1);
      sons.vento.ajustar(k ** 1.5 * 0.5, 0.7 + k * 0.8);
      sons.asas.ajustar(0.1 + 0.07 * forcaDasAsas + voo.acelerando * 0.05, 2.3 + voo.acelerando * 0.7 + Math.abs(voo.tombo) * 0.2);
    },

    desenhar(alfa, dt) {
      visto.posicao.lerpVectors(antes.posicao, agora.posicao, alfa);
      visto.giro.slerpQuaternions(antes.giro, agora.giro, alfa);
      for (const k of ['s', 'guinada', 'rolagem'] as const) visto[k] = misturar(antes[k], voo[k], alfa);
      visto.tempo = Math.max(0, tempo - (1 - alfa) * PASSO);
      visto.relogio = Math.max(0, relogio - (1 - alfa) * PASSO);
      montaria.position.copy(visto.posicao);
      montaria.quaternion.copy(visto.giro);
      luz = aproximar(luz, solEm(v3.copy(visto.posicao).addScaledVector(CIMA, 0.6)), 9, dt);
      bicho.atualizar(dt, { vu: voo.vu, vv: voo.vv, acelerando: voo.acelerando, forca: forcaDasAsas, luz });
      animarElenco(dt);
      moverCoadjuvantes(dt);
      voadores.atualizar(visto.relogio);
      ruas.atualizar(visto.relogio);
      fiapos.atualizar(dt);
      // Acabou de voltar de uma batida: pisca enquanto está protegido.
      montaria.visible = !(momento === 'voo' && protegido > 0.3 && naCena() < 0 && Math.floor(protegido * 12) % 3 === 2);
      dutch.raiz.visible = ray.raiz.visible = montaria.visible;
      filmar(dt);

      const c = camera.three.position;
      bicho.ordenarAsas(camera.three);
      ceu.material.uniforms['deslocar']!.value += dt * 0.0006;
      const noCeu = degrau(CEU - 40, CEU + 260, visto.s);
      ambiente.intensity = Math.PI * misturar(0.76, 0.66, noCeu);
      const rumo = trajeto.rumo(visto.s);
      const olhaParaTras = Math.abs(giroCurto(Math.atan2(visto.posicao.x - c.x, visto.posicao.z - c.z), rumo)) > 1.6 ? -1 : 1;
      v.set(visto.posicao.x + Math.sin(rumo) * 48 * olhaParaTras, visto.posicao.y, visto.posicao.z + Math.cos(rumo) * 48 * olhaParaTras);
      sol.seguir(v);
      // Luz curta junto da câmera: contra o sol, pele e listras ainda se leem.
      lanterna.position.lerpVectors(c, visto.posicao, 0.35).addScaledVector(CIMA, 1.6);
      lanterna.intensity = misturar(3, 1, luz);
      lente.atualizar(camera.three, solEm(v3.copy(c)), dt);
      aquecerPlaca();
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
    },

    piloto() {
      if (momento !== 'voo') return {};
      const adiante = rota(percurso.passagens, voo.s + voo.vs * 0.55);
      const aqui = rota(percurso.passagens, voo.s + voo.vs * 0.2);
      return {
        x: limitar((voo.u - adiante.u) * 0.22 + voo.vu * 0.03, -1, 1),
        y: limitar((adiante.v - voo.v) * 0.26 - voo.vv * 0.03, -1, 1),
        pular: adiante.tombo !== 0 || aqui.tombo !== 0,
        especial: voo.s > CEU + 40 && voo.s < CEU + 200,
      };
    },
  };
}

const v3 = new Vector3();

/** Passarela em cano de vidro, com um anel claro a cada poucos metros. */
function materialDoTubo(panorama: ReturnType<typeof pintarPanorama>): MeshPhongMaterial {
  const mapa = pintarTextura(256, 64, u => {
    const anel = degrau(0.07, 0.04, Math.min(u, 1 - u));
    return [misturar(0.42, 0.97, anel), misturar(0.52, 0.97, anel), misturar(0.86, 1, anel)];
  });
  return comReflexo(new MeshPhongMaterial({ map: mapa, vertexColors: true, shininess: 60, specular: '#9fb0e0' }), panorama, 'tubo', p => {
    p.fragmentShader = p.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      vec3 olhar = normalize(vMundo - cameraPosition);
      vec3 nM = normalize(vNormalDoMundo);
      float rasante = pow(1.0 - clamp(-dot(olhar, nM), 0.0, 1.0), 3.0);
      outgoingLight = mix(outgoingLight, refletir(reflect(olhar, nM), 3.0), 0.28 + 0.4 * rasante);
      #include <opaque_fragment>`,
    );
  });
}
