export function createSlug(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function uniqueSlug(value: string): string {
  return `${createSlug(value) || 'item'}-${Date.now().toString(36)}`;
}

export function randomOrderNumber(): string {
  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return `GB-${stamp}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}
