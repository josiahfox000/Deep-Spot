// 10 color-blind-friendly hues x solid/striped wetsuit = 20 unique colors.
const HUES = [
  ['orange', 'Orange', '#E69F00'], ['sky', 'Sky', '#56B4E9'], ['green', 'Green', '#009E73'],
  ['yellow', 'Yellow', '#F0E442'], ['blue', 'Blue', '#0072B2'], ['red', 'Red', '#D55E00'],
  ['pink', 'Pink', '#CC79A7'], ['white', 'White', '#FFFFFF'], ['gray', 'Gray', '#999999'],
  ['brown', 'Brown', '#8B5A2B'],
];
export const COLORS = [
  ...HUES.map(([id, label, hex]) => ({ id, label, hex, stripe: false })),
  ...HUES.map(([id, label, hex]) => ({ id: id + '-stripe', label: label + ' Stripe', hex, stripe: true })),
];
export const colorById = (id) => COLORS.find((c) => c.id === id);
export const HELMETS = [
  { id: 'brass', label: 'Classic' }, { id: 'shark', label: 'Shark Fin' }, { id: 'crown', label: 'Crown' },
  { id: 'viking', label: 'Viking' }, { id: 'propeller', label: 'Propeller' }, { id: 'bunny', label: 'Bunny' },
  { id: 'pirate', label: 'Pirate' }, { id: 'antenna', label: 'Angler' },
];
