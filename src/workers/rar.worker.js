// Abre um CBR fora da tela e entrega as páginas pedidas, uma por vez. Ver src/lib/rarFile.js.
import unrarFactory from 'node-unrar-js/esm/js/unrar.js';
import { createRarReader, buffered } from '../lib/rarFile.js';

let rar = null, solid = false;
let waiting = []; // [{ id, at, type }]
let running = false;
const breathe = () => new Promise((r) => setTimeout(r)); // deixa chegar os pedidos novos

self.onmessage = async ({ data }) => {
  if (data.file) return start(data);
  waiting.push(data);
  if (running) return;
  running = true;
  await breathe();
  while (waiting.length) await serve();
  running = false;
};

async function start({ file, wasm }) {
  try {
    const unrar = await unrarFactory({ locateFile: () => wasm });
    const sync = new FileReaderSync();
    rar = createRarReader(unrar, buffered(file.size, (a, b) => new Uint8Array(sync.readAsArrayBuffer(file.slice(a, b)))));
    const list = rar.list();
    solid = list.solid;
    self.postMessage({ files: list.files });
  } catch (e) { self.postMessage({ failed: e.message || String(e), locked: !!e.locked }); }
}

// Em arquivo sólido voltar atrás recomeça do zero, então atende todos numa passada só, na ordem do arquivo
function pick() {
  if (!solid) return waiting[0];
  const byPlace = [...waiting].sort((a, b) => a.at - b.at);
  return byPlace.find((w) => w.at >= rar.cursor) || byPlace[0];
}

async function serve() {
  let job = pick();
  try {
    let t = Date.now();
    while (solid && rar.cursor < job.at) {
      rar.skip();
      if (Date.now() - t > 60) { await breathe(); t = Date.now(); job = pick(); }
    }
    const blob = new Blob(rar.extract(job.at), { type: job.type });
    self.postMessage({ id: job.id, blob });
  } catch (e) { self.postMessage({ id: job.id, error: e.message || String(e) }); }
  waiting = waiting.filter((w) => w !== job);
  await breathe();
}
