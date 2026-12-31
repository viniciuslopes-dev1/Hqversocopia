// Baixa um arquivo grande em blocos que ficam guardados no aparelho. Se a internet cai ou o
// app fecha, continua do último bloco em vez de começar de novo.
import { offlineError, withTimeout } from './online.js';

const BLOCK = 8 * 1024 * 1024;
const TRIES = 4; // seguidas, sem receber nada
const SILENCE = 60_000; // conexão que caiu sem avisar

// parts: { load() -> {blocks, size}, add(blob, size) -> blob guardado, clear() }
// Devolve { blob, saved, saveError }. saved: todos os blocos estão no aparelho.
export async function fetchResume({ getUrl, parts, onProgress, signal, online = () => true, total = 0,
  fetch = globalThis.fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)), block = BLOCK }) {
  let { blocks, size } = await parts.load().catch(() => ({ blocks: [], size: 0 }));
  let got = blocks.reduce((n, b) => n + b.size, 0);
  let saveError = null, idle = 0;
  const report = () => { const t = size || total; if (t) onProgress?.(Math.min(1, got / t)); };
  const restart = async () => {
    blocks = []; got = 0; size = 0; saveError = null;
    await parts.clear().catch((e) => { saveError = e; });
  };
  let loose = [], looseSize = 0;
  const keep = async () => {
    if (!looseSize) return;
    let b = new Blob(loose);
    loose = []; looseSize = 0;
    // depois de uma falha não guarda mais nada: um bloco faltando no meio estragaria o arquivo
    if (!saveError) try { b = await parts.add(b, size); } catch (e) { saveError = e; }
    blocks.push(b);
  };

  report();
  while (!size || got < size) {
    signal?.throwIfAborted();
    const before = got;
    try {
      const url = await getUrl();
      const res = await fetch(url, { signal, ...(got ? { headers: { Range: `bytes=${got}-` } } : {}) });
      if (got && (res.status === 200 || res.status === 416)) await restart(); // não aceitou continuar
      if (res.status === 416) throw new Error('O servidor recusou continuar o download.');
      if (!res.ok) throw Object.assign(new Error(`O servidor não entregou o arquivo (${res.status}). Tente de novo.`), { fatal: res.status === 404 });
      const length = Number(res.headers.get('content-length')) || 0;
      size = length ? got + length : 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await withTimeout(reader.read(), SILENCE).catch((e) => { reader.cancel().catch(() => {}); throw e; });
        if (done) break;
        loose.push(value);
        looseSize += value.length;
        got += value.length;
        report();
        if (looseSize >= block) await keep();
      }
      await keep();
      if (!size) break; // o servidor não disse o tamanho: vale o que veio
      if (got < size) throw new TypeError('o arquivo chegou incompleto');
    } catch (e) {
      await keep();
      if (signal?.aborted || e.fatal || e.fromServer) throw e;
      if (!online()) throw offlineError('A internet caiu. O que já baixou está guardado.');
      idle = got > before ? 0 : idle + 1;
      if (idle >= TRIES) throw e;
      // nem a continuação responde: pode ser ela o problema, então a última tentativa vai do zero
      if (idle === TRIES - 1 && got) await restart();
      await wait(1000 * (idle + 1));
    }
  }
  return { blob: new Blob(blocks), saved: !saveError, saveError };
}
