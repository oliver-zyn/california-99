import { type Object3D, Quaternion, Vector3 } from 'three';
import { TAU, degrau, misturar } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import { raioDaGigante } from './escalada';
import { fecharDedos, giroDoPunho, segurar } from './gente';
import { alcancar, virarNoMundo } from './membros';

const LADOS = [['E', 1], ['D', -1]] as const;
/** Do meio do corpo a cada mão, e do encaixe da mão à casca, em metros. */
const PEGA = 0.3;
const NA_PALMA = 0.02;
const EIXO_X = new Vector3(1, 0, 0);

/** Muda ossos por cima da animação e devolve tudo antes do quadro seguinte. */
export class Poses {
  readonly #antes = new Map<Object3D, Quaternion>();

  constructor(private readonly personagem: Personagem) {}

  /** Antes de `personagem.atualizar`: o three.js não reescreve osso cuja animação não mudou. */
  desfazer(): void {
    for (const [osso, giro] of this.#antes) osso.quaternion.copy(giro);
    this.#antes.clear();
  }

  guardar(...nomes: string[]): void {
    for (const nome of nomes) {
      const osso = this.personagem.osso(nome);
      if (osso && !this.#antes.has(osso)) this.#antes.set(osso, osso.quaternion.clone());
    }
  }

  girar(nome: string, eixo: Vector3, angulo: number): void {
    this.guardar(nome);
    this.personagem.girarOsso(nome, eixo, angulo);
  }

  braco(lado: 'E' | 'D'): void {
    this.guardar(...['braco', 'antebraco', 'mao', 'falange', 'ponta', 'polegar'].map(osso => `${osso}_${lado}`));
  }

  /** Leva o tornozelo a um ponto do mundo. `sola` inclina o pé: negativo ergue a ponta. */
  perna(lado: 'E' | 'D', alvo: Vector3, polo: Vector3, sola: number): void {
    const nomes = [`coxa_${lado}`, `canela_${lado}`, `pe_${lado}`] as const;
    this.guardar(...nomes);
    const [coxa, canela, pe] = nomes.map(n => this.personagem.osso(n));
    if (!coxa || !canela || !pe) return;
    alcancar(coxa, canela, pe, alvo, polo);
    virarNoMundo(pe, this.personagem.raiz.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(EIXO_X, sola)));
  }

  /** Voadora: a perna direita estica à frente, a esquerda encolhe e o tronco cai para trás. */
  chutar(forca: number): void {
    const { raiz } = this.personagem;
    this.girar('coluna', EIXO_X, -0.45 * forca);
    raiz.updateWorldMatrix(true, true);
    const noMundo = (x: number, y: number, z: number) => raiz.localToWorld(new Vector3(x, y, z));
    const polo = new Vector3(0, 1, 0.4).applyQuaternion(raiz.quaternion);
    this.perna('D', noMundo(-0.1, 1.06, misturar(0.45, 0.86, forca)), polo, -0.7);
    this.perna('E', noMundo(0.16, 0.62, -0.05), new Vector3(0.3, 0.3, 1).applyQuaternion(raiz.quaternion), 0.6);
  }
}

/** Mãos e pés na casca da árvore: cada um fica preso num ponto enquanto o corpo sobe, e o lado oposto procura o próximo. */
export class Agarra {
  #fase = 0;

  constructor(
    private readonly poses: Poses,
    private readonly personagem: Personagem,
    /** Eixo do tronco no chão. */
    private readonly eixo: Vector3,
  ) {}

