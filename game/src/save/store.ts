import type { KeyValueStore } from '../platform/platform.ts'
import { clean, freshProgress, validStart, VERSION, type Progress } from './progress.ts'

export const SAVE_KEY = 'finnvek.gullberryCove.save.v2'
export const BACKUP_KEY = `${SAVE_KEY}.backup`
const PENDING_KEY = `${SAVE_KEY}.pending`
/** Read progress from before the rename until the first successful save. */
const PREVIOUS_KEY = 'finnvek.patchworkIsland.save.v2'
/** Where the trial of this game kept its progress. */
const TRIAL_KEY = 'patchwork-island-trial'
const BACKUP_EVERY = 10

type Notice = 'ambiguous' | 'restored' | 'future' | 'volatile'

function read(text: string | null): Progress | 'future' | undefined {
  if (!text) return undefined
  try {
    const data: unknown = JSON.parse(text)
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined
    return Number((data as { version?: unknown }).version) > VERSION ? 'future' : clean(data)
  } catch { return undefined }
}

/** Keeps the progress. The newest save wins when the game is open in two windows. */
export class Store {
  readonly progress: Progress
  notice: Notice | undefined
  /** Progress can no longer be written. */
  onVolatile: () => void = () => undefined
  /** Another window saved first. This one no longer writes. */
  onBehind: () => void = () => undefined
  private readonly storage: KeyValueStore
  private writable = true
  private lastWritten: string | null = null
  private migrating = false
  private upgrade = false
  private legacy = false

  constructor(storage: KeyValueStore) {
    this.storage = storage
    this.progress = this.load()
  }
  private load(): Progress {
    try {
      const text = this.storage.get(SAVE_KEY)
      this.lastWritten = text
      let found = read(text)
      if (text && found && found !== 'future') {
        const raw = JSON.parse(text) as Partial<Progress>
        this.upgrade = this.legacy = raw.version === 9
        if (raw.version === VERSION && !validStart(raw.pinewoodStart, found.level)) {
          const backup = this.storage.get(BACKUP_KEY)
          const other = read(backup)
          const source = backup && other && other !== 'future' ? JSON.parse(backup) as Partial<Progress> : null
          if (source?.version === VERSION && source.level === found.level && validStart(source.pinewoodStart, found.level)) {
            found.pinewoodStart = source.pinewoodStart
            this.notice = 'restored'
            this.upgrade = true
          } else if (found.level > 100) {
            // Neither the board nor its index identifies the island. Preserve both snapshots.
            this.writable = false
            this.notice = 'ambiguous'
            return freshProgress()
          } else this.upgrade = true
        }
      }
      if (!found) found = this.restore(this.storage.get(BACKUP_KEY))
      if (!found && text === null) {
        const previous = this.storage.get(PREVIOUS_KEY)
        this.lastWritten = previous
        const backup = this.storage.get(`${PREVIOUS_KEY}.backup`)
        this.migrating = previous !== null || backup !== null
        found = this.migrating ? read(previous) ?? this.restore(backup) : read(this.storage.get(TRIAL_KEY))
      }
      if (found === 'future') {
        this.writable = false
        this.notice = 'future'
        return freshProgress()
      }
      return found ?? freshProgress()
    } catch {
      this.writable = false
      this.notice = 'volatile'
      return freshProgress()
    }
  }

  private restore(text: string | null): ReturnType<typeof read> {
    const backup = read(text)
    if (text && backup && backup !== 'future') {
      const raw = JSON.parse(text) as Partial<Progress>
      if (raw.version === VERSION && !validStart(raw.pinewoodStart, backup.level) && backup.level > 100) {
        this.writable = false
        this.notice = 'ambiguous'
        return freshProgress()
      }
      this.upgrade = this.legacy = raw.version === 9
      this.notice = 'restored'
    }
    return backup
  }

