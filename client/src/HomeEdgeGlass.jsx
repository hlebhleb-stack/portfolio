import { Glass } from 'glisse'
import { useLayoutEffect, useRef, useState } from 'react'
import { getSvgPath } from 'figma-squircle'

const lensStyle = {
  '--lg-glass-depth': 0.55,
  '--lg-glass-bend': 1.7,
  '--lg-glass-dispersion': 1.4,
  '--lg-glass-zoom': 1.29,
  '--lg-blur': '0.7px',
  '--lg-filter': 'saturate(1)',
  '--lg-glass': 'transparent',
  '--lg-rim-shine': 0,
}

const intersects = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom

// Only the two shallow strips are copied. The scrolling DOM never receives a
// filter. Paint on scroll/content changes, with no continuously running capture.
function paintStrip(canvas, content, background) {
  const box = canvas.getBoundingClientRect()
  const items = [...content.querySelectorAll('img, .hero-title, .work-folder-label, .home-follow-text')]
    .map(node => ({ node, rect: node.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width && rect.height && intersects(rect, box))
  const density = Math.min(window.devicePixelRatio || 1, 1.5)
  const width = Math.max(1, Math.round(box.width * density))
  const height = Math.max(1, Math.round(box.height * density))
  const key = `${width}|${height}|${background}|${items.map(({ node, rect }) =>
    `${node.currentSrc || node.textContent}|${rect.x.toFixed(1)}|${rect.y.toFixed(1)}|${rect.width.toFixed(1)}|${rect.height.toFixed(1)}`
  ).join('|')}`
  if (canvas.dataset.frame === key) return items.length > 0
  canvas.dataset.frame = key
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const pen = canvas.getContext('2d')
  if (!pen) return false
  pen.setTransform(density, 0, 0, density, -box.left * density, -box.top * density)
  pen.fillStyle = background
  pen.fillRect(box.left, box.top, box.width, box.height)

  for (const { node, rect } of items) {
    const style = getComputedStyle(node)
    if (style.visibility === 'hidden' || Number(style.opacity) === 0) continue
    if (node instanceof HTMLImageElement) {
      if (!node.complete || !node.naturalWidth) {
        delete canvas.dataset.frame
        continue
      }
      pen.save()
      const portrait = node.closest('.home-social-portrait')
      if (portrait) {
        const frame = portrait.getBoundingClientRect()
        const contour = getSvgPath({ width: frame.width, height: frame.height, cornerRadius: 16, cornerSmoothing: 0.6 })
        pen.translate(frame.left, frame.top)
        pen.clip(new Path2D(contour))
        pen.translate(-frame.left, -frame.top)
      }
      pen.filter = style.filter
      pen.globalAlpha = Number(style.opacity)
      pen.drawImage(node, rect.left, rect.top, rect.width, rect.height)
      pen.restore()
      continue
    }

    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    while (walker.nextNode()) {
      const text = walker.currentNode
      if (!text.textContent.trim()) continue
      range.selectNodeContents(text)
      if (![...range.getClientRects()].some(part => part.width && intersects(part, box))) continue
      const parent = text.parentElement
      const font = getComputedStyle(parent)
      const link = parent.closest('a')
      const underlined = font.textDecorationLine.includes('underline') ||
        (link && getComputedStyle(link).textDecorationLine.includes('underline'))
      pen.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`
      pen.fillStyle = font.color
      pen.globalAlpha = Number(font.opacity)
      pen.textBaseline = 'alphabetic'
      const metrics = pen.measureText('Mg')
      const ascent = metrics.fontBoundingBoxAscent ?? parseFloat(font.fontSize) * 0.8
      const descent = metrics.fontBoundingBoxDescent ?? parseFloat(font.fontSize) * 0.2
      for (let i = 0; i < text.length; i++) {
        const char = text.textContent[i]
        if (/\s/.test(char)) continue
        range.setStart(text, i)
        range.setEnd(text, i + 1)
        const at = range.getBoundingClientRect()
        if (!at.width || !intersects(at, box)) continue
        const baseline = at.top + (at.height - ascent - descent) / 2 + ascent
        pen.fillText(char, at.left, baseline)
        if (underlined) pen.fillRect(at.left, baseline + 3, at.width, 1)
      }
    }
    pen.globalAlpha = 1
  }
  return items.length > 0
}

function EdgeLens({ side, contentRef, theme }) {
  const canvasRef = useRef(null)
  const [hasContent, setHasContent] = useState(false)
  const hadContent = useRef(false)

  useLayoutEffect(() => {
    const content = contentRef.current
    const canvas = canvasRef.current
    if (!content || !canvas) return
    let frame = 0
    let disposed = false
    const background = theme === 'dark' ? '#000000' : '#ffffff'
    const paint = () => {
      frame = 0
      if (disposed) return
      const next = paintStrip(canvas, content, background)
      if (next !== hadContent.current) {
        hadContent.current = next
        setHasContent(next)
      }
    }
    const schedule = () => { if (!disposed && !frame) frame = requestAnimationFrame(paint) }
    const changes = new MutationObserver(schedule)
    changes.observe(content, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'src'] })
    const size = new ResizeObserver(schedule)
    size.observe(canvas)
    content.addEventListener('scroll', schedule, { passive: true })
    content.addEventListener('load', schedule, true)
    window.addEventListener('resize', schedule, { passive: true })
    document.fonts.ready.then(schedule)
    // App applies the theme in its parent layout effect. Clear the old sample
    // immediately, then read text colours after that theme update has finished.
    delete canvas.dataset.frame
    const pen = canvas.getContext('2d')
    if (pen) {
      pen.save()
      pen.setTransform(1, 0, 0, 1, 0, 0)
      pen.fillStyle = background
      pen.fillRect(0, 0, canvas.width, canvas.height)
      pen.restore()
    }
    schedule()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      changes.disconnect()
      size.disconnect()
      content.removeEventListener('scroll', schedule)
      content.removeEventListener('load', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [contentRef, theme])

  return (
    <div className={`home-edge-wrap home-edge-wrap--${side}`} aria-hidden="true">
      <canvas ref={canvasRef} data-glisse-backdrop="" className="home-edge-backdrop" />
      {hasContent && <Glass className="home-edge-glass" style={lensStyle} />}
    </div>
  )
}

export default function HomeEdgeGlass({ contentRef, theme }) {
  return (
    <>
      <EdgeLens side="top" contentRef={contentRef} theme={theme} />
      <EdgeLens side="bottom" contentRef={contentRef} theme={theme} />
    </>
  )
}
