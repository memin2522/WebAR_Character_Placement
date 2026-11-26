import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MIN_SCALE, MAX_SCALE, JOYSTICK_SPEED,
  pinchScale, yawQuaternion, joystickVector, joystickStep, nextAnimationIndex,
} from '../src/lib/character-math.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

describe('pinch to scale', () => {
  test('scales with the finger spread', () => near(pinchScale(1, 3, 2), 1.5))
  test('is clamped to the limits', () => {
    assert.equal(pinchScale(1, 100, 1), MAX_SCALE)
    assert.equal(pinchScale(1, 1, 100), MIN_SCALE)
    assert.deepEqual([MIN_SCALE, MAX_SCALE], [0.05, 5])
  })
})

describe('facing', () => {
  test('facing +Z is the identity rotation', () => {
    const q = yawQuaternion(0, 1)
    near(q.y, 0); near(q.w, 1)
  })
  test('facing +X is a quarter turn around Y', () => {
    const q = yawQuaternion(1, 0)
    near(q.y, Math.SQRT1_2); near(q.w, Math.SQRT1_2); near(q.x, 0); near(q.z, 0)
  })
})

describe('joystick', () => {
  test('inside the base the vector is proportional', () => {
    assert.deepEqual(joystickVector(30, -30, 60), { dx: 30, dy: -30, x: 0.5, y: -0.5 })
  })
  test('outside the base the thumb is clamped to the edge', () => {
    const v = joystickVector(120, 0, 60)
    assert.deepEqual(v, { dx: 60, dy: 0, x: 1, y: 0 })
  })
  test('step uses seconds or milliseconds and caps long frames', () => {
    near(joystickStep(0.02), JOYSTICK_SPEED * 0.02)
    near(joystickStep(20), JOYSTICK_SPEED * 0.02)       // milliseconds
    near(joystickStep(0.5), JOYSTICK_SPEED * 0.05)      // capped
    near(joystickStep(undefined), JOYSTICK_SPEED * 0.016)
  })
})

describe('animations', () => {
  test('the Next button cycles through every clip', () => {
    const seen = []
    let i = 1
    for (let k = 0; k < 7; k++) { seen.push(i); i = nextAnimationIndex(i, 6) }
    assert.deepEqual(seen, [1, 2, 3, 4, 5, 0, 1])
  })

  test('the configured clips exist in the model, in the same order', () => {
    const configSource = readFileSync(join(root, 'src/config.ts'), 'utf8')
    const clips = JSON.parse(configSource.match(/ANIMATION_CLIPS = (\[[^\]]*\])/)[1].replace(/'/g, '"'))
    const glb = readFileSync(join(root, 'src/assets/character.glb'))
    const jsonLength = glb.readUInt32LE(12)
    const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'))
    assert.deepEqual(gltf.animations.map((a) => a.name), clips)
  })
})

describe('scene', () => {
  const scene = JSON.parse(readFileSync(join(root, 'src/.expanse.json'), 'utf8'))
  const character = Object.values(scene.objects).find((o) => o.gltfModel)

  test('the character uses both components and an existing model', () => {
    const names = Object.values(character.components).map((c) => c.name).sort()
    assert.deepEqual(names, ['character-animation-switcher', 'character-gesture-controls'])
    assert.ok(existsSync(join(root, 'src', character.gltfModel.src.asset)))
  })

  test('it starts on the first animation clip, looping', () => {
    assert.equal(character.gltfModel.animationClip, 'Idle')
    assert.equal(character.gltfModel.loop, true)
  })

  test('the page has every control the components look for', () => {
    const html = readFileSync(join(root, 'src/index.html'), 'utf8')
    for (const id of ['ui-overlay', 'facing-select', 'joystick', 'joystick-thumb', 'next-btn']) {
      assert.ok(html.includes(`id="${id}"`), id)
    }
  })
})
