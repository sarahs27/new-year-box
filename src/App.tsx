import { promises } from './data/promises'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'motion/react'
import { toPng } from 'html-to-image'
import { Download, Share2, BookOpen, ArrowLeft } from 'lucide-react'
import './App.css'
import {
  requiresPassword,
  drawSharedCard,
  getInviteLink,
  getBoxIdFromUrl
} from './lib/sharedBoxes'

import type { SharedBox } from './lib/sharedBoxes'

import {
  readBoxHistory,
  saveBoxHistory,
  getDrawRequest,
  clearDrawRequest
} from './lib/storage'

type Lang = 'en' | 'te' | 'hi'

// Interface translations
const labels = {
  en: {
    title: 'Bible Promises',
    draw: 'Draw a card',
    left: 'cards remaining',
    history: 'My cards',
    back: 'Back to box',
    save: 'Save image',
    share: 'Share card',
    empty: 'All cards have been drawn.',
    drawing: 'Drawing…',
    none: 'No cards drawn yet.',
    error: 'Could not save the image. Please try again.',
    shared: 'Image saved. You can share it from your photos or downloads.'
  },
  te: {
    title: 'వాగ్దానములు',
    draw: 'కార్డు తీసుకోండి',
    left: 'కార్డులు మిగిలి ఉన్నాయి',
    history: 'నా కార్డులు',
    back: 'పెట్టెకు తిరిగి వెళ్లండి',
    save: 'చిత్రాన్ని సేవ్ చేయండి',
    share: 'పంచుకోండి',
    empty: 'అన్ని కార్డులు తీసుకున్నారు.',
    drawing: 'తీసుకుంటున్నాము…',
    none: 'ఇంకా కార్డులు తీసుకోలేదు.',
    error: 'చిత్రాన్ని సేవ్ చేయలేకపోయాము. మళ్లీ ప్రయత్నించండి.',
    shared: 'చిత్రం సేవ్ అయింది.'
  },
  hi: {
    title: 'बाइबल की प्रतिज्ञाएँ',
    draw: 'कार्ड निकालें',
    left: 'कार्ड शेष हैं',
    history: 'मेरे कार्ड',
    back: 'डिब्बे पर लौटें',
    save: 'चित्र सहेजें',
    share: 'साझा करें',
    empty: 'सभी कार्ड निकाले जा चुके हैं।',
    drawing: 'कार्ड निकल रहा है…',
    none: 'अभी कोई कार्ड नहीं निकाला गया है।',
    error: 'चित्र सहेजा नहीं जा सका। फिर कोशिश करें।',
    shared: 'चित्र सहेज लिया गया है।'
  }
}

// Optional verified translations can be added to each existing promise.
// Keep IDs unchanged so existing server draws still refer to the same verses.
type Scripture = { reference: string; text: string; edition: string }
type PromiseEntry = {
  id: number; reference: string; text: string
  translations?: Partial<Record<'te' | 'hi', Scripture>>
}
const verses = (promises as PromiseEntry[]).map(p => ({
  id: p.id,
  ref: { en: p.reference },
  text: { en: p.text },
  scriptures: {
    en: { reference: p.reference, text: p.text, edition: 'KJV' },
    ...p.translations
  } as Partial<Record<Lang, Scripture>>
}))
const languageNames = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' }
const availableLanguages = (['en', 'te', 'hi'] as Lang[]).filter(l =>
  verses.length > 0 && verses.every(v => Boolean(v.scriptures[l]?.text && v.scriptures[l]?.reference && v.scriptures[l]?.edition))
)

// const translationCredits = {
//   te: { title: 'Telugu Indian Revised Version (2019)', years: '2017, 2019', source: 'https://ebible.org/tel2017/copyright.htm' },
//   hi: { title: 'Hindi Indian Revised Version (2019)', years: '2017, 2018, 2019', source: 'https://ebible.org/hin2017/copyright.htm' }
// }
// const scriptureLicense = 'https://creativecommons.org/licenses/by-sa/4.0/'

