// Páginas abertas do leitor: os endereços das imagens e quais não deram para abrir
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

const near = (o, page, keep) => (Object.keys(o).some((k) => Math.abs(k - page) > keep)
  ? Object.fromEntries(Object.entries(o).filter(([k]) => Math.abs(k - page) <= keep)) : o);
const without = (o, i) => { if (!(i in o)) return o; const n = { ...o }; delete n[i]; return n; };

export function usePages(book) {
  const [urls, setUrls] = useState({});
  const [bad, setBad] = useState({});
  const tried = useRef(new Set()); // já reabriu o arquivo por causa desta página
  const now = useRef(book);
  useLayoutEffect(() => { now.current = book; return () => { now.current = null; }; }, [book]);

  const put = useCallback((b, i, u) => { if (now.current === b && u) setUrls((o) => (o[i] === u ? o : { ...o, [i]: u })); }, []);
  // a imagem falhou: tenta uma vez sozinho; se falhar de novo, avisa na página
  const fail = useCallback((i) => {
    if (now.current !== book) return;
    setUrls((o) => without(o, i));
    if (tried.current.has(i)) { setBad((o) => ({ ...o, [i]: true })); return; }
    tried.current.add(i);
    book.recover(i).then((u) => put(book, i, u)).catch(() => fail(i));
  }, [book, put]);
  const load = useCallback((i) => { if (!tried.current.has(i)) book.getPageUrl(i).then((u) => put(book, i, u)).catch(() => fail(i)); }, [book, put, fail]);
  const ok = useCallback((i) => { tried.current.delete(i); }, []);
  const retry = useCallback((i) => { tried.current.delete(i); setBad((o) => without(o, i)); fail(i); }, [fail]);
  // solta o que ficou longe, senão a HQ inteira se acumula na memória
  const trim = useCallback((page, keep) => {
    book.trim(page, keep);
    setUrls((o) => near(o, page, keep));
    for (const i of tried.current) if (Math.abs(i - page) > keep) tried.current.delete(i);
    setBad((o) => near(o, page, keep));
  }, [book]);
  return { urls, bad, load, fail, ok, retry, trim };
}
