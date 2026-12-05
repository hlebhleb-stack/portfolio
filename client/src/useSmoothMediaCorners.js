import { useLayoutEffect, useRef } from 'react'
import { getSvgPath } from 'figma-squircle'

// One continuous contour clips the whole media frame, including Safari's
// composited video layer. Recalculate only when the frame changes size.
export default function useSmoothMediaCorners() {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || !CSS.supports('clip-path', 'path("M0 0H1V1H0Z")')) return
    const update = () => {
      const { width, height } = node.getBoundingClientRect()
      if (!width || !height) return
      const contour = getSvgPath({ width, height, cornerRadius: 16, cornerSmoothing: 0.6 })
      node.style.clipPath = `path('${contour}')`
      node.classList.add('smooth-media-clipped')
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => {
      observer.disconnect()
      node.style.removeProperty('clip-path')
      node.classList.remove('smooth-media-clipped')
    }
  }, [])
  return ref
}
