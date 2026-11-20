import type { StoryManifest } from '../engine/contracts.ts';
import { GALAXY_SEED } from '../visuals/galaxy/sampling.ts';

export const manifest: StoryManifest = {
  scenes: [{
    id: 'starfield',
    title: '星空',
    description: '星云深处，留一束光给此刻。',
    weight: 2.2,
    checkpoint: 0.5,
    seed: GALAXY_SEED,
    poster: '',
    playback: 'ambient',
    load: () => import('../scenes/starfield/index.ts'),
  }, {
    id: 'stardust-butterfly',
    title: '几粒星辰的蝴蝶',
    description: '银河旋臂中的几颗星辰错峰生出双翼，每条旋臂有四至五只星尘蝶，一边挥翅，一边在向外的星流附近自行掠飞，离开画面后由新的星辰接续化蝶。',
    weight: 2.8,
    checkpoint: .5,
    seed: 20261120,
    poster: '',
    playback: 'ambient',
    load: () => import('../scenes/stardust-butterfly/index.ts'),
  }],
  transitions: [{ from: 'starfield', to: 'stardust-butterfly', weight: .9, kind: 'star-to-butterflies' }],
};
