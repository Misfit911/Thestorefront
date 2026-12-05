'use client'

import { useCallback } from 'react'
import useSWR from 'swr'
import { PRODUCTS, PROPOSALS_SEED, QUEUE_SEED, STOCK_HISTORY_SEED } from './catalogue'
import type { StudioState, Toast } from './types'

const STUDIO_STATE_KEY = 'commerce-studio/state'

const initialState: StudioState = {
  role: 'Administrator',
  stock: Object.fromEntries(PRODUCTS.map((product) => [product.id, product.stock])),
  proposals: PROPOSALS_SEED,
  stockHistory: STOCK_HISTORY_SEED,
  queue: QUEUE_SEED,
  toasts: [],
}

export function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * In-memory prototype state shared across the studio via SWR's cache.
 * Nothing is fetched or persisted; the key only synchronises components.
 */
export function useStudioStore() {
  const { data, mutate } = useSWR<StudioState>(STUDIO_STATE_KEY, null, {
    fallbackData: initialState,
  })

  const state = data ?? initialState

  const update = useCallback(
    (recipe: (current: StudioState) => StudioState) => {
      mutate((current) => recipe(current ?? initialState), { revalidate: false })
    },
    [mutate],
  )

  const toast = useCallback(
    (message: string, tone: Toast['tone'] = 'success') => {
      update((current) => ({
        ...current,
        toasts: [...current.toasts, { id: createId(), message, tone }],
      }))
    },
    [update],
  )

  return { state, update, toast }
}
