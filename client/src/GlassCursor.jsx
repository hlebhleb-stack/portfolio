import { useEffect, useRef } from 'react'
import { createGlassRenderer, TILE_SIZE } from './glassRenderer.js'
import { createGlassBackdrop } from './glassBackdrop.js'

export default function GlassCursor() {
  const cursorRef = useRef(null)
  const canvasRef = useRef(null)

  useEffect(() => {
    const cursor = cursorRef.current
    const fine = matchMedia('(hover: hover) and (pointer: fine)')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let renderer = null
    let backdrop = null
    let frame = 0
    let visible = false
    let initialized = false
    let last = 0
    const sh = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 }
    const render = (now) => {
      if (!visible || !renderer) return
      const dt = Math.min(0.033, Math.max(0, (now - last) * 0.001))
      last = now
      if (reduced.matches) {
        sh.x = sh.tx; sh.y = sh.ty; sh.vx = sh.vy = 0
      } else {
        // A faster, almost critically damped spring makes targeting easier.
        const ax = (sh.tx - sh.x) * 420 - sh.vx * 40
        const ay = (sh.ty - sh.y) * 420 - sh.vy * 40
        sh.vx += ax * dt; sh.vy += ay * dt
        sh.x += sh.vx * dt; sh.y += sh.vy * dt
      }
      const x = sh.x * innerWidth
      const y = sh.y * innerHeight
      cursor.style.transform = `translate3d(${x - TILE_SIZE / 2}px, ${y - TILE_SIZE / 2}px, 0)`
      // Keep a little liquid motion, capped at 6% stretch and 3% compression.
      const stretchX = Math.min(1.06, Math.max(0.97, 1 + Math.abs(sh.vx) * 0.08 - Math.abs(sh.vy) * 0.03))
      const stretchY = Math.min(1.06, Math.max(0.97, 1 + Math.abs(sh.vy) * 0.08 - Math.abs(sh.vx) * 0.03))
      renderer.render(backdrop.paint(x, y, now), stretchX, stretchY, now)
      frame = requestAnimationFrame(render)
    }
    const move = (event) => {
      if (!fine.matches || event.pointerType === 'touch') return
      if (!renderer) {
        renderer = createGlassRenderer(canvasRef.current)
        if (!renderer) {
          document.documentElement.classList.add('glass-cursor-unavailable')
          return
        }
        backdrop = createGlassBackdrop(renderer.dpr)
      }
      sh.tx = event.clientX / innerWidth
      sh.ty = event.clientY / innerHeight
      if (!initialized || !visible) {
        sh.x = sh.tx; sh.y = sh.ty; sh.vx = sh.vy = 0
        initialized = true
      }
      if (!visible) {
        visible = true
        cursor.classList.add('is-visible')
        last = performance.now()
        frame = requestAnimationFrame(render)
      }
    }
    const hide = () => {
      visible = false
      cursor.classList.remove('is-visible')
      cancelAnimationFrame(frame)
    }
    const visibility = () => { if (document.hidden) hide() }
    const invalidate = () => backdrop?.invalidate()
    const observer = new MutationObserver(invalidate)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang'] })
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('blur', hide)
    window.addEventListener('resize', invalidate)
    document.addEventListener('scroll', invalidate, { capture: true, passive: true })
    document.addEventListener('visibilitychange', visibility)
    document.documentElement.addEventListener('pointerleave', hide)
    fine.addEventListener('change', hide)
    return () => {
      hide()
      observer.disconnect()
      renderer?.dispose()
      document.documentElement.classList.remove('glass-cursor-unavailable')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('blur', hide)
      window.removeEventListener('resize', invalidate)
      document.removeEventListener('scroll', invalidate, true)
      document.removeEventListener('visibilitychange', visibility)
      document.documentElement.removeEventListener('pointerleave', hide)
      fine.removeEventListener('change', hide)
    }
  }, [])

  return <div ref={cursorRef} className="custom-cursor" aria-hidden="true"><canvas ref={canvasRef} className="glass-cursor-canvas" /></div>
}
