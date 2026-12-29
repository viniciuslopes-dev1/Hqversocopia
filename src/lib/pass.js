// Pagamento único que libera a leitura (em teste). Quem barra de verdade é o servidor (função r2);
// aqui fica o que a tela precisa saber. Sem resposta, vale a última situação guardada.
import { useSyncExternalStore } from 'react';
import { sb } from './supabase.js';
import { NS } from './appId.js';
import { callFunction } from './library.js';

const KEY = NS + '.passe';
const FREE = { uid: null, locked: false, price: null, pending: null, open: false };
let state = FREE;
const subs = new Set();
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const usePass = () => useSyncExternalStore(subscribe, () => state);

const remember = () => {
  const { uid, locked, price, pending } = state;
  try { if (locked) localStorage.setItem(KEY, JSON.stringify({ uid, locked, price, pending })); else localStorage.removeItem(KEY); } catch { /* sem espaço ou bloqueado */ }
};

export async function loadPass(uid) {
  if (state.uid !== uid) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
    set({ ...FREE, ...(uid && saved?.uid === uid ? saved : {}), uid });
  }
  if (!uid) return;
  const { data, error } = await sb().rpc('my_pass');
  if (state.uid !== uid) return; // a conta mudou no meio
  if (error) { if (error.code === 'PGRST202') { set({ locked: false }); remember(); } return; } // o banco ainda não tem o passe
  set({ locked: data.locked === true, price: data.price_cents, pending: data.pending });
  remember();
}

export const openPaywall = () => set({ open: true });
export const closePaywall = () => set({ open: false });
// Barra a ação e mostra o pagamento se a conta ainda não foi liberada
export function mustPay() {
  if (state.locked) openPaywall();
  return state.locked;
}
const unlock = () => { set({ locked: false, pending: null }); remember(); };
const seen = (r) => { if (r.status === 'paid') unlock(); return r; };

export async function startPayment(input) {
  let r;
  try { r = seen(await callFunction('passe', { action: 'criar', ...input })); } catch (e) {
    if (e.code === 'sem_cobranca') { set({ pending: null }); remember(); }
    throw e;
  }
  if (r.status === 'pending') { set({ pending: r.method }); remember(); }
  return r;
}
export const checkPayment = async () => {
  const r = seen(await callFunction('passe', { action: 'conferir' }));
  if (r.status !== 'pending' && r.status !== 'paid') set({ pending: null });
  return r;
};
export const simulatePayment = async () => seen(await callFunction('passe', { action: 'simular' }));

export const maskCpf = (v) => v.replace(/\D/g, '').slice(0, 11)
  .replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/(\.\d{3}\.\d{3})(\d)/, '$1-$2');
