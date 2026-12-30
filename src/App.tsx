import { promises } from './data/promises'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'motion/react'
import { Download, Share2, BookOpen, ArrowLeft, Boxes } from 'lucide-react'
import './App.css'
import {
  requiresPassword,
  drawSharedCard,
  getBoxIdFromUrl
} from './lib/sharedBoxes'

import type { SharedBox } from './lib/sharedBoxes'

import {
  readBoxHistory,
  saveBoxHistory,
  getDrawRequest,
  clearDrawRequest
} from './lib/storage'

// Interface text
const t = {
  title: 'Promises - 2027',
  draw: 'Draw a card',
  history: 'My cards',
  back: 'Back to box',
  save: 'Save image',
  shareBox: 'Share Box',
  empty: 'All cards have been drawn.',
  drawing: 'Drawing…',
  none: 'No cards drawn yet.',
  preparing: 'Preparing your promise…',
  error: 'Could not save the image. Please try again.',
  saveHint: 'Touch and hold the image below, then choose Save Image or Add to Photos if available.',
  downloadPng: 'Download PNG',
  close: 'Close',
  myBoxes: 'My boxes',
  shareTitle: 'Share a box',
  thisBox: 'This box',
  thisBoxNote: 'Everyone with this link draws from the same cards.',
  newBox: 'New box for another group',
  newBoxNote: 'A new box has its own 250 cards, separate from this one.',
  boxNamePlaceholder: 'e.g. Youth group',
  createBox: 'Create box',
  creating: 'Creating…',
  ready: 'is ready',
  shareInvite: 'Share invite',
  openBox: 'Open it',
  createAnother: 'Create another box',
  current: 'open now',
  noBoxes: 'Boxes you open or create will appear here.'
}

// Keep IDs unchanged so existing server draws still refer to the same verses.
type PromiseEntry = { id: number; reference: string; text: string }
const verses = (promises as PromiseEntry[]).map(p => ({
  id: p.id,
  reference: p.reference,
  text: p.text
}))
// The server draws unique slot IDs, not unique Scripture references.
// The same 70 texts are repeated in a fixed order on every device.
const BOX_CARD_COUNT = 250
const deck = verses.length === 70 ? Array.from({ length: BOX_CARD_COUNT }, (_, index) => {
  const verse = verses[index % verses.length]
  return { ...verse, id: index + 1, verseId: verse.id }
}) : []
type DeckCard = (typeof deck)[number]

// Render the actual 1800 × 600 artwork, not a screenshot of the page.
// The exact same image is displayed on phones and desktops.
const CARD_WIDTH = 1800
const CARD_HEIGHT = 600
const designs = ['rose', 'grapes', 'hibiscus'] as const
const safeAreas = {
  rose: { left: 0.29, right: 0.055, top: 0.10, bottom: 0.10 },
  grapes: { left: 0.33, right: 0.19, top: 0.24, bottom: 0.25 },
  hibiscus: { left: 0.27, right: 0.22, top: 0.10, bottom: 0.10 }
}
const LOGO_URL = '/artwork/church-logo.png'
const CARD_FONT = 'Georgia, "Times New Roman", serif'
type PreparedCard = { key: string; url: string; file: File }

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

// The logo is optional until the church supplies its transparent PNG.
let logoPromise: Promise<HTMLImageElement | null> | null = null
function loadChurchLogo() {
  if (!logoPromise) logoPromise = new Promise<HTMLImageElement | null>(resolve => {
    const logo = new Image()
    logo.onload = () => resolve(logo)
    logo.onerror = () => resolve(null)
    logo.src = LOGO_URL
  })
  return logoPromise
}

