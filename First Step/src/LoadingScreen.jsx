import { useEffect, useState } from 'react'
import './loading.css'
import introSprout from './assets/intro-sprout-v2.webp'

export default function LoadingScreen() {
  // Avoid flashing the splash when data is already ready; never delay navigation.
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 150)
    return () => window.clearTimeout(timer)
  }, [])
  if (!visible) return null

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
