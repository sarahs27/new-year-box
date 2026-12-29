
import { supabase } from './supabase'
import { promises } from '../data/promises'

export type SharedBox = {
  id: string
  name: string
  card_count: number
  remaining: number
}

// Create a new box
export async function createBox(
  name: string,
  password = ''
) {
  const { data, error } = await supabase.rpc(
    'create_promise_box_v2',
    {
      p_name: name,
      p_count: promises.length,
      p_password: password
    }
  )

  if (error) throw error

  return data as string
}

// Check whether a password is required
export async function requiresPassword(id: string) {
  const { data, error } = await supabase.rpc(
    'box_requires_password',
    {
      p_box_id: id
    }
  )

  if (error) throw error

  if (data === null) {
    throw new Error('Box not found')
  }

  return data as boolean
}

// Retrieve a box's information
export async function getBox(
  id: string,
  password = ''
) {
  const { data, error } = await supabase.rpc(
    'get_promise_box_v2',
    {
      p_box_id: id,
      p_password: password
    }
  )

  if (error) throw error

  return data as SharedBox
}

// Draw a card from the shared box
export async function drawSharedCard(
  id: string,
  requestId: string,
  password = ''
) {
  const { data, error } = await supabase.rpc(
    'draw_promise_v2',
    {
      p_box_id: id,
      p_request_id: requestId,
      p_password: password
    }
  )

  if (error) throw error

  return data as number | null
}

// Generate an invitation link
export function getInviteLink(id: string) {
  const url = new URL(window.location.href)

  url.search = ''
  url.hash = ''
  url.searchParams.set('box', id)

  return url.toString()
}

// Retrieve the box ID from an invitation link
export function getBoxIdFromUrl() {
  return new URLSearchParams(
    window.location.search
  ).get('box')
}

// Share an invitation or copy it
export async function shareBox(id: string, name: string) {
  const url = getInviteLink(id)

  if (navigator.share) {
    await navigator.share({
      title: name,
      text: 'Join our New Year Promises box!',
      url
    })
  } else {
    await navigator.clipboard.writeText(url)
  }
}
