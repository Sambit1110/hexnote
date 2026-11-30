import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import type { Priority } from './note'

export interface Graph {
  nodes: { file: string; title: string; degree: number; priority: Priority }[]
  edges: { a: string; b: string }[]
}

interface SimNode extends SimulationNodeDatum { id: string; r: number }

/** Stable 0..1 number from a string, so the same notes always start (and end) in the same place. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

export const nodeRadius = (degree: number) => 6 + 2 * Math.sqrt(degree)

export function layoutGraph(g: Graph, width: number, height: number, iterations = 300): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>()
  if (!g.nodes.length || width <= 0 || height <= 0) return out

  const nodes: SimNode[] = g.nodes.map((n) => ({
    id: n.file,
    r: nodeRadius(n.degree),
    x: width * (0.2 + 0.6 * hash(n.file)),
    y: height * (0.2 + 0.6 * hash(`${n.file}#y`)),
  }))
  const links = g.edges.map((e) => ({ source: e.a, target: e.b }))

  let seed = 42
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)

  const sim = forceSimulation(nodes)
    .randomSource(random)
    .force('link', forceLink<SimNode, { source: string; target: string }>(links).id((d) => d.id).distance(110).strength(0.7))
    .force('charge', forceManyBody().strength(-180))
    .force('center', forceCenter(width / 2, height / 2))
    .force('x', forceX(width / 2).strength(0.05))
    .force('y', forceY(height / 2).strength(0.07))
    .force('collide', forceCollide<SimNode>((d) => d.r + 16))
    .stop()
  for (let i = 0; i < iterations; i++) sim.tick()

  // fit the result inside the area with some breathing room
  const pad = 48
  const xs = nodes.map((n) => n.x!)
  const ys = nodes.map((n) => n.y!)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const spanX = maxX - minX || 1
  const spanY = maxY - minY || 1
  const scale = Math.min(1, (width - 2 * pad) / spanX, (height - 2 * pad) / spanY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v))
  for (const n of nodes) {
    out.set(n.id, {
      x: clamp(width / 2 + (n.x! - cx) * Math.max(scale, 0), width),
      y: clamp(height / 2 + (n.y! - cy) * Math.max(scale, 0), height),
    })
  }
  return out
}
