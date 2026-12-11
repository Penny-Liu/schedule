export interface SnapshotMarker {
  exam_date: string;
  synced_at: string;
  algorithm: string;
  summary_count?: number;
  source_count?: number;
}
export interface VersionedSnapshotRow {
  exam_date: string;
  synced_at: string;
  algorithm: string;
}
export class SnapshotChangedError extends Error {
  constructor() {
    super('同步資料正在更新或尚未完整，已暫停顯示本次統計。請重新讀取；持續出現時請重新同步。');
    this.name = 'SnapshotChangedError';
  }
}
const markerKey = (days: readonly SnapshotMarker[]) => JSON.stringify(
  [...days].sort((a, b) => a.exam_date.localeCompare(b.exam_date)).map(day => [
    day.exam_date, day.synced_at, day.algorithm, day.summary_count, day.source_count,
  ]),
);
function assertNotAborted(signal?: AbortSignal) {
  // Do not require AbortSignal.throwIfAborted in older tablet/WebView browsers.
  if (signal?.aborted) throw Object.assign(new Error('已取消讀取'), { name: 'AbortError' });
}
/** No partial/zero result is returned if a concurrent replacement changes pagination. */
export async function readConsistentSnapshot<
  Row extends VersionedSnapshotRow, Marker extends SnapshotMarker, Extra,
>({ readMarkers, readRows, readExtra, rowKey, complete = false, signal }: {
  readMarkers: () => Promise<Marker[]>;
  readRows: () => Promise<Row[]>;
  readExtra: () => Promise<Extra>;
  rowKey: (row: Row) => string;
  complete?: boolean;
  signal?: AbortSignal;
}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    assertNotAborted(signal);
    const before = await readMarkers();
    const rows = await readRows();
    const extra = await readExtra();
    const after = await readMarkers();
    assertNotAborted(signal);
    const markers = new Map(after.map(day => [day.exam_date, day]));
    const identities = new Set<string>(), counts = new Map<string, number>();
    let consistent = markerKey(before) === markerKey(after) && markers.size === after.length;
    for (const row of rows) {
      const marker = markers.get(row.exam_date), key = rowKey(row);
      if (!marker || row.synced_at !== marker.synced_at || row.algorithm !== marker.algorithm || identities.has(key)) {
        consistent = false;
      }
      identities.add(key);
      counts.set(row.exam_date, (counts.get(row.exam_date) || 0) + 1);
    }
    if (complete) for (const day of after) {
      const expected = day.summary_count;
      if (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 0 || (counts.get(day.exam_date) || 0) !== expected) {
        consistent = false;
      }
    }
    if (consistent) return { rows, days: after, extra };
  }
  throw new SnapshotChangedError();
}
