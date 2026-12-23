import { useEffect, useState } from 'react'
import { api } from '../api'
import { ComboChart, Donut } from '../charts'
import { ErrorBox, Icon, Loader, PageHead, fmtNum, plural } from '../ui'

const INSIGHT_ICON = { good: 'trendDown', warning: 'eye', info: 'info' }

function pctText(v) {
  return v == null ? '—' : `${Math.round(v * 100)}%`
}

export default function AnalyticsPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/analytics')
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow="Learning Analytics" title="Аналитика обучения" />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const s = data.summary
  const totalErrors = data.error_distribution.reduce((acc, e) => acc + e.count, 0)
  const compare = [
    { label: 'Стандартные задачи', value: s.standard_rate, color: 'var(--green)', hint: 'Привычные формулировки' },
    { label: 'Нестандартные задачи', value: s.transfer_rate, color: 'var(--blue)', hint: 'Перенос знаний в новые условия' },
    { label: 'Задания со звёздочкой', value: s.challenge_rate, color: 'var(--amber)', hint: 'Повышенная сложность' },
  ]

  return (
    <div className="page">
      <PageHead
        eyebrow="Learning Analytics"
        title="Аналитика обучения"
        sub="Система показывает не активность, а то, как меняется структура твоих знаний."
      />

      <div className="an-stats">
        <section className="card stat-card">
          <div className="stat-label">Индекс знаний</div>
          <div className="stat-value">{s.score}%</div>
          <div className="stat-caption">Взвешенная оценка по всем проверенным темам</div>
        </section>
        <section className="card stat-card">
          <div className="stat-label">Точность решений</div>
          <div className="stat-value">{Math.round(s.accuracy * 100)}%</div>
          <div className="stat-caption">{fmtNum(s.attempts)} попыток · {s.errors_total} ошибок</div>
        </section>
        <section className="card stat-card">
          <div className="stat-label">Удержание знаний</div>
          <div className="stat-value">{s.retention_rate == null ? '—' : `${Math.round(s.retention_rate * 100)}%`}</div>
          <div className="stat-caption">
            {s.retention_attempts
              ? `Точность на темах с уровнем от 70% · ${s.retention_attempts} ${plural(s.retention_attempts, 'проверка', 'проверки', 'проверок')}`
              : 'Появится, когда темы наберут достаточный уровень'}
          </div>
        </section>
        <section className="card stat-card">
          <div className="stat-label">Среднее время решения</div>
          <div className="stat-value">{s.avg_time} с</div>
          <div className="stat-caption">Темы к повторению: {s.due_count} · освоено: {s.mastered}</div>
        </section>
      </div>

      <div className="an-grid">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Активность и точность</h2>
              <div className="card-sub">Последние 14 дней: столбцы — число заданий, линия — точность</div>
            </div>
            <div className="chart-legend">
              <span><i className="lg-bar" /> задания</span>
              <span><i className="lg-line" /> точность</span>
            </div>
          </div>
          <ComboChart daily={data.daily} />
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Структура ошибок</h2>
              <div className="card-sub">Распределение по причинам</div>
            </div>
          </div>
          {totalErrors === 0 ? (
            <div className="mini-empty"><Icon name="check" size={16} /> Ошибок пока нет.</div>
          ) : (
            <div className="donut-wrap">
              <Donut items={data.error_distribution} size={176} thickness={24}>
                <div className="ring-value sm">{totalErrors}</div>
                <div className="ring-label">{plural(totalErrors, 'ошибка', 'ошибки', 'ошибок')}</div>
              </Donut>
              <div className="donut-legend">
                {data.error_distribution.map((e) => (
                  <div className="legend-row" key={e.code}>
                    <span className="type-dot" style={{ background: e.color }} />
                    <span className="legend-name">{e.label}</span>
                    <span className="legend-value">{Math.round((e.count / totalErrors) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="an-grid">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Уровень по темам</h2>
              <div className="card-sub">Оценка Knowledge Engine и уверенность системы</div>
            </div>
          </div>
          {data.topic_mastery.length === 0 ? (
            <div className="mini-empty">Пройди первое задание, чтобы увидеть уровни тем.</div>
          ) : (
            <div className="mastery-list">
              {data.topic_mastery.map((t) => (
                <div className="mastery-row" key={t.topic_id}>
                  <div className="mastery-name">{t.title}</div>
                  <div className="bar">
                    <span style={{ width: `${Math.max(3, t.mastery * 100)}%`, background: t.color }} />
                  </div>
                  <div className="mastery-pct">{Math.round(t.mastery * 100)}%</div>
                  <div className="mastery-conf" title="Уверенность системы">
                    ±{Math.round((1 - t.confidence) * 100)}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Перенос знаний</h2>
              <div className="card-sub">Сравнение типов заданий: где знание работает, а где пока нет</div>
            </div>
          </div>
          <div className="compare-list">
            {compare.map((c) => (
              <div className="compare-item" key={c.label}>
                <div className="compare-top">
                  <div>
                    <div className="compare-label">{c.label}</div>
                    <div className="compare-hint">{c.hint}</div>
                  </div>
                  <div className="compare-value" style={{ color: c.color }}>{pctText(c.value)}</div>
                </div>
                <div className="bar">
                  <span style={{ width: `${Math.max(3, (c.value || 0) * 100)}%`, background: c.color }} />
                </div>
              </div>
            ))}
          </div>
          {s.transfer_rate != null && s.standard_rate != null && s.standard_rate - s.transfer_rate >= 0.2 && (
            <div className="compare-note">
              <Icon name="eye" size={17} />
              Разрыв между стандартными и нестандартными задачами — это зона слепого пятна. Знание есть, но пока не переносится на новые условия.
            </div>
          )}
          {s.transfer_rate == null && (
            <div className="compare-note neutral">
              <Icon name="info" size={17} /> Нестандартных задач пока не было. Они появятся в сессии на этапе проверки и в рекомендациях.
            </div>
          )}
        </section>
      </div>

      {data.insights.length > 0 && (
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Наблюдения системы</h2>
              <div className="card-sub">Автоматические выводы из твоей истории ответов</div>
            </div>
          </div>
          <div className="insight-list">
            {data.insights.map((it, i) => (
              <div className={`insight ${it.kind}`} key={i}>
                <span className="insight-ico">
                  <Icon name={INSIGHT_ICON[it.kind] || 'info'} size={18} />
                </span>
                <span>{it.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
