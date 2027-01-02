import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { product, purchases } from './purchases.js'

const response = (purchaseState, productId = product) => ({
  productLineItem: [{ productId }], purchaseStateContext: { purchaseState },
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
})

test('gift belongs to the first verified install, including retries after restart', async () => {
  const db = new DatabaseSync(':memory:')
  let state = 'PENDING'
  const open = () => purchases(db, async () => response(state), async () => {})
  const a = '11111111-2222-4333-8444-555555555555'
  const b = '11111111-2222-4333-8444-666666666666'
  const store = open()
  assert.deepEqual(await store.restore('token', b), { status: 'pending' })
  state = 'PURCHASED'
  await store.verify('token')
  const [first, other] = await Promise.all([store.restore('token', a), store.restore('token', b)])
  assert.ok(first.gift)
  assert.equal(other.status, 'owned')
  assert.equal(other.gift, undefined)
  assert.deepEqual(await open().restore('token', a), first)
  state = 'CANCELLED'
  assert.deepEqual(await store.restore('token', a), { status: 'revoked' })
  db.close()
})

test('commit once, recover an interrupted acknowledgement, then revoke after a refund', async () => {
  const db = new DatabaseSync(':memory:')
  let current = response('PURCHASED')
  let calls = 0
  const open = () => purchases(db, async () => current, async () => {
    assert.equal(db.prepare('SELECT status FROM grants').get().status, 'owned')
    if (++calls === 1) throw Error('offline')
    current.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
  })
  const first = open()
  assert.deepEqual(await Promise.all([first.verify('one'), first.verify('one')]), ['owned', 'owned'])
  assert.equal(calls, 1)
  const restarted = open()
  await restarted.retry()
  assert.equal(calls, 2)
  assert.equal(db.prepare('SELECT retry FROM grants').get().retry, 0)
  await restarted.retry()
  assert.equal(calls, 2)
  assert.equal(await restarted.verify('one'), 'owned')
  assert.equal(db.prepare('SELECT * FROM grants').all().length, 1)
  current = response('CANCELLED')
  assert.equal(await restarted.verify('one'), 'revoked')
  assert.equal(calls, 2)
  db.close()
})

test('a notification checks Play again after an older restore completes', async () => {
  const db = new DatabaseSync(':memory:')
  const first = Promise.withResolvers()
  let queries = 0, acknowledgements = 0
  const store = purchases(db, () => ++queries === 1 ? first.promise : response('PURCHASED'),
    async () => { acknowledgements++ })
  const restore = store.restore('token')
  const notification = store.verify('token', true)
  first.resolve(response('PENDING'))
  assert.deepEqual(await restore, { status: 'pending' })
  assert.equal(await notification, 'owned')
  assert.equal(acknowledgements, 1)
  db.close()
})

test('never grant or acknowledge pending, unknown or mismatched products', async () => {
  const db = new DatabaseSync(':memory:')
  let calls = 0
  const store = purchases(db, async state => response(state, state === 'PURCHASED' ? 'other' : product), () => calls++)
  assert.equal(await store.verify('PENDING'), 'pending')
  await assert.rejects(store.verify('PURCHASED'))
  await assert.rejects(store.verify('UNKNOWN'))
  assert.equal(calls, 0)
  assert.equal(db.prepare('SELECT * FROM grants').all().length, 0)
  db.close()
})
