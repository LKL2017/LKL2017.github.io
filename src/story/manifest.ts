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
  }, {
    id: 'star-devouring',
    title: '噬星的幻灭',
    description: '双旋臂带着蝶群出画，原星核吞入附近星尘，熄灭后留下一点琥珀色的余光。',
    weight: .90,
    checkpoint: .49,
    seed: 20261123,
    poster: '',
    playback: 'ambient',
    soloDuration: 4.8,
    load: () => import('../scenes/star-devouring/index.ts'),
  }, {
    id: 'sun-umbrella',
    title: '给太阳撑一把雨伞',
    description: '钻石环淡入全食。日面重新露出，点线太阳化作缓缓自转的摩拉维亚星。星伞随后张开，银蓝星雨沿两侧落下。',
    weight: 2.05,
    checkpoint: .88,
    seed: 20261124,
    poster: '',
    playback: 'ambient',
    soloDuration: 9.2,
    load: () => import('../scenes/sun-umbrella/index.ts'),
  }],
  transitions: [
    { from: 'starfield', to: 'stardust-butterfly', weight: 1.65, kind: 'star-to-butterflies' },
    { from: 'stardust-butterfly', to: 'star-devouring', weight: 1.4, kind: 'butterfly-departure' },
    { from: 'star-devouring', to: 'sun-umbrella', weight: 1.18, kind: 'solar-eclipse' },
  ],
};
