// Sneaker models: shape knots are [t, value] with t = 0 heel .. 1 toe,
// heights are above the sole top, all in units of shoe length.

import { decalTexture, zebraMap } from './textures.js'

const { PI, sin, cos, abs, pow, max, min } = Math
const lerp = (a, b, k) => a + (b - a) * k

// Foot opening (collar line up to the throat) and the laced throat gap
const opening = (collar, tS, tE, g = 0.04) => ({
  collar: [[0, 0.7], ...collar, [tS + 0.015, 0.01], [1, 0.01]],
  gap: [[0, 0.3], [tS - 0.025, 0.3], [tS + 0.01, g], [lerp(tS, tE, 0.6), g * 0.88], [tE - 0.03, g * 0.7], [tE, 0]],
  throat: [tS, tE],
})

// Panel builders
const toeCap = (toeB, o = {}) => ({ cap }) =>
  cap(o.role ?? 'toe', 0.02 * PI, 0.98 * PI, toeB, () => 0.99999, { walls: [1, 1, 1, 0], stitch: o.stitch ?? true, lift: o.lift ?? 0.0004, d: o.d })
const mudguard = (pts, o = {}) => ({ panel, thY, knots }) => {
  const m = knots(pts)
  panel(o.role ?? 'mudguard', pts[0][0], 0.9999999, () => 0, (t) => thY(t, m(t)), { lift: 0.0012, stitch: ['b'], nu: 100, walls: [1, 0, 1, 1], ...o })
}
const counter = (pts, o = {}) => ({ panel, thY, knots }) => {
  const h = knots(pts)
  panel(o.role ?? 'heel', 0, pts[pts.length - 1][0], () => 0, (t) => thY(t, h(t)), { lift: 0.0016, stitch: ['b'], nu: 60, ...o })
}
// Upper band between a lower curve and the collar (ankle flaps, quarter overlays)
const upperBand = (role, pts, t0, t1, o = {}) => ({ panel, thY, knots }) => {
  const lo = knots(pts)
  panel(role, t0, t1, (t) => thY(t, lo(t)), () => PI / 2, { lift: 0.002, stitch: ['a'], nu: 70, ...o })
}
// Side graphic between two (t, y) curves sharing end points
const shape = (role, top, bot, o = {}) => ({ band, knots }) => {
  const T = knots(top), B = knots(bot), t0 = top[0][0], t1 = top[top.length - 1][0]
  band(role, (u, v) => { const t = lerp(t0, t1, u); return [t, lerp(B(t), T(t), v)] }, { nu: 120, stitch: true, lift: 0.0042, ...o })
}
// Straight slanted stripe from (t, y) to (t, y), width measured along t
const bar = (role, from, to, w, o = {}) => ({ band }) =>
  band(role, (u, v) => {
    const saw = o.serrate ? o.serrate * (abs(((u * 18) % 1) - 0.5) - 0.25) : 0
    return [lerp(from[0], to[0], u) + (v - 0.5) * w + (v > 0.5 ? saw : -saw), lerp(from[1], to[1], u)]
  }, { nu: 60, nv: 4, stitch: o.stitch ?? true, ...o })
// Curved stripe along a centre curve with width along y
const ribbon = (role, centre, width, t0, t1, o = {}) => ({ band, knots }) => {
  const c = knots(centre), w = knots(width)
  band(role, (u, v) => { const t = lerp(t0, t1, u); return [t, c(t) + (v - 0.5) * w(t)] }, { nu: 110, stitch: true, ...o })
}
const perfGrid = (t0, rows, cols, dt, th0, dth, lift = 0.0032, r = 0.0034, tMax = 0.955) => ({ perfs }) => {
  const list = []
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const t = t0 + i * dt, th = PI * (th0 + j * dth + (i % 2) * dth * 0.5)
    if (t < tMax && th < PI * (1 - th0 + 0.01)) list.push([t, th])
  }
  perfs(list, r, lift)
}
// Free-form logo between two splines
const sweep = (role, top, bot, o = {}) => ({ band, spline }) => {
  const T = spline(top), B = spline(bot)
  band(role, (u, v) => { const a = B(u), b = T(u); return [lerp(a[0], b[0], v), lerp(a[1], b[1], v)] }, { nu: 140, nv: 6, stitch: true, lift: 0.0042, ...o })
}
// Punched holes fanned across the vamp
const vampPerfs = (edge, t0, rows, o = {}) => ({ perfs, thY, knots, dTh, H }) => {
  const m = knots(edge), list = [], gap = o.gap ?? 0.021
  for (let i = 0; i < rows; i++) {
    const t = t0 + i * (o.dt ?? 0.023), lim = min(H(t) * 0.97, m(t) + (o.margin ?? 0.02))
    const a = thY(t, lim), step = gap / dTh(t, PI / 2), n = Math.floor((PI / 2 - a) / step - (i % 2) * 0.5)
    if (H(t) < m(t) + 0.024 || n < 0) continue
    for (let j = -n; j <= n + (i % 2 ? -1 : 0); j++) list.push([t, PI / 2 + (j + (i % 2) * 0.5) * step])
  }
  perfs(list, o.r ?? 0.0031, o.lift ?? 0.0009)
}
// Heel tab: strip over the back centre line, from sole to a height
const heelTab = (half, yTop, o = {}) => (ctx) => {
  const { slab, surf, backAt, S, spring, res, add, K } = ctx
  add(slab((u, v) => {
    const y0 = S(0.002) + spring(0.002) + (o.from ?? 0.004)
    const { t, th } = backAt(lerp(y0, yTop, u), (v - 0.5) * 2 * half * (1 - (o.taper ?? 0) * u))
    return surf(t, th)
  }, res(30), res(8), (o.d ?? 0.0028) * K, { lift: (o.lift ?? 0.0018) * K }), o.role ?? 'tab')
}

