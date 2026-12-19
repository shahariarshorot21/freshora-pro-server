import type { Document } from 'mongoose';
import { asPlainRecord, asPlainRecordArray, type PlainRecord } from './plain.js';

export function toPlain<T extends Document>(doc: T): PlainRecord {
  return asPlainRecord(doc.toObject());
}

export function toPlainArray<T extends Document>(docs: T[]): PlainRecord[] {
  return docs.map((doc) => toPlain(doc));
}

export function toPlainLean(value: unknown): PlainRecord {
  return asPlainRecord(value);
}

export function toPlainLeanArray(value: unknown): PlainRecord[] {
  return asPlainRecordArray(value);
}
