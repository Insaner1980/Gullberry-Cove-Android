import type { Look } from '../content/seasons.ts'
import type { Settings } from '../save/progress.ts'
import { FOLEY_RATE, hasFoley, renderFoley, type FoleyName } from './foley.ts'
import { VOICES } from './voices.ts'

type SuspendReason = 'overlay' | 'ad' | 'gesture'
export type Cue = 'pearl' | 'escape' | 'splash' | 'chest' | 'rope' | 'ship' | 'foghorn' | 'reject' | 'undo' | 'shuffle' | 'win' | 'reveal' | 'coin' | 'page' | 'chirp' | 'bench' | 'place' | 'preview' | 'alarm' | 'lost' | 'thaw' | 'unlock' | 'tide' | 'ferry' | 'arrival'

/** D major pentatonic over two octaves. A streak of sets climbs it. */
const SCALE = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99, 880, 987.77]
const SONGS = ['harbour', 'puzzle', 'dance', 'lights', 'winter', 'crossing', 'hilda'] as const
type Song = (typeof SONGS)[number] | 'pinewood'
const SEASONAL: Partial<Record<Look, Song>> = { winter: 'winter', aurora: 'lights', night: 'dance' }
const SAMPLES = ['glass', 'wood', 'porcelain', 'ice', 'rope', 'chest', 'splash', 'cheer', 'victory'] as const
export const LANDMARK_SOUNDS = ['waterwheel', 'sauna', 'north-pier'] as const
const PINE_SAMPLES = [...LANDMARK_SOUNDS, 'ferry', 'pinewood-arrival'] as const
type Sample = (typeof SAMPLES | typeof PINE_SAMPLES)[number]
const THEME = 'cove', SHORE = 'shore'
export const RECORDINGS = [...SONGS, ...SAMPLES, THEME, SHORE, ...PINE_SAMPLES, 'pinewood', 'pine-lake']
// Match sustained sounds to the short knocks without normalizing away their attacks.
const TRIM: Partial<Record<FoleyName, number>> = {
  cuckoo: 0.35, violin: 0.42, teddy: 0.52, bicycle: 0.58, gramophone: 0.6,
  accordion: 0.65, top: 0.7, telephone: 0.7, bell: 0.65, anchor: 0.8, radio: 0.84,
  hat: 1.24, tile: 1.25, oar: 1.2, stool: 1.2, teacup: 1.15,
}
const MATERIAL: Record<string, Sample> = {
  bottle: 'glass', jar: 'glass', vase: 'glass', pane: 'glass', float: 'glass',
  jug: 'porcelain', teacup: 'porcelain', plate: 'porcelain', bowl: 'porcelain', tile: 'porcelain',
  chair: 'wood', bench: 'wood', crate: 'wood', oar: 'wood', sled: 'wood', stool: 'wood', barrel: 'wood', birdhouse: 'wood',
}
function zoneAt(x: number, y: number): string {
  if (y > 590) return 'pier'
  if (x < 475 && y > 330) return 'garden'
  if (y < 350 && x < 690) return 'pines'
  return 'village'
}

/** Recorded music and textures share the same controls as the synthesized sounds. */
export class Sound {
  private context: AudioContext | null = null
  private master!: GainNode
  private effects!: GainNode
  private ambience!: GainNode
  private coast?: GainNode
  private lake?: GainNode
  private pinewood = false
  private ferryReady = false
  private waitingFor?: Sample
  private music!: GainNode
  private bed!: GainNode
  private theme?: AudioBuffer
  private phrase?: AudioBufferSourceNode
  private nextPhrase = 0
  private greeted = false
  private zone = ''
  private lastVisit = -10
  private noise!: AudioBuffer
  private readonly takes = new Map<FoleyName, AudioBuffer>()
  private readonly preparing = new Set<FoleyName>()
  private renderer?: Worker
  private readonly reasons = new Set<SuspendReason>(['gesture'])
  /** Changes with the switches of the player. `apply` makes it heard. */
  private readonly settings: Settings
  private siteMuted = false
  private readonly samples = new Map<Sample, AudioBuffer>()
  private song: Song = 'harbour'
  private current?: { source: AudioBufferSourceNode; fade: GainNode; song: Song }
  private loading?: { song: Song; ready: Promise<boolean> }
  private lastLift = -1
  private station = -1
  /** Opening the sound device can take half a second, so it happens while the game loads. Nothing plays before the first tap. */
  private readonly device: AudioContext | null