// Canvas drawings for decals; colours may come from the colorway
const pick = (v, c) => (typeof v === 'function' ? v(c) : v)
const text = (str, o = {}) => (g, w, h, c) => {
  if (o.bg) { g.fillStyle = pick(o.bg, c); g.fillRect(0, 0, w, h) }
  g.font = o.font ?? 'italic 900 ' + h * 0.72 + 'px "Arial Black", Arial, sans-serif'
  g.letterSpacing = o.spacing ?? '0px'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = pick(o.color ?? '#000', c)
  g.fillText(str, w / 2, h / 2 + (o.dy ?? 0))
}
const label = (lines, o = {}) => (g, w, h, c) => {
  g.fillStyle = pick(o.bg, c)
  g.fillRect(0, 0, w, h)
  g.fillStyle = pick(o.color ?? '#fff', c)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  lines.forEach((l, i) => {
    g.font = (i === 0 ? 800 : 600) + ' ' + h * (o.size ?? 0.34) + 'px Arial, sans-serif'
    g.fillText(l, w / 2, h * ((i + 1) / (lines.length + 1)))
  })
}
const tagMap = (draw) => (c) => ({ map: decalTexture((g, w, h) => draw(g, w, h, c), 256, 192), color: '#ffffff' })

// Sole profiles: [grow beyond the last, h as a fraction of sole height]
const CUP = (g = 0.021) => [
  { role: 'out', profile: [[g - 0.006, 0], [g, 0.012], [g + 0.001, 0.05], [g, 0.28]] },
  { role: 'mid', profile: [[g, 0.28], [g - 0.0005, 0.85], [g - 0.003, 0.97], [g - 0.011, 1.02], [-0.004, 1.03]] },
]
const VULC = (g = 0.011) => [
  { role: 'out', profile: [[g - 0.004, 0], [g, 0.04], [g + 0.0005, 0.22]] },
  { role: 'mid', profile: [[g + 0.0005, 0.22], [g + 0.0005, 0.9], [g - 0.002, 0.99], [g - 0.008, 1.02], [-0.004, 1.03]] },
]
const FLAT = (g = 0.01) => [
  { role: 'out', profile: [[g - 0.005, 0], [g, 0.15], [g + 0.0005, 0.6], [g - 0.001, 0.92], [g - 0.006, 1.02], [-0.004, 1.03]] },
]

const NB_TOE = [[0.6, 0.002], [0.63, 0.05], [0.665, 0.09], [0.69, 0.102], [0.74, 0.086], [0.82, 0.07], [0.9, 0.066], [0.96, 0.082], [1, 0.2]]
const AJ_TOE = [[0.59, 0.002], [0.62, 0.048], [0.655, 0.088], [0.685, 0.1], [0.74, 0.084], [0.82, 0.068], [0.9, 0.063], [0.96, 0.08], [1, 0.2]]

