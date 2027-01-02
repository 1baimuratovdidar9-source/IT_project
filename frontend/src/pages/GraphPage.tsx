import { lazy, Suspense } from 'react'
import { Icon, PageHead } from '../ui'
import GraphCanvas from '../graph/GraphCanvas'
const GeometryCanvas = lazy(() => import('../graph/GeometryCanvas'))
import { fmtNum } from '../graph/engine'
import GraphLibraryModal from '../graph/GraphLibraryModal'
import { ExpressionPanel } from '../graph/ExpressionPanel'
import { RightPanel } from '../graph/RightPanel'
import { GraphSaveModal } from '../graph/GraphSaveModal'
import { useGraphState } from '../graph/useGraphState'

export default function GraphPage() {
  const {
    theme,
    t,
    navigate,
    returnTo,
    state,
    setState,
    guidedOpen,
    setGuidedOpen,
    picked,
    setPicked,
    colorOpen,
    setColorOpen,
    notice,
    modal,
    setModal,
    saveName,
    setSaveName,
    analysisOpen,
    setAnalysisOpen,
    parsedList,
    scope,
    lang,
    analysis,
    analysisTarget,
    scenario,
    guidedDone,
    hasVisible,
    examples,
    addExpression,
    updateExpression,
    removeExpression,
    selectExpression,
    updateSlider,
    togglePlay,
    resetSlider,
    setViewport,
    setMode,
    startScenario,
    exitScenario,
    markStep,
    applyGuidedStep,
    answerQuestion,
    openSaveModal,
    openSavedModal,
    confirmSave,
    applyOpenedGraph,
  } = useGraphState()


  return (
    <div className="page">
      <PageHead eyebrow={t('graphEyebrow')} title={t('graphTitle')} sub={t('graphSub')}>
        <div className="inline-flex rounded-xl border border-border bg-panel-2 p-1" role="tablist" aria-label={t('graphTitle')}>
          {(['graph', 'geometry'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={state.mode === mode}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold transition ${
                state.mode === mode ? 'bg-panel text-text shadow-card' : 'text-muted hover:text-text'
              }`}
              onClick={() => setMode(mode)}
            >
              {mode === 'graph' ? t('graphModeGraph') : t('graphModeGeometry')}
            </button>
          ))}
        </div>
        {state.mode === 'graph' && (
          <button
            type="button"
            className={`btn btn-sm ${guidedOpen ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => setGuidedOpen((v) => !v)}
            aria-pressed={guidedOpen}
          >
            <Icon name="lightbulb" size={15} />
            {t('graphGuided')}
          </button>
        )}
        <button type="button" className="btn btn-soft btn-sm" onClick={openSavedModal}>
          <Icon name="book" size={15} />
          {t('graphMyGraphs')}
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={openSaveModal}>
          <Icon name="check" size={15} />
          {t('graphSave')}
        </button>
        {returnTo && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(returnTo)}>
            <Icon name="arrowLeft" size={15} />
            {t('graphBackToQuestion')}
          </button>
        )}
      </PageHead>

      {notice && (
        <div className="hint-box">
          <Icon name="check" size={15} /> {notice}
        </div>
      )}

      {state.skillTitle && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="chip chip-sm">
            <Icon name="target" size={13} />
            {t('graphActiveSkill')}: {state.skillTitle}
          </span>
          {state.topicTitle && <span className="chip chip-sm">{state.topicTitle}</span>}
        </div>
      )}

      {state.mode === 'graph' ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)_304px]">
          <ExpressionPanel
            expressions={state.expressions}
            selectedId={state.selectedId}
            parsedList={parsedList}
            colorOpen={colorOpen}
            setColorOpen={setColorOpen}
            updateExpression={updateExpression}
            selectExpression={selectExpression}
            removeExpression={removeExpression}
            addExpression={addExpression}
            examples={examples}
            t={t}
          />

          {/* ------------------------------------------------------ graph canvas */}
          <div className="flex min-w-0 flex-col gap-4">
            <section className="card relative h-[440px] overflow-hidden p-0 sm:h-[520px] xl:h-[600px]">
              <GraphCanvas
                viewport={state.viewport}
                onViewport={setViewport}
                expressions={parsedList}
                scope={scope}
                picked={picked}
                onPick={(point) => {
                  setPicked(point)
                  if (point) selectExpression(point.exprId)
                }}
                selectedId={state.selectedId}
                theme={theme}
              />
              {!hasVisible && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
                  <div className="max-w-xs rounded-xl border border-border bg-panel/92 px-4 py-3 text-center text-[13px] leading-relaxed text-text-2 shadow-card backdrop-blur">
                    {t('graphCanvasEmpty')}
                  </div>
                </div>
              )}
            </section>

            {state.sliders.length > 0 && (
              <section className="card flex min-w-0 flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphSlidersTitle')}</span>
                  <span className="text-[11.5px] text-muted">{t('graphSlidersHint')}</span>
                </div>
                <div className="flex flex-col gap-3">
                  {state.sliders.map((slider) => (
                    <div key={slider.name} className="flex flex-col gap-2.5 rounded-xl border border-border bg-panel-2 p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="w-5 text-center font-display text-[17px] leading-none font-extrabold text-accent-text italic">{slider.name}</span>
                        <input
                          type="range"
                          className="g-slider min-w-0 flex-1"
                          min={slider.min}
                          max={slider.max}
                          step={slider.step}
                          value={slider.value}
                          onChange={(event) => updateSlider(slider.name, { value: Number(event.target.value) })}
                          aria-label={`${slider.name} = ${slider.value}`}
                        />
                        <span className="w-14 shrink-0 text-right font-mono text-[13px] font-semibold text-text">{fmtNum(slider.value, 2)}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            className="icon-btn size-8"
                            onClick={() => togglePlay(slider.name)}
                            aria-label={slider.playing ? t('graphPause') : t('graphPlay')}
                            title={slider.playing ? t('graphPause') : t('graphPlay')}
                          >
                            <Icon name={slider.playing ? 'x' : 'play'} size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn size-8"
                            onClick={() => resetSlider(slider.name)}
                            aria-label={t('graphSliderReset')}
                            title={t('graphSliderReset')}
                          >
                            <Icon name="refresh" size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            ['min', 'graphSliderMin'],
                            ['max', 'graphSliderMax'],
                            ['step', 'graphSliderStep'],
                          ] as const
                        ).map(([field, labelKey]) => (
                          <label key={field} className="flex items-center gap-1.5 text-[11px] text-muted">
                            <span>{t(labelKey)}</span>
                            <input
                              type="number"
                              className="input h-8 w-20 px-2 py-1 font-mono text-xs"
                              value={slider[field]}
                              step={field === 'step' ? 'any' : undefined}
                              onChange={(event) => {
                                const raw = Number(event.target.value)
                                if (!Number.isFinite(raw)) return
                                if (field === 'min') {
                                  const min = Math.min(raw, slider.max - slider.step)
                                  updateSlider(slider.name, { min, value: Math.max(min, Math.min(slider.max, slider.value)) })
                                } else if (field === 'max') {
                                  const max = Math.max(raw, slider.min + slider.step)
                                  updateSlider(slider.name, { max, value: Math.max(slider.min, Math.min(max, slider.value)) })
                                } else {
                                  const step = Math.abs(raw) || 0.1
                                  updateSlider(slider.name, { step })
                                }
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <RightPanel
            state={state}
            t={t}
            lang={lang}
            guidedOpen={guidedOpen}
            scenario={scenario}
            guidedDone={guidedDone}
            exitScenario={exitScenario}
            startScenario={startScenario}
            applyGuidedStep={applyGuidedStep}
            markStep={markStep}
            answerQuestion={answerQuestion}
            analysis={analysis}
            analysisTarget={analysisTarget}
            analysisOpen={analysisOpen}
            setAnalysisOpen={setAnalysisOpen}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
          <section className="card h-[560px] overflow-hidden p-0 xl:h-[660px]">
            <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">Loading…</div>}>
              <GeometryCanvas
                viewport={state.viewport}
                onViewport={setViewport}
                objects={state.geometry.objects}
                onChange={(objects) => setState((prev) => ({ ...prev, geometry: { objects } }))}
                theme={theme}
              />
            </Suspense>
          </section>
          <section className="card flex min-w-0 flex-col gap-2 p-4">
            <div className="eyebrow">{t('graphModeGeometry')}</div>
            <h2 className="card-title">{t('geoHelpTitle')}</h2>
            <p className="text-[12.5px] leading-relaxed text-text-2">{t('geoHelpText')}</p>
            <p className="text-[11.5px] leading-relaxed text-muted">{t('geoHelpMeasure')}</p>
          </section>
        </div>
      )}

      {/* ------------------------------------------------------------- modals */}
      {modal === 'save' && (
        <GraphSaveModal t={t} saveName={saveName} setSaveName={setSaveName} state={state} confirmSave={confirmSave} onClose={() => setModal(null)} />
      )}
      {modal === 'saved' && <GraphLibraryModal onClose={() => setModal(null)} onOpen={applyOpenedGraph} />}
    </div>
  )
}
