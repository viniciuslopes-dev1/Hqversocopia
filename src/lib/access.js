// Prazo da leitura offline. Um aparelho sem internet não fica sabendo do bloqueio, então a leitura
// só segue por alguns dias desde a última vez que o servidor confirmou a conta.
export const OFFLINE_DAYS = 7;
const DAY = 86_400_000;

export function createAccess({ store, key, now = Date.now }) {
  const confirm = (uid) => store.setItem(key, JSON.stringify({ uid, at: now() }));
  function expired(uid) {
    const raw = store.getItem(key);
    let saved = null;
    try { saved = JSON.parse(raw); } catch { return true; }
    // aparelho que ainda não tinha este registro: o prazo começa agora
    if (saved?.uid !== uid) { confirm(uid); return false; }
    const age = now() - saved.at;
    return !(age >= -DAY && age <= OFFLINE_DAYS * DAY); // relógio atrasado também pede conferência
  }
  return { confirm, expired };
}
