// Acesso às HQs no Supabase (tabela comics + bucket comics)
import { sb, BUCKET } from './supabase.js';
import { openBook, makeCover, sniffFormat } from './formats.js';
import { parseFileName } from './meta.js';
import { setCachedFile, removeCachedFile, getCachedFile } from './cache.js';

// ---------- Cloudflare R2 (arquivos grandes), via Edge Function "r2" ----------
async function r2(action, body) {
  const { data, error } = await sb().functions.invoke('r2', { body: { action, ...body } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  return data;
}
const r2Sign = (action, keys) => r2(action, { keys });
function putWithProgress(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Falha no envio ao R2 (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Falha de rede no envio ao R2 (verifique o CORS do bucket)'));
    xhr.send(blob);
  });
}

// Progresso é por usuário (tabela comic_progress); a estante pode ser compartilhada.
const PROGRESS = ['current_page', 'finished', 'favorite', 'last_read_at'];
let myId = null;
export async function myUserId() {
  if (myId) return myId;
  const { data } = await sb().auth.getSession();
  myId = data.session?.user?.id || null;
  return myId;
}
export const isOwner = (comic, uid) => !comic.user_id || comic.user_id === uid;

function merge(comic, prog) {
  const base = { ...comic, current_page: 0, finished: false, favorite: false, last_read_at: null };
  return prog ? { ...base, ...Object.fromEntries(PROGRESS.map((k) => [k, prog[k]])) } : base;
}

async function fetchAll(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

export async function listComics() {
  const uid = await myUserId();
  const [comics, progress] = await Promise.all([
    fetchAll(() => sb().from('comics').select('*').order('created_at', { ascending: false })),
    fetchAll(() => sb().from('comic_progress').select('*').eq('user_id', uid)).catch(() => []),
  ]);
  const byId = new Map(progress.map((p) => [p.comic_id, p]));
  return comics.map((c) => merge(c, byId.get(c.id)));
}

export async function getComic(id) {
  if (!navigator.onLine) throw new Error('Sem internet');
  const uid = await myUserId();
  const signal = AbortSignal.timeout(8000);
  const [{ data, error }, prog] = await Promise.all([
    sb().from('comics').select('*').eq('id', id).abortSignal(signal).single(),
    sb().from('comic_progress').select('*').eq('user_id', uid).eq('comic_id', id).abortSignal(signal).maybeSingle(),
  ]);
  if (error) throw error;
  return merge(data, prog.data);
}

// Atualiza a HQ: campos de progresso vão para comic_progress (do usuário atual),
// o resto (título, série, etc.) para comics (só o dono consegue).
export async function updateComic(id, patch, current) {
  const prog = {}, meta = {};
  for (const [k, v] of Object.entries(patch)) (PROGRESS.includes(k) ? prog : meta)[k] = v;
  let row = current || null;
  if (Object.keys(meta).length) {
    const { data, error } = await sb().from('comics').update(meta).eq('id', id).select().single();
    if (error) throw error;
    row = { ...(row || {}), ...data };
  }
  let p = null;
  if (Object.keys(prog).length) {
    const { data, error } = await sb().from('comic_progress')
      .upsert({ comic_id: id, user_id: await myUserId(), ...prog }, { onConflict: 'user_id,comic_id' })
      .select().single();
    if (error) throw error;
    p = data;
  }
  if (!row) row = await getComic(id);
  return p ? { ...row, ...Object.fromEntries(PROGRESS.map((k) => [k, p[k]])) } : row;
}

export async function deleteComic(comic) {
  if (comic.storage === 'r2') {
    await r2Sign('delete', [comic.file_path]); // apaga também a capa e a linha em comics
  } else {
    const parts = Array.from({ length: comic.file_parts || 1 }, (_, i) => partPath(comic.file_path, i));
    const paths = [...parts, comic.cover_path].filter(Boolean);
    if (paths.length) await sb().storage.from(BUCKET).remove(paths);
  }
  const { error } = await sb().from('comics').delete().eq('id', comic.id);
  if (error) throw error;
  await removeCachedFile(comic.id);
}

// ---------- capas: URLs assinadas guardadas por alguns dias ----------
const COVER_KEY = 'hqcopia.covers';
let coverCache = (() => { try { return JSON.parse(localStorage.getItem(COVER_KEY) || '{}'); } catch { return {}; } })();
const COVER_TTL = 60 * 60 * 24 * 7; // 7 dias

export async function coverUrls(comics) {
  const now = Date.now();
  const missing = comics.filter((c) => c.cover_path && !(coverCache[c.cover_path]?.exp > now + 3600e3)).map((c) => c.cover_path);
  if (missing.length) {
    for (let i = 0; i < missing.length; i += 100) {
      const { data } = await sb().storage.from(BUCKET).createSignedUrls(missing.slice(i, i + 100), COVER_TTL);
      (data || []).forEach((d) => { if (d.signedUrl) coverCache[d.path] = { url: d.signedUrl, exp: now + COVER_TTL * 1000 }; });
    }
    localStorage.setItem(COVER_KEY, JSON.stringify(coverCache));
  }
  const out = {};
  comics.forEach((c) => { if (c.cover_path && coverCache[c.cover_path]) out[c.id] = coverCache[c.cover_path].url; });
  return out;
}

// ---------- download com progresso ----------
// Arquivos grandes ficam em partes: <base>, <base>.part1, <base>.part2…
export const partPath = (base, i) => (i === 0 ? base : `${base}.part${i}`);
export const PART_SIZE = 45 * 1024 * 1024;

export async function downloadComic(comic, onProgress) {
  let data;
  if (comic.storage === 'r2') {
    const r = await r2Sign('get', [comic.file_path]);
    data = r.urls.map((signedUrl) => ({ signedUrl }));
  } else {
    const parts = comic.file_parts || 1;
    const paths = Array.from({ length: parts }, (_, i) => partPath(comic.file_path, i));
    const res = await sb().storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (res.error) throw res.error;
    data = res.data;
  }
  const total = comic.file_size || 0;
  const chunks = [];
  let got = 0;
  for (const d of data) {
    if (!d.signedUrl) throw new Error(d.error || 'Arquivo não encontrado no storage');
    const res = await fetch(d.signedUrl);
    if (!res.ok) throw new Error(`Falha ao baixar (${res.status})`);
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) onProgress?.(Math.min(1, got / total));
    }
  }
  const blob = new Blob(chunks);
  await setCachedFile(comic.id, blob);
  return blob;
}

