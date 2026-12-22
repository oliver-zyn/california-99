/** `PORTA` separa quem testa ao mesmo tempo no mesmo computador. */
export const PORTA = Number(process.env['PORTA'] || 3237);
export const ENDERECO = `http://localhost:${PORTA}`;
export const ENDERECO_PUBLICADO = `http://localhost:${PORTA + 1}`;
