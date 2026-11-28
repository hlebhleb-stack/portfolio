import { useEffect, useRef } from 'react'
import { createGlassRenderer } from './glassRenderer.js'
import { createGlassBackdrop } from './glassBackdrop.js'

const PADDING = 24

export default function LiquidGlassPanel() {
  const canvasRef = useRef(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const panel = canvas.parentElement
    let renderer = null
    let backdrop = null
    let width = 0
    let height = 0
    let frame = 0
    let unavailable = false
    const render = now => {
      if (unavailable) return
      const rect = panel.getBoundingClientRect()
      const nextWidth = panel.offsetWidth
      const nextHeight = panel.offsetHeight
      if (rect.width && rect.height) {
        if (nextWidth !== width || nextHeight !== height) {
          renderer?.dispose()
          width = nextWidth
          height = nextHeight
          renderer = createGlassRenderer(canvas, {
            width: width + PADDING * 2,
            height: height + PADDING * 2,
            lensWidth: width,
            lensHeight: height,
            // Use the cursor's exact optical defaults, without its added outline.
            outlineStrength: 0,
            preserveDrawingBuffer: true,
          })
          if (!renderer) { unavailable = true; return }
          backdrop = createGlassBackdrop(renderer.dpr, width + PADDING * 2, height + PADDING * 2, '.music-menu')
          panel.classList.add('has-liquid-glass')
        }
        renderer.render(backdrop.paint(rect.left + rect.width / 2, rect.top + rect.height / 2, now), 1, 1, now)
      }
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(frame)
      renderer?.dispose()
      panel.classList.remove('has-liquid-glass')
    }
  }, [])
  return <canvas ref={canvasRef} className="music-glass-canvas" aria-hidden="true" />
}
