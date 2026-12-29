// Este repositório publica a "copia" (uso pessoal do dono). VITE_APP=venda gera o app à venda, que hoje está parado.
// Os dois ficam no mesmo endereço, então cada um guarda o que é seu com nome próprio no aparelho.
export const APP = import.meta.env?.VITE_APP === 'venda' ? 'venda' : 'copia';
export const IS_COPY = APP === 'copia';
export const NS = IS_COPY ? 'hqcopia' : 'gibiteca'; // "gibiteca" é o nome antigo, mantido para não deslogar ninguém
