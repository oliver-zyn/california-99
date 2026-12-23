import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, Deslize, giroCurto, limitar } from '../../motor/contas';
import type { Olhar } from '../../motor/olhar';
import type { Mundo } from './mundo';

export interface Plano {
  /** Metros atrás do jogador. */
  distancia: number;
  /** Altura da câmera e do ponto para onde ela olha, a partir dos pés. */
  altura: number;
  mira: number;
  /** Quanto o jogador sai do centro para a direita da tela, em metros. */
  desvio: number;
  /** Ângulo em volta do jogador, a partir das costas. */
  volta: number;
  campo: number;
}

export const CORRENDO: Plano = { distancia: 2.25, altura: 1.62, mira: 1.32, desvio: 0.3, volta: 0, campo: 56 };

/** A câmera nunca chega mais perto do chão que isto. */
const RENTE = 0.3;
/** Trilha de quem corre: um ponto a cada tantos metros, o bastante para cobrir a distância da câmera. */
const PONTO = 0.2;
const PONTOS = 32;
/** Vão entre a câmera e a peça contornada. */
const VAO = 0.2;
/** Quanto do meio quadro em 4:3 ele pode andar para o lado. A câmera contorna até `FOLGADO` e nunca o deixa passar de `BORDA`. */
const FOLGADO = 0.68;
const BORDA = 0.85;
/** Metros de lado por metro de distância até a borda do quadro em 4:3. */
const meioQuadro = (campo: number) => Math.tan((campo * Math.PI) / 360) * (4 / 3);
/** Peça até esta altura a câmera olha por cima. */
const BAIXA = 2.05;
const ADIANTE = 0.6;

/** Câmera de perto, atrás de quem corre. Encosta no jogador quando uma parede entraria na frente. */
export class AtrasDoOmbro {
  readonly #plano: Plano = { ...CORRENDO };
  readonly #indo = Object.fromEntries(Object.entries(CORRENDO).map(([k, v]) => [k, new Deslize(v)])) as Record<keyof Plano, Deslize>;
  readonly #rumo = new Deslize();
  readonly #pe = new Vector3();
  readonly #olho = new Vector3();
  readonly #mira = new Vector3();
  readonly #ponto = new Vector3();
  readonly #peito = new Vector3();
  readonly #de = new Vector3();
  readonly #ate = new Vector3();
  readonly #frente = new Vector3();
  /** Até onde a câmera pode ir em X, quando a rua é estreita. */
  limites: readonly [number, number] | null = null;
  /** O giro que o jogador dá na câmera. Não entra em `rumo`: o comando de andar segue o caminho. */
  olhar: Olhar | null = null;
  /** Passa cada peça pelo lado em que o jogador passou, andando de lado em vez de virar ou de colar nele. */
  contorna = false;
  readonly #trilha = Array.from({ length: PONTOS }, () => ({ x: 0, z: -Infinity }));
  #ultimo = 0;
  readonly #contorno = new Deslize();
  /** De 0 a 1, quanto ela já subiu para olhar por cima da peça, e até que altura. */
  readonly #sobe = new Deslize();
  #topo = 0;
  readonly #cede = new Deslize(1);
  #livre = 1;
  #quina = 0;
  #y = 0;

  get rumo(): number {
    return this.#rumo.valor;
  }

