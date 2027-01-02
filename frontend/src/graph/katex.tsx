import { useMemo } from 'react'
import katex from 'katex'

export function Katex({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, displayMode: block, trust: false })
    } catch {
      return tex
    }
  }, [tex, block])
  return <span className={block ? 'block' : 'inline-block'} dangerouslySetInnerHTML={{ __html: html }} />
}
