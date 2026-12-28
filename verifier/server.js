import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { GoogleAuth, OAuth2Client } from 'google-auth-library'
import { app, product, purchases } from './purchases.js'

const { GRANT_DB, PUSH_AUDIENCE, PUSH_ACCOUNT } = process.env
if (!GRANT_DB || GRANT_DB === ':memory:') throw Error('Set GRANT_DB to a private, persistent database path')
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] })
const identity = new OAuth2Client()
const base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + app + '/purchases/'
const store = purchases(new DatabaseSync(GRANT_DB),
  async token => (await auth.request({ url: base + 'productsv2/tokens/' + token, timeout: 7000 })).data,
  token => auth.request({ url: base + 'products/' + product + '/tokens/' + token + ':acknowledge',
    method: 'POST', data: {}, timeout: 7000 }))

async function notification(header, body) {
  if (!PUSH_ACCOUNT || !PUSH_AUDIENCE || !header?.startsWith('Bearer ')) throw Error('Unauthenticated')
  const ticket = await identity.verifyIdToken({ idToken: header.slice(7), audience: PUSH_AUDIENCE })
  const sender = ticket.getPayload()
  if (!sender?.email_verified || sender.email !== PUSH_ACCOUNT) throw Error('Unexpected sender')
  const event = JSON.parse(Buffer.from(body.message.data, 'base64').toString('utf8'))
  if (event.packageName !== app || event.testNotification) return
  const change = event.oneTimeProductNotification ?? event.voidedPurchaseNotification
  if (change && (!change.sku || change.sku === product)) await store.verify(change.purchaseToken, true)
}

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST' || !['/verify', '/notifications'].includes(req.url)) return res.writeHead(404).end()
  try {
    let data = ''
    for await (const chunk of req) {
      data += chunk
      if (data.length > 16384) return res.writeHead(413).end()
    }
    const body = JSON.parse(data)
    if (req.url === '/notifications') {
      await notification(req.headers.authorization, body)
      return res.writeHead(204).end()
    }
    const result = await store.restore(body.token, body.installation)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
  } catch {
    // Never log tokens, request URLs from Play or authentication errors.
    res.writeHead(503).end()
  }
}).listen(Number(process.env.PORT ?? 8080), '127.0.0.1')

await store.retry()
setInterval(() => store.retry(), 60_000)
