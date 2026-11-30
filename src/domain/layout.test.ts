import { describe, expect, it } from 'vitest'
import { layoutGraph } from './layout'

const g = {
  nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map((f) => ({ file: `${f}.md`, title: f, degree: 0, priority: null })),
  edges: [{ a: 'a.md', b: 'b.md' }, { a: 'b.md', b: 'c.md' }, { a: 'd.md', b: 'e.md' }],
}

describe('layoutGraph', () => {
  it('places every node inside the area', () => {
    const pos = layoutGraph(g, 800, 600)
    expect(pos.size).toBe(6)
    for (const p of pos.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(800)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(600)
    }
  })

  it('is deterministic', () => {
    expect([...layoutGraph(g, 800, 600)]).toEqual([...layoutGraph(g, 800, 600)])
  })

  it('pulls linked notes closer than average', () => {
    const pos = layoutGraph(g, 800, 600)
    const d = (a: string, b: string) => Math.hypot(pos.get(a)!.x - pos.get(b)!.x, pos.get(a)!.y - pos.get(b)!.y)
    const files = g.nodes.map((n) => n.file)
    let sum = 0, count = 0
    for (let i = 0; i < files.length; i++) for (let j = i + 1; j < files.length; j++) { sum += d(files[i], files[j]); count++ }
    const mean = sum / count
    for (const e of g.edges) expect(d(e.a, e.b)).toBeLessThan(mean)
  })

  it('handles an empty graph', () => {
    expect(layoutGraph({ nodes: [], edges: [] }, 800, 600).size).toBe(0)
  })
})