  /** `h` e `a` são o lugar do corpo no tronco; `estica` de 0 a 1 joga as duas mãos para o alto, no salto. */
  posar(h: number, a: number, ritmo: number, estica: number, forca: number, dt: number): void {
    this.#fase = (this.#fase + (Math.max(-1.6, Math.min(2.1, ritmo / 0.95)) * dt) + 1) % 1;
    const { personagem, poses } = this;
    const { raiz } = personagem;
    poses.girar('peito', new Vector3(0, 0, 1), 0.09 * Math.sin(this.#fase * TAU) * forca);
    poses.girar('pescoco', EIXO_X, -0.3 * forca);
    raiz.updateWorldMatrix(true, true);
    const naCasca = (lado: number, y: number, folga: number) => this.#naCasca(h + y, this.#volta(h + y, a, lado), folga);
    const APOIO = 0.7;
    const giro = raiz.quaternion;
    for (const [lado, sinal] of LADOS) {
      // Mão esquerda com pé direito, e o contrário.
      const daMao = (this.#fase + (sinal > 0 ? 0 : 0.5)) % 1;
      const doPe = (daMao + 0.5) % 1;
      const altura = (u: number, alto: number, percurso: number) => alto - percurso * (u < APOIO ? u / APOIO : 1 - degrau(0, 1, (u - APOIO) / (1 - APOIO)));
      const solto = (u: number) => (u < APOIO ? 0 : Math.sin((Math.PI * (u - APOIO)) / (1 - APOIO)));

      poses.braco(lado);
      const abraca = this.#mao(lado, sinal, h, a, misturar(altura(daMao, 2.02, 0.56), 2.12, estica), NA_PALMA + 0.045 * solto(daMao), forca);
      for (const osso of ['falange', 'ponta', 'polegar']) personagem.osso(`${osso}_${lado}`)?.quaternion.identity();
      const curva = misturar(8, 24 + 5 / Math.max(0.2, raioDaGigante(h + 1.9)), abraca);
      fecharDedos(personagem, lado, [curva, curva * 1.4, 0, 8]);

      const pe = naCasca(sinal * 0.15, misturar(altura(doPe, 0.6, 0.5), 0.12, estica), 0.16 + 0.06 * solto(doPe));
      if (forca < 1) pe.lerp(personagem.posicaoDoOsso(`pe_${lado}`), 1 - forca);
      poses.perna(lado, pe, new Vector3(sinal * 0.55, 0.25, 0.8).applyQuaternion(giro), -0.55);
    }
  }

  /** Ângulo no tronco, a `h` metros do chão, de quem fica `lado` metros para a esquerda do meio do corpo. */
  #volta(h: number, a: number, lado: number): number {
    return a - Math.max(-1.25, Math.min(1.25, lado / Math.max(raioDaGigante(h), 0.05)));
  }

  #naCasca(h: number, volta: number, folga: number): Vector3 {
    const r = raioDaGigante(h) + folga;
    return new Vector3(this.eixo.x - Math.sin(volta) * r, this.eixo.y + h, this.eixo.z - Math.cos(volta) * r);
  }

  /** Põe a palma na casca, a `y` metros dos pés, e devolve quanto a mão abraça: 0 no tronco grosso, 1 no fino. */
  #mao(lado: 'E' | 'D', sinal: number, h: number, a: number, y: number, folga: number, forca: number): number {
    const { personagem } = this;
    const { raiz } = personagem;
    const polo = new Vector3(sinal * 0.75, -1, -0.35).applyQuaternion(raiz.quaternion);
    let abraca = 0;
    for (let i = 0; i < 4; i++) {
      const volta = this.#volta(h + y, a, sinal * PEGA);
      abraca = degrau(0.35, 1.2, Math.abs(volta - a));
      // A palma olha para o eixo. No grosso os dedos apontam para cima; no fino, dão a volta.
      const palma = new Vector3(Math.sin(volta), 0, Math.cos(volta));
      const dedos = new Vector3(Math.cos(volta), 0, -Math.sin(volta)).multiplyScalar(sinal * misturar(-0.2, 1, abraca)).setY(misturar(1, 0.55, abraca)).normalize();
      const lugar = this.#naCasca(h + y, volta, folga);
      const punho = giroDoPunho({ lugar, polegar: palma.clone().cross(dedos).multiplyScalar(sinal), dedos });
      const daAnimacao = forca < 1 ? personagem.posicaoDoOsso(`encaixe_mao_${lado}`) : lugar;
      segurar(personagem, lado, lugar.lerp(daAnimacao, 1 - forca), punho, polo);
      if (forca < 1) break;
      // O tronco afina e foge do braço: onde não alcança, a mão pega mais embaixo.
      const falta = personagem.posicaoDoOsso(`encaixe_mao_${lado}`).distanceTo(lugar);
      if (falta < 0.004) break;
      y -= falta * 1.5;
    }
    return abraca;
  }
}
