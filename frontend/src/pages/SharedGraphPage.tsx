import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import katex from 'katex'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { BrandMark, Icon, Loader, PageHead } from '../ui'
import GraphCanvas, { type PlotExpression } from '../graph/GraphCanvas'
const GeometryCanvas = lazy(() => import('../graph/GeometryCanvas'))
import { fmtNum, parseExpression } from '../graph/engine'
import { DEFAULT_VIEWPORT, sliderScope, type GraphState, type Viewport } from '../graph/model'
import { getSharedGraph, type SharedGraph } from '../graph/api'

function Katex({ tex }: { tex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, trust: false })
    } catch {
      return tex
    }
  }, [tex])
  return <span dangerouslySetInnerHTML={{ __html: html }} />
}

/** Page frame for a public share link. It has no app navigation and needs no sign-in. */
function SharedShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="border-b border-border bg-bg-soft">
        <div className="mx-auto flex w-full max-w-[1220px] items-center gap-2.5 px-8 py-4 max-[900px]:px-4">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <span className="font-display text-[18px] leading-none font-extrabold tracking-[-0.02em]">Astra</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1220px] px-8 pt-7 pb-16 max-[900px]:px-4">{children}</main>
    </div>
  )
}

/** Read-only view of a graph opened from a share link. No sign-in needed. */
export default function SharedGraphPage() {
  const { token = '' } = useParams()
  const { theme } = useAuth()
  const { t, locale } = useI18n()
  const [graph, setGraph] = useState<SharedGraph | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setFailed(false)
    setGraph(null)
    getSharedGraph(token)
      .then((data) => {
        if (!alive) return
        setGraph(data)
        setViewport(data.state.viewport)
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

  const state: GraphState | null = graph?.state ?? null
  const parsedList: PlotExpression[] = useMemo(
    () => (state ? state.expressions.map((item) => ({ ...item, parsed: parseExpression(item.input) })) : []),
    [state],
  )
  const visibleExpressions = useMemo(() => parsedList.filter((item) => item.input.trim() !== ''), [parsedList])
  const scope = useMemo(() => (state ? sliderScope(state.sliders) : {}), [state])

  if (loading) {
    return (
      <SharedShell>
        <Loader />
      </SharedShell>
    )
  }

  if (failed || !graph || !state) {
    return (
      <SharedShell>
        <div className="page">
          <PageHead eyebrow={t('graphSharedEyebrow')} title={t('graphSharedTitle')} />
          <div className="empty">
            <div className="empty-ico">
              <Icon name="link" size={22} />
            </div>
            <div className="empty-title">{t('graphSharedTitle')}</div>
            <div className="empty-text">{t('graphSharedNotFound')}</div>
            <Link to="/" className="btn btn-soft btn-sm mt-2">
              <Icon name="arrowLeft" size={15} />
              {t('graphOpenInApp')}
            </Link>
          </div>
        </div>
      </SharedShell>
    )
  }

  const updated = new Date(graph.updated_at).toLocaleString(locale, {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <SharedShell>
      <div className="page">
        <PageHead eyebrow={t('graphSharedEyebrow')} title={graph.name} sub={t('graphSharedReadOnly')}>
          <Link to="/graph" className="btn btn-soft btn-sm">
            <Icon name="graph" size={15} />
            {t('graphOpenInApp')}
          </Link>
        </PageHead>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
          <section className="card flex min-w-0 flex-col gap-3 p-4">
            {state.mode === 'geometry' ? (
              <>
                <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphModeGeometry')}</span>
                <div className="mini-empty">{t('geoHelpText')}</div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphExprTitle')}</span>
                  <span className="chip chip-sm">{visibleExpressions.length}</span>
                </div>
                {visibleExpressions.length === 0 ? (
                  <div className="mini-empty">{t('graphCanvasEmpty')}</div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {visibleExpressions.map((item) => (
                      <div key={item.id} className="rounded-xl border border-border bg-panel-2 p-3">
                        <div className="flex items-center gap-2">
                          <span className="size-3 shrink-0 rounded-full border border-border" style={{ background: item.color }} />
                          <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-2">{item.input}</span>
                        </div>
                        <div className="mt-2 border-t border-border/70 pt-2 text-[13px] leading-relaxed text-text-2">
                          {item.parsed.ok ? (
                            <Katex tex={item.parsed.tex} />
                          ) : (
                            <span className="text-[12px] text-red">{item.parsed.error}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {state.sliders.length > 0 && (
                  <div className="border-t border-border pt-3">
                    <div className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                      {t('graphSlidersTitle')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {state.sliders.map((slider) => (
                        <span key={slider.name} className="chip chip-sm font-mono">
                          {slider.name} = {fmtNum(slider.value, 2)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex flex-col gap-1 border-t border-border pt-3 text-[11.5px] text-muted">
              {(state.topicTitle || state.skillTitle) && (
                <span>{`${t('graphSavedAssoc')}: ${[state.topicTitle, state.skillTitle].filter(Boolean).join(' · ')}`}</span>
              )}
              <span>{`${t('graphSharedUpdated')}: ${updated}`}</span>
            </div>
          </section>

          <section className="card h-[440px] overflow-hidden p-0 sm:h-[520px] xl:h-[600px]">
            {state.mode === 'geometry' ? (
              <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">Loading…</div>}>
                <GeometryCanvas
                  viewport={viewport}
                  onViewport={setViewport}
                  objects={state.geometry.objects}
                  onChange={() => {}}
                  theme={theme}
                />
              </Suspense>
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
    </SharedShell>
  )
}
