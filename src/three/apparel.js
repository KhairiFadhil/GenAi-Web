import * as THREE from 'three'
import { knots } from './shoe.js'
import { decalTexture, maps } from './textures.js'

// Procedural apparel on an invisible form (ghost mannequin).
// y up, front +z, shoe-length units

const { PI, sin, cos, abs, pow, max, min, sign } = Math
const TAU = PI * 2
const clamp = (v, a, b) => min(b, max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

// Monotone cubic per column of [x, ...values] rows
function table(rows) {
  const cols = rows[0].slice(1).map((_, j) => knots(rows.map((r) => [r[0], r[j + 1]])))
  return (x) => cols.map((f) => f(x))
}

// Smooth pseudo-random folds
// Folds around a ring; whole-number k, no seam
const folds = (ang, y, seed, [k1, k2, k3]) =>
  sin(ang * k1 + seed) * 0.5 + sin(ang * k2 + y * 1.3 + seed * 2.1) * 0.3 + sin(ang * k3 - y * 2.2 + seed * 0.7) * 0.2

// Parametric surface, numeric normals
function surface(fn, nu, nv, { closed = false, flip = false, uvScale = [1, 1] } = {}) {
  const pos = [], nor = [], uv = [], idx = [], e = 1e-4
  const p = V(), du = V(), dv = V(), n = V()
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv
    p.copy(fn(u, v))
    const u0 = closed ? u - e : max(0, u - e), u1 = closed ? u + e : min(1, u + e)
    const v0 = max(0, v - e), v1 = min(1, v + e)
    du.copy(fn(u1, v)).sub(fn(u0, v))
    dv.copy(fn(u, v1)).sub(fn(u, v0))
    n.crossVectors(du, dv).normalize()
    if (flip) n.negate()
    pos.push(p.x, p.y, p.z)
    nor.push(n.x, n.y, n.z)
    uv.push(u * uvScale[0], v * uvScale[1])
  }
  const cols = nv + 1
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * cols + j, b = a + cols
    flip ? idx.push(a, a + 1, b, b, a + 1, b + 1) : idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// Superellipse ring point, boxy like fabric
const SQ = 2.6
const ring = (a, b, t) => {
  const c = cos(t), s = sin(t)
  return [a * sign(c) * pow(abs(c), 2 / SQ), b * sign(s) * pow(abs(s), 2 / SQ)]
}

// Parallel-transport frames along a curve
function frames(curve, n) {
  const T = [], N = [], B = []
  let prev = V(0, 0, 1)
  for (let i = 0; i <= n; i++) {
    const t = curve.getTangentAt(i / n).normalize()
    const nn = prev.clone().sub(t.clone().multiplyScalar(prev.dot(t))).normalize()
    T.push(t); N.push(nn); B.push(t.clone().cross(nn))
    prev = nn
  }
  return { T, N, B }
}

// Tube along a curve
function tube(curve, r, nu, nv, opts = {}) {
  const F = frames(curve, nv), pts = curve.getSpacedPoints(nv)
  const at = (u, v) => {
    const k = v * nv, i = min(nv - 1, Math.floor(k)), f = k - i
    const c = pts[i].clone().lerp(pts[i + 1], f)
    const N = F.N[i].clone().lerp(F.N[i + 1], f).normalize(), B = F.B[i].clone().lerp(F.B[i + 1], f).normalize()
    const ang = u * TAU, rr = r(v, ang)
    return c.add(N.multiplyScalar(cos(ang) * rr * (opts.squash ?? 1))).add(B.multiplyScalar(sin(ang) * rr))
  }
  return surface(at, nu, nv, { closed: true, ...opts })
}

// Garment definitions. Body rows: [v, y, half-width, half-depth]
const GARMENTS = {
  hoodie: {
    lift: 0.05,
    body: [
      [0, 0.1, 0.236, 0.13], [0.06, 0.13, 0.252, 0.142], [0.35, 0.34, 0.258, 0.146], [0.68, 0.545, 0.26, 0.143],
      [0.8, 0.59, 0.25, 0.136], [0.9, 0.628, 0.195, 0.116], [0.97, 0.652, 0.1, 0.07], [0.985, 0.6585, 0.06, 0.044], [1, 0.661, 0.0005, 0.0005],
    ],
    hem: { y0: 0.02, y1: 0.105, a: 0.228, b: 0.124 },
    sleeve: {
      path: [[0.1, 0.47, 0], [0.21, 0.515, 0.004], [0.3, 0.44, 0.014], [0.36, 0.29, 0.032], [0.392, 0.14, 0.05], [0.4, 0.07, 0.056]],
      r: [[0, 0.084], [0.25, 0.086], [0.55, 0.074], [0.85, 0.066], [1, 0.062]],
      cuff: 0.075, bunch: [0.6, 0.92], seam: 0.264,
    },
    hood: { c: [0, 0.765, -0.075], r: [0.14, 0.152, 0.158], tilt: 0.22, open: 0.9, flare: [0.32, 0.06] },
    pocket: { y0: 0.135, y1: 0.33, w0: 0.168, w1: 0.122, slant: 0.06 },
    print: { y: 0.435, w: 0.2, h: 0.05 },
    fold: 0.009, stitch: [0.016], shoulder: [0.82, 0.93],
  },
  tee: {
    lift: 0.08,
    body: [
      [0, 0.02, 0.222, 0.112], [0.08, 0.07, 0.225, 0.116], [0.5, 0.36, 0.226, 0.12], [0.78, 0.53, 0.228, 0.118],
      [0.87, 0.57, 0.216, 0.11], [0.95, 0.604, 0.16, 0.092], [1, 0.622, 0.082, 0.072],
    ],
    sleeve: {
      path: [[0.09, 0.49, 0], [0.19, 0.517, 0.003], [0.28, 0.47, 0.008], [0.34, 0.405, 0.014]],
      r: [[0, 0.074], [0.4, 0.076], [1, 0.07]],
      hem: 0.022, seam: 0.226,
    },
    collar: { y: 0.619, a: 0.088, b: 0.077, r: 0.011 },
    print: { y: 0.45, w: 0.17, h: 0.06 },
    fold: 0.008, stitch: [0.022, 0.036], shoulder: [0.86, 0.985],
  },
}
export const APPAREL = Object.keys(GARMENTS)
export const isApparel = (spec) => !!spec && typeof spec === 'object' && spec.model in GARMENTS

function build(key) {
  const G = GARMENTS[key], parts = [], anchors = {}
  const add = (geometry, role, extra = {}) => parts.push({ geometry, role, ...extra })
  const at = (p, n) => ({ position: p.toArray().map((x) => +x.toFixed(4)), normal: n.toArray().map((x) => +x.toFixed(3)) })
  const body = table(G.body)
  const vNeck = G.body[G.body.length - 1][0]

  // Torso, folds strongest near hem
  const torso = (u, v) => {
    const [y, a, b] = body(v), t = u * TAU
    const [x, z] = ring(a, b, t)
    // Flat front under pocket and print
    const drape = folds(t, y * 6, 1.3, [8, 15, 26]) * (1 - smooth(0.1, 0.55, v)) * (0.4 + 0.6 * abs(cos(t))) * (1 - smooth(0.35, 0.75, sin(t)))
    const pull = sin(t * 9 + y * 22) * smooth(0.55, 0.78, v) * (1 - smooth(0.82, 0.92, v)) * pow(abs(cos(t)), 6) * 0.5
    const d = G.fold * (drape + pull)
    const k = 1 + d / max(0.05, Math.hypot(x, z))
    return V(x * k, y, z * k)
  }
  const torsoGeo = surface(torso, 160, 72, { closed: true, flip: true, uvScale: [16, 7] })
  add(torsoGeo, 'body', { lining: true })
  // Torso point pushed just off the cloth
  const off = (u, v) => { const p = torso(u, v), k = 1 + 0.0016 / max(0.05, Math.hypot(p.x, p.z)); return V(p.x * k, p.y + 0.0006, p.z * k) }
  // Hem stitching follows the folds
  for (const v of G.stitch ?? []) {
    const ring = new THREE.CatmullRomCurve3(Array.from({ length: 120 }, (_, i) => off(i / 120, v)), true)
    add(new THREE.TubeGeometry(ring, 360, 0.001, 5, true), 'thread')
  }
  // Shoulder seams from neck to sleeve
  if (G.shoulder) for (const u of [0, 0.5]) {
    const line = new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => off(u, lerp(G.shoulder[0], G.shoulder[1], i / 15))))
    add(new THREE.TubeGeometry(line, 40, 0.0011, 5), 'thread')
  }
  // Stitch ring around a sleeve
  const loop = (c, dir, rad) => add(new THREE.TorusGeometry(rad, 0.0012, 5, 64).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir)).translate(c.x, c.y, c.z), 'thread')

  // Front surface point and normal
  const front = (x, y) => {
    let lo = 0, hi = 1
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; body(m)[0] < y ? (lo = m) : (hi = m) }
    const [, a, b] = body(lo)
    const xx = clamp(x / a, -0.999, 0.999)
    const z = b * pow(1 - pow(abs(xx), SQ), 1 / SQ)
    const e = 0.002, zx = b * pow(1 - pow(min(0.999, abs((x + e) / a)), SQ), 1 / SQ)
    const [, a2, b2] = body(min(1, lo + 0.01)), [y2] = body(min(1, lo + 0.01))
    const zy = b2 * pow(1 - pow(min(0.999, abs(x / a2)), SQ), 1 / SQ)
    const n = V(-(zx - z) / e, -(zy - z) / max(1e-4, y2 - y), 1).normalize()
    return { p: V(x, y, z), n }
  }

  // Hem rib band
  if (G.hem) {
    const { y0, y1, a, b } = G.hem
    add(surface((u, v) => {
      const t = u * TAU, [x, z] = ring(a * (1 - 0.02 * v), b * (1 - 0.02 * v), t)
      return V(x, lerp(y0, y1, v), z)
    }, 160, 6, { closed: true, flip: true, uvScale: [90, 1] }), 'rib', { lining: true })
    anchors.hem = at(V(0.12, lerp(y0, y1, 0.5), b * 0.98), V(0.25, -0.1, 1).normalize())
  } else {
    anchors.hem = at(front(0.1, 0.06).p, V(0.2, -0.15, 1).normalize())
  }

  // Sleeves, mirrored
  const S = G.sleeve
  const sr = table(S.r)
  for (const side of [1, -1]) {
    const curve = new THREE.CatmullRomCurve3(S.path.map(([x, y, z]) => V(x * side, y, z)), false, 'centripetal')
    const r = (s, ang) => {
      let rr = sr(s)[0]
      if (S.bunch) {
        const m = smooth(S.bunch[0], S.bunch[0] + 0.1, s) * (1 - smooth(S.bunch[1] - 0.05, S.bunch[1], s))
        rr *= 1 + 0.028 * m * (sin(s * 52 + 2.4 * sin(ang + side)) + 0.6 * sin(s * 83 - 1.7 * cos(ang * 2)))
      }
      return rr * (1 + 0.03 * folds(ang, s * 7, side, [3, 6, 11]) * smooth(0.15, 0.4, s))
    }
    add(tube(curve, r, 48, 56, { uvScale: [6, 8] }), 'body', { lining: true })
    const end = curve.getPointAt(1), tEnd = curve.getTangentAt(1)
    if (S.seam) {
      // Armhole seam at the body
      let lo = 0, hi = 1
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; curve.getPointAt(m).x * side < S.seam ? (lo = m) : (hi = m) }
      loop(curve.getPointAt(lo), curve.getTangentAt(lo), sr(lo)[0] * 1.022)
    }
    if (S.cuff) {
      // Ribbed cuff with dark opening
      const c0 = end.clone().sub(tEnd.clone().multiplyScalar(0.012))
      const cuffCurve = new THREE.LineCurve3(c0, c0.clone().add(tEnd.clone().multiplyScalar(S.cuff)))
      const rEnd = sr(1)[0]
      add(tube(cuffCurve, (s) => rEnd * lerp(0.86, 0.8, s), 40, 6, { uvScale: [40, 1] }), 'rib')
      const cap = new THREE.CircleGeometry(rEnd * 0.78, 24)
      cap.lookAt(tEnd)
      cap.translate(...cuffCurve.v2.clone().sub(tEnd.clone().multiplyScalar(0.004)).toArray())
      add(cap, 'hole')
      loop(c0.clone().add(tEnd.clone().multiplyScalar(0.01)), tEnd, rEnd * 1.02)
      if (side > 0) anchors.cuff = at(cuffCurve.getPoint(0.5).add(V(0, 0, rEnd * 0.8)), V(0.3, 0, 1).normalize())
    } else if (S.hem) {
      // Folded hem at the open sleeve end
      const c0 = end.clone().sub(tEnd.clone().multiplyScalar(S.hem))
      const hemCurve = new THREE.LineCurve3(c0, end.clone().add(tEnd.clone().multiplyScalar(0.002)))
      const rEnd = sr(1)[0]
      add(tube(hemCurve, () => rEnd * 1.04, 40, 2, { uvScale: [6, 1] }), 'body', { lining: true })
      loop(c0.clone().add(tEnd.clone().multiplyScalar(0.003)), tEnd, rEnd * 1.045)
      if (side > 0) anchors.sleeve = at(hemCurve.getPoint(0.5).add(V(0, -0.01, rEnd)), V(0.4, -0.2, 1).normalize())
    }
    if (side > 0) anchors.shoulder = at(curve.getPointAt(0.22).add(V(0.01, 0.075, 0.03)), V(0.2, 1, 0.5).normalize())
  }

  // Hood up, opening forward
  if (G.hood) {
    const { c, r, tilt, open, flare } = G.hood
    const C = V(...c), f = V(0, sin(tilt), cos(tilt)), up = V(0, cos(tilt), -sin(tilt)), right = V(1, 0, 0)
    const shell = (al, be, k = 1) => {
      const sa = sin(al) * k, low = max(0, -sin(be)) ** 1.5
      return C.clone()
        .add(right.clone().multiplyScalar(r[0] * sa * cos(be) * (1 + flare[0] * low)))
        .add(up.clone().multiplyScalar(r[1] * sa * sin(be) * (sin(be) > 0 ? 1.06 : 1) - flare[1] * low * sa))
        .add(f.clone().multiplyScalar(r[2] * cos(al) * k))
    }
    // Hood peak and centre seam
    const hood = (u, v) => {
      const be = u * TAU, al = lerp(open, PI * 0.9995, v)
      const p = shell(al, be)
      const seam = 1 - 0.035 * pow(abs(cos(be)), 8) * smooth(0.3, 0.9, v)
      return C.clone().add(p.sub(C).multiplyScalar(seam))
    }
    add(surface(hood, 96, 48, { closed: true, uvScale: [10, 5] }), 'body', { lining: true })
    // Rolled edge around the face opening
    const rim = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => shell(open, (i / 48) * TAU, 1.012)), true)
    add(new THREE.TubeGeometry(rim, 160, 0.011, 10, true), 'body')
    // Drawcords from eyelets at the lower front
    const eye = (s) => shell(open, -PI / 2 + s * 0.42, 1.01)
    for (const s of [1, -1]) {
      const e = eye(s), x0 = e.x + s * 0.004
      const hang = [0.63, 0.59, 0.55, 0.515].map((y, i) => {
        const fp = front(x0 + s * i * 0.004, y)
        return fp.p.add(fp.n.multiplyScalar(0.014))
      })
      const cord = new THREE.CatmullRomCurve3([e.clone().add(V(0, 0, 0.006)), e.clone().add(V(s * 0.002, -0.03, 0.02)), ...hang])
      add(new THREE.TubeGeometry(cord, 48, 0.0055, 8), 'cord')
      const tip = cord.getPointAt(1), dir = cord.getTangentAt(1)
      const g =new THREE.CylinderGeometry(0.0062, 0.0058, 0.03, 10).applyMatrix4(new THREE.Matrix4().lookAt(V(), dir, V(0, 0, 1)).multiply(new THREE.Matrix4().makeRotationX(PI / 2)))
      g.translate(...tip.clone().add(dir.clone().multiplyScalar(0.014)).toArray())
      add(g, 'aglet')
      add(new THREE.CircleGeometry(0.009, 16).applyMatrix4(new THREE.Matrix4().lookAt(V(), f.clone().negate(), V(0, 1, 0))).translate(...shell(open, -PI / 2 + s * 0.42, 1.022).toArray()), 'eyelet')
      if (s > 0) anchors.cord = at(cord.getPointAt(0.7), V(0.2, 0, 1).normalize())
    }
    anchors.hood = at(shell(open + 0.5, PI * 0.25, 1.02), V(0.5, 0.6, 0.6).normalize())
  }

  // Crew collar
  if (G.collar) {
    const { y, a, b, r } = G.collar
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 64 }, (_, i) => { const [x, z] = ring(a, b, (i / 64) * TAU); return V(x, y, z) }), true)
    add(new THREE.TubeGeometry(path, 160, r, 10, true), 'rib')
    anchors.collar = at(V(0, y + 0.004, b + r), V(0, 0.5, 1).normalize())
  }

  // Patch hugging the front surface
  const patch = (x0, x1, y0, y1, offset, nu, nv, shape) => surface((s, t) => {
    const y = lerp(y0, y1, t), [xa, xb] = shape ? shape(t) : [x0, x1]
    const x = lerp(xa, xb, s), fp = front(x, y)
    return fp.p.add(fp.n.multiplyScalar(offset(s, t)))
  }, nu, nv, { uvScale: [1, 1] })

  // Kangaroo pocket: puffed, slanted side openings
  if (G.pocket) {
    const { y0, y1, w0, w1, slant } = G.pocket
    const shape = (t) => { const w = lerp(w0, w1, t) + (t > 0.25 ? -slant * smooth(0.25, 1, t) : 0); return [-w, w] }
    const puff = (s, t) => 0.0025 + 0.006 * sin(PI * s) * sin(PI * clamp(t * 1.15, 0, 1))
    add(patch(0, 0, y0, y1, puff, 64, 32, shape), 'body')
    // Stitch line along the pocket top
    const top = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
      const x = lerp(-w1 + slant, w1 - slant, i / 11), fp = front(x, y1 - 0.008)
      return fp.p.add(fp.n.multiplyScalar(0.0042))
    }))
    add(new THREE.TubeGeometry(top, 40, 0.0011, 5), 'thread')
    // Dark slits for the hand openings
    for (const s of [1, -1]) {
      const slit = new THREE.CatmullRomCurve3(Array.from({ length: 10 }, (_, i) => {
        const t = lerp(0.3, 0.98, i / 9), w = lerp(w0, w1, t) - slant * smooth(0.25, 1, t), fp = front(s * w, lerp(y0, y1, t))
        return fp.p.add(fp.n.multiplyScalar(0.0045))
      }))
      add(new THREE.TubeGeometry(slit, 30, 0.0028, 6), 'hole')
    }
    anchors.pocket = at(front(0.06, lerp(y0, y1, 0.5)).p.add(V(0, 0, 0.008)), V(0.15, 0, 1).normalize())
  }

  // Chest print patch
  if (G.print) {
    const { y, w, h } = G.print
    add(patch(-w / 2, w / 2, y - h / 2, y + h / 2, () => 0.0018, 24, 6), 'print', { decal: true })
    anchors.print = at(front(0, y).p.add(V(0, 0, 0.004)), V(0, 0.1, 1).normalize())
  }

  // Ground the lowest point at `lift`
  for (const p of parts) p.geometry.translate(0, G.lift, 0)
  for (const k in anchors) anchors[k].position[1] = +(anchors[k].position[1] + G.lift).toFixed(4)
  return { parts, anchors }
}