async function prepareCard(card: DeckCard): Promise<PreparedCard> {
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

  // Small side watermark, baked into the exported PNG as well as the preview.
  const logo = await loadChurchLogo()
  if (logo && logo.naturalWidth && logo.naturalHeight) {
    const scale = Math.min(150 / logo.naturalWidth, 115 / logo.naturalHeight)
    const w = logo.naturalWidth * scale
    const h = logo.naturalHeight * scale
    ctx.save()
    ctx.globalAlpha = 0.32
    ctx.drawImage(logo, 130 - w / 2, 515 - h / 2, w, h)
    ctx.restore()
  }

  const area = safeAreas[design]
  const left = CARD_WIDTH * area.left
  const right = CARD_WIDTH * (1 - area.right)
  const top = CARD_HEIGHT * area.top
  const bottom = CARD_HEIGHT * (1 - area.bottom)
  const width = right - left
  const height = bottom - top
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
  for (; size >= 12; size--) {
    ctx.font = `${size}px ${CARD_FONT}`
    lines = wrapScripture(ctx, card.text, width - 24)
    const widest = Math.max(...lines.map(line => inkWidth(ctx, line)), 0)
    lineHeight = Math.ceil(size * 1.23)
    refSize = Math.max(12, Math.min(40, Math.round(size * 0.70)))
    ctx.font = `bold ${refSize}px ${CARD_FONT}`
    const refWidth = inkWidth(ctx, card.reference)
    refHeight = Math.ceil(refSize * 1.5)
    gap = Math.max(8, Math.round(size * 0.22))
    total = lines.length * lineHeight + gap + refHeight
    if (widest <= width - 20 && refWidth <= width - 20 && total <= height - 12) break
  }
  if (size < 12) throw new Error('This Scripture is too long for the fixed card.')
  let y = top + (height - total) / 2
  ctx.fillStyle = '#343b25'
  ctx.font = `${size}px ${CARD_FONT}`
  for (const line of lines) {
    drawCenteredLine(ctx, line, left, right, y, lineHeight)
    y += lineHeight
  }
  ctx.font = `bold ${refSize}px ${CARD_FONT}`
  ctx.fillStyle = '#6b5634'
  drawCenteredLine(ctx, card.reference, left, right, y + gap, refHeight)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not create PNG.')), 'image/png')
  })
  return {
    key: String(card.id),
    url: canvas.toDataURL('image/png'),
    file: new File([blob], `promise-${card.id}.png`, { type: 'image/png' })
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
const ADMIN_BOX_KEY = 'bethany-admin-box-2027'
const ADMIN_TOKEN_KEY = 'bethany-admin-session-2027'
const recipientMode = new URLSearchParams(window.location.search).has('box')
type CycleBox = SharedBox & { refill_cycle: number }
type SavedBox = { id: string; name: string }

// The public key can read/draw from invitations. Admin RPCs require a server token.
async function rpc<T>(name: string, args: Record<string, string | number>): Promise<T> {
  const base = import.meta.env.VITE_SUPABASE_URL as string
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  const response = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST', headers, body: JSON.stringify(args)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data?.message || 'Request failed. Please try again.')
  return data as T
}
async function getBox(id: string, password = '') {
  const data = await rpc<CycleBox>('get_promise_box_v2', { p_box_id: id, p_password: password })
  if (!Number.isInteger(data.refill_cycle)) throw new Error('Please run the refill SQL migration first.')
  return data
}
function getInviteLink(id: string) {
  const url = new URL(window.location.pathname, window.location.origin)
  url.searchParams.set('box', id)
  return url.toString()
}
function initialBoxId(): string | null {
  if (recipientMode) return getBoxIdFromUrl()
  try {
    const adminBox = localStorage.getItem(ADMIN_BOX_KEY)
    // Preserve the existing admin's previous active box on first upgrade.
    return adminBox === '' ? null : adminBox || localStorage.getItem(LAST_BOX_KEY)
  } catch { return null }
}
function readAdminToken() {
  if (recipientMode) return ''
  try { return sessionStorage.getItem(ADMIN_TOKEN_KEY) || '' } catch { return '' }
}
function storeAdminToken(token: string) {
  try {
    if (token) sessionStorage.setItem(ADMIN_TOKEN_KEY, token)
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY)
  } catch { /* still works for this page */ }
}

