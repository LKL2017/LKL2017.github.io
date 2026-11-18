import type { StoryManifest } from '../engine/contracts.ts';

export const manifest = {
  scenes: [{
    id: 'starfield',
    title: '星空',
    description: '星云深处，留一束光给此刻。',
    weight: 2.2,
    checkpoint: 0.5,
    seed: 20261116,
    poster: '',
    playback: 'ambient',
    load: () => import('../scenes/starfield/index.ts'),
  }],
  transitions: [],
} satisfies StoryManifest;
