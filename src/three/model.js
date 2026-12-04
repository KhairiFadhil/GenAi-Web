import { createShoe, shoeAnchors } from './shoe.js'
import { createGarment, garmentAnchors, isApparel } from './apparel.js'

export { isApparel }

// One entry point for every procedural product
export const createModel = (spec, detail = 'full') => (isApparel(spec) ? createGarment(spec) : createShoe(spec, detail))
export const modelAnchors = (spec) => (isApparel(spec) ? garmentAnchors(spec) : shoeAnchors(spec))

// Camera framing; first view equals photo 1
const SHOE = {
  target: [0, 0.12, 0],
  views: { '3/4': [1.24, 0.58, 1.44], Side: [0, 0.25, 2.35], Top: [0.05, 2.35, 0.02], Heel: [-2.1, 0.5, 0.4] },
  photos: { 1: { position: [1.24, 0.58, 1.44], target: [0, 0.12, 0] }, 2: { position: [0, 0.26, 2.25], target: [0, 0.15, 0] } },
  contact: true,
}
const GARMENT = {
  target: [0, 0.47, 0],
  views: { Front: [0, 0.56, 2.45], '3/4': [1.45, 0.66, 1.95], Side: [2.45, 0.55, 0.05], Back: [0, 0.6, -2.45] },
  photos: { 1: { position: [0, 0.56, 2.45], target: [0, 0.47, 0] }, 2: { position: [1.45, 0.66, 1.95], target: [0, 0.47, 0] } },
  contact: false,
}
// High-tops sit lower in frame
const up = (v, dy = 0.075) => [v[0], v[1] + dy, v[2]]
const HIGH = {
  ...SHOE,
  target: up(SHOE.target),
  views: { '3/4': up(SHOE.views['3/4']), Side: up(SHOE.views.Side), Top: SHOE.views.Top, Heel: up(SHOE.views.Heel) },
  photos: { 1: { position: up(SHOE.photos[1].position), target: up(SHOE.photos[1].target) }, 2: { position: up(SHOE.photos[2].position), target: up(SHOE.photos[2].target) } },
}
const TALL = ['aj1', 'chuck']
export const framing = (spec) => (isApparel(spec) ? GARMENT : TALL.includes(spec?.model) ? HIGH : SHOE)
