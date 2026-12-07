import { lazy, Suspense, useEffect, useState } from 'react'

const ScrollProgress = lazy(() => import('./components/ui/scroll-progress.tsx'))

export default function MobileCaseProgress({ sections }) {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 768px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 768px)')
    const update = () => setMobile(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return mobile ? (
    <Suspense fallback={null}>
      <ScrollProgress sections={sections} offset={160} />
    </Suspense>
  ) : null
}
