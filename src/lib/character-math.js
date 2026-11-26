// Pure helpers used by the character components. Kept free of the engine and
// the DOM so they can be unit tested.

// Uniform-scale limits
export const MIN_SCALE = 0.05
export const MAX_SCALE = 5

// Metres per second the joystick moves the character at full deflection.
export const JOYSTICK_SPEED = 1.1

// Pinch: scale proportional to the finger spread, clamped to the limits.
export const pinchScale = (startScale, spread, startSpread) => {
  const s = startScale * (spread / startSpread)
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s))
}

// Quaternion that turns the character around Y so its front points along (dirX, dirZ).
export const yawQuaternion = (dirX, dirZ) => {
  const yaw = Math.atan2(dirX, dirZ)
  return {
    x: 0,
    y: Math.sin(yaw / 2),
    z: 0,
    w: Math.cos(yaw / 2),
  }
}

// Joystick: keep the thumb inside the base (radius r) and return the
// normalised vector in [-1, 1] (x = right, y = down the screen).
export const joystickVector = (dx, dy, r) => {
  const dist = Math.hypot(dx, dy)
  if (dist > r) {
    dx = (dx / dist) * r
    dy = (dy / dist) * r
  }
  return {dx, dy, x: dx / r, y: dy / r}
}

// Distance moved by the joystick in one frame. The engine may report the
// frame time in seconds or milliseconds; it is capped to avoid jumps.
export const joystickStep = (delta) => {
  let dt = delta || 0.016
  if (dt > 1) {
    dt /= 1000
  }
  dt = Math.min(dt, 0.05)
  return JOYSTICK_SPEED * dt
}

// Next animation index for the "Next" button (cycles through the list).
export const nextAnimationIndex = (current, count) => (current + 1) % count