const geometryCache = new Map()
const geometry = (model) => {
  if (!geometryCache.has(model)) geometryCache.set(model, build(model))
  return geometryCache.get(model)
}

// Largest font size that fits
function fit(g, text, maxW, maxH, weight, family, spacing = 0) {
  g.letterSpacing = `${spacing}px`
  g.font = `${weight} ${maxH}px ${family}`
  const k = min(1, maxW / g.measureText(text).width)
  g.font = `${weight} ${maxH * k}px ${family}`
  g.letterSpacing = `${spacing * k}px`
}

// Chest type drawn in canvas
const PRINTS = {
  hoodie: (g, w, h, ink) => {
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    fit(g, 'ESSENTIALS', w * 0.86, h * 0.56, '800', '"Archivo Variable", "Arial Black", sans-serif', h * 0.08)
    g.fillText('ESSENTIALS', w / 2, h / 2)
  },
  tee: (g, w, h, ink) => {
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    fit(g, 'Stüssy', w * 0.7, h * 0.72, 'italic 700', '"Host Grotesk Variable", Georgia, serif')
    g.fillText('Stüssy', w / 2, h * 0.52)
  },
}

const FABRIC = {
  hoodie: { roughness: 0.96, sheen: 1, sheenRoughness: 0.55, map: 'knit', scale: 0.55, repeat: 3 },
  tee: { roughness: 0.9, sheen: 0.7, sheenRoughness: 0.6, map: 'knit', scale: 0.35, repeat: 5 },
}

