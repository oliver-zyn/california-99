import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'carro', nome: 'HIGHWAY', ordem: 7, personagem: 'ray',
  controles: {
    'ao volante': [
      ['lados', 'VIRAR'],
      ['cima', 'ACELERAR'],
      ['baixo', 'FREAR'],
      ['pular', 'FREIO DE MÃO'],
      ['especial', 'TURBO'],
      ['acao', 'VOLTAR PARA A PISTA'],
    ],
  },
} satisfies FichaFase;
