import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './loading.css'
import TabApp from './TabApp.jsx'
import introFlower from './assets/intro-flower.webp'
import loadingSprout from './assets/loading-sprout.webp'

function IntroScreen({ onStart }) {
  return (
    <main className="intro-shell" aria-label="First Step 시작 화면">
      <section className="intro-hero" aria-hidden="true">
        <div className="intro-logo">
          <span>First Step</span>
          <span className="intro-leaf">🍃</span>
        </div>

        <div className="intro-illustration">
          <div className="intro-sun-glow" />
          <img src={introFlower} alt="" />
        </div>
      </section>

      <section className="intro-copy">
        <h1>
          작은 한 걸음에서<br />
          당신의 꽃이 자라기 시작해요.
        </h1>
        <p>씨앗 하나와 시작하는 나만의 이야기</p>
      </section>

      <div className="intro-actions">
        <button className="intro-start-button" type="button" onClick={onStart}>
          시작하기
        </button>
        <p className="intro-helper">준비가 되었을 때, 천천히</p>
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
