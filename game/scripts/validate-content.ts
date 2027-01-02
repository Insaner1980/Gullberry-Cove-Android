/** Checks counts, references, texts and picture files. Exits with an error when a promise is broken. */
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ATLAS_URL, hasFrame, LIFE_URL, NEIGHBOURS_URL, SAILS_URL, UI_URL, VOYAGE_URL } from '../src/art/assets.ts'
import { LANDMARK_SOUNDS, RECORDINGS } from '../src/audio/audio.ts'
import { hasFoley } from '../src/audio/foley.ts'
import { VOICES } from '../src/audio/voices.ts'
import { DECORATIONS, onLand, WILDLIFE, WORLD } from '../src/content/island.ts'
import { COVE, PINEWOOD } from '../src/content/archipelago.ts'
import { LANDMARKS, landmarkAt, middleOf } from '../src/content/landmarks.ts'
import { OBJECTS } from '../src/content/objects.ts'
import { FAVOURS, PEOPLE } from '../src/content/people.ts'
import { HAMMOCK, ISLES, LOOK_TEXT, MINIATURES, picturesOf, TREATS, VOYAGE_GIFTS, type Look } from '../src/content/seasons.ts'
import { FINDS, PLACES } from '../src/puzzle/levels.ts'
import { filesIn } from './files.ts'

const problems: string[] = []
const check = (ok: boolean, text: string): void => { if (!ok) problems.push(text) }
const file = (path: string): boolean => existsSync(new URL(`../public/${path}`, import.meta.url))
const words = (text: string): number => text.split(/\s+/).length

function dimensions(url: string, width: number, height: number): void {
  const data = readFileSync(new URL('../public/' + url, import.meta.url))
  const format = data.toString('ascii', 12, 16)
  const bits = data.readUInt32LE(21)
  const [w, h] = format === 'VP8X' ? [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)] :
    format === 'VP8L' ? [1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)] : [data.readUInt16LE(26), data.readUInt16LE(28)]
  check(w === width && h === height, url + ' has incorrect dimensions')
}
const islands = [COVE, PINEWOOD]
check(new Set(islands.map(island => island.id)).size === islands.length, 'Duplicate island')
for (const island of islands) {
  const { places, landmarks, id } = island
  check(places.length === 10 && new Set(places.map(p => p.name)).size === 10, id + ' needs ten unique places')
  check(new Set(landmarks.map(l => l.id)).size === landmarks.length, id + ' has duplicate landmarks')
  check(file(island.chart) && file(island.rotor), id + ' needs chart and moving art')
  for (const [i, p] of places.entries()) {
    check(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1 && p.size > 0 && landmarks.some(l => l.place === i), p.name + ' is unreachable')
  }
  for (const l of landmarks) {
    const [x,y,w,h] = l.area
    check(x >= 0 && y >= 0 && w <= WORLD.width && h <= WORLD.height && x < w && y < h, l.name + ' invalid bounds')
    check(landmarkAt(middleOf(l.area), landmarks) === l, l.name + ' invalid tap target')
    check(l.sound in VOICES || hasFoley(l.sound) || LANDMARK_SOUNDS.some(name => name === l.sound), l.name + ' missing sound')
  }
  dimensions(island.grey, 2560, 1441)
  dimensions(island.summer, 2560, 1441)
  dimensions(island.life, 1024, 576)
  dimensions(island.dye, 1280, 1080)
}
check(file(PINEWOOD.ferry), 'Missing ferry')
const targets = { finds: [FINDS.length, 84], places: [PLACES.length, 10], looks: [Object.keys(LOOK_TEXT).length, 10], animals: [WILDLIFE.length, 20], islanders: [PEOPLE.length, 10], decorations: [TREATS.length, 55] }
for (const [name, [have, want]] of Object.entries(targets)) check(have === want, `${name}: ${have} instead of ${want}`)

