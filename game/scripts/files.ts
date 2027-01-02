import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

/** All files below a folder, as sorted paths with forward slashes. */
export const filesIn = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(folder, join(e.parentPath, e.name)).replaceAll('\\', '/'))
  // Keep ZIP entry order independent of the operating system's language.
  .sort((a, b) => {
    if (a === b) return 0
    return a < b ? -1 : 1
  })
