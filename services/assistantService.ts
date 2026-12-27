export interface AssistantData { [date: string]: string[]; }

// Quoted CSV cells may contain commas, escaped quotes and newlines (e.g. memos).
export function parseAssistantCsv(text: string): string[][] {
  if (/^\s*</.test(text)) throw new Error('Google Sheet 回傳非班表資料');
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(cell); cell = '';
      if (ch !== ',') { rows.push(row); row = []; if (ch === '\r' && text[i + 1] === '\n') i++; }
    } else cell += ch;
  }
  if (quoted) throw new Error('Google Sheet CSV 格式不完整');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function column(headers: string[], name: string) {
  const index = headers.findIndex(h => h.replace(/^\uFEFF/, '').trim() === name);
  if (index < 0) throw new Error(`Google Sheet 缺少 ${name} 欄位`);
  return index;
}
export function assistantDate(raw: string): string {
  const match = raw.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!match) throw new Error('Google Sheet 日期格式不正確');
  const date = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  if (!Number.isFinite(Date.parse(date)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Google Sheet 日期不存在');
  return date;
}
export function parseAssistantData(usersText: string, shiftsText: string): AssistantData {
  const users = parseAssistantCsv(usersText), shifts = parseAssistantCsv(shiftsText);
  // Users sheet historically uses its first two columns as ID / name.
  if (!users[0] || users[0].length < 2 || !shifts[0]) throw new Error('Google Sheet 資料不完整');
  const userMap = new Map(users.slice(1).filter(row => row[0]?.trim() && row[1]?.trim()).map(row => [row[0].trim(), row[1].trim()]));
  const di = column(shifts[0], 'Date'), si = column(shifts[0], 'Signups_JSON'), ci = column(shifts[0], 'ConfirmedUserID');
  const result: AssistantData = {};
  for (const row of shifts.slice(1)) {
    if (!row.some(value => value.trim())) continue;
    const date = assistantDate(row[di] || ''), confirmed = (row[ci] || '').trim();
    result[date] ||= [];
    // Explicitly cancelled / no student takes precedence over any old signup.
    if (confirmed === 'NO_STUDENT') continue;
    let ids: string[] = [];
    if (confirmed) ids = [confirmed];
    else if (row[si]?.trim()) {
      let parsed: unknown;
      try { parsed = JSON.parse(row[si]); } catch { throw new Error('Google Sheet 報名資料格式不正確'); }
      if (!Array.isArray(parsed) || parsed.some(id => typeof id !== 'string')) throw new Error('Google Sheet 報名資料格式不正確');
      if (parsed.length === 1) ids = parsed as string[];
    }
    for (const id of ids) {
      const name = userMap.get(id) || id;
      if (name !== '英平' && !result[date].includes(name)) result[date].push(name);
    }
  }
  return result;
}
export async function fetchAssistantData(): Promise<AssistantData> {
  const base = 'https://docs.google.com/spreadsheets/d/1PNr44vLyB8h5hOzXWEDVHC0oSEW9hTFIH2W9yuCmdoo/gviz/tq?tqx=out:csv';
  const stamp = Date.now();
  const read = async (gid: string) => {
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    try {
      const response = await fetch(`${base}&gid=${gid}&_=${stamp}`, { cache: 'no-store',signal:controller.signal });
      if (!response.ok) throw new Error(`讀取 Google Sheet 失敗（${response.status}）`);
      return await response.text();
    } finally {clearTimeout(timer);}
  };
  const [users, shifts] = await Promise.all([read('1634457962'), read('408801150')]);
  return parseAssistantData(users, shifts);
}