// ---------- upload ----------
// Envia uma HQ: lê, gera capa, conta páginas, sobe arquivo e capa, cria o registro.
export async function uploadComic(file, onStep) {
  onStep?.({ step: 'Lendo arquivo…', progress: 0 });
  const format = await sniffFormat(file, file.name);
  if (!format) throw new Error('Formato não suportado');
  const book = await openBook(file, format);
  onStep?.({ step: 'Gerando capa…', progress: 0 });
  const cover = await makeCover(book);
  const pageCount = book.pageCount;
  book.close();

  const id = crypto.randomUUID();
  const ext = file.name.split('.').pop().toLowerCase();
  // pessoal: a HQ vai para o R2 da estante pessoal, não para o do app à venda
  const { url, contentType, filePath } = await r2('put', { comicId: id, ext: SAFE_EXT.has(ext) ? ext : format, size: file.size, pessoal: true });
  const coverPath = filePath.replace(/[^/]+$/, 'cover.jpg');
  try {
    await putWithProgress(url, file, contentType, (p) => onStep?.({ step: 'Enviando…', progress: p }));
    onStep?.({ step: 'Salvando…', progress: 1 });
    await r2('confirm', { comicId: id });
    const up = await sb().storage.from(BUCKET).upload(coverPath, cover, { contentType: 'image/jpeg', upsert: true });
    if (up.error) throw up.error;

    const meta = parseFileName(file.name);
    const { data, error } = await sb().from('comics').insert({
      id, title: meta.title, series: meta.series, issue: meta.issue, year: meta.year,
      format, storage: 'r2', file_path: filePath, cover_path: coverPath, file_size: file.size, page_count: pageCount,
    }).select().single();
    if (error) throw error;
    await setCachedFile(id, file);
    onStep?.({ step: 'Pronto', progress: 1 });
    return data;
  } catch (e) {
    // se a HQ entrou na estante e só a resposta se perdeu, o servidor avisa e nada é apagado
    const undo = await r2('cancel', { comicId: id }).catch(() => null);
    if (undo?.kept) return getComic(id);
    throw e;
  }
}
const SAFE_EXT = new Set(['cbz', 'cbr', 'cb7', 'cbt', 'pdf', 'zip', 'rar', '7z', 'tar']);
