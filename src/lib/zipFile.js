// Lê CBZ/ZIP direto do arquivo guardado no aparelho: primeiro só o índice, que fica no fim,
// e depois uma página por vez. O arquivo inteiro nunca vai para a memória, senão uma HQ de
// 500 MB derruba o app no celular.
import { inflateSync } from 'fflate';

const bytes = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const bad = (why) => new Error(`Arquivo CBZ danificado ou incompleto (${why}).`);
const u64 = (v, at) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;

// [{ name, method, packed, size, at }], na ordem do índice
export async function zipEntries(blob) {
  const tailAt = Math.max(0, blob.size - 65_557); // fim do índice + maior comentário possível
  const tail = await bytes(blob, tailAt, blob.size);
  const t = view(tail);
  let e = tail.length - 22;
  while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad('sem índice');
  let count = t.getUint16(e + 10, true), dirSize = t.getUint32(e + 12, true), dirAt = t.getUint32(e + 16, true);
  if (e >= 20 && t.getUint32(e - 20, true) === 0x07064b50) { // ZIP64
    const at = u64(t, e - 12);
    const z = view(await bytes(blob, at, at + 56));
    if (z.byteLength < 56 || z.getUint32(0, true) !== 0x06064b50) throw bad('índice ZIP64 inválido');
    count = u64(z, 32); dirSize = u64(z, 40); dirAt = u64(z, 48);
  }
  const dir = await bytes(blob, dirAt, dirAt + dirSize);
  const d = view(dir);
  const out = [];
  for (let p = 0, n = 0; n < count; n++) {
    if (p + 46 > dir.length || d.getUint32(p, true) !== 0x02014b50) throw bad('índice incompleto');
    const flags = d.getUint16(p + 8, true);
    const nameLen = d.getUint16(p + 28, true), extraLen = d.getUint16(p + 30, true);
    const nameAt = p + 46, extraEnd = nameAt + nameLen + extraLen;
    let packed = d.getUint32(p + 20, true), size = d.getUint32(p + 24, true), at = d.getUint32(p + 42, true);
    // valores que não cabem em 32 bits ficam no campo extra 1, só os que estouraram e nesta ordem
    for (let x = nameAt + nameLen; x + 4 <= extraEnd; x += 4 + d.getUint16(x + 2, true)) {
      if (d.getUint16(x, true) !== 1) continue;
      let q = x + 4;
      if (size === 0xffffffff) { size = u64(d, q); q += 8; }
      if (packed === 0xffffffff) { packed = u64(d, q); q += 8; }
      if (at === 0xffffffff) at = u64(d, q);
    }
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'latin1').decode(dir.subarray(nameAt, nameAt + nameLen));
    out.push({ name, method: d.getUint16(p + 10, true), locked: !!(flags & 1), packed, size, at });
    p = extraEnd + d.getUint16(p + 32, true);
  }
  return out;
}

export const canRead = (e) => !e.locked && (e.method === 0 || e.method === 8);

export async function zipEntryBlob(blob, e, type) {
  const head = await bytes(blob, e.at, e.at + 30);
  if (head.length < 30 || view(head).getUint32(0, true) !== 0x04034b50) throw bad('página fora do lugar');
  const from = e.at + 30 + view(head).getUint16(26, true) + view(head).getUint16(28, true);
  // sem compressão: é só um pedaço do arquivo, nada passa pela memória
  if (e.method === 0) return blob.slice(from, from + e.packed, type);
  return new Blob([inflateSync(await bytes(blob, from, from + e.packed), { out: new Uint8Array(e.size) })], { type });
}
