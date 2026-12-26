import './estilo.css';
import { PAGINAS, desenharBalao } from './baloes.js';
import { HQS } from './hqs.js';

const $ = (s) => document.querySelector(s);

/* Balão a balão */
{
  const pagina = $('#pagina'), svg = pagina.querySelector('svg'), lido = $('#lido');
  const baloes = PAGINAS.p2;
  svg.innerHTML = `<rect class="veu" width="1024" height="1536"/>${baloes.map((b) => `<g class="b">${desenharBalao(b)}</g>`).join('')}`;
  const gs = [...svg.querySelectorAll('.b')];
  const falas = baloes.map((b, i) => (b.tipo === 'fala' ? i : -1)).filter((i) => i >= 0);
  pagina.insertAdjacentHTML('beforeend', '<svg class="mao" viewBox="0 0 60 72" style="position:absolute;height:auto;inset:auto;left:47%;top:9%;width:58px" aria-hidden="true"><path d="M20 38V11a7 7 0 0 1 14 0v18l15 4c5 1 7 4 6 9l-3 16c-1 6-5 10-11 10H31c-4 0-7-2-9-5L8 45c-4-7 5-12 9-7z" fill="#fff" stroke="#0b0b10" stroke-width="5" stroke-linejoin="round"/></svg>');
  let passo = -1;
  const mostrar = (n) => {
    const focado = document.activeElement?.closest('.controles');
    passo = n; pagina.classList.add('mexeu');
    const vivo = n >= 0 && n < falas.length;
    pagina.classList.toggle('lendo', vivo);
    gs.forEach((g, i) => {
      const eu = vivo && i === falas[n], b = baloes[i];
      g.classList.toggle('agora', eu);
      if (eu) {
        const k = Math.min(900 / b.w, 560 / b.h);
        const y = Math.max(b.h * k / 2 + 40, Math.min(1536 - b.h * k / 2 - 150, b.y));
        g.style.transform = `translate(${512 - b.x}px, ${y - b.y}px) scale(${k})`;
      } else g.style.transform = '';
    });
    lido.textContent = vivo ? baloes[falas[n]].t.join(' ') : '';
    $('#proximo').hidden = n >= falas.length;
    $('#recomecar').hidden = n < falas.length;
    if (focado) $(n >= falas.length ? '#recomecar' : '#proximo').focus({ preventScroll: true });
  };
  const andar = (d) => mostrar(passo >= falas.length ? 0 : Math.max(-1, passo + d));
  pagina.addEventListener('click', (e) => { const r = pagina.getBoundingClientRect(); andar(passo > 0 && e.clientX - r.left < r.width * 0.25 ? -1 : 1); });
  $('#proximo').addEventListener('click', () => { andar(1); const r = pagina.getBoundingClientRect(); if (r.top > innerHeight * 0.45) pagina.scrollIntoView({ block: 'center' }); });
  $('#recomecar').addEventListener('click', () => mostrar(0));
}

/* 3D: chega depois do texto. Sem WebGL, ficam a capa e a lista de títulos. */
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
if (webgl) {
  import('./gibi.js').then(async ({ montarGibi }) => {
    const el = $('#gibi'), dica = $('#dica'), [volta, vai] = el.querySelectorAll('button');
    const falas = ['Puxe a capa', 'Vire a página', 'Mais uma', 'Fim do número 1'];
    const g = montarGibi(el.querySelector('canvas'), {
      aoVirar(n, total) { dica.textContent = falas[n]; volta.setAttribute('aria-disabled', n === 0); vai.setAttribute('aria-disabled', n === total); },
      aoPerder(sumiu) { el.classList.toggle('vivo', !sumiu); },
    });
    volta.addEventListener('click', g.voltar); vai.addEventListener('click', g.avancar);
    await g.pronto; el.classList.add('vivo');
  }).catch(() => $('.folhear').remove());

  const caixa = $('#caixa');
  const espia = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    espia.disconnect();
    import('./caixa.js').then(({ montarCaixa }) => {
      const nome = caixa.querySelector('.nome');
      const c = montarCaixa(caixa.querySelector('canvas'), {
        aoTrocar(i) { nome.textContent = HQS[i].titulo; },
        aoVirar(i) { nome.setAttribute('aria-pressed', i >= 0); $('#verso').textContent = i >= 0 ? `${HQS[i].gancho} ${HQS[i].sinopse}` : ''; },
      });
      for (const b of caixa.querySelectorAll('[data-caixa]')) b.addEventListener('click', c[b.dataset.caixa]);
    }).catch(() => caixa.remove());
  }, { rootMargin: '900px' });
  espia.observe(caixa);
} else {
  $('.folhear').remove(); $('#caixa').remove();
}

/* Lista de espera */
{
  const URL_LISTA = 'https://qilzvabibnfhjeidwgim.supabase.co/rest/v1/waitlist';
  const CHAVE = 'sb_publishable_3Ww9im_wSZbJIm0eq2C4lA_GNnzNNtF'; // pública de propósito: a tabela só aceita inclusão
  const form = $('#formulario'), campo = $('#email'), aviso = $('#aviso'), botao = form.querySelector('button');
  const falar = (t, erro) => { aviso.textContent = t; aviso.classList.toggle('erro', !!erro); campo.setAttribute('aria-invalid', !!erro); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = campo.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { falar('Confira o e-mail: falta alguma parte dele.', true); campo.focus(); return; }
    if (import.meta.env.VITE_PREVIA) { falar('Esta é a prévia. O e-mail só é guardado no site publicado.', true); return; }
    botao.disabled = true; falar('Enviando...');
    try {
      const r = await fetch(URL_LISTA, { method: 'POST', headers: { apikey: CHAVE, 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify({ email }) });
      if (!r.ok && r.status !== 409) throw new Error(r.status); // 409 = já estava na lista
      $('#cupom').classList.add('dentro');
      falar('Pronto. Quando abrir, o convite chega no seu e-mail.'); aviso.focus({ preventScroll: true });
    } catch { falar('Não deu pra enviar. Veja sua internet e tente de novo.', true); }
    botao.disabled = false;
  });
}
