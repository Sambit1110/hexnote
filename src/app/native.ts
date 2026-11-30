/** Bridge to the desktop shell. Every function is a safe no-op outside Tauri (tests, plain browser). */

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** The shell asks before quitting so pending edits can be saved first. */
export function onQuitRequested(cb: () => void | Promise<void>): () => void {
  if (!isTauri()) return () => {}
  let unlisten: (() => void) | null = null
  let cancelled = false
  void import('@tauri-apps/api/event').then(({ listen }) =>
    listen('quit-requested', () => { void cb() }).then((u) => {
      if (cancelled) u()
      else unlisten = u
    }),
  )
  return () => {
    cancelled = true
    unlisten?.()
  }
}

export async function quitApp(): Promise<void> {
  if (!isTauri()) return
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('quit_app')
  } catch {
    /* the shell quits on its own after a short grace period */
  }
}
