import { useEffect, useRef, useState } from 'react'
import LiquidGlassPanel from './LiquidGlassPanel.jsx'

const TRACKS = [
  {
    id: 'glasshouse',
    title: 'Life in a Glasshouse',
    icon: '/assets/radiohead-glasshouse.png',
    src: '/assets/radiohead-glasshouse.mp3',
  },
  {
    id: 'exitmusic',
    title: 'Exit Music (For a Film)',
    icon: '/assets/radiohead-exitmusic.png',
    src: '/assets/radiohead-exitmusic.mp3',
  },
  {
    id: 'dumb',
    title: 'Dumb',
    icon: '/assets/nirvana-dumb.png',
    src: '/assets/nirvana-dumb.mp3',
  },
]

let sharedAudio = null
function getAudio() {
  if (!sharedAudio) sharedAudio = new Audio()
  return sharedAudio
}

function findTrackIdForAudio(audio) {
  if (!audio.src) return null
  const track = TRACKS.find((t) => audio.src.endsWith(t.src))
  return track ? track.id : null
}

// Case-page videos and the header music share one audio "channel" — only one
// should be audible at a time. Pausing music (see pauseMusicIfVideoAudible
// below) is driven by watching actual video state rather than reacting only
// to mute-button clicks, so it also catches a video resuming on its own
// (e.g. scrolling an already-unmuted video back into view). Resuming music
// instead goes through an explicit event dispatched directly from the
// mute-button click handler (see the 'video-muted' listener below) — Safari
// requires a real user gesture for a programmatic play(), and the native
// media events this watcher listens for fire via a queued task, which can
// arrive too late to still count as gesture-triggered.
// pausedByVideo itself lives at module scope, and installVideoWatcher below
// installs its listener once, because two MusicPlayer instances are mounted
// at once (Home stays mounted with display:none behind case pages) — per-
// instance state would let each keep its own "did I pause it" flag and race.
let pausedByVideo = false
let videoWatcherInstalled = false

function anyVideoAudible() {
  const videos = document.querySelectorAll('video')
  for (const v of videos) {
    if (!v.paused && !v.muted && v.volume > 0) return true
  }
  return false
}

// Pausing never needs a user gesture, so this direction is safe to drive
// from the native, asynchronously-queued media events — it also catches a
// video resuming on its own (e.g. scrolling an already-unmuted video back
// into view), not just direct mute-button clicks.
// The resume half runs from here too, as a best-effort fallback for the
// cases no click handler covers (an unmuted video scrolling out of view and
// pausing itself). Browsers that demand a gesture will reject that play()
// and the button's own 'video-muted' event stays the reliable path.
function syncMusicToVideos() {
  const audio = getAudio()
  if (!audio.src) return
  if (anyVideoAudible()) {
    if (!audio.paused) {
      pausedByVideo = true
      audio.pause()
    }
  } else if (pausedByVideo && audio.paused) {
    pausedByVideo = false
    audio.play().catch(() => {
      // Rejected for want of a user gesture — leave the flag set so the
      // mute button's synchronous handler can still pick it back up.
      pausedByVideo = true
    })
  }
}

function setPausedByVideo(value) {
  pausedByVideo = value
}

function installVideoWatcher() {
  if (videoWatcherInstalled || typeof document === 'undefined') return
  videoWatcherInstalled = true
  // play/pause/volumechange don't bubble, so listen on the capturing phase
  // at the document to catch them from any video regardless of nesting.
  document.addEventListener('play', syncMusicToVideos, true)
  document.addEventListener('pause', syncMusicToVideos, true)
  document.addEventListener('volumechange', syncMusicToVideos, true)
}

