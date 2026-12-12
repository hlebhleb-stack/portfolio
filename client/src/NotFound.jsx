import { TRACKS } from './tracks.js'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const prompt = <>guest<span className="terminal-detail">@portfolio</span> ~ % </>
const digits = [
  '██   ██  ██████  ██   ██',
  '██   ██ ██    ██ ██   ██',
  '███████ ██    ██ ███████',
  '     ██ ██    ██      ██',
  '     ██  ██████       ██',
].join('\n')

export default function NotFound() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const page = useRef(null)
  const screen = useRef(null)
  const audio = useRef(null)
  const [music, setMusic] = useState(false)
  const [status, setStatus] = useState('')
  const input = useRef(null)
  const [lines, setLines] = useState([])
  const [intro, setIntro] = useState(true)
  const [value, setValue] = useState('')
  const [index, setIndex] = useState(0)

  useLayoutEffect(() => {
    const root = page.current
    const node = screen.current
    const viewport = window.visualViewport
    const meta = document.querySelector('meta[name="viewport"]')
    const original = meta.content
    meta.content = original + ', viewport-fit=cover'

    // Safari shrinks the visual viewport for the keyboard, but not the layout viewport.
    const fit = () => {
      if (!viewport || viewport.scale !== 1) return
      root.style.height = viewport.height + 'px'
      root.style.top = viewport.offsetTop + 'px'
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    const observer = new ResizeObserver(() => {
      if (document.activeElement === input.current) node.scrollTop = node.scrollHeight
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      meta.content = original
    }
  }, [])

  useLayoutEffect(() => {
    screen.current.scrollTop = screen.current.scrollHeight
  }, [lines, status])

  function run(text) {
    const command = text.trim().toLowerCase().replace(/\s+/g, ' ')
    if (command === 'home') return navigate('/', { replace: true })

    const player = audio.current
    const track = TRACKS.find((item, i) => command === String(i + 1) || command === item.title.toLowerCase())
    let output = ''
    setStatus('')
    if (command === 'listen music') {
      setMusic(true)
      output = TRACKS.map((item, i) => `  ${i + 1}  ${item.title}`).join('\n')
        + '\nEnter a track number or title. Controls: pause, resume, stop.'
    } else if (music && track) {
      player.src = track.src
      player.play().catch(playError)
    } else if (music && ['pause', 'resume', 'stop'].includes(command)) {
      if (!player.src) output = 'Choose a track first.'
      else if (command === 'resume') player.play().catch(playError)
      else {
        player.pause()
        if (command === 'stop') player.currentTime = 0
        output = command === 'pause' ? 'Paused.' : 'Stopped.'
      }
    } else if (command) {
      output = `zsh: command not found: ${command.split(' ')[0]}\n` +
        (music ? 'Choose 1, 2, 3, pause, resume, stop or home.' : 'Try home or listen music.')
    }
    const next = [...lines, { text, output }].slice(-100)
    setLines(next)
    setIndex(next.length)
    setValue('')
    input.current.focus({ preventScroll: true })
  }

  function playError(error) {
    if (error.name !== 'AbortError') setStatus('Could not play this track. Choose another number.')
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const i = Math.max(0, Math.min(lines.length, index + (event.key === 'ArrowUp' ? -1 : 1)))
      setIndex(i)
      setValue(lines[i]?.text ?? '')
    } else if (event.ctrlKey && event.key === 'l') {
      event.preventDefault()
      setIntro(false)
      setLines([])
      setIndex(0)
      setStatus('')
    }
  }

  return (
    <main ref={page} className="not-found-page">
      <section className="terminal" aria-label="Terminal">
        <div className="terminal-screen" ref={screen} onClick={e => {
          if (e.target !== input.current && !window.getSelection()?.toString()) {
            input.current.focus({ preventScroll: true })
            screen.current.scrollTop = screen.current.scrollHeight
          }
        }}>
          {intro && <>
            <div>{prompt}open {pathname}</div>
            <pre aria-hidden="true">{digits}</pre>
            <h1>404 — Page not found</h1>
            <div className="terminal-hint">
              Type home<span className="terminal-detail"> to return home</span> or listen music<span className="terminal-detail"> to play a track</span>.
            </div>
          </>}
          <div role="log">
            {lines.map(({ text, output }, i) => (
              <div key={i}>
                {prompt}{text}
                {output && <div>{output}</div>}
              </div>
            ))}
          </div>
          <audio ref={audio} preload="none" onPlaying={e => {
            const track = TRACKS.find(item => e.currentTarget.src.endsWith(item.src))
            if (track) setStatus(`Playing: ${track.title}`)
          }} onEnded={() => setStatus('Track ended. Choose another number.')} />
          {status && <div role="status">{status}</div>}
          <form onSubmit={e => { e.preventDefault(); run(value) }}>
            <label htmlFor="terminal-command">{prompt}</label>
            <div className="terminal-input">
              <input id="terminal-command" ref={input} aria-label="Terminal command" placeholder=" "
                autoFocus={window.matchMedia('(pointer: fine)').matches}
                autoCorrect="off" autoCapitalize="none" autoComplete="off" spellCheck={false}
                value={value} maxLength={256} onChange={e => setValue(e.target.value)}
                onKeyDown={onKeyDown} enterKeyHint="go" />
            </div>
          </form>
        </div>
      </section>
    </main>
  )
}
