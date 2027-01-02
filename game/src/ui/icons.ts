import { fragment } from './dom.ts'

/** Original line drawings on a 24 unit grid. `fill` parts use the current colour as well. */
const DRAWINGS = {
  share: '<circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><circle cx="5" cy="12" r="3"/><path d="M8 11l7-5M8 13l7 5"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  view: '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  previous: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  trophy: '<path d="M6.5 4h11v4.5a5.5 5.5 0 0 1-11 0z" fill="currentColor"/><path d="M6.5 6H2.8c0 3.9 1.5 6 5.1 6m9.6-6h3.7c0 3.9-1.5 6-5.1 6M12 14v4m-4 2h8" stroke-width="2"/><path d="m12 5.2 1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z" fill="#fff3bc" stroke="none"/>',
  sound: '<path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5z" fill="currentColor"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  muted: '<path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5z" fill="currentColor"/><path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" stroke-width="2.8"/>',
  home: '<path d="M4 11.5 12 5l8 6.5M6.5 10v8.5h11V10M10.3 18.5v-4.5h3.4v4.5"/>',
  look: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  decorate: '<path d="M7 14h10l-1.3 6.5H8.3z" fill="currentColor"/><path d="M12 14V8.5M12 11c-3 0-4.5-1.5-4.5-4 2.7 0 4.5 1.3 4.5 4zM12 8.5c0-2.7 1.5-4.5 4.5-4.7 0 3-1.7 4.7-4.5 4.7z"/>',
  undo: '<path d="M5 9.5h8.5a5 5 0 0 1 0 10H9"/><path d="M8.8 5.5 4.8 9.5l4 4"/>',
  settings: '<path d="M10 2h4l.6 2.7 2 .9 2.4-1.3 2 3.5-2 1.8v4.8l2 1.8-2 3.5-2.4-1.3-2 .9L14 22h-4l-.6-2.7-2-.9L5 19.7l-2-3.5 2-1.8V9.6L3 7.8l2-3.5 2.4 1.3 2-.9z" stroke-width="2"/><circle cx="12" cy="12" r="3.3"/>',
  magnet: '<path d="M5 4h4.5v8a2.5 2.5 0 0 0 5 0V4H19v8a7 7 0 0 1-14 0z" fill="currentColor"/><path d="M5 8h4.5M14.5 8H19" stroke="#fff4dc" stroke-width="2"/>',
  wave: '<path d="M2.5 9.5c2.4-3 4.7-3 7.1 0s4.7 3 7.1 0c1.6-2 3.1-2.7 4.8-2M2.5 16c2.4-3 4.7-3 7.1 0s4.7 3 7.1 0c1.6-2 3.1-2.7 4.8-2"/>',
  shuffle: '<path d="M4 7h3.5l8 10H20M4 17h3.5l2.3-2.9M13.2 9.9 15.5 7H20"/><path d="m17.5 4.5 2.5 2.5-2.5 2.5M17.5 14.5 20 17l-2.5 2.5"/>',
} as const
type Drawing = keyof typeof DRAWINGS

export const icon = (name: Drawing): Element =>
  fragment(`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DRAWINGS[name]}</svg>`)