check(new Set(FINDS).size === FINDS.length && Object.keys(OBJECTS).length === FINDS.length, 'Find IDs must match the album exactly')
for (const id of FINDS) {
  const find = OBJECTS[id]
  if (!find) { check(false, `${id}: unknown find`); continue }
  const length = words(find.fact)
  check(length >= 8 && length <= 18, `${id}: fact has ${length} words`)
  check(find.story.length > 0, `${id}: no story`)
  check(hasFoley(id), `${id}: no sound of its own`)
  for (const art of ['', '-after']) check(file(`art/finds/${id}${art}.webp`), `${id}${art}: no picture`)
}
for (const url of (Object.keys(LOOK_TEXT) as Look[]).flatMap(picturesOf)) check(file(url), `${url} is missing`)
for (const { id, name } of [...WILDLIFE, ...DECORATIONS.flat()]) check(name.length > 0 && hasFrame(id), `${id}: no picture`)
for (const { id, at: [x, y] } of [...WILDLIFE, ...DECORATIONS.flat()]) check(x > 0 && y > 0 && x < WORLD.width && y < WORLD.height, `${id}: stands outside the island`)
for (const { id, at } of DECORATIONS.flat()) check(onLand(at), `${id}: does not stand on dry land`)
for (const { id } of WILDLIFE) check(id in VOICES, `${id}: no voice`)
for (const { id, place, area: [left, top, right, bottom], lights, sound, words: line } of LANDMARKS) {
  check(place < PLACES.length && left < right && top < bottom, `${id}: no place or area`)
  check(lights.every(([x, y]) => x > left && x < right && y > top && y < bottom), `${id}: a light outside the building`)
  check(sound in VOICES || hasFoley(sound), `${id}: unknown sound`)
  check(line.length <= 60, `${id}: too many words for a small bubble`)
}
check(PLACES.every((_, i) => LANDMARKS.some((l) => l.place === i)), 'A place without a building to tap')
const decorations = [...DECORATIONS.flat(), ...VOYAGE_GIFTS, HAMMOCK, ...MINIATURES]
for (const { id, at } of [...VOYAGE_GIFTS, HAMMOCK, ...MINIATURES]) check(hasFrame(id) && onLand(at), `${id}: missing decoration or invalid spot`)
for (const { id, animal, gift } of ISLES) check(file(`art/${id}.webp`) && hasFrame(animal) && hasFrame(gift), `${id}: missing voyage art`)
for (const name of RECORDINGS) check(file(`sound/${name}.mp3`), `${name}: missing sound`)
for (const url of [ATLAS_URL, VOYAGE_URL, NEIGHBOURS_URL, LIFE_URL, SAILS_URL, ...Object.values(UI_URL)]) check(file(url), `${url} is missing`)
check(decorations.length === TREATS.length, 'Decoration and shop counts differ')
check(new Set(decorations.map((d) => d.at.join())).size === decorations.length, 'Two decorations stand in the same place')

const stories = PEOPLE.flatMap((p) => p.stories)
for (const { id, stories: own } of PEOPLE) {
  check(hasFrame(id) && file(`art/people/${id}.webp`), `${id}: no picture`)
  check(own.length === 3, `${id}: ${own.length} stories`)
}
for (const { find, at: [x, y], ask, thanks } of stories) {
  check(find in OBJECTS, `${find}: unknown find in a story`)
  check(x > 0 && y > 0 && x < WORLD.width && y < WORLD.height, `${find}: stands outside the island`)
  check(ask.length <= 100 && thanks.length <= 100, `${find}: a story is too long for a phone`)
}
check(new Set(stories.map((s) => s.find)).size === stories.length, 'Two stories ask for the same find')

const sources = readFileSync(new URL('../docs/learning-sources.md', import.meta.url), 'utf8')
const sourceIds = new Set(Array.from(sources.matchAll(/^\| ([\w-]+) \|/gm), (row) => row[1]))
for (const id of [...FINDS, ...WILDLIFE.map((w) => w.id)]) check(sourceIds.has(id), `${id}: its fact has no source`)

// The favicon and CSS pictures are referenced directly, outside the game's asset lists.
const folder = fileURLToPath(new URL('../src', import.meta.url))
for (const name of ['../index.html', ...filesIn(folder)]) {
  const path = `${folder}/${name}`
  if (name.endsWith('.ts')) check(!/[\u00b7\u2022]/.test(readFileSync(path, 'utf8')), `${name}: a dot as a separator`)
  if (/\.(css|html)$/.test(name)) for (const [url] of readFileSync(path, 'utf8').matchAll(/art\/[\w/-]+\.webp/g)) {
    check(file(url), `${name}: ${url} is missing`)
  }
}
check(!/ \| /.test(JSON.stringify([OBJECTS, WILDLIFE, DECORATIONS, PLACES, LOOK_TEXT, PEOPLE, FAVOURS, LANDMARKS, ISLES])), 'A bar as a separator')

console.log(Object.entries(targets).map(([name, [have]]) => `${name} ${have}`).join(', '))
if (problems.length > 0) { console.error(problems.join('\n')); process.exit(1) }
console.log('Content is complete.')
