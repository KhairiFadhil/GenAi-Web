import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { BakeShadows, OrbitControls, useGLTF, useProgress } from '@react-three/drei'
import { Box3, MathUtils, Spherical, Vector3 } from 'three'
import { framing, modelAnchors } from '../three/model.js'
import { PinLayer, Pins, ProceduralModel, Studio, StudioEffects } from './SceneKit.jsx'
import { Rotate } from './Icons.jsx'
import { morphName } from './ProductImage.jsx'

const MIN = 0.45, MAX = 4
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = window.matchMedia('(pointer: coarse)').matches
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

// Any GLB, scaled to the procedural shoe's footprint
function GltfModel({ url }) {
  const { scene } = useGLTF(url)
  const model = useMemo(() => {
    const s = scene.clone()
    const box = new Box3().setFromObject(s), size = box.getSize(new Vector3())
    if (size.z > size.x) s.rotation.y = Math.PI / 2
    s.scale.setScalar(1.04 / Math.max(size.x, size.z))
    box.setFromObject(s)
    const c = box.getCenter(new Vector3())
    s.position.set(-c.x, -box.min.y, -c.z)
    s.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
    return s
  }, [scene])
  return <primitive object={model} />
}

// Orbit controls plus spherical camera flights
function Rig({ api, autoRotate, onUserStart, target }) {
  const controls = useRef()
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const flight = useRef(null)

  useEffect(() => {
    const sph = (pos, at) => new Spherical().setFromVector3(new Vector3().subVectors(pos, at))
    api.current = {
      fly(position, to = target) {
        const c = controls.current
        const end = { target: new Vector3(...to), s: sph(new Vector3(...position), new Vector3(...to)) }
        const from = { target: c.target.clone(), s: sph(camera.position, c.target) }
        end.s.radius = MathUtils.clamp(end.s.radius, MIN, MAX)
        let dTheta = end.s.theta - from.s.theta
        dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta))
        flight.current = { from, end, dTheta, t: reducedMotion() ? 1 : 0 }
        invalidate()
      },
      zoom(f) {
        const c = controls.current
        const offset = camera.position.clone().sub(c.target).multiplyScalar(f)
        this.fly(c.target.clone().add(offset).toArray(), c.target.toArray())
      },
    }
  }, [api, camera, invalidate, target])

  // Auto-rotate only advances inside a frame
  useEffect(() => { if (autoRotate) invalidate() }, [autoRotate, invalidate])

  useFrame((state, dt) => {
    if (autoRotate) state.invalidate()
    const f = flight.current, c = controls.current
    if (!f || !c) return
    f.t = Math.min(1, f.t + dt / 0.9)
    const k = ease(f.t)
    c.target.lerpVectors(f.from.target, f.end.target, k)
    const s = new Spherical(
      MathUtils.lerp(f.from.s.radius, f.end.s.radius, k),
      MathUtils.lerp(f.from.s.phi, f.end.s.phi, k),
      f.from.s.theta + f.dTheta * k
    )
    camera.position.setFromSpherical(s).add(c.target)
    c.update()
    if (f.t === 1) flight.current = null
  })

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={target}
      enableDamping
      enablePan={false}
      minDistance={MIN}
      maxDistance={MAX}
      maxPolarAngle={Math.PI * 0.53}
      autoRotate={autoRotate}
      autoRotateSpeed={0.7}
      onStart={() => { flight.current = null; onUserStart() }}
    />
  )
}

// Fires after the model's second frame
function Ready({ onReady }) {
  const frames = useRef(0)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => invalidate(), [invalidate])
  useFrame(() => {
    if (frames.current > 2) return
    if (++frames.current === 2) onReady()
    else invalidate()
  })
  return null
}

function GltfProgress() {
  const { active, progress } = useProgress()
  if (!active) return null
  return (
    <div className="viewer-loading" role="status">
      <span className="label">Loading 3D model · {progress.toFixed(0)}%</span>
      <span className="bar"><span style={{ width: `${progress}%` }} /></span>
    </div>
  )
}

// Photo until the model draws
function ViewerPoster({ product: p, hidden = false }) {
  const src = p.images?.[0]
  if (!src) return null
  return <img className={`viewer-poster ${hidden ? 'out' : ''}`} src={src} alt="" aria-hidden="true" decoding="async" />
}