  /** A closing page cannot wait for the lock. Never write the primary save outside it. */
  leavePending(): void {
    if (!this.writable || this.behind()) return
    try {
      if (read(this.storage.get(PENDING_KEY)) !== 'future') this.storage.set(PENDING_KEY, JSON.stringify(this.progress))
    } catch { /* The locked write may still finish. */ }
  }
  /** Called under the save lock at startup. A completed write always wins over a pending one. */
  recoverPending(): void {
    if (!this.writable) return
    let text: string | null = null
    let write = this.upgrade
    try {
      text = this.storage.get(PENDING_KEY)
      const pending = text ? JSON.parse(text) as Partial<Progress> | null : null
      const legacy = pending?.version === 9 && this.legacy
      if (pending && (legacy || pending.version === VERSION)) {
        const complete = Object.keys(this.progress).every(key => (legacy && key === 'pinewoodStart') || Object.hasOwn(pending, key))
        if (complete && pending.revision === this.progress.revision && Number.isSafeInteger(pending.level) && pending.level! > 0 &&
          (legacy || validStart(pending.pinewoodStart, pending.level!))) {
          Object.assign(this.progress, clean(pending))
          write = true
        }
      } else text = null
    } catch { text = null }
    if (write) {
      this.save()
      if (!this.writable) { this.notice = 'volatile'; return }
      this.upgrade = false
    }
    try {
      if (text && this.storage.get(PENDING_KEY) === text) this.storage.set(PENDING_KEY, '')
    } catch { /* The committed revision takes precedence next time. */ }
  }

  save(): void {
    if (!this.writable) return
    let previous: string | null
    try {
      previous = this.currentSave()
      if (this.behind(previous)) return
      const revision = this.progress.revision + 1
      const text = JSON.stringify({ ...this.progress, revision })
      this.storage.set(SAVE_KEY, text)
      this.progress.revision = revision
      this.lastWritten = text
    } catch {
      this.writable = false
      this.onVolatile()
      return
    }
    this.backup(previous)
  }
  private backup(previous: string | null): void {
    let backup: string | null = null
    if (this.migrating || this.upgrade) backup = this.lastWritten
    else if (this.progress.revision % BACKUP_EVERY === 0 && typeof read(previous) === 'object') backup = previous
    this.migrating = false
    if (!backup) return
    try {
      if (read(this.storage.get(BACKUP_KEY)) !== 'future') this.storage.set(BACKUP_KEY, backup)
    } catch { /* The main save succeeded. */ }
  }
  private currentSave(): string | null {
    return this.storage.get(SAVE_KEY) ?? (this.migrating ? this.storage.get(PREVIOUS_KEY) : null)
  }
  behind(previous?: string | null): boolean {
    if (!this.writable) return false
    try {
      const text = previous === undefined ? this.currentSave() : previous
      if (!text || text === this.lastWritten) return false
      const { version, revision } = JSON.parse(text) as Partial<Progress>
      if (!(Number(version) > VERSION || (Number.isSafeInteger(revision) && revision! >= this.progress.revision))) return false
    } catch { return false }
    this.writable = false
    this.onBehind()
    return true
  }
  /** Keep preferences and the welcome gift flag, never the old coin balance. */
  reset(): boolean {
    if (!this.writable) return false
    // Secure a recovered island before replacing its only valid backup.
    if (this.notice === 'restored' || this.migrating) this.save()
    if (!this.writable) return false
    const { settings, revision, premiumGift } = this.progress
    const fresh = { ...freshProgress(), settings, revision: revision + 1, premiumGift }
    const text = JSON.stringify(fresh)
    let backup: string | null
    try {
      if (this.behind(this.currentSave())) return false
      for (const key of [PREVIOUS_KEY, `${PREVIOUS_KEY}.backup`, TRIAL_KEY, PENDING_KEY]) {
        const old = this.storage.get(key)
        if (old && read(old) !== 'future') this.storage.set(key, '')
      }
      backup = this.storage.get(BACKUP_KEY)
      if (backup && read(backup) !== 'future') this.storage.set(BACKUP_KEY, text)
    } catch { return false }
    try {
      this.storage.set(SAVE_KEY, text)
    } catch {
      this.writable = false
      this.onVolatile()
      return false
    }
    if (!backup) {
      try { this.storage.set(BACKUP_KEY, text) } catch { /* No erased island to recover. */ }
    }
    this.lastWritten = text
    Object.assign(this.progress, fresh)
    return true
  }
}
