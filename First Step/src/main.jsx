import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import introFlower from './assets/intro-flower.webp'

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

function RootApp() {
  const [started, setStarted] = useState(false)

  if (!started) {
    return <IntroScreen onStart={() => setStarted(true)} />
  }

  return (
    <div className="app-enter">
      <App />
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
