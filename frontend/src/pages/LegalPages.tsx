import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import { BrandMark, ErrorBox, Icon, LangMenu, apiErrorText } from '../ui'
import type { Lang } from '../types'

const UPDATED = '2027-01-01'
const COMMUNITY_URL = 'https://t.me/Astra_learning'
const CREATOR_URL = 'https://t.me/mid_zu'
const CREATOR_HANDLE = '@mid_zu'

interface LegalText {
  privacyTitle: string
  privacySub: string
  updatedLabel: string
  sections: { title: string; lines: string[] }[]
  contactsTitle: string
  contactsNote: string
  contactsEmpty: string
  back: string
  feedbackTitle: string
  feedbackSub: string
  feedbackDirect: string
  feedbackName: string
  feedbackNamePlaceholder: string
  feedbackEmail: string
  feedbackEmailPlaceholder: string
  feedbackMessage: string
  feedbackMessagePlaceholder: string
  feedbackSend: string
  feedbackSent: string
  feedbackSentSub: string
  feedbackAgain: string
}

const TEXT: Record<Lang, LegalText> = {
  ru: {
    privacyTitle: 'Политика конфиденциальности и согласие на обработку данных',
    privacySub: 'Какие данные собирает Astra, зачем они нужны и какие права есть у пользователя.',
    updatedLabel: 'Обновлено',
    sections: [
      {
        title: '1. О чём эта политика',
        lines: [
          'Astra — учебная платформа по математике. Эта страница объясняет, какие данные мы собираем, зачем мы их обрабатываем и что пользователь может с ними сделать.',
          'Создавая аккаунт, пользователь соглашается на обработку данных по этой политике. Без этих данных сервис не может сохранять прогресс и давать рекомендации.',
        ],
      },
      {
        title: '2. Какие данные мы собираем',
        lines: [
          '• Данные аккаунта: имя, адрес электронной почты и пароль. Пароль хранится только в виде необратимого хеша.',
          '• Учебные данные: ответы на задания, результаты проверки, время попыток, отметки об использовании подсказок, цели, планы, настройки языка и темы.',
          '• Материалы пользователя: загруженные файлы, сохранённые графики, свои темы, теория и задания.',
          '• Сообщения обратной связи: имя, почта и текст сообщения, если пользователь их указал.',
          '• Технические данные: адрес IP и время запроса для защиты от злоупотреблений и ограничения частоты запросов, а также номер запроса в журнале ошибок.',
        ],
      },
      {
        title: '3. Зачем мы обрабатываем данные',
        lines: [
          '• Чтобы давать доступ к обучению, сохранять прогресс и показывать результаты.',
          '• Чтобы считать оценку навыков и строить рекомендации.',
          '• Чтобы отправлять письма о сбросе пароля и подтверждении адреса.',
          '• Чтобы защищать сервис от злоупотреблений и сбоев.',
          '• Чтобы улучшать алгоритмы по обезличенным данным — только при отдельном добровольном согласии.',
        ],
      },
      {
        title: '4. Согласие',
        lines: [
          'Основная обработка нужна для работы сервиса и начинается при создании аккаунта.',
          'Добровольное согласие на обезличенные данные для улучшения алгоритмов включается и выключается в настройках. Отказ не влияет на обучение и оценки.',
        ],
      },
      {
        title: '5. Хранение и защита',
        lines: [
          'Данные хранятся в базе данных на сервере хостинг-провайдера. Пароли и токены хранятся в виде хешей. Доступ к данным и ключам сервиса ограничен.',
        ],
      },
      {
        title: '6. Передача третьим лицам',
        lines: [
          'Мы не продаём данные и не передаём их для рекламы.',
          'Данные обрабатывают только поставщики хостинга и почтовой доставки, без которых сервис не работает. Государственным органам данные передаются только в случаях, предусмотренных законом.',
        ],
      },
      {
        title: '7. Файлы cookie и локальное хранилище браузера',
        lines: [
          'В браузере хранятся токен входа, выбранный язык, тема, размер шрифта и настройки движения. Рекламных трекеров и сторонней аналитики нет.',
        ],
      },
      {
        title: '8. Права пользователя',
        lines: [
          '• Посмотреть и выгрузить свои данные: настройки → «Скачать данные».',
          '• Изменить имя и пароль в настройках.',
          '• Отозвать добровольное согласие в настройках.',
          '• Удалить аккаунт вместе с учебными данными: настройки → «Удалить аккаунт».',
          'Сообщения обратной связи удаляются после того, как мы ответили на них.',
        ],
      },
      {
        title: '9. Срок хранения и возраст',
        lines: [
          'Данные хранятся, пока существует аккаунт. После удаления аккаунта данные удаляются. Резервные копии хранятся ограниченное время и используются только для восстановления.',
          'Сервис предназначен для школьников и студентов. Если пользователь младше возраста согласия в своей стране, аккаунт создаётся с согласия родителей или опекуна.',
        ],
      },
      {
        title: '10. Изменения политики',
        lines: [
          'Мы обновляем эту страницу при изменении правил обработки данных. Дата обновления указана вверху.',
        ],
      },
    ],
    contactsTitle: '11. Контакты',
    contactsNote: 'По вопросам данных и работы сервиса пиши на почту:',
    contactsEmpty: 'Почта для связи указана на странице обратной связи.',
    back: 'На главную',
    feedbackTitle: 'Обратная связь',
    feedbackSub: 'Нашёл ошибку, есть идея или вопрос? Напиши нам.',
    feedbackDirect: 'Или напиши письмо напрямую:',
    feedbackName: 'Имя (необязательно)',
    feedbackNamePlaceholder: 'Как к тебе обращаться',
    feedbackEmail: 'Почта для ответа (необязательно)',
    feedbackEmailPlaceholder: 'you@example.com',
    feedbackMessage: 'Сообщение',
    feedbackMessagePlaceholder: 'Что случилось или что улучшить?',
    feedbackSend: 'Отправить',
    feedbackSent: 'Спасибо! Сообщение отправлено.',
    feedbackSentSub: 'Мы прочитаем его и ответим, если ты указал почту.',
    feedbackAgain: 'Написать ещё',
  },
  en: {
    privacyTitle: 'Privacy policy and consent to data processing',
    privacySub: 'What data Astra collects, why it needs it and what rights a learner has.',
    updatedLabel: 'Updated',
    sections: [
      {
        title: '1. About this policy',
        lines: [
          'Astra is a learning platform for mathematics. This page explains what data we collect, why we process it and what a learner can do with it.',
          'By creating an account, a learner consents to data processing under this policy. Without this data the service cannot save progress or give recommendations.',
        ],
      },
      {
        title: '2. What data we collect',
        lines: [
          '• Account data: name, email address and password. The password is stored only as an irreversible hash.',
          '• Learning data: answers, check results, time of attempts, hint usage marks, goals, plans, language and theme settings.',
          '• User materials: uploaded files, saved graphs, own topics, theory and tasks.',
          '• Feedback messages: name, email and message text when the user provides them.',
          '• Technical data: IP address and request time for abuse protection and rate limits, plus a request id in the error log.',
        ],
      },
      {
        title: '3. Why we process data',
        lines: [
          '• To give access to learning, save progress and show results.',
          '• To estimate skills and build recommendations.',
          '• To send password reset and address confirmation letters.',
          '• To protect the service from abuse and failures.',
          '• To improve algorithms with de-identified data, only with separate voluntary consent.',
        ],
      },
      {
        title: '4. Consent',
        lines: [
          'The main processing is needed to run the service and starts when an account is created.',
          'Voluntary consent to de-identified data for algorithm improvement can be switched on and off in settings. Refusal does not affect learning or estimates.',
        ],
      },
      {
        title: '5. Storage and protection',
        lines: [
          'Data is stored in a database on the hosting provider server. Passwords and tokens are stored as hashes. Access to data and service keys is limited.',
        ],
      },
      {
        title: '6. Third parties',
        lines: [
          'We do not sell data and do not share it for advertising.',
          'Only hosting and email delivery providers process data, because the service cannot run without them. Data goes to authorities only when the law requires it.',
        ],
      },
      {
        title: '7. Cookies and browser local storage',
        lines: [
          'The browser keeps the sign-in token, chosen language, theme, font size and motion settings. There are no advertising trackers or third-party analytics.',
        ],
      },
      {
        title: '8. Learner rights',
        lines: [
          '• View and export your data: settings → Download data.',
          '• Change name and password in settings.',
          '• Withdraw voluntary consent in settings.',
          '• Delete the account with learning data: settings → Delete account.',
          'Feedback messages are deleted after we answer them.',
        ],
      },
      {
        title: '9. Retention and age',
        lines: [
          'Data is kept while the account exists. After account deletion the data is removed. Backups are kept for a limited time and used only for recovery.',
          'The service is for school and university learners. If a learner is below the consent age in their country, the account is created with consent of a parent or guardian.',
        ],
      },
      {
        title: '10. Policy changes',
        lines: [
          'We update this page when the data rules change. The update date is shown at the top.',
        ],
      },
    ],
    contactsTitle: '11. Contacts',
    contactsNote: 'For questions about data and the service, write to:',
    contactsEmpty: 'The contact address is shown on the feedback page.',
    back: 'Home',
    feedbackTitle: 'Feedback',
    feedbackSub: 'Found a bug, have an idea or a question? Write to us.',
    feedbackDirect: 'Or send an email directly:',
    feedbackName: 'Name (optional)',
    feedbackNamePlaceholder: 'How should we address you',
    feedbackEmail: 'Reply email (optional)',
    feedbackEmailPlaceholder: 'you@example.com',
    feedbackMessage: 'Message',
    feedbackMessagePlaceholder: 'What happened or what to improve?',
    feedbackSend: 'Send',
    feedbackSent: 'Thank you! The message is sent.',
    feedbackSentSub: 'We will read it and reply if you gave an email.',
    feedbackAgain: 'Send another',
  },
  kk: {
    privacyTitle: 'Құпиялылық саясаты және деректерді өңдеуге келісім',
    privacySub: 'Astra қандай деректерді жинайды, олар не үшін қажет және қолданушының қандай құқығы бар.',
    updatedLabel: 'Жаңартылды',
    sections: [
      {
        title: '1. Бұл саясат туралы',
        lines: [
          'Astra — математика бойынша оқу платформасы. Бұл бет қандай деректерді жинайтынымызды, оларды не үшін өңдейтінімізді және қолданушы олармен не істей алатынын түсіндіреді.',
          'Аккаунт ашқанда қолданушы осы саясат бойынша деректерді өңдеуге келісім береді. Бұл деректерсіз сервис прогрессті сақтап, ұсыныс бере алмайды.',
        ],
      },
      {
        title: '2. Қандай деректерді жинаймыз',
        lines: [
          '• Аккаунт деректері: аты, электрондық пошта мекенжайы және құпиясөз. Құпиясөз тек қайтарылмайтын хеш түрінде сақталады.',
          '• Оқу деректері: тапсырма жауаптары, тексеру нәтижелері, әрекет уақыты, кеңесті пайдалану белгілері, мақсаттар, жоспарлар, тіл мен тақырып баптаулары.',
          '• Қолданушы материалдары: жүктелген файлдар, сақталған графиктер, өз тақырыптары, теория мен тапсырмалар.',
          '• Кері байланыс хабарламалары: қолданушы көрсеткен аты, поштасы және хабарлама мәтіні.',
          '• Техникалық деректер: теріс пайдаланудан қорғау және сұраныс жиілігін шектеу үшін IP мекенжайы мен сұраныс уақыты, қателер журналындағы сұраныс нөмірі.',
        ],
      },
      {
        title: '3. Деректерді не үшін өңдейміз',
        lines: [
          '• Оқуға қол жеткізу, прогрессті сақтау және нәтижелерді көрсету үшін.',
          '• Дағдыларды бағалау және ұсыныстар құру үшін.',
          '• Құпиясөзді қалпына келтіру және мекенжайды растау хаттарын жіберу үшін.',
          '• Сервисті теріс пайдаланудан және ақаулардан қорғау үшін.',
          '• Алгоритмдерді иесіздендірілген деректермен жақсарту үшін — тек бөлек ерікті келісім болғанда.',
        ],
      },
      {
        title: '4. Келісім',
        lines: [
          'Негізгі өңдеу сервис жұмысы үшін қажет және аккаунт ашылғанда басталады.',
          'Алгоритмдерді жақсарту үшін иесіздендірілген деректерге ерікті келісімді баптауларда қосуға және өшіруге болады. Бас тарту оқуға және бағаға әсер етпейді.',
        ],
      },
      {
        title: '5. Сақтау және қорғау',
        lines: [
          'Деректер хостинг провайдерінің серверіндегі дерекқорда сақталады. Құпиясөздер мен токендер хеш түрінде сақталады. Деректер мен сервис кілттеріне қол жеткізу шектелген.',
        ],
      },
      {
        title: '6. Үшінші тұлғаларға беру',
        lines: [
          'Біз деректерді сатпаймыз және жарнама үшін бермейміз.',
          'Деректерді тек сервис жұмысына қажет хостинг және пошта жеткізу провайдерлері өңдейді. Мемлекеттік органдарға деректер заңда көзделген жағдайда ғана беріледі.',
        ],
      },
      {
        title: '7. Cookie және браузердің жергілікті қоймасы',
        lines: [
          'Браузерде кіру токені, таңдалған тіл, тақырып, қаріп мөлшері және қозғалыс баптаулары сақталады. Жарнамалық трекерлер мен үшінші тарап аналитикасы жоқ.',
        ],
      },
      {
        title: '8. Қолданушы құқықтары',
        lines: [
          '• Деректеріңді көру және жүктеу: баптаулар → «Деректерді жүктеу».',
          '• Баптауларда атыңды және құпиясөзіңді өзгерту.',
          '• Баптауларда ерікті келісімді кері қайтару.',
          '• Аккаунтты оқу деректерімен бірге жою: баптаулар → «Аккаунтты жою».',
          'Кері байланыс хабарламалары жауап бергеннен кейін жойылады.',
        ],
      },
      {
        title: '9. Сақтау мерзімі және жас',
        lines: [
          'Деректер аккаунт бар кезде сақталады. Аккаунт жойылғаннан кейін деректер өшіріледі. Сақтық көшірмелер шектеулі уақыт сақталады және тек қалпына келтіру үшін қолданылады.',
          'Сервис оқушылар мен студенттерге арналған. Қолданушы өз еліндегі келісім жасынан кіші болса, аккаунт ата-анасының немесе қамқоршысының келісімімен ашылады.',
        ],
      },
      {
        title: '10. Саясаттың өзгеруі',
        lines: [
          'Деректерді өңдеу ережелері өзгергенде осы бетті жаңартамыз. Жаңартылған күн жоғарыда көрсетілген.',
        ],
      },
    ],
    contactsTitle: '11. Байланыс',
    contactsNote: 'Деректер мен сервис жұмысы бойынша сұрақтарды мына поштаға жібер:',
    contactsEmpty: 'Байланыс поштасы кері байланыс бетінде көрсетілген.',
    back: 'Басты бетке',
    feedbackTitle: 'Кері байланыс',
    feedbackSub: 'Қате таптың ба, идея немесе сұрақ бар ма? Бізге жаз.',
    feedbackDirect: 'Немесе тікелей хат жаз:',
    feedbackName: 'Аты (міндетті емес)',
    feedbackNamePlaceholder: 'Сені қалай атаймыз',
    feedbackEmail: 'Жауап поштасы (міндетті емес)',
    feedbackEmailPlaceholder: 'you@example.com',
    feedbackMessage: 'Хабарлама',
    feedbackMessagePlaceholder: 'Не болды немесе нені жақсарту керек?',
    feedbackSend: 'Жіберу',
    feedbackSent: 'Рақмет! Хабарлама жіберілді.',
    feedbackSentSub: 'Оны оқимыз және поштаңды көрсетсең, жауап береміз.',
    feedbackAgain: 'Тағы жазу',
  },
}

function PublicShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-50 border-b border-border bg-bg-soft/85 backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-[920px] items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Astra">
            <BrandMark size={32} />
            <span className="font-display text-[19px] leading-none font-extrabold tracking-[-0.02em]">Astra</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <LangMenu />
            <Link to="/auth" className="btn btn-soft btn-sm">
              {t('landingLogin')}
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  )
}

export function PrivacyPage() {
  const { t, lang } = useI18n()
  const text = TEXT[lang]
  const [contactEmail, setContactEmail] = useState('')

  useEffect(() => {
    let alive = true
    api<{ feedback_email: string }>('/public/config', { auth: false })
      .then((res) => {
        if (alive) setContactEmail(res.feedback_email || '')
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  return (
    <PublicShell>
      <div className="eyebrow">Astra</div>
      <h1 className="font-display text-[clamp(24px,4vw,36px)] leading-tight font-extrabold tracking-[-0.03em]">
        {text.privacyTitle}
      </h1>
      <p className="mt-2 text-[14.5px] leading-relaxed text-text-2">{text.privacySub}</p>
      <p className="mt-1 text-[12px] text-muted">
        {text.updatedLabel}: {UPDATED}
      </p>

      <div className="mt-6 flex flex-col gap-4">
        {text.sections.map((section) => (
          <section key={section.title} className="card p-5">
            <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">{section.title}</h2>
            <div className="mt-2 flex flex-col gap-2">
              {section.lines.map((line) => (
                <p key={line} className="text-[13.5px] leading-relaxed text-text-2">
                  {line}
                </p>
              ))}
            </div>
          </section>
        ))}
        <section className="card p-5">
          <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">{text.contactsTitle}</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-text-2">{text.contactsNote}</p>
          {contactEmail ? (
            <a className="text-link mt-2 inline-block" href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>
          ) : (
            <p className="mt-2 text-[13.5px] text-text-2">
              <Link to="/feedback" className="text-link">
                {text.contactsEmpty}
              </Link>
            </p>
          )}
          <div className="mt-3 flex flex-col gap-1.5 text-[13.5px] text-text-2">
            <p>
              {t('communityJoin')}:{' '}
              <a className="text-link" href={COMMUNITY_URL} target="_blank" rel="noreferrer noopener">
                t.me/Astra_learning
              </a>
            </p>
            <p>
              {t('creatorQuestions')}:{' '}
              <a className="text-link" href={CREATOR_URL} target="_blank" rel="noreferrer noopener">
                {CREATOR_HANDLE}
              </a>
            </p>
          </div>
        </section>
      </div>

      <div className="mt-6">
        <Link to="/" className="btn btn-soft">
          {text.back}
        </Link>
      </div>
    </PublicShell>
  )
}

export function FeedbackPage() {
  const { t, lang } = useI18n()
  const text = TEXT[lang]
  const [contactEmail, setContactEmail] = useState('')
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    api<{ feedback_email: string }>('/public/config', { auth: false })
      .then((res) => {
        if (alive) setContactEmail(res.feedback_email || '')
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (form.message.trim().length < 5) {
      setError(t('errFeedbackShort'))
      return
    }
    setBusy(true)
    try {
      await api('/public/feedback', {
        method: 'POST',
        auth: false,
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          page: window.location.pathname,
          message: form.message.trim(),
        },
      })
      setSent(true)
      setForm({ name: '', email: '', message: '' })
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PublicShell>
      <div className="eyebrow">Astra</div>
      <h1 className="font-display text-[clamp(24px,4vw,36px)] leading-tight font-extrabold tracking-[-0.03em]">
        {text.feedbackTitle}
      </h1>
      <p className="mt-2 text-[14.5px] leading-relaxed text-text-2">{text.feedbackSub}</p>

      <section className="card mt-6 max-w-xl p-5">
        {sent ? (
          <div className="flex flex-col gap-3">
            <p role="status" className="text-sm font-semibold text-accent-text">
              {text.feedbackSent}
            </p>
            <p className="text-[13.5px] text-text-2">{text.feedbackSentSub}</p>
            <div>
              <button type="button" className="btn btn-soft" onClick={() => setSent(false)}>
                {text.feedbackAgain}
              </button>
            </div>
          </div>
        ) : (
          <form className="form" onSubmit={submit}>
            <label className="field">
              <span>{text.feedbackName}</span>
              <input
                className="input"
                value={form.name}
                maxLength={120}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={text.feedbackNamePlaceholder}
                autoComplete="name"
              />
            </label>
            <label className="field">
              <span>{text.feedbackEmail}</span>
              <input
                className="input"
                type="email"
                value={form.email}
                maxLength={255}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder={text.feedbackEmailPlaceholder}
                autoComplete="email"
              />
            </label>
            <label className="field">
              <span>{text.feedbackMessage}</span>
              <textarea
                className="input min-h-28"
                value={form.message}
                maxLength={4000}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                placeholder={text.feedbackMessagePlaceholder}
              />
            </label>
            {error && <ErrorBox>{error}</ErrorBox>}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? '…' : text.feedbackSend}
            </button>
          </form>
        )}
        {contactEmail && (
          <p className="mt-4 border-t border-border pt-3 text-[13px] text-text-2">
            {text.feedbackDirect}{' '}
            <a className="text-link" href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>
          </p>
        )}
        <div className="mt-3 flex flex-col gap-1.5 text-[13px] text-text-2">
          <p>
            {t('communityJoin')}:{' '}
            <a className="text-link" href={COMMUNITY_URL} target="_blank" rel="noreferrer noopener">
              t.me/Astra_learning
            </a>
          </p>
          <p>
            {t('creatorQuestions')}:{' '}
            <a className="text-link" href={CREATOR_URL} target="_blank" rel="noreferrer noopener">
              {CREATOR_HANDLE}
            </a>
          </p>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link to="/" className="btn btn-soft">
          {text.back}
        </Link>
        <Link to="/privacy" className="text-link text-[13px]">
          {t('privacyLink')}
        </Link>
      </div>
    </PublicShell>
  )
}