  constructor(settings: Settings) {
    this.settings = settings
    this.device = Sound.openDevice()
  }
  private static openDevice(): AudioContext | null {
    try {
      const context = new AudioContext()
      if (context.state === 'running') void context.suspend().catch(() => undefined)
      return context
    } catch {
      return null
    }
  }

  get muted(): boolean { return this.settings.muted || this.siteMuted }

  /** A later gesture can retry a denied resume without rebuilding the graph. */
  unlock(): void {
    if (!this.reasons.has('gesture')) {
      if (this.context?.state === 'suspended') this.resume()
      return
    }
    this.reasons.delete('gesture')
    const context = this.device
    if (!context) return
    try {
      this.context = context
      const bus = (into: AudioNode): GainNode => { const node = context.createGain(); node.gain.value = 0; node.connect(into); return node }
      const limiter = context.createDynamicsCompressor()
      limiter.threshold.value = -14
      // Round off transients that get through during the compressor's attack.
      // Linear up to 0.8, then a parabola with zero slope at the 0.9 ceiling.
      const output = context.createWaveShaper()
      output.curve = Float32Array.from({ length: 201 }, (_, i) => {
        const x = (i - 100) / 100
        return x - Math.sign(x) * 2.5 * Math.max(0, Math.abs(x) - 0.8) ** 2
      })
      limiter.connect(output).connect(context.destination)
      this.master = bus(limiter)
      this.effects = bus(this.master)
      this.ambience = bus(this.master)
      this.music = bus(this.master)
      this.bed = context.createGain()
      this.bed.connect(this.music)
      this.apply()
      this.resume()
    } catch {
      this.context = null
    }
  }

  /** Unlock the device on a gesture, but wait for sound to be enabled before loading clips. */
  private startSounds(context: AudioContext): void {
    const length = context.sampleRate * 2
    this.noise = context.createBuffer(1, length, context.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    if (this.ferryReady) this.preload(PINE_SAMPLES)
    void this.load(THEME).then((clip) => {
      this.theme = clip
      this.welcome()
    }).catch(() => undefined)
    this.preload(SAMPLES)
    this.shoreline()
  }

  private async load(name: string, wanted?: () => boolean): Promise<AudioBuffer> {
    try { return await this.decode(name) }
    catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      if (wanted && !wanted()) throw error
      return this.decode(name)
    }
  }

  private preload(names: readonly Sample[]): void {
    for (const name of names) void this.load(name).then(clip => {
      this.samples.set(name, clip)
      // The first touch on a landmark can also be the gesture that starts loading.
      if (this.waitingFor === name) this.answer(name)
    }).catch(() => undefined)
  }

  prepareFerry(): void {
    if (this.ferryReady) return
    this.ferryReady = true
    if (this.noise) this.preload(PINE_SAMPLES)
  }

  private water(name: string): GainNode {
    const context = this.context!
    const bus = context.createGain()
    bus.gain.value = 0
    bus.connect(this.ambience)
    void this.load(name).then((clip) => {
      const sea = context.createBufferSource()
      sea.buffer = clip
      sea.loop = true
      sea.connect(bus)
      sea.start()
    }).catch(() => undefined)
    return bus
  }

  private shoreline(): void {
    if (!this.noise || !this.context) return
    if (this.pinewood) this.lake ??= this.water('pine-lake')
    else if (!this.coast) {
      this.coast = this.water(SHORE)
      this.startShore(this.coast)
    }
    const now = this.context.currentTime
    this.coast?.gain.setTargetAtTime(this.pinewood ? 0 : 1, now, 0.2)
    this.lake?.gain.setTargetAtTime(this.pinewood ? 1 : 0, now, 0.2)
  }

