import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { unionBox } from '../lib/bubbleView.js';

const PITCH = 84; // largura do item + espaço (.queue-item no CSS)
const HOLD = 180; // no dedo, segurar isto começa a arrastar; antes disso, o gesto rola a fila
const EDGE = 48; // perto da ponta, a fila rola sozinha
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Fila dos balões na ordem de leitura. Arrastar um item muda a posição dele.
// steps: cada item é um balão, ou a fala encadeada que aparece junta no balão a balão.
export default function BubbleQueue({ src, ratio, steps, place, selected, moving, onMoving, onMove, onPick }) {
  const box = useRef(null);
  const drag = useRef(null); // gesto em andamento
  const [shift, setShift] = useState(0); // quanto o item arrastado andou
  const [fits, setFits] = useState(true); // cabe tudo na tela: não há o que rolar, arrasta na hora
  const latest = useRef({});
  latest.current = { count: steps.length, onMoving, onMove };

  useLayoutEffect(() => {
    const el = box.current;
    const look = () => setFits(el.scrollWidth <= el.clientWidth + 1);
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, [steps.length]);

  // tocou num balão da página: mostra ele na fila
  useEffect(() => { if (selected >= 0) box.current.children[selected]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }, [selected]);

  // com o item na mão, o navegador não pode rolar a fila (precisa ser um ouvinte não passivo)
  useEffect(() => {
    const el = box.current;
    const stop = (e) => { if (drag.current?.on && e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => {
      el.removeEventListener('touchmove', stop);
      clearTimeout(drag.current?.timer);
      cancelAnimationFrame(drag.current?.raf);
    };
  }, []);

  const follow = () => {
    const d = drag.current;
    const dx = d.x - d.x0 + box.current.scrollLeft - d.scroll0;
    const to = clamp(d.from + Math.round(dx / PITCH), 0, latest.current.count - 1);
    setShift(clamp(dx, -d.from * PITCH, (latest.current.count - 1 - d.from) * PITCH));
    if (to !== d.to) { d.to = to; latest.current.onMoving({ from: d.from, to }); }
  };
  const autoScroll = () => {
    const d = drag.current;
    if (!d?.on) return;
    const r = box.current.getBoundingClientRect();
    const pull = d.x < r.left + EDGE ? d.x - r.left - EDGE : d.x > r.right - EDGE ? d.x - r.right + EDGE : 0;
    if (pull) {
      const was = box.current.scrollLeft;
      box.current.scrollLeft += clamp(pull, -EDGE, EDGE) / 5;
      if (box.current.scrollLeft !== was) follow();
    }
    d.raf = requestAnimationFrame(autoScroll);
  };
  const pickUp = () => {
    const d = drag.current;
    clearTimeout(d.timer);
    d.on = true; d.to = d.from; d.x0 = d.x; d.scroll0 = box.current.scrollLeft;
    setShift(0);
    onMoving({ from: d.from, to: d.from });
    d.raf = requestAnimationFrame(autoScroll);
  };

  const down = (e, from) => {
    if (drag.current || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, from, x: e.clientX, x0: e.clientX, y0: e.clientY, now: fits || e.pointerType === 'mouse' };
    if (!drag.current.now) drag.current.timer = setTimeout(pickUp, HOLD);
  };
  const move = (e) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    d.x = e.clientX;
    if (d.on) { follow(); return; }
    const dx = Math.abs(d.x - d.x0), dy = Math.abs(e.clientY - d.y0);
    if (Math.max(dx, dy) < 6) return;
    if (d.now || dy > dx) pickUp();
    else { clearTimeout(d.timer); d.gone = true; } // rolando a fila
  };
  const end = (e) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.raf);
    drag.current = null;
    if (d.on) {
      onMoving(null);
      if (e.type === 'pointerup') onMove(d.from, d.to);
    } else if (e.type === 'pointerup' && !d.gone) onPick(d.from);
  };
  // teclado: as setas mudam o item de lugar
  const key = (e, i) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); return; }
    const to = i + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
    if (to === i || to < 0 || to >= steps.length) return;
    e.preventDefault();
    onMove(i, to);
    box.current.children[to].focus();
  };

  const offset = (i) => {
    if (!moving) return undefined;
    const { from, to } = moving;
    const x = i === from ? shift : i > from && i <= to ? -PITCH : i < from && i >= to ? PITCH : 0;
    return { transform: `translateX(${x}px)` + (i === from ? ' scale(1.08)' : '') };
  };

  return (
    <div ref={box} className={'queue' + (fits ? ' fits' : '') + (moving ? ' sorting' : '')} role="list" aria-label="Ordem dos balões" onContextMenu={(e) => e.preventDefault()}>
      {steps.map((boxes, i) => (
        <div
          key={i}
          role="listitem"
          tabIndex={0}
          aria-label={`Balão ${place[i]}. Use as setas para mudar a ordem.`}
          className={'queue-item' + (selected === i ? ' sel' : '') + (moving?.from === i ? ' held' : '')}
          style={offset(i)}
          onPointerDown={(e) => down(e, i)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(e) => key(e, i)}
        >
          <i style={crop(unionBox(boxes), src, ratio)} />
          <b>{place[i]}</b>
        </div>
      ))}
    </div>
  );
}

// recorte do balão na página, encaixado em 66 x 60
function crop(b, src, ratio) {
  const H = Math.min(66 / (b.w * ratio), 60 / b.h); // altura da página inteira, em px
  const W = H * ratio;
  return { width: b.w * W, height: b.h * H, backgroundImage: `url("${src}")`, backgroundSize: `${W}px ${H}px`, backgroundPosition: `${-b.x * W}px ${-b.y * H}px` };
}
