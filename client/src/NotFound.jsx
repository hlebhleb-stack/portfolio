import { Link } from 'react-router-dom'
import { lazy, Suspense, useState } from 'react'

const AsciiObject = lazy(() => import('./components/canvasui/AsciiObject.tsx'))

// Shown for any URL the site does not have: unknown top-level paths (App's
// catch-all route) and unknown case slugs (CasePage). Without it both used to
// render an empty page, since the home page is hidden on every path but '/'.
export default function NotFound({ theme }) {
  const [ready, setReady] = useState(false)
  const color = theme === 'dark' ? '#ffffff' : '#000000'
  return (
    <main className="not-found-page">
      <h1 className="hero-title" aria-label="404">
        <Link to="/" className="not-found-link" aria-label="404 — Back to home">
          <span className={`not-found-fallback${ready ? ' is-hidden' : ''}`} aria-hidden="true">404</span>
          <span className={`not-found-effect${ready ? ' is-ready' : ''}`} aria-hidden="true">
            <Suspense fallback={null}>
              <AsciiObject
                className="not-found-ascii"
                src="/assets/404.svg"
                colored={false}
                color={color}
                highlight="#ffffff"
                background=""
                cellSize={3}
                cellAspect={0.6}
                scale={2.3}
                yOffset={-0.3}
                floatIntensity={0.12}
                rotationIntensity={0.5}
                floatSpeed={1.3}
                orbit={false}
                zoom={false}
                roughness={0.7}
                onLoad={() => setReady(true)}
                onError={() => setReady(false)}
              />
            </Suspense>
          </span>
        </Link>
      </h1>
    </main>
  )
}