export default function MusicPlayer() {
  // 'closed' -> not in DOM. 'entering' -> just mounted, about to transition to open on
  // the next frame. 'open' -> resting open state. 'closing' -> transitioning out.
  const [menuPhase, setMenuPhase] = useState('closed')
  // The audio element is a module-level singleton that survives navigation between
  // pages, but each mounted MusicPlayer (Home, CasePage) starts with fresh state —
  // read the singleton's actual src/paused status instead of assuming nothing is
  // playing, so the header icon doesn't fall back to the plain vinyl on navigation.
  const [currentId, setCurrentId] = useState(() => findTrackIdForAudio(getAudio()))
  const [isPlaying, setIsPlaying] = useState(() => {
    const audio = getAudio()
    return Boolean(audio.src) && !audio.paused && !audio.ended
  })
  const [progress, setProgress] = useState(() => {
    const audio = getAudio()
    return audio.duration ? audio.currentTime / audio.duration : 0
  })
  const wrapRef = useRef(null)
  const menuRef = useRef(null)
  const springRef = useRef({ value: 0, velocity: 0 })

  useEffect(() => {
    installVideoWatcher()
    // Disabled players never mount, so they also never preload music assets.
    TRACKS.forEach((track) => {
      const img = new Image()
      img.src = track.icon
    })
  }, [])

  // Resuming needs a real user gesture (Safari blocks a bare programmatic
  // play() otherwise) — CasePage dispatches this synchronously from the
  // video's own mute-button click handler, so this listener runs within
  // that same gesture instead of via the async native 'volumechange' event.
  useEffect(() => {
    const onVideoMuted = () => {
      if (!pausedByVideo) return
      // Another video may still be audible (the click only silenced this
      // one) — in that case the music stays paused and keeps its flag.
      if (anyVideoAudible()) return
      pausedByVideo = false
      const audio = getAudio()
      if (audio.src) audio.play().catch(() => { pausedByVideo = true })
    }
    window.addEventListener('video-muted', onVideoMuted)
    return () => window.removeEventListener('video-muted', onVideoMuted)
  }, [])

  const openMenu = () => {
    setMenuPhase('entering')
  }

  const closeMenu = () => {
    setMenuPhase((phase) => (phase === 'closed' ? 'closed' : 'closing'))
  }

  // One continuous spring in both directions. Reopening during a close
  // preserves position and velocity instead of restarting a CSS keyframe.
  useEffect(() => {
    if (menuPhase === 'closed') {
      springRef.current = { value: 0, velocity: 0 }
      return
    }
    const node = menuRef.current
    const target = menuPhase === 'closing' ? 0 : 1
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let last = performance.now()
    const animate = now => {
      const dt = Math.min(0.033, (now - last) * 0.001)
      last = now
      const spring = springRef.current
      if (reduced) {
        spring.value = target
        spring.velocity = 0
      } else {
        const acceleration = (target - spring.value) * 170 - spring.velocity * 18
        spring.velocity += acceleration * dt
        spring.value += spring.velocity * dt
      }
      const p = spring.value
      const stretch = Math.max(-0.035, Math.min(0.035, spring.velocity * 0.006))
      node.style.transform = `translate3d(-50%, ${-12 * (1 - p)}px, 0) scale(${0.78 + 0.22 * p + stretch}, ${0.58 + 0.42 * p - stretch})`
      node.style.opacity = `${Math.min(1, Math.max(0, p))}`
      if (Math.abs(target - p) < 0.001 && Math.abs(spring.velocity) < 0.01) {
        spring.value = target
        spring.velocity = 0
        if (target === 0) setMenuPhase('closed')
        else if (menuPhase === 'entering') setMenuPhase('open')
        if (target === 1) {
          node.style.transform = 'translate3d(-50%, 0, 0) scale(1, 1)'
          node.style.opacity = '1'
        }
        return
      }
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [menuPhase])

  useEffect(() => {
    const audio = getAudio()
    const onEnded = () => {
      setIsPlaying(false)
      setCurrentId(null)
      setProgress(0)
    }
    const onPause = () => setIsPlaying(false)
    const onPlay = () => setIsPlaying(true)
    const onTimeUpdate = () => {
      setProgress(audio.duration ? audio.currentTime / audio.duration : 0)
    }
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('timeupdate', onTimeUpdate)
    return () => {
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('timeupdate', onTimeUpdate)
    }
  }, [])

  useEffect(() => {
    if (menuPhase === 'closed') return
    const onClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        closeMenu()
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [menuPhase])

  const handleSelectTrack = (track) => {
    const audio = getAudio()
    // Picking a track always wins: silence any currently-audible video
    // first so the sync watcher won't immediately re-pause the music we're
    // about to start.
    if (anyVideoAudible()) {
      window.dispatchEvent(new CustomEvent('silence-videos'))
    }
    setPausedByVideo(false)
    if (currentId === track.id) {
      if (isPlaying) {
        audio.pause()
      } else {
        audio.play().catch(() => {})
      }
    } else {
      audio.src = track.src
      setCurrentId(track.id)
      setProgress(0)
      audio.play().catch(() => {})
    }
    closeMenu()
  }

  const handleStop = () => {
    const audio = getAudio()
    setPausedByVideo(false)
    audio.pause()
    audio.removeAttribute('src')
    setCurrentId(null)
    setProgress(0)
    closeMenu()
  }

  const currentTrack = TRACKS.find((track) => track.id === currentId)

  return (
    <div className="music-player" ref={wrapRef}>
      <button
        type="button"
        className="theme-toggle-btn music-toggle-btn"
        onClick={() => (menuPhase === 'closed' || menuPhase === 'closing' ? openMenu() : closeMenu())}
        aria-expanded={menuPhase === 'entering' || menuPhase === 'open'}
        aria-label="Toggle music menu"
      >
        <img
          src={currentTrack ? currentTrack.icon : '/assets/vinyl.svg'}
          alt=""
          className={`music-icon${currentTrack ? ' music-icon-active' : ''}${currentTrack && !isPlaying ? ' music-icon-paused' : ''}`}
          draggable="false"
        />
      </button>

      {menuPhase !== 'closed' && (
        <div
          ref={menuRef}
          className={`music-menu${menuPhase === 'closing' ? ' is-closing' : menuPhase === 'entering' ? ' is-entering' : ''}`}
        >
          <LiquidGlassPanel />
          {currentTrack && (
            <button
              type="button"
              className="music-menu-item"
              onClick={handleStop}
            >
              <img src="/assets/vinyl.svg" alt="" className="music-menu-icon music-menu-icon-vinyl" draggable="false" />
              <span className="music-menu-title">pls turn off</span>
            </button>
          )}
          {TRACKS.map((track) => (
            <button
              key={track.id}
              type="button"
              className="music-menu-item"
              onClick={() => handleSelectTrack(track)}
            >
              <img src={track.icon} alt="" className="music-menu-icon" draggable="false" />
              <span className="music-menu-text">
                <span className="music-menu-title">{track.title}</span>
                {currentId === track.id && (
                  <span className="music-menu-progress">
                    <span
                      className="music-menu-progress-fill"
                      style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
                    />
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
