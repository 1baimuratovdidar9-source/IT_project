import { useCallback, useEffect, useState } from 'react'
import { useI18n } from './i18n'
import { Icon, ModalPortal } from './ui'
import type { MessageKey } from './i18n/ru'

const TOUR_KEY = 'astra_tour_done_v1'

const STEPS: { icon: string; title: MessageKey; text: MessageKey }[] = [
  { icon: 'sparkles', title: 'tourStep1T', text: 'tourStep1X' },
  { icon: 'knowledge', title: 'tourStep2T', text: 'tourStep2X' },
  { icon: 'planner', title: 'tourStep3T', text: 'tourStep3X' },
  { icon: 'play', title: 'tourStep4T', text: 'tourStep4X' },
]

/** Short first-run tour. It shows once per browser, after the placement check or a skip. */
export default function Tour() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    try {
      if (localStorage.getItem(TOUR_KEY) !== '1') setOpen(true)
    } catch {
      /* ignore */
    }
  }, [])

  const finish = useCallback(() => {
    setOpen(false)
    try {
      localStorage.setItem(TOUR_KEY, '1')
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, finish])

  if (!open) return null
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  return (
    <ModalPortal>
      <div className="modal-backdrop" role="presentation" onClick={finish}>
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-title"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="eyebrow mb-0">{t('tourStepLabel', { n: step + 1, total: STEPS.length })}</span>
            <button type="button" className="icon-btn max-[900px]:size-11" onClick={finish} aria-label={t('tourSkip')}>
              <Icon name="x" size={16} />
            </button>
          </div>

          <div className="mt-3 flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
              <Icon name={current.icon} size={22} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-lg leading-snug font-bold" id="tour-title">
                {t(current.title)}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-text-2">{t(current.text)}</p>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-1.5" aria-hidden="true">
            {STEPS.map((item, index) => (
              <span
                key={item.title}
                className={`h-1.5 rounded-full transition-all ${index === step ? 'w-5 bg-accent' : 'w-1.5 bg-panel-3'}`}
              />
            ))}
          </div>

          <div className="modal-actions mt-4">
            <button type="button" className="btn btn-ghost max-[900px]:min-h-[44px]" onClick={finish}>
              {t('tourSkip')}
            </button>
            {last ? (
              <button type="button" className="btn btn-primary max-[900px]:min-h-[44px]" onClick={finish}>
                <Icon name="check" size={16} />
                {t('tourDone')}
              </button>
            ) : (
              <button type="button" className="btn btn-primary max-[900px]:min-h-[44px]" onClick={() => setStep((s) => s + 1)}>
                {t('tourNext')}
                <Icon name="arrowRight" size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