  apply(): void {
    if (!this.context) return
    if (!this.muted && !this.noise) this.startSounds(this.context)
    const { effects, ambience, music } = this.settings
    const fade = (node: GainNode, value: number): void => { node.gain.setTargetAtTime(value, this.context!.currentTime, 0.12) }
    fade(this.master, this.muted ? 0 : 1)
    this.effects.gain.setTargetAtTime(effects, this.context.currentTime, 0.012)
    fade(this.ambience, ambience * 0.5)
    this.music.gain.cancelScheduledValues(this.context.currentTime)
    fade(this.music, music * 0.85)
    this.playMusic()
    this.welcome()
  }
  setSiteMuted(muted: boolean): void { this.siteMuted = muted; this.apply() }

  suspend(reason: SuspendReason): void {
    this.reasons.add(reason)
    void this.context?.suspend().catch(() => undefined)
  }
  release(reason: SuspendReason): void {
    this.reasons.delete(reason)
    this.resume()
  }
  private resume(): void {
    if (!this.context || this.reasons.size > 0) return
    void this.context.resume().catch(() => undefined)
    this.playMusic()
    this.welcome()
  }

  private async decode(name: string): Promise<AudioBuffer> {
    const response = await fetch(`./sound/${name}.mp3`, { cache: 'force-cache' })
    if (!response.ok) throw new Error('Sound unavailable')
    return this.context!.decodeAudioData(await response.arrayBuffer())
  }

  score(look: Look, mode: 'island' | 'level' | 'hard' | 'party', accordion: boolean, pinewood = false): void {
    this.waitingFor = undefined
    if (pinewood !== this.pinewood) {
      this.pinewood = pinewood
      this.endPhrase()
      this.shoreline()
    }
    this.zone = ''
    const seasonal = SEASONAL[look]
    if (mode === 'party') this.song = accordion ? 'hilda' : 'dance'
    else if (mode === 'hard') this.song = 'crossing'
    else if (mode === 'level') this.song = seasonal ?? 'puzzle'
    else if (pinewood) this.song = 'pinewood'
    else this.song = SONGS[this.station] ?? (accordion ? 'hilda' : seasonal ?? 'harbour')
    this.playMusic()
    this.welcome()
  }

  private welcome(): void {
    if (!this.greeted && this.station < 0 && this.song === 'harbour') this.greeted = this.playTheme(0, 11.9)
  }

  /** Three arrangements recorded to the same pulse. Dip the backing track below each phrase. */
  private playTheme(offset: number, duration: number): boolean {
    const c = this.context
    if (!c || !this.theme || !this.audible || !this.settings.music) return false
    const now = c.currentTime
    if (offset !== 18 && now < this.nextPhrase) return false
    this.endPhrase()
    const source = c.createBufferSource(), gain = c.createGain()
    source.buffer = this.theme
    gain.gain.value = 0
    gain.gain.linearRampToValueAtTime(0.52, now + 0.1)
    gain.gain.setTargetAtTime(0, now + duration - 0.45, 0.12)
    source.connect(gain).connect(this.music)
    source.start(now, offset, duration)
    this.phrase = source
    this.bed.gain.setTargetAtTime(0.09, now, 0.14)
    this.bed.gain.setTargetAtTime(1, now + duration - 0.35, 0.6)
    this.nextPhrase = now + duration + 12
    return true
  }
  private endPhrase(): void {
    if (!this.phrase || !this.context) return
    const now = this.context.currentTime
    this.phrase.stop(now)
    this.phrase = undefined
    this.bed.gain.cancelScheduledValues(now)
    this.bed.gain.setTargetAtTime(1, now, 0.2)
  }

