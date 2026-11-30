import { useEffect, useRef } from 'react'
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import type { Mention } from '@/domain/links'

const setMentions = StateEffect.define<Mention[]>()

const mentionField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (!e.is(setMentions)) continue
      const len = tr.state.doc.length
      const marks = e.value
        .filter((m) => m.from < m.to && m.to <= len)
        .map((m) => Decoration.mark({
          class: m.kind === 'link' ? 'cm-hx-link' : 'cm-hx-mention',
          attributes: { 'data-target': m.target, title: '⌘-click to open' },
        }).range(m.from, m.to))
      deco = Decoration.set(marks, true)
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})

const style = HighlightStyle.define([
  { tag: t.heading1, fontFamily: 'var(--font-display)', fontSize: '2em', lineHeight: '1.25' },
  { tag: t.heading2, fontFamily: 'var(--font-display)', fontSize: '1.45em' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: '600', fontSize: '1.1em' },
  { tag: t.strong, fontWeight: '650' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--muted)' },
  { tag: [t.link, t.url], color: 'var(--color-amber)' },
  { tag: t.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.9em' },
  { tag: t.quote, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--muted)' },
  { tag: t.list, color: 'var(--muted)' },
])

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '16px', backgroundColor: 'transparent', color: 'var(--fg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-ui)', lineHeight: '1.75', overflow: 'auto' },
  '.cm-content': { maxWidth: '720px', margin: '0 auto', padding: '32px 40px 120px', caretColor: 'var(--fg)' },
  '.cm-line': { padding: '0' },
  '.cm-cursor': { borderLeftColor: 'var(--fg)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--color-amber) 30%, transparent)' },
  '.cm-hx-mention': { textDecoration: 'underline', textDecorationColor: 'var(--color-amber)', textDecorationThickness: '2px', textUnderlineOffset: '4px', cursor: 'pointer' },
  '.cm-hx-link': { color: 'var(--color-amber)', cursor: 'pointer' },
  '.cm-placeholder': { color: 'var(--muted)' },
  '&.cm-editor .cm-tooltip.cm-tooltip-autocomplete': { border: '1px solid var(--rule)', backgroundColor: 'var(--surface)', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 12px 32px -12px rgba(0,0,0,.35)' },
  '&.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-ui)', fontSize: '14px', maxHeight: '15em', padding: '4px' },
  '&.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '6px 10px', borderRadius: '6px', color: 'var(--fg)' },
  '&.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--fg)', color: 'var(--bg)' },
})

export interface EditorProps {
  value: string
  onChange(v: string): void
  mentions: Mention[]
  onOpen(file: string): void
  /** Bump to move keyboard focus into the editor. */
  focusToken?: number
  /** Extra extensions (e.g. [[ completion). */
  extensions?: Extension[]
}

/** CodeMirror with live Markdown styling. Mount one per note (key it by note id) so undo history stays per note. */
export function Editor({ value, onChange, mentions, onOpen, focusToken, extensions = [] }: EditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const applying = useRef(false)
  const cb = useRef({ onChange, onOpen })
  cb.current = { onChange, onOpen }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(style),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Note text', spellcheck: 'true' }),
          placeholder('Start writing…'),
          mentionField,
          theme,
          ...extensions,
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !applying.current) cb.current.onChange(u.state.doc.toString())
          }),
          EditorView.domEventHandlers({
            mousedown(e) {
              const el = (e.target as HTMLElement).closest('[data-target]')
              if (el && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                cb.current.onOpen(el.getAttribute('data-target')!)
                return true
              }
              return false
            },
          }),
        ],
      }),
    })
    view.current = v
    return () => { v.destroy(); view.current = null }
    // mount once per note; later changes arrive through the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // text changed outside the editor (e.g. the file was edited in another app)
  useEffect(() => {
    const v = view.current
    if (!v || v.state.doc.toString() === value) return
    applying.current = true
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    applying.current = false
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: setMentions.of(mentions) })
  }, [mentions])

  useEffect(() => {
    if (focusToken) view.current?.focus()
  }, [focusToken])

  return <div ref={host} className="h-full min-h-0" />
}
