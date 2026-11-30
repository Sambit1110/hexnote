import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSaver } from './saver'
import { memoryAdapter, type NotesAdapter } from './adapter'

describe('createSaver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('writes once with the latest text after 500 ms of quiet', async () => {
    const a = memoryAdapter()
    const write = vi.spyOn(a, 'write')
    const s = createSaver(a)
    s.save('a.md', 'one')
    await vi.advanceTimersByTimeAsync(300)
    s.save('a.md', 'two')
    await vi.advanceTimersByTimeAsync(499)
    expect(write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(write).toHaveBeenCalledTimes(1)
    expect(a.files.get('a.md')?.text).toBe('two')
  })

  it('keeps separate files separate', async () => {
    const a = memoryAdapter()
    const s = createSaver(a)
    s.save('a.md', 'A')
    s.save('b.md', 'B')
    await s.flush()
    expect(a.files.get('a.md')?.text).toBe('A')
    expect(a.files.get('b.md')?.text).toBe('B')
  })

  it('reports pending between save and write', async () => {
    const s = createSaver(memoryAdapter())
    expect(s.pending('a.md')).toBe(false)
    s.save('a.md', 'x')
    expect(s.pending('a.md')).toBe(true)
    await s.flush()
    expect(s.pending('a.md')).toBe(false)
  })

  it('flush waits for a write that is already in flight', async () => {
    let finish!: () => void
    let done = false
    const slow: NotesAdapter = {
      ...memoryAdapter(),
      write: () => new Promise<number>((r) => { finish = () => { done = true; r(1) } }),
    }
    const s = createSaver(slow)
    s.save('a.md', 'half written')
    await vi.advanceTimersByTimeAsync(500) // the debounced write starts and hangs
    let flushed = false
    const f = s.flush().then(() => { flushed = true })
    await Promise.resolve(); await Promise.resolve()
    expect(flushed).toBe(false)
    finish()
    await f
    expect(done && flushed).toBe(true)
  })
})