  /** The small sounds belong to the scenery, independently of music and button effects. */
  visit(x: number, y: number, pinewood = false): void {
    if (!this.audible || !this.settings.ambience) return
    const now = this.context!.currentTime
    const zone = !pinewood ? zoneAt(x, y) : y > 665 || (x > 630 && x < 1230 && y < 370) ? 'pier'
      : y < 175 ? 'pines' : x < 555 && y < 335 ? 'garden' : 'village'
    if (this.zone === zone && now - this.lastVisit < 10 || now - this.lastVisit < 1.8) return
    this.lastVisit = now
    this.zone = zone
    const a = this.ambience
    switch (zone) {
      case 'pier':
        this.hiss(a, 510, 0.3, 0.42, 'bandpass', 0.2, 0.36)
        for (let i = 0; i < 9; i++) this.tone(a, 185 - i * 7, 0.035, 0.025, 0.25 + i * i * 0.008, 'triangle')
        break
      case 'garden':
        for (const pitch of [206, 210, 414]) this.tone(a, pitch, 0.018, 0.52, 0.1, 'triangle', 0.55)
        break
      case 'pines':
        for (const delay of [0.2, 1.55]) {
          for (const [i, pitch] of [2410, 3020, 2680].entries()) this.tone(a, pitch, 0.035, 0.045, delay + i * 0.14, 'sine', 0.018)
        }
        break
      default:
        this.hiss(a, 800, 0.12, 0.58, 'lowpass', 0.2, 1.5)
    }
  }

  tuneRadio(accordion: boolean): { name: string; ready?: Promise<boolean> } {
    this.endPhrase()
    this.station = (SONGS.findIndex(song => song === this.song) + 1) % (accordion ? SONGS.length : SONGS.length - 1)
    this.song = SONGS[this.station]!
    const name = ['Home waters', 'Beachcombing', 'Midsummer reel', 'Northern lights', 'First snow', 'The crossing', 'Hilda’s waltz'][this.station]!
    return { name, ready: this.playMusic() }
  }

  /** Only decode the selected song. A slow response must never replace a newer choice. */
  private playMusic(): Promise<boolean> | undefined {
    const c = this.context, song = this.song
    if (!c || !this.audible || !this.settings.music || this.current?.song === song) return
    if (this.loading?.song === song) return this.loading.ready
    const wanted = (): boolean => this.song === song && this.audible && this.settings.music > 0 && this.loading?.ready === ready
    const ready: Promise<boolean> = this.load(song, wanted).then((buffer) => {
      if (!wanted()) return false
      const now = c.currentTime
      if (this.current) {
        this.current.fade.gain.setTargetAtTime(0, now, 0.2)
        this.current.source.stop(now + 1.2)
      }
      const source = c.createBufferSource(), fade = c.createGain()
      source.buffer = buffer
      source.loop = true
      fade.gain.value = 0
      fade.gain.setTargetAtTime(1, now, 0.25)
      source.connect(fade).connect(this.bed)
      source.start()
      this.current = { source, fade, song }
      return true
    }).catch(() => false).finally(() => { if (this.loading?.ready === ready) this.loading = undefined })
    this.loading = { song, ready }
    return ready
  }

  private sample(name: Sample, level: number, at = 0, bus = this.effects): boolean {
    const buffer = this.samples.get(name)
    if (!buffer) return false
    const c = this.context!, source = c.createBufferSource(), volume = c.createGain()
    source.buffer = buffer
    volume.gain.value = level
    if (name !== 'victory' && name !== 'pinewood-arrival') source.playbackRate.value = 0.95 + Math.random() * 0.1
    source.connect(volume).connect(bus)
    source.start(c.currentTime + at)
    return true
  }

