import { expect, type Page } from '@playwright/test';
import { apertar, comecouAFase, estado, naTela, quadros, test } from './base';
import { FICHAS } from './fichas';
import { ENDERECO_PUBLICADO } from './portas';

/** Acaba com o tempo do jogo: chega ao fim em qualquer fase, sem depender do que ela pede. */
const acabarOJogo = (p: Page) =>
  p.evaluate(() => {
    const j = window.__jogo!;
    j.jogo.placar.tempo = 0.01;
    // A fase pode estar congelada por uma batida, e o passo do fim não rodaria.
    j.jogo.laco.zerar();
    j.avancar(1);
    const fim = j.estado();
    // Num monitor rápido há quadros entre os passos: a cena parada não pode tremer.
    j.jogo.laco.zerar();
    const lugares = new Set<number>();
    for (let i = 0; i < 6; i++) {
      j.jogo.laco.quadro(1 / 144);
      lugares.add(j.jogo.personagem!.raiz.position.z);
    }
    if (lugares.size > 1) throw new Error(`o personagem treme no fim: ${[...lugares]}`);
    // O fim de jogo só aceita botão depois de um segundo.
    j.avancar(70);
    j.parar(false);
    return fim;
  });

/** A fase que o jogo abre depois da seleção. */
const primeira = (p: Page) =>
  p.evaluate(async () => ((await import('/src/motor/fases.ts' as string)) as typeof import('../../src/motor/fases')).primeiraFase().id);

/** Quanto o personagem anda de lado em pouco mais de um segundo. */
const deslocamento = (p: Page) =>
  p.evaluate(() => {
    const j = window.__jogo!;
    const x0 = (j.estado()['posicao'] as number[])[0]!;
    j.avancar(70);
    return (j.estado()['posicao'] as number[])[0]! - x0;
  });

/** Controle de mentira, ligado antes de a página abrir. */
async function ligarControle(p: Page) {
  await p.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const controle = { axes: [0, 0, 0, 0], buttons: botoes, connected: true, id: 'simulado', index: 0, mapping: 'standard', timestamp: 0 };
    navigator.getGamepads = () => [controle as unknown as Gamepad, null, null, null];
    Object.assign(window, { controle });
  });
  return {
    async botao(n: number) {
      const por = (sim: boolean) =>
        p.evaluate(([n, sim]) => {
          const { controle } = window as unknown as { controle: { buttons: { pressed: boolean; value: number }[] } };
          Object.assign(controle.buttons[n as number]!, { pressed: sim, value: Number(sim) });
        }, [n, sim] as const);
      await quadros(p);
      await por(true);
      await quadros(p);
      await por(false);
      await quadros(p);
    },
    eixo: (x: number) =>
      p.evaluate(x => ((window as unknown as { controle: { axes: number[] } }).controle.axes[0] = x), x),
  };
}

/** Desenha quadros de 240 Hz e diz em quais o cubo do painel foi filmado: a imagem dele é a única de 288 pixels. */
const cuboEmCadaQuadro = (p: Page, quantos: number) =>
  p.evaluate(quantos => {
    const gl = document.querySelector<HTMLCanvasElement>('#jogo canvas')!.getContext('webgl2')!;
    const original = gl.viewport.bind(gl);
    let filmou = false;
    const vistos: boolean[] = [];
    gl.viewport = (x, y, l, a) => {
      filmou ||= l === 288 && a === 288;
      original(x, y, l, a);
    };
    for (let i = 0; i < quantos; i++) {
      filmou = false;
      window.__jogo!.jogo.laco.quadro(1 / 240);
      vistos.push(filmou);
    }
    gl.viewport = original;
    return vistos;
  }, quantos);
const temCubo = async (p: Page) => (await cuboEmCadaQuadro(p, 1))[0]!;

const voz = (p: Page) => p.getByRole('status').first();
const quem = (p: Page) => p.evaluate(() => window.__jogo!.jogo.personagem!.id);
/** Personagem que a fase tem no clipe. */
const doClipe = (p: Page) => p.evaluate(() => window.__jogo!.jogo.ficha!.personagem);