export const MODELS = {
  af1: {
    width: [[0, 0.112], [0.15, 0.126], [0.38, 0.13], [0.62, 0.163], [0.8, 0.166], [0.92, 0.157], [1, 0.14]],
    height: [[0, 0.27], [0.15, 0.275], [0.3, 0.26], [0.4, 0.235], [0.5, 0.205], [0.6, 0.172], [0.7, 0.144], [0.8, 0.122], [0.9, 0.106], [1, 0.095]],
    round: [[0, 0.45], [0.5, 0.55], [1, 0.58]],
    heelRound: 0.075, toeRound: 0.2, heelExp: 0.3, toeExp: 0.62,
    toeSpring: 0.045, heelSpring: 0.01,
    ...opening([[0.03, 0.258], [0.12, 0.238], [0.22, 0.2], [0.3, 0.205], [0.333, 0.19]], 0.335, 0.68, 0.042),
    collarPad: 0.014, collarFront: -0.012,
    eyestay: { w: 0.06, maxAngle: 0.8 },
    tongue: { wide: 0.03, rise: 0.07, back: 0.012, lift: 0.007, d: 0.012, rim: 0.011, tag: [0.036, 0.026] },
    laces: { rows: 7, w: 0.022, d: 0.004, arch: 0.014, start: 0.02, end: 0.01, bow: { loop: 0.085, tail: 0.11, drop: 0.12 }, dubrae: true },
    sole: { height: [[0, 0.108], [0.6, 0.098], [1, 0.092]], layers: CUP(0.014), lines: [{ grow: 0.0143, h: 0.29 }, { grow: 0.0138, h: 0.9, r: 0.0008 }], stitch: { grow: 0.0136, h: 0.8 } },
    stripeAnchor: [0.36, 0.08],
    materials: { out: 'ribbed' },
    maps: { tag: tagMap(label(['NIKE', 'AIR'], { bg: '#f2f1ec', color: '#8f8f8f' })) },
    trims: [
      ({ decal }) => decal('air', text('AIR', { color: '#c9c6bf' }), { t0: 0.07, t1: 0.2, y0: 0.38, y1: 0.72, onSole: true, grow: 0.0152, sides: [1] }),
      ({ backDecal }) => backDecal('tab', label(['NIKE', 'AIR'], { bg: 'rgba(0,0,0,0)', color: '#b9b6ae', size: 0.36 }), { y0: 0.262, y1: 0.305, half: 0.02, lift: 0.0068, w: 256, h: 128 }),
      vampPerfs([[0.6, 0.002], [0.63, 0.05], [0.665, 0.092], [0.69, 0.104], [0.74, 0.086], [0.82, 0.07], [0.9, 0.065], [0.96, 0.082], [1, 0.2]], 0.725, 8),
      ({ perfs, thY }) => {
        const list = []
        for (const side of [1, -1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
          const t = 0.575 + j * 0.018 - i * 0.004
          list.push([t, thY(t, 0.045 + i * 0.018 + j * 0.012, side)])
        }
        perfs(list, 0.003, 0.0007)
      },
    ],
    panels: [
      // Toe overlay wrapping the perforated vamp
      mudguard([[0.6, 0.002], [0.63, 0.05], [0.665, 0.092], [0.69, 0.104], [0.74, 0.086], [0.82, 0.07], [0.9, 0.065], [0.96, 0.082], [1, 0.2]]),
      // Ankle piece under the collar
      upperBand('collar', [[0, 0.215], [0.1, 0.2], [0.2, 0.158], [0.29, 0.15], [0.325, 0.142]], 0, 0.325, { lift: 0.0014 }),
      counter([[0, 0.3], [0.04, 0.23], [0.1, 0.17], [0.16, 0.105], [0.21, 0.045], [0.24, 0.004]]),
      sweep('stripe',
        [[0.065, 0.168], [0.16, 0.14], [0.27, 0.112], [0.38, 0.088], [0.45, 0.078], [0.492, 0.082], [0.528, 0.098], [0.56, 0.118], [0.588, 0.136]],
        [[0.065, 0.168], [0.13, 0.128], [0.22, 0.088], [0.32, 0.056], [0.41, 0.036], [0.475, 0.03], [0.52, 0.04], [0.556, 0.07], [0.588, 0.136]]),
      heelTab(0.024, 0.33),
    ],
  },

  aj1: {
    width: [[0, 0.115], [0.15, 0.125], [0.32, 0.126], [0.6, 0.158], [0.8, 0.16], [0.92, 0.15], [1, 0.132]],
    height: [[0, 0.5], [0.12, 0.515], [0.22, 0.49], [0.3, 0.42], [0.38, 0.31], [0.48, 0.225], [0.6, 0.168], [0.7, 0.138], [0.8, 0.115], [0.9, 0.098], [1, 0.086]],
    round: [[0, 0.22], [0.25, 0.25], [0.42, 0.5], [1, 0.58]],
    heelRound: 0.08, toeRound: 0.2, heelExp: 0.12, toeExp: 0.66,
    toeSpring: 0.04, heelSpring: 0.008,
    ...opening([[0.025, 0.47], [0.1, 0.468], [0.18, 0.45], [0.24, 0.438], [0.262, 0.425]], 0.268, 0.68, 0.04),
    collarPad: 0.012, collarFront: -0.01,
    eyestay: { w: 0.05, maxAngle: 0.75 },
    tongue: { wide: 0.028, rise: 0.06, back: 0.005, lift: 0.006, d: 0.01, rim: 0.009, tag: [0.036, 0.03] },
    laces: { rows: 9, w: 0.02, d: 0.004, arch: 0.012, start: 0.015, end: 0.01, bow: { loop: 0.075, tail: 0.1, drop: 0.12 } },
    sole: { height: [[0, 0.075], [0.6, 0.068], [1, 0.065]], layers: CUP(0.012), lines: [{ grow: 0.0123, h: 0.3 }], stitch: { grow: 0.0116, h: 0.76 } },
    stripeAnchor: [0.33, 0.1],
    materials: { tongue: 'nylon' },
    maps: { tag: tagMap(label(['NIKE', 'AIR'], { bg: '#f2f0ea', color: (c) => c.tag })) },
    trims: [
      vampPerfs(AJ_TOE, 0.725, 8),
      // Wings mark on the ankle flap
      ({ decal }) => decal('wings', (g, w, h, c) => {
        g.strokeStyle = g.fillStyle = c.stripe
        g.lineWidth = 5
        g.lineCap = 'round'
        const cx = w / 2, cy = h * 0.6, r = h * 0.2
        g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke()
        g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke()
        g.beginPath(); g.arc(cx - r * 1.5, cy, r * 1.3, -0.7, 0.7); g.stroke()
        g.beginPath(); g.arc(cx + r * 1.5, cy, r * 1.3, PI - 0.7, PI + 0.7); g.stroke()
        for (const sd of [-1, 1]) for (let i = 0; i < 5; i++) {
          g.beginPath()
          g.moveTo(cx + sd * (r + 6), cy - r * 0.5 + i * 7)
          g.quadraticCurveTo(cx + sd * w * 0.3, cy - r * 1.3 + i * 9, cx + sd * (w * 0.46 - i * 14), cy - r * 1.5 + i * 13)
          g.stroke()
        }
        g.font = '900 30px "Arial Black", Arial, sans-serif'
        g.textAlign = 'center'
        g.fillText('AIR JORDAN', cx, h * 0.24)
      }, { t0: 0.07, t1: 0.19, y0: 0.34, y1: 0.43, sides: [1], lift: 0.0048, w: 320, h: 240 }),
    ],
    panels: [
      mudguard(AJ_TOE),
      counter([[0, 0.6], [0.1, 0.33], [0.155, 0.266], [0.2, 0.2], [0.238, 0.12], [0.264, 0.05], [0.278, 0.002]]),
      upperBand('flap', [[0, 0.3], [0.1, 0.272], [0.17, 0.266], [0.225, 0.3], [0.262, 0.355]], 0, 0.266),
      sweep('stripe',
        [[0.04, 0.272], [0.13, 0.226], [0.24, 0.175], [0.35, 0.13], [0.43, 0.104], [0.475, 0.098], [0.515, 0.106], [0.552, 0.12], [0.582, 0.134]],
        [[0.04, 0.272], [0.1, 0.212], [0.19, 0.146], [0.29, 0.09], [0.38, 0.052], [0.45, 0.034], [0.5, 0.038], [0.545, 0.068], [0.582, 0.134]]),
    ],
  },

  samba: {
    width: [[0, 0.104], [0.15, 0.113], [0.4, 0.116], [0.65, 0.14], [0.82, 0.141], [0.93, 0.13], [1, 0.108]],
    height: [[0, 0.232], [0.15, 0.236], [0.3, 0.222], [0.42, 0.195], [0.55, 0.158], [0.68, 0.125], [0.8, 0.102], [0.9, 0.086], [1, 0.07]],
    round: [[0, 0.5], [0.5, 0.58], [1, 0.66]],
    heelRound: 0.07, toeRound: 0.2, heelExp: 0.3, toeExp: 1,
    toeSpring: 0.035, heelSpring: 0.006, arch: 0.07,
    ...opening([[0.03, 0.214], [0.12, 0.2], [0.22, 0.175], [0.3, 0.178], [0.33, 0.17]], 0.335, 0.7, 0.036),
    collarPad: 0.008, collarFront: -0.012,
    eyestay: { w: 0.036 },
    tongue: { wide: 0.026, rise: 0.06, back: 0.02, lift: 0.004, d: 0.006, rim: 0.004, tag: [0.03, 0.022] },
    laces: { rows: 7, w: 0.016, d: 0.003, arch: 0.01, start: 0.02, end: 0.008, bow: { loop: 0.07, tail: 0.095, drop: 0.11 } },
    sole: { height: [[0, 0.056], [0.6, 0.048], [1, 0.044]], layers: FLAT(0.009), lines: [{ grow: 0.0096, h: 0.3, r: 0.0009 }] },
    stripeAnchor: [0.4, 0.1],
    materials: { toe: 'suede', out: 'rubber' },
    maps: { tag: tagMap(label(['adidas', 'SAMBA'], { bg: '#1d4f9c', color: '#ffffff', size: 0.3 })) },
    trims: [
      ({ decal }) => decal('samba', text('SAMBA', { color: '#b8913a', font: '700 64px Arial, sans-serif', spacing: '6px' }), { t0: 0.5, t1: 0.61, y0: 0.05, y1: 0.07, lift: 0.0012, w: 512, h: 96 }),
    ],
    panels: [
      // T-toe: toe cap plus a strip up the centre to the throat
      toeCap((th) => 0.84 - 0.13 * pow(max(0, cos((th - PI / 2) * 3.2)), 3) + 0.03 * abs(cos(th)), { lift: 0.0014, d: 0.0026 }),
      counter([[0, 0.24], [0.06, 0.16], [0.12, 0.09], [0.17, 0.04], [0.2, 0.004]]),
      // Three stripes fall back from the eyestay
      bar('stripe', [0.255, 0.012], [0.365, 0.176], 0.026, { serrate: 0.004 }),
      bar('stripe', [0.325, 0.012], [0.43, 0.165], 0.026, { serrate: 0.004 }),
      bar('stripe', [0.395, 0.012], [0.495, 0.15], 0.026, { serrate: 0.004 }),
      heelTab(0.03, 0.24, { taper: 0.25 }),
    ],
  },

  yeezy: {
    width: [[0, 0.112], [0.15, 0.126], [0.4, 0.132], [0.65, 0.162], [0.82, 0.162], [0.93, 0.15], [1, 0.128]],
    height: [[0, 0.37], [0.1, 0.36], [0.22, 0.31], [0.34, 0.27], [0.46, 0.232], [0.6, 0.192], [0.74, 0.16], [0.86, 0.14], [0.95, 0.122], [1, 0.106]],
    round: [[0, 0.4], [0.4, 0.55], [0.75, 0.7], [1, 0.78]],
    heelRound: 0.09, toeRound: 0.22, heelExp: 0.15, toeExp: 0.45,
    toeSpring: 0.06, heelSpring: 0.014,
    ...opening([[0.025, 0.36], [0.07, 0.33], [0.14, 0.27], [0.21, 0.235], [0.28, 0.228], [0.305, 0.222]], 0.31, 0.64, 0.03),
    collarPad: 0.009, collarFront: -0.01,
    eyestay: { w: 0 },
    tongue: { wide: 0.03, rise: 0.02, back: 0.0, lift: 0.002, d: 0.004, rim: 0.005 },
    laces: { rows: 6, w: 0.009, style: 'rope', arch: 0.014, start: 0.02, end: 0.008, eyelets: 'none', bow: { loop: 0.08, tail: 0.1, drop: 0.11 } },
    sole: {
      height: [[0, 0.128], [0.5, 0.108], [1, 0.092]],
      layers: [
        { role: 'out', profile: [[0.012, 0], [0.019, 0.03], [0.021, 0.1]] },
        { role: 'mid', profile: [['rib', 0.1], ['rib', 0.34], ['rib', 0.62], ['rib', 0.84], [0.017, 0.96], [0.008, 1.02], [-0.006, 1.03]] },
      ],
      rib: { base: 0.021, depth: 0.0045, pitch: 0.036, belly: 0.005 },
    },
    stripeAnchor: [0.4, 0.094],
    materials: { base: 'knit', tongue: 'knit', collar: 'knit', mid: 'boost', out: 'rubber', lace: 'lace', seam: 'knit', tab: 'nylon' },
    trims: [
      ({ decal }) => decal('sply', text('SPLY-350', { color: '#c8102e', font: '700 70px Arial, sans-serif', spacing: '4px' }), { t0: 0.3, t1: 0.54, y0: 0.082, y1: 0.106, lift: 0.0012, mirrorMedial: true, w: 512, h: 80 }),
    ],
    // Zebra pattern lives in the shell's normalized uv1
    maps: { base: (c) => { const map = zebraMap(c.base, c.pattern ?? '#1c1c1c'); map.channel = 1; return { map, color: '#ffffff' } } },
    panels: [
      // Raised centre seam, toe to laces
      ({ add, PO, THREE }) => {
        const pts = []
        for (let i = 0; i <= 40; i++) pts.push(PO(lerp(0.64, 0.985, i / 40), PI / 2, 0.0006))
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.0034, 6, false), 'seam')
      },
      // Pull tab looping off the heel
      ({ slab, backAt, P, N, res, add }) => {
        const { t, th } = backAt(0.4, 0)
        const base = P(t, th), n = N(t, th)
        add(slab((u, v) => {
          const a = u * PI, p = base.clone().add(n.clone().multiplyScalar(0.003 + 0.02 * sin(a))).setY(base.y - 0.035 + u * 0.085)
          p.z += (v - 0.5) * 0.03
          return { p, n, u, v }
        }, res(16), res(4), 0.0035, { lift: 0 }), 'tab')
      },
    ],
  },

  nb550: {
    width: [[0, 0.114], [0.15, 0.127], [0.38, 0.132], [0.62, 0.164], [0.8, 0.166], [0.92, 0.156], [1, 0.138]],
    height: [[0, 0.27], [0.15, 0.272], [0.3, 0.258], [0.4, 0.232], [0.5, 0.2], [0.6, 0.168], [0.7, 0.14], [0.8, 0.118], [0.9, 0.102], [1, 0.09]],
    round: [[0, 0.45], [0.5, 0.55], [1, 0.58]],
    heelRound: 0.075, toeRound: 0.2, heelExp: 0.3, toeExp: 0.64,
    toeSpring: 0.045, heelSpring: 0.01,
    ...opening([[0.03, 0.255], [0.12, 0.24], [0.22, 0.205], [0.3, 0.208], [0.333, 0.195]], 0.335, 0.68, 0.042),
    collarPad: 0.016, collarFront: -0.012,
    eyestay: { w: 0.055, maxAngle: 0.75 },
    tongue: { wide: 0.03, rise: 0.075, back: 0.012, lift: 0.007, d: 0.012, rim: 0.011, tag: [0.034, 0.03] },
    laces: { rows: 7, w: 0.02, d: 0.004, arch: 0.013, start: 0.02, end: 0.01, bow: { loop: 0.085, tail: 0.11, drop: 0.12 } },
    sole: { height: [[0, 0.11], [0.6, 0.098], [1, 0.092]], layers: CUP(0.014), lines: [{ grow: 0.0143, h: 0.3 }], stitch: { grow: 0.0136, h: 0.78 } },
    stripeAnchor: [0.45, 0.1],
    materials: { out: 'ribbed' },
    maps: { tag: tagMap(label(['NB', '550'], { bg: '#f4f2ee', color: (c) => c.stripe })) },
    trims: [
      vampPerfs(NB_TOE, 0.72, 8),
      ({ decal }) => decal('550', text('550', { color: '#a9a69d', font: 'italic 900 80px Arial, sans-serif' }), { t0: 0.6, t1: 0.67, y0: 0.022, y1: 0.05, sides: [1], lift: 0.0034, w: 256, h: 96 }),
      ({ backDecal }) => backDecal('nb', text('NB', { color: '#f4f2ee', font: 'italic 900 90px Arial, sans-serif' }), { y0: 0.235, y1: 0.285, half: 0.022, lift: 0.0085, w: 256, h: 128 }),
      // Punched quarter behind the N
      ({ perfs, thY }) => {
        const list = []
        for (const side of [1, -1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
          const t = 0.25 + i * 0.022 + j * 0.008
          list.push([t, thY(t, 0.06 + j * 0.026, side)])
        }
        perfs(list, 0.003, 0.0007)
      },
    ],
    panels: [
      mudguard(NB_TOE),
      counter([[0, 0.3], [0.05, 0.235], [0.11, 0.165], [0.17, 0.09], [0.215, 0.004]], { role: 'mudguard' }),
      // Coloured heel piece under the collar
      upperBand('heel', [[0, 0.168], [0.06, 0.172], [0.12, 0.19], [0.165, 0.23]], 0, 0.165, { lift: 0.0034 }),
      // Big N: two uprights and a diagonal
      bar('stripe', [0.385, 0.04], [0.41, 0.158], 0.03),
      bar('stripe', [0.413, 0.158], [0.5, 0.04], 0.036),
      bar('stripe', [0.5, 0.04], [0.525, 0.146], 0.03),
    ],
  },

  nb990: {
    width: [[0, 0.11], [0.15, 0.124], [0.38, 0.128], [0.62, 0.158], [0.8, 0.158], [0.92, 0.144], [1, 0.12]],
    height: [[0, 0.255], [0.15, 0.258], [0.3, 0.24], [0.42, 0.21], [0.55, 0.17], [0.68, 0.138], [0.8, 0.112], [0.9, 0.094], [1, 0.08]],
    round: [[0, 0.45], [0.5, 0.55], [1, 0.62]],
    heelRound: 0.085, toeRound: 0.22, heelExp: 0.3, toeExp: 0.75,
    toeSpring: 0.065, heelSpring: 0.03,
    ...opening([[0.035, 0.238], [0.12, 0.222], [0.22, 0.19], [0.3, 0.192], [0.333, 0.18]], 0.335, 0.7, 0.04),
    collarPad: 0.016, collarFront: -0.012,
    eyestay: { w: 0.04, maxAngle: 0.6 },
    tongue: { wide: 0.03, rise: 0.06, back: 0.015, lift: 0.007, d: 0.01, rim: 0.01, tag: [0.032, 0.03] },
    laces: { rows: 7, w: 0.016, d: 0.003, arch: 0.012, start: 0.02, end: 0.01, bow: { loop: 0.075, tail: 0.1, drop: 0.11 } },
    sole: {
      height: [[0, 0.15], [0.35, 0.132], [0.7, 0.096], [1, 0.085]],
      layers: [
        { role: 'out', profile: [[0.008, 0], [0.016, 0.02], [0.018, 0.1]] },
        { role: 'mid', profile: [[0.018, 0.1], [0.024, 0.22], [0.025, 0.45], [0.021, 0.62], [0.022, 0.8], [0.016, 0.94], [0.007, 1.01], [-0.004, 1.03]] },
      ],
      lines: [{ grow: 0.0252, h: 0.45, r: 0.0011 }, { grow: 0.0212, h: 0.63, r: 0.0009 }],
    },
    stripeAnchor: [0.45, 0.1],
    maps: { tag: tagMap(label(['990', 'MADE IN USA'], { bg: '#e8e8e8', color: '#4d5054', size: 0.24 })) },
    trims: [
      ({ decal }) => decal('990', text('990', { color: '#d9dadc', font: 'italic 900 80px Arial, sans-serif' }), { t0: 0.075, t1: 0.15, y0: 0.115, y1: 0.148, sides: [1], lift: 0.0058, w: 256, h: 96 }),
      ({ backDecal }) => backDecal('usa', text('USA', { color: '#d9dadc', font: '800 64px Arial, sans-serif', spacing: '8px' }), { y0: 0.3, y1: 0.33, half: 0.022, lift: 0.0085, w: 256, h: 96 }),
    ],
    materials: { base: 'mesh', toe: 'suede', mudguard: 'suede', heel: 'suede', eyestay: 'suede', collar: 'suede', saddle: 'suede', logo: 'patent', stripe: 'ribbed', accent: 'foam', mid: 'foam', out: 'rubber' },
    panels: [
      mudguard([[0.52, 0.002], [0.57, 0.034], [0.63, 0.06], [0.7, 0.068], [0.8, 0.064], [0.9, 0.064], [0.96, 0.08], [1, 0.2]], { d: 0.003 }),
      counter([[0, 0.28], [0.06, 0.225], [0.14, 0.165], [0.22, 0.095], [0.275, 0.03], [0.295, 0.004]], { d: 0.003 }),
      upperBand('collar', [[0, 0.2], [0.1, 0.186], [0.2, 0.15], [0.29, 0.148], [0.325, 0.14]], 0, 0.325, { lift: 0.0034, d: 0.003 }),
      // Suede saddle behind the N
      sweep('saddle', [[0.348, 0.168], [0.42, 0.17], [0.5, 0.156], [0.57, 0.138]], [[0.365, 0.002], [0.45, 0.002], [0.55, 0.002], [0.63, 0.002]], { lift: 0.001, d: 0.0026, nu: 40, nv: 20, stitchN: 60 }),
      // Outlined N
      bar('logo', [0.39, 0.04], [0.412, 0.158], 0.038, { lift: 0.0072, stitch: false }),
      bar('logo', [0.415, 0.158], [0.505, 0.04], 0.042, { lift: 0.0072, stitch: false }),
      bar('logo', [0.505, 0.04], [0.527, 0.148], 0.038, { lift: 0.0072, stitch: false }),
      bar('stripe', [0.39, 0.045], [0.412, 0.153], 0.024, { lift: 0.0092, stitch: false }),
      bar('stripe', [0.415, 0.153], [0.505, 0.045], 0.027, { lift: 0.0092, stitch: false }),
      bar('stripe', [0.505, 0.045], [0.527, 0.143], 0.024, { lift: 0.0092, stitch: false }),
      heelTab(0.03, 0.3, { taper: 0.2, role: 'heel' }),
    ],
  },

  chuck: {
    width: [[0, 0.104], [0.15, 0.114], [0.35, 0.116], [0.62, 0.148], [0.8, 0.148], [0.92, 0.138], [1, 0.118]],
    height: [[0, 0.46], [0.12, 0.475], [0.22, 0.455], [0.32, 0.37], [0.42, 0.275], [0.55, 0.198], [0.68, 0.15], [0.8, 0.12], [0.9, 0.1], [1, 0.084]],
    round: [[0, 0.2], [0.25, 0.24], [0.45, 0.5], [1, 0.6]],
    heelRound: 0.08, toeRound: 0.22, heelExp: 0.12, toeExp: 0.7,
    toeSpring: 0.03, heelSpring: 0.004,
    ...opening([[0.025, 0.44], [0.1, 0.438], [0.18, 0.425], [0.235, 0.418], [0.255, 0.405]], 0.26, 0.7, 0.038),
    collarPad: 0.005, collarFront: -0.006, collarOut: 0.3,
    eyestay: { w: 0.032 },
    tongue: { wide: 0.03, rise: 0.035, back: 0.005, lift: 0.004, d: 0.005, rim: 0.004 },
    laces: { rows: 8, w: 0.016, d: 0.003, arch: 0.01, start: 0.015, end: 0.01, eyelets: 'metal', bow: { loop: 0.07, tail: 0.1, drop: 0.13 } },
    sole: {
      height: [[0, 0.092], [0.6, 0.088], [1, 0.088]],
      layers: VULC(0.011),
      lines: [{ grow: 0.0116, h: 0.86, r: 0.0015, role: 'accent' }],
    },
    stripeAnchor: [0.45, 0.12],
    materials: { base: 'canvas', heel: 'canvas', eyestay: 'canvas', tongue: 'canvas', collar: 'canvas', mid: 'gum', out: 'ribbed', toe: 'gum', bumper: 'ribbed', tab: 'canvas' },
    trims: [
      ({ decal }) => decal('patch', (g, w, h) => {
        g.fillStyle = '#f4efe3'
        g.beginPath(); g.arc(w / 2, h / 2, w * 0.47, 0, 7); g.fill()
        g.strokeStyle = '#1b1b1b'; g.lineWidth = 6
        g.beginPath(); g.arc(w / 2, h / 2, w * 0.36, 0, 7); g.stroke()
        g.fillStyle = '#1d3f8a'; g.beginPath()
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? w * 0.09 : w * 0.22, a = -PI / 2 + (i * PI) / 5
          g.lineTo(w / 2 + r * cos(a), h / 2 + r * sin(a))
        }
        g.fill()
        g.fillStyle = '#1b1b1b'; g.font = '700 22px Arial, sans-serif'; g.textAlign = 'center'
        g.fillText('ALL STAR', w / 2, h * 0.86)
      }, { t0: 0.06, t1: 0.2, y0: 0.27, y1: 0.4, sides: [-1], lift: 0.004, w: 256, h: 256 }),
      // Heel license plate
      ({ soleBadge }) => soleBadge('plate', label(['ALL STAR'], { bg: '#161616', color: '#f4efe3', size: 0.3 }), { h0: 0.28, h1: 0.78, half: 0.03, grow: 0.0128, bend: 0.0035 }),
      // Two vent eyelets on the arch
      ({ addInstanced, PO, N, thY, THREE }) => {
        const o = new THREE.Object3D(), mats = []
        for (const t of [0.5, 0.56]) {
          const th = thY(t, 0.034, -1), p = PO(t, th, 0.002), n = N(t, th)
          o.position.copy(p); o.lookAt(p.clone().add(n)); o.updateMatrix(); mats.push(...o.matrix.elements)
        }
        addInstanced(new THREE.TorusGeometry(0.0052, 0.0017, 8, 18), 'ring', mats)
      },
      // Double-row quarter seam, collar to sole
      ({ seams, PO, N, thY, H }) => {
        for (const dt of [0, 0.007]) {
          const path = []
          for (let i = 0; i <= 40; i++) {
            const k = i / 40, t = 0.315 + dt - 0.07 * k * k, y = lerp(0.006, 0.36, k)
            for (const side of [1]) if (y < H(t) * 0.98) path.push({ p: PO(t, thY(t, y, side), 0.0006), n: N(t, thY(t, y, side)) })
          }
          seams.push(path)
          seams.push(path.map(({ p, n }) => ({ p: p.clone().setZ(-p.z), n: n.clone().setZ(-n.z) })))
        }
      },
    ],
    panels: [
      // Rubber toe cap over ribbed bumper
      toeCap((th) => 0.822 - 0.062 * pow(abs(cos(th)), 1.5), { role: 'toe', stitch: false, lift: 0.0016, d: 0.003 }),
      mudguard([[0.74, 0.002], [0.8, 0.02], [0.9, 0.03], [1, 0.034]], { role: 'bumper', stitch: [], lift: 0.0036, d: 0.0026 }),
      counter([[0, 0.12], [0.04, 0.09], [0.08, 0.04], [0.1, 0.004]], { stitch: ['b'] }),
      heelTab(0.014, 0.52, { lift: 0.0026, d: 0.002 }),
    ],
  },

  vans: {
    width: [[0, 0.11], [0.15, 0.122], [0.38, 0.126], [0.62, 0.155], [0.8, 0.156], [0.92, 0.146], [1, 0.124]],
    height: [[0, 0.255], [0.15, 0.26], [0.3, 0.245], [0.42, 0.212], [0.55, 0.174], [0.68, 0.144], [0.8, 0.124], [0.9, 0.11], [1, 0.098]],
    round: [[0, 0.45], [0.5, 0.55], [1, 0.6]],
    heelRound: 0.075, toeRound: 0.2, heelExp: 0.3, toeExp: 0.55,
    toeSpring: 0.03, heelSpring: 0.004,
    ...opening([[0.03, 0.242], [0.12, 0.23], [0.22, 0.2], [0.3, 0.2], [0.333, 0.19]], 0.335, 0.7, 0.038),
    collarPad: 0.013, collarFront: -0.012, collarOut: 0.3,
    eyestay: { w: 0.045, maxAngle: 0.7 },
    tongue: { wide: 0.03, rise: 0.06, back: 0.012, lift: 0.006, d: 0.01, rim: 0.01, tag: [0.03, 0.022] },
    laces: { rows: 7, w: 0.016, d: 0.0035, arch: 0.012, start: 0.02, end: 0.01, eyelets: 'metal', bow: { loop: 0.075, tail: 0.1, drop: 0.11 } },
    sole: {
      height: [[0, 0.088], [0.6, 0.084], [1, 0.084]],
      layers: VULC(0.011),
      lines: [{ grow: 0.0118, h: 0.84, r: 0.0013, role: 'accent' }, { grow: 0.0118, h: 0.2, r: 0.001 }],
    },
    stripeAnchor: [0.4, 0.11],
    materials: { base: 'canvas', toe: 'suede', mudguard: 'suede', heel: 'suede', eyestay: 'suede', collar: 'suede', mid: 'rubber', out: 'ribbed', tongue: 'canvas' },
    maps: { tag: tagMap(label(['VANS'], { bg: '#c8102e', color: '#ffffff', size: 0.42 })) },
    trims: [
      ({ soleBadge }) => soleBadge('otw', label(['VANS', 'OFF THE WALL'], { bg: '#c8102e', color: '#ffffff', size: 0.27 }), { h0: 0.3, h1: 0.78, half: 0.026, grow: 0.0128, bend: 0.003 }),
    ],
    panels: [
      // Suede vamp ahead of the eyestay
      mudguard([[0.555, 0.002], [0.6, 0.045], [0.64, 0.09], [0.675, 0.14], [0.705, 0.3], [1, 0.3]], { role: 'toe', d: 0.0028 }),
      counter([[0, 0.27], [0.06, 0.2], [0.13, 0.13], [0.19, 0.06], [0.225, 0.005]], { d: 0.0028 }),
      // Sidestripe from heel, dipping to sole
      sweep('stripe',
        [[0.185, 0.11], [0.28, 0.119], [0.38, 0.115], [0.47, 0.097], [0.55, 0.068], [0.61, 0.038], [0.652, 0.012]],
        [[0.185, 0.084], [0.28, 0.092], [0.37, 0.088], [0.45, 0.072], [0.52, 0.047], [0.58, 0.02], [0.62, 0.004]], { lift: 0.003, d: 0.002 }),
    ],
  },

  mexico: {
    width: [[0, 0.1], [0.15, 0.108], [0.4, 0.11], [0.65, 0.134], [0.8, 0.133], [0.92, 0.118], [1, 0.094]],
    height: [[0, 0.225], [0.15, 0.228], [0.3, 0.212], [0.42, 0.185], [0.55, 0.15], [0.68, 0.12], [0.8, 0.097], [0.9, 0.081], [1, 0.066]],
    round: [[0, 0.5], [0.5, 0.6], [1, 0.68]],
    heelRound: 0.07, toeRound: 0.25, heelExp: 0.3, toeExp: 1.05,
    toeSpring: 0.03, heelSpring: 0.004, arch: 0.08,
    ...opening([[0.03, 0.206], [0.12, 0.19], [0.22, 0.165], [0.3, 0.168], [0.33, 0.16]], 0.335, 0.7, 0.034),
    collarPad: 0.006, collarFront: -0.012,
    eyestay: { w: 0.03 },
    tongue: { wide: 0.024, rise: 0.05, back: 0.02, lift: 0.004, d: 0.005, rim: 0.004, tag: [0.026, 0.02] },
    laces: { rows: 7, w: 0.014, d: 0.0028, arch: 0.009, start: 0.02, end: 0.008, bow: { loop: 0.065, tail: 0.09, drop: 0.1 } },
    sole: { height: [[0, 0.046], [0.6, 0.038], [1, 0.036]], layers: FLAT(0.008) },
    stripeAnchor: [0.47, 0.11],
    materials: { toe: 'suede', out: 'rubber' },
    trims: [
      ({ backDecal }) => backDecal('cross', (g, w, h) => {
        g.strokeStyle = '#e9b414'; g.lineWidth = 5
        for (let y = 18; y < h; y += 30) {
          g.beginPath(); g.moveTo(w * 0.3, y - 8); g.lineTo(w * 0.7, y + 8); g.moveTo(w * 0.7, y - 8); g.lineTo(w * 0.3, y + 8); g.stroke()
        }
      }, { y0: 0.06, y1: 0.2, half: 0.016, lift: 0.0052, w: 128, h: 256 }),
    ],
    panels: [
      // Suede toe reinforcement running back along the sides
      mudguard([[0.56, 0.004], [0.64, 0.03], [0.76, 0.045], [0.88, 0.06], [0.95, 0.09], [1, 0.2]], { role: 'toe', d: 0.0026 }),
      counter([[0, 0.23], [0.05, 0.17], [0.1, 0.11], [0.15, 0.05], [0.18, 0.004]]),
      // Tiger stripes: long pair, crossing pair
      ribbon('stripe', [[0.05, 0.128], [0.16, 0.122], [0.28, 0.104], [0.4, 0.076], [0.5, 0.044], [0.575, 0.014]], [[0.05, 0.015], [0.575, 0.015]], 0.05, 0.575, { stitch: false, d: 0.0016 }),
      ribbon('stripe', [[0.05, 0.096], [0.16, 0.09], [0.27, 0.073], [0.38, 0.048], [0.46, 0.024], [0.505, 0.008]], [[0.05, 0.015], [0.505, 0.015]], 0.05, 0.505, { stitch: false, d: 0.0016 }),
      bar('stripe', [0.3, 0.006], [0.455, 0.15], 0.017, { stitch: false, lift: 0.0034, d: 0.0016 }),
      bar('stripe', [0.345, 0.006], [0.5, 0.142], 0.017, { stitch: false, lift: 0.0034, d: 0.0016 }),
      heelTab(0.018, 0.2, { taper: 0.1 }),
    ],
  },
}