  private tone(bus: GainNode, frequency: number, level: number, decay: number, at = 0, type: OscillatorType = 'sine', attack = 0.004): void {
    const c = this.context!
    const start = c.currentTime + at
    const o = c.createOscillator()
    const a = c.createGain()
    o.type = type
    o.frequency.value = frequency
    a.gain.setValueAtTime(0, start)
    a.gain.linearRampToValueAtTime(level, start + attack)
    a.gain.exponentialRampToValueAtTime(0.0004, start + attack + decay * 4)
    o.connect(a).connect(bus)
    o.start(start)
    o.stop(start + attack + decay * 4 + 0.02)
  }
  private hiss(bus: GainNode, frequency: number, level: number, decay: number, kind: BiquadFilterType, at = 0, slide = 1): void {
    const c = this.context!
    const start = c.currentTime + at
    const s = c.createBufferSource()
    const f = c.createBiquadFilter()
    const a = c.createGain()
    s.buffer = this.noise
    f.type = kind
    f.frequency.setValueAtTime(frequency, start)
    f.frequency.exponentialRampToValueAtTime(frequency * slide, start + decay * 4)
    a.gain.setValueAtTime(level, start)
    a.gain.exponentialRampToValueAtTime(0.0004, start + decay * 4)
    s.connect(f).connect(a).connect(bus)
    s.start(start, Math.random())
    s.stop(start + decay * 4 + 0.02)
  }
  /** Thumb piano note, the voice of the island. */
  private pluck(bus: GainNode, frequency: number, level: number, at: number): void {
    this.tone(bus, frequency, level, 0.32, at)
    this.tone(bus, frequency * 3.01, level * 0.16, 0.07, at)
    this.tone(bus, frequency * 0.5, level * 0.2, 0.2, at)
  }

  private get audible(): boolean { return this.context !== null && !this.muted && this.reasons.size === 0 }

  /** Render ahead without blocking input. A missing or late worker leaves take() available on demand. */
  prepare(names: readonly string[]): void {
    if (this.muted || !('AudioBuffer' in window)) return
    for (const name of names) {
      if (!hasFoley(name) || this.takes.has(name) || this.preparing.has(name)) continue
      if (!this.renderer) {
        let worker: Worker
        try { worker = new Worker(new URL('./foley-worker.ts', import.meta.url), { type: 'module' }) } catch { return }
        this.renderer = worker
        const stop = (): void => {
          worker.terminate()
          this.renderer = undefined
          this.preparing.clear()
        }
        worker.onerror = stop
        worker.onmessage = ({ data }: MessageEvent<{ name: FoleyName; samples: Float32Array }>) => {
          this.take(data.name, data.samples)
          this.preparing.delete(data.name)
          if (!this.preparing.size) stop()
        }
      }
      this.preparing.add(name)
      this.renderer.postMessage(name)
    }
  }
  private take(name: FoleyName, samples?: Float32Array): AudioBuffer {
    let buffer = this.takes.get(name)
    if (!buffer) {
      const data = samples ?? renderFoley(name)
      buffer = new AudioBuffer({ length: data.length, sampleRate: FOLEY_RATE })
      buffer.getChannelData(0).set(data)
      this.takes.set(name, buffer)
    }
    return buffer
  }
  /** Plays the own sound of a find or tool, never twice in exactly the same way. */
  private foley(name: string, level: number, at = 0): void {
    if (hasFoley(name)) level *= TRIM[name] ?? 1
    const material = MATERIAL[name]
    if (material && this.sample(material, level * 0.65, at)) level *= 0.46
    if (!hasFoley(name)) return
    const c = this.context!
    const source = c.createBufferSource()
    const volume = c.createGain()
    source.buffer = this.take(name)
    source.playbackRate.value = 0.96 + Math.random() * 0.08
    volume.gain.value = level
    source.connect(volume).connect(this.effects)
    source.start(c.currentTime + at)
  }