// The visible card stays clean. Only the exported PNG gets a credit strip,
// outside the floral border, so attribution travels with the shared image.
async function appendExportCredits(url: string, language: Lang): Promise<string> {
  if (language === 'en') return url
  // const credit = translationCredits[language]
  const image = new Image()
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('Unable to prepare card image'))
    image.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Unable to prepare card credits')
  const fontSize = Math.max(22, Math.round(canvas.width / 50))
  const padding = Math.ceil(fontSize * 0.8)
  const lineHeight = Math.ceil(fontSize * 1.4)
  ctx.font = `${fontSize}px Arial, sans-serif`
  // const paragraphs = [
  //   `${credit.title} · © ${credit.years} Bridge Connectivity Solutions`,
  //   `CC BY-SA 4.0 · ${scriptureLicense}`,
  //   credit.source,
  //   'Selected Scripture; formatting adapted for this card.'
  // ]
  const lines: string[] = []
  // for (const paragraph of paragraphs) {
  //   let line = ''
  //   for (const word of paragraph.split(' ')) {
  //     const next = line ? `${line} ${word}` : word
  //     if (line && ctx.measureText(next).width > canvas.width - 2 * padding) {
  //       lines.push(line)
  //       line = word
  //     } else { line = next }
  //     // Break long URLs on very narrow exports if necessary.
  //     while (ctx.measureText(line).width > canvas.width - 2 * padding && line.length > 1) {
  //       let end = line.length - 1
  //       while (end > 1 && ctx.measureText(line.slice(0, end)).width > canvas.width - 2 * padding) end--
  //       lines.push(line.slice(0, end))
  //       line = line.slice(end)
  //     }
  //   }
  //   if (line) lines.push(line)
  // }
  canvas.height = image.naturalHeight 
  // + padding * 2 + lines.length * lineHeight
  ctx.fillStyle = '#fff9e8'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0)
  ctx.font = `${fontSize}px Arial, sans-serif`
  ctx.fillStyle = '#655333'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, image.naturalHeight + padding + i * lineHeight))
  return canvas.toDataURL('image/png')
}

function getCardArtwork(id: number) {
  const designs = [
    'rose',
    'grapes',
    'hibiscus'
  ]

  return designs[(id - 1) % designs.length]
}