export default function ProductViewer({ product: p }) {
  const procedural = typeof p.model3D === 'object'
  const F = framing(procedural ? p.model3D : null)
  const [home] = Object.keys(F.views)
  const pins = useMemo(() => {
    const anchors = procedural ? modelAnchors(p.model3D) : {}
    return p.hotspots.map((h) => (h.at ? anchors[h.at] : h.position ? { position: h.position } : null) ?? null)
  }, [p, procedural])
  const pinEls = useRef([])
  const api = useRef(null)
  const [active, setActive] = useState(null)
  const [spin, setSpin] = useState(!reducedMotion())
  const [touched, setTouched] = useState(false)
  const [view, setView] = useState(home)
  const [ready, setReady] = useState(false)

  const stop = () => { setSpin(false); setTouched(true) }
  const goView = (name) => { stop(); setView(name); setActive(null); api.current?.fly(F.views[name], F.target) }
  const focus = (i) => {
    stop()
    if (i === active || i === null) {
      setActive(null)
      setView(home)
      api.current?.fly(F.views[home], F.target)
      return
    }
    setView(null)
    setActive(i)
    if (!pins[i]) return
    const { position, normal = [0.4, 0.6, 0.7] } = pins[i]
    // Lean toward the front so every detail keeps context
    const dir = new Vector3(...normal).normalize().add(new Vector3(0, 0.35, 0.9)).normalize()
    const cam = new Vector3(...position).add(dir.multiplyScalar(1.25))
    api.current?.fly(cam.toArray(), position)
  }

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && active !== null && focus(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const hotspot = active !== null ? p.hotspots[active] : null

  return (
    <div className="viewer-wrap">
      <div className={`viewer ${ready ? 'is-ready' : ''}`} style={p.id === 'preview' ? undefined : { viewTransitionName: morphName(p.id) }}>
        <Canvas
          shadows="percentage"
          frameloop="demand"
          dpr={[1, 1.5]}
          camera={{ position: F.views[home], fov: 30, near: 0.01, far: 50 }}
          role="img"
          aria-label={`Interactive 3D model of ${p.name}`}
        >
          <Studio contact={F.contact} />
          <Suspense fallback={null}>
            {procedural ? <ProceduralModel spec={p.model3D} /> : <GltfModel url={p.model3D} />}
            {/* Model and lights never move, only the camera: draw the shadow map once */}
            <BakeShadows />
            <Ready onReady={() => setReady(true)} />
          </Suspense>
          <Rig api={api} autoRotate={spin && ready} onUserStart={stop} target={F.target} />
          <PinLayer pins={pins} nodes={pinEls} />
          <StudioEffects quality={window.innerWidth < 720 ? 'Low' : 'Medium'} />
        </Canvas>
        <ViewerPoster product={p} hidden={ready} />

        <Pins>
          {pins.map((_, i) => (
            <button
              key={i}
              ref={(el) => (pinEls.current[i] = el)}
              className={`pin ${active === i ? 'on' : ''}`}
              onClick={() => focus(i)}
              aria-label={`Hotspot: ${p.hotspots[i].label}`}
              aria-pressed={active === i}
              tabIndex={-1}
            >
              {i + 1}
            </button>
          ))}
        </Pins>

        {!touched && ready && <p className="viewer-hint">{coarse ? 'Drag to rotate · Pinch to zoom' : 'Drag to rotate · Scroll to zoom'}</p>}
        {!procedural && <GltfProgress />}

        <div className="viewer-toolbar">
          <div className="seg" role="group" aria-label="Camera angle">
            {Object.keys(F.views).map((name) => (
              <button key={name} aria-pressed={view === name} onClick={() => goView(name)}>{name}</button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Viewer controls">
            <button className="zoom" onClick={() => (stop(), api.current?.zoom(0.75))} aria-label="Zoom in">+</button>
            <button className="zoom" onClick={() => (stop(), api.current?.zoom(1.33))} aria-label="Zoom out">−</button>
            <button className="icon" onClick={() => setSpin((s) => !s)} aria-pressed={spin} aria-label="Auto-rotate" title="Auto-rotate"><Rotate /></button>
          </div>
        </div>
      </div>

      {hotspot && (
        <div className="hotspot-info" role="status" key={active}>
          <div className="label">Detail {active + 1} of {p.hotspots.length}</div>
          <strong>{hotspot.label}</strong>
          {hotspot.description && <p>{hotspot.description}</p>}
          <div className="row">
            <button className="link" onClick={() => focus((active + 1) % pins.length)}>Next detail</button>
            <button className="link" onClick={() => focus(null)}>Close</button>
          </div>
        </div>
      )}

      {p.hotspots.length > 0 && (
        <div className="inspect" role="group" aria-label="Inspect details">
          <span className="label">Inspect</span>
          {p.hotspots.map((h, i) => (
            <button key={h.label} className={`chip ${active === i ? 'on' : ''}`} aria-pressed={active === i} onClick={() => focus(i)}>
              <span className="mono">{String(i + 1).padStart(2, '0')}</span> {h.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
