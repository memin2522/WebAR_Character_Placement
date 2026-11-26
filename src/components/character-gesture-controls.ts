// Character controls: automatic placement in front of the camera, one-finger
// drag, pinch to scale, virtual joystick and facing selector.
import * as ecs from '@8thwall/ecs'
import {pinchScale, yawQuaternion, joystickVector, joystickStep} from '../lib/character-math'

const SPAWN_DISTANCE = 1.5
const SPAWN_DELAY_FRAMES = 20

const MAX_GROUND_DISTANCE = 30
const MIN_RAY_PITCH = 0.05

const cleanups = new Map<ecs.Eid, () => void>()
// Frames counted per entity; -1 once the character has been placed.
const spawnState = new Map<ecs.Eid, number>()

const facingFns = new Map<ecs.Eid, (offsetDeg: number) => boolean>()
// Current joystick vector per entity, in [-1, 1]. x = right, y = down the screen.
const joyInput = new Map<ecs.Eid, {x: number, y: number}>()

const getCamera = (world: any) => {
  const three = world.three
  return three && three.activeCamera ? three.activeCamera : null
}

// Cast a screen point onto the horizontal plane y = planeY and return the world hit.
const screenToGround = (world: any, sx: number, sy: number, planeY: number) => {
  const THREE = (window as any).THREE
  const cam = getCamera(world)
  if (!THREE || !cam) {
    return null
  }
  const dom = world.three.renderer && world.three.renderer.domElement
  const w = (dom && dom.clientWidth) || window.innerWidth
  const h = (dom && dom.clientHeight) || window.innerHeight

  const ndc = new THREE.Vector2((sx / w) * 2 - 1, -(sy / h) * 2 + 1)
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(ndc, cam)

  if (Math.abs(raycaster.ray.direction.y) < MIN_RAY_PITCH) {
    return null 
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY)
  const hit = new THREE.Vector3()
  if (!raycaster.ray.intersectPlane(plane, hit)) {
    return null
  }
  return hit.distanceTo(raycaster.ray.origin) > MAX_GROUND_DISTANCE ? null : hit
}

const faceAlong = (world: any, eid: ecs.Eid, dirX: number, dirZ: number) => {
  ecs.Quaternion.set(world, eid, yawQuaternion(dirX, dirZ))
}

