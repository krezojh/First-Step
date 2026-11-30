import { useEffect, useRef, useState } from 'react';
import { ENVIRONMENT_IDS, TERM_IDS } from '../shared/onboardingState.js';
import './onboarding.css';
import { CONSENT_DOCUMENTS as TERMS, CONSENT_VERSION } from '../shared/consents.js';

const ENVIRONMENT_OPTIONS = [
  { id: 'window', label: '바깥을 볼 수 있는 창문', symbol: '▱' },
  { id: 'sunlight', label: '햇빛이 들어오는 공간', symbol: '☀' },
  { id: 'plant', label: '화분이나 식물', symbol: '⌁' },
];

function BrandMark() {
  return <div className="onboarding-brand" aria-label="First Step"><span>First Step</span><span className="onboarding-brand-leaf" aria-hidden="true">🍃</span></div>;
}

function BackButton({ onClick, label = '이전 화면' }) {
  return <button className="onboarding-back" type="button" aria-label={label} onClick={onClick}>‹</button>;
}

function Progress({ current }) {
  return <div className="onboarding-progress" aria-label={`가입 단계 ${current}/3`}><span className="is-active" /><span className={current >= 2 ? 'is-active' : ''} /><span className={current >= 3 ? 'is-active' : ''} /></div>;
}

