import SkillDevelopmentPanel from "./SkillDevelopmentPanel";
import type { User } from "../../types";
import React, { useEffect, useRef } from "react";
import { X, Info } from "lucide-react";
import {
  type SkillEvidence,
  evidenceLabels,
  statusLabels,
} from "../../services/skillEvidence";
import { formatDurationCareNote } from "../../services/examDurationCareNote";
export default function SkillEvidenceDrawer({
  name,
  evidence,
  onClose,
  staff, currentUser, people,
}: {
  name: string;
  staff: User; currentUser: User; people: User[];
  evidence: SkillEvidence;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const buttons = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]',
        ) || []).filter(element => element.getClientRects().length > 0);
        if (!buttons?.length) return;
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [onClose]);
  const time = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat("zh-TW", {
          timeZone: "Asia/Taipei",
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(value))
      : "尚未取得";
  const minutes = (n: number | null | undefined) =>
    n == null ? "—" : `${n.toFixed(1)} 分`;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30"
      onClick={onClose}
    >
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="skill-evidence-title"
        className="w-full sm:max-w-xl h-full bg-white shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 bg-white border-b p-5 flex justify-between items-start z-10">
          <div>
            <p className="text-sm text-slate-500">{name}・技能證據</p>
            <h2
              id="skill-evidence-title"
              className="text-lg font-bold text-slate-900"
            >
              {evidence.skill.id} {evidence.skill.name}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {evidence.range.startDate}～{evidence.range.endDate}
            </p>
          </div>
          <button
            ref={closeRef}
            aria-label="關閉技能明細"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </header>
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-blue-50 text-blue-800 px-3 py-1 text-sm">
              既有設定：{statusLabels[evidence.status]}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">
              {evidenceLabels[evidence.flag]}
            </span>
          </div>
          <p className="text-sm text-slate-600 rounded-xl bg-slate-50 p-4">
            {evidence.note}
          </p>
          {!evidence.mapping.direct && (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-4">
              下列為相關檢查參考量，不認列為此技能已完成的案例，亦不據此推定能力。
            </p>
          )}
          {evidence.components.map((component) => {
            const timing = component.comparison;
            return (
              <section
                key={component.workload}
                className="rounded-xl border border-slate-200 p-4 space-y-3"
              >
                <div className="flex justify-between gap-3">
                  <h3 className="font-bold text-slate-800">
                    {component.label}
                  </h3>
                  <span className="font-bold text-blue-800">
                    {evidence.loaded
                      ? `${component.quantity.toLocaleString()} 件`
                      : "資料待補"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  工作量來源：SF
                  每日檢查量；「件」依原工作量單位，不等同客戶人數。此頁為全院區彙總。
                </p>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="bg-slate-50 rounded-lg p-3">
                    平均耗時
                    <strong className="block mt-1">
                      {minutes(timing?.eligible ? timing.value : null)}
                    </strong>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3">
                    中位耗時
                    <strong className="block mt-1">
                      {minutes(timing?.eligible ? component.median : null)}
                    </strong>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3">
                    排程標準
                    <strong className="block mt-1">
                      {minutes(component.standardMinutes)}
                    </strong>
                  </div>
                </div>
                {timing ? (
                  <>
                    <p className="text-sm text-slate-600">
                      有效耗時樣本 {timing.sampleCount} {timing.sampleUnit}
                      ｜來源流程 {timing.flowCount} 次｜覆蓋率{" "}
                      {Math.round(timing.coverage * 100)}%
                    </p>
                    <p className="text-xs text-slate-500">
                      {timing.basis}・{timing.comparisonUnit}；
                      {timing.reference}
                    </p>
                    {formatDurationCareNote(timing) && (
                      <p className="text-sm font-bold text-red-600">
                        {formatDurationCareNote(timing)}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500">
                    尚無可對應的有效耗時資料；不顯示為 0 分鐘。
                  </p>
                )}
              </section>
            );
          })}
          <section className="border rounded-xl p-4 space-y-2">
            <h3 className="font-bold flex items-center gap-2">
              <Info size={16} />
              資料完整性與解讀
            </h3>
            <p className="text-sm text-slate-600">
              工作量更新：{time(evidence.lastWorkloadSync)}；耗時更新：
              {time(evidence.lastDurationSync)}。
            </p>
            <p className="text-sm text-slate-600">
              耗時同步：{evidence.syncedDays}／{evidence.expectedDays}{" "}
              天（截至今天）。工作量與耗時為不同同步來源，覆蓋不足時請先核對資料。
            </p>
            <p className="text-sm text-slate-600">
              耗時可能含等待、個案複雜度及帶教；US
              比例分攤為估計，不能視為每個單項的實測操作時間。
            </p>
          </section>
          <SkillDevelopmentPanel key={`${currentUser.id}:${currentUser.authUserId}:${staff.id}:${evidence.skill.id}`} staff={staff} currentUser={currentUser} people={people} skillId={evidence.skill.id} />
        </div>
      </aside>
    </div>
  );
}