// Fit the Scripture and reference inside the artwork's safe text area.
function BotanicalCard({ card, cardRef, cardLanguage }: {
  card: (typeof verses)[number]
  cardRef: { current: HTMLDivElement | null }
  cardLanguage: Lang
}) {
  const safeRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const artwork = getCardArtwork(card.id)

  useLayoutEffect(() => {
    const element = cardRef.current
    const safe = safeRef.current
    const text = textRef.current
    if (!element || !safe || !text) return

    let active = true
    let lastWidth = 0
    let frame = 0

    function fit() {
      if (!active || !element || !safe || !text) return
      const width = element.clientWidth
      if (!width) return
      lastWidth = width

      // Preserve the original horizontal artwork whenever possible.
      const maxSize = width >= 500 ? 23 : width >= 360 ? 20 : 18
      const minSize = width >= 500 ? 16 : 15
      element.classList.remove('card-expanded')
      element.style.height = `${Math.ceil(width / 3)}px`

      let size = maxSize
      text.style.setProperty('--scripture-size', `${size}px`)
      while (size > minSize && text.offsetHeight > safe.clientHeight) {
        size -= 0.5
        text.style.setProperty('--scripture-size', `${size}px`)
      }

      // Rare long passages (especially on phones) need more room.
      // Keep the same artwork, cropping only the flower motif at its
      // natural aspect ratio. Let the paper grow with the actual text.
      if (text.offsetHeight > safe.clientHeight || text.scrollWidth > safe.clientWidth) {
        element.classList.add('card-expanded')
        element.style.height = 'auto'
        text.style.setProperty('--scripture-size', `${width >= 500 ? 21 : 17}px`)
      }
    }

    fit()
    const observer = new ResizeObserver(() => {
      if (!active || element.clientWidth === lastWidth) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    })
    observer.observe(element)
    void document.fonts.ready.then(() => { if (active) fit() })

    return () => {
      active = false
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [card.id, cardLanguage, cardRef])

  return (
    <div
      ref={cardRef}
      className={`scripture-card botanical-card design-${artwork}`}
      style={{ backgroundImage: `url("/artwork/${artwork}.webp")` }}
    >
      <div ref={safeRef} className="botanical-safe-area">
        <div ref={textRef} className="botanical-verse-body">
          {[cardLanguage].map(l => {
            const scripture = card.scriptures[l]
            if (!scripture) return null
            return <div key={l} lang={l} className="scripture-language">
              <p className="verse">{scripture.text}</p>
              <p className="reference">{scripture.reference}</p>
            </div>
          })}
        </div>
      </div>
    </div>
  )
}

function WoodenBox({
  drawing,
  onDraw,
  disabled,
  label
}: {
  drawing: boolean
  onDraw: () => void
  disabled: boolean
  label: string
}) {
  return (
    <motion.button
      className="box-button heritage-box"
      onClick={onDraw}
      disabled={disabled}
      aria-label={label}
      whileHover={disabled ? {} : { scale: 1.025 }}
      whileTap={disabled ? {} : { scale: 0.97 }}
    >
      {/* Animated card rising out of the box */}
      <AnimatePresence>
        {drawing && (
          <motion.img
            src="/artwork/hibiscus.webp"
            alt=""
            aria-hidden="true"
            className="rising-card"
            initial={{
              y: 30,
              rotate: -7,
              opacity: 0,
              scale: 0.75
            }}
            animate={{
              y: [30, -65, -115],
              rotate: [-7, -3, 0],
              opacity: [0, 1, 1],
              scale: [0.75, 0.9, 1.1]
            }}
            exit={{
              opacity: 0,
              y: -125,
              transition: { duration: 0.35, ease: 'easeInOut' }
            }}
            transition={{
              duration: 1.2,
              ease: 'easeInOut'
            }}
          />
        )}
      </AnimatePresence>

      {/* Main illustrated wooden box */}
      <motion.img
        src="/artwork/promise-box.webp"
        alt="Bethany Prayer House wooden box containing floral Bible promise cards"
        className="heritage-box-image"
        draggable={false}
        animate={
          drawing
            ? {
              rotate: [0, -1.5, 1.5, 0],
              y: [0, -3, 0, 0]
            }
            : {
              rotate: 0,
              y: 0
            }
        }
        transition={{
          duration: 0.5
        }}
      />
    </motion.button>
  )
}


const LAST_BOX_KEY = 'bethany-last-box-2027-final-70'
type CycleBox = SharedBox & { refill_cycle: number }

// The existing public Supabase key is safe for these restricted RPCs.
async function boxRpc(name: string, args: Record<string, string | number>): Promise<CycleBox> {
  const base = import.meta.env.VITE_SUPABASE_URL as string
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  const response = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST', headers, body: JSON.stringify(args)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.message || 'Could not open the box.')
  if (!Number.isInteger(data.refill_cycle)) throw new Error('Please run the refill SQL migration first.')
  return data as CycleBox
}
function getBox(id: string, password = '') {
  return boxRpc('get_promise_box_v2', { p_box_id: id, p_password: password })
}
// Reuse the same request if React Strict Mode runs the effect twice.
let automaticBox: Promise<string> | null = null
function getAutomaticBox() {
  if (!automaticBox) {
    automaticBox = (async () => {
      const base = import.meta.env.VITE_SUPABASE_URL as string
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
      const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
      if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
      const response = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/create_promise_box_v2`, {
        method: 'POST', headers,
        body: JSON.stringify({ p_name: 'New Year 2027', p_count: verses.length, p_password: '' })
      })
      const data = await response.json()
      if (!response.ok || typeof data !== 'string') throw new Error(data?.message || 'Could not create the box.')
      return data as string
    })().then(id => {
      try { localStorage.setItem(LAST_BOX_KEY, id) } catch { /* optional */ }
      return id
    }).catch(err => { automaticBox = null; throw err })
  }
  return automaticBox
}

function initialBoxId(): string | null {
  const invited = getBoxIdFromUrl()
  if (invited) return invited
  try { return localStorage.getItem(LAST_BOX_KEY) } catch { return null }
}

export default function App() {
  const [boxId] = useState(initialBoxId)

  const [history, setHistory] = useState<number[]>(
    () => readBoxHistory(boxId)
  )

  const [selected, setSelected] = useState<number | null>(null)

  const [lang, setLang] = useState<Lang>(() => {
    try {
      const l = localStorage.getItem('promise-launch-language')
      return (l === 'te' || l === 'hi') && availableLanguages.includes(l) ? l : 'en'
    } catch {
      return 'en'
    }
  })

  const [drawing, setDrawing] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // Shared box state
  const [sharedBox, setSharedBox] =
    useState<CycleBox | null>(null)


  const [password, setPassword] = useState('')
  const [showInviteLink, setShowInviteLink] = useState(false)

  const [needsPassword, setNeedsPassword] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const cardRef = useRef<HTMLDivElement>(null)
  const drawLock = useRef(false)
  const refillLock = useRef(false)
  const [refilling, setRefilling] = useState(false)
  const pageRef = useRef<HTMLElement>(null)
  const pageContentRef = useRef<HTMLDivElement>(null)

  // Measure the natural content height independently of the floral frame.
  // This lets CSS animate the real height without stretching the text.
  useLayoutEffect(() => {
    const page = pageRef.current
    const content = pageContentRef.current
    if (!page || !content) return

    let lastHeight = 0
    let frame = 0
    let active = true

    function updateHeight() {
      if (!active || !page || !content) return
      const height = Math.ceil(content.getBoundingClientRect().height)
      if (!height || height === lastHeight) return
      lastHeight = height
      page.style.height = `${height}px`
    }

    // Set the initial size before enabling transitions.
    page.classList.remove('frame-ready')
    updateHeight()
    // Commit the initial height so the first transition starts correctly.
    void page.offsetHeight
    page.classList.add('frame-ready')

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updateHeight)
    })
    observer.observe(content)

    return () => {
      active = false
      observer.disconnect()
      cancelAnimationFrame(frame)
      page.classList.remove('frame-ready')
      page.style.removeProperty('height')
    }
  }, [])


  const t = labels[lang]
  const compatibleBox = sharedBox?.card_count === verses.length
  const card = compatibleBox ? verses.find(v => v.id === selected) : undefined

  const remaining = sharedBox?.remaining ?? 0

  const pendingDraw = boxId
    ? Boolean(localStorage.getItem(`pending-draw-${boxId}`))
    : false

  const canDraw =
    !drawing &&
    !refilling &&
    !loading &&
    Boolean(boxId && sharedBox && compatibleBox) &&
    (remaining > 0 || pendingDraw)

  // Remember language preference
  useEffect(() => {
    try {
      localStorage.setItem('promise-launch-language', lang)
    } catch {
      // Storage unavailable
    }
  }, [lang])

  // Remember only a successfully opened box, never its password.
  useEffect(() => {
    if (!boxId || !sharedBox || sharedBox.card_count !== verses.length) return
    try { localStorage.setItem(LAST_BOX_KEY, boxId) } catch { /* optional */ }
    if (!getBoxIdFromUrl()) {
      const url = new URL(window.location.href)
      url.searchParams.set('box', boxId)
      window.history.replaceState(null, '', url.toString())
    }
  }, [boxId, sharedBox])

  // On a first visit, create a box automatically and keep its invitation URL.
  useEffect(() => {
    if (boxId) return
    let cancelled = false
    void getAutomaticBox().then(id => {
      if (!cancelled) window.location.replace(getInviteLink(id))
    }).catch(err => {
      if (!cancelled) { setError(getErrorMessage(err)); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [boxId])

  // Load a shared box when someone opens an invitation
  useEffect(() => {
    if (!boxId) return

    const id = boxId
    let cancelled = false

    async function loadBox() {
      try {
        const protectedBox = await requiresPassword(id)

        if (cancelled) return

        if (protectedBox) {
          setNeedsPassword(true)
        } else {
          const box = await getBox(id)

          if (!cancelled) {
            setSharedBox(box)
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadBox()

    return () => {
      cancelled = true
    }
  }, [boxId])

  // Refresh the shared card count every 10 seconds
  const isConnected = sharedBox !== null

  useEffect(() => {
    if (!boxId || !isConnected || drawing || refilling) return

    const id = boxId
    let cancelled = false

    async function refreshBox() {
      try {
        const updated = await getBox(id, password)

        if (!cancelled) {
          setSharedBox(updated)
        }
      } catch {
        // Try again during the next refresh
      }
    }

    const interval = setInterval(refreshBox, 10000)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [boxId, password, isConnected, drawing, refilling])

  function getErrorMessage(err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'message' in err
    ) {
      return String(err.message)
    }

    return 'Something went wrong. Please try again.'
  }

  // Open a box after entering its password
  async function unlockBox() {
    if (!boxId || busy) return

    setBusy(true)
    setError('')

    try {
      const box = await getBox(boxId, password)

      setSharedBox(box)
      setNeedsPassword(false)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  // Refill only an exhausted cycle; preserve saved promises and the same URL.
  async function refillBox() {
    if (!boxId || !sharedBox || !compatibleBox || remaining !== 0 || pendingDraw || drawing || drawLock.current || refillLock.current) return
    refillLock.current = true
    setRefilling(true)
    setError('')
    setNotice('')
    try {
      const updated = await boxRpc('refill_promise_box_v2', {
        p_box_id: boxId, p_expected_cycle: sharedBox.refill_cycle, p_password: password
      })
      setSharedBox(updated)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setRefilling(false)
      refillLock.current = false
    }
  }

  // Share a group invitation
  async function inviteFriends() {
    if (!boxId || !sharedBox) return

    setError('')
    setNotice('')

    const url = getInviteLink(boxId)

    try {
      if (navigator.share) {
        await navigator.share({
          title: sharedBox.name,
          text: 'Join our New Year Bible Promises box!',
          url
        })
      } else {
        await navigator.clipboard.writeText(url)
        setNotice('Invitation link copied!')
      }
    } catch (err) {
      if (
        err instanceof DOMException &&
        err.name === 'AbortError'
      ) {
        return
      }

      setShowInviteLink(true)
      setError('Please copy the invitation link below.')
    }
  }

  // All draws use the same server-backed box
  async function draw() {
    if (!boxId || !canDraw || drawLock.current || refillLock.current) return

    drawLock.current = true

    setDrawing(true)
    setNotice('')
    setError('')
    setShowHistory(false)

    try {
      const requestId = getDrawRequest(boxId)
      const chosenId = await drawSharedCard(boxId, requestId, password)
      if (chosenId === null) {
        clearDrawRequest(boxId)
        setSharedBox(await getBox(boxId, password))
        return
      }

      // Make sure the verse exists locally
      if (!verses.some(v => v.id === chosenId)) {
        throw new Error(
          'This card is not available in this version of the website.'
        )
      }

      // Save before clearing the pending request
      const latestHistory = readBoxHistory(boxId)

      const updatedHistory = [
        ...new Set([...latestHistory, chosenId])
      ]

      saveBoxHistory(boxId, updatedHistory)

      if (boxId) {
        clearDrawRequest(boxId)
      }

      // Allow the card animation to finish
      await new Promise(resolve =>
        setTimeout(resolve, 1250)
      )

      setHistory(updatedHistory)
      setSelected(chosenId)

      // Retrieve the latest shared remaining count
      if (boxId) {
        try {
          const updatedBox = await getBox(
            boxId,
            password
          )

          setSharedBox(updatedBox)
        } catch {
          // The next automatic refresh will update it
        }
      }
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setDrawing(false)
      drawLock.current = false
    }
  }

  // Save or share a Scripture card as a PNG
  async function exportCard(share: boolean) {
    if (!cardRef.current || !card || busy) return

    setBusy(true)
    setNotice('')

    try {
      await document.fonts.ready

      const rawUrl = await toPng(cardRef.current, {
        pixelRatio: 3,
        cacheBust: true
      })

      const url = await appendExportCredits(rawUrl, lang)
      const filename = `promise-${card.id}-${lang}.png`

      if (share && navigator.share && navigator.canShare) {
        const blob = await (await fetch(url)).blob()

        const file = new File([blob], filename, {
          type: 'image/png'
        })

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] })
          return
        }
      }

      const a = document.createElement('a')

      a.href = url
      a.download = filename
      a.click()

      if (share) setNotice(t.shared)
    } catch (err) {
      if (
        !(err instanceof DOMException &&
          err.name === 'AbortError')
      ) {
        setNotice(t.error)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <main ref={pageRef} lang={lang} className="page">
        <div ref={pageContentRef} className="page-content">

        <header>
          <div className="ornament" aria-hidden="true">
            ❋ ─── ❋ ─── ❋
          </div>

          <h1>{t.title}</h1>

          <p className="year">2027</p>
        </header>

        {/* Language selection */}
        <nav className="languages" aria-label="Language">
          {(['en', 'te', 'hi'] as Lang[]).map(l => (
            <button
              key={l}
              lang={l}
              aria-pressed={lang === l}
              disabled={busy || !availableLanguages.includes(l)}
              onClick={() => {
                setLang(l)

              }}
            >
              {languageNames[l]}
            </button>
          ))}
        </nav>


        <AnimatePresence mode="wait">

          {/* Loading screen */}
          {loading ? (
            <motion.section
              key="loading"
              className="panel"
            >
              <p>{boxId ? "Opening your box…" : "Preparing your promise box…"}</p>
            </motion.section>

            /* Password screen */
          ) : needsPassword ? (
            <motion.section
              key="password"
              className="panel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <h2>Password Required</h2>

              <p>
                Enter the password provided by the
                person who created this box.
              </p>

              <form
                className="shared-form"
                onSubmit={e => {
                  e.preventDefault()
                  void unlockBox()
                }}
              >
                <label htmlFor="unlock-password">
                  Password
                </label>

                <input
                  id="unlock-password"
                  type="password"
                  value={password}
                  onChange={e =>
                    setPassword(e.target.value)
                  }
                  placeholder="Enter password"
                  required
                />

                <div className="form-actions">
                <button
                  className="primary"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? 'Opening…' : 'Open Box'}
                </button>
                </div>
              </form>
            </motion.section>

            /* Invalid or unavailable shared box */
          ) : !sharedBox ? (
            <motion.section
              key="unavailable"
              className="panel"
            >
              <h2>Unable to open box</h2>

              <div className="form-actions">
              <button
                className="secondary"
                onClick={() => window.location.reload()}
              >
                Try Again
              </button>
              </div>
            </motion.section>

            /* Do not reinterpret IDs from an older test collection. */
          ) : !compatibleBox ? (
            <motion.section key="old-collection" className="panel">
              <h2>New Year 2027 promises are ready</h2>
              <p>This link is for the earlier test collection. Start the final 70-card box to use the new promises.</p>
              <button className="primary" disabled={busy} onClick={() => {
                if (busy) return
                setBusy(true)
                setError('')
                void getAutomaticBox().then(id => {
                  window.location.replace(getInviteLink(id))
                }).catch(err => {
                  setError(getErrorMessage(err))
                  setBusy(false)
                })
              }}>{busy ? 'Opening final box…' : 'Open final promise box'}</button>
            </motion.section>
            /* Drawn Scripture card */
          ) : card ? (
            <motion.section
              key={`card-${card.id}`}
              initial={{
                opacity: 0,
                y: 25,
                scale: 0.94
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1
              }}
              exit={{
                opacity: 0,
                scale: 0.97
              }}
              transition={{
                duration: 0.65,
                ease: 'easeInOut'
              }}
              className="panel"
            >

              <BotanicalCard card={card} cardRef={cardRef} cardLanguage={lang} />

              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() => void exportCard(false)}
                >
                  <Download size={20} />
                  {t.save}
                </button>

                <button
                  disabled={busy}
                  onClick={() => void exportCard(true)}
                >
                  <Share2 size={20} />
                  {t.share}
                </button>

              <button
                className="secondary"
                onClick={() => {
                  setSelected(null)
                  setShowHistory(false)
                  setNotice('')
                }}
              >
                <ArrowLeft size={20} />
                {t.back}
              </button>
              </div>
            </motion.section>

            /* Saved cards */
          ) : showHistory ? (
            <motion.section
              key="history"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="panel"
            >
              <h2>{t.history}</h2>

              {history.length === 0 ? (
                <p>{t.none}</p>
              ) : (
                <div className="history-grid">{history.map(id => (
                  <button
                    className="history-item"
                    key={id}
                    onClick={() => setSelected(id)}
                  >
                    {verses.find(v => v.id === id)?.ref.en}
                  </button>
                ))}</div>
              )}

              <button
                className="secondary"
                onClick={() => setShowHistory(false)}
              >
                <ArrowLeft size={20} />
                {t.back}
              </button>
            </motion.section>

            /* Main promise box */
          ) : (
            <motion.section
              key="box"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: 0.97,
                y: 10,
                transition: { duration: 0.55, ease: 'easeInOut' }
              }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="panel"
            >
              <WoodenBox
                drawing={drawing}
                onDraw={() => void draw()}
                disabled={!canDraw}
                label={t.draw}
              />

              {remaining === 0 && !pendingDraw ? (
                <>
                  <p className="empty-message">{t.empty}</p>
                  <button className="primary" disabled={refilling || drawing} onClick={() => void refillBox()}>
                    {refilling ? ({en:'Refilling…',te:'నింపుతున్నాము…',hi:'भर रहे हैं…'})[lang] : ({en:'Refill Box?',te:'పెట్టెను మళ్లీ నింపాలా?',hi:'डिब्बा फिर भरें?'})[lang]}
                  </button>
                </>
              ) : (
                <button className="primary" disabled={!canDraw} onClick={() => void draw()}>
                  {drawing ? t.drawing : pendingDraw ? 'Recover Card' : t.draw}
                </button>
              )}
            </motion.section>
          )}

        </AnimatePresence>

        {/* Main navigation and remaining count */}
        {!loading &&
          !needsPassword &&
          boxId && sharedBox && compatibleBox && (
            <>
              <motion.div layout="position" className="box-toolbar">
              <p className="remaining" aria-live="polite">{remaining} {t.left}</p>
              {!showHistory && (
                <motion.button layout="position" transition={{ layout: { duration: 0.55, ease: 'easeInOut' } }}
                  className="secondary"
                  disabled={drawing || refilling}
                  onClick={() => {
                    setSelected(null)
                    setShowHistory(true)
                    setNotice('')
                  }}
                >
                  <BookOpen size={20} />
                  {t.history}
                </motion.button>
              )}

              <button
                    className="secondary"
                    disabled={drawing || refilling}
                    onClick={() => void inviteFriends()}
                  >
                    <Share2 size={20} />
                    {({en:"Share Box",te:"పెట్టెను పంచుకోండి",hi:"डिब्बा साझा करें"})[lang]}
                  </button>
              </motion.div>

              {showInviteLink && (
                <div className="invite-row">
                  <input className="invitation-link" aria-label="Invitation link" readOnly
                    value={getInviteLink(boxId)} onFocus={e => e.target.select()} />
                  <button className="secondary" onClick={() => setShowInviteLink(false)}>Close</button>
                </div>
              )}
            </>
          )}

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}

        {notice && (
          <p className="notice-message" role="status">
            {notice}
          </p>
        )}



        {/* Collapsed credits below the box toolbar, outside all Scripture cards.
        <details className="translation-credits">
          <summary>{({en: 'Bible translation credits', te: 'బైబిల్ అనువాద వివరాలు', hi: 'बाइबल अनुवाद का श्रेय'})[lang]}</summary>
          <div className="translation-credits-content" lang="en">
            <p>English: King James Version (KJV).</p>
            {(['te', 'hi'] as const).map(l => (
              <p key={l}>{translationCredits[l].title} · © {translationCredits[l].years} Bridge Connectivity Solutions.{' '}
                <a href={translationCredits[l].source} target="_blank" rel="noreferrer">Source and copyright notice</a>.{' '}
                Licensed under <a href={scriptureLicense} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.
              </p>
            ))}
            <p>Selected Scripture passages, formatted for promise cards. Some passages are excerpts. No endorsement by the translation publisher is implied. IRV Scripture and adaptations are available under the same license, without warranties.</p>
          </div>
        </details> */}
        </div>
      </main>
    </MotionConfig>
  )
}
