import { Simple } from './components/ui/simple.tsx'
import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom'
import useDocumentMeta from './useDocumentMeta.js'
import { translations, LANGS } from './translations.jsx'
import MusicPlayer from './MusicPlayer.jsx'
import { MUSIC_PLAYER_ENABLED, LIQUID_GLASS_CURSOR_ENABLED, SECTION_INDICATORS_ENABLED } from './features.js'
import GlassCursor from './GlassCursor.jsx'
import NotFound from './NotFound.jsx'
import './App.css'

const loadCasePage = () => import('./CasePage.jsx')
const CasePage = lazy(loadCasePage)

function SocialPhoto({ lang }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (typeof IntersectionObserver === 'undefined') {
      node.src = '/assets/social-photo-960.webp'
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '300px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <img ref={ref} className="home-social-photo"
    src={visible ? '/assets/social-photo-960.webp' : undefined}
    srcSet={visible ? '/assets/social-photo-480.webp 480w, /assets/social-photo-960.webp 960w' : undefined}
    sizes="(max-width: 520px) calc(100vw - 40px), 480px"
    alt={lang === 'ru' ? 'Глеб Дихтиевский' : 'Gleb Dihtievsky'}
    width="3130" height="2075" decoding="async" />
}

const API_URL = import.meta.env.VITE_API_URL || ''

function getSessionId() {
  try {
    let id = sessionStorage.getItem('sid')
    if (!id) {
      id = (crypto.randomUUID && crypto.randomUUID()) ||
        Math.random().toString(36).slice(2) + Date.now().toString(36)
      sessionStorage.setItem('sid', id)
    }
    return id
  } catch {
    return ''
  }
}

function trackPage(page, lang) {
  fetch(`${API_URL}/api/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      page,
      screenWidth: window.innerWidth,
      lang: lang || (typeof document !== 'undefined' ? document.documentElement.lang : ''),
      sessionId: getSessionId(),
    }),
  }).catch(() => {})
}

function defaultWorkPosition(i, count) {
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 700
  if (isNarrow) {
    const spacing = 24
    const offset = (i - (count - 1) / 2) * spacing
    return { x: 50, y: 50 + offset }
  }
  const spacing = 16
  const offset = (i - (count - 1) / 2) * spacing
  return { x: 50 + offset, y: 50 }
}

function HomePage({ theme, setTheme, lang, setLang }) {
  const sectionsRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()
  const t = translations[lang]

  // Case-page nav arrows send you here from the first/last case, past either
  // end of the CASE_ORDER sequence — land on the works section instead of
  // the hero. Clear the state after acting on it so back/forward navigation
  // and reloads don't keep re-triggering the scroll.
  useEffect(() => {
    if (location.pathname === '/' && location.state?.scrollToWorks) {
      document.getElementById('works')?.scrollIntoView()
      navigate('/', { replace: true, state: {} })
    }
  }, [location, navigate])
  const [typed, setTyped] = useState('')
  const [caretPhase, setCaretPhase] = useState('typing')
  const [pressedWork, setPressedWork] = useState(null)
  const isPressed = (i) => location.pathname === '/' && pressedWork === i
  const worksContainerRef = useRef(null)
  const [workPositions, setWorkPositions] = useState({})
  const dragRef = useRef(null)
  const justDraggedRef = useRef(false)

  const getWorkPosition = (slug, i, count) =>
    workPositions[slug] || defaultWorkPosition(i, count)

  const handleWorkPointerDown = (e, slug, i, count) => {
    const container = worksContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const pos = getWorkPosition(slug, i, count)
    dragRef.current = {
      slug,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: pos.x,
      startY: pos.y,
      rectWidth: rect.width,
      rectHeight: rect.height,
      moved: false,
    }
    setPressedWork(i)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleWorkPointerMove = (e) => {
    const drag = dragRef.current
    if (!drag) return
    const dxClient = e.clientX - drag.startClientX
    const dyClient = e.clientY - drag.startClientY
    if (!drag.moved && (Math.abs(dxClient) > 4 || Math.abs(dyClient) > 4)) {
      drag.moved = true
    }
    const dxPct = (dxClient / drag.rectWidth) * 100
    const dyPct = (dyClient / drag.rectHeight) * 100
    const x = Math.min(92, Math.max(8, drag.startX + dxPct))
    const y = Math.min(88, Math.max(12, drag.startY + dyPct))
    setWorkPositions((prev) => ({ ...prev, [drag.slug]: { x, y } }))
  }

  const handleWorkPointerUp = () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    justDraggedRef.current = drag.moved
    setPressedWork(null)
  }

  const handleWorkClick = (e) => {
    if (justDraggedRef.current) {
      e.preventDefault()
      justDraggedRef.current = false
    }
  }

  useEffect(() => {
    const el = sectionsRef.current
    if (!el) return
    const saved = sessionStorage.getItem('homeScrollY')
    if (saved !== null) {
      const prev = el.style.scrollBehavior
      el.style.scrollBehavior = 'auto'
      el.scrollTop = parseFloat(saved)
      el.style.scrollBehavior = prev
    }
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        sessionStorage.setItem('homeScrollY', String(el.scrollTop))
      })
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  // One observer for all three snap sections: it drives both the socials
  // colour switch and the scroll dots on the left.
  const sectionEls = useRef([])
  const [activeSection, setActiveSection] = useState(0)
  const onSocials = activeSection === 2
  useEffect(() => {
    const root = sectionsRef.current
    const targets = sectionEls.current.filter(Boolean)
    if (!root || targets.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const i = targets.indexOf(entry.target)
          if (i !== -1) setActiveSection(i)
        })
      },
      { root, threshold: 0.5 }
    )
    targets.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  const goToSection = (i) => {
    sectionEls.current[i]?.scrollIntoView({ behavior: 'smooth' })
  }

  const langRef = useRef(lang)
  useEffect(() => { langRef.current = lang }, [lang])
  const prevPathRef = useRef(null)
  useEffect(() => {
    const prev = prevPathRef.current
    prevPathRef.current = location.pathname
    if (location.pathname === '/' && prev !== '/') {
      trackPage('/', langRef.current)
    }
  }, [location.pathname])

  useEffect(() => {
    const heroText = t.heroText
    const startDelay = 250
    const charInterval = 28
    let i = 0
    // All three timers are cleared on cleanup: switching language mid-typing
    // used to leave the old interval running next to the new one, so the two
    // strings overwrote each other letter by letter.
    let id = 0
    let hide = 0
    const start = setTimeout(() => {
      setTyped('')
      setCaretPhase('typing')
      id = setInterval(() => {
        i += 1
        setTyped(heroText.slice(0, i))
        if (i >= heroText.length) {
          clearInterval(id)
          setCaretPhase('blinking')
          hide = setTimeout(() => setCaretPhase('hidden'), 1500)
        }
      }, charInterval)
    }, startDelay)
    return () => {
      clearTimeout(start)
      clearInterval(id)
      clearTimeout(hide)
    }
  }, [t.heroText])

  const works = [
    { company: 'Colb.finance', slug: 'colb-finance' },
    { company: 'Sova Labs', slug: 'sova-labs' },
    { company: 'Re Protocol', slug: 're-protocol' },
  ]

  return (
    <div className={`home-page${onSocials ? ' home-page--socials' : ''}`}>
      {/* Header (fixed) */}
      <header className="header home-header">
      <div className="header-row">
        <div className="lang-toggle">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              className={`lang-btn${lang === l.code ? ' active' : ''}`}
              onClick={() => setLang(l.code)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <Simple
          className="theme-toggle-btn"
          toggled={theme === 'dark'}
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
        />
        {MUSIC_PLAYER_ENABLED && <MusicPlayer />}
      </div>
      </header>

      {/* Snap-scroll sections */}
      <main className="home-sections" ref={sectionsRef}>
        {/* Section 1 — hero */}
        <section className="home-section home-section-photo" ref={(el) => { sectionEls.current[0] = el }}>
          <div className="hero">
            <h1 className="hero-title">
              {lang === 'en' ? (
                <>
                  <span className="hero-desktop-copy">{typed}</span>
                  <span className="hero-mobile-copy">{typed.replace(/\n/g, ' ').replace('brands. ', 'brands.\n').replace('campaign ', 'campaign\n')}</span>
                </>
              ) : typed.split(/(Дизайнер цифровых|материалы бренда)/g).map((part, index) => (
                <span key={index} className={index % 2 ? 'hero-phrase' : undefined}>{part}</span>
              ))}
              {caretPhase !== 'hidden' && (
                <span
                  className={`hero-caret${caretPhase === 'blinking' ? ' is-blinking' : ''}`}
                  aria-hidden="true"
                />
              )}
            </h1>
          </div>
        </section>

        {/* Section 2 — works (freely draggable folder icons) */}
        <section className="home-section home-section-works" id="works" ref={(el) => { sectionEls.current[1] = el }}>
          <div className="works-folders" ref={worksContainerRef}>
            {works.map((work, i) => {
              const pos = getWorkPosition(work.slug, i, works.length)
              return (
                <Link
                  key={i}
                  to={`/case/${work.slug}`}
                  onMouseEnter={loadCasePage}
                  onFocus={loadCasePage}
                  className={`work-folder${isPressed(i) ? ' is-pressed' : ''}`}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  draggable="false"
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleWorkPointerDown(e, work.slug, i, works.length)}
                  onPointerMove={handleWorkPointerMove}
                  onPointerUp={handleWorkPointerUp}
                  onPointerCancel={handleWorkPointerUp}
                  onClick={handleWorkClick}
                >
                  <img src="/assets/folder-ios.png?v=blue" alt="" className="work-folder-icon" draggable="false" />
                  <span className="work-folder-label">{work.company}</span>
                </Link>
              )
            })}
          </div>
        </section>

        {/* Section 3 — socials */}
        <section className="home-section home-section-socials" id="links" ref={(el) => { sectionEls.current[2] = el }}>
          <div className="home-social-portrait">
            <SocialPhoto lang={lang} />
            <p className="home-follow-text">{t.followText}</p>
          </div>
        </section>
      </main>

      {/* Section indicator (fixed, left) */}
      {SECTION_INDICATORS_ENABLED && <nav className="scroll-squares" aria-label="Sections">
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            type="button"
            className={`scroll-square${activeSection === i ? ' is-active' : ''}`}
            onClick={() => goToSection(i)}
            aria-label={`Section ${i + 1}`}
            aria-current={activeSection === i ? 'true' : undefined}
          />
        ))}
      </nav>}

      {/* Footer (fixed) */}
      <footer className="footer home-footer">
        <a href={`/assets/cv-${lang}.pdf`} target="_blank" rel="noopener noreferrer" className="footer-cv">{t.cv}</a>
        <a href="mailto:glebaaagleb@gmail.com" className="footer-email">
          glebaaagleb@gmail.com
        </a>
      </footer>
    </div>
  )
}

function App() {
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('system-cursor', !LIQUID_GLASS_CURSOR_ENABLED)
    return () => document.documentElement.classList.remove('system-cursor')
  }, [])
  // Starts from the system setting (index.html has already painted it, so
  // there is no flash) and keeps following it until the visitor picks a theme
  // with the toggle. That pick is not stored: a reload goes back to the system.
  const [theme, setThemeState] = useState('light')
  const setTheme = (next) => {
    setThemeState(next)
  }
  const [lang, setLangState] = useState(() => {
    if (typeof window === 'undefined') return 'en'
    const stored = window.localStorage.getItem('lang')
    return translations[stored] ? stored : 'en'
  })
  const setLang = (l) => {
    setLangState(l)
    try { window.localStorage.setItem('lang', l) } catch { /* ignore */ }
  }
  const location = useLocation()

  useDocumentMeta(location.pathname, lang)

  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
    // Explicitly instant: html carries scroll-behavior: smooth, which would
    // otherwise animate this reset and make a case-to-case navigation look
    // like the reader scrolled there themselves.
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  // Every element recolours in the same frame. The colour transitions around
  // the site run at different speeds (0.15s to 0.4s) and the gradient bands
  // cannot transition at all, so letting them play made the switch flicker.
  // Layout effect, so the new icon never paints a frame before its colours.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    root.setAttribute('data-theme', theme)
    // Reading a computed style forces the recolour to happen now, while
    // transitions are still off; removing the class afterwards animates nothing.
    void window.getComputedStyle(root).color
    root.classList.remove('theme-switching')
  }, [theme])

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang)
  }, [lang])

  const isHome = location.pathname === '/'

  return (
    <>
      {LIQUID_GLASS_CURSOR_ENABLED && <GlassCursor />}
      <div className={`page-transition home-wrap${isHome ? '' : ' is-hidden'}`}>
        <HomePage theme={theme} setTheme={setTheme} lang={lang} setLang={setLang} />
      </div>
      <Routes>
        <Route path="/case/:slug" element={
          <div className="page-transition" key={location.pathname}>
            <Suspense fallback={<div className="page" aria-busy="true" />}>
              <CasePage theme={theme} setTheme={setTheme} lang={lang} setLang={setLang} />
            </Suspense>
          </div>
        } />
        {/* HomePage lives outside <Routes> (it stays mounted behind case
            pages), so '/' needs an explicit no-op route or the catch-all
            below would render on top of it. */}
        <Route path="/" element={null} />
        <Route path="*" element={
          <div className="page-transition" key={location.pathname}>
            <NotFound lang={lang} />
          </div>
        } />
      </Routes>
    </>
  )
}

export default App
