export type PlainRecord = Record<string, unknown>;

export function asPlainRecord(value: unknown): PlainRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  return value as PlainRecord;
}

export function asPlainRecordArray(value: unknown): PlainRecord[] {
  if (!Array.isArray(value)) return [];
  return value.map(asPlainRecord);
}
