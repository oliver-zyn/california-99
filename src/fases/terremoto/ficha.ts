import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'terremoto', nome: 'EARTHQUAKE', ordem: 10, personagem: 'milo',
  controles: {
    'a pé': [
      ['mover', 'CORRER E DESVIAR'],
      ['pular', 'SALTAR'],
      ['acao', 'ROLAR'],
      ['especial', 'DISPARAR'],
    ],
  },
} satisfies FichaFase;
