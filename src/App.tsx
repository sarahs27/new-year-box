import { promises } from './data/promises'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'motion/react'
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
// The server draws unique slot IDs, not unique Scripture references.
// The same 70 texts are repeated in a fixed order on every device.
const BOX_CARD_COUNT = 250
const deck = verses.length === 70 ? Array.from({ length: BOX_CARD_COUNT }, (_, index) => {
  const verse = verses[index % verses.length]
  return { ...verse, id: index + 1, verseId: verse.id }
}) : []
type DeckCard = (typeof deck)[number]
const languageNames = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' }
const availableLanguages = (['en', 'te', 'hi'] as Lang[]).filter(l =>
  verses.length > 0 && verses.every(v => Boolean(v.scriptures[l]?.text && v.scriptures[l]?.reference && v.scriptures[l]?.edition))
)

const translationCredits = {
  te: { title: 'Telugu Indian Revised Version (2019)', years: '2017, 2019', source: 'https://ebible.org/tel2017/copyright.htm' },
  hi: { title: 'Hindi Indian Revised Version (2019)', years: '2017, 2018, 2019', source: 'https://ebible.org/hin2017/copyright.htm' }
}
const scriptureLicense = 'https://creativecommons.org/licenses/by-sa/4.0/'

// Render the actual 1800 × 600 artwork, not a screenshot of the page.
// The exact same image is displayed on phones and desktops.
const CARD_WIDTH = 1800
const CARD_HEIGHT = 600
const CREDIT_HEIGHT = 58
const designs = ['rose', 'grapes', 'hibiscus'] as const
const safeAreas = {
  rose: { left: 0.29, right: 0.055, top: 0.10, bottom: 0.10 },
  grapes: { left: 0.33, right: 0.19, top: 0.24, bottom: 0.25 },
  hibiscus: { left: 0.27, right: 0.22, top: 0.10, bottom: 0.10 }
}
const cardFonts = {
  en: 'Georgia, "Times New Roman", serif',
  te: '"Nirmala UI", "Noto Sans Telugu", "Kohinoor Telugu", "Telugu Sangam MN", Gautami, sans-serif',
  hi: '"Nirmala UI", "Noto Sans Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", Mangal, sans-serif'
}
type PreparedCard = { key: string; displayUrl: string; exportUrl: string; file: File; personalFile: File }

function wrapScripture(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.trim().split(/\s+/u)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else { line = next }
  }
  if (line) lines.push(line)
  return lines
}

// Use the measured visible glyph bounds, not only the advance width.
function inkBounds(ctx: CanvasRenderingContext2D, text: string) {
  const m = ctx.measureText(text)
  const left = Number.isFinite(m.actualBoundingBoxLeft) ? -m.actualBoundingBoxLeft : 0
  const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width
  return { left: Math.min(0, left), right: Math.max(m.width, right), m }
}
function inkWidth(ctx: CanvasRenderingContext2D, text: string) {
  const b = inkBounds(ctx, text)
  return b.right - b.left
}
function drawCenteredLine(ctx: CanvasRenderingContext2D, text: string, left: number, right: number, top: number, height: number) {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const b = inkBounds(ctx, text)
  const x = (left + right - b.left - b.right) / 2
  const ascent = b.m.actualBoundingBoxAscent || height * .68
  const descent = b.m.actualBoundingBoxDescent || height * .12
  const y = top + (height - ascent - descent) / 2 + ascent
  ctx.fillText(text, x, y)
}

