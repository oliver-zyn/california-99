import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'exemplo', nome: 'EXAMPLE', ordem: 99, personagem: 'milo', oculta: true,
  controles: {
    'a pé': [
      ['mover', 'CORRER'],
    ],
  },
} satisfies FichaFase;
