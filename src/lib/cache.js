// Guarda as HQs baixadas no próprio iPhone (IndexedDB) para abrir rápido e ler offline.
import { NS } from './appId.js';
import { createStore, get, getMany, set, setMany, del, delMany, keys, clear } from 'idb-keyval';

const files = createStore(NS + '-files', 'files');
const misc = createStore(NS + '-misc', 'misc');

// Arquivo baixado fica em blocos, aqui, e "files" guarda só { blocks: quantos }. Assim não é preciso
// copiar tudo no fim, o que pediria o dobro do espaço. HQ enviada do aparelho é guardada inteira.
const blocks = createStore(NS + '-partes', 'partes');
const names = (id, n) => Array.from({ length: n }, (_, i) => `${id}/${i}`);

export const partsOf = (id) => ({
  async load() {
    const meta = await get(id, blocks);
    if (!meta) return { blocks: [], size: 0 };
    const list = await getMany(names(id, meta.n), blocks);
    if (list.every(Boolean)) return { blocks: list, size: meta.size };
    await dropParts(id);
    return { blocks: [], size: 0 };
  },
  // devolve a cópia guardada, que é lida do armazenamento: a da memória pode sair
  async add(blob, size) {
    const n = (await get(id, blocks))?.n || 0;
    await setMany([[`${id}/${n}`, blob], [id, { n: n + 1, size, at: Date.now() }]], blocks);
    return (await get(`${id}/${n}`, blocks)) || blob;
  },
  clear: () => dropParts(id),
});
export async function dropParts(id) {
  const meta = await get(id, blocks);
  if (meta) await delMany([id, ...names(id, meta.n)], blocks);
}
// downloads largados no meio há dias só ocupam espaço
export async function dropOldParts(keepIds, days = 3) {
  const done = new Set([...(await keys(files)), ...keepIds]);
  for (const id of (await keys(blocks)).filter((k) => !k.includes('/') && !done.has(k))) {
    if ((await get(id, blocks))?.at < Date.now() - days * 864e5) await dropParts(id);
  }
}

export async function getCachedFile(id) {
  const file = await get(id, files);
  if (!file || file instanceof Blob) return file;
  const { blocks: list } = await partsOf(id).load();
  if (list.length === file.blocks) return new Blob(list);
  await del(id, files);
  return undefined;
}
const savedHooks = new Set(), clearHooks = new Set();
export const onFileSaved = (f) => { savedHooks.add(f); };
export const onClear = (f) => { clearHooks.add(f); };
// falha (aparelho cheio, por exemplo) chega a quem chamou: não dizer que baixou sem ter guardado
export const setCachedFile = (id, blob) => set(id, blob, files).then(() => savedHooks.forEach((f) => f(id)));
// os blocos já estão no aparelho: daqui em diante a HQ conta como baixada
export async function finishParts(id) {
  await set(id, { blocks: (await get(id, blocks)).n }, files);
  savedHooks.forEach((f) => f(id));
}
export const removeCachedFile = async (id) => { await del(id, files); await dropParts(id); };
export const cachedIds = () => keys(files);
export const clearFileCache = () => Promise.all([clear(files), clear(blocks)]);

// Capas: o service worker guarda as que aparecem na tela (vite.config.js usa o mesmo nome)
const COVERS = NS + '-capas';
const COVER_MATCH = { ignoreSearch: true }; // o link assinado muda, a capa não
export async function keepCover(url) {
  if (!url || !globalThis.caches) return;
  const c = await caches.open(COVERS);
  if (await c.match(url, COVER_MATCH)) return;
  const res = await fetch(url);
  if (res.ok) await c.put(url, res);
}

export const clearAllCaches = () => {
  clearHooks.forEach((f) => f());
  return Promise.all([clearFileCache(), clear(misc), globalThis.caches?.delete(COVERS)]);
};

export const getMisc = (k) => get(k, misc);
export const setMisc = (k, v) => set(k, v, misc).catch(() => {});
export const removeMisc = (k) => del(k, misc);

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  return navigator.storage.estimate();
}
