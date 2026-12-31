import './promiseCompat.js';
// Abre arquivos de HQ (CBZ/ZIP, CBR/RAR, CB7/7z, CBT/TAR e PDF) e entrega as páginas como imagens.
import { naturalCompare } from './natural.js';
import { canRead, zipEntries, zipEntryBlob } from './zipFile.js';
import { pdfRenderWidth, pageContent } from './pdfScale.js';
import openjpegUrl from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import jbig2Url from 'pdfjs-dist/wasm/jbig2.wasm?url';
import unrarUrl from 'node-unrar-js/esm/js/unrar.wasm?url';

const IMAGE_RE = /\.(jpe?g|png|gif|webp|avif|bmp|jxl)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', jxl: 'image/jxl' };
const mimeOf = (name) => MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream';
const isPageName = (p) => IMAGE_RE.test(p) && !/(^|\/)(__MACOSX|\.)/.test(p);

export const SUPPORTED_EXT = ['cbz', 'cbr', 'cb7', 'cbt', 'pdf', 'zip', 'rar', '7z', 'tar'];
export const ACCEPT = SUPPORTED_EXT.map((e) => '.' + e).join(',');

// Descobre o formato real pelos primeiros bytes (muito .cbr é zip e vice-versa)
export async function sniffFormat(blob, fileName = '') {
  const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const str = (a, b) => String.fromCharCode(...head.slice(a, b));
  if (head[0] === 0x50 && head[1] === 0x4b) return 'cbz';
  if (str(0, 4) === 'Rar!') return 'cbr';
  if (head[0] === 0x37 && head[1] === 0x7a && head[2] === 0xbc && head[3] === 0xaf) return 'cb7';
  if (str(0, 5) === '%PDF-' || str(0, 1024).includes('%PDF-')) return 'pdf';
  if (head.length >= 262 && str(257, 262) === 'ustar') return 'cbt';
  const ext = fileName.split('.').pop().toLowerCase();
  const map = { zip: 'cbz', rar: 'cbr', '7z': 'cb7', tar: 'cbt' };
  return map[ext] || (SUPPORTED_EXT.includes(ext) ? ext : null);
}

// ---------------- ZIP ----------------
async function openZip(blob) {
  const pages = (await zipEntries(blob)).filter((e) => isPageName(e.name)).sort((a, b) => naturalCompare(a.name, b.name));
  if (!pages.every(canRead)) throw new Error('Este CBZ usa senha ou uma compressão que o leitor não abre.');
  return {
    pageCount: pages.length,
    getPageBlob: (i) => zipEntryBlob(blob, pages[i], mimeOf(pages[i].name)),
    close() {},
  };
}

// ---------------- RAR (unrar em WebAssembly, uma página por vez) ----------------
const RECENT = 12; // páginas já abertas que ficam à mão: a mesma serve à tela e à busca de balões

async function openRar(blob) {
  const worker = new Worker(new URL('../workers/rar.worker.js', import.meta.url), { type: 'module' });
  const jobs = new Map();
  let seq = 0, dead = null;
  const files = await new Promise((resolve, reject) => {
    const die = (message, locked = false) => {
      dead = Object.assign(new Error(message), { locked });
      worker.terminate();
      reject(dead);
      for (const j of jobs.values()) j.reject(dead);
      jobs.clear();
    };
    worker.onerror = () => die('Não consegui abrir este CBR.');
    worker.onmessage = ({ data }) => {
      if (data.failed) return die(data.failed, data.locked);
      if (data.files) return resolve(data.files);
      const job = jobs.get(data.id);
      jobs.delete(data.id);
      data.error ? job?.reject(new Error(data.error)) : job?.resolve(data.blob);
    };
    worker.postMessage({ file: blob, wasm: new URL(unrarUrl, location.href).href });
  });
  const pages = files.filter((f) => isPageName(f.name)).sort((a, b) => naturalCompare(a.name, b.name));
  const recent = new Map();
  return {
    pageCount: pages.length,
    getPageBlob(i) {
      if (dead) return Promise.reject(dead);
      let p = recent.get(i);
      recent.delete(i);
      if (!p) {
        p = new Promise((resolve, reject) => {
          jobs.set(++seq, { resolve, reject });
          worker.postMessage({ id: seq, at: pages[i].at, type: mimeOf(pages[i].name) });
        });
        p.catch(() => { if (recent.get(i) === p) recent.delete(i); });
      }
      recent.set(i, p); // o mais novo fica no fim
      if (recent.size > RECENT) recent.delete(recent.keys().next().value);
      return p;
    },
    close() {
      dead ??= new Error('A HQ foi fechada.');
      worker.terminate();
      for (const j of jobs.values()) j.reject(dead);
      jobs.clear();
      recent.clear();
    },
  };
}

