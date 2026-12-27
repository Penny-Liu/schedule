import GradeManagement from "../components/grades/GradeManagement";
import ContributionLedger from "../components/workload/ContributionLedger";
import SkillDevelopmentGoals from "../components/skills/SkillDevelopmentGoals";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Users,
  UserRound,
  RefreshCw,
  Info,
  Copy,
  ChevronRight,
} from "lucide-react";
import { UserRole, PERMISSIONS, type User } from "../types";
import { db } from "../services/store";
import { RADIOGRAPHER_SKILLS, SKILL_CATEGORIES } from "../services/skills";
import {
  getRadiographerCycleMonthKey,
  getRadiographerDefaultCycleSelection,
} from "../services/radiographerCycleDates";
import { toLocalISOString } from "../services/utils";
import {
  buildUserSkillEvidence,
  getSkillCoverage,
  getSkillStatus,
  isSkillRangeValid,
  evidenceLabels,
  statusLabels,
  type SkillRange,
} from "../services/skillEvidence";
import {
  fetchSkillEvidenceData,
  type SkillEvidenceData,
} from "../services/skillEvidenceData";
import {
  fetchSharedDurationStandards,
  subscribeDurationStandards,
} from "../services/sharedExamDurationStandards";
import type { DurationStandardOverrides } from "../services/examDurationStandards";
import SkillEvidenceDrawer from "../components/skills/SkillEvidenceDrawer";
const categoryNames: Record<string, string> = {
  Routine: "一般檢查",
  CT: "CT",
  MRI: "MR",
  Sono: "超音波",
  Mammo: "乳房攝影",
};
const flagStyles = {
  data: "bg-slate-100 text-slate-600",
  mapping: "bg-slate-100 text-slate-600",
  opportunity: "bg-sky-50 text-sky-800",
  reference: "bg-teal-50 text-teal-800",
  attention: "bg-amber-50 text-amber-800",
};
const activeUsers = () =>
  db
    .getUsers()
    .filter((u) => u.isRadiographer && u.isActive !== false && !u.isPartTime)
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
export default function SkillDashboardPage({
  currentUser,
}: {
  currentUser: User;
}) {
  const [showDevelopmentGoals, setShowDevelopmentGoals] = useState(false);
  const [showMyContributions, setShowMyContributions] = useState(false);
  const [showGradeManagement, setShowGradeManagement] = useState(false);
  const [view, setView] = useState<"personal" | "team">("personal");
  const [people, setPeople] = useState(activeUsers),
    [version, setVersion] = useState(0);
  const [selectedUserId, setSelectedUserId] = useState(currentUser.id);
  const today = toLocalISOString(new Date());
  const cycles = db.getCycles();
  const periodTouched = useRef(false);
  const cycleConfigKey = JSON.stringify(cycles);
  const [cycleId, setCycleId] = useState(
    () => getRadiographerDefaultCycleSelection(today, db.getCycles()).cycleId,
  );
  useEffect(() => {
    if (!periodTouched.current) {
      setCycleId(getRadiographerDefaultCycleSelection(today, cycles).cycleId);
    }
  }, [cycleConfigKey, today]);
  const [customFrom, setCustomFrom] = useState(`${today.slice(0, 7)}-01`),
    [customTo, setCustomTo] = useState(today);
  const [personalRanges, setPersonalRanges] = useState(false),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("");
  const [drawer, setDrawer] = useState<{
    userId: string;
    skillId: string;
  } | null>(null);
  const [data, setData] = useState<SkillEvidenceData | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [standards, setStandards] = useState<DurationStandardOverrides | null>(
      null,
    ),
    [standardsError, setStandardsError] = useState("");
  const [refresh, setRefresh] = useState(0),
    [notice, setNotice] = useState("");
  const cache = useRef(
    new Map<string, { expires: number; value: SkillEvidenceData }>(),
  );
  useEffect(
    () =>
      db.subscribe(() => {
        setPeople(activeUsers());
        setVersion((v) => v + 1);
      }),
    [],
  );
  const manager = [UserRole.SYSTEM_ADMIN, UserRole.SUPERVISOR].includes(
    currentUser.role,
  );
  const canRead =
    manager ||
    !!currentUser.permissions?.includes(PERMISSIONS.VIEW_WORKLOAD_STATS);
  const selected = people.find((u) => u.id === selectedUserId) || people[0];
  const visiblePeople = view === "team" ? people : selected ? [selected] : [];
  const cycle = cycles.find((c) => c.id === cycleId);
  const usePersonal = personalRanges && Boolean(cycle);
  const baseRange = {
    startDate: cycle?.startDate || customFrom,
    endDate: cycle?.endDate || customTo,
  };
  const monthKey = cycle ? getRadiographerCycleMonthKey(cycle) : "";
  const ranges = Object.fromEntries(
    visiblePeople.map((user) => [
      user.id,
      usePersonal && monthKey
        ? user.personalCycles?.[monthKey] || baseRange
        : baseRange,
    ]),
  ) as Record<string, SkillRange>;
  const initialRange = visiblePeople.length ? ranges[visiblePeople[0].id] : baseRange;
  const queryRange = {
    startDate: visiblePeople.reduce(
      (min, user) =>
        ranges[user.id].startDate < min ? ranges[user.id].startDate : min,
      initialRange.startDate,
    ),
    endDate: visiblePeople.reduce(
      (max, user) =>
        ranges[user.id].endDate > max ? ranges[user.id].endDate : max,
      initialRange.endDate,
    ),
  };
  const queryTo = queryRange.endDate > today ? today : queryRange.endDate;
  const rangeValid =
    isSkillRangeValid(baseRange) &&
    Object.values(ranges).every(isSkillRangeValid) &&
    isSkillRangeValid(queryRange);
  const names = [...new Set(visiblePeople.map((u) => u.name))].sort();
  const scopeKey = JSON.stringify([
    currentUser.authUserId,
    currentUser.role,
    [...(currentUser.permissions || [])].sort(),
    queryRange.startDate,
    queryTo,
    names,
    canRead,
  ]);
  const [loadedKey, setLoadedKey] = useState("");
  useEffect(() => {
    const controller=new AbortController();let pending:Promise<void>|null=null,pendingEpoch=-1;
    setData(null);setLoadedKey('');setError('');
    if(!canRead||!rangeValid||!names.length||queryRange.startDate>queryTo){setLoading(false);return()=>controller.abort();}
    const load=()=>{
      const epoch=db.getPageReadEpoch();if(pending&&pendingEpoch===epoch)return pending;pendingEpoch=epoch;setLoading(true);setError('');setLoadedKey('');
      pending=fetchSkillEvidenceData(queryRange.startDate,queryTo,names,currentUser.authUserId,controller.signal).then(result=>{
        if(controller.signal.aborted||epoch!==db.getPageReadEpoch())return;
        if(cache.current.size>=4)cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(scopeKey,{value:result,expires:Date.now()+5*60_000});setData(result);setLoadedKey(scopeKey);
      }).catch(error=>{if(!controller.signal.aborted&&epoch===db.getPageReadEpoch()){setError(error.message||'技能證據讀取失敗。');throw error;}}).finally(()=>{if(pendingEpoch===epoch)pending=null;if(!controller.signal.aborted&&epoch===db.getPageReadEpoch())setLoading(false);});return pending;
    };
    const cached=cache.current.get(scopeKey);
    if(cached&&cached.expires>Date.now()){setData(cached.value);setLoadedKey(scopeKey);setLoading(false);}else void load().catch(()=>{});
    const unregister=db.registerPageRefresher(load,()=>true,["daily","teaching","staff","roster"]);return()=>{controller.abort();unregister();};
  },[scopeKey,refresh,rangeValid]);
  useEffect(()=>{
    if(!canRead){setStandards(null);return;}
    let active=true,pending:Promise<void>|null=null,pendingEpoch=-1;setStandards(null);setStandardsError('');
    const reload=()=>{
      const epoch=db.getPageReadEpoch();if(pending&&pendingEpoch===epoch)return pending;pendingEpoch=epoch;
      pending=fetchSharedDurationStandards().then(result=>{if(active&&epoch===db.getPageReadEpoch()){setStandards(result);setStandardsError('');}}).catch(error=>{if(active&&epoch===db.getPageReadEpoch()){setStandards(null);setStandardsError('排程標準讀取失敗，已暫停標準時間比較。');throw error;}}).finally(()=>{if(pendingEpoch===epoch)pending=null;});return pending;
    };
    void reload().catch(()=>{});const unsubscribe=subscribeDurationStandards(()=>{void reload().catch(()=>{});}),unregister=db.registerPageRefresher(reload,()=>true,[]);
    return()=>{active=false;unsubscribe();unregister();};
  },[canRead,currentUser.authUserId,refresh]);
  const loaded = loadedKey === scopeKey && !!data && !error;
  const rangesKey = JSON.stringify(ranges);
  const evidence = useMemo(
    () =>
      Object.fromEntries(
        visiblePeople.map((user) => {
          const ambiguous =
            people.filter((person) => person.name === user.name).length > 1;
          const items = buildUserSkillEvidence(
            user,
            ranges[user.id],
            loaded ? data!.workload : [],
            loaded ? data!.rows : [],
            loaded ? data!.days : [],
            today,
            loaded && !ambiguous,
            standards,
          );
          if (ambiguous)
            for (const item of items)
              item.note =
                "同名人員的工作量目前無法唯一歸屬，請先確認人員對照；暫不顯示實作數字。";
          return [user.id, items];
        }),
      ),
    [
      people,
      selected?.id,
      view,
      rangesKey,
      data,
      loaded,
      standards,
      today,
      version,
    ],
  );
  const skills = RADIOGRAPHER_SKILLS.filter(
    (skill) => !category || skill.category === category,
  );
  const filteredPeople = visiblePeople.filter(
    (user) =>
      !search ||
      [user.name, user.alias].some((value) => value?.includes(search)),
  );
  const selectedEvidence = drawer
    ? evidence[drawer.userId]?.find((e) => e.skill.id === drawer.skillId)
    : undefined;
  const drawerUser = people.find((u) => u.id === drawer?.userId);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const reload = () => {
    cache.current.clear();
    setRefresh((n) => n + 1);
  };
  const copy = async () => {
    const lines = [
      "放射師技能與實作概況",
      `${baseRange.startDate}～${baseRange.endDate}`,
      usePersonal
        ? "依個人週期；不同日期範圍不直接比較"
        : "同一期間；全院區彙總",
      "依姓名排列；技能涵蓋率不是能力評分。",
    ];
    for (const user of filteredPeople) {
      const cover = getSkillCoverage(user);
      lines.push("", `${user.name}｜具備 ${cover.count}／${cover.total} 項`);
      for (const e of evidence[user.id] || []) {
        if (category && e.skill.category !== category) continue;
        lines.push(
          `${e.skill.id} ${e.skill.name}：${statusLabels[e.status]}｜${e.loaded ? evidenceLabels[e.flag] : "證據待補"}${e.mapping.direct && e.loaded ? `｜已同步 ${e.quantity} 件` : ""}`,
        );
      }
    }
    lines.push("", "品質尚待覆核，資料不作自動升降級依據。");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setNotice("已複製技能與實作概況。");
    } catch {
      setNotice("瀏覽器無法存取剪貼簿，請改用 HTTPS 網頁後重試。");
    }
  };
  return (
    <div className="h-full flex flex-col bg-slate-50 text-slate-800">
      <header className="bg-white border-b border-slate-200 px-4 md:px-8 py-5 flex flex-wrap gap-4 justify-between items-center">
        <div>
          <h1 className="text-xl font-bold">放射師技能與培育</h1>
          <p className="text-sm text-slate-500 mt-1">
            資格、近期實作與資料完整性並列，支持排班與培育討論。
          </p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1 gap-1">
          {(["personal", "team"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setView(tab);
                setDrawer(null);
              }}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold ${view === tab ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
            >
              {tab === "personal" ? (
                <UserRound size={16} />
              ) : (
                <Users size={16} />
              )}{" "}
              {tab === "personal" ? "個人技能檔案" : "團隊技能矩陣"}
            </button>
          ))}
        </div>
      </header>
      <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 space-y-5">
        <section className="bg-white rounded-xl border p-4 flex flex-wrap gap-3 items-center">
          <label className="text-sm font-semibold">
            統計期間{" "}
            <select
              aria-label="技能證據週期"
              value={cycleId}
              onChange={(e) => {
                periodTouched.current = true;
                  setCycleId(e.target.value);
                setDrawer(null);
              }}
              className="ml-2 border rounded-lg p-2"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="rolling">自訂日期</option>
            </select>
          </label>
          {cycleId === "rolling" && (
            <>
              <input
                aria-label="證據開始日期"
                type="date"
                value={customFrom}
                onChange={(e) => { periodTouched.current = true; setCustomFrom(e.target.value); }}
                className="border rounded-lg p-2"
              />
              <span>～</span>
              <input
                aria-label="證據結束日期"
                type="date"
                value={customTo}
                onChange={(e) => { periodTouched.current = true; setCustomTo(e.target.value); }}
                className="border rounded-lg p-2"
              />
            </>
          )}
          <label className="text-sm flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!cycle}
              checked={usePersonal}
              onChange={(e) => setPersonalRanges(e.target.checked)}
            />
            依個人週期
          </label>
          <button
            onClick={reload}
            disabled={loading || !canRead}
            className="ml-auto flex items-center gap-2 border rounded-lg px-3 py-2 text-sm disabled:opacity-40"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            更新證據
          </button>
        </section>
        <div><button type="button" onClick={() => setShowDevelopmentGoals(v => !v)} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-800">{showDevelopmentGoals ? "收合培育待辦" : "培育待辦與複評追蹤"}</button></div>
        {currentUser.isRadiographer && <div><button type="button" onClick={() => setShowMyContributions(v => !v)} className="rounded-lg border border-teal-200 bg-white px-3 py-2 text-sm font-semibold text-teal-800">我的貢獻事件紀錄</button></div>}
        {showMyContributions && currentUser.isRadiographer && <ContributionLedger key={`${currentUser.authUserId}:${currentUser.id}:${baseRange.startDate}:${baseRange.endDate}`} staff={currentUser} currentUser={currentUser} range={{ staffId: currentUser.id, from: baseRange.startDate, to: baseRange.endDate }} />}
        {(manager || currentUser.isRadiographer) && <div><button type="button" onClick={() => setShowGradeManagement(v => !v)} className="rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-800">職等資格與人工核定</button></div>}
        {showGradeManagement && (manager || currentUser.isRadiographer) && <GradeManagement key={`${currentUser.id}:${currentUser.authUserId}`} people={people} currentUser={currentUser} />}
        {showDevelopmentGoals && <SkillDevelopmentGoals key={`${currentUser.id}:${currentUser.authUserId}`} people={people} currentUser={currentUser} onOpen={(userId, skillId) => { setSelectedUserId(userId); setView("personal"); setDrawer({ userId, skillId }); }} />}
        <p className="text-xs text-slate-500">
          {baseRange.startDate}～{baseRange.endDate}｜只統計至 {today}
          ｜工作量為全院區彙總。
          {usePersonal
            ? "各人起訖日不同，請勿直接比較總量。"
            : "全科以相同日期範圍檢視。"}{" "}
          技能狀態為目前設定，實作證據依所選期間。展開明細不會重新下載資料。
        </p>
        {!canRead && (
          <p className="rounded-xl bg-slate-100 p-4 text-sm">
            此帳號尚未開放工作量與耗時檢視；可查看既有技能設定，證據不會顯示為零。
          </p>
        )}
        {!rangeValid && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            請選擇有效日期，個人與整體查詢範圍不可超過 366 天。
          </p>
        )}
        {queryRange.startDate > today && (
          <p className="rounded-xl bg-sky-50 p-4 text-sm">
            此期間尚未開始，沒有本期實作證據。
          </p>
        )}
        {loading && (
          <p role="status" className="text-sm text-blue-700">
            正在載入工作量與耗時證據…
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
            <button className="ml-3 underline" onClick={reload}>
              重試
            </button>
          </div>
        )}
        {standardsError && (
          <p
            role="alert"
            className="text-sm text-amber-800 bg-amber-50 rounded-xl p-4"
          >
            {standardsError}
          </p>
        )}
        <div className="flex flex-wrap gap-3 items-center">
          {view === "personal" ? (
            <label className="text-sm font-bold">
              檢視人員{" "}
              <select
                aria-label="檢視技能人員"
                value={selected?.id || ""}
                onChange={(e) => {
                  setSelectedUserId(e.target.value);
                  setDrawer(null);
                }}
                className="ml-2 border rounded-lg p-2 bg-white"
              >
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input
              aria-label="搜尋技能人員"
              placeholder="搜尋姓名或簡稱"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border rounded-lg p-2 text-sm"
            />
          )}
          <select
            aria-label="技能類別"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="border rounded-lg p-2 text-sm"
          >
            <option value="">全部技能</option>
            {SKILL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {categoryNames[cat]}
              </option>
            ))}
          </select>
          <button
            onClick={copy}
            disabled={loading || !filteredPeople.length}
            className="ml-auto flex items-center gap-2 border rounded-lg bg-white p-2 text-sm disabled:opacity-40"
          >
            <Copy size={15} />
            LINE 複製概況
          </button>
        </div>
        {view === "personal" && selected && (
          <section className="bg-white rounded-xl border p-5 flex flex-wrap gap-5 items-center">
            <div>
              <h2 className="text-xl font-bold">{selected.name}</h2>
              <p className="text-sm text-slate-500">既有技能認定與近期證據</p>
            </div>
            <div className="ml-auto">
              <p className="text-sm text-slate-500">技能涵蓋率</p>
              <strong className="text-2xl text-blue-800">
                {getSkillCoverage(selected).count}／
                {getSkillCoverage(selected).total} 項
              </strong>
              <span className="text-sm ml-2 text-slate-500">
                {getSkillCoverage(selected).rate}%
              </span>
            </div>
            <p className="w-full text-xs text-slate-500">
              涵蓋率表示技能廣度，不代表熟練程度或整體等級。資格與 Level 1～10
              不會由件數或耗時自動變更。
            </p>
          </section>
        )}
        {!people.length && (
          <p className="rounded-xl bg-white border p-6 text-slate-500">
            目前沒有符合範圍的在職放射師。
          </p>
        )}
        {view === "personal" && selected ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(evidence[selected.id] || [])
              .filter((e) => !category || e.skill.category === category)
              .map((e) => (
                <button
                  key={e.skill.id}
                  onClick={() =>
                    setDrawer({ userId: selected.id, skillId: e.skill.id })
                  }
                  className="text-left bg-white border rounded-xl p-5 hover:border-blue-400 focus:ring-2 focus:ring-blue-300 space-y-3"
                >
                  <div className="flex justify-between gap-3">
                    <h3 className="font-bold">
                      {e.skill.id} {e.skill.name}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {categoryNames[e.skill.category]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="text-xs bg-blue-50 text-blue-800 rounded-full px-2 py-1">
                      {statusLabels[e.status]}
                    </span>
                    <span
                      className={`text-xs rounded-full px-2 py-1 ${flagStyles[e.flag]}`}
                    >
                      {evidenceLabels[e.flag]}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">
                    {!e.loaded
                      ? "證據尚未完整載入"
                      : e.mapping.direct
                        ? `已同步工作量 ${e.quantity.toLocaleString()} 件`
                        : "相關檢查量可參考，技能實績待對照"}
                  </p>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {e.note}
                  </p>
                  <span className="flex items-center gap-1 text-sm font-semibold text-blue-700">
                    查看分項量與耗時 <ChevronRight size={14} />
                  </span>
                </button>
              ))}
          </div>
        ) : (
          view === "team" && (
            <section className="bg-white border rounded-xl overflow-hidden">
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="sticky left-0 bg-slate-50 text-left p-3 min-w-28">
                        人員
                      </th>
                      {skills.map((skill) => (
                        <th key={skill.id} className="p-3 min-w-28 text-center">
                          <span className="block font-bold">{skill.id}</span>
                          <span className="font-normal text-xs text-slate-500">
                            {skill.name}
                          </span>
                        </th>
                      ))}
                      <th className="p-3 min-w-24">技能涵蓋</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPeople.map((user) => (
                      <tr key={user.id} className="border-t">
                        <th className="sticky left-0 bg-white p-3 text-left whitespace-nowrap">
                          {user.name}
                        </th>
                        {skills.map((skill) => {
                          const e = evidence[user.id]?.find(
                            (item) => item.skill.id === skill.id,
                          );
                          return (
                            <td key={skill.id} className="p-1">
                              {e && (
                                <button
                                  aria-label={`${user.name} ${skill.name} 證據明細`}
                                  onClick={() =>
                                    setDrawer({
                                      userId: user.id,
                                      skillId: skill.id,
                                    })
                                  }
                                  className="w-full rounded-lg p-2 hover:bg-slate-50 focus:ring-2 focus:ring-blue-300 text-center"
                                >
                                  <span
                                    className={`block text-xs font-bold ${e.status === "qualified" ? "text-blue-800" : e.status === "learning" ? "text-amber-800" : "text-slate-400"}`}
                                  >
                                    {statusLabels[e.status]}
                                  </span>
                                  <span
                                    className={`inline-block mt-1 text-xs rounded px-1.5 py-0.5 ${flagStyles[e.flag]}`}
                                  >
                                    {evidenceLabels[e.flag]}
                                  </span>
                                </button>
                              )}
                            </td>
                          );
                        })}
                        <td className="p-3 text-center tabular-nums">
                          {getSkillCoverage(user).count}／
                          {getSkillCoverage(user).total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        )}
        <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <Info size={16} className="shrink-0" />
          本頁沒有快慢排名。品質與帶教資格請查看技能明細的人工覆核紀錄；「機會待了解」是安排練習與核對資料的提醒，不是降級。統計標準時間與
          SF 工作量點值分開使用。
        </p>
        {notice && (
          <p role="status" className="text-sm text-blue-700">
            {notice}
          </p>
        )}
      </main>
      {selectedEvidence && drawerUser && (
        <SkillEvidenceDrawer
          name={drawerUser.name}
          staff={drawerUser} currentUser={currentUser} people={people}
          evidence={selectedEvidence}
          onClose={closeDrawer}
        />
      )}
    </div>
  );
}