  /** Picking a find up: its own sound, quietly. */
  lift(object: string): void {
    if (!this.audible) return
    const now = this.context!.currentTime
    const rapid = now - this.lastLift < 0.35
    this.lastLift = now
    this.foley(object, rapid ? 0.3 : 0.4)
    if (!rapid) this.sample('wood', 0.2, 0.23)
  }
  /** A finished set: the find at full loudness, and the streak climbs one step. */
  deliver(object: string, streak: number, remaining: number): void {
    if (!this.audible) return
    this.foley(object, 0.83, 0.3)
    if (['bell', 'can', 'kettle', 'anchor', 'pail', 'spade', 'saucepan'].includes(object)) {
      for (const ratio of [1, 2.71, 4.12]) this.tone(this.effects, 793 * ratio, 0.048 / ratio, 0.28 / ratio, 0.32)
    }
    if (remaining === 3 || streak === 2) this.playTheme(12, 5.94)
    if (remaining > 0 && remaining <= 3) {
      this.tone(this.music, SCALE[3 - remaining]!, 0.034, 0.66, 0.25, 'triangle', 0.2)
      this.tone(this.music, SCALE[6 - remaining]!, 0.022, 0.74, 0.4, 'sine', 0.28)
    }
    const step = Math.min(4, streak)
    this.pluck(this.effects, SCALE[step]!, 0.14, 0.36)
    if (step >= 1) this.pluck(this.effects, SCALE[step + 2]!, 0.09, 0.45)
    if (step >= 2) this.sample('glass', 0.24, 0.54)
    if (step >= 3) {
      this.tone(this.music, SCALE[step]! / 2, 0.12, 0.45, 0.36, 'triangle', 0.07)
      this.music.gain.setTargetAtTime(this.settings.music, this.context!.currentTime, 0.2)
      this.music.gain.setTargetAtTime(this.settings.music * 0.85, this.context!.currentTime + 1.5, 0.5)
    }
    if (step === 4) [5, 7, 9].forEach((n, i) => this.pluck(this.effects, SCALE[n]!, 0.055, 0.55 + i * 0.09))
  }

  /** Something on the island answers a tap: an animal or the lighthouse with its voice, anything else with the sound of a find. */
  answer(name: string): void {
    this.waitingFor = undefined
    if (!this.audible) return
    const recording = LANDMARK_SOUNDS.find(sound => sound === name)
    if (recording) {
      if (!this.sample(recording, 0.78)) this.waitingFor = recording
      return
    }
    const voice = VOICES[name]
    if (!voice) { this.foley(name, 0.7); return }
    const c = this.context!
    // Without the sharpest overtones it sounds like something further away.
    const soft = c.createBiquadFilter()
    soft.frequency.value = voice.wave === 'sine' ? 6000 : 1900
    soft.connect(this.effects)
    const tune = 0.95 + Math.random() * 0.1
    for (const [at, from, to, seconds] of voice.slides) {
      const start = c.currentTime + at, o = c.createOscillator(), a = c.createGain()
      o.type = voice.wave
      o.frequency.setValueAtTime(from * tune, start)
      o.frequency.exponentialRampToValueAtTime(to * tune, start + seconds)
      a.gain.setValueAtTime(0, start)
      a.gain.linearRampToValueAtTime(voice.level, start + seconds * 0.2)
      a.gain.linearRampToValueAtTime(0, start + seconds)
      o.connect(a).connect(soft)
      o.start(start)
      o.stop(start + seconds)
    }
  }