// ---------------- 7z / TAR e ZIPs raros (libarchive.js em WebAssembly) ----------------
// Carrega o arquivo inteiro na memória: não use para CBZ e CBR comuns.
let archiveMod = null;
async function loadArchive() {
  if (!archiveMod) {
    archiveMod = await import('libarchive.js');
    const workerUrl = new URL('libarchive/worker-bundle.js', document.baseURI).href;
    archiveMod.Archive.init({ workerUrl });
  }
  return archiveMod.Archive;
}

async function openLibarchive(blob) {
  const Archive = await loadArchive();
  const file = blob instanceof File ? blob : new File([blob], 'comic');
  const archive = await Archive.open(file);
  const list = (await archive.getFilesArray())
    .map((e) => ({ full: (e.path || '') + e.file.name, entry: e }))
    .filter((e) => isPageName(e.full))
    .sort((a, b) => naturalCompare(a.full, b.full));
  const index = new Map(list.map((e, i) => [e.full, i]));
  const waiters = list.map(() => {
    const w = { done: false };
    w.p = new Promise((a, b) => { w.res = (v) => { w.done = true; a(v); }; w.rej = b; });
    w.p.catch(() => {});
    return w;
  });
  const find = (ev) => {
    const name = ev.file?.name || '';
    const p = ev.path || '';
    // conforme a versão, "path" já traz o nome do arquivo ou só a pasta
    return index.get(p) ?? index.get(p + name) ?? index.get(p.endsWith(name) ? p : p + '/' + name);
  };

  // Extrai tudo em segundo plano (num 7z é muito mais rápido assim do que arquivo por arquivo)
  archive.extractFiles((ev) => {
    const i = find(ev);
    if (i !== undefined) waiters[i].res(ev.file);
  }).then((tree) => {
    // o aviso de cada arquivo pode chegar depois do fim; usa a árvore devolvida
    const walk = (node, prefix) => {
      for (const [k, v] of Object.entries(node || {})) {
        if (v instanceof Blob) {
          const i = index.get(prefix + k);
          if (i !== undefined && !waiters[i].done) waiters[i].res(v);
        } else if (v && typeof v === 'object') walk(v, prefix + k + '/');
      }
    };
    walk(tree, '');
    setTimeout(() => waiters.forEach((w) => !w.done && w.rej(new Error('Página não encontrada no arquivo'))), 3000);
  }).catch((err) => waiters.forEach((w) => !w.done && w.rej(err)));

  return {
    pageCount: list.length,
    async getPageBlob(i) {
      const f = await waiters[i].p;
      return new Blob([f], { type: mimeOf(list[i].full) });
    },
    close() { archive.close?.(); },
  };
}

