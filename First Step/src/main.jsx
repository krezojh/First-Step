import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-700.css'
import './index.css'
import './loading.css'
import TabApp from './TabApp.jsx'
import introSprout from './assets/intro-sprout-v2.webp'
import loadingSprout from './assets/loading-sprout.webp'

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
        <img className="loading-sprout" src={loadingSprout} alt="흙에서 자라는 작은 새싹" />
        <div className="loading-dots" role="status" aria-label="불러오는 중">
          <span className="loading-dot" />
          <span className="loading-dot" />
          <span className="loading-dot" />
        </div>
        <p className="loading-message">당신의 꽃을 만나러 가는 중이에요.</p>
      </div>

      <p className="loading-note">천천히 자라도 괜찮아 <span aria-hidden="true">🍃</span></p>
    </main>
  )
}

function RootApp() {
  const [screen, setScreen] = useState('intro')

  useEffect(() => {
    if (screen !== 'loading') return undefined

    const timer = window.setTimeout(() => {
      setScreen('main')
    }, 3000)

    return () => window.clearTimeout(timer)
  }, [screen])

  if (screen === 'intro') {
    return <IntroScreen onStart={() => setScreen('loading')} />
  }

  if (screen === 'loading') {
    return <LoadingScreen />
  }

  return (
    <div className="app-enter">
      <TabApp />
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
