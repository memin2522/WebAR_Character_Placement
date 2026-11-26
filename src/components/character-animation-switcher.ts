// "Next" button: plays the next animation clip of the character on each click.
// Reconstructed from the compiled build of the original project (the source
// file was missing); behaviour is unchanged.
import * as ecs from '@8thwall/ecs'
import {ANIMATION_CLIPS, ANIMATION_CROSSFADE} from '../config'
import {nextAnimationIndex} from '../lib/character-math'

const cleanups = new Map<ecs.Eid, () => void>()

ecs.registerComponent({
  name: 'character-animation-switcher',
  add: (world, component) => {
    const eid = component.eid
    // The scene starts on clip 0, so the first click plays clip 1.
    let next = 1

    const playNext = () => {
      ecs.GltfModel.set(world, eid, {
        animationClip: ANIMATION_CLIPS[next],
        loop: true,
        crossFadeDuration: ANIMATION_CROSSFADE,
      })
      next = nextAnimationIndex(next, ANIMATION_CLIPS.length)
    }

    const button = document.getElementById('next-btn')
    if (button) {
      button.addEventListener('click', playNext)
    }
    cleanups.set(eid, () => {
      if (button) {
        button.removeEventListener('click', playNext)
      }
    })
  },
  remove: (world, component) => {
    const cleanup = cleanups.get(component.eid)
    if (cleanup) {
      cleanup()
    }
    cleanups.delete(component.eid)
  },
})
