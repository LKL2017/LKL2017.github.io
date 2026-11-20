export const RIBBON_PALETTES = {
  'blue-violet': { label: '蓝紫星河', colors: ['#73d7ff', '#5675ff', '#9a62ff', '#d69cff'] },
  'green-flow': { label: '青绿流光', colors: ['#a4e96b', '#53cb20', '#48d9ae', '#55bded'] },
  'rose-tide': { label: '紫粉星潮', colors: ['#7888ff', '#a268ee', '#ed72bb', '#ffb4d1'] },
} as const;
export type RibbonPalette = keyof typeof RIBBON_PALETTES | 'solid';
