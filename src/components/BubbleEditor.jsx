import { useEffect, useRef, useState } from 'react';
import { saveEdited, redetect } from '../lib/bubbles.js';
import { bubbleSteps, insertBox, moveItem } from '../lib/readingOrder.js';
import BubbleQueue from './BubbleQueue.jsx';
import { IconClose, IconRefresh, IconTrash, IconCheck } from './icons.jsx';

// Ajuste manual: arraste na página para criar um balão, toque para selecionar e apagar.
// A fila de baixo mostra os passos do balão a balão, com os mesmos números, e muda a ordem.
export default function BubbleEditor({ comicId, page, src, data, rtl, together, getBlob, onClose }) {
  const [boxes, setBoxes] = useState(data.boxes);
  const [panels, setPanels] = useState(data.panels || []);
  const [sel, setSel] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(null); // {from, to}: passo sendo arrastado na fila
  const imgRef = useRef(null);
  const start = useRef(null);
  const [rect, setRect] = useState(null);

  useEffect(() => {
    const m = () => imgRef.current && setRect(imgRef.current.getBoundingClientRect());
    addEventListener('resize', m);
    return () => removeEventListener('resize', m);
  }, []);

  const norm = (e) => {
    const r = imgRef.current.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const down = (e) => { if (e.target.closest('.ed-box')) return; start.current = norm(e); setSel(null); e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!start.current) return;
    const p = norm(e), s = start.current;
    setDraft({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    if (draft && draft.w > 0.03 && draft.h > 0.015) setBoxes((b) => insertBox(b, draft, panels, rtl));
    start.current = null; setDraft(null);
  };

  const steps = bubbleSteps(boxes, together);
  // número de cada passo, já contando o que está sendo arrastado
  const place = [];
  const order = steps.map((_, k) => k);
  (moving ? moveItem(order, moving.from, moving.to) : order).forEach((k, n) => { place[k] = n + 1; });
  const stepOf = boxes.map((_, i) => steps.findIndex((s) => s.includes(i)));
  const reorder = (from, to) => {
    if (from === to) return;
    setBoxes(moveItem(steps, from, to).flatMap((s) => s.map((i) => boxes[i])));
    setSel(null);
  };
  return (
    <div className="editor">
      <div className="editor-top">
        <button className="icon-btn" onClick={() => onClose(null)} aria-label="Cancelar"><IconClose /></button>
        <div className="reader-title">Editar balões · {steps.length}</div>
        <button className="icon-btn" disabled={busy} onClick={async () => { setBusy(true); try { const r = await redetect(getBlob, rtl); setSel(null); setBoxes(r.boxes); setPanels(r.panels); } finally { setBusy(false); } }} aria-label="Detectar de novo"><IconRefresh /></button>
        <button className="btn primary small" disabled={busy} onClick={async () => { setBusy(true); try { onClose(await saveEdited(comicId, page, { boxes, panels }, rtl)); } catch { setBusy(false); } }}><IconCheck size={16} /> Salvar</button>
      </div>
      <div className="editor-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="editor-page">
          <img ref={imgRef} src={src} alt="" draggable={false} onLoad={(e) => setRect(e.currentTarget.getBoundingClientRect())} />
          {rect && boxes.map((b, i) => (
            <button
              key={i}
              className={'ed-box' + (sel === i ? ' sel' : '') + (moving?.from === stepOf[i] ? ' hot' : '')}
              style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setSel(sel === i ? null : i)}
            >
              <span>{place[stepOf[i]]}</span>
              {sel === i && (
                <span className="ed-del" onClick={(e) => { e.stopPropagation(); setBoxes((bs) => bs.filter((_, j) => j !== i)); setSel(null); }}><IconTrash size={16} /></span>
              )}
            </button>
          ))}
          {draft && <div className="ed-box draft" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }} />}
        </div>
      </div>
      {steps.length > 0 && (
        <BubbleQueue
          src={src}
          ratio={rect ? rect.width / rect.height : 0.65}
          steps={steps.map((s) => s.map((i) => boxes[i]))}
          place={place}
          selected={sel == null ? -1 : stepOf[sel]}
          moving={moving}
          onMoving={setMoving}
          onMove={reorder}
          onPick={(k) => setSel(sel != null && stepOf[sel] === k ? null : steps[k][0])}
        />
      )}
      <div className="editor-hint">{steps.length > 1 ? 'Segure e arraste na fila para mudar a ordem. ' : ''}Na página, arraste para marcar um balão ou toque num para apagar.</div>
    </div>
  );
}
