import { describe, expect, it } from 'vitest';
import { comoLigarAceleracao, escolherAviso, type Maquina } from '../src/motor/aviso';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/159.0.0.0`;
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

const computador: Maquina = {
  quieto: false,
  toquePrincipal: false,
  apontadorFino: true,
  desenhista: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2060 (0x00001F08) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  agente: CHROME,
};
const PELO_PROCESSADOR = [
  'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
  'llvmpipe (LLVM 19.1.0, 256 bits)',
  'llvmpipe, or similar',
  'Apple Software Renderer',
];
const celular = { ...computador, toquePrincipal: true, apontadorFino: false };

describe('aviso na abertura', () => {
  it('computador com placa de vídeo não vê nada', () => {
    expect(escolherAviso(computador)).toBeNull();
    for (const desenhista of ['ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)', 'Apple GPU', 'Mozilla', '', null]) {
      expect(escolherAviso({ ...computador, desenhista })).toBeNull();
    }
  });

  it('Android que declara um apontador fino, como o de caneta, também é celular', () => {
    const caneta = {
      ...celular,
      apontadorFino: true,
      desenhista: 'ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2)',
      agente: ANDROID,
    };
    expect(escolherAviso(caneta)?.titulo).toBe('Feito para jogar no computador');
  });

  it('notebook Windows de toque com mouse continua sem aviso', () => {
    expect(escolherAviso({ ...computador, toquePrincipal: true, apontadorFino: true, agente: EDGE })).toBeNull();
  });

  it('celular vê o aviso dele, mesmo desenhando pelo processador', () => {
    for (const desenhista of [computador.desenhista, PELO_PROCESSADOR[1]!, null]) {
      expect(escolherAviso({ ...celular, desenhista })?.titulo).toBe('Feito para jogar no computador');
    }
  });

  it.each(PELO_PROCESSADOR)('avisa quando quem desenha é %s', desenhista => {
    expect(escolherAviso({ ...computador, desenhista })?.titulo).toBe('Sem aceleração gráfica');
  });

  it('quieto não avisa nada', () => {
    expect(escolherAviso({ ...celular, quieto: true })).toBeNull();
    expect(escolherAviso({ ...computador, desenhista: PELO_PROCESSADOR[0]!, quieto: true })).toBeNull();
  });

  it('ensina o caminho do navegador em uso', () => {
    expect(comoLigarAceleracao(CHROME)).toContain('Configurações > Sistema');
    expect(comoLigarAceleracao(EDGE)).toContain('Configurações > Sistema');
    expect(comoLigarAceleracao(FIREFOX)).toContain('Configurações > Geral > Desempenho');
    expect(comoLigarAceleracao(SAFARI)).not.toContain('>');
    // O Chrome do Android não tem o menu do computador.
    expect(comoLigarAceleracao(ANDROID)).not.toContain('>');
  });
});
