import { invoke } from '@tauri-apps/api/core'
import type { FileEntry, NotesAdapter } from './adapter'

/** The desktop app's adapter: every call goes to a Rust command that stays inside the notes folder. */
export function tauriAdapter(): NotesAdapter {
  return {
    list: () => invoke<{ files: FileEntry[]; skipped: string[] }>('notes_list'),
    write: (name, text) => invoke<number>('notes_write', { name, text }),
    rename: (from, to) => invoke<void>('notes_rename', { from, to }),
    trash: (name) => invoke<void>('notes_trash', { name }),
    folder: () => invoke<string>('notes_folder'),
    pickFolder: () => invoke<string | null>('notes_pick_folder'),
    reveal: () => invoke<void>('notes_reveal'),
    getConfig: (key) => invoke<string | null>('config_get', { key }),
    setConfig: (key, value) => invoke<void>('config_set', { key, value }),
  }
}