export default function App() {
  const [boxId] = useState(initialBoxId)
  const [adminToken, setAdminToken] = useState('')
  const [adminChecking, setAdminChecking] = useState(!recipientMode)
  const [adminPassword, setAdminPassword] = useState('')
  const [logoAvailable, setLogoAvailable] = useState(false)
  const isAdmin = !recipientMode && Boolean(adminToken)
  const [renameName, setRenameName] = useState('')

  const [history, setHistory] = useState<number[]>(
    () => readBoxHistory(boxId)
  )

  const [selected, setSelected] = useState<number | null>(null)

  const [drawing, setDrawing] = useState(false)
  const [view, setView] = useState<'box' | 'history' | 'share' | 'boxes'>('box')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // Shared box state
  const [sharedBox, setSharedBox] =
    useState<CycleBox | null>(null)


  const [password, setPassword] = useState('')
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [myBoxes, setMyBoxes] = useState<SavedBox[]>([])
  const [newBoxName, setNewBoxName] = useState('')
  const [createdBox, setCreatedBox] = useState<SavedBox | null>(null)
  // Admin only: cards left in each of the admin's boxes, by box ID.
  const [boxCounts, setBoxCounts] = useState<Record<string, number>>({})

  const [needsPassword, setNeedsPassword] = useState(false)
  const [loading, setLoading] = useState(Boolean(boxId))
  const [error, setError] = useState('')

  const [preparedCard, setPreparedCard] = useState<PreparedCard | null>(null)
  const [imageError, setImageError] = useState(false)
  const [showSavePreview, setShowSavePreview] = useState(false)
  const drawLock = useRef(false)
  const pageRef = useRef<HTMLElement>(null)
  const pageContentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    void loadChurchLogo().then(logo => { if (active) setLogoAvailable(Boolean(logo)) })
    if (recipientMode) return () => { active = false }
    const token = readAdminToken()
    if (!token) {
      setAdminChecking(false)
      return () => { active = false }
    }
    void rpc<SavedBox[]>('admin_list_promise_boxes', { p_token: token }).then(boxes => {
      if (!active) return
      setMyBoxes(boxes)
      setAdminToken(token)
    }).catch(() => {
      if (active) storeAdminToken('')
    }).finally(() => { if (active) setAdminChecking(false) })
    return () => { active = false }
  }, [])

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


  const compatibleBox = sharedBox?.card_count === BOX_CARD_COUNT
  const card = compatibleBox ? deck.find(v => v.id === selected) : undefined
  const image = preparedCard?.key === String(selected) ? preparedCard : null

  // Prepare the PNG before the user taps Save/Share. Native mobile sharing
  // needs a fresh user gesture and must not wait for artwork/font downloads.
  useEffect(() => {
    let cancelled = false
    setPreparedCard(null)
    setImageError(false)
    setShowSavePreview(false)
    if (card) {
      void prepareCard(card).then(result => {
        if (!cancelled) setPreparedCard(result)
      }).catch(err => {
        console.error(err)
        if (!cancelled) setImageError(true)
      })
    }
    return () => { cancelled = true }
  }, [card])

  const remaining = sharedBox?.remaining ?? 0

  const pendingDraw = boxId
    ? Boolean(localStorage.getItem(`pending-draw-${boxId}`))
    : false

  const canDraw =
    !drawing &&
    !loading &&
    (recipientMode || isAdmin) &&
    Boolean(boxId && sharedBox && compatibleBox) &&
    (remaining > 0 || pendingDraw)

  // Admin navigation never writes a recipient invitation into the address bar.
  useEffect(() => {
    if (!isAdmin || !boxId || !sharedBox || !compatibleBox) return
    try { localStorage.setItem(ADMIN_BOX_KEY, boxId) } catch { /* optional */ }
  }, [isAdmin, boxId, sharedBox, compatibleBox])

  useEffect(() => {
    setRenameName(sharedBox?.name || '')
  }, [sharedBox?.name])

  // Admin only: look up how many cards are left in each of their boxes.
  // Runs on the admin home screen and whenever the My boxes list is opened.
  useEffect(() => {
    if (!isAdmin || myBoxes.length === 0) return
    if (boxId && view !== 'boxes') return
    let cancelled = false
    void Promise.allSettled(myBoxes.map(b => getBox(b.id))).then(results => {
      if (cancelled) return
      const counts: Record<string, number> = {}
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') counts[myBoxes[i].id] = r.value.remaining
      })
      setBoxCounts(counts)
    })
    return () => { cancelled = true }
  }, [isAdmin, myBoxes, boxId, view])

  // Admin only: "120 of 250 left" for a box, using live data for the open box.
  function countLabel(id: string) {
    const n = id === boxId && sharedBox ? sharedBox.remaining : boxCounts[id]
    return typeof n === 'number' ? `${n} of ${BOX_CARD_COUNT} left` : ''
  }

  // Load a shared box when someone opens an invitation
  useEffect(() => {
    if (!boxId || (!recipientMode && !isAdmin)) return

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
  }, [boxId, isAdmin])

  // Refresh the shared card count every 10 seconds
  const isConnected = sharedBox !== null

  useEffect(() => {
    if (!boxId || !isConnected || drawing || (!recipientMode && !isAdmin)) return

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
  }, [boxId, password, isConnected, drawing, isAdmin])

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

  async function loginAdmin() {
    if (recipientMode || busy || !adminPassword) return
    setBusy(true)
    setError('')
    try {
      const token = await rpc<string>('admin_promise_login', { p_password: adminPassword })
      const boxes = await rpc<SavedBox[]>('admin_list_promise_boxes', { p_token: token })
      storeAdminToken(token)
      setMyBoxes(boxes)
      setAdminToken(token)
      setAdminPassword('')
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
  }

  async function logoutAdmin() {
    if (!isAdmin || busy || drawing) return
    setBusy(true)
    try { await rpc<null>('admin_promise_logout', { p_token: adminToken }) }
    catch { /* local sign-out still works */ }
    finally {
      storeAdminToken('')
      window.location.reload()
    }
  }

  async function renameBox() {
    const name = renameName.trim()
    if (!isAdmin || !boxId || !name || busy) return
    setBusy(true)
    setError('')
    try {
      await rpc<null>('admin_rename_promise_box', { p_token: adminToken, p_box_id: boxId, p_name: name })
      setSharedBox(await getBox(boxId, password))
      setMyBoxes(await rpc<SavedBox[]>('admin_list_promise_boxes', { p_token: adminToken }))
      setNotice('Box name updated.')
    } catch (err) { setError(getErrorMessage(err)) }
    finally { setBusy(false) }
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

  // Share an invitation to any box by its ID and name
  async function shareInvite(id: string, name: string) {
    if (!isAdmin) return
    setError('')
    setNotice('')
    setInviteLink(null)

    const url = getInviteLink(id)

    try {
      if (navigator.share) {
        await navigator.share({
          title: name,
          text: `Join "${name}" and draw a Bible promise for 2027!`,
          url
        })
      } else {
        await navigator.clipboard.writeText(url)
        setNotice('Invitation link copied!')
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setInviteLink(url)
      setError('Please copy the invitation link below.')
    }
  }

  // Create a separate named box for another group
  async function createNewBox() {
    const name = newBoxName.trim()
    if (!isAdmin || !name || busy) return
    setBusy(true)
    setError('')
    try {
      if (deck.length !== BOX_CARD_COUNT) throw new Error('The final 70-verse collection is missing.')
      const id = await rpc<string>('admin_create_promise_box', { p_token: adminToken, p_name: name })
      setMyBoxes(previous => [{ id, name }, ...previous.filter(b => b.id !== id)])
      setCreatedBox({ id, name })
      setNewBoxName('')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function openBox(id: string) {
    if (!isAdmin) return
    try { localStorage.setItem(ADMIN_BOX_KEY, id) } catch {
      setError('Please enable browser storage to switch boxes.')
      return
    }
    window.location.assign(window.location.pathname)
  }

  function showView(next: 'box' | 'history' | 'share' | 'boxes') {
    if (!isAdmin && (next === 'share' || next === 'boxes')) return
    setSelected(null)
    setNotice('')
    setError('')
    setInviteLink(null)
    if (next !== 'share') setCreatedBox(null)
    setView(next)
  }

  // All draws use the same server-backed box
  async function draw() {
    if (!boxId || !canDraw || drawLock.current) return

    drawLock.current = true

    setDrawing(true)
    setNotice('')
    setError('')
    setView('box')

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
  function downloadCard() {
    if (!image) return
    const a = document.createElement('a')
    a.href = image.url
    a.download = image.file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  async function exportCard() {
    if (!image || busy) return
    setBusy(true)
    setNotice('')
    try {
      if (isMobileDevice()) {
        const data = { files: [image.file] }
        if (navigator.share && navigator.canShare?.(data)) {
          // Call directly inside the click event, before any await work.
          await navigator.share(data)
          return
        }
        if (isMobileDevice()) {
          setShowSavePreview(true)
          return
        }
      }
      downloadCard()
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        if (isMobileDevice()) setShowSavePreview(true)
        else setNotice(t.error)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <main ref={pageRef} lang="en" className="page">
        <div ref={pageContentRef} className="page-content">

        <header>
          {logoAvailable && <img className="church-logo" src={LOGO_URL} alt="Bethany Prayer House logo" />}
          <div className="ornament" aria-hidden="true">
            ❋ ─── ❋ ─── ❋
          </div>

          <p className="year">Bethany Prayer House</p>
          
          <div/>

          <h1>{t.title}</h1>

          {(recipientMode || isAdmin) && sharedBox && compatibleBox && (
            <p className="box-name">{sharedBox.name}</p>
          )}
        </header>


        <AnimatePresence mode="wait">

          {/* Loading screen */}
          {adminChecking ? (
            <motion.section key="admin-checking" className="panel"><p>Checking admin access…</p></motion.section>
          ) : !recipientMode && !isAdmin ? (
            <motion.section key="admin-login" className="panel">
              <img className="welcome-box" src="/artwork/promise-box.webp" alt="Bethany Prayer House promise box" />
              <h2>Admin access</h2>
              <form className="shared-form" onSubmit={e => { e.preventDefault(); void loginAdmin() }}>
                <label htmlFor="admin-password">Admin password</label>
                <input id="admin-password" type="password" autoComplete="current-password" value={adminPassword}
                  onChange={e => setAdminPassword(e.target.value)} required />
                <button className="primary" disabled={busy || !adminPassword} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
              </form>
              <p className="form-note">Received a promise box? Open the invitation link you were sent.</p>
            </motion.section>
          ) : isAdmin && !boxId ? (
            <motion.section key="admin-home" className="panel">
              <img className="welcome-box" src="/artwork/promise-box.webp" alt="Bethany Prayer House promise box" />
              <h2>My boxes</h2>
              {myBoxes.length > 0 && <div className="history-grid">{myBoxes.map(b => (
                <button className="history-item box-entry" key={b.id} onClick={() => openBox(b.id)}>
                  <span>{b.name}</span>
                  {countLabel(b.id) && <span className="box-count">{countLabel(b.id)}</span>}
                </button>
              ))}</div>}
              {createdBox ? <div className="share-option">
                <h3>{createdBox.name} {t.ready}</h3>
                <div className="form-actions">
                  <button className="primary" onClick={() => void shareInvite(createdBox.id, createdBox.name)}>{t.shareInvite}</button>
                  <button className="secondary" onClick={() => openBox(createdBox.id)}>{t.openBox}</button>
                </div>
                <button className="subtle-link" onClick={() => setCreatedBox(null)}>{t.createAnother}</button>
              </div> : <form className="shared-form" onSubmit={e => { e.preventDefault(); void createNewBox() }}>
                <label htmlFor="first-box-name">Create a named box</label>
                <input id="first-box-name" value={newBoxName} onChange={e => setNewBoxName(e.target.value)}
                  placeholder={t.boxNamePlaceholder} maxLength={60} required />
                <button className="primary" type="submit" disabled={busy || !newBoxName.trim()}>{busy ? t.creating : t.createBox}</button>
              </form>}
            </motion.section>
          ) : loading ? (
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
              {isAdmin && <button className="secondary" onClick={() => {
                try { localStorage.setItem(ADMIN_BOX_KEY, '') } catch { /* optional */ }
                window.location.assign(window.location.pathname)
              }}>Return to My boxes</button>}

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
              <p>This link is for the earlier test collection. {isAdmin ? 'Open a compatible box or create a new one.' : 'Please ask the organizer for a current invitation.'}</p>
              {isAdmin && <button className="secondary" onClick={() => {
                try { localStorage.setItem(ADMIN_BOX_KEY, '') } catch { /* optional */ }
                window.location.assign(window.location.pathname)
              }}>Return to My boxes</button>}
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
                <img className="fixed-promise-card" src={image.url}
                  alt={`${card.text} — ${card.reference}`}
                  width={CARD_WIDTH} height={CARD_HEIGHT} />
              ) : (
                <div className="card-render-placeholder" role="status">
                  {imageError ? t.error : t.preparing}
                </div>
              )}


              <div className="actions">
                <button
                  disabled={busy || !image}
                  onClick={() => void exportCard()}
                >
                  <Download size={20} />
                  {t.save}
                </button>


              <button
                className="secondary"
                onClick={() => showView('box')}
              >
                <ArrowLeft size={20} />
                {t.back}
              </button>
              </div>
              {showSavePreview && image && (
                <section className="mobile-save-preview" aria-label="Save image preview">
                  <p>{t.saveHint}</p>
                  <img src={image.url} alt={`${card.reference} — ${t.save}`} />
                  <div className="actions">
                    <button onClick={() => downloadCard()}>{t.downloadPng}</button>
                    <button onClick={() => setShowSavePreview(false)}>{t.close}</button>
                  </div>
                </section>
              )}
            </motion.section>

            /* Saved cards */
          ) : view === 'history' ? (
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
                    {deck.find(v => v.id === id)?.reference}
                  </button>
                ))}</div>
              )}

              <button
                className="secondary"
                onClick={() => showView('box')}
              >
                <ArrowLeft size={20} />
                {t.back}
              </button>
            </motion.section>

            /* Share this box or a new named box */
          ) : isAdmin && view === 'share' && boxId ? (
            <motion.section
              key="share"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="panel"
            >
              <h2>{t.shareTitle}</h2>

              <div className="share-option">
                <h3>{t.thisBox}</h3>
                <form className="shared-form" onSubmit={e => { e.preventDefault(); void renameBox() }}>
                  <label htmlFor="rename-box">Box name</label>
                  <input id="rename-box" value={renameName} onChange={e => setRenameName(e.target.value)} maxLength={60} required />
                  <button className="secondary" type="submit" disabled={busy || !renameName.trim() || renameName.trim() === sharedBox.name}>Save name</button>
                </form>
                <p className="form-note">{t.thisBoxNote}</p>
                <button className="secondary" disabled={busy || renameName.trim() !== sharedBox.name} onClick={() => void shareInvite(boxId, sharedBox.name)}>
                  <Share2 size={20} />
                  {t.shareInvite}
                </button>
              </div>

              <div className="share-option">
                {createdBox ? (
                  <>
                    <h3>{createdBox.name} {t.ready}</h3>
                    <p className="form-note">{t.newBoxNote}</p>
                    <div className="form-actions">
                      <button className="primary" onClick={() => void shareInvite(createdBox.id, createdBox.name)}>
                        <Share2 size={20} />
                        {t.shareInvite}
                      </button>
                      <button className="secondary" onClick={() => openBox(createdBox.id)}>
                        {t.openBox}
                      </button>
                    </div>
                    <button className="subtle-link" onClick={() => setCreatedBox(null)}>
                      {t.createAnother}
                    </button>
                  </>
                ) : (
                  <form
                    className="shared-form"
                    onSubmit={e => {
                      e.preventDefault()
                      void createNewBox()
                    }}
                  >
                    <label htmlFor="new-box-name">{t.newBox}</label>
                    <input
                      id="new-box-name"
                      value={newBoxName}
                      onChange={e => setNewBoxName(e.target.value)}
                      placeholder={t.boxNamePlaceholder}
                      maxLength={60}
                      required
                    />
                    <p className="form-note">{t.newBoxNote}</p>
                    <div className="form-actions">
                      <button className="primary" type="submit" disabled={busy || !newBoxName.trim()}>
                        {busy ? t.creating : t.createBox}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <button className="secondary" onClick={() => showView('box')}>
                <ArrowLeft size={20} />
                {t.back}
              </button>
            </motion.section>

            /* Every box this person has opened or created */
          ) : isAdmin && view === 'boxes' ? (
            <motion.section
              key="boxes"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="panel"
            >
              <h2>{t.myBoxes}</h2>

              {myBoxes.length === 0 ? (
                <p>{t.noBoxes}</p>
              ) : (
                <div className="history-grid">{myBoxes.map(b => (
                  <button
                    className="history-item box-entry"
                    key={b.id}
                    aria-current={b.id === boxId ? 'true' : undefined}
                    disabled={b.id === boxId}
                    onClick={() => openBox(b.id)}
                  >
                    <span>{b.name}{b.id === boxId ? ` (${t.current})` : ''}</span>
                    {countLabel(b.id) && <span className="box-count">{countLabel(b.id)}</span>}
                  </button>
                ))}</div>
              )}

              <div className="form-actions">
                <button className="secondary" onClick={() => showView('share')}>
                  {t.createBox}
                </button>
                <button className="secondary" onClick={() => showView('box')}>
                  <ArrowLeft size={20} />
                  {t.back}
                </button>
              </div>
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

        {/* Main navigation */}
        {!loading &&
          !needsPassword &&
          boxId && sharedBox && compatibleBox && (
            <>
              <div className="box-toolbar">
                {/* Admin only: cards left in the open box */}
                {isAdmin && (
                  <p className="remaining" aria-live="polite">{remaining} of {BOX_CARD_COUNT} cards left</p>
                )}
                {view !== 'history' && (
                  <button className="secondary" disabled={drawing} onClick={() => showView('history')}>
                    <BookOpen size={20} />
                    {t.history}
                  </button>
                )}
                {isAdmin && view !== 'share' && (
                  <button className="secondary" disabled={drawing} onClick={() => showView('share')}>
                    <Share2 size={20} />
                    {t.shareBox}
                  </button>
                )}
                {isAdmin && view !== 'boxes' && (
                  <button className="secondary" disabled={drawing} onClick={() => showView('boxes')}>
                    <Boxes size={20} />
                    {t.myBoxes}
                  </button>
                )}
              </div>

            </>
          )}

        {isAdmin && inviteLink && (
          <div className="invite-row">
            <input className="invitation-link" aria-label="Invitation link" readOnly
              value={inviteLink} onFocus={e => e.target.select()} />
            <button className="secondary" onClick={() => setInviteLink(null)}>{t.close}</button>
          </div>
        )}
        {isAdmin && <button className="subtle-link admin-sign-out" disabled={busy || drawing} onClick={() => void logoutAdmin()}>Admin sign out</button>}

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
        </div>
      </main>
    </MotionConfig>
  )
}