import { useState } from 'react'
import { apiDownload } from '../api'
import { useI18n } from '../i18n'
import type { MessageKey } from '../i18n/ru'
import { ErrorBox, Icon, PageHead, apiErrorText } from '../ui'

interface IntegrationCard {
  key: string
  nameKey?: MessageKey
  name?: string
  icon: string
  desc: MessageKey
  steps: MessageKey[]
  endpoint: string
  file: string
}

const CARDS: IntegrationCard[] = [
  {
    key: 'notion',
    name: 'Notion',
    icon: 'file',
    desc: 'intNotionDesc',
    steps: ['intNotionStep1', 'intNotionStep2', 'intNotionStep3'],
    endpoint: '/integrations/export/notion',
    file: 'astra-notion.zip',
  },
  {
    key: 'obsidian',
    name: 'Obsidian',
    icon: 'folder',
    desc: 'intObsidianDesc',
    steps: ['intObsidianStep1', 'intObsidianStep2', 'intObsidianStep3'],
    endpoint: '/integrations/export/obsidian',
    file: 'astra-obsidian.zip',
  },
  {
    key: 'google',
    nameKey: 'intGoogleName',
    icon: 'planner',
    desc: 'intGoogleDesc',
    steps: ['intGoogleStep1', 'intGoogleStep2', 'intGoogleStep3'],
    endpoint: '/integrations/export/google-calendar',
    file: 'astra-calendar.ics',
  },
  {
    key: 'anki',
    name: 'Anki',
    icon: 'book',
    desc: 'intAnkiDesc',
    steps: ['intAnkiStep1', 'intAnkiStep2', 'intAnkiStep3'],
    endpoint: '/integrations/export/anki',
    file: 'astra-anki.txt',
  },
]

export default function IntegrationsPage() {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const download = async (card: IntegrationCard) => {
    if (busy) return
    setBusy(card.key)
    setErrors((prev) => ({ ...prev, [card.key]: '' }))
    try {
      await apiDownload(card.endpoint, card.file)
    } catch (err) {
      setErrors((prev) => ({ ...prev, [card.key]: apiErrorText(err, t as never) }))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('intEyebrow')} title={t('intTitle')} sub={t('intSub')} />

      <div className="hint-box">
        <Icon name="shield" size={16} />
        <span>
          <b>{t('intHowTitle')}.</b> {t('intHowText')}
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {CARDS.map((card) => (
          <section className="card flex min-w-0 flex-col p-5" key={card.key}>
            <div className="card-head">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon name={card.icon} size={21} />
                </span>
                <h2 className="card-title">{card.nameKey ? t(card.nameKey) : card.name}</h2>
              </div>
              <span className="chip chip-sm">{t('intTagExport')}</span>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-text-2">{t(card.desc)}</p>

            <ol className="mt-4 flex list-none flex-col gap-2.5 p-0">
              {card.steps.map((step, index) => (
                <li className="flex items-start gap-2.5" key={step}>
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-bold text-accent-text">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-text-2">{t(step)}</span>
                </li>
              ))}
            </ol>

            {errors[card.key] && (
              <div className="mt-3">
                <ErrorBox>{errors[card.key]}</ErrorBox>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary max-[900px]:min-h-[44px]"
                onClick={() => void download(card)}
                disabled={busy === card.key}
              >
                <Icon name="download" size={16} />
                {busy === card.key ? t('intDownloading') : t('intDownload')}
              </button>
              <span className="rec-meta">{card.file}</span>
            </div>
          </section>
        ))}
      </div>

      <section className="card p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <Icon name="link" size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="card-title">{t('intSoonTitle')}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-text-2">{t('intSoonText')}</p>
          </div>
        </div>
      </section>
    </div>
  )
}
