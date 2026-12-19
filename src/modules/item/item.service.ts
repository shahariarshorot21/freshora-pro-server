import type { ItemHealth } from './item.interface.js';

export function getItemHealth(): ItemHealth {
  return { module: 'item', status: 'ok', note: 'Catalog resources are served by /products and /categories.' };
}
