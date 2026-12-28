import { readdirSync } from 'node:fs'

/** All files below a folder, as sorted paths with forward slashes. */
export const filesIn = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => `${e.parentPath}/${e.name}`.replaceAll('\\', '/').slice(folder.length + 1))
  // Keep ZIP entry order independent of the operating system's language.
  .sort((a, b) => {
    if (a === b) return 0
    return a < b ? -1 : 1
  })
