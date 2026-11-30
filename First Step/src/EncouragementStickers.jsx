import { useCallback, useEffect, useRef, useState } from 'react';
import Dialog from './components/Dialog.jsx';
import { requireSupabase } from './authService.js';
import './stickers.css';

const STICKERS = { heart: ['♥','하트'], sun: ['☀','햇살'], sprout: ['🌱','새싹'], butterfly: ['🦋','나비'], rainbow: ['🌈','무지개'], clover: ['🍀','클로버'] };
const FLOWERS = { crocus: '크로커스', daisy: '데이지', anemone: '아네모네' };
async function rpc(name, args) {
  const { data, error } = await requireSupabase().rpc(name, args);
  if (error) throw error;
  return data;
}
const request = (p_action, p_nickname = null, p_sticker = null, p_request_id = null) =>
  rpc('encouragement_stickers', { p_action, p_nickname, p_sticker, p_request_id });
function errorMessage(error) {
  const m = error?.message || '';
  if (m.includes('nickname_taken')) return '이미 사용 중인 닉네임이에요.';
  if (m.includes('invalid_nickname')) return '닉네임은 한글, 영문, 숫자, 밑줄, 하이픈으로 2~16자 입력해 주세요.';
  if (m.includes('daily_limit')) return '오늘 보낼 수 있는 마음을 모두 전했어요.';
  if (m.includes('placement_limit')) return '정원에는 스티커를 30개까지 붙일 수 있어요.';
  return '연결을 확인하고 다시 시도해 주세요.';
}
function Sticker({ kind }) {
  return <span className={'fs-sticker-art fs-sticker-' + kind} role="img" aria-label={STICKERS[kind]?.[1]}>{STICKERS[kind]?.[0]}</span>;
}
export default function EncouragementStickers({ flowerArt }) {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('send');
  const [nickname, setNickname] = useState('');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState(null);
  const [kind, setKind] = useState('heart');
  const [pending, setPending] = useState(null);
  const [position, setPosition] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const retryGift = useRef(null);
  const refresh = useCallback(async () => {
    const data = await request('state');
    setState(data);
    return data;
  }, []);
  useEffect(() => {
    let active = true;
    const load = () => request('state').then(data => { if (active && !lock.current) setState(data); }).catch(() => {});
    load();
    window.addEventListener('focus', load);
    const timer = window.setInterval(load, 60000);
    return () => { active = false; window.removeEventListener('focus', load); window.clearInterval(timer); };
  }, []);
  async function run(task) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage('');
    try { await task(); } catch (error) { setMessage(errorMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }
  function show() {
    setOpen(true); setMode('send'); setTarget(null);
    run(refresh);
  }
  function find(action, name = null) {
    run(async () => {
      setTarget(null);
      const result = await request(action, name);
      setTarget(result);
      if (!result) setMessage(action === 'random_friend' ? '선물할 수 있는 친구가 아직 없어요. 새로운 정원을 만나보세요.' : '만날 수 있는 정원이 없어요.');
    });
  }
  function send() {
    if (!target || !kind) return;
    const name = target.nickname;
    const old = retryGift.current;
    const id = old?.name === name && old.kind === kind ? old.id : crypto.randomUUID();
    retryGift.current = { name, kind, id };
    run(async () => {
      const result = await request('send', name, kind, id);
      if (!result?.ok) { setMessage('지금은 이 정원에 마음을 전할 수 없어요.'); return; }
      retryGift.current = null;
      setState(previous => ({ ...previous, remaining: result.remaining }));
      setTarget(null);
      setMessage('작은 마음을 전했어요.');
    });
  }
  function edit(gift) {
    setPending(gift); setPosition(gift.x == null ? null : { x: gift.x, y: gift.y });
    setOpen(false); setMessage('');
  }
  function savePosition(remove = false) {
    if (!pending || (!remove && !position)) return;
    run(async () => {
      const ok = await rpc('place_encouragement_sticker', {
        p_gift_id: pending.gift_id, p_x: remove ? null : position.x, p_y: remove ? null : position.y,
      });
      if (!ok) throw new Error('gift missing');
      const updated = { x: remove ? null : position.x, y: remove ? null : position.y };
      setState(previous => ({ ...previous, received: previous.received.map(g => g.gift_id === pending.gift_id ? { ...g, ...updated } : g) }));
      setPending(null); setPosition(null);
    });
  }
  const received = state?.received || [];
  const placed = received.filter(g => g.x != null && g.gift_id !== pending?.gift_id);
  function choosePosition(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setPosition({ x: Math.min(.92, Math.max(.08, (event.clientX - rect.left) / rect.width)), y: Math.min(.88, Math.max(.20, (event.clientY - rect.top) / rect.height)) });
  }
  function move(dx, dy) {
    setPosition(previous => ({ x: Math.min(.92, Math.max(.08, (previous?.x ?? .5) + dx)), y: Math.min(.88, Math.max(.20, (previous?.y ?? .5) + dy)) }));
  }
  return <>
    <div className="fs-sticker-layer" aria-hidden="true">
      {placed.map(g => <div key={g.gift_id} className="fs-sticker-placed" style={{ left: g.x * 100 + '%', top: g.y * 100 + '%' }}><Sticker kind={g.sticker}/></div>)}
      {pending && position && <div className="fs-sticker-placed fs-sticker-preview" style={{ left: position.x * 100 + '%', top: position.y * 100 + '%' }}><Sticker kind={pending.sticker}/></div>}
    </div>
    {!pending && <button className="fs-sticker-launch" type="button" aria-label="응원 스티커" onPointerDown={e => e.stopPropagation()} onClick={show}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C5 8 5 2 9 3c2 0 3 5 3 5Zm0 0c7 0 7-6 3-5-2 0-3 5-3 5Z"/></svg>
    </button>}
    {pending && <div className="fs-sticker-edit" onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
      <div className="fs-sticker-hit" onClick={choosePosition} aria-hidden="true"/>
      <div className="fs-sticker-tools">
        <p>정원에서 붙일 위치를 골라 주세요.</p>
        <div className="fs-sticker-arrows">{[[-.04,0,'왼쪽','←'],[0,-.04,'위','↑'],[0,.04,'아래','↓'],[.04,0,'오른쪽','→']].map(([dx,dy,label,arrow]) => <button type="button" key={label} aria-label={label} disabled={busy} onClick={() => move(dx,dy)}>{arrow}</button>)}</div>
        {message && <p role="status">{message}</p>}
        <button type="button" disabled={busy || !position} onClick={() => savePosition()}>붙이기</button>
        {pending.x != null && <button type="button" disabled={busy} onClick={() => savePosition(true)}>떼기</button>}
        <button type="button" disabled={busy} onClick={() => { setPending(null); setPosition(null); setMode('received'); setOpen(true); }}>취소</button>
      </div>
    </div>}
    {open && <Dialog title="마음을 전해요" className="fs-sticker-dialog" onClose={() => { if (!lock.current) setOpen(false); }}>
      <div className="fs-sticker-body">
        {!state ? <><p>{busy ? '마음을 불러오고 있어요…' : '스티커 정보를 불러오지 못했어요.'}</p><button type="button" disabled={busy} onClick={() => run(refresh)}>다시 불러오기</button></> :
          !state.nickname ? <form onSubmit={e => { e.preventDefault(); run(async () => setState(await request('register', nickname))); }}>
            <p>다른 정원과 만날 닉네임을 한 번만 정해 주세요.</p>
            <p>등록하면 닉네임과 꽃 종류가 다른 참여자에게 공개되고, 스티커를 받을 수 있어요. 언제든 참여를 끌 수 있어요. 실명이나 연락처는 사용하지 마세요.</p>
            <label>내 닉네임<input value={nickname} onChange={e => setNickname(e.target.value)} required minLength={2} maxLength={16}/></label>
            <button className="fs-primary" disabled={busy}>등록하고 참여하기</button>
          </form> : <>
            <div className="fs-sticker-top"><strong>{state.nickname}</strong><button type="button" disabled={busy} onClick={() => run(async () => { setState(await request(state.enabled ? 'disable' : 'enable')); setTarget(null); })}>{state.enabled ? '참여 끄기' : '참여 켜기'}</button></div>
            <div className="fs-segmented"><button type="button" aria-pressed={mode === 'send'} onClick={() => setMode('send')}>보내는 마음</button><button type="button" aria-pressed={mode === 'received'} onClick={() => setMode('received')}>받은 마음</button></div>
            {mode === 'received' ? <>
              <p>받은 스티커를 골라 내 꽃의 배경에 붙여 보세요.</p>
              {!received.length && <p>아직 받은 스티커가 없어요.</p>}
              {received.map(g => <div key={g.gift_id} className="fs-sticker-row"><Sticker kind={g.sticker}/><span>{g.nickname}<small>{new Date(g.sent_at).toLocaleDateString('ko-KR')}</small></span><button type="button" disabled={busy} onClick={() => edit(g)}>{g.x == null ? '붙이기' : '위치 수정'}</button></div>)}
            </> : !state.enabled ? <p>참여를 켜면 다른 정원과 마음을 나눌 수 있어요.</p> : <>
              <p>오늘 보낼 수 있는 마음 <strong>{state.remaining} / 5</strong></p>
              <form onSubmit={e => { e.preventDefault(); find('lookup', query); }}><label>친구의 닉네임<input value={query} required maxLength={16} onChange={e => setQuery(e.target.value)}/></label><button type="submit" disabled={busy}>찾기</button></form>
              <div className="fs-sticker-actions"><button type="button" disabled={busy} onClick={() => find('random_friend')}>랜덤 선물</button><button type="button" disabled={busy} onClick={() => find('recommend')}>새로운 정원 만나기</button></div>
              {target && <section className="fs-sticker-target">
                <strong>{target.nickname}의 꽃</strong>
                <div className="fs-sticker-flower">{flowerArt?.[target.flower]}</div><span>{FLOWERS[target.flower] || '꽃'}</span>
                {!target.isFriend && !state.friends.some(f => f.nickname === target.nickname) && <button type="button" disabled={busy} onClick={() => run(async () => { const result = await request('add', target.nickname); if (!result) { setMessage('지금은 친구로 등록할 수 없어요.'); return; } setTarget(result); await refresh(); })}>친구 등록</button>}
                <div className="fs-sticker-grid">{Object.keys(STICKERS).map(s => <button key={s} type="button" aria-pressed={kind === s} aria-label={STICKERS[s][1]} disabled={busy} onClick={() => setKind(s)}><Sticker kind={s}/></button>)}</div>
                <button type="button" className="fs-primary" disabled={busy || state.remaining <= 0} onClick={send}>스티커 선물하기</button>
              </section>}
              <h3>내 친구</h3>
              {!state.friends.length && <p>친구를 등록하면 여기에 남아요.</p>}
              {state.friends.map(f => <div key={f.nickname} className="fs-sticker-row"><span>{f.nickname}<small>{FLOWERS[f.flower] || '꽃'}</small></span><button type="button" disabled={busy || !f.enabled} onClick={() => find('lookup', f.nickname)}>꽃 보기</button><button type="button" disabled={busy} onClick={() => run(async () => { await request('remove', f.nickname); await refresh(); })}>삭제</button></div>)}
            </>}
          </>}
        {message && <p role="status">{message}</p>}
      </div>
    </Dialog>}
  </>;
}
