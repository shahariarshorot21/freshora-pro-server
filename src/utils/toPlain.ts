import type { Document } from 'mongoose';

export function toPlain<T extends Document>(doc: T): Record<string, unknown> {
  return doc.toObject() as unknown as Record<string, unknown>;
}

export function toPlainArray<T extends Document>(docs: T[]): Record<string, unknown>[] {
  return docs.map((doc) => toPlain(doc));
}