/** Do carregamento à escolha de personagem, com o teclado. */
async function irParaASelecao(p: Page) {
  await p.goto('/?quieto=1&semente=3');
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
}

test('título e seleção não montam nada na hora: programas de vídeo e física vêm prontos', async ({ jogo: p }) => {
  await p.addInitScript(() => {
    const contas = { programas: 0, programasNoCarregamento: 0, wasmNaPagina: 0, audios: 0 };
    Object.assign(window, { contas });
    const { linkProgram } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.linkProgram = function (programa) {
      contas.programas++;
      if ((window.__jogo?.estado()['tela'] ?? 'carregando') === 'carregando') contas.programasNoCarregamento++;
      linkProgram.call(this, programa);
    };
    // Módulo pronto não conta: quem compila é o worker.
    const { compile, instantiate } = WebAssembly;
    const contar = (f: (...a: never[]) => unknown) => (...a: unknown[]) => {
      if (!(a[0] instanceof WebAssembly.Module)) contas.wasmNaPagina++;
      return f.apply(WebAssembly, a as never[]);
    };
    Object.assign(WebAssembly, { compile: contar(compile), instantiate: contar(instantiate) });
    window.AudioContext = class extends AudioContext {
      constructor(opcoes?: AudioContextOptions) {
        super(opcoes);
        contas.audios++;
      }
    };
  });
  const contas = () => p.evaluate(() => ({ ...(window as unknown as { contas: Record<string, number> }).contas }));
  await p.goto('/?semente=3');
  await naTela(p, 'subida');
  await quadros(p, 10);
  const antes = await contas();
  expect(antes['programas']).toBeGreaterThan(5);
  // Nem a sombra da cidade monta programa depois que a subida aparece.
  expect(antes['programas']).toBe(antes['programasNoCarregamento']);
  expect(antes['audios']).toBe(1);
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  // As letras só entram depois de um segundo.
  await p.waitForTimeout(1800);
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  await quadros(p);
  expect(await contas()).toEqual(antes);
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect((await contas())['wasmNaPagina']).toBe(0);
});

test('do carregamento ao fim com o teclado, e de novo na fase em que perdeu', async ({ jogo: p }) => {
  await irParaASelecao(p);
  await apertar(p, 'ArrowRight');
  await expect(voz(p)).toContainText('RAY');
  await p.waitForTimeout(700);
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect((await estado(p))['fase']).toBe(await primeira(p));
  // Quem escolhe um personagem joga com ele também na fase que no clipe é de outro.
  expect(await quem(p)).toBe('ray');
  expect(await doClipe(p)).not.toBe('ray');
  await p.evaluate(() => window.__jogo!.avancar(120));

  expect((await acabarOJogo(p))['tela']).toBe('fim');
  await apertar(p, 'Enter');
  await naTela(p, 'proxima');
  await expect(voz(p)).toContainText('mesma fase');
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect(await estado(p)).toMatchObject({ fase: await primeira(p), pontos: 0, vida: 1 });
  expect((await estado(p))['tempo']).toBeGreaterThan(170);
  expect(await quem(p)).toBe('ray');
});

test('com o elenco do clipe cada fase traz o seu, e a partida continua depois de recarregar', async ({ jogo: p }) => {
  await irParaASelecao(p);
  await expect(voz(p)).toContainText('os quatro');
  await apertar(p, 'Enter');
  await comecouAFase(p);
  const antes = { fase: (await estado(p))['fase'], quem: await quem(p) };
  expect(antes).toEqual({ fase: await primeira(p), quem: await doClipe(p) });

  await p.evaluate(antes => {
    const j = window.__jogo!;
    j.piloto(true);
    for (let i = 1; i < 14_000 && j.jogo.ficha!.id === antes; i++) j.jogo.avancar(1);
    j.parar(false);
  }, antes.fase);
  await expect.poll(async () => (await estado(p))['fase'], { timeout: 60_000 }).not.toBe(antes.fase);
  await comecouAFase(p);
  expect(await quem(p)).toBe(await doClipe(p));
  expect(await quem(p)).not.toBe(antes.quem);
  const salvo = await p.evaluate(() => JSON.parse(localStorage.getItem('california99.partida')!) as { partida: { fase: string; pontos: number } });
  expect(salvo.partida.pontos).toBeGreaterThan(0);

  await p.reload();
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await expect(voz(p)).toContainText(`Continuar na fase ${FICHAS.find(f => f.id === salvo.partida.fase)!.nome}`);
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect(await estado(p)).toMatchObject({ fase: salvo.partida.fase, pontos: salvo.partida.pontos });
  expect(await quem(p)).toBe(await doClipe(p));
});

