import { PointLight, Quaternion, Vector3 } from 'three';
import { degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { Discos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import { Velocimetro } from '../../motor/painel/instrumentos';
import { relogio } from '../../motor/placar';
import type { Contexto, Fase } from '../../motor/tipos';
import { ALTURA_DA_ROSQUINHA, FURO, GOMO, sortearEstrelas } from './alvos';
import { cabeNoTransito, CENA_DO_RIO, comecaACena, NA_AGUA, OLHAR_AO_VOLANTE, Perseguidora, RODA, SECA, vistaDeCorrida, vistaDoJogo } from './camera';
import { Carro, CARRO, GRAVIDADE } from './carro';
import { Cenario } from './cenario';
import { BANCO, Conversivel, ESCALA } from './conversivel';
import { Frota } from './frota';
import { pintarReflexo } from './modelos';
import {
  CANCELAS, COLINA, LADEIRAS, MIRANTE, naAgua, naRua, NIVEL_DO_RIO, PEDRAS_DO_LEITO, Percurso, PILARES, PONTE, RIO, ROSQUINHA, SAIDA, SALTO,
} from './percurso';
import { Piloto } from './piloto';
import { ensinarSons } from './sons';
import { abertura, Transito, type Veiculo } from './transito';

type Momento = 'abertura' | 'corrida' | 'trombada' | 'voo';

const LONGITUDE = -122.48;
const LATITUDE = 37.82;
const ABERTURA = 5.2;
/** Segundos da abertura em que a câmera chega ao capô e em que corta para trás do carro. */
const MERGULHO = { chega: 2.9, sai: 4.2 };
const DURA_O_MAPA = 4.6;
/** Batida de frente acima disto para o carro; abaixo, só tira vida e velocidade. */
const TROMBADA = 40;
const DURA_O_VOO = 2.1;
/** Quanto o tempo anda no voo do fim. */
const CAMERA_LENTA = 0.42;
const VOLTAS = { antes: '06:22', melhor: '05:07' };

/** Conversível da ponte ao letreiro: pedágio, viaduto, ladeiras, rio, rosquinha e colina. */
export default function fase(ctx: Contexto): Fase {
  const { cena, camera, cinema, olhar, entrada, controles, painel, placar, som, personagem, semente, sorteio } = ctx;
  const pista = new Percurso();
  const carro = new Carro(pista);
  const transito = new Transito(pista, semente);
  const piloto = new Piloto(pista, transito);
  const conversivel = new Conversivel();
  const frota = new Frota(transito, pista);
  const tela = new Perseguidora(pista, olhar, cabeNoTransito(pista, transito));
  const velocimetro = new Velocimetro();
  const lugares = sortearEstrelas(pista, semente);
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  const faiscas = new Discos(260, '#ffd890', true);
  const poeira = new Discos(420, '#b9b6c4');
  const espuma = new Discos(1100, '#e8efff');
  /** O sol vem de trás: sem um rebatedor, o rosto some nas cenas de frente. */
  const rebatedor = new PointLight('#ffe9d6', 0, 5, 1);
  let cenario: Cenario;
  let sons: Record<'motor' | 'vento' | 'neve', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let volta = 0;
  let noMapa = DURA_O_MAPA;
  let protegido = 0;
  let parado = 0;
  let acabou = false;
  let raspando = 0;
  let cancela = 0;
  let passouDaRosquinha = false;
  let mergulhou = false;
  let saiuDaAgua = false;
  /** A cena do mergulho é uma só, e o segundo plano dela começa quando o carro deixa a margem. */
  let caiuNoRio = false;
  let sobreAAgua = false;
  let rajada = 0;
  const seguro = { s: 8 };

  const antes = { posicao: new Vector3(), giro: new Quaternion(), rumo: 0 };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), rumo: 0 };
  const visto = new Vector3();
  /** Giro que o clipe deu aos ossos que a fase vira por conta própria. */
  const soltos = new Map(['coluna', 'cabeca', 'coxa_E', 'coxa_D', 'braco_E', 'braco_D'].map(nome => [nome, personagem.osso(nome)?.quaternion.clone() ?? new Quaternion()]));
  const v = new Vector3();
  const w = new Vector3();
  const rosto = new Vector3();

  ensinarSons(som);

  carro.aoPousar = (impacto, tempoNoAr) => {
    const forte = limitar(impacto / 16, 0, 1);
    if (impacto > 1.5) {
      som.tocar('pouso', { volume: 0.25 + forte * 0.75, tom: 1.1 - forte * 0.35 });
      camera.tremer(0.08 + forte * 0.42);
      entrada.vibrar(0.2 + forte * 0.7, 0.14);
    }
    if (impacto > 6) {
      som.tocar('lataria', { volume: forte * 0.35, tom: 0.7 });
      // O assoalho raspa no asfalto.
      for (let i = 0; i < 10 + forte * 26; i++) {
        v.copy(carro.posicao).setY(carro.posicao.y + 0.08);
        v.x += sorteio.entre(-0.8, 0.8);
        v.z += sorteio.entre(-0.8, 0.8);
        w.copy(carro.velocidade).multiplyScalar(0.9);
        w.y = sorteio.entre(0.5, 2.4);
        faiscas.emitir({ posicao: v, velocidade: w, espalhar: 3, vida: 0.3, tamanho: 0.04 });
      }
    }
    if (tempoNoAr < 0.75 || momento !== 'corrida') return;
    const pontos = Math.round((tempoNoAr * 300) / 10) * 10;
    placar.somar(pontos);
    painel.bonus(`JUMP ${tempoNoAr.toFixed(1)}s +${pontos}`);
    som.tocar('bonus');
  };

  carro.aoRaspar = ({ impacto, ponto }) => {
    raspando = 0.12;
    const embalo = Math.min(1, carro.rapidez / 30);
    if (!carro.submerso) {
      for (let i = 0; i < 2 + impacto; i++) {
        w.copy(carro.velocidade).multiplyScalar(0.55);
        w.y = sorteio.entre(0.5, 3) * embalo;
        faiscas.emitir({ posicao: ponto, velocidade: w, espalhar: 2.2, vida: 0.4, tamanho: 0.045 });
      }
    }
    if (impacto > 4) {
      som.tocar('batida', { volume: limitar(impacto / 14, 0.25, 0.8), tom: 1.2 });
      camera.tremer(limitar(impacto / 26, 0.1, 0.45));
      entrada.vibrar(0.6, 0.12);
      machucar(impacto * 0.0035);
    }
  };

  carro.aoMergulhar = velocidade => {
    som.tocar('mergulho', { volume: limitar(velocidade / 30, 0.4, 1) });
    camera.tremer(0.45);
    entrada.vibrar(0.9, 0.3);
    espirrar(480, 10);
    cenario.espumar(carro.posicao);
  };

  transito.aoBuzinar = quem => som.tocar('buzina', { volume: 0.5, tom: quem.tipo === 'caminhao' || quem.tipo === 'onibus' ? 0.55 : 0.9 + quem.cor * 0.35 });
  transito.aoPassar = (quem, folga) => {
    if (momento !== 'corrida' || folga > 0.75 || folga < 0 || carro.rapidez < 26) return;
    som.tocar('zunido', { volume: 0.55, tom: 1.2 });
    // Fina: quanto mais perto e em contramão, mais vale.
    const pontos = Math.cos(quem.rumo) < 0 ? 150 : 75;
    placar.somar(pontos);
    painel.bonus(`CLOSE +${pontos}`);
  };
  transito.aoBater = (impacto, quem, ponto) => {
    if (impacto < 1.2) return;
    const forte = limitar(impacto / 32, 0.15, 1);
    som.tocar('batida', { volume: 0.3 + forte * 0.7 });
    if (impacto > 9) som.tocar('vidro', { volume: forte });
    camera.tremer(0.15 + forte * 0.6);
    entrada.vibrar(0.3 + forte * 0.7, 0.2);
    ctx.congelar(forte * 0.07);
    for (let i = 0; i < 8 + forte * 40; i++) {
      w.copy(carro.velocidade).multiplyScalar(0.5);
      w.y = sorteio.entre(1, 5);
      faiscas.emitir({ posicao: ponto, velocidade: w, espalhar: 5, vida: 0.5, tamanho: 0.06 });
    }
    if (protegido > 0 || momento !== 'corrida' || cinema.ativa) return;
    machucar(0.012 + impacto * 0.0034);
    protegido = 0.45;
    if (impacto > TROMBADA && !acabou) trombar(quem);
  };

  function machucar(quanto: number): void {
    if (protegido > 0 || momento !== 'corrida') return;
    if (!placar.ferir(Math.min(0.2, quanto))) {
      acabou = true;
      momento = 'trombada';
      tempo = 0;
    }
  }

  function trombar(quem: Veiculo): void {
    momento = 'trombada';
    tempo = 0;
    carro.velocidade.multiplyScalar(0.4);
    carro.velocidade.y = 3.2;
    carro.guinada = (Math.sign(carro.lugar.u - quem.u) || 1) * -4.6;
    ctx.congelar(0.1);
  }

  /** Volta sempre num lugar com embalo para o próximo salto: na rampa do rio, do pé dela. */
  function marcarVolta(): void {
    const { s } = carro.lugar;
    seguro.s = s > SAIDA - 45 && s < SAIDA ? SAIDA - 50 : Math.max(4, s - 9);
  }

  /** Corta para a câmera do jogo. */
  function paraTras(): void {
    tela.cortar(carro, vistaDoJogo(carro).vista);
    camera.cortar();
  }

  /** A queda no rio, filmada: a água engole a lente no corte do fim. Quem guia é o piloto. */
  function cairNoRio(): void {
    caiuNoRio = true;
    tela.cortar(carro, RODA);
    camera.cortar();
    cinema.comecar({ duracao: CENA_DO_RIO.dura, aoAcabar: paraTras });
  }

  /** De volta à pista, uns metros antes e numa faixa livre. */
  function voltar(): void {
    const { s } = seguro;
    // No pedágio as faixas se afastam para caber entre os pilares.
    const faixas = s > COLINA - 30 ? [2.7] : naRua(s) ? [2.4] : [5.65, 2.05, 9.25].map(f => f * abertura(pista, s));
    const [noRio, noSalto] = [naAgua(s), s > SALTO - 90 && s < LADEIRAS - 30];
    // No rio, à direita das pedras; na rampa, no meio dela.
    let u = noRio ? (s < SAIDA - 55 ? 4.6 : 0) : noSalto ? 0 : faixas[0]!;
    if (!noRio && !noSalto) u = faixas.find(f => transito.livre(s, f)) ?? u;
    transito.abrir(s, u);
    carro.por(s, u, naAgua(s) ? 10 : 17);
    momento = 'corrida';
    tempo = 0;
    parado = 0;
    protegido = 2.2;
    mergulhou = naAgua(s);
    guardar();
    guardar();
    olhar.zerar();
    paraTras();
    som.tocar('zunido', { volume: 0.5 });
  }

  function guardar(dt = 0): void {
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
    antes.rumo = agora.rumo;
    agora.rumo = carro.rumo;
    agora.posicao.copy(carro.posicao);
    agora.giro.copy(carro.giro);
    conversivel.guardar(carro);
    frota.guardar(dt);
  }

  function espirrar(quantos: number, forca: number): void {
    for (let i = 0; i < quantos; i++) {
      // Uma coroa em volta do carro: gota miúda sobe alto, névoa larga e rala fica embaixo.
      const nevoa = i % 6 === 0;
      const a = sorteio.entre(0, Math.PI * 2);
      const [lado, frente] = [Math.cos(a) * 1.15, Math.sin(a) * 2.4];
      const [s, c] = [Math.sin(carro.rumo), Math.cos(carro.rumo)];
      const tamanho = nevoa ? sorteio.entre(0.5, 1.1) : sorteio.entre(0.03, 0.15);
      v.set(carro.posicao.x + c * lado + s * frente, NIVEL_DO_RIO + tamanho * 0.6, carro.posicao.z - s * lado + c * frente);
      w.copy(carro.velocidade).multiplyScalar(nevoa ? 0.15 : 0.3);
      w.x += (v.x - carro.posicao.x) * forca * 0.22;
      w.z += (v.z - carro.posicao.z) * forca * 0.22;
      w.y = sorteio.valor() ** 1.6 * forca * (nevoa ? 0.4 : 1);
      espuma.emitir({ posicao: v, velocidade: w, espalhar: forca * 0.12, vida: 1, tamanho, alfa: nevoa ? 0.2 : 0.85 });
    }
  }

  const comandos = () => (cinema.ativa ? { ...piloto.guiar(carro), turbo: false } : {
    x: entrada.mover.x,
    y: entrada.mover.y,
    freioDeMao: entrada.segurando('pular'),
    turbo: entrada.segurando('especial'),
  });

  function correr(dt: number): void {
    protegido -= dt;
    raspando -= dt;
    const { lugar } = carro;
    if (entrada.apertou('acao')) return voltar();
    const c = comandos();
    empurrarParaFora(dt);
    carro.passo(dt, c);
    if (momento !== 'corrida') return;
    transito.passo(dt, carro, protegido > 0.5);
    if (momento !== 'corrida') return;
    if (!caiuNoRio && comecaACena(carro)) cairNoRio();
    baterEmPilares();
    quebrarCancelas();
    pegarEstrelas();
    atravessarRosquinha();
    if (!carro.noAr && protegido < 0 && Math.abs(giroCurto(pista.rumo(lugar.s), carro.rumo)) < 0.7) {
      marcarVolta();
    }
    const torto = Math.abs(giroCurto(pista.rumo(lugar.s), carro.rumo));
    const preso = (carro.rapidez < 1.6 && Math.abs(c.y) > 0.3) || (torto > 1.9 && carro.rapidez < 14);
    parado = preso && !cinema.ativa ? parado + dt : 0;
    if (parado > 1.8) return voltar();
    if (lugar.s > MIRANTE + 1.5) {
      momento = 'voo';
      tempo = 0;
      personagem.misturar({ parado: 1 }, 0.55);
      painel.cabecas(personagem.id);
      som.tocar('zunido', { volume: 0.9, tom: 0.6 });
      camera.empurrar(5);
      cinema.comecar({
        duracao: DURA_O_VOO,
        aoAcabar() {
          placar.devolverTempo(30);
          ctx.concluir();
        },
      });
    }
  }

  /** A saída do rio: a rampa cospe o carro sempre com a mesma força, na mira do furo da rosquinha. */
  function empurrarParaFora(dt: number): void {
    const { lugar, velocidade } = carro;
    const naRampa = lugar.s > SAIDA - 52 && lugar.s < SAIDA - 0.5;
    carro.jato = naRampa ? 43 : 0;
    if (lugar.s > SAIDA - 1 && lugar.s < ROSQUINHA + 2 && carro.noAr) {
      const r = pista.rumo(lugar.s);
      // Puxão leve para o meio do furo.
      const lado = -velocidade.x * Math.cos(r) + velocidade.z * Math.sin(r);
      const puxa = limitar(-lugar.u * 5 - lado * 2.4, -7, 7) * dt;
      velocidade.x -= Math.cos(r) * puxa;
      velocidade.z += Math.sin(r) * puxa;
      // E para a altura dele, qualquer que seja o embalo da saída.
      const falta = (ROSQUINHA - lugar.s) / Math.max(20, Math.hypot(velocidade.x, velocidade.z));
      if (falta > 0.12) {
        const sobe = (ALTURA_DA_ROSQUINHA - 0.6 - carro.posicao.y) / falta + (GRAVIDADE * falta) / 2;
        velocidade.y += limitar(sobe - velocidade.y, -20 * dt, 20 * dt);
      }
    }
    if (carro.submerso) mergulhou = true;
    if (mergulhou && !saiuDaAgua && lugar.s > SAIDA - 30 && carro.posicao.y > NIVEL_DO_RIO) {
      saiuDaAgua = true;
      espirrar(300, 8);
      cenario.espumar(carro.posicao);
      som.tocar('mergulho', { volume: 0.8, tom: 1.3 });
      camera.empurrar(7);
      camera.tremer(0.3);
      placar.curar(0.08);
    }
  }

  /** Pilares do pedágio e pedras do rio. */
  function baterEmPilares(): void {
    const { lugar } = carro;
    for (const p of naAgua(lugar.s) ? PEDRAS_DO_LEITO : PILARES) {
      if (Math.abs(p.s - lugar.s) > 4) continue;
      pista.ponto(p.s, p.u, w);
      // Quem ainda está afundando passa por cima da pedra.
      if ('alto' in p && carro.posicao.y > w.y + p.alto) continue;
      for (const a of [-1.4, 0, 1.42]) {
        const dx = carro.posicao.x + Math.sin(carro.rumo) * a - w.x;
        const dz = carro.posicao.z + Math.cos(carro.rumo) * a - w.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        const entra = p.raio + CARRO.meiaLargura - d;
        if (entra <= 0) continue;
        // De frente no pilar, sempre sai para o lado mais perto: ninguém fica grudado nele.
        v.set(dx / d, 0, dz / d);
        carro.posicao.addScaledVector(v, entra);
        const impacto = carro.bater(v, w.set(0, 0, 0), 0.62);
        const r = pista.rumo(lugar.s);
        const lado = Math.sign(lugar.u - p.u) || 1;
        carro.velocidade.x -= Math.cos(r) * lado * impacto * 0.16;
        carro.velocidade.z += Math.sin(r) * lado * impacto * 0.16;
        if (impacto > 1.5) {
          som.tocar('batida', { volume: limitar(impacto / 20, 0.3, 1), tom: 0.8 });
          camera.tremer(limitar(impacto / 30, 0.15, 0.7));
          entrada.vibrar(0.8, 0.2);
          machucar(impacto * 0.0032);
          if (protegido < 0) protegido = 0.35;
        }
        return;
      }
    }
  }

  function quebrarCancelas(): void {
    const s = CANCELAS[cancela];
    if (s === undefined || carro.lugar.s + CARRO.meioComprimento < s) return;
    cancela++;
    cenario.quebrarCancela(s, carro.lugar.u, carro.velocidade);
    som.tocar('madeira');
    camera.tremer(0.22);
    entrada.vibrar(0.5, 0.12);
    placar.somar(125);
    painel.bonus(cancela === 1 ? 'NO TOLL +125' : '+125');
  }

  function pegarEstrelas(): void {
    for (const e of estrelas) {
      if (!e.visible) continue;
      v.copy(carro.posicao).setY(carro.posicao.y + 0.7);
      if (v.distanceToSquared(e.position) > 3 ** 2) continue;
      e.visible = false;
      placar.estrela();
      placar.curar(0.06);
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
  }

  function atravessarRosquinha(): void {
    if (passouDaRosquinha || carro.lugar.s < ROSQUINHA) return;
    passouDaRosquinha = true;
    if (!carro.noAr) return;
    const alto = carro.posicao.y + 0.6 - ALTURA_DA_ROSQUINHA;
    const r = Math.hypot(carro.lugar.u, alto);
    if (r < FURO - 0.55) {
      placar.somar(1000);
      painel.bonus('DONUT +1000');
      som.tocar('bonus', { tom: 1.3 });
      camera.empurrar(8);
      ctx.congelar(0.05);
      return;
    }
    if (r > FURO + GOMO * 2 + 0.6) return;
    // Bateu na massa: perde embalo e cai na rua logo depois.
    carro.velocidade.multiplyScalar(0.62);
    carro.velocidade.y = Math.min(carro.velocidade.y, 1);
    cenario.amassarRosquinha(carro.lugar.u, alto);
    som.tocar('pouso', { tom: 0.6 });
    camera.tremer(0.6);
    entrada.vibrar(1, 0.25);
    machucar(0.05);
  }

  function rodarNaTrombada(dt: number): void {
    carro.passo(dt, { x: 0, y: -0.4, freioDeMao: true, turbo: false });
    transito.passo(dt, carro, true);
    // Quem não quer ver o carro rodar volta na hora.
    const pular = !acabou && entrada.apertou('acao');
    if (tempo < 1.5 && !pular) return;
    if (acabou) ctx.falhar();
    else voltar();
  }

  function voarParaOFim(dt: number): void {
    // Câmera lenta: o carro fica suspenso sobre a cidade enquanto o motorista levanta.
    const devagar = dt * CAMERA_LENTA;
    carro.passo(devagar, { x: 0, y: 0, freioDeMao: false, turbo: false });
    transito.passo(devagar, carro, true);
  }

  /** Acabou a abertura. Pulada, a câmera corta para trás; inteira, ela já está lá. */
  function largar(pulou: boolean): void {
    momento = 'corrida';
    tempo = 0;
    protegido = 1.2;
    marcarVolta();
    painel.aviso('GO!');
    if (pulou) paraTras();
  }

  function soltarParticulas(dt: number): void {
    const { rapidez, noAr, derrapando, submerso, lugar } = carro;
    rajada += dt;
    if (submerso) {
      if (sorteio.chance(0.55)) {
        v.copy(carro.posicao).add(w.set(sorteio.entre(-0.8, 0.8), sorteio.entre(0.3, 1), sorteio.entre(-2, 0)));
        espuma.emitir({ posicao: v, velocidade: w.set(0, 11.5, 0), espalhar: 0.5, vida: 0.8, tamanho: sorteio.entre(0.04, 0.14), alfa: 0.45 });
      }
      return;
    }
    if (noAr || rapidez < 6) return;
    const traseira = (lado: number) => {
      const [s, c] = [Math.sin(carro.rumo), Math.cos(carro.rumo)];
      return v.set(carro.posicao.x - s * 1.4 + c * lado * 0.78, carro.posicao.y + 0.12, carro.posicao.z - c * 1.4 - s * lado * 0.78);
    };
    if (derrapando || (entrada.segurando('pular') && rapidez > 9)) {
      for (const lado of [-1, 1]) {
        w.copy(carro.velocidade).multiplyScalar(0.22);
        w.y = 1.1;
        poeira.emitir({ posicao: traseira(lado), velocidade: w, espalhar: 0.9, vida: 0.9, tamanho: 0.8, alfa: 0.3 });
      }
    }
    // Terra da beira da estrada da colina.
    if (lugar.s > COLINA && Math.abs(lugar.u) > 4.2 && rapidez > 9 && rajada > 0.03) {
      rajada = 0;
      w.copy(carro.velocidade).multiplyScalar(0.35);
      w.y = 1.4;
      poeira.emitir({ posicao: traseira(Math.sign(-lugar.u)), velocidade: w, espalhar: 1.2, vida: 0.8, tamanho: 0.6, alfa: 0.35 });
    }
  }

  function linhas(): void {
    velocimetro.velocidade = Math.min(166, carro.mph);
    velocimetro.giro = carro.rotacao;
    // O mapa da localização ocupa o lugar dos dados no começo.
    if (noMapa > 0) return;
    painel.linhas([
      [relogio(volta).padStart(5, '0'), 'LAP TIME'],
      [VOLTAS.antes, 'PREV LAP'],
      [VOLTAS.melhor, 'BEST LAP'],
      [String(carro.marcha), 'GEAR'],
      [carro.combustivel.toFixed(1), 'FUEL'],
    ]);
  }

  function soar(): void {
    const { rapidez, noAr, submerso, rotacao, acelerador, derrapando } = carro;
    const v01 = limitar(rapidez / 55, 0, 1);
    const ligado = momento === 'voo' ? 0.25 : 1;
    sons.motor.ajustar((submerso ? 0.16 : 0.24 + acelerador * 0.2) * ligado, (0.75 + rotacao * 0.33) * (submerso ? 0.6 : 1));
    sons.vento.ajustar(submerso ? 0.03 : v01 ** 1.7 * 0.4 + (noAr ? 0.14 : 0), 0.7 + v01 * 0.8);
    sons.neve.ajustar(submerso || noAr ? 0 : (derrapando ? 0.3 : 0) + (raspando > 0 ? 0.35 : 0) + v01 * 0.04, raspando > 0 ? 1.5 : 0.75);
  }

  /** Do alto da torre até o rosto de quem dirige, sem corte: despenca sobre o capô e entra pelo para-brisa. */
  function filmarAbertura(alfa: number, dt: number): void {
    const t = noDesenho(tempo, alfa);
    if (t > MERGULHO.sai) return tela.mirar(camera, visto, carro, vistaDeCorrida(carro), 9, dt, -Infinity, conversivel.rapidez);
    const rumo = antes.rumo + giroCurto(antes.rumo, agora.rumo) * alfa;
    const [s, c] = [Math.sin(rumo), Math.cos(rumo)];
    const lugar = (aFrente: number, esquerda: number, alto: number, alvo: Vector3) =>
      alvo.set(visto.x + s * aFrente + c * esquerda, visto.y + alto, visto.z + c * aFrente - s * esquerda);
    const cai = limitar(t / MERGULHO.chega, 0, 1);
    const alto = 128 * (1 - degrau(-0.35, 1, cai)) ** 1.25 / (1 - degrau(-0.35, 1, 0)) ** 1.25;
    const entra = degrau(MERGULHO.chega - 0.75, MERGULHO.sai - 0.25, t);
    lugar(misturar(5.4, 0.76, entra), misturar(6 * (1 - cai), 0.24, entra), alto + misturar(2.5, 1.24, entra), v);
    lugar(misturar(-2 * (1 - cai), 0, entra), 0, 0.7, w);
    personagem.posicaoDoOsso('cabeca', rosto);
    rosto.y -= 0.12;
    w.lerp(rosto, degrau(0.1, 0.7, entra));
    camera.mirar({ posicao: v, olhar: w, campo: misturar(50, 44, entra), rolagem: 0.16 * (1 - cai) ** 2, taxa: Infinity }, dt);
  }

  function filmar(alfa: number, dt: number): void {
    if (momento === 'abertura') return filmarAbertura(alfa, dt);
    if (momento === 'voo') {
      // A câmera vai junto por cima do vale, com a cidade na frente.
      const vista = { volta: 0.2, distancia: 4.7, altura: 1.75, mira: 1.55, adiante: 0, desvio: 0.25, campo: 54 };
      return tela.mirar(camera, visto, carro, vista, 2.4, dt, -Infinity, conversivel.rapidez);
    }
    if (cinema.ativa) {
      if (!sobreAAgua && carro.noAr && carro.lugar.s > RIO - 6) {
        sobreAAgua = true;
        tela.cortar(carro, NA_AGUA);
        camera.cortar();
      }
      return tela.mirar(camera, visto, carro, sobreAAgua ? NA_AGUA : RODA, 4, dt, sobreAAgua ? SECA : -Infinity, conversivel.rapidez);
    }
    if (momento === 'trombada') return tela.mirar(camera, visto, carro, { ...vistaDeCorrida(carro), distancia: 7.5, altura: 3, campo: 56 }, 4, dt, -Infinity, conversivel.rapidez);
    const { vista, taxa } = vistaDoJogo(carro);
    tela.mirar(camera, visto, carro, vista, taxa, dt, -Infinity, conversivel.rapidez);
  }

  /** Põe o motorista no banco, com o corpo acompanhando a curva. */
  function sentar(dt: number, t: number): void {
    const { raiz } = personagem;
    conversivel.updateWorldMatrix(true, true);
    raiz.scale.setScalar(ESCALA);
    raiz.position.copy(BANCO);
    // No voo ele sobe em pé no banco.
    const emPe = momento === 'voo' ? degrau(0.1, 0.75, t) : 0;
    raiz.position.y += 0.44 * emPe;
    raiz.position.z -= 0.1 * emPe;
    conversivel.corpo.localToWorld(raiz.position);
    conversivel.corpo.getWorldQuaternion(raiz.quaternion);
    // Osso parado no clipe não é reescrito a cada quadro: sem devolver, os giros se somariam.
    for (const [nome, giro] of soltos) personagem.osso(nome)?.quaternion.copy(giro);
    personagem.atualizar(dt);
    for (const [nome, giro] of soltos) {
      const osso = personagem.osso(nome);
      if (osso) giro.copy(osso.quaternion);
    }
    const vira = conversivel.volante;
    personagem.girarOsso('coluna', v.set(0, 0, 1), vira * 0.09);
    personagem.girarOsso('cabeca', v.set(0, 1, 0), -vira * 0.32);
    // Pés afastados e braços abertos, para se equilibrar.
    if (emPe) {
      for (const [lado, sinal] of [['E', 1], ['D', -1]] as const) {
        personagem.girarOsso(`coxa_${lado}`, v.set(0, 0, 1), sinal * 0.16 * emPe);
        personagem.girarOsso(`braco_${lado}`, v.set(0, 0, 1), sinal * 0.42 * emPe);
      }
    }
    if (carro.noAr) personagem.girarOsso('coluna', v.set(1, 0, 0), -0.06);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      const reflexo = pintarReflexo();
      await conversivel.montar(reflexo);
      await pausa(0.12);
      await frota.montar(reflexo);
      await pausa(0.2);
      cenario = new Cenario(pista, transito, semente);
      await cenario.montar(cena, camera, pausa);
      cenario.aoQuebrar = tipo => {
        // A cancela já tem o som e o tranco dela.
        if (tipo === 'braco') return;
        const leve = tipo === 'cone' || tipo === 'tambor';
        som.tocar(tipo === 'cavalete' || tipo === 'banco' ? 'madeira' : 'lataria', { volume: leve ? 0.3 : 0.55, tom: leve ? 1.5 : 1.1 });
        camera.tremer(leve ? 0.06 : 0.16);
        entrada.vibrar(leve ? 0.2 : 0.45, 0.08);
      };
      cena.add(conversivel, rebatedor, frota, cenario, faiscas, poeira, espuma, personagem.raiz);
      faiscas.gravidade = -12;
      poeira.gravidade = 0.5;
      poeira.arrasto = 2;
      for (const lugar of lugares) {
        const e = criarEstrela();
        e.position.copy(lugar);
        e.scale.setScalar(1.35);
        estrelas.push(e);
        cena.add(e);
      }
      sons = { motor: som.continuo('motor'), vento: som.continuo('vento'), neve: som.continuo('neve') };
      progresso(1);
    },

    iniciar() {
      transito.abrir(PONTE + 8, 5.65);
      carro.por(PONTE + 8, 5.65, 40);
      // O trânsito já aparece no primeiro quadro, e a placa compila tudo antes de a fase abrir.
      transito.passo(0, carro, true);
      guardar();
      guardar();
      visto.copy(agora.posicao);
      momento = ctx.quieto ? 'corrida' : 'abertura';
      olhar.limites = OLHAR_AO_VOLANTE;
      if (!ctx.quieto) cinema.comecar({ duracao: ABERTURA, aoAcabar: largar });
      tela.cortar(carro, vistaDeCorrida(carro));
      painel.localizar(LONGITUDE, LATITUDE, velocimetro);
      personagem.misturar({ dirigir: 1 }, 0);
    },

    passo(dt) {
      tempo += dt;
      controles.modo(momento === 'corrida' && !cinema.ativa ? 'ao volante' : null);
      noMapa -= dt;
      if (momento !== 'trombada' && !cinema.ativa) volta += dt;
      if (momento === 'abertura') {
        carro.passo(dt, { ...piloto.guiar(carro), y: carro.rapidez > 41 ? 0 : 0.7, turbo: false });
        transito.passo(dt, carro, true);
      } else if (momento === 'corrida') correr(dt);
      else if (momento === 'trombada') rodarNaTrombada(dt);
      else voarParaOFim(dt);
      guardar(dt);
      soltarParticulas(dt);
      cenario.passo(dt, carro);
      linhas();
      soar();
      for (const e of estrelas) e.rotation.y += dt * 2.6;
    },

    desenhar(alfa, dt) {
      conversivel.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      conversivel.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      conversivel.atualizar(carro, alfa);
      // Acabou de voltar: pisca enquanto está protegido.
      const pisca = momento === 'corrida' && protegido > 0.5 && tempo > 0.1 && Math.floor(protegido * 11) % 3 === 2;
      conversivel.visible = personagem.raiz.visible = !pisca;
      visto.copy(conversivel.position);
      sentar(dt, noDesenho(tempo, alfa));
      // Fora do carro: se piscasse com ele, mudaria o número de luzes e todos os materiais recompilariam.
      // No fim a câmera está atrás: a luz passa para as costas de quem levantou.
      conversivel.corpo.localToWorld(momento === 'voo' ? rebatedor.position.set(0.9, 2.6, -1.9) : rebatedor.position.set(0.1, 1.75, 1.2));
      faiscas.atualizar(dt);
      poeira.atualizar(dt);
      espuma.atualizar(dt);
      filmar(alfa, dt);
      // Na abertura só acende no rosto depois que o capô saiu do quadro: antes ela estoura na pintura.
      const t = noDesenho(tempo, alfa);
      rebatedor.intensity = momento === 'abertura' && t < MERGULHO.sai ? misturar(0.3, 3.4, degrau(3.2, 3.8, t)) : momento === 'voo' ? 3.6 : 0.8;
      const atraso = (1 - alfa) / 60;
      frota.desenhar(alfa, { s: carro.lugar.s - carro.rapidez * atraso, u: carro.lugar.u, rumo: carro.rumo, alto: Math.max(0, visto.y - pista.chao(carro.lugar.s, carro.lugar.u)) });
      cenario.desenhar(carro, visto, alfa, dt);
      conversivel.claro.value = cenario.claroDoCarro;
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
    },

    piloto: () => {
      if (momento !== 'corrida' || cinema.ativa) return {};
      const { x, y, freioDeMao, turbo } = piloto.guiar(carro);
      return { x, y, pular: freioDeMao, especial: turbo };
    },
  };
}