async function prepareCard(card: DeckCard, language: Lang): Promise<PreparedCard> {
  const scripture = card.scriptures[language]
  if (!scripture) throw new Error('Translation unavailable')
  const design = designs[(card.verseId - 1) % designs.length]
  const art = new Image()
  await new Promise<void>((resolve, reject) => {
    art.onload = () => resolve()
    art.onerror = () => reject(new Error('Could not load the floral artwork.'))
    art.src = `/artwork/${design}.webp`
  })
  await document.fonts.ready

  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Image rendering is not available.')
  ctx.drawImage(art, 0, 0, CARD_WIDTH, CARD_HEIGHT)

  const area = safeAreas[design]
  const left = CARD_WIDTH * area.left
  const right = CARD_WIDTH * (1 - area.right)
  const top = CARD_HEIGHT * area.top
  const bottom = CARD_HEIGHT * (1 - area.bottom)
  const width = right - left
  const height = bottom - top
  const family = cardFonts[language]
  // Explicit left anchoring avoids center/right alignment differences
  // in mobile WebKit when the selected script uses fallback fonts.
  ctx.direction = 'ltr'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  let size = 72
  let lines: string[] = []
  let refSize = 40
  let lineHeight = 0
  let refHeight = 0
  let gap = 0
  let total = 0
  // Measure all lines, including the reference. Shrink only as needed.
  // Never break a Telugu/Hindi word into individual code points.
  for (; size >= 12; size--) {
    ctx.font = `${size}px ${family}`
    lines = wrapScripture(ctx, scripture.text, width - 24)
    const widest = Math.max(...lines.map(line => inkWidth(ctx, line)), 0)
    lineHeight = Math.ceil(size * (language === 'en' ? 1.23 : 1.38))
    refSize = Math.max(12, Math.min(40, Math.round(size * 0.70)))
    ctx.font = `bold ${refSize}px ${family}`
    const refWidth = inkWidth(ctx, scripture.reference)
    refHeight = Math.ceil(refSize * 1.5)
    gap = Math.max(8, Math.round(size * 0.22))
    total = lines.length * lineHeight + gap + refHeight
    if (widest <= width - 20 && refWidth <= width - 20 && total <= height - 12) break
  }
  if (size < 12) throw new Error('This Scripture is too long for the fixed card.')
  let y = top + (height - total) / 2
  ctx.fillStyle = '#343b25'
  ctx.font = `${size}px ${family}`
  // Draw each entire line, preserving shaping of Telugu and Hindi clusters.
  // Compute the x-coordinate ourselves rather than asking Canvas to align it.
  for (const line of lines) {
    drawCenteredLine(ctx, line, left, right, y, lineHeight)
    y += lineHeight
  }
  ctx.font = `bold ${refSize}px ${family}`
  ctx.fillStyle = '#6b5634'
  drawCenteredLine(ctx, scripture.reference, left, right, y + gap, refHeight)
  const displayUrl = canvas.toDataURL('image/png')

  // Keep the on-screen card clean. A fixed, short attribution strip travels
  // with each independently saved or shared IRV image, outside its border.
  let exportCanvas = canvas
  if (language !== 'en') {
    const credit = translationCredits[language]
    exportCanvas = document.createElement('canvas')
    exportCanvas.width = CARD_WIDTH
    exportCanvas.height = CARD_HEIGHT + CREDIT_HEIGHT
    const ec = exportCanvas.getContext('2d')
    if (!ec) throw new Error('Unable to add translation credits.')
    ec.fillStyle = '#fff9e8'
    ec.fillRect(0, 0, exportCanvas.width, exportCanvas.height)
    ec.drawImage(canvas, 0, 0)
    ec.font = '21px Arial, sans-serif'
    ec.fillStyle = '#655333'
    drawCenteredLine(ec, `${credit.title} · © ${credit.years} Bridge Connectivity Solutions · CC BY-SA 4.0`, 20, CARD_WIDTH - 20, CARD_HEIGHT + 2, 26)
    drawCenteredLine(ec, `${credit.source} · ${scriptureLicense} · Selected Scripture; formatting adapted.`, 20, CARD_WIDTH - 20, CARD_HEIGHT + 28, 26)
  }
  const pngBlob = (source: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
    source.toBlob(value => value ? resolve(value) : reject(new Error('Could not create PNG.')), 'image/png')
  })
  const personalBlob = await pngBlob(canvas)
  const blob = exportCanvas === canvas ? personalBlob : await pngBlob(exportCanvas)
  return {
    key: `${card.id}-${language}`,
    displayUrl,
    exportUrl: language === 'en' ? displayUrl : exportCanvas.toDataURL('image/png'),
    file: new File([blob], `promise-${card.id}-${language}.png`, { type: 'image/png' }),
    personalFile: new File([personalBlob], `promise-${card.id}-${language}.png`, { type: 'image/png' })
  }
}

