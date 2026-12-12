import { useEffect, useRef } from 'react'

const glyphs = '#%&+*=~:;!?<>/[]{}@01$^'
const tailLength = 12
const spacing = 15
const lifetime = 310
const burstSize = 16
const maxBursts = 10

function paint(point, time, opacity) {
  point.el.style.opacity = String(opacity)
  if (opacity <= 0) return
  if (time >= point.changeAt) {
    // Random non-zero step so a refresh always changes the glyph.
    point.index = (point.index + 1 + Math.floor(Math.random() * (glyphs.length - 1))) % glyphs.length
    point.el.textContent = glyphs[point.index]
    point.changeAt = time + 45 + Math.random() * 55
  }
  point.el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
}

export default function AsciiTrail() {
  const trail = useRef(null)

  useEffect(() => {
    const media = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    const pool = Array.from(trail.current.children, el => ({
      el, x: 0, y: 0, changeAt: 0, index: 0, duration: 0,
    }))
    const points = pool.slice(0, tailLength)
    const sparks = pool.slice(tailLength)
    let nextSpark = 0
    const cursor = { x: 0, y: 0 }
    let frame = 0
    let nextPoint = 0
    let travelled = 0
    let lastMove = -Infinity

    function hideTrail() {
      lastMove = -Infinity
      travelled = 0
      for (const point of points) {
        point.start = undefined
        point.el.style.opacity = '0'
      }
    }

    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
      hideTrail()
      for (const spark of sparks) {
        spark.duration = 0
        spark.el.style.opacity = '0'
      }
    }

    function draw(time) {
      frame = 0
      let active = false
      for (const point of points) {
        if (point.start === undefined) continue
        const age = Math.max(0, time - point.start) / lifetime
        const distance = (travelled - point.at) / (spacing * tailLength)
        if (age >= 1 || distance >= 1) {
          point.start = undefined
          point.el.style.opacity = '0'
          continue
        }
        active = true
        const gap = Math.hypot(cursor.x - point.x, cursor.y - point.y)
        const clearTip = Math.min(1, Math.max(0, (gap - 8) / 7))
        paint(point, time, .86 * clearTip * (1 - age) ** 1.5 * (1 - distance))
      }

      for (const spark of sparks) {
        if (!spark.duration) continue
        const t = Math.max(0, (time - spark.start) / spark.duration)
        if (t >= 1) {
          spark.duration = 0
          spark.el.style.opacity = '0'
          continue
        }
        active = true
        const distance = 1 - (1 - t) ** 3
        spark.x = spark.originX + spark.dx * distance
        spark.y = spark.originY + spark.dy * distance + 24 * t * t
        paint(spark, time, .9 * (1 - t * t))
      }
      if (active) frame = requestAnimationFrame(draw)
    }

    function isBackground(target) {
      if (target.closest('a, button, input, label, textarea, select, [role="button"], [contenteditable], img, video, canvas, svg, .colb-media-item, .home-social-portrait, form')) return false
      return !Array.from(target.childNodes).some(node => node.nodeType === 3 && node.textContent.trim())
    }

    // Only mousedown carries the click count. Keep native selection on actual text.
    function preventBackgroundSelection(event) {
      if (event.button === 0 && event.detail > 1 && isBackground(event.target)) {
        event.preventDefault()
      }
    }

    function press(event) {
      hideTrail()
      // Handle each press before the browser selects text on double/triple clicks.
      if (!media.matches || event.defaultPrevented || event.button !== 0 || event.pointerType !== 'mouse') return
      if (!isBackground(event.target)) return

      const start = performance.now()
      const rotation = Math.random() * 2 * Math.PI
      for (let i = 0; i < burstSize; i++) {
        const angle = rotation + (i + Math.random() * .6) * 2 * Math.PI / burstSize
        const radius = 44 + Math.random() * 78
        const spark = sparks[nextSpark]
        nextSpark = (nextSpark + 1) % sparks.length
        Object.assign(spark, {
          start, duration: 450 + Math.random() * 280, changeAt: 0,
          originX: event.clientX, originY: event.clientY,
          dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius,
        })
      }
      if (!frame) frame = requestAnimationFrame(draw)
    }

    function move(event) {
      if (!media.matches || event.pointerType !== 'mouse' || event.buttons) return
      const now = performance.now()
      const dx = event.clientX - cursor.x
      const dy = event.clientY - cursor.y
      const length = Math.hypot(dx, dy)
      // Sample the pointer path at even intervals. Each glyph stays where it fell.
      if (now - lastMove < lifetime && length > 0) {
        const end = travelled + length
        const first = Math.max(Math.ceil(travelled / spacing), Math.ceil(end / spacing) - tailLength)
        for (let at = first * spacing; at < end; at += spacing) {
          const point = points[nextPoint]
          nextPoint = (nextPoint + 1) % tailLength
          const t = (at - travelled) / length
          point.x = cursor.x + dx * t
          point.y = cursor.y + dy * t
          point.start = lastMove + (now - lastMove) * t
          point.at = at
          point.changeAt = 0
        }
        travelled = end
      } else if (now - lastMove >= lifetime) {
        hideTrail()
      }
      cursor.x = event.clientX
      cursor.y = event.clientY
      lastMove = now
      if (!frame) frame = requestAnimationFrame(draw)
    }

    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', press)
    window.addEventListener('mousedown', preventBackgroundSelection)
    window.addEventListener('blur', stop)
    document.documentElement.addEventListener('pointerleave', stop)
    media.addEventListener('change', stop)
    return () => {
      stop()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('mousedown', preventBackgroundSelection)
      window.removeEventListener('blur', stop)
      document.documentElement.removeEventListener('pointerleave', stop)
      media.removeEventListener('change', stop)
    }
  }, [])

  return (
    <div className="ascii-trail" ref={trail} aria-hidden="true">
      {Array.from({ length: tailLength + burstSize * maxBursts }, (_, i) => <span key={i} />)}
    </div>
  )
}
