
// Keep each box's history separate.

export function historyKey(boxId: string | null) {
  return boxId
    ? `promise-history-${boxId}`
    : 'vaagdanamulu-demo-v2'
}

export function readBoxHistory(
  boxId: string | null
): number[] {
  try {
    const saved = JSON.parse(
      localStorage.getItem(historyKey(boxId)) || '[]'
    )

    if (!Array.isArray(saved)) return []

    return [...new Set(
      saved.filter(
        (id): id is number =>
          Number.isInteger(id) && id > 0
      )
    )]
  } catch {
    return []
  }
}

export function saveBoxHistory(
  boxId: string | null,
  history: number[]
) {
  localStorage.setItem(
    historyKey(boxId),
    JSON.stringify(history)
  )
}

// Remember unfinished draw requests.
// This prevents an accidental second draw
// if the internet disconnects.

export function getDrawRequest(boxId: string) {
  const key = `pending-draw-${boxId}`
  const existing = localStorage.getItem(key)

  if (existing) return existing

  const requestId = crypto.randomUUID()

  localStorage.setItem(key, requestId)

  return requestId
}

export function clearDrawRequest(boxId: string) {
  localStorage.removeItem(
    `pending-draw-${boxId}`
  )
}