ecs.registerComponent({
  name: 'character-gesture-controls',
  add: (world, component) => {

    const eid = component.eid
    spawnState.set(eid, 0)

    const listeners: Array<[ecs.Eid, string, (e: any) => void]> = []
    const on = (name: string, fn: (e: any) => void) => {
      world.events.addListener(world.events.globalId, name, fn)
      listeners.push([world.events.globalId, name, fn])
    }

    //  Interaction state 
    let gestureActive = false            // two-finger pinch in progress
    let dragIsUi = false                 // the current touch started on a DOM control
    let fingersDown = 0                  // live count of engine touch points
    let startScale = 1
    let planeY = 0
    let hasGrab = false
    let grabX = 0
    let grabZ = 0
    let lastX = 0
    let lastY = 0

    const touchIsOnControl = (sx: number, sy: number) => {
      const el = document.elementFromPoint(sx, sy)
      return !!(el && el.closest && el.closest('#ui-overlay'))
    }

    // Turn the character so its front is `offsetDeg` away from facing the viewer:
    // 0 = looking at you, 90 = to your right, 180 = its back to you, 270 = to your left.
    const applyFacing = (offsetDeg: number) => {
      const THREE = (window as any).THREE
      const cam = getCamera(world)
      if (!THREE || !cam) {
        return false
      }
      cam.updateMatrixWorld(true)
      const camPos = new THREE.Vector3()
      cam.getWorldPosition(camPos)

      const p = ecs.Position.get(world, eid)
      let dx = camPos.x - p.x
      let dz = camPos.z - p.z
      const len = Math.hypot(dx, dz)
      if (len < 1e-4) {
        return false
      }
      dx /= len
      dz /= len

      const yaw = Math.atan2(dx, dz) + (offsetDeg * Math.PI) / 180
      faceAlong(world, eid, Math.sin(yaw), Math.cos(yaw))
      return true
    }

    // PINCH TO SCALE (two fingers) 
    on(ecs.input.GESTURE_START, () => {
      gestureActive = true
      startScale = ecs.Scale.get(world, eid).x
    })
    on(ecs.input.GESTURE_MOVE, (e) => {
      const d = e.data
      if (!d || d.startSpread <= 0) {
        return
      }
      const s = pinchScale(startScale, d.spread, d.startSpread)
      ecs.Scale.set(world, eid, {x: s, y: s, z: s})
    })
    on(ecs.input.GESTURE_END, () => {
      gestureActive = false
    })

    // GRAB AND DRAG (one finger) 
    const beginGrab = (sx: number, sy: number) => {
      planeY = ecs.Position.get(world, eid).y
      const hit = screenToGround(world, sx, sy, planeY)
      if (!hit) {
        hasGrab = false
        return
      }
      const p = ecs.Position.get(world, eid)
      grabX = p.x - hit.x
      grabZ = p.z - hit.z
      hasGrab = true
    }

    const dragByScreenDelta = (dxPx: number, dyPx: number) => {
      const THREE = (window as any).THREE
      const cam = getCamera(world)
      if (!THREE || !cam || (dxPx === 0 && dyPx === 0)) {
        return
      }
      const dom = world.three.renderer && world.three.renderer.domElement
      const h = (dom && dom.clientHeight) || window.innerHeight

      cam.updateMatrixWorld(true)
      const camPos = new THREE.Vector3()
      cam.getWorldPosition(camPos)
      const p = ecs.Position.get(world, eid)
      const dist = camPos.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) || 1
      const fov = ((cam.fov || 60) * Math.PI) / 180
      const worldPerPx = (2 * dist * Math.tan(fov / 2)) / h

      const fwd = new THREE.Vector3()
      cam.getWorldDirection(fwd)
      fwd.y = 0
      if (fwd.lengthSq() < 1e-6) {
        return
      }
      fwd.normalize()
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()

      // Finger right -> moves right; finger down the screen -> comes towards the viewer.
      ecs.Position.set(world, eid, {
        x: p.x + right.x * dxPx * worldPerPx - fwd.x * dyPx * worldPerPx,
        y: p.y,
        z: p.z + right.z * dxPx * worldPerPx - fwd.z * dyPx * worldPerPx,
      })
    }

    on(ecs.input.SCREEN_TOUCH_START, (e) => {
      const d = e.data
      fingersDown++
      lastX = d.position.x
      lastY = d.position.y

      dragIsUi = touchIsOnControl(d.position.x, d.position.y)
      if (!dragIsUi) {
        beginGrab(d.position.x, d.position.y)
      }
    })
    on(ecs.input.SCREEN_TOUCH_MOVE, (e) => {
      const d = e.data
      if (gestureActive || dragIsUi) {
        lastX = d.position.x
        lastY = d.position.y
        return
      }
      // A manual drag wins over the automatic spawn placement.
      spawnState.set(eid, -1)

      if (!hasGrab) {
        beginGrab(d.position.x, d.position.y)  // the grab could not be set on touch down
      }
      const hit = hasGrab ? screenToGround(world, d.position.x, d.position.y, planeY) : null
      if (hit) {
        ecs.Position.set(world, eid, {x: hit.x + grabX, y: planeY, z: hit.z + grabZ})
      } else {
        dragByScreenDelta(d.position.x - lastX, d.position.y - lastY)
      }
      lastX = d.position.x
      lastY = d.position.y
    })
    on(ecs.input.SCREEN_TOUCH_END, () => {
      fingersDown = Math.max(0, fingersDown - 1)
      hasGrab = false
      if (fingersDown === 0) {
        dragIsUi = false
      }
    })

    // Controls
    const select = document.getElementById('facing-select') as HTMLSelectElement | null
    const onFacingChange = () => {
      applyFacing(select ? parseFloat(select.value) || 0 : 0)
    }
    if (select) {
      select.addEventListener('change', onFacingChange)
    }

    // Joystick movement

    const joy = document.getElementById('joystick')
    const thumb = document.getElementById('joystick-thumb')
    let joyPointer: number | null = null
    joyInput.set(eid, {x: 0, y: 0})

    const joyUpdate = (clientX: number, clientY: number) => {
      if (!joy || !thumb) {
        return
      }
      const rect = joy.getBoundingClientRect()
      const cxp = rect.left + rect.width / 2
      const cyp = rect.top + rect.height / 2
      const r = rect.width / 2
      const {dx, dy, x, y} = joystickVector(clientX - cxp, clientY - cyp, r)
      thumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      joyInput.set(eid, {x, y})
    }
    const joyReset = () => {
      joyPointer = null
      joyInput.set(eid, {x: 0, y: 0})
      if (joy) {
        joy.classList.add('returning')
      }
      if (thumb) {
        thumb.style.transform = 'translate(-50%, -50%)'
      }
    }
    const onJoyDown = (ev: any) => {
      joyPointer = ev.pointerId
      if (joy) {
        joy.classList.remove('returning')
        if (joy.setPointerCapture) {
          try { joy.setPointerCapture(ev.pointerId) } catch (e) { /* ignore */ }
        }
      }
      joyUpdate(ev.clientX, ev.clientY)
      ev.preventDefault()
    }
    const onJoyMove = (ev: any) => {
      if (joyPointer === null || ev.pointerId !== joyPointer) {
        return
      }
      joyUpdate(ev.clientX, ev.clientY)
      ev.preventDefault()
    }
    const onJoyUp = (ev: any) => {
      if (joyPointer === null || ev.pointerId !== joyPointer) {
        return
      }
      joyReset()
    }
    if (joy) {
      joy.addEventListener('pointerdown', onJoyDown)
      joy.addEventListener('pointermove', onJoyMove)
      joy.addEventListener('pointerup', onJoyUp)
      joy.addEventListener('pointercancel', onJoyUp)
      window.addEventListener('pointerup', onJoyUp)
      window.addEventListener('pointercancel', onJoyUp)
    }

    facingFns.set(eid, applyFacing)

    cleanups.set(eid, () => {
      listeners.forEach(([id, name, fn]) => world.events.removeListener(id, name, fn))
      if (select) {
        select.removeEventListener('change', onFacingChange)
      }
      if (joy) {
        joy.removeEventListener('pointerdown', onJoyDown)
        joy.removeEventListener('pointermove', onJoyMove)
        joy.removeEventListener('pointerup', onJoyUp)
        joy.removeEventListener('pointercancel', onJoyUp)
        window.removeEventListener('pointerup', onJoyUp)
        window.removeEventListener('pointercancel', onJoyUp)
      }
      joyInput.delete(eid)
    })
  },

  tick: (world, component) => {
    const eid = component.eid

    const v = joyInput.get(eid)
    if (v && (v.x !== 0 || v.y !== 0)) {
      const THREE = (window as any).THREE
      const cam = getCamera(world)
      if (THREE && cam) {
        cam.updateMatrixWorld(true)
        const fwd = new THREE.Vector3()
        cam.getWorldDirection(fwd)
        fwd.y = 0
        if (fwd.lengthSq() > 1e-6) {
          fwd.normalize()
          const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()

          const step = joystickStep(world.time && world.time.delta)

          // Joystick up (v.y < 0) pushes the character away from the viewer
          const p = ecs.Position.get(world, eid)
          ecs.Position.set(world, eid, {
            x: p.x + (right.x * v.x - fwd.x * v.y) * step,
            y: p.y,
            z: p.z + (right.z * v.x - fwd.z * v.y) * step,
          })
          spawnState.set(eid, -1) 
        }
      }
    }

    const frames = spawnState.get(eid)
    if (frames === undefined || frames < 0) {
      return 
    }
    if (frames < SPAWN_DELAY_FRAMES) {
      spawnState.set(eid, frames + 1)
      return
    }

    // Drop the character on the ground in front of wherever the camera is actually
    const THREE = (window as any).THREE
    const cam = getCamera(world)
    if (!THREE || !cam) {
      return
    }
    cam.updateMatrixWorld(true)

    const camPos = new THREE.Vector3()
    cam.getWorldPosition(camPos)
    const dir = new THREE.Vector3()
    cam.getWorldDirection(dir)
    dir.y = 0
    if (dir.lengthSq() < 1e-6) {
      return
    }
    dir.normalize()

    const spot = camPos.clone().add(dir.multiplyScalar(SPAWN_DISTANCE))
    ecs.Position.set(world, eid, {x: spot.x, y: 0, z: spot.z})

    // Face the viewer straight away (or whatever the dropdown currently says),
    // so the character never starts by showing its back.
    const select = document.getElementById('facing-select') as HTMLSelectElement | null
    const offset = select ? parseFloat(select.value) || 0 : 0
    const apply = facingFns.get(eid)
    if (apply) {
      apply(offset)
    } else {
      faceAlong(world, eid, -dir.x, -dir.z)
    }

    spawnState.set(eid, -1)
  },

  remove: (world, component) => {
    const cleanup = cleanups.get(component.eid)
    if (cleanup) {
      cleanup()
    }
    cleanups.delete(component.eid)
    spawnState.delete(component.eid)
    facingFns.delete(component.eid)
  },
})
