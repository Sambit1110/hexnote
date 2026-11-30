import type { Extension } from '@codemirror/state'
import { autocompletion } from '@codemirror/autocomplete'
import { linkCompletions } from '@/domain/search'

/** Typing [[ suggests note titles; picking one inserts "Title]]". */
export function linkAutocomplete(getTitles: () => string[]): Extension {
  return autocompletion({
    activateOnTyping: true,
    icons: false,
    override: [
      (ctx) => {
        const line = ctx.state.doc.lineAt(ctx.pos)
        const r = linkCompletions(getTitles(), line.text.slice(0, ctx.pos - line.from))
        if (!r || !r.options.length) return null
        return { from: line.from + r.from, filter: false, options: r.options.map((title) => ({ label: title, apply: `${title}]]` })) }
      },
    ],
  })
}
