import { useContext, useEffect, useRef, useState } from 'react';
import Dialog from './components/Dialog.jsx';
import MissionSaveContext from './components/MissionSaveContext.js';
import { createMeditationTimer } from '../shared/meditationTimer.js';
import { resourceThemeStyle } from '../shared/resourceThemes.js';

export default function MeditationMission({ onClose, onComplete }) {
  const saveError = useContext(MissionSaveContext);
  const timerRef = useRef(null);
  if (!timerRef.current) timerRef.current = createMeditationTimer();
  const awardedRef = useRef(false);
  const [clock, setClock] = useState(() => timerRef.current.snapshot());

  useEffect(() => {
    if (clock.phase !== 'running') return;
    const interval = setInterval(() => setClock(timerRef.current.snapshot()), 200);
    const sync = () => setClock(timerRef.current.snapshot());
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [clock.phase]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const finishEarly = event => {
      if (event.key !== '1' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || !document.querySelector('.meditation-dialog[open]')) return;
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      setClock(timerRef.current.finish());
    };
    window.addEventListener('keydown', finishEarly);
    return () => window.removeEventListener('keydown', finishEarly);
  }, []);

  const seconds = Math.ceil(clock.remainingMs / 1000);
  const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const complete = clock.phase === 'complete';
  return (
    <Dialog title="1분 명상" onClose={onClose} showHeading={false} labelledBy="meditation-title" className="water-photo-dialog meditation-dialog" style={resourceThemeStyle('air')}>
      <header className="water-photo-header">
        <span>꽃에게 줄 공기</span>
        <button type="button" aria-label="명상 타이머 닫기" onClick={onClose}>×</button>
      </header>
      <h2 id="meditation-title">1분 명상</h2>
      <p>편안한 자세로 잠깐 쉬어가요.<br />눈을 감거나, 자연스럽게 숨을 쉬어도 좋아요.</p>
      <div className="meditation-clock" data-running={clock.phase === 'running'} role="timer" aria-label={`남은 시간 ${seconds}초`} aria-live="off">
        <span>{label}</span>
      </div>
      <p role="status" aria-live="polite" className="water-photo-status">
        {complete ? '명상 미션 완료! 잠깐의 쉼으로 꽃에게 줄 공기가 준비됐어요.'
          : clock.phase === 'running' ? '호흡을 바꾸려 애쓰지 않아도 괜찮아요.'
          : clock.phase === 'paused' ? '잠시 쉬는 중이에요. 준비되면 이어가요.'
          : '준비되면 시작해 주세요.'}
      </p>
      {complete ? <button type="button" className="water-photo-primary" onClick={() => {
          if (awardedRef.current) return;
          awardedRef.current = true;
          if (onComplete() === false) awardedRef.current = false;
        }}>공기 모으기</button>
        : clock.phase === 'running'
          ? <button type="button" className="water-photo-primary" onClick={() => setClock(timerRef.current.pause())}>잠시 멈추기</button>
          : <button type="button" className="water-photo-primary" onClick={() => setClock(timerRef.current.start())}>{clock.phase === 'paused' ? '이어하기' : '1분 시작하기'}</button>}
      {saveError && <p role="alert">{saveError}</p>}
      {import.meta.env.DEV && !complete && <p className="water-photo-privacy">개발 모드 · 1 키로 타이머 완료</p>}
      {!complete && <button type="button" className="water-photo-later" onClick={onClose}>나중에 할게요</button>}
    </Dialog>
  );
}
