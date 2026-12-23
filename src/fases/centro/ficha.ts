import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'centro', nome: 'EARTH CORE', ordem: 11, personagem: 'ray',
  controles: {
    queda: [
      ['mover', 'DESVIAR'],
      ['pular', 'FREAR'],
      ['especial', 'MERGULHAR'],
    ],
  },
} satisfies FichaFase;