  cortar(rumo: number, alvo: Vector3, plano?: Plano): void {
    this.#rumo.parar(rumo);
    this.#pe.copy(alvo);
    this.#y = alvo.y;
    this.#livre = 1;
    this.#contorno.parar(0);
    this.#sobe.parar(0);
    this.#cede.parar(1);
    for (const t of this.#trilha) t.z = -Infinity;
    this.#quina = 0;
    if (plano) for (const k of Object.keys(this.#indo) as (keyof Plano)[]) this.#indo[k].parar(plano[k]);
  }

  mirar(camera: CameraJogo, alvo: Vector3, rumo: number, plano: Plano, mundo: Mundo, dt: number, taxa = 4, viradas = 3.4): void {
    const p = this.#plano;
    for (const k of Object.keys(p) as (keyof Plano)[]) p[k] = this.#indo[k].passo(plano[k], taxa, dt);
    this.#rumo.girar(rumo, viradas, dt);
    // De lado a câmera atrasa um pouco: o jogador se mexe na tela, em vez de ficar pregado.
    this.#pe.x = aproximar(this.#pe.x, alvo.x, 9, dt);
    this.#pe.z = aproximar(this.#pe.z, alvo.z, 14, dt);
    this.#y = aproximar(this.#y, alvo.y, alvo.y > this.#y ? 4.5 : 7, dt);

    const a = this.rumo + Math.PI + p.volta;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    // Direita da tela, vista de trás.
    const [dx, dz] = [c * p.desvio, -s * p.desvio];
    const x = this.#pe.x - dx;
    const cabe = this.limites ? limitar(x, ...this.limites) - x : 0;
    this.#peito.set(alvo.x, this.#y + 1.35, alvo.z);
    this.#olho.set(x + s * p.distancia + cabe, this.#y + p.altura, this.#pe.z + c * p.distancia - dz);
    this.#mira.set(x + cabe, this.#y + p.mira, this.#pe.z - dz);
    if (this.contorna) this.#contornar(alvo, p.campo, mundo, dt);
    const girada = this.olhar !== null && (this.olhar.volta !== 0 || this.olhar.altura !== 0);
    if (girada) this.#girar(this.olhar!, mundo, dt);
    const daCosta = this.contorna && !girada;
    const livre = Math.max(daCosta ? 0.14 : 0.3, mundo.alcance(this.#peito, this.#olho, daCosta ? 0.05 : 0.2));
    const dentro = daCosta && livre < this.#livre && mundo.dentro(this.#ponto.lerpVectors(this.#peito, this.#olho, this.#livre), 0.1);
    this.#livre = aproximar(this.#livre, livre, livre >= this.#livre ? 3 : !this.contorna ? 11 : dentro ? 14 : 6, dt);
    // Num giro rápido não dá para chegar aos poucos: a câmera atravessaria a parede.
    if (girada && livre < this.#livre && mundo.dentro(this.#ponto.lerpVectors(this.#peito, this.#olho, this.#livre), 0.1)) this.#livre = livre;
    this.#ponto.copy(this.#olho);
    this.#olho.lerpVectors(this.#peito, this.#olho, this.#livre);
    this.#manterRumo(this.#ponto);
    // Colada nele, por cima da cabeça: atrás das costas não se veria a rua.
    if (daCosta) this.#olho.y += 0.6 * limitar((0.5 - this.#livre) / 0.3, 0, 1);
    // Desvia na hora em que a quina pede e volta devagar.
    const quina = mundo.desvio(this.#olho);
    const cresce = quina * this.#quina >= 0 && Math.abs(quina) > Math.abs(this.#quina);
    this.#quina = cresce ? quina : aproximar(this.#quina, quina, 3, dt);
    // Quem já sobe por cima da peça não precisa desviar dela.
    const desvia = this.#quina * (1 - this.#sobe.valor);
    this.#olho.x += desvia;
    this.#mira.x += desvia;
    if (daCosta) this.#manterNoQuadro(alvo, p.campo);
    if (girada) this.#manterMirado(alvo, p.campo);
    camera.mirar({ posicao: this.#olho, olhar: this.#mira, campo: p.campo, taxa: Infinity }, dt);
  }

  /** Anda de lado até a peça que ficou entre a câmera e ele sair da linha, pelo lado por onde ele passou. */
  #contornar(alvo: Vector3, campo: number, mundo: Mundo, dt: number): void {
    const trilha = this.#trilha;
    if (Math.abs(alvo.z - trilha[this.#ultimo]!.z) > PONTO) {
      this.#ultimo = (this.#ultimo + 1) % PONTOS;
      trilha[this.#ultimo]!.x = alvo.x;
      trilha[this.#ultimo]!.z = alvo.z;
    }
    const olho = this.#olho;
    const fundo = alvo.z - olho.z;
    let [min, max] = [-Infinity, Infinity];
    if (fundo > 0.5) mundo.perto((alvo.x + olho.x) / 2, (alvo.z + olho.z) / 2, fundo / 2 + 1.5, s => {
      // Só o que tapa: alto o bastante e com largura.
      if (Math.max(s.hx, s.hz) < 0.15 || s.topo < this.#y + 1.2 || (s.base ?? 0) > olho.y + VAO) return;
      const [perto, longe] = [s.z + s.hz, s.z - s.hz];
      if (longe > alvo.z || perto < olho.z - VAO) return;
      let passou = trilha[this.#ultimo]!;
      for (const t of trilha) if (Math.abs(t.z - s.z) < Math.abs(passou.z - s.z)) passou = t;
      // Passou por cima ou por baixo: não há lado.
      if (Math.abs(passou.x - s.x) < s.hx) return;
      const lado = Math.sign(passou.x - s.x);
      const beira = s.x + lado * (s.hx + VAO);
      // A linha do peito até a câmera passa pela quina mais perto dele.
      const t = limitar((alvo.z - perto) / fundo, 0.2, 1);
      const x = Math.max(lado * beira, lado * (alvo.x + (beira - alvo.x) / t)) * lado;
      if (lado > 0) min = Math.max(min, x);
      else max = Math.min(max, x);
    });
    // Apertada entre duas peças, vale a mais funda; o resto fica com `alcance`.
    let x = limitar(olho.x, Math.min(min, max), Math.max(min, max));
    if (this.limites) x = limitar(x, ...this.limites);
    const cabe = meioQuadro(campo) * FOLGADO * Math.max(0, fundo);
    x = limitar(x, Math.min(olho.x, alvo.x - cabe), Math.max(olho.x, alvo.x + cabe));
    const quer = x - olho.x;
    const anda = this.#contorno.passo(quer, Math.abs(quer) > Math.abs(this.#contorno.valor) ? 9 : 2, dt);
    olho.x += anda;
    this.#mira.x += anda;
    this.#subir(alvo, x, mundo, dt);
  }

  /** Ele corre para o lado mais depressa do que ela volta: a borda do quadro a leva junto. */
  #manterNoQuadro(alvo: Vector3, campo: number): void {
    const [olho, mira] = [this.#olho, this.#mira];
    const fundo = alvo.z - olho.z;
    if (fundo <= 0.1 || mira.z - olho.z <= 0.1) return;
    const eixo = olho.x + ((mira.x - olho.x) / (mira.z - olho.z)) * fundo;
    const cabe = meioQuadro(campo) * BORDA * fundo;
    const anda = limitar(eixo, alvo.x - cabe, alvo.x + cabe) - eixo;
    olho.x += anda;
    mira.x += anda;
  }

  /** Girada e bem perto, um salto ou uma quina o tirariam do quadro: ela vira só o que falta. */
  #manterMirado(alvo: Vector3, campo: number): void {
    const [olho, mira] = [this.#olho, this.#mira];
    const [mx, mz, ax, az] = [mira.x - olho.x, mira.z - olho.z, alvo.x - olho.x, alvo.z - olho.z];
    const longe = Math.hypot(mx, mz);
    const lado = Math.atan(meioQuadro(campo) * BORDA);
    const falta = giroCurto(Math.atan2(mx, mz), Math.atan2(ax, az));
    const rumo = Math.atan2(mx, mz) + falta - limitar(falta, -lado, lado);
    mira.x = olho.x + Math.sin(rumo) * longe;
    mira.z = olho.z + Math.cos(rumo) * longe;
    const inclina = Math.atan2(mira.y - olho.y, longe);
    const ate = Math.atan2(alvo.y + 1.2 - olho.y, Math.hypot(ax, az));
    const cabe = (campo * Math.PI * 0.6) / 360;
    const quer = limitar(inclina, ate - cabe, ate + cabe);
    if (quer !== inclina) mira.y = olho.y + Math.tan(quer) * longe;
  }

  /** O que não deu para contornar e é baixo, ela olha por cima. `x` é onde a câmera vai ficar. */
  #subir(alvo: Vector3, x: number, mundo: Mundo, dt: number): void {
    const olho = this.#olho;
    let topo = 0;
    mundo.perto((alvo.x + x) / 2, (alvo.z + olho.z) / 2, 2.5, s => {
      if (Math.max(s.hx, s.hz) < 0.15 || s.topo > this.#y + BAIXA || s.topo < this.#y + 1.2) return;
      const [perto, longe] = [s.z + s.hz, s.z - s.hz];
      if (longe > alvo.z || perto < olho.z - VAO) return;
      const t = limitar((alvo.z - perto) / Math.max(0.1, alvo.z - olho.z), 0, 1);
      const passa = alvo.x + (x - alvo.x) * t;
      if (Math.abs(passa - s.x) < s.hx + 0.1 || Math.abs(x - s.x) < s.hx + 0.1) topo = Math.max(topo, s.topo);
    });
    if (topo) this.#topo = topo;
    const sobe = this.#sobe.passo(topo ? 1 : 0, topo ? 8 : 2, dt);
    olho.y += Math.max(0, this.#topo + 0.3 - olho.y) * sobe;
    this.#peito.y += 0.4 * sobe;
  }

  /** Chegar perto do peito leva a câmera também de lado: a mira vai junto, senão ela viraria. */
  #manterRumo(antes: Vector3): void {
    const [x, z] = [this.#mira.x - antes.x, this.#mira.z - antes.z];
    const comprimento = Math.hypot(x, z) || 1;
    const [lx, lz] = [-z / comprimento, x / comprimento];
    const lado = (this.#olho.x - antes.x) * lx + (this.#olho.z - antes.z) * lz;
    this.#mira.x += lx * lado;
    this.#mira.z += lz * lado;
  }

  /** De 0 a 1, quanto do giro deixa a câmera longe do peito dele, já contando com o próximo meio metro da corrida. */
  #quantoGira(olhar: Olhar, mundo: Mundo, volta: number): number {
    const frente = this.#frente.set(Math.sin(this.rumo), 0, Math.cos(this.rumo));
    for (let parte = 1; parte > 0; parte -= 0.25) {
      let livre = 1;
      for (const adiante of [0, ADIANTE]) {
        this.#de.copy(this.#peito).addScaledVector(frente, adiante);
        this.#ponto.copy(this.#olho).addScaledVector(frente, adiante);
        olhar.aplicar(this.#ponto, this.#ate.copy(this.#mira), this.#de, volta * parte);
        livre = Math.min(livre, mundo.alcance(this.#de, this.#ponto, 0.2));
      }
      if (livre > 0.4) return parte;
    }
    return 0;
  }

  /** Gira até onde a rua deixa: encostada no limite, a câmera desliza por ele sem chegar mais perto. */
  #girar(olhar: Olhar, mundo: Mundo, dt: number): void {
    const olho = this.#olho;
    const pivo = this.#peito;
    let { volta } = olhar;
    if (this.limites) {
      const [x, z] = [olho.x - pivo.x, olho.z - pivo.z];
      const raio = Math.max(0.01, Math.hypot(x, z));
      // Positivo é para a direita da tela, -X, como em `volta`.
      const daqui = Math.atan2(-x, -z);
      const [menor, maior] = this.limites;
      const angulo = (ate: number) => Math.asin(limitar((pivo.x - ate) / raio, -1, 1)) - daqui;
      volta = limitar(volta, Math.min(0, angulo(maior)), Math.max(0, angulo(menor)));
    }
    const cabe = this.#quantoGira(olhar, mundo, volta);
    volta *= this.#cede.passo(cabe, cabe < this.#cede.valor ? 6 : 2, dt);
    olhar.aplicar(olho, this.#mira, pivo, volta);
    olho.y = Math.max(olho.y, mundo.piso(olho.x, olho.z) + RENTE);
  }
}
