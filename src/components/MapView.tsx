import { useEffect, useMemo, useRef, useState } from 'react'
import { layoutGraph, nodeRadius, type Graph } from '@/domain/layout'

interface View { x: number; y: number; k: number }

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** Every note as a dot, every link as a line. Drag to pan, scroll to zoom, click a dot to open it. */
export function MapView({ graph, selected, onOpen }: { graph: Graph; selected: string | null; onOpen(file: string): void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const [hover, setHover] = useState<string | null>(null)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pos = useMemo(() => layoutGraph(graph, size.w, size.h), [graph, size.w, size.h])
  const neighbours = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const e of graph.edges) {
      if (!m.has(e.a)) m.set(e.a, new Set())
      if (!m.has(e.b)) m.set(e.b, new Set())
      m.get(e.a)!.add(e.b)
      m.get(e.b)!.add(e.a)
    }
    return m
  }, [graph])

  // draw only when something changes
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext?.('2d')
    if (!c || !ctx || !size.w) return
    const dpr = window.devicePixelRatio || 1
    c.width = size.w * dpr
    c.height = size.h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.save()
    ctx.translate(view.x, view.y)
    ctx.scale(view.k, view.k)

    const fg = css('--fg') || '#34332f'
    const muted = css('--muted') || '#8f8d88'
    const amber = css('--color-amber') || '#e8b04a'
    const focus = hover ? neighbours.get(hover) ?? new Set() : null
    const lit = (f: string) => !focus || f === hover || focus.has(f)

    ctx.lineWidth = 1.2 / view.k
    for (const e of graph.edges) {
      const a = pos.get(e.a), b = pos.get(e.b)
      if (!a || !b) continue
      const on = !focus || (lit(e.a) && lit(e.b) && (e.a === hover || e.b === hover))
      ctx.strokeStyle = on && focus ? amber : muted
      ctx.globalAlpha = on ? (focus ? 0.95 : 0.5) : 0.15
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    }
    for (const n of graph.nodes) {
      const p = pos.get(n.file)
      if (!p) continue
      const r = nodeRadius(n.degree)
      ctx.globalAlpha = lit(n.file) ? 1 : 0.3
      ctx.fillStyle = n.priority ? css(`--color-prio-${n.priority}`) : fg
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
      if (n.file === selected) {
        ctx.strokeStyle = amber; ctx.lineWidth = 2 / view.k
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2); ctx.stroke()
      }
      if (view.k >= 0.8 || n.file === hover) {
        ctx.fillStyle = n.file === hover ? fg : muted
        ctx.font = `${12 / view.k}px Geist Variable, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(n.title.length > 28 ? `${n.title.slice(0, 27)}…` : n.title, p.x, p.y + r + 14 / view.k)
      }
    }
    ctx.restore()
  }, [graph, pos, view, hover, selected, neighbours, size])

  const hit = (clientX: number, clientY: number): string | null => {
    const rect = canvas.current!.getBoundingClientRect()
    const x = (clientX - rect.left - view.x) / view.k
    const y = (clientY - rect.top - view.y) / view.k
    let best: string | null = null
    let bestD = Infinity
    for (const n of graph.nodes) {
      const p = pos.get(n.file)
      if (!p) continue
      const d = Math.hypot(p.x - x, p.y - y)
      if (d <= nodeRadius(n.degree) + 4 / view.k && d < bestD) { best = n.file; bestD = d }
    }
    return best
  }

  return (
    <div ref={wrap} className="relative h-full min-h-0 overflow-hidden">
      <canvas
        ref={canvas}
        aria-hidden
        style={{ width: size.w, height: size.h, cursor: hover ? 'pointer' : drag.current ? 'grabbing' : 'grab' }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; (e.target as Element).setPointerCapture?.(e.pointerId) }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d) {
            const dx = e.clientX - d.x, dy = e.clientY - d.y
            if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
            if (d.moved) setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }))
          } else {
            setHover(hit(e.clientX, e.clientY))
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (d && !d.moved) {
            const f = hit(e.clientX, e.clientY)
            if (f) onOpen(f)
          }
        }}
        onPointerLeave={() => setHover(null)}
        onWheel={(e) => {
          const rect = canvas.current!.getBoundingClientRect()
          const mx = e.clientX - rect.left, my = e.clientY - rect.top
          setView((v) => {
            const k = Math.min(3, Math.max(0.3, v.k * Math.exp(-e.deltaY * 0.0015)))
            return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }
          })
        }}
      />

      {graph.edges.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-6 text-center text-sm text-[var(--muted)]">
          Notes link when one mentions another's title.
        </p>
      )}

      <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-4 rounded-full border border-[var(--rule)] bg-[var(--bg)]/90 px-4 py-2">
        {(['high', 'medium', 'low'] as const).map((p) => (
          <span key={p} className="ui flex items-center gap-1.5 text-[var(--muted)]">
            <span className="size-2 rounded-full" style={{ background: `var(--color-prio-${p})` }} />{p}
          </span>
        ))}
        <span className="ui text-[var(--muted)]">Bigger dot = more links</span>
      </div>

      {/* the same map for keyboards and screen readers */}
      <ul aria-label="Notes on the map" className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:right-4 focus-within:top-4 focus-within:max-h-[60%] focus-within:overflow-auto focus-within:rounded-xl focus-within:border focus-within:border-[var(--rule)] focus-within:bg-[var(--bg)] focus-within:p-2">
        {graph.nodes.map((n) => (
          <li key={n.file}>
            <button type="button" onClick={() => onOpen(n.file)} className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-[var(--surface)]">
              {`${n.title}, ${n.degree} ${n.degree === 1 ? 'link' : 'links'}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