test('do título ao jogo novo com o controle', async ({ jogo: p }) => {
  const { botao, eixo } = await ligarControle(p);
  const paraADireita = async () => {
    await eixo(1);
    await quadros(p);
    await eixo(0);
    await quadros(p);
  };
  await p.goto('/?quieto=1&semente=4');
  await naTela(p, 'subida');
  await botao(0);
  await naTela(p, 'titulo');
  await botao(0);
  await naTela(p, 'selecao');
  // Uma volta inteira passa pelos quatro e chega de novo no elenco do clipe.
  await expect(voz(p)).toContainText('os quatro');
  for (const nome of ['RAY', 'BUCK', 'DUTCH', 'MILO', 'os quatro']) {
    await p.waitForTimeout(600);
    await paraADireita();
    await expect(voz(p)).toContainText(nome);
  }
  await p.waitForTimeout(600);
  await botao(0);
  await comecouAFase(p);
  expect(await quem(p)).toBe(await doClipe(p));
  await p.evaluate(() => window.__jogo!.avancar(120));

  await p.evaluate(() => window.__jogo!.parar(false));
  await botao(9);
  await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeVisible();
  await botao(0);
  await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeHidden();
  await p.evaluate(() => window.__jogo!.parar(true));
  expect((await acabarOJogo(p))['tela']).toBe('fim');
  await botao(0);
  await naTela(p, 'proxima');
  // Não continuar volta ao começo, e o título ainda oferece a partida guardada.
  await paraADireita();
  await botao(0);
  await naTela(p, 'subida');
  await botao(0);
  await naTela(p, 'titulo');
  await expect(voz(p)).toContainText('jogo novo');
  await paraADireita();
  await botao(0);
  await naTela(p, 'selecao');
});

/** O piloto joga até a fase mudar ou o jogo acabar. */
const jogarAFase = (p: Page) =>
  p.evaluate(() => {
    const j = window.__jogo!;
    const { id } = j.jogo.ficha!;
    j.piloto(true);
    for (let i = 1; i < 14_000 && j.jogo.telaAtual === 'fase' && j.jogo.ficha!.id === id; i++) j.jogo.avancar(1);
    j.parar(false);
  });
const guardado = (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem('california99.partida')!) as { recorde: number; partida: { fase: string } | null });
const comPartida = (p: Page, fase: string) =>
  p.addInitScript(fase => {
    // Só na primeira visita: depois vale o que o jogo gravar.
    if (localStorage.getItem('california99.partida')) return;
    const partida = { fase, escolha: 'elenco', pontos: 700, tempo: 240, estrelas: 1 };
    localStorage.setItem('california99.partida', JSON.stringify({ recorde: 0, partida }));
  }, fase);

test('fase aberta pelo endereço não mexe na partida, e dela se entra no jogo de verdade', async ({ jogo: p }) => {
  await comPartida(p, 'neve');
  await p.goto('/?fase=exemplo&quieto=1&semente=3');
  await comecouAFase(p);
  expect((await acabarOJogo(p))['tela']).toBe('fim');
  expect(await guardado(p)).toMatchObject({ recorde: 0, partida: { fase: 'neve', pontos: 700 } });
  await apertar(p, 'Enter');
  await naTela(p, 'proxima');
  await expect(voz(p)).toContainText('de novo');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  await apertar(p, 'Enter');
  await comecouAFase(p);
  const comeco = await primeira(p);
  expect((await guardado(p)).partida).toMatchObject({ fase: comeco });

  await jogarAFase(p);
  await expect.poll(async () => (await estado(p))['fase'], { timeout: 60_000 }).not.toBe(comeco);
  await comecouAFase(p);
  const { recorde, partida } = await guardado(p);
  expect(partida!.fase).toBe((await estado(p))['fase']);
  expect(recorde).toBeGreaterThan(0);
  // O recorde caiu na fase anterior: perder aqui sem somar nada ainda é jogo de recorde.
  expect((await acabarOJogo(p))['tela']).toBe('fim');
  await expect(voz(p)).toContainText('Recorde!');
});

