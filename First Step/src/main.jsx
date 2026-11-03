import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-700.css'
import './index.css'
import './loading.css'
import { prepareLegacyFlowerMigration } from '../shared/userFlower.js'
import { AccountScreen, EnvironmentScreen, TermsScreen, VerificationScreen } from './Onboarding.jsx'
import introSprout from './assets/intro-sprout-v2.webp'
import {
  acceptTerms,
  authenticate,
  clearPendingVerification,
  completeOnboarding,
  createOnboardingState,
  getResumeStep,
  readOnboardingState,
  setTerms,
  waitForEmailVerification,
  writeOnboardingState,
} from '../shared/onboardingState.js'
import {
  CONSENT_VERSION,
  getAuthErrorMessage,
  getCurrentSession,
  loadProfile,
  loadConsents,
  onAuthStateChange,
  PROFILE_ONBOARDING_VERSION,
  resendSignupEmail,
  saveConsents,
  saveProfile,
  signInWithEmail,
  signOut,
  signUpWithEmail,
} from './authService.js'

const TabApp = lazy(() => import('./TabApp.jsx'))

function IntroScreen({ onStart }) {
  return (
    <main className="intro-shell" aria-label="First Step 시작 화면">
      <section className="intro-hero" aria-hidden="true">
        <div className="intro-logo">
          <span className="intro-wordmark">First Step</span>
          <span className="intro-leaf">
            <span />
            <span />
          </span>
        </div>

        <div className="intro-illustration">
          <div className="intro-sun-glow" />
          <img src={introSprout} alt="" />
        </div>
      </section>

      <section className="intro-copy">
        <h1>
          작은 한 걸음으로<br />
          나의 꽃을 피워요
        </h1>
        <p>씨앗 하나와 천천히 시작해요</p>
      </section>

      <div className="intro-actions">
        <button className="intro-start-button" type="button" onClick={onStart}>
          시작하기
        </button>
      </div>
    </main>
  )
}

function LoadingScreen() {
  return (
    <main className="loading-shell" aria-label="First Step 로딩 화면" aria-live="polite">
      <div className="loading-logo" aria-hidden="true">
        <span>First Step</span>
        <span className="loading-leaf">🍃</span>
      </div>

      <div className="loading-center">
        <img className="loading-sprout" src={introSprout} alt="흙에서 자라는 작은 새싹" />
        <div className="loading-dots" role="status" aria-label="불러오는 중">
          <span className="loading-dot" />
          <span className="loading-dot" />
          <span className="loading-dot" />
        </div>
        <p className="loading-message">당신의 꽃을 만나러 가는 중이에요.</p>
      </div>
    </main>
  )
}

