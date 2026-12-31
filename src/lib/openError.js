// Troca erros técnicos (em inglês, do navegador ou do pdf.js) por uma frase que ajuda quem está lendo.
export function openError(e) {
  const name = e?.name || '', message = e?.message || '';
  if (e?.offline || e?.fromServer) return message;
  if (/failed to fetch|load failed|networkerror|network error|incompleto/i.test(message) || name === 'NetworkError') return 'A conexão caiu. O que já baixou está guardado: tente de novo para continuar.';
  if (name === 'QuotaExceededError') return 'O aparelho está sem espaço. Apague algumas HQs baixadas e tente de novo.';
  if (name === 'PasswordException') return 'Este arquivo tem senha, por isso não dá para abrir.';
  if (name === 'InvalidPDFException') return 'Este PDF está danificado ou incompleto.';
  return name === 'Error' && message ? message : 'Não consegui abrir esta HQ. Tente de novo.';
}
export const isLocked = (e) => !!e?.locked || e?.name === 'PasswordException';