test('responder NO no fim volta para a abertura, que chega ao título sozinha', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1&semente=3');
  await comecouAFase(p);
  expect((await acabarOJogo(p))['tela']).toBe('fim');
  await apertar(p, 'Enter');
  await naTela(p, 'proxima');
  await apertar(p, 'ArrowRight');
  await apertar(p, 'Enter');
  await naTela(p, 'subida');
  await naTela(p, 'titulo');
});

test('terminar a última fase guarda o recorde, encerra a partida e só devolve o cubo na próxima', async ({ jogo: p }) => {
  const ultima = FICHAS.at(-1)!.id;
  await comPartida(p, ultima);
  await p.goto('/?quieto=1&semente=3');
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect((await estado(p))['fase']).toBe(ultima);
  expect((await guardado(p)).partida).toMatchObject({ fase: ultima, pontos: 700 });
  expect(await temCubo(p)).toBe(true);
  await jogarAFase(p);
  await naTela(p, 'fim');
  await expect(voz(p)).toContainText('Recorde!');
  expect(await guardado(p)).toEqual({ recorde: (await estado(p))['pontos'], partida: null });
  // Ele estourou no fim da fase.
  expect(await temCubo(p)).toBe(false);
  await p.evaluate(() => {
    // Com o piloto ligado, o teclado não vale.
    window.__jogo!.piloto(false);
    window.__jogo!.avancar(70);
  });
  await apertar(p, 'Enter');
  await naTela(p, 'proxima');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  await apertar(p, 'Enter');
  await comecouAFase(p);
  expect(await temCubo(p)).toBe(true);
});

test('a 240 Hz, o ponteiro e o cubo do painel andam em todo quadro', async ({ jogo: p }) => {
  await p.goto('/?fase=carro&semente=3&quieto=1');
  await comecouAFase(p);
  const ponteiro = await p.evaluate(async () => {
    const { Velocimetro } = (await import('/src/motor/painel/instrumentos.ts' as string)) as typeof import('../../src/motor/painel/instrumentos');
    const j = window.__jogo!;
    j.piloto(true);
    // O velocímetro entra depois do mapa.
    j.avancar(400);
    j.jogo.laco.zerar();
    const visto: number[] = [];
    const { desenhar } = Velocimetro.prototype;
    Velocimetro.prototype.desenhar = function (g) {
      visto.push(this.velocidade);
      desenhar.call(this, g);
    };
    for (let i = 0; i < 12; i++) j.jogo.laco.quadro(1 / 240);
    Velocimetro.prototype.desenhar = desenhar;
    // Os três primeiros são antes do primeiro passo.
    return visto.slice(3);
  });
  expect(ponteiro).toHaveLength(9);
  expect(new Set(ponteiro).size).toBe(9);
  expect(await cuboEmCadaQuadro(p, 8)).toEqual(Array(8).fill(true));
});

test('na neve, a seta vira a prancha', async ({ jogo: p }) => {
  await p.goto('/?fase=neve&semente=3&quieto=1');
  await comecouAFase(p);
  await p.evaluate(() => window.__jogo!.avancar(120));
  const correrCom = async (tecla: string) => {
    await p.keyboard.down(tecla);
    const x = await deslocamento(p);
    await p.keyboard.up(tecla);
    return x;
  };
  // A direita da tela é X menor.
  const direita = await correrCom('ArrowRight');
  expect(direita).toBeLessThan(-2);
  expect(await correrCom('ArrowLeft')).toBeGreaterThan(direita + 1);
});

test('na neve, o analógico vira a prancha', async ({ jogo: p }) => {
  const { eixo } = await ligarControle(p);
  await p.goto('/?fase=neve&semente=4&quieto=1');
  await comecouAFase(p);
  await p.evaluate(() => window.__jogo!.avancar(120));
  await eixo(1);
  expect(await deslocamento(p)).toBeLessThan(-2);
});

