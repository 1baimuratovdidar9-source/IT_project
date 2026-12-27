import { api } from '../api'
import type { GraphMode, GraphState } from './model'
import { clearLocalGraphs, hasGraphContent, listLocalGraphs, loadCurrentState } from './storage'

export interface GraphSummary {
  id: number
  name: string
  mode: GraphMode
  topic_title: string | null
  skill_title: string | null
  shared: boolean
  created_at: string
  updated_at: string
}

export interface GraphDetail extends GraphSummary {
  state: GraphState
}

export interface SharedGraph {
  name: string
  state: GraphState
  updated_at: string
}

export async function listGraphs(): Promise<GraphSummary[]> {
  const data = await api<{ graphs: GraphSummary[] }>('/graphs')
  return data.graphs
}

export async function getGraph(id: number): Promise<GraphDetail> {
  const data = await api<{ graph: GraphDetail }>(`/graphs/${id}`)
  return data.graph
}

export async function createGraph(name: string, state: GraphState): Promise<GraphDetail> {
  const data = await api<{ graph: GraphDetail }>('/graphs', { method: 'POST', body: { name, state } })
  return data.graph
}

export async function updateGraph(id: number, patch: { name?: string; state?: GraphState }): Promise<GraphDetail> {
  const data = await api<{ graph: GraphDetail }>(`/graphs/${id}`, { method: 'PUT', body: patch })
  return data.graph
}

export async function deleteGraph(id: number): Promise<void> {
  await api(`/graphs/${id}`, { method: 'DELETE' })
}

export async function setGraphShare(id: number, enabled: boolean): Promise<{ shared: boolean; token: string | null }> {
  return api<{ shared: boolean; token: string | null }>(`/graphs/${id}/share`, {
    method: 'POST',
    body: { enabled },
  })
}

export async function getSharedGraph(token: string): Promise<SharedGraph> {
  return api<SharedGraph>(`/graphs/shared/${encodeURIComponent(token)}`, { auth: false })
}

const MIGRATED_KEY = 'astra_graph_migrated_v1'
let migration: Promise<void> | null = null

/**
 * Move graphs saved in this browser to the account, once per browser.
 * Runs only when the account has no graphs yet.
 */
export function migrateLocalGraphs(): Promise<void> {
  if (migration) return migration
  migration = (async () => {
    try {
      if (localStorage.getItem(MIGRATED_KEY)) return
      const existing = await listGraphs()
      if (existing.length > 0) {
        localStorage.setItem(MIGRATED_KEY, '1')
        return
      }
      for (const entry of listLocalGraphs()) {
        await createGraph(entry.name, entry.state)
      }
      const current = loadCurrentState()
      if (current && hasGraphContent(current)) {
        const name = current.skillTitle || current.topicTitle || new Date().toLocaleString()
        await createGraph(name, current)
      }
      clearLocalGraphs()
      localStorage.setItem(MIGRATED_KEY, '1')
    } catch {
      // The server may be offline. Try again on the next login.
    }
  })().finally(() => {
    migration = null
  })
  return migration
}