// ---------------- PDF (pdf.js) ----------------
// Decodificadores de imagem que o pdf.js não traz embutidos. Sem eles, páginas em
// JPEG 2000 (openjpeg) e em preto e branco JBIG2 ou fax (jbig2) saem em branco.
const PDF_WASM = { 'openjpeg.wasm': openjpegUrl, 'jbig2.wasm': jbig2Url };
class PdfData {
  async fetch({ filename }) {
    if (!PDF_WASM[filename]) throw new Error('Arquivo do pdf.js não incluído: ' + filename);
    const res = await fetch(PDF_WASM[filename]);
    if (!res.ok) throw new Error(`Falha ao baixar ${filename}: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

let pdfjs = null;
async function loadPdf() {
  if (!pdfjs) {
    const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    lib.GlobalWorkerOptions.workerSrc = (await import('./pdfWorker.js?worker&url')).default;
    pdfjs = lib;
  }
  return pdfjs;
}

// PDF grande: o pdf.js pede só os trechos de que precisa, em vez de receber o arquivo inteiro
const BIG_PDF = 32 * 1024 * 1024;
function pdfRange(lib, blob, onFail) {
  const range = new lib.PDFDataRangeTransport(blob.size, null);
  range.requestDataRange = (begin, end) => {
    blob.slice(begin, end).arrayBuffer().then((b) => range.onDataRange(begin, new Uint8Array(b))).catch(onFail);
  };
  return range;
}

async function openPdf(blob) {
  const lib = await loadPdf();
  const source = blob.size > BIG_PDF
    ? { range: pdfRange(lib, blob, () => task.destroy()), rangeChunkSize: 512 * 1024, disableAutoFetch: true, disableStream: true }
    : { data: new Uint8Array(await blob.arrayBuffer()) };
  const task = lib.getDocument({ ...source, BinaryDataFactory: PdfData });
  const doc = await task.promise;
  const screenW = Math.min(2200, Math.round(Math.max(window.screen.width, window.screen.height) * Math.min(window.devicePixelRatio || 1, 2)));
  let chain = Promise.resolve(); // pdf.js renderiza melhor uma página por vez
  return {
    pageCount: doc.numPages,
    getPageBlob(i) {
      const job = chain.then(async () => {
        const page = await doc.getPage(i + 1);
        const v1 = page.getViewport({ scale: 1 });
        const content = await page.getOperatorList().then((ops) => pageContent(ops, lib.OPS)).catch(() => ({ image: null }));
        const width = pdfRenderWidth({ pageW: v1.width, pageH: v1.height, screenW, ...content });
        const viewport = page.getViewport({ scale: width / v1.width });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        page.cleanup();
        const out = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
        canvas.width = canvas.height = 0;
        return out;
      });
      chain = job.catch(() => {});
      return job;
    },
    close() { (task.destroy ? task.destroy() : doc.destroy?.())?.catch?.(() => {}); },
  };
}

// ---------------- API única ----------------
const SMALL = 100 * 1024 * 1024; // até aqui dá para ter o arquivo inteiro na memória

async function openInner(blob, format) {
  const fmt = format || (await sniffFormat(blob, blob.name));
  const real = await sniffFormat(blob, blob.name);
  const use = real || fmt;
  let book;
  if (use === 'pdf') book = await openPdf(blob);
  else if (use === 'cbz') {
    try { book = await openZip(blob); } catch (e) {
      if (blob.size > SMALL) throw e;
      book = await openLibarchive(blob);
    }
  } else if (use === 'cbr') {
    try { book = await openRar(blob); } catch (e) {
      // RAR dos anos 90 às vezes só abre no libarchive; num arquivo grande ele derrubaria o app
      if (e.locked || blob.size > SMALL) throw e;
      book = await openLibarchive(blob).catch(() => { throw e; });
    }
  }
  else book = await openLibarchive(blob);
  if (!book.pageCount) throw new Error('Nenhuma página de imagem encontrada neste arquivo.');
  return { book, use };
}

// reload() -> Blob: busca de novo o arquivo guardado. O iPhone às vezes invalida um arquivo
// aberto depois de um tempo em segundo plano, e aí nenhuma página abre mais.
export async function openBook(blob, format, { reload } = {}) {
  let { book, use } = await openInner(blob, format);
  let closed = false, reopening = null, reopenedAt = -Infinity;
  async function reopen() {
    const next = (await openInner(await reload(), format)).book;
    if (closed || next.pageCount !== book.pageCount) return next.close();
    const old = book;
    book = next;
    old.close();
  }

  // cache de object URLs das páginas
  const urls = new Map();
  const pending = new Map();
  return {
    format: use,
    pageCount: book.pageCount,
    getPageBlob: (i) => book.getPageBlob(i),
    getPageUrl(i) {
      if (i < 0 || i >= book.pageCount) return Promise.resolve(null);
      if (urls.has(i)) return Promise.resolve(urls.get(i));
      if (pending.has(i)) return pending.get(i);
      const p = book.getPageBlob(i).then((b) => {
        const u = URL.createObjectURL(b);
        urls.set(i, u);
        return u;
      }).finally(() => { if (pending.get(i) === p) pending.delete(i); });
      pending.set(i, p);
      return p;
    },
    // a página não abriu: reabre o arquivo e tenta mais uma vez
    async recover(i) {
      if (urls.has(i)) { URL.revokeObjectURL(urls.get(i)); urls.delete(i); }
      if (reload && performance.now() - reopenedAt > 3000) {
        reopenedAt = performance.now();
        reopening = reopen().catch(() => {});
      }
      await reopening;
      return this.getPageUrl(i);
    },
    // libera páginas distantes para economizar memória no iPhone
    trim(center, keep = 6) {
      for (const [i, u] of urls) {
        if (Math.abs(i - center) > keep) { URL.revokeObjectURL(u); urls.delete(i); }
      }
    },
    close() {
      closed = true;
      for (const u of urls.values()) URL.revokeObjectURL(u);
      urls.clear();
      book.close();
    },
  };
}

// Gera a capa (JPEG pequeno) a partir da primeira página
export async function makeCover(book, maxW = 480) {
  const blob = await book.getPageBlob(0);
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxW / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  // tira vertical (webtoon): só o topo, para a capa caber no limite de 512 KB
  canvas.height = Math.min(maxW * 2, Math.round(bmp.height * scale));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, Math.round(bmp.height * scale));
  bmp.close?.();
  return new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
}