const materialCache = new Map()
function materials(spec) {
  const key = spec.model + JSON.stringify(spec.colors)
  if (materialCache.has(key)) return materialCache.get(key)
  const c = spec.colors, m = maps(), F = FABRIC[spec.model]
  const tint = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k)
  const lum = (hex) => { const q = new THREE.Color(hex); return 0.2126 * q.r + 0.7152 * q.g + 0.0722 * q.b }
  const nm = (tex, rep, s) => { const t = tex.clone(); t.repeat.set(rep, rep); t.needsUpdate = true; return { normalMap: t, normalScale: new THREE.Vector2(s, s) } }
  const body = c.body ?? '#888888'
  const print = decalTexture((g, w, h) => PRINTS[spec.model](g, w, h, c.print ?? '#ffffff'), 1024, 256)
  const out = {
    body: new THREE.MeshPhysicalMaterial({ color: body, roughness: F.roughness, sheen: F.sheen, sheenRoughness: F.sheenRoughness, sheenColor: tint(body, 0.35), ...nm(m[F.map], F.repeat, F.scale) }),
    lining: new THREE.MeshStandardMaterial({ color: new THREE.Color(c.lining ?? body).multiplyScalar(0.42), roughness: 1, side: THREE.BackSide }),
    rib: new THREE.MeshPhysicalMaterial({ color: c.rib ?? body, roughness: 0.95, sheen: 0.8, sheenRoughness: 0.6, sheenColor: tint(c.rib ?? body, 0.3), ...nm(m.ribs, 1, 1.4) }),
    cord: new THREE.MeshPhysicalMaterial({ color: c.cord ?? body, roughness: 0.8, sheen: 0.6, sheenColor: tint(c.cord ?? body, 0.4), ...nm(m.canvas, 2, 0.5) }),
    aglet: new THREE.MeshStandardMaterial({ color: c.aglet ?? c.cord ?? body, roughness: 0.35, metalness: 0.2 }),
    eyelet: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.6 }),
    thread: new THREE.MeshStandardMaterial({ color: lum(body) < 0.2 ? tint(body, 0.16) : new THREE.Color(body).multiplyScalar(0.78), roughness: 0.9 }),
    hole: new THREE.MeshBasicMaterial({ color: '#0c0c0c' }),
    print: new THREE.MeshPhysicalMaterial({ map: print, transparent: true, alphaTest: 0.05, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }),
  }
  out.rib.normalMap.repeat.set(1, 1)
  materialCache.set(key, out)
  return out
}

// spec: products.json model3D
export function createGarment(spec) {
  const { parts } = geometry(spec.model)
  const mats = materials(spec)
  const group = new THREE.Group()
  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geometry, mats[p.role])
    mesh.castShadow = p.role !== 'print' && p.role !== 'hole'
    mesh.receiveShadow = true
    if (p.decal) mesh.renderOrder = 2
    group.add(mesh)
    if (p.lining) group.add(new THREE.Mesh(p.geometry, mats.lining))
  }
  return group
}

export const garmentAnchors = (spec) => geometry(spec.model).anchors
