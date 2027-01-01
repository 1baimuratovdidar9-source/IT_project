import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import { BrandMark, Icon, LangMenu, topicIcon } from '../ui'
import type { PublicOverview } from '../types'

const FEATURES: { icon: string; title: 'landingF1T' | 'landingF2T' | 'landingF3T' | 'landingF4T' | 'landingF5T' | 'landingF6T'; text: 'landingF1X' | 'landingF2X' | 'landingF3X' | 'landingF4X' | 'landingF5X' | 'landingF6X' }[] = [
  { icon: 'knowledge', title: 'landingF1T', text: 'landingF1X' },
  { icon: 'planner', title: 'landingF2T', text: 'landingF2X' },
  { icon: 'analytics', title: 'landingF3T', text: 'landingF3X' },
  { icon: 'book', title: 'landingF4T', text: 'landingF4X' },
  { icon: 'graph', title: 'landingF5T', text: 'landingF5X' },
  { icon: 'folder', title: 'landingF6T', text: 'landingF6X' },
]

const STEPS = [
  { n: '01', icon: 'target', title: 'landingStep1T', text: 'landingStep1X' },
  { n: '02', icon: 'planner', title: 'landingStep2T', text: 'landingStep2X' },
  { n: '03', icon: 'play', title: 'landingStep3T', text: 'landingStep3X' },
] as const

const MOCK_ROWS = [
  { icon: 'refresh', title: 'landingMock1', tag: 'landingMock1Tag', color: 'var(--amber)' },
  { icon: 'target', title: 'landingMock2', tag: 'landingMock2Tag', color: 'var(--blue)' },
  { icon: 'sparkles', title: 'landingMock3', tag: 'landingMock3Tag', color: 'var(--green)' },
] as const

