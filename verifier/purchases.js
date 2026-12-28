import { randomUUID } from 'node:crypto'

export const app = 'com.finnvek.gullberrycove'
export const product = 'remove_ads'

export function purchases(db, lookup, acknowledge) {
  db.exec('CREATE TABLE IF NOT EXISTS grants (token TEXT PRIMARY KEY, status TEXT NOT NULL, retry INTEGER NOT NULL)')
  const save = db.prepare(`INSERT INTO grants VALUES (?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET status = excluded.status, retry = excluded.retry`)
  const pending = db.prepare('SELECT token FROM grants WHERE retry = 1')
  db.exec('CREATE TABLE IF NOT EXISTS gifts (token TEXT PRIMARY KEY, installation TEXT NOT NULL, receipt TEXT NOT NULL)')
  const grant = db.prepare('INSERT OR IGNORE INTO gifts VALUES (?, ?, ?)')
  const receipt = db.prepare('SELECT receipt FROM gifts WHERE token = ? AND installation = ?')
  const active = new Map()

  async function check(token) {
    // Each reconciliation reads Play again, including notifications of revocation.
    const purchase = await lookup(encodeURIComponent(token))
    const lines = purchase.productLineItem
    if (lines?.length !== 1 || lines[0].productId !== product) throw Error('Unexpected product')
    const state = purchase.purchaseStateContext?.purchaseState
    if (state === 'PENDING') return 'pending'
    if (state === 'CANCELLED') {
      save.run(token, 'revoked', 0)
      return 'revoked'
    }
    if (state !== 'PURCHASED') throw Error('Unexpected purchase state')
    const needsAck = purchase.acknowledgementState !== 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
    save.run(token, 'owned', Number(needsAck))
    if (needsAck) {
      try {
        await acknowledge(encodeURIComponent(token))
        save.run(token, 'owned', 0)
      } catch {
        // The committed grant remains queued across service restarts.
      }
    }
    return 'owned'
  }

  function verify(token, fresh = false) {
    if (typeof token !== 'string' || !/^[a-zA-Z0-9._~+-]{1,2048}$/.test(token) || token === '.' || token === '..') {
      throw Error('Invalid token')
    }
    const previous = active.get(token)
    if (previous && !fresh) return previous
    const run = () => check(token)
    const current = (previous ? previous.then(run, run) : run()).finally(() => {
      if (active.get(token) === current) active.delete(token)
    })
    active.set(token, current)
    return current
  }

  async function retry() {
    for (const { token } of pending.all()) {
      try { await verify(token) } catch { /* Recheck Play before the next attempt. */ }
    }
  }
  // Only a verified app request can claim the gift. Notifications never claim it.
  async function restore(token, installation) {
    const status = await verify(token)
    if (status !== 'owned' || typeof installation !== 'string' || !/^[a-f0-9-]{36}$/.test(installation)) return { status }
    grant.run(token, installation, randomUUID())
    return { status, gift: receipt.get(token, installation)?.receipt }
  }
  return { verify, retry, restore }
}
