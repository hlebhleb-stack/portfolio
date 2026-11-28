import { TILE_SIZE } from './glassRenderer.js'

const SELECTOR = 'h1,h2,h3,p,a,button,img,video,svg,.music-glass-canvas,.home-follow-text,.work-folder-label,.colb-section-label'

export function createGlassBackdrop(dpr, width = TILE_SIZE, height = TILE_SIZE, excludeSelector = null) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  let candidates = []
  let refreshAt = 0
  let textCache = new WeakMap()
  const svgCache = new WeakMap()
  const photos = new Map()

  function imageFor(url) {
    if (!photos.has(url)) {
      const image = new Image()
      image.src = url
      photos.set(url, image)
    }
    return photos.get(url)
  }

  function paintMedia(image, rect, fit = 'fill', position = '50% 50%') {
    const width = image.videoWidth || image.naturalWidth || image.width
    const height = image.videoHeight || image.naturalHeight || image.height
    if (!width || !height) return
    if (fit !== 'cover' && fit !== 'contain') {
      ctx.drawImage(image, rect.left, rect.top, rect.width, rect.height)
      return
    }
    const ratio = (fit === 'cover' ? Math.max : Math.min)(rect.width / width, rect.height / height)
    const parts = position.split(' ')
    const factor = value => value === 'bottom' || value === 'right' ? 1 : value === 'top' || value === 'left' ? 0 : value?.endsWith('%') ? parseFloat(value) / 100 : 0.5
    const dx = (rect.width - width * ratio) * factor(parts[0])
    const dy = (rect.height - height * ratio) * factor(parts[1])
    ctx.save()
    ctx.beginPath()
    ctx.rect(rect.left, rect.top, rect.width, rect.height)
    ctx.clip()
    ctx.drawImage(image, rect.left + dx, rect.top + dy, width * ratio, height * ratio)
    ctx.restore()
  }

  function paintText(element, rect, now) {
    const key = `${element.textContent}|${rect.width}|${rect.height}|${document.documentElement.dataset.theme}`
    let layout = textCache.get(element)
    if (!layout || layout.key !== key || now - layout.time > 500) {
      const words = []
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let node
      while ((node = walker.nextNode())) {
        const parent = node.parentElement
        if (!parent || parent.closest('svg') || !node.textContent.trim()) continue
        const style = getComputedStyle(parent)
        if (style.visibility === 'hidden' || style.display === 'none') continue
        const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        ctx.font = font
        const metrics = ctx.measureText('Hg')
        const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent
        const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent
        for (const match of node.textContent.matchAll(/\S+/g)) {
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const r = range.getBoundingClientRect()
          if (!r.width || !r.height) continue
          let text = match[0]
          if (style.textTransform === 'uppercase') text = text.toUpperCase()
          if (style.textTransform === 'lowercase') text = text.toLowerCase()
          words.push({ text, font, color: style.color, spacing: style.letterSpacing, underline: style.textDecorationLine.includes('underline'), x: r.left - rect.left, y: r.top - rect.top + (r.height - ascent - descent) / 2 + ascent, width: r.width })
        }
      }
      layout = { key, words, time: now }
      textCache.set(element, layout)
    }
    // Native selection is a browser-painted overlay, absent from DOM text.
    // Include its live geometry and colors in the optical backdrop as well.
    const selection = window.getSelection()
    const selectionRects = []
    if (selection && !selection.isCollapsed) {
      for (let index = 0; index < selection.rangeCount; index++) {
        const selectedRange = selection.getRangeAt(index)
        if (selectedRange.intersectsNode(element)) selectionRects.push(...selectedRange.getClientRects())
      }
    }
    const selectionStyle = selectionRects.length ? getComputedStyle(element, '::selection') : null
    if (selectionStyle) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(rect.left, rect.top, rect.width, rect.height)
      ctx.clip()
      ctx.fillStyle = selectionStyle.backgroundColor
      for (const selected of selectionRects) ctx.fillRect(selected.left, selected.top, selected.width, selected.height)
      ctx.restore()
    }
    const drawWords = (color) => {
      for (const word of layout.words) {
        ctx.font = word.font
        ctx.fillStyle = color || word.color
        ctx.letterSpacing = word.spacing === 'normal' ? '0px' : word.spacing
        ctx.fillText(word.text, rect.left + word.x, rect.top + word.y)
        if (word.underline) ctx.fillRect(rect.left + word.x, rect.top + word.y + 2, word.width, 0.7)
      }
    }
    drawWords()
    if (selectionStyle) {
      ctx.save()
      ctx.beginPath()
      for (const selected of selectionRects) ctx.rect(selected.left, selected.top, selected.width, selected.height)
      ctx.clip()
      drawWords(selectionStyle.color)
      ctx.restore()
    }
  }

  function paintSvg(source, rect) {
    const color = getComputedStyle(source).color
    const key = `${source.outerHTML}|${color}`
    let cached = svgCache.get(source)
    if (!cached || cached.key !== key) {
      const clone = source.cloneNode(true)
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      clone.setAttribute('width', rect.width)
      clone.setAttribute('height', rect.height)
      const originals = [source, ...source.querySelectorAll('*')]
      const copies = [clone, ...clone.querySelectorAll('*')]
      originals.forEach((node, index) => {
        const style = getComputedStyle(node)
        for (const property of ['fill', 'stroke', 'stroke-width', 'opacity']) copies[index].style.setProperty(property, style.getPropertyValue(property))
      })
      const image = new Image()
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
      cached = { key, image }
      svgCache.set(source, cached)
    }
    if (cached.image.complete && cached.image.naturalWidth) ctx.drawImage(cached.image, rect.left, rect.top, rect.width, rect.height)
  }

  return {
    invalidate() { refreshAt = 0; textCache = new WeakMap() },
    paint(x, y, now) {
      if (now >= refreshAt) {
        candidates = [...document.querySelectorAll(SELECTOR)].filter(el => !el.closest('.custom-cursor') && !(excludeSelector && el.closest(excludeSelector)) && !el.closest('svg')?.parentElement?.closest('svg'))
        refreshAt = now + 250
      }
      const left = x - width / 2
      const top = y - height / 2
      ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr)
      ctx.globalAlpha = 1
      ctx.filter = 'none'
      ctx.fillStyle = getComputedStyle(document.body).backgroundColor
      ctx.fillRect(left, top, width, height)
      const social = document.querySelector('.home-section-socials')
      const socialRect = social?.getBoundingClientRect()
      if (socialRect && top < socialRect.bottom && top + height > socialRect.top) {
        const pseudo = getComputedStyle(social, '::before')
        const url = pseudo.backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1]
        if (url) {
          const image = imageFor(url)
          if (image.complete && image.naturalWidth) paintMedia(image, { left: 0, top: socialRect.top, width: innerWidth, height: socialRect.height }, 'cover', pseudo.backgroundPosition)
        }
      }
      const visible = candidates.map(element => ({ element, rect: element.getBoundingClientRect() })).filter(({ rect }) => rect.width && rect.height && rect.right > left && rect.left < left + width && rect.bottom > top && rect.top < top + height)
      for (const { element, rect } of visible) {
        const media = element instanceof HTMLImageElement || element instanceof HTMLVideoElement || element instanceof SVGSVGElement || element instanceof HTMLCanvasElement
        const style = getComputedStyle(element)
        if (style.visibility === 'hidden' || +style.opacity === 0) continue
        if (!media && visible.some(({ element: parent }) => parent !== element && parent.contains(element))) continue
        ctx.save()
        ctx.globalAlpha = +style.opacity
        if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          ctx.fillStyle = style.backgroundColor
          ctx.beginPath()
          ctx.roundRect(rect.left, rect.top, rect.width, rect.height, Math.min(parseFloat(style.borderRadius) || 0, rect.width / 2, rect.height / 2))
          ctx.fill()
        }
        if (element instanceof HTMLImageElement && element.complete && element.naturalWidth) {
          ctx.filter = style.filter
          paintMedia(element, rect, style.objectFit, style.objectPosition)
        } else if (element instanceof HTMLVideoElement && element.readyState >= 2) {
          paintMedia(element, rect, style.objectFit, style.objectPosition)
        } else if (element instanceof HTMLCanvasElement && element.width && element.height) {
          ctx.drawImage(element, rect.left, rect.top, rect.width, rect.height)
        } else if (element instanceof SVGSVGElement) {
          paintSvg(element, rect)
        } else if (!media) paintText(element, rect, now)
        ctx.restore()
      }
      return canvas
    },
  }
}
