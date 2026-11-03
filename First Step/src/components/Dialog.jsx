import { useEffect, useId, useRef } from 'react';

export default function Dialog({ title, onClose, children, className = '', style, labelledBy, showHeading = true }) {
  const ref = useRef(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    const trapTab = event => {
      if (event.key !== 'Tab' || [...document.querySelectorAll('dialog[open]')].at(-1) !== dialog) return;
      const controls = [...dialog.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')]
        .filter(element => element.getClientRects().length > 0 && !element.hidden);
      const first = controls[0], last = controls.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); return; }
      if (!dialog.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', trapTab, true);
    return () => { document.removeEventListener('keydown', trapTab, true); dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className={`fs-dialog ${className}`} style={style}
    aria-label={showHeading || labelledBy ? undefined : title} aria-labelledby={labelledBy || (showHeading ? id : undefined)}
    onCancel={event => { event.preventDefault(); close.current?.(); }}
    onClick={event => { if (event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close.current?.();
    } }}>
    {showHeading && <div className="fs-dialog-header"><h2 id={id}>{title}</h2><button type="button" className="fs-icon-button" onClick={onClose} aria-label="닫기">×</button></div>}
    {children}
  </dialog>;
}
