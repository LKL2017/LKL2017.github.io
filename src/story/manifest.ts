import type { StoryManifest } from '../engine/contracts.ts';
import { STARFIELD_UNFOLD_END } from '../visuals/galaxy/entrance.ts';
import { GALAXY_SEED } from '../visuals/galaxy/sampling.ts';

export const manifest: StoryManifest = {
  scenes: [{
    id: 'starfield',
    title: '星空',
    description: '星云深处，留一束光给此刻。',
    weight: 1.25,
    checkpoint: STARFIELD_UNFOLD_END,
    seed: GALAXY_SEED,
    poster: '',
    playback: 'ambient',
    load: () => import('../scenes/starfield/index.ts'),
  }, {
    id: 'stardust-butterfly',
    title: '几粒星辰的蝴蝶',
    description: '滚动使银河旋臂中的几颗星辰错峰生出双翼。停下来时，已成形的星尘蝶在旋臂附近振翅游飞。',
    weight: .65,
    checkpoint: .5,
    seed: 20261120,
    poster: '',
    playback: 'ambient',
    load: () => import('../scenes/stardust-butterfly/index.ts'),
  }],
  transitions: [{ from: 'starfield', to: 'stardust-butterfly', weight: 1.65, kind: 'star-to-butterflies' }],
};
