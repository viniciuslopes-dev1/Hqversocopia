// Lê CBR/RAR uma página por vez, com o descompactador oficial do RAR em WebAssembly.
// Ele pede ao "source" só os pedaços do arquivo de que precisa.
//
// unrar:  módulo de node-unrar-js já iniciado (um por arquivo aberto)
// source: { size, read(pos, len) -> Uint8Array }, síncrono
const NAME = 'hq.rar';
const END = 10;
const LOCKED = new Set([22, 24]);

function fail(code) {
  if (LOCKED.has(code)) return Object.assign(new Error('Este arquivo tem senha, por isso não dá para abrir.'), { locked: true });
  if (code === 11) return new Error('Faltou memória para abrir esta HQ neste aparelho.');
  return new Error(`Arquivo RAR danificado ou incompleto (erro ${code}).`);
}

export function createRarReader(unrar, source) {
  let pos = 0;
  let parts = null; // pedaços da página que está saindo
  // O arquivo é o 1 e a página que sai é a 2: o unrar só usa um de cada por vez
  unrar.extractor = {
    open(name) { if (name !== NAME) return 0; pos = 0; return 1; },
    create() { parts = []; return 2; },
    close() {},
    read(fd, buf, size) {
      const data = source.read(pos, Math.min(size, source.size - pos));
      unrar.HEAPU8.set(data, buf);
      pos += data.length;
      return data.length;
    },
    write(fd, buf, size) { parts?.push(unrar.HEAPU8.slice(buf, buf + size)); return true; },
    tell: () => pos,
    seek(fd, to, method) {
      const p = method === 'SET' ? to : method === 'CUR' ? pos + to : source.size - Math.abs(to);
      if (p < 0 || p > source.size) return false;
      pos = p;
      return true;
    },
  };

  let archive = null, cursor = 0;
  function close() { archive?.delete(); archive = null; }
  function open(listOnly) {
    close();
    archive = new unrar.RarArchive();
    cursor = 0;
    const h = archive.open(NAME, '', listOnly);
    if (h.state.errCode) { close(); throw fail(h.state.errCode); }
    return h.flags;
  }
  // passa para o próximo item; null no fim do arquivo
  function step(skip) {
    const h = archive.getFileHeader();
    if (h.state.errCode === END) return null;
    const code = h.state.errCode || archive.readFile(skip).errCode;
    if (code) { close(); throw fail(code); }
    cursor++;
    return h;
  }

  return {
    // solid: as páginas foram compactadas em sequência, então chegar a uma exige passar pelas anteriores
    list() {
      const flags = open(true);
      const files = [];
      for (let h; (h = step(true));) if (!(h.flags & 0x20)) files.push({ name: h.name.replaceAll('\\', '/'), at: cursor - 1 });
      close();
      return { solid: !!(flags & 8), files };
    },
    get cursor() { return archive ? cursor : 0; },
    skip() { if (!archive) open(false); if (!step(true)) throw fail(12); },
    // pedaços (Uint8Array) do item na posição "at"
    extract(at) {
      if (!archive || cursor > at) open(false);
      while (cursor < at) if (!step(true)) throw fail(12);
      parts = [];
      const h = step(false);
      const out = parts;
      parts = null;
      if (!h) throw fail(12);
      return out;
    },
    close,
  };
}

// Lê o arquivo em blocos que crescem enquanto a leitura é seguida: ao pular de cabeçalho em
// cabeçalho traz pouco, ao descompactar uma página faz poucas viagens ao armazenamento.
export function buffered(size, readRange, min = 16 * 1024, max = 1024 * 1024) {
  let start = 0, buf = new Uint8Array(0), step = min;
  return {
    size,
    read(pos, len) {
      if (pos >= start && pos + len <= start + buf.length) return buf.subarray(pos - start, pos - start + len);
      const inside = pos >= start && pos <= start + buf.length && buf.length > 0;
      step = inside ? Math.min(max, step * 4) : min;
      start = pos;
      buf = readRange(pos, Math.min(size, pos + Math.max(len, step)));
      return buf.subarray(0, len);
    },
  };
}