function TermDialog({ term, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);

  return <dialog ref={ref} className="onboarding-dialog" aria-labelledby="term-dialog-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="onboarding-dialog-head"><div><span>전문 보기</span><h2 id="term-dialog-title">{term.title}</h2></div><button type="button" aria-label="닫기" onClick={onClose}>×</button></div>
    <div className="onboarding-dialog-body">
      <p className="onboarding-draft-badge">문서 버전 {CONSENT_VERSION}</p>
      {term.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      <p className="onboarding-dialog-note">문의: rezonance@kaist.ac.kr</p>
    </div>
    <button className="onboarding-primary" type="button" onClick={onClose}>확인했어요</button>
  </dialog>;
}

export function TermsScreen({ terms, onChange, onContinue, onBack }) {
  const [openTerm, setOpenTerm] = useState(null);
  const allChecked = TERM_IDS.every(id => terms[id]);
  const toggleAll = () => onChange(Object.fromEntries(TERM_IDS.map(id => [id, !allChecked])));
  const toggleOne = id => onChange({ ...terms, [id]: !terms[id] });

  return <main className="onboarding-shell" aria-label="약관 동의">
    <header className="onboarding-top">{onBack ? <BackButton onClick={onBack} /> : <span className="onboarding-top-spacer" />}<BrandMark /><span className="onboarding-top-spacer" /></header>
    <Progress current={1} />
    <section className="onboarding-heading">
      <p>반가워요</p>
      <h1>시작하기 전에<br />꼭 확인해 주세요</h1>
      <span>세 가지 항목 모두 동의가 필요해요.</span>
    </section>

    <section className="terms-card" aria-label="필수 동의 항목">
      <label className="terms-all"><input type="checkbox" checked={allChecked} onChange={toggleAll} /><span className="terms-check" aria-hidden="true">✓</span><strong>필수 항목 모두 동의</strong></label>
      <div className="terms-divider" />
      {TERMS.map(term => <div className="terms-row" key={term.id}>
        <label><input type="checkbox" checked={terms[term.id]} onChange={() => toggleOne(term.id)} /><span className="terms-check" aria-hidden="true">✓</span><span><em>필수</em> {term.label}</span></label>
        <button type="button" onClick={() => setOpenTerm(term)} aria-label={`${term.label} 전문 보기`}>전문 보기</button>
      </div>)}
    </section>

    <p className="onboarding-policy-note">문서 버전 {CONSENT_VERSION} · 변경된 필수 문서는 다시 확인을 요청해요.</p>
    <div className="onboarding-actions"><button className="onboarding-primary" type="button" disabled={!allChecked} onClick={onContinue}>동의하고 계속하기</button></div>
    {openTerm && <TermDialog term={openTerm} onClose={() => setOpenTerm(null)} />}
  </main>;
}

export function AccountScreen({ initialAccount, initialMode, onAuthenticated, onBack, onModeChange }) {
  const [mode, setMode] = useState(initialMode || (initialAccount?.mode === 'login' ? 'login' : 'signup'));
  const [email, setEmail] = useState(initialAccount?.email || '');
  const [displayName, setDisplayName] = useState(initialAccount?.displayName || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async event => {
    event.preventDefault();
    const cleanEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return setError('이메일 주소를 확인해 주세요.');
    if (password.length < 8) return setError('비밀번호는 8자 이상 입력해 주세요.');
    if (mode === 'signup' && password !== confirmPassword) return setError('비밀번호가 서로 같지 않아요.');
    setError('');
    setSubmitting(true);
    try {
      const result = await onAuthenticated({ email: cleanEmail, password, displayName, mode });
      if (result?.error) setError(result.error);
    } finally {
      setSubmitting(false);
    }
  };

  const changeMode = next => {
    if (onModeChange?.(next) === false) return;
    setMode(next);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  return <main className="onboarding-shell" aria-label={mode === 'signup' ? '회원가입' : '로그인'}>
    <header className="onboarding-top"><BackButton onClick={onBack} /><BrandMark /><span className="onboarding-top-spacer" /></header>
    <Progress current={2} />
    <section className="onboarding-heading account-heading">
      <p>{mode === 'signup' ? '처음 오셨군요' : '다시 만나 반가워요'}</p>
      <h1>{mode === 'signup' ? <>나만의 정원을<br />만들어 볼까요?</> : <>이어서 꽃을<br />돌보러 가요</>}</h1>
      <span>{mode === 'signup' ? '계정을 만들면 다음에도 이어서 만날 수 있어요.' : '사용하던 계정으로 돌아오세요.'}</span>
    </section>

    <div className="account-tabs" role="tablist" aria-label="가입 또는 로그인 선택">
      <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => changeMode('signup')}>회원가입</button>
      <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => changeMode('login')}>로그인</button>
    </div>

    <form className="account-form" onSubmit={submit} noValidate>
      {mode === 'signup' && <label><span>별명 <small>선택</small></span><input type="text" value={displayName} onChange={event => setDisplayName(event.target.value)} autoComplete="nickname" placeholder="작은 정원사" maxLength="20" /></label>}
      <label><span>이메일</span><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" inputMode="email" placeholder="name@example.com" /></label>
      <label><span>비밀번호</span><input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="8자 이상" /></label>
      {mode === 'signup' && <label><span>비밀번호 확인</span><input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" placeholder="한 번 더 입력해 주세요" /></label>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <p className="account-prototype-note">비밀번호는 인증 서비스가 안전하게 처리하며 First Step이 따로 저장하지 않아요.</p>
      <button className="onboarding-primary" type="submit" disabled={submitting}>{submitting ? '확인하고 있어요…' : mode === 'signup' ? '가입하고 계속하기' : '로그인하고 계속하기'}</button>
    </form>
  </main>;
}

export function VerificationScreen({ email, message, onResend, onCheck, onBack }) {
  const [status, setStatus] = useState(message || '');
  const [busy, setBusy] = useState(false);

  const run = async action => {
    setBusy(true);
    setStatus('');
    try {
      const result = await action();
      if (result?.message) setStatus(result.message);
      if (result?.error) setStatus(result.error);
    } finally {
      setBusy(false);
    }
  };

  return <main className="onboarding-shell" aria-label="이메일 인증">
    <header className="onboarding-top"><BackButton onClick={onBack} /><BrandMark /><span className="onboarding-top-spacer" /></header>
    <Progress current={2} />
    <section className="verification-content">
      <div className="verification-art" aria-hidden="true"><span>✉</span></div>
      <p>이메일을 확인해 주세요</p>
      <h1>인증 링크를<br />보내드렸어요</h1>
      <span><strong>{email}</strong><br />메일의 버튼을 누른 뒤 돌아와 주세요.</span>
    </section>
    {status && <p className="verification-status" role="status">{status}</p>}
    <div className="verification-actions">
      <button className="onboarding-primary" type="button" disabled={busy} onClick={() => run(onCheck)}>인증 완료 확인</button>
      <button className="onboarding-secondary" type="button" disabled={busy} onClick={() => run(onResend)}>인증 메일 다시 보내기</button>
    </div>
  </main>;
}

export function EnvironmentScreen({ initialSelection, onContinue, onBack }) {
  const [selection, setSelection] = useState(Array.isArray(initialSelection) ? initialSelection : []);
  const [answered, setAnswered] = useState(initialSelection !== null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const noneSelected = answered && selection.length === 0;

  const toggle = id => {
    setAnswered(true);
    setSelection(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  };
  const chooseNone = () => { setAnswered(true); setSelection([]); };
  const submit = async () => {
    setSubmitting(true);
    setError('');
    try {
      const result = await onContinue(selection);
      if (result?.error) setError(result.error);
    } finally {
      setSubmitting(false);
    }
  };

  return <main className="onboarding-shell environment-shell" aria-label="집 안 환경 설문">
    <header className="onboarding-top"><BackButton onClick={onBack} /><BrandMark /><span className="onboarding-top-spacer" /></header>
    <Progress current={3} />
    <section className="onboarding-heading">
      <p>마지막으로 하나만</p>
      <h1>집 안에 없는 것을<br />알려주세요</h1>
      <span>할 수 없는 미션 대신 다른 미션을 준비할게요.<br />여러 개를 골라도 괜찮아요.</span>
    </section>

    <fieldset className="environment-options">
      <legend>집 안에 없는 환경</legend>
      {ENVIRONMENT_OPTIONS.map(option => <label key={option.id} className={selection.includes(option.id) ? 'is-selected' : ''}>
        <input type="checkbox" checked={selection.includes(option.id)} onChange={() => toggle(option.id)} />
        <span className="environment-symbol" aria-hidden="true">{option.symbol}</span>
        <strong>{option.label}</strong>
        <span className="environment-check" aria-hidden="true">✓</span>
      </label>)}
      <label className={`environment-none${noneSelected ? ' is-selected' : ''}`}>
        <input type="checkbox" checked={noneSelected} onChange={chooseNone} />
        <strong>해당 없음</strong><span>세 가지 모두 있어요</span><span className="environment-check" aria-hidden="true">✓</span>
      </label>
    </fieldset>

    {error && <p className="account-error environment-error" role="alert">{error}</p>}
    <div className="onboarding-actions"><button className="onboarding-primary" type="button" disabled={!answered || submitting} onClick={submit}>{submitting ? '정원을 준비하고 있어요…' : '나의 꽃 만나러 가기'}</button></div>
  </main>;
}

export { ENVIRONMENT_IDS };
