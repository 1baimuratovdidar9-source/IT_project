import { useEffect, useMemo, useState } from 'react'
import katex from 'katex'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { Icon, PageHead } from '../ui'
import GraphCanvas, { type PlotExpression } from '../graph/GraphCanvas'
import GeometryCanvas from '../graph/GeometryCanvas'
import { fmtNum, parseExpression } from '../graph/engine'
import { sliderScope, type GraphState, type Viewport } from '../graph/model'
import { getSharedGraph, type SharedGraph } from '../graph/api'

function Katex({ tex }: { tex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false })
    } catch {
      return tex
    }
  }, [tex])
  return <span dangerouslySetInnerHTML={{ __html: html }} />
}

/** Read-only view of a graph opened from a share link. No sign-in needed. */
export default function SharedGraphPage() {
  const { token = '' } = useParams()
  const { theme } = useAuth()
  const { t } = useI18n()
  const [graph, setGraph] = useState<SharedGraph | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setFailed(false)
    getSharedGraph(token)
      .then((data) => {
        if (alive) setGraph(data)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [token])

  const [viewport, setViewport] = useState<Viewport>(() => graph?.state.viewport ?? { xMin: -10, xMax: 10, yMin: -6.5, yMax: 6.5 })
  useEffect(() => {
    if (graph) setViewport(graph.state.viewport)
  }, [graph])

  const state: GraphState | null = graph?.state ?? null
  const parsedList: PlotExpression[] = useMemo(
    () => (state ? state.expressions.map((item) => ({ ...item, parsed: parseExpression(item.input) })) : []),
    [state],
  )
  const scope = useMemo(() => (state ? sliderScope(state.sliders) : {}), [state])

  if (loading) {
    return (
      <div className="page">
        <div className="mini-empty">…</div>
      </div>
    )
  }

  if (failed || !graph || !state) {
    return (
      <div className="page">
        <PageHead eyebrow={t('graphSharedEyebrow')} title={t('graphSharedTitle')} sub={t('graphSharedNotFound')}>
          <span className="chip chip-sm">
            <Icon name="eye" size={13} />
            {t('graphSharedReadOnly')}
          </span>
        </PageHead>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('graphSharedEyebrow')} title={graph.name} sub={t('graphSharedReadOnly')}>
        <span className="chip chip-sm">
          <Icon name="eye" size={13} />
          {t('graphSharedReadOnly')}
        </span>
      </PageHead>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
        <section className="card flex min-w-0 flex-col gap-3 p-4">
          <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphExprTitle')}</span>
          {parsedList.filter((item) => item.input.trim() !== '').length === 0 ? (
            <div className="mini-empty">{t('graphCanvasEmpty')}</div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {parsedList
                .filter((item) => item.input.trim() !== '')
                .map((item) => (
                  <div key={item.id} className="rounded-xl border border-border bg-panel-2 p-3">
                    <div className="flex items-center gap-2">
                      <span className="size-3 shrink-0 rounded-full border border-border" style={{ background: item.color }} />
                      <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-2">{item.input}</span>
                    </div>
                    <div className="mt-2 border-t border-border/70 pt-2 text-[13px] leading-relaxed text-text-2">
                      {item.parsed.ok ? <Katex tex={item.parsed.tex} /> : <span className="text-[12px] text-red">{item.parsed.error}</span>}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {state.sliders.length > 0 && (
            <div className="border-t border-border pt-3">
              <div className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('graphSlidersTitle')}</div>
              <div className="flex flex-wrap gap-1.5">
                {state.sliders.map((slider) => (
                  <span key={slider.name} className="chip chip-sm font-mono">
                    {slider.name} = {fmtNum(slider.value, 2)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(state.topicTitle || state.skillTitle) && (
            <div className="border-t border-border pt-3 text-[11.5px] text-muted">
              {t('graphSavedAssoc')}: {[state.topicTitle, state.skillTitle].filter(Boolean).join(' · ')}
            </div>
          )}
        </section>

        <section className="card h-[440px] overflow-hidden p-0 sm:h-[520px] xl:h-[600px]">
          {state.mode === 'geometry' ? (
            <GeometryCanvas
              viewport={viewport}
              onViewport={setViewport}
              objects={state.geometry.objects}
              onChange={() => {}}
              theme={theme}
            />
          ) : (
            <GraphCanvas
              viewport={viewport}
              onViewport={setViewport}
              expressions={parsedList}
              scope={scope}
              picked={null}
              onPick={() => {}}
              selectedId={state.selectedId}
              theme={theme}
            />
          )}
        </section>
      </div>
    </div>
  )
}