test('no carro, a seta e o analógico viram para o mesmo lado', async ({ jogo: p }) => {
  const { eixo } = await ligarControle(p);
  await p.goto('/?fase=carro&semente=4&quieto=1');
  await comecouAFase(p);
  await p.evaluate(() => window.__jogo!.avancar(60));
  await p.keyboard.down('ArrowLeft');
  // A esquerda da tela é X maior.
  expect(await deslocamento(p)).toBeGreaterThan(1);
  await p.keyboard.up('ArrowLeft');
  // De volta a uma faixa livre: seguindo na contramão, uma batida no trânsito empurraria para o outro lado.
  await p.keyboard.down('KeyE');
  await p.evaluate(() => window.__jogo!.avancar(2));
  await p.keyboard.up('KeyE');
  await eixo(-1);
  expect(await deslocamento(p)).toBeGreaterThan(1);
});

test('a pausa guarda volume e música do jogador', async ({ jogo: p }) => {
  // Disco lento: o nome só pode aparecer quando o arquivo já está guardado.
  await p.addInitScript(() => {
    const abrir = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...a) => {
      const pedido = abrir(...a);
      const ouvir = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
      Object.defineProperty(pedido, 'onsuccess', {
        set: (f: () => void) => ouvir.set!.call(pedido, () => setTimeout(f, 400)),
      });
      return pedido;
    };
  });
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  const pausa = p.getByRole('dialog', { name: 'Pausa' });
  await expect(pausa).toBeVisible();
  const parado = (await estado(p))['posicao'];
  await p.waitForTimeout(300);
  expect((await estado(p))['posicao']).toEqual(parado);

  await p.getByLabel('Volume: música').fill('25');
  await p.locator('input[type=file]').setInputFiles({ name: 'minha faixa.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3teste') });
  await expect(pausa.getByText('minha faixa.mp3')).toBeVisible();

  await p.reload();
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  await expect(pausa.getByText('minha faixa.mp3')).toBeVisible();
  await expect(p.getByLabel('Volume: música')).toHaveValue('25');
  await p.getByRole('button', { name: 'Tirar arquivo' }).click();
  await expect(pausa.getByText('minha faixa.mp3')).toBeHidden();

  await p.reload();
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  await expect(pausa).toBeVisible();
  await expect(pausa.getByText('minha faixa.mp3')).toBeHidden();
  await p.getByRole('button', { name: 'Continuar' }).click();
  await expect(pausa).toBeHidden();
});

test('a pausa anda inteira pelo teclado, também em cima dos volumes', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  await apertar(p, 'Escape');
  const musica = p.getByLabel('Volume: música');
  const efeitos = p.getByLabel('Volume: efeitos');
  await apertar(p, 'ArrowDown');
  await expect(musica).toBeFocused();
  await apertar(p, 'ArrowLeft');
  await expect(musica).toHaveValue('50');
  await apertar(p, 'KeyS');
  await expect(efeitos).toBeFocused();
  await expect(musica).toHaveValue('50');
  await apertar(p, 'Escape');
  await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeHidden();
});

test('música escolhida na pausa toca, e o player do YouTube não cobre os botões', async ({ jogo: p }) => {
  await p.addInitScript(() => {
    Object.assign(window, { tocou: 0 });
    HTMLMediaElement.prototype.play = async () => void (window as unknown as { tocou: number }).tocou++;
  });
  await p.goto('/?fase=exemplo');
  await naTela(p, 'fase');
  await expect(async () => {
    await apertar(p, 'Escape');
    await expect(p.getByRole('dialog', { name: 'Pausa' })).toBeVisible({ timeout: 500 });
  }).toPass();
  await p.locator('input[type=file]').setInputFiles({ name: 'faixa.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3teste') });
  await expect(p.getByText('faixa.mp3')).toBeVisible();
  expect(await p.evaluate(() => (window as unknown as { tocou: number }).tocou)).toBeGreaterThan(0);

  await p.getByRole('button', { name: 'Tirar arquivo' }).click();
  const player = (await p.locator('.youtube').boundingBox())!;
  const longeDoPlayer = async () => {
    for (const b of await p.locator('.pausa :is(button, label, table):visible').all()) {
      const { x, width } = (await b.boundingBox())!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(player.x);
    }
  };
  await longeDoPlayer();
  await p.getByRole('button', { name: 'Controles' }).click();
  await expect(p.getByRole('table')).toBeVisible();
  await longeDoPlayer();
});