  cue(name: Cue): void {
    if (!this.audible) return
    const e = this.effects
    switch (name) {
      case 'arrival':
        if (this.settings.music) {
          this.endPhrase()
          if (this.sample('pinewood-arrival', 0.74, 0, this.music)) {
            const now = this.context!.currentTime
            this.bed.gain.setTargetAtTime(0.13, now, 0.1)
            this.bed.gain.setTargetAtTime(1, now + 2.85, 0.4)
          }
        }
        break
      case 'ferry': if (!this.sample('ferry', 0.54)) this.cue('foghorn'); break
      case 'escape': this.sample('wood', 0.35); [2, 5, 4, 7].forEach((n, i) => this.pluck(e, SCALE[n]!, 0.12, 0.06 * i)); break
      case 'pearl': this.sample('glass', 0.4); this.sample('chest', 0.54, 0.2); this.pluck(e, SCALE[9]!, 0.14, 0.15); break
      case 'rope': if (!this.sample('rope', 0.46)) this.foley('bench', 0.75); break
      case 'chest': this.sample('chest', 0.85); break
      case 'splash': this.sample('splash', 0.55); break
      case 'ship': this.sample('cheer', 0.28); break
      case 'foghorn':
        for (const note of [110, 165, 221]) this.tone(e, note, 0.075, 0.39, 0.55, 'triangle', 0.22)
        break
      case 'place':
      case 'preview': {
        const delay = name === 'preview' ? 0.06 : 0
        this.foley('bench', 0.7, delay)
        this.pluck(e, SCALE[3]!, 0.14, delay + 0.06)
        break
      }
      case 'reject': this.tone(e, 233, 0.13, 0.07); this.tone(e, 196, 0.13, 0.09, 0.11); break
      case 'undo': this.hiss(e, 900, 0.25, 0.1, 'bandpass', 0, 2.2); break
      case 'shuffle':
        this.hiss(e, 2100, 0.2, 0.09, 'bandpass', 0, 0.45)
        this.hiss(e, 1600, 0.2, 0.09, 'bandpass', 0.13, 0.45)
        break
      case 'alarm': [0, 0.17].forEach((at, i) => { this.tone(e, 74 - i * 9, 0.5, 0.06, at); this.tone(e, 148 - i * 18, 0.16, 0.03, at) }); break
      case 'lost': [5, 3, 1, 0].forEach((n, i) => this.pluck(e, SCALE[n]! / 2, 0.24, i * 0.16)); break
      case 'bench': this.foley('bench', 0.8, 0.34); break
      case 'win': {
        const now = this.context!.currentTime
        if (this.playTheme(18, 6)) break
        if (!this.settings.music) { this.sample('cheer', 0.35); break }
        this.bed.gain.cancelScheduledValues(now)
        this.bed.gain.setTargetAtTime(0.25, now, 0.1)
        this.bed.gain.setTargetAtTime(1, now + 1.6, 0.45)
        if (!this.sample('victory', 0.62, 0, this.music)) [0, 2, 3, 5, 7].forEach((n, i) => this.pluck(this.music, SCALE[n]!, 0.24, 0.3 + i * 0.11))
        break
      }
      case 'reveal': [0, 3, 5, 7, 9].forEach((n, i) => this.pluck(e, SCALE[n]!, 0.2, i * 0.09)); this.hiss(e, 500, 0.1, 0.4, 'lowpass', 0, 3); break
      case 'coin': this.tone(e, 1318, 0.09, 0.12); this.tone(e, 1975, 0.08, 0.16, 0.07); break
      case 'thaw': if (this.sample('ice', 0.56)) break; [0, 0.06, 0.15, 0.27].forEach((at, i) => this.tone(e, 2093 + (i * 733) % 1500, 0.06, 0.09, at)); this.hiss(e, 5200, 0.09, 0.05, 'highpass'); break
      case 'unlock': this.foley('hinge', 0.3, 0.5); this.tone(e, 1480, 0.12, 0.02, 0.5); this.tone(e, 740, 0.14, 0.03, 0.58); break
      case 'tide': this.hiss(e, 380, 0.3, 0.42, 'lowpass', 0, 2.4); break
      case 'page': this.hiss(e, 2200, 0.12, 0.05, 'bandpass', 0, 1.6); break
      case 'chirp': [0, 0.13, 0.31].forEach((at, i) => this.tone(e, 2300 + i * 260, 0.045, 0.035, at, 'sine', 0.012)); break
    }
  }

  private startShore(coast: GainNode): void {
    const c = this.context!
    // Two slow washes at different speeds never line up the same way twice.
    for (const [frequency, period, level] of [[420, 9.5, 0.2], [760, 13.7, 0.09]] as const) {
      const source = c.createBufferSource()
      source.buffer = this.noise
      source.loop = true
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = frequency
      const swell = c.createGain()
      swell.gain.value = level * 0.55
      const wave = c.createOscillator()
      wave.frequency.value = 1 / period
      const depth = c.createGain()
      depth.gain.value = level * 0.45
      wave.connect(depth).connect(swell.gain)
      source.connect(filter).connect(swell).connect(coast)
      source.start()
      wave.start()
    }
  }
}