function isMobileDevice() {
  return window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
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


const LAST_BOX_KEY = 'bethany-last-box-2027-final-250'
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
  if (deck.length !== BOX_CARD_COUNT) return Promise.reject(new Error('The final 70-verse collection is missing.'))
  if (!automaticBox) {
    automaticBox = (async () => {
      const base = import.meta.env.VITE_SUPABASE_URL as string
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
      const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
      if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
      const response = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/create_promise_box_v2`, {
        method: 'POST', headers,
        body: JSON.stringify({ p_name: 'New Year 2027', p_count: BOX_CARD_COUNT, p_password: '' })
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

  const [preparedCard, setPreparedCard] = useState<PreparedCard | null>(null)
  const [imageError, setImageError] = useState(false)
  const [showSavePreview, setShowSavePreview] = useState<'personal' | 'share' | null>(null)
  const drawLock = useRef(false)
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
  const compatibleBox = sharedBox?.card_count === BOX_CARD_COUNT
  const card = compatibleBox ? deck.find(v => v.id === selected) : undefined
  const image = preparedCard?.key === `${selected}-${lang}` ? preparedCard : null

  // Prepare the PNG before the user taps Save/Share. Native mobile sharing
  // needs a fresh user gesture and must not wait for artwork/font downloads.
  useEffect(() => {
    let cancelled = false
    setPreparedCard(null)
    setImageError(false)
    setShowSavePreview(null)
    if (card) {
      void prepareCard(card, lang).then(result => {
        if (!cancelled) setPreparedCard(result)
      }).catch(err => {
        console.error(err)
        if (!cancelled) setImageError(true)
      })
    }
    return () => { cancelled = true }
  }, [card, lang])

  const remaining = sharedBox?.remaining ?? 0

  const pendingDraw = boxId
    ? Boolean(localStorage.getItem(`pending-draw-${boxId}`))
    : false

  const canDraw =
    !drawing &&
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
    if (!boxId || !sharedBox || sharedBox.card_count !== BOX_CARD_COUNT) return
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
    if (!boxId || !isConnected || drawing) return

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
  }, [boxId, password, isConnected, drawing])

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
    if (!boxId || !canDraw || drawLock.current) return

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
      if (!deck.some(v => v.id === chosenId)) {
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

  // Desktop downloads normally. Mobile opens the native share sheet first,
  // so Photos / Save Image is available where the operating system offers it.
  function downloadCard(share = false) {
    if (!image) return
    const a = document.createElement('a')
    a.href = share ? image.exportUrl : image.displayUrl
    a.download = image.file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  async function exportCard(share: boolean) {
    if (!image || busy) return
    setBusy(true)
    setNotice('')
    try {
      if (share || isMobileDevice()) {
        const data = { files: [share ? image.file : image.personalFile] }
        if (navigator.share && navigator.canShare?.(data)) {
          // Call directly inside the click event, before any await work.
          await navigator.share(data)
          return
        }
        if (isMobileDevice()) {
          setShowSavePreview(share ? 'share' : 'personal')
          return
        }
      }
      downloadCard(share)
      if (share) setNotice(t.shared)
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        if (isMobileDevice()) setShowSavePreview(share ? 'share' : 'personal')
        else setNotice(t.error)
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
              <p>This link is for the earlier test collection. Start the final 250-card box to use the new promises.</p>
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

              {image ? (
                <img className="fixed-promise-card" src={image.displayUrl}
                  alt={`${card.scriptures[lang]?.text} — ${card.scriptures[lang]?.reference}`}
                  width={CARD_WIDTH} height={CARD_HEIGHT} />
              ) : (
                <div className="card-render-placeholder" role="status">
                  {imageError ? t.error : ({en:'Preparing your promise…',te:'మీ వాగ్దానము సిద్ధమవుతోంది…',hi:'आपकी प्रतिज्ञा तैयार हो रही है…'})[lang]}
                </div>
              )}


              <div className="actions">
                <button
                  disabled={busy || !image}
                  onClick={() => void exportCard(false)}
                >
                  <Download size={20} />
                  {t.save}
                </button>

                <button
                  disabled={busy || !image}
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
              {showSavePreview && image && (
                <section className="mobile-save-preview" aria-label="Save image preview">
                  <p>{({en:'Touch and hold the image below, then choose Save Image or Add to Photos if available.',te:'కింది చిత్రాన్ని నొక్కి పట్టుకుని, సేవ్ చేసే ఎంపికను ఎంచుకోండి.',hi:'नीचे दिए चित्र को दबाकर रखें और चित्र सहेजने का विकल्प चुनें।'})[lang]}</p>
                  <img src={showSavePreview === 'share' ? image.exportUrl : image.displayUrl} alt={`${card.scriptures[lang]?.reference} — ${t.save}`} />
                  <div className="actions">
                    <button onClick={() => downloadCard(showSavePreview === 'share')}>{({en:'Download PNG',te:'PNG డౌన్‌లోడ్',hi:'PNG डाउनलोड'})[lang]}</button>
                    <button onClick={() => setShowSavePreview(null)}>{({en:'Close',te:'మూసివేయండి',hi:'बंद करें'})[lang]}</button>
                  </div>
                </section>
              )}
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
                    {deck.find(v => v.id === id)?.scriptures[lang]?.reference}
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
                <p className="empty-message">{t.empty}</p>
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
                  disabled={drawing}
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
                    disabled={drawing}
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



        {/* Collapsed credits below the box toolbar, outside all Scripture cards. */}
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
            <p>Save image is for personal use. When sending a card to others, use Share card to include its translation attribution.</p>
            <p>Selected Scripture passages, formatted for promise cards. Some passages are excerpts. No endorsement by the translation publisher is implied. IRV Scripture and adaptations are available under the same license, without warranties.</p>
          </div>
        </details>
        </div>
      </main>
    </MotionConfig>
  )
}





