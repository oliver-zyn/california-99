import { ShaderChunk } from 'three';

/**
 * A sombra do three.js sorteia o giro das amostras em cada ponto da tela. Na pele, onde a luz passa
 * devagar para a sombra, o sorteio aparece como uma trama de pontinhos. Aqui a passagem é sempre a mesma:
 * média de 5 × 5 pixels do mapa com pesos de tenda, em 9 leituras (a placa junta 4 pixels em cada uma).
 */
const LISA = /* glsl */ `
				vec2 naGrade = shadowCoord.xy * shadowMapSize + 0.5;
				vec2 resto = fract( naGrade );
				vec2 canto = ( floor( naGrade ) - 0.5 ) / shadowMapSize;
				vec3 pesoU = vec3( 4.0 - 3.0 * resto.x, 7.0, 1.0 + 3.0 * resto.x );
				vec3 pesoV = vec3( 4.0 - 3.0 * resto.y, 7.0, 1.0 + 3.0 * resto.y );
				vec3 emU = ( vec3( 3.0 - 2.0 * resto.x, 3.0 + resto.x, resto.x ) / pesoU + vec3( - 2.0, 0.0, 2.0 ) ) / shadowMapSize.x;
				vec3 emV = ( vec3( 3.0 - 2.0 * resto.y, 3.0 + resto.y, resto.y ) / pesoV + vec3( - 2.0, 0.0, 2.0 ) ) / shadowMapSize.y;
				#define LER( i, j ) pesoU[ i ] * pesoV[ j ] * texture( shadowMap, vec3( canto + vec2( emU[ i ], emV[ j ] ), shadowCoord.z ) )
				shadow = (
					LER( 0, 0 ) + LER( 1, 0 ) + LER( 2, 0 ) +
					LER( 0, 1 ) + LER( 1, 1 ) + LER( 2, 1 ) +
					LER( 0, 2 ) + LER( 1, 2 ) + LER( 2, 2 )
				) / 144.0;
				#undef LER
`;

const COMECO = 'vec2 texelSize = vec2( 1.0 ) / shadowMapSize;';
const FIM = ') * 0.2;';

/** O trecho de sombra do three.js com a passagem lisa. `null` se ele mudou e não dá para trocar. */
export function comSombraLisa(trecho: string): string | null {
  const de = trecho.indexOf(COMECO);
  const ate = trecho.indexOf(FIM, de);
  if (de < 0 || ate < 0) return null;
  return trecho.slice(0, de) + LISA + trecho.slice(ate + FIM.length);
}

const lisa = comSombraLisa(ShaderChunk.shadowmap_pars_fragment);
if (lisa) ShaderChunk.shadowmap_pars_fragment = lisa;
