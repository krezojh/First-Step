import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-700.css'
import './index.css'
import './loading.css'
import TabApp from './TabApp.jsx'
import { AccountScreen, EnvironmentScreen, TermsScreen } from './Onboarding.jsx'
import introSprout from './assets/intro-sprout-v2.webp'
import {
  acceptTerms,
  authenticate,
  completeOnboarding,
  getResumeStep,
  readOnboardingState,
  setTerms,
  writeOnboardingState,
} from '../shared/onboardingState.js'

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
  const [onboarding, setOnboarding] = useState(() => readOnboardingState(window.localStorage))

  useEffect(() => {
    writeOnboardingState(window.localStorage, onboarding)
  }, [onboarding])

  useEffect(() => {
    if (screen !== 'loading') return undefined

    const timer = window.setTimeout(() => {
      setScreen('main')
    }, 3000)

    return () => window.clearTimeout(timer)
  }, [screen])

  if (screen === 'intro') {
    return <IntroScreen onStart={() => {
      const next = getResumeStep(onboarding)
      setScreen(next === 'complete' ? 'loading' : next)
    }} />
  }

  if (screen === 'terms') {
    return <TermsScreen
      terms={onboarding.terms}
      onChange={terms => setOnboarding(current => setTerms(current, terms))}
      onContinue={() => {
        setOnboarding(current => acceptTerms(current))
        setScreen('account')
      }}
      onBack={() => setScreen('intro')}
    />
  }

  if (screen === 'account') {
    return <AccountScreen
      initialAccount={onboarding.account}
      onAuthenticated={account => {
        setOnboarding(current => authenticate(current, account))
        setScreen('environment')
      }}
      onBack={() => setScreen('terms')}
    />
  }

  if (screen === 'environment') {
    return <EnvironmentScreen
      initialSelection={onboarding.environment}
      onContinue={environment => {
        setOnboarding(current => completeOnboarding(current, environment))
        setScreen('loading')
      }}
      onBack={() => setScreen('account')}
    />
  }

  if (screen === 'loading') {
    return <LoadingScreen />
  }

  return (
    <div className="app-enter">
      <TabApp unavailableEnvironment={onboarding.environment || []} />
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