test('em 640 × 480, o player fica no canto da seleção e nada é escrito embaixo dele', async ({ jogo: p }) => {
  await p.goto('/?semente=3');
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  // Um personagem sozinho mostra também os atributos, que começam logo abaixo do player.
  await apertar(p, 'ArrowRight');
  await p.waitForTimeout(2000);
  await quadros(p);
  expect(await p.locator('.youtube').boundingBox()).toEqual({ x: 440, y: 0, width: 200, height: 200 });
  const pintados = await p.evaluate(() => {
    const menu = document.querySelectorAll<HTMLCanvasElement>('#jogo > canvas')[2]!;
    const d = menu.width / menu.clientWidth;
    const conta = (x: number, y: number, l: number, a: number) =>
      menu.getContext('2d')!.getImageData(x * d, y * d, l * d, a * d).data.filter((v, i) => i % 4 === 3 && v > 0).length;
    // Dez pixels de folga abaixo do player.
    return { tudo: conta(0, 0, 640, 480), embaixo: conta(440, 0, 200, 210) };
  });
  expect(pintados.tudo).toBeGreaterThan(1000);
  expect(pintados.embaixo).toBe(0);
});

test('a seleção passa pelos quatro ao abrir, e qualquer tecla para em quem está na tela', async ({ jogo: p }) => {
  await p.goto('/?semente=3');
  await naTela(p, 'subida');
  await apertar(p, 'Enter');
  await naTela(p, 'titulo');
  await apertar(p, 'Enter');
  await naTela(p, 'selecao');
  await expect(voz(p)).toContainText('RAY');
  // O Enter do título ainda preso no dedo não conta.
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', repeat: true })));
  await expect(voz(p)).toContainText('BUCK');
  // Uma tecla que o jogo não usa também vale.
  await apertar(p, 'KeyZ');
  await p.waitForTimeout(2600);
  await expect(voz(p)).toContainText('BUCK');
});

test('perder o foco ao sair da fase não deixa a pausa presa no menu', async ({ jogo: p }) => {
  await p.goto('/?fase=exemplo&quieto=1');
  await naTela(p, 'fase');
  const pausados = await p.evaluate(() => {
    const { jogo } = window.__jogo!;
    dispatchEvent(new Event('blur'));
    const comFoco = jogo.pausado;
    document.querySelector<HTMLElement>('button[aria-label="Sair para o menu" i]')!.click();
    dispatchEvent(new Event('blur'));
    return [comFoco, jogo.pausado];
  });
  expect(pausados).toEqual([true, false]);
});

test('sem vida, o jogo acaba', async ({ jogo: p }) => {
  await p.goto('/?fase=neve&semente=2&quieto=1');
  await comecouAFase(p);
  const fim = await p.evaluate(() => {
    const j = window.__jogo!;
    j.jogo.placar.vida = 0.05;
    // Sem virar nem desviar, a primeira batida forte acaba com o jogo.
    j.piloto({ y: 1 });
    for (let i = 0; i < 120 && j.estado()['tela'] === 'fase'; i++) j.avancar(60);
    return j.estado();
  });
  expect(fim).toMatchObject({ tela: 'fim', vida: 0 });
});

test('a versão publicada abre sem as ferramentas de teste', async ({ jogo: p }) => {
  let bytes = 0;
  p.on('response', async r => {
    bytes += Number(r.headers()['content-length'] ?? 0);
  });
  await p.goto(`${ENDERECO_PUBLICADO}/?quieto=1`);
  await expect(p.locator('#jogo')).toHaveAttribute('data-tela', 'subida', { timeout: 60_000 });
  await apertar(p, 'Enter');
  await expect(p.locator('#jogo')).toHaveAttribute('data-tela', 'titulo');
  expect(await p.evaluate(() => window.__jogo)).toBeUndefined();
  expect(bytes).toBeLessThan(5_000_000);
});
