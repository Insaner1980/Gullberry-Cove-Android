/** Small local file server without dependencies. Usage: node scripts/serve.ts <folder> [port] [/nested/path] [--wifi] [--open]
 * With --wifi phones in the same network can open the game too. With --open the game opens in the browser. */
import { execFile } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'

const TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.png': 'image/png',
  '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
}

export function serveFolder(folder: string, port: number, prefix = '/', host = '127.0.0.1'): Promise<Server> {
  const root = resolve(folder)
  const base = prefix.endsWith('/') ? prefix : `${prefix}/`
  const server = createServer((request, response) => {
    try {
      const path = decodeURIComponent((request.url ?? '/').split('?')[0]!)
      if (!path.startsWith(base)) { response.writeHead(404).end(); return }
      const file = normalize(join(root, path.slice(base.length) || 'index.html'))
      if (file !== root && !file.startsWith(root + sep)) { response.writeHead(403).end(); return }
      const target = statSync(file).isDirectory() ? join(file, 'index.html') : file
      const { size } = statSync(target)
      response.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-store' })
      // The pipeline closes both ends on a failed read or a cancelled download.
      pipeline(createReadStream(target), response, () => undefined)
    } catch { response.writeHead(404).end() }
  })
  return new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, () => done(server)) })
}

if (import.meta.main) {
  const options = process.argv.slice(2)
  const wifi = options.includes('--wifi')
  const open = options.includes('--open')
  const [folder = 'dist/standalone', port = '4173', path = '/'] = options.filter((o) => !o.startsWith('--'))
  const prefix = path.endsWith('/') ? path : `${path}/`
  // Progress belongs to the address, so it is always this one.
  const address = `http://localhost:${port}${prefix}`
  const show = (): Promise<void> => new Promise((done) => {
    const windows = process.env.SystemRoot
    if (open && windows) execFile(join(windows, 'explorer.exe'), [address], { windowsHide: true }, () => done())
    else done()
  })
  try { await serveFolder(folder, Number(port), prefix, wifi ? '0.0.0.0' : undefined) } catch (error) {
    if (!open || (error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
    if (wifi) throw new Error('Port in use. Stop the existing server and restart it with --wifi.')
    const page = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(2000) }).catch(() => undefined)
    if (!page?.ok || await page.text() !== readFileSync(join(folder, 'index.html'), 'utf8')) throw error
    console.log('The game is running already.')
    await show()
    process.exit()
  }
  await show()
  console.log(`On this computer: ${address}`)
  if (wifi) {
    const home = Object.values(networkInterfaces()).flat().filter((a) => a?.family === 'IPv4' && !a.internal)
    for (const a of home) console.log(`On a phone in the same Wi-Fi: http://${a!.address}:${port}${prefix}`)
  }
}
