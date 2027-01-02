import { Fragment } from 'react'

function inlineBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
  )
}

function TheoryLines({ text, lead }: { text: string; lead?: boolean }) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const parts: { bullet: boolean; lines: string[] }[] = []
  for (const line of lines) {
    const bullet = line.startsWith('• ')
    const last = parts[parts.length - 1]
    if (last && last.bullet === bullet) last.lines.push(line)
    else parts.push({ bullet, lines: [line] })
  }
  let paragraphIndex = 0
  return (
    <>
      {parts.map((part, i) =>
        part.bullet ? (
          <ul className="flex flex-col gap-1.5 text-[15px] leading-[1.7] text-text-2" key={i}>
            {part.lines.map((line, j) => (
              <li className="flex gap-2" key={j}>
                <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{inlineBold(line.slice(2))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Fragment key={i}>
            {part.lines.map((line, j) => {
              const isLead = Boolean(lead) && paragraphIndex === 0
              paragraphIndex += 1
              return (
                <p key={j} className={isLead ? 'text-[16.5px] leading-[1.7] text-text' : 'text-[15px] leading-[1.75] text-text-2'}>
                  {inlineBold(line)}
                </p>
              )
            })}
          </Fragment>
        ),
      )}
    </>
  )
}

export function TheoryBody({ body }: { body: string }) {
  const blocks = body.split(/\n\n+/)
  let leadUsed = false
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, i) => {
        const trimmed = block.trim()
        if (!trimmed) return null
        if (trimmed.startsWith('## ')) {
          const [first, ...rest] = trimmed.split('\n')
          return (
            <Fragment key={i}>
              <h3 className="mt-2 font-display text-[16.5px] font-bold text-text first:mt-0">
                {inlineBold(first.slice(3))}
              </h3>
              {rest.length > 0 && <TheoryLines text={rest.join('\n')} />}
            </Fragment>
          )
        }
        const lead = !leadUsed
        leadUsed = true
        return <TheoryLines key={i} text={trimmed} lead={lead} />
      })}
    </div>
  )
}