export default function LandingPage() {
  const { t, lang } = useI18n()
  const [overview, setOverview] = useState<PublicOverview | null>(null)

  useEffect(() => {
    let alive = true
    api<PublicOverview>(`/public/overview?lang=${lang}`, { auth: false })
      .then((res) => {
        if (alive) setOverview(res)
      })
      .catch(() => {
        /* The page still works without the counts. */
      })
    return () => {
      alive = false
    }
  }, [lang])

  const stats = [
    { value: overview?.topics_total ?? '—', label: t('landingStatTopics') },
    { value: overview?.skills_total ?? '—', label: t('landingStatSkills') },
    { value: overview?.questions_total ?? '—', label: t('landingStatQuestions') },
  ]
  const topics = (overview?.topics ?? []).slice(0, 9)

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-50 border-b border-border bg-bg-soft/85 backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Astra">
            <BrandMark size={32} />
            <span className="font-display text-[19px] leading-none font-extrabold tracking-[-0.02em]">Astra</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <LangMenu />
            <Link to="/auth" className="btn btn-soft btn-sm max-[900px]:min-h-[44px]">
              {t('landingLogin')}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* hero */}
        <section className="relative overflow-hidden border-b border-border">
          <div className="pointer-events-none absolute -top-44 -right-32 size-120 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-48 -left-28 size-110 rounded-full bg-blue/10 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto grid w-full max-w-[1120px] grid-cols-1 items-center gap-10 px-4 pt-10 pb-12 sm:px-8 sm:pt-16 sm:pb-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <div>
              <div className="eyebrow">{t('landingEyebrow')}</div>
              <h1 className="font-display text-[clamp(34px,6vw,60px)] leading-[1.03] font-extrabold tracking-[-0.035em]">
                {t('landingTitle1')}
                <br />
                <span className="text-accent-text">{t('landingTitle2')}</span>
              </h1>
              <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-text-2 sm:text-base">{t('landingSub')}</p>
              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                <Link to="/auth?mode=register" className="btn btn-primary btn-lg max-[900px]:min-h-[48px]">
                  <Icon name="sparkles" size={18} />
                  {t('landingCta')}
                </Link>
                <Link to="/auth" className="btn btn-soft btn-lg max-[900px]:min-h-[48px]">
                  {t('landingLogin')}
                </Link>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted">
                <Icon name="check" size={14} />
                {t('landingNote')}
              </p>
            </div>

            {/* product preview card */}
            <div className="relative mx-auto w-full max-w-115">
              <div className="pointer-events-none absolute -inset-5 rounded-[36px] bg-accent/8 blur-2xl" aria-hidden="true" />
              <div className="relative rounded-2xl border border-border bg-panel p-4 shadow-card sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10.5px] font-bold tracking-[0.12em] text-accent-text uppercase">{t('landingMockKicker')}</div>
                    <div className="mt-1 font-display text-xl leading-tight font-extrabold tracking-[-0.02em]">{t('landingMockTitle')}</div>
                    <div className="mt-1 text-[12.5px] text-muted">{t('landingMockSub')}</div>
                  </div>
                  <span className="grid size-12 shrink-0 place-items-center rounded-full border-4 border-accent/60 text-[12px] font-extrabold">
                    14%
                  </span>
                </div>

                <div className="mt-4 flex flex-col gap-2">
                  {MOCK_ROWS.map((row) => (
                    <div key={row.title} className="flex items-center gap-2.5 rounded-xl border border-border bg-panel-2 px-3 py-2.5">
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-lg"
                        style={{ background: 'var(--accent-soft)', color: row.color }}
                      >
                        <Icon name={row.icon} size={15} />
                      </span>
                      <span className="min-w-0 flex-1 text-[13px] font-semibold">{t(row.title)}</span>
                      <span className="chip chip-sm shrink-0">{t(row.tag)}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
                    <span>{t('landingMockProgress')}</span>
                    <span className="font-semibold text-text-2">12 / 88</span>
                  </div>
                  <div className="bar mt-1.5 h-1.5">
                    <span style={{ width: '14%', background: 'var(--accent)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* real counts */}
        <section className="border-b border-border bg-bg-soft/60">
          <div className="mx-auto grid w-full max-w-[1120px] grid-cols-3 gap-3 px-4 py-6 sm:px-8 sm:py-8">
            {stats.map((stat) => (
              <div key={stat.label} className="text-center">
                <div className="font-display text-[calc(var(--num-scale)*32px)] leading-none font-extrabold tracking-[-0.03em]">
                  {stat.value}
                </div>
                <div className="mt-1.5 text-[12px] text-muted">{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* how it works */}
        <section className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-8 sm:py-16">
          <div className="eyebrow">{t('landingHowEyebrow')}</div>
          <h2 className="page-title">{t('landingHowTitle')}</h2>
          <div className="mt-6 grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.n} className="card flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent-text">
                    <Icon name={step.icon} size={19} />
                  </span>
                  <span className="font-display text-[24px] leading-none font-extrabold text-muted/50">{step.n}</span>
                </div>
                <div className="font-display text-[16.5px] leading-snug font-bold">{t(step.title)}</div>
                <p className="text-sm leading-relaxed text-text-2">{t(step.text)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* what is inside */}
        <section className="border-y border-border bg-bg-soft/60">
          <div className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-8 sm:py-16">
            <div className="eyebrow">{t('landingInsideEyebrow')}</div>
            <h2 className="page-title">{t('landingInsideTitle')}</h2>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="rounded-2xl border border-border bg-panel p-4 sm:p-5">
                  <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text">
                    <Icon name={feature.icon} size={17} />
                  </span>
                  <div className="mt-3 font-display text-[15.5px] font-bold">{t(feature.title)}</div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-text-2">{t(feature.text)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* topics */}
        {topics.length > 0 && (
          <section className="mx-auto w-full max-w-[1120px] px-4 py-12 sm:px-8 sm:py-16">
            <div className="eyebrow">{t('landingTopicsEyebrow')}</div>
            <h2 className="page-title">{t('landingTopicsTitle')}</h2>
            <p className="page-sub">{t('landingTopicsSub')}</p>
            <div className="mt-6 grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:grid-cols-3">
              {topics.map((topic) => (
                <div key={topic.id} className="flex items-center gap-3 rounded-xl border border-border bg-panel px-3.5 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                    <Icon name={topicIcon(topic.title, topic.slug)} size={15} />
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-snug font-semibold">{topic.title}</span>
                  <span className="shrink-0 text-[11.5px] font-semibold text-muted">{t('landingTopicSkills', { n: topic.skills })}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* closing call to action */}
        <section className="mx-auto w-full max-w-[1120px] px-4 pb-14 sm:px-8 sm:pb-20">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-accent/14 via-panel to-panel p-6 sm:p-10">
            <div className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-accent/12 blur-3xl" aria-hidden="true" />
            <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-[clamp(22px,3.2vw,32px)] leading-tight font-extrabold tracking-[-0.025em]">
                  {t('landingFinalTitle')}
                </h2>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-text-2">{t('landingFinalSub')}</p>
              </div>
              <Link to="/auth?mode=register" className="btn btn-primary btn-lg shrink-0 max-[900px]:min-h-[48px]">
                <Icon name="arrowRight" size={18} />
                {t('landingCta')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-bg-soft/60">
        <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-6 sm:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark size={26} />
            <span className="text-[12.5px] text-muted">{t('landingFooterNote')}</span>
          </div>
          <div className="flex items-center gap-1">
            <Link to="/auth" className="text-link">
              {t('landingLogin')}
            </Link>
            <Link to="/auth?mode=register" className="text-link ml-3">
              {t('landingCta')}
            </Link>
            <Link to="/privacy" className="text-link ml-3">
              {t('privacyLink')}
            </Link>
            <Link to="/feedback" className="text-link ml-3">
              {t('feedbackLink')}
            </Link>
            <a
              className="text-link ml-3"
              href="https://t.me/Astra_learning"
              target="_blank"
              rel="noreferrer noopener"
            >
              {t('communityJoin')}
            </a>
            <a
              className="text-link ml-3"
              href="https://t.me/mid_zu"
              target="_blank"
              rel="noreferrer noopener"
            >
              {t('creatorQuestions')}: @mid_zu
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
