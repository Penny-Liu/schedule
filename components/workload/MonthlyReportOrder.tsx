import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ArrowDown, X, RotateCcw, Check } from 'lucide-react';
import type { MonthlyOrderRow } from '../../services/monthlyReportOrder';

export default function MonthlyReportOrder({ rows, custom, error, onChange, onReset, onClose }: {
  rows: MonthlyOrderRow[]; custom: boolean; error?: string;
  onChange: (ids: string[]) => void; onReset: () => void; onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeAction = useRef(onClose);
  closeAction.current = onClose;
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeAction.current(); }
      if (event.key !== 'Tab') return;
      const controls = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', keydown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  const move = (index: number, direction: number) => {
    const ids = rows.map(row => row.id), target = index + direction;
    if (target < 0 || target >= ids.length || rows[index].groupId !== rows[target].groupId) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    onChange(ids);
  };
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end bg-slate-900/40" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <aside ref={panel} role="dialog" aria-modal="true" aria-labelledby="monthly-order-title" aria-describedby="monthly-order-description"
        className="flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-slate-50 shadow-2xl">
        <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-xs font-semibold text-teal-600">月報與 LINE 共用順序</p><h2 id="monthly-order-title" className="mt-1 text-lg font-bold text-slate-900">主管排序微調</h2></div>
            <button ref={closeButton} type="button" onClick={onClose} aria-label="關閉排序微調" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 hover:bg-slate-100"><X size={20} /></button>
          </div>
          <p id="monthly-order-description" className="mt-3 text-sm leading-relaxed text-slate-600">參考年紀、年資與總點值，同類內用箭頭調整順序。分類依「分類管理」的先後排列，未分類排最後。匯出與 LINE 會保留原分類，分類內套用此順序。</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-700">{custom ? '已套用手動順序' : '分類 → 完整年資 → 總點值'}</span>
            <button type="button" onClick={onReset} className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"><RotateCcw size={14} />恢復預設排序</button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
          <ol className="space-y-2" aria-label="人員匯出順序">
            {rows.map((row, index) => <li key={row.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold tabular-nums text-slate-500">{index + 1}</span>
              <div className="min-w-0 flex-1"><p className="break-words font-bold text-slate-800">{row.name}<span className="ml-2 inline-block rounded bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">{row.groupName || "未分類"}</span></p><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500"><span>年紀 <b className="font-medium text-slate-700">{row.age == null ? '—' : `${row.age}歲`}</b></span><span>年資 <b className="font-medium text-slate-700">{row.tenure || '—'}</b></span><span>總點值 <b className="font-semibold tabular-nums text-teal-700">{row.points.toLocaleString()}</b></span></div></div>
              <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                <button type="button" disabled={index === 0 || rows[index - 1]?.groupId !== row.groupId} aria-label={`上移${row.name}`} onClick={() => move(index, -1)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 disabled:opacity-25"><ArrowUp size={18} /></button>
                <button type="button" disabled={index === rows.length - 1 || rows[index + 1]?.groupId !== row.groupId} aria-label={`下移${row.name}`} onClick={() => move(index, 1)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 disabled:opacity-25"><ArrowDown size={18} /></button>
              </div>
            </li>)}
          </ol>
          {!rows.length && <p className="py-12 text-center text-sm text-slate-500">本期間尚無人員資料</p>}
        </div>
        <footer className="shrink-0 space-y-3 border-t border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <p className="text-xs leading-relaxed text-slate-500">設定保存在此瀏覽器、此帳號與本報表期間，不更動點值。同分類內未填年資者預設排最後；新增人員依預設排序接在手動順序後。</p>
          {error && <p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{error}</p>}
          <button type="button" onClick={onClose} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800"><Check size={18} />完成調整</button>
        </footer>
      </aside>
    </div>, document.body,
  );
}