function RootApp() {
  const [screen, setScreen] = useState('intro')
  const [onboarding, setOnboarding] = useState(() => {
    let storage; try { storage = window.localStorage } catch { /* Use server state. */ }
    prepareLegacyFlowerMigration(storage)
    return readOnboardingState(storage)
  })

  useEffect(() => {
    try { writeOnboardingState(window.localStorage, onboarding) } catch { /* Use server state. */ }
  }, [onboarding])

  useEffect(() => onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') setScreen('intro')
  }), [])

  useEffect(() => {
    if (screen !== 'loading') return undefined

    const timer = window.setTimeout(() => {
      setScreen('main')
    }, 3000)

    return () => window.clearTimeout(timer)
  }, [screen])

  const finishAuthentication = async (session, mode, displayName = '', baseState = onboarding) => {
    if (!session?.user) return { error: '로그인 정보를 확인하지 못했어요.' }
    const user = session.user
    let next = authenticate(baseState, {
      userId: user.id,
      email: user.email || baseState.pendingEmail || '',
      displayName: displayName || user.user_metadata?.display_name || baseState.account?.displayName || '',
      mode,
    })

    try {
      if (baseState.consentsPending) await saveConsents(user.id, baseState)
      const consents = await loadConsents(user.id)
      const consentVersions = Object.fromEntries(consents.map(row => [row.document_type, row.document_version]))
      if (!['service', 'privacy', 'ai'].every(id => consentVersions[id] === CONSENT_VERSION)) {
        setOnboarding({ ...next, terms: { service: false, privacy: false, ai: false }, termsAcceptedAt: null, consentVersions: {}, consentsPending: false })
        setScreen('terms')
        return {}
      }
      next = { ...next, terms: { service: true, privacy: true, ai: true }, consentVersions, termsAcceptedAt: consents[0].accepted_at, consentsPending: false }
      const profile = await loadProfile(user.id)
      if (profile?.onboarding_completed_at && profile.onboarding_version === PROFILE_ONBOARDING_VERSION) {
        next = completeOnboarding(next, profile.missing_environment || [], new Date(profile.onboarding_completed_at))
      } else {
        next = { ...next, step: 'environment', environment: null, completedAt: null }
      }
      setOnboarding(next)
      setScreen(next.completedAt ? 'loading' : 'environment')
      return {}
    } catch (error) {
      return { error: `계정은 확인했지만 사용자 정보를 불러오지 못했어요. ${getAuthErrorMessage(error)}` }
    }
  }

  const start = async () => {
    try {
      const session = await getCurrentSession()
      const resumeStep = getResumeStep(onboarding)
      if (session && resumeStep !== 'terms' && resumeStep !== 'verify') {
        const result = await finishAuthentication(session, 'login')
        if (result.error) setScreen('account')
        return
      }
      if (session && resumeStep === 'verify') {
        await finishAuthentication(session, 'signup')
        return
      }
      setScreen(resumeStep === 'complete' ? 'account' : resumeStep)
    } catch {
      setScreen('account')
    }
  }

  const submitAccount = async credentials => {
    try {
      if (credentials.mode === 'signup') {
        const { data, error } = await signUpWithEmail(credentials)
        if (error) return { error: getAuthErrorMessage(error) }
        if (!data.session) {
          setOnboarding(current => waitForEmailVerification(current, credentials.email))
          setScreen('verify')
          return {}
        }
        return finishAuthentication(data.session, 'signup', credentials.displayName)
      }

      const { data, error } = await signInWithEmail(credentials)
      if (error) return { error: getAuthErrorMessage(error) }
      return finishAuthentication(data.session, 'login')
    } catch (error) {
      return { error: getAuthErrorMessage(error) }
    }
  }

  const finishEnvironment = async environment => {
    const completed = completeOnboarding(onboarding, environment)
    try {
      const session = await getCurrentSession()
      if (!session?.user) return { error: '로그인이 풀렸어요. 다시 로그인해 주세요.' }
      await saveProfile(session.user.id, {
        displayName: completed.account?.displayName || '',
        environment,
        completedAt: completed.completedAt,
      })
      setOnboarding(completed)
      setScreen('loading')
      return {}
    } catch (error) {
      return { error: `설문을 저장하지 못했어요. ${getAuthErrorMessage(error)}` }
    }
  }

  const handleSignOut = async () => {
    try { await signOut() } catch { /* The local screen still returns to the start. */ }
    setScreen('intro')
  }

  if (screen === 'intro') {
    return <IntroScreen onStart={start} />
  }

  if (screen === 'terms') {
    return <TermsScreen
      terms={onboarding.terms}
      onChange={terms => setOnboarding(current => setTerms(current, terms))}
      onContinue={async () => {
        const accepted = acceptTerms(onboarding)
        setOnboarding(accepted)
        const session = await getCurrentSession()
        if (session) await finishAuthentication(session, 'login', '', accepted)
        else setScreen('account')
      }}
      onBack={() => setScreen('intro')}
    />
  }

  if (screen === 'account') {
    return <AccountScreen
      initialAccount={onboarding.account}
      initialMode={onboarding.completedAt ? 'login' : undefined}
      onModeChange={mode => {
        if (mode !== 'signup' || !onboarding.completedAt) return true
        setOnboarding(createOnboardingState())
        setScreen('terms')
        return false
      }}
      onAuthenticated={submitAccount}
      onBack={() => setScreen('terms')}
    />
  }

  if (screen === 'verify') {
    return <VerificationScreen
      email={onboarding.pendingEmail || ''}
      onResend={async () => {
        const { error } = await resendSignupEmail(onboarding.pendingEmail)
        return error ? { error: getAuthErrorMessage(error) } : { message: '인증 메일을 다시 보냈어요.' }
      }}
      onCheck={async () => {
        try {
          const session = await getCurrentSession()
          if (!session) return { error: '아직 인증을 확인하지 못했어요. 메일의 링크를 먼저 눌러주세요.' }
          return finishAuthentication(session, 'signup')
        } catch (error) {
          return { error: getAuthErrorMessage(error) }
        }
      }}
      onBack={() => {
        setOnboarding(current => clearPendingVerification(current))
        setScreen('account')
      }}
    />
  }

  if (screen === 'environment') {
    return <EnvironmentScreen
      initialSelection={onboarding.environment}
      onContinue={finishEnvironment}
      onBack={() => setScreen('account')}
    />
  }

  if (screen === 'loading') {
    return <LoadingScreen />
  }

  return (
    <div className="app-enter">
      <Suspense fallback={<LoadingScreen />}><TabApp userId={onboarding.account?.userId || null} unavailableEnvironment={onboarding.environment || []} onSignOut={handleSignOut} /></Suspense>
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
