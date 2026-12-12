import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import './CaseNavigation.css'

// Reserve distinct scroll positions for short final sections inside the real page.
function stripAnchors(sections) {
  const end = document.documentElement.scrollHeight - window.innerHeight
  const gap = Math.min(110, end / (sections.length - 1))
  const y = window.scrollY
  const anchors = sections.map(section => section.getBoundingClientRect().top + y - 140)
  anchors[anchors.length - 1] = end
  for (let i = anchors.length - 2; i > 0; i--) {
    anchors[i] = Math.min(anchors[i], anchors[i + 1] - gap)
  }
  anchors[0] = 0
  return anchors
}

export default function CaseNavigation({ navItems }) {
  const reduced = useReducedMotion()
  const strip = useRef(null)
  const navigationFrame = useRef(null)
  const [activeId, setActiveId] = useState(navItems[0].id)

  useEffect(() => {
    if (reduced) return
    const row = strip.current
    const buttons = Array.from(row.querySelectorAll('button'))
    let centers, radius
    const update = () => {
      const middle = row.scrollLeft + radius
      buttons.forEach((button, index) => {
        const distance = Math.abs(centers[index] - middle) / radius
        const edge = Math.min(1, Math.max(0, (distance - 0.39) / 0.61))
        const blur = edge * edge * 3.2
        button.style.setProperty('--label-filter', blur < 0.05 ? 'none' : `blur(${blur.toFixed(2)}px)`)
      })
    }
    const measure = () => {
      radius = row.clientWidth / 2
      centers = buttons.map(button => button.offsetLeft + button.offsetWidth / 2)
      update()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    buttons.forEach(button => observer.observe(button))
    measure()
    row.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      row.removeEventListener('scroll', update)
      buttons.forEach(button => button.style.removeProperty('--label-filter'))
    }
  }, [reduced, navItems])

  useEffect(() => {
    const sections = navItems.map(({ id }) => document.getElementById(id))
    const row = strip.current
    const buttons = Array.from(row.children)
    let frame = null
    const update = () => {
      frame = null
      if (navigationFrame.current !== null) return
      const y = window.scrollY
      const anchors = stripAnchors(sections)
      const next = anchors.findIndex(top => top > y + 0.5)
      const right = next < 0 ? anchors.length - 1 : next
      const left = Math.max(0, right - 1)
      // Keep long galleries centered until the next heading approaches.
      const span = Math.max(1, Math.min(anchors[right] - anchors[left], window.innerHeight * 0.7))
      const t = Math.min(1, Math.max(0, 1 - (anchors[right] - y) / span))
      const progress = reduced ? Math.round(t) : t * t * (3 - 2 * t)
      const center = button => button.offsetLeft + button.offsetWidth / 2
      const from = center(buttons[left])
      row.scrollLeft = from + (center(buttons[right]) - from) * progress - row.clientWidth / 2
      setActiveId(sections[t < 0.5 ? left : right].id)
    }
    const onScroll = () => {
      if (frame === null) frame = requestAnimationFrame(update)
    }
    const releasePick = event => {
      if (event.target.closest?.('.case-nav') || navigationFrame.current === null) return
      cancelAnimationFrame(navigationFrame.current)
      navigationFrame.current = null
      onScroll()
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    window.addEventListener('wheel', releasePick, { passive: true })
    window.addEventListener('touchstart', releasePick, { passive: true })
    window.addEventListener('keydown', releasePick)
    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(navigationFrame.current)
      navigationFrame.current = null
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('wheel', releasePick)
      window.removeEventListener('touchstart', releasePick)
      window.removeEventListener('keydown', releasePick)
    }
  }, [navItems, reduced])

  const handleNavigate = (id) => {
    setActiveId(id)
    const row = strip.current
    const index = navItems.findIndex(item => item.id === id)
    const button = row.children[index]
    const top = stripAnchors(navItems.map(item => document.getElementById(item.id)))[index]
    const left = button.offsetLeft + (button.offsetWidth - row.clientWidth) / 2
    const startY = window.scrollY
    const startX = row.scrollLeft
    cancelAnimationFrame(navigationFrame.current)

    // One timing curve keeps the strip and page in sync, even on a second tap.
    let start
    const step = now => {
      start ??= now
      const t = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / 460))
      const progress = t * t * (3 - 2 * t)
      window.scrollTo({ top: startY + (top - startY) * progress, behavior: 'instant' })
      row.scrollLeft = startX + (left - startX) * progress
      navigationFrame.current = t < 1 ? requestAnimationFrame(step) : null
    }
    if (reduced) step(0)
    else navigationFrame.current = requestAnimationFrame(step)
  }

  return (
    <nav className="case-nav case-strip" aria-label="Case sections" ref={strip}>
      {navItems.map(({ id, label }) => (
        <button key={id} aria-current={id === activeId ? 'location' : undefined}
          onClick={() => handleNavigate(id)}><span>{label}</span></button>
      ))}
    </nav>
  )
}
