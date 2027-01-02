import WorkloadTraceDialog,{type WorkloadTraceTab} from "../components/workload/WorkloadTraceDialog";
import {sumWorkloadUnits,workloadUnitBreakdown,type TeachingTrace,type WorkdayTrace} from "../services/workloadTrace";
import {beginReportExport,reportReadLabel} from "../services/reportExportGuard";
import GradeManagement from "../components/grades/GradeManagement";
import { useRadiographerGradeLabels } from "../hooks/useRadiographerGradeLabels";
import { fetchGradeSummary, gradeError } from "../services/radiographerGradeData";
import { canReadGrades, effectiveGrade, type GradeSummaryRecord } from "../services/radiographerGrades";
import ContributionTrialPanel from "../components/workload/ContributionTrialPanel";
import { moveMonthlyNameFirst, emphasizeMonthlyNames, writeSkillReviewMatrix, optimizeMonthlyReadability, setMonthlyReportTitle, placeMonthlyAgeBeforeName } from "../services/monthlyReportLayout";
import TalentContribution from "../components/workload/TalentContribution";
import { buildSkillReport, contributionPerDay } from "../services/radiographerSkillReport";
import MonthlyReportOrder from "../components/workload/MonthlyReportOrder";
import { applyMonthlyOrder, applyMonthlyClassOrder, readMonthlyOrder } from "../services/monthlyReportOrder";
import { getAutomaticTeachingRemainder } from "../services/radiographerTeachingRemainder";
import { getRadiographerCycleForMonth, getRadiographerCycleMonthKey, getRadiographerDefaultCycleSelection } from "../services/radiographerCycleDates";
import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  User,
  StationDefault,
  SPECIAL_ROLES,
  RadiographerDailyWorkload,
  RadiographerMonthlyReportItemKind,
  RadiographerMonthlyReportSection,
} from "../types";
import { db } from "../services/store";
import {
  buildChangedDailyWorkloadRecords,
  isDailyWorkloadFieldApplicableToCycle,
  mergeDailyWorkloadRecords,
} from "../services/radiographerDailyWorkload";
import {
  BarChart3,
  FileSpreadsheet,
  Edit3,
  Save,
  X,
  UploadCloud,
  Tag,
  MessageSquare,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Check,
  Plus,
  Info,
  Copy,
} from "lucide-react";
import { loadExcelJS } from "../services/exportLibraries";
import { downloadExcelBuffer, finalizeExcelWorksheet, initializeExcelWorkbook, styleExcelTitle } from "../services/excelReportUtils";
import { isUserOnEmploymentPause, generateUUID, toLocalISOString } from "../services/utils";
import { addTenureColumn, addMonthlyReportColumn, formatTenureOnDate, tenureMonthsOnDate, compareTenureWorkload } from "../services/radiographerTenure";
import { calculateAgeOnDate } from "../services/radiographerAge";
import { fetchRadiographerBirthDates } from "../services/radiographerPrivateProfile";
import { DailyDetailsModal } from "../components/dashboard/DailyDetailsModal";
import { canTeachLearningCategory, isUltrasoundStationLearning } from "../services/radiographerLearning";
import {
  getAutomaticMrTeachingAmount,
  normalizeMrTeachingAmount,
} from "../services/radiographerMrTeaching";
import {
  fetchTeachingAllocationsByRange,
  getTeachingCategoryForField,
  RadiographerTeachingAllocation,
  replaceTeachingAllocationsForStudent,
} from "../services/radiographerTeachingAllocations";
import {
  hasProtectedEditorSession,
  isProtectedEditorRole,
} from "../services/supabaseAuth";
import {
  cloneRadiographerMonthlyReportSections,
  DEFAULT_RADIOGRAPHER_MONTHLY_REPORT_SECTIONS,
  formatRadiographerMonthlyReportItem,
  formatRadiographerMonthlyReportSectionTitle,
  normalizeRadiographerMonthlyReportSections,
} from "../services/radiographerMonthlyReport";
import {
  excludeRowsFromRankedSheets,
  getRadiographerAssistantNames,
  orderMonthlySummaryRows,
} from "../services/radiographerWorkloadExport";

type WorkloadFieldKey =
  | "mr"
  | "mrLargeMale"
  | "mrLargeFemale"
  | "mrMedium"
  | "mrSmall"
  | "mrPostProcessing"
  | "us"
  | "usA"
  | "usBreast"
  | "usHeart"
  | "usThy"
  | "usCCA"
  | "usNeck"
  | "usPelvisFemale"
  | "usPelvisMale"
  | "usFibrosis"
  | "workDays"
  | "floorControl"
  | "assist"
  | "scheduler"
  | "ct"
  | "cta"
  | "ctaPostProcessing"
  | "dx"
  | "mg"
  | "bmd"
  | "reportTyping"
  | "proofreader"
  | "tsmcReport"
  | "mrTeaching"
  | "mrLargeMaleTeaching"
  | "mrLargeFemaleTeaching"
  | "mrMediumTeaching"
  | "mrSmallTeaching"
  | "usTeaching"
  | "usATeaching"
  | "usBreastTeaching"
  | "usHeartTeaching"
  | "usThyTeaching"
  | "usCCATeaching"
  | "usNeckTeaching"
  | "usPelvisFemaleTeaching"
  | "usPelvisMaleTeaching"
  | "usFibrosisTeaching"
  | "ctTeaching"
  | "dxTeaching"
  | "mgTeaching"
  | "bmdTeaching"
  | "ctaTeaching"
  | "floorControlOrders"
  | "floorControlPercentage";

const workloadFieldMeta: { key: WorkloadFieldKey; label: string }[] = [
  { key: "workDays", label: "上班天數" },
  { key: "floorControl", label: "場控(天)" },
  { key: "floorControlOrders", label: "場控醫令" },
  { key: "assist", label: "輔控" },
  { key: "scheduler", label: "排班" },
  { key: "mr", label: "MR醫令數(mr)" },
  { key: "mrLargeMale", label: "MR大男" },
  { key: "mrLargeFemale", label: "MR大女" },
  { key: "mrMedium", label: "MR中" },
  { key: "mrSmall", label: "MR小" },
  { key: "mrPostProcessing", label: "MR後處理" },
  { key: "us", label: "US" },
  { key: "usA", label: "腹" },
  { key: "usBreast", label: "乳" },
  { key: "usHeart", label: "心" },
  { key: "usThy", label: "甲" },
  { key: "usCCA", label: "頸動脈" },
  { key: "usNeck", label: "頸部" },
  { key: "usPelvisFemale", label: "P女" },
  { key: "usPelvisMale", label: "P男" },
  { key: "usFibrosis", label: "肝纖" },
  { key: "ct", label: "CT" },
  { key: "cta", label: "CTA" },
  { key: "ctaPostProcessing", label: "CT後處理" },
  { key: "dx", label: "DX" },
  { key: "mg", label: "MG" },
  { key: "bmd", label: "BMD" },
  { key: "reportTyping", label: "報告登打" },
  { key: "proofreader", label: "影像校對" },
  { key: "tsmcReport", label: "台積電報告" },
  { key: "mrTeaching", label: "MR教學" },
  { key: "mrLargeMaleTeaching", label: "MR大男教學" },
  { key: "mrLargeFemaleTeaching", label: "MR大女教學" },
  { key: "mrMediumTeaching", label: "MR中教學" },
  { key: "mrSmallTeaching", label: "MR小教學" },
  { key: "usTeaching", label: "US教學" },
  { key: "usATeaching", label: "腹教學" },
  { key: "usBreastTeaching", label: "乳教學" },
  { key: "usHeartTeaching", label: "心教學" },
  { key: "usThyTeaching", label: "甲教學" },
  { key: "usCCATeaching", label: "頸教學" },
  { key: "usNeckTeaching", label: "頸部教學" },
  { key: "usPelvisFemaleTeaching", label: "P女教學" },
  { key: "usPelvisMaleTeaching", label: "P男教學" },
  { key: "usFibrosisTeaching", label: "肝纖教學" },
  { key: "ctTeaching", label: "CT教學" },
  { key: "dxTeaching", label: "DX教學" },
  { key: "mgTeaching", label: "MG教學" },
  { key: "bmdTeaching", label: "BMD教學" },
  { key: "ctaTeaching", label: "CTA教學" },
  { key: "floorControlPercentage", label: "場控加權比例 (%)" },
];

const defaultWorkloadWeights: Record<WorkloadFieldKey, number> = {
  workDays: 0,
  floorControl: 1,
  floorControlOrders: 0,
  assist: 1,
  scheduler: 1,
  mr: 1,
  mrLargeMale: 1,
  mrLargeFemale: 1,
  mrMedium: 1,
  mrSmall: 1,
  mrPostProcessing: 1,
  us: 1,
  usA: 1,
  usBreast: 1,
  usHeart: 1,
  usThy: 1,
  usCCA: 1,
  usNeck: 1,
  usPelvisFemale: 1,
  usPelvisMale: 1,
  usFibrosis: 1,
  ct: 1,
  cta: 1,
  ctaPostProcessing: 1,
  dx: 1,
  mg: 1,
  bmd: 1,
  reportTyping: 1,
  proofreader: 1,
  tsmcReport: 1,
  mrTeaching: 1,
  mrLargeMaleTeaching: 1,
  mrLargeFemaleTeaching: 1,
  mrMediumTeaching: 1,
  mrSmallTeaching: 1,
  usTeaching: 1,
  usATeaching: 1,
  usBreastTeaching: 1,
  usHeartTeaching: 1,
  usThyTeaching: 1,
  usCCATeaching: 1,
  usNeckTeaching: 1,
  usPelvisFemaleTeaching: 1,
  usPelvisMaleTeaching: 1,
  usFibrosisTeaching: 1,
  ctTeaching: 1,
  dxTeaching: 1,
  mgTeaching: 1,
  bmdTeaching: 1,
  ctaTeaching: 1,
  floorControlPercentage: 12,
};

interface RadiographerWorkloadPageProps {
  currentUser: User;
}

const RadiographerWorkloadPage: React.FC<RadiographerWorkloadPageProps> = ({
  currentUser,
}) => {
  const [currentMonth, setCurrentMonth] = useState<string>(() =>
    getRadiographerDefaultCycleSelection(toLocalISOString(new Date()), db.getCycles()).monthKey,
  );

  useEffect(() => {
    const [y, m] = currentMonth.split("-").map(Number);
    db.loadDataForMonth(y, m).catch(()=>{});
  }, [currentMonth]);

  const [radiographers, setRadiographers] = useState<User[]>([]);
  const cycles = db.getCycles();
  const shifts = db.getShifts("", "");
  const cloudSchedule = db.getCloudScheduleEntries();
  const doctorShifts = db.doctorShifts;
  const workloads = db.workloads;

  const [isEditing, setIsEditing] = useState(false);
  const [estimationStartDate, setEstimationStartDate] = useState<string>("");
  const [includeEstimation, setIncludeEstimation] = useState<boolean>(true);
  const [editingData, setEditingData] = useState<Record<string, any>>({});
  const [lineExportMode, setLineExportMode] = useState<
    "ALL" | "ONSITE" | "REMOTE" | "TOTAL" | "TOTAL_AVG"
  >("ALL");
  const [importTarget, setImportTarget] =
    useState<WorkloadFieldKey>("reportTyping");
  const [weights, setWeights] = useState<Record<WorkloadFieldKey, number>>(
    () => ({
      ...defaultWorkloadWeights,
      ...(db.settings.radiographerWorkloadWeights || {}),
    }),
  );
  const [isSavingWeights, setIsSavingWeights] = useState(false);
  const [showWeights, setShowWeights] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showMonthlyReportEditor, setShowMonthlyReportEditor] = useState(false);
  const [isSavingMonthlyReport, setIsSavingMonthlyReport] = useState(false);
  const [monthlyReportSections, setMonthlyReportSections] = useState<
    RadiographerMonthlyReportSection[]
  >(() =>
    normalizeRadiographerMonthlyReportSections(
      db.settings.radiographerMonthlyReportSections,
    ),
  );

  // Sort
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Groups / classification
  const [showGroupPanel, setShowGroupPanel] = useState(false);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>(
    () => (db.settings as any).radiographerGroups || [],
  );
  const [groupAssignments, setGroupAssignments] = useState<
    Record<string, string>
  >(() => (db.settings as any).radiographerGroupAssignments || {});
  const [newGroupName, setNewGroupName] = useState("");

  // LINE copy feedback
  const [lineCopied, setLineCopied] = useState(false);
  const [traceSelection,setTraceSelection]=useState<{name:string;tab:WorkloadTraceTab;field?:string}|null>(null);
  const [lineExcludedNames, setLineExcludedNames] = useState<string[]>([]);
  const [hasInitializedLineExcluded, setHasInitializedLineExcluded] =
    useState(false);
  const [showLearningPointAllocation, setShowLearningPointAllocation] =
    useState(false);

  // 用來儲存「單日篩選」的狀態
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [cycleDailyData, setCycleDailyData] = useState<any[]>([]);
  const [trialWorkloadReady, setTrialWorkloadReady] = useState(false);
  const [reportRead,setReportRead]=useState({key:'',checkedAt:'',error:''});
  const reportScopeRef=useRef('');
  const workloadEditRef=useRef(false);workloadEditRef.current=isEditing;
  const weightDraftRef=useRef(false);
  useEffect(()=>{if(!isEditing&&db.isStatisticsSourceRefreshPending()&&db.getPageRecoveryStatus().blocked)void db.requestPageRecovery('manual');},[isEditing]);
  const settingsWeightRef=useRef(JSON.stringify(db.settings.radiographerWorkloadWeights||{}));
  const settingsGroupRef=useRef(JSON.stringify([(db.settings as any).radiographerGroups||[],(db.settings as any).radiographerGroupAssignments||{}]));
  const [savedTeachingAllocations, setSavedTeachingAllocations] = useState<
    RadiographerTeachingAllocation[]
  >([]);
  const [cycleDailyDataDebug, setCycleDailyDataDebug] = useState<string>("");
  const [refreshCycleDailyDataTrigger, setRefreshCycleDailyDataTrigger] = useState<number>(0);
  const [selectedRadiographerForDetails, setSelectedRadiographerForDetails] = useState<string | null>(null);
  const [hasTeachingAllocationWriteSession, setHasTeachingAllocationWriteSession] =
    useState(false);
  const canEditTeachingAllocations =
    isProtectedEditorRole(currentUser.role) &&
    hasTeachingAllocationWriteSession;

  useEffect(() => {
    let active = true;
    hasProtectedEditorSession(currentUser).then((hasSession) => {
      if (active) setHasTeachingAllocationWriteSession(hasSession);
    });
    return () => {
      active = false;
    };
  }, [currentUser]);

  useEffect(() => {
    if (!hasInitializedLineExcluded && radiographers.length > 0) {
      // 預設將放射師助理排除 (不再預設排除劉雅萍，以符合單日匯出需求)
      const assistants = radiographers
        .filter((r) => r.role === "RADIOGRAPHER_ASSISTANT")
        .map((r) => r.name);

      setLineExcludedNames([...assistants]);
      setHasInitializedLineExcluded(true);
    }
  }, [radiographers, hasInitializedLineExcluded]);

  const onsiteFieldKeys: WorkloadFieldKey[] = [
    "mr",
    "mrLargeMale",
    "mrLargeFemale",
    "mrMedium",
    "mrSmall",
    "mrPostProcessing",
    "us",
    "usA",
    "usBreast",
    "usHeart",
    "usThy",
    "usCCA",
    "usNeck",
    "usPelvisFemale",
    "usPelvisMale",
    "usFibrosis",
    "floorControl",
    "assist",
    "scheduler",
    "ct",
    "cta",
    "ctaPostProcessing",
    "dx",
    "mg",
    "bmd",
    "mrTeaching",
    "mrLargeMaleTeaching",
    "mrLargeFemaleTeaching",
    "mrMediumTeaching",
    "mrSmallTeaching",
    "usTeaching",
    "usATeaching",
    "usBreastTeaching",
    "usHeartTeaching",
    "usThyTeaching",
    "usCCATeaching",
    "usNeckTeaching",
    "usPelvisFemaleTeaching",
    "usPelvisMaleTeaching",
    "usFibrosisTeaching",
    "ctTeaching",
    "dxTeaching",
    "mgTeaching",
    "bmdTeaching",
    "ctaTeaching",
  ];

  const scheduleDerivedFieldKeys: WorkloadFieldKey[] = [
    "workDays",
    "floorControl",
    "assist",
    "scheduler",
  ];

  const computeScheduleFields = (userId: string) => {
    const user = db.getUsers().find(u => u.id === userId);
    const uCycle = user?.personalCycles?.[currentMonth];
    const uDates = uCycle ? buildDateRange(uCycle.startDate, uCycle.endDate) : generalDates;

    const userShifts = shifts.filter(
      (s) =>
        s.userId === userId &&
        uDates.includes(s.date) &&
        s.station !== StationDefault.UNASSIGNED &&
        s.station !== StationDefault.OFF &&
        s.station !== "休假",
    );

    const floorControl = userShifts.filter((shift) =>
      shift.station.includes("場控"),
    ).length;

    const assist = userShifts.filter(
      (shift) =>
        shift.specialRoles.includes(SPECIAL_ROLES.ASSIST) ||
        shift.station.includes("輔控") ||
        shift.station === "輔",
    ).length;

    const scheduler = userShifts.filter(
      (shift) =>
        shift.specialRoles.includes(SPECIAL_ROLES.SCHEDULER) ||
        shift.station.includes("排班"),
    ).length;

    return { floorControl, assist, scheduler };
  };

  const remoteFieldKeys: WorkloadFieldKey[] = [
    "reportTyping",
    "proofreader",
    "tsmcReport",
  ];

  const computeUnits = (row: any, keys: WorkloadFieldKey[]) => sumWorkloadUnits(row,keys,weights);

  const computeTotalUnits = (row: any) =>
    computeUnits(row, [...onsiteFieldKeys, ...remoteFieldKeys]);

  const getHeaderStyle = (field: WorkloadFieldKey) => {
    if (field === "ct" || field === "cta" || field === "ctaPostProcessing") {
      return "text-teal-600 bg-teal-50/50";
    }
    if (
      field === "floorControl" ||
      field === "assist" ||
      field === "scheduler"
    ) {
      return "text-slate-700 bg-slate-50/50";
    }
    if (field === "reportTyping") {
      return "text-indigo-600 bg-indigo-50/50";
    }
    if (field === "proofreader") {
      return "text-purple-600 bg-purple-50/50";
    }
    if (field === "tsmcReport") {
      return "text-orange-600 bg-orange-50/50";
    }
    return "";
  };

  const shouldRenderCategorySeparator = (field: WorkloadFieldKey) =>
    [
      "scheduler",
      "mrPostProcessing",
      "usFibrosis",
      "ctaPostProcessing",
      "bmd",
    ].includes(field);

  const buildDateRange = (startDate: string, endDate: string) => {
    const dates: string[] = [];
    const [sY, sM, sD] = startDate.split("-").map(Number);
    const [eY, eM, eD] = endDate.split("-").map(Number);
    const start = new Date(sY, sM - 1, sD);
    const end = new Date(eY, eM - 1, eD);

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(
        d.getFullYear() +
          "-" +
          String(d.getMonth() + 1).padStart(2, "0") +
          "-" +
          String(d.getDate()).padStart(2, "0"),
      );
    }
    return dates;
  };

  const { generalDates, reportDates } = useMemo(() => {
    const [year, month] = currentMonth.split("-").map(Number);

    // 根據 currentMonth 找出真正的「排班週期」範圍，而不是死板的整個月
    const targetCycle = getRadiographerCycleForMonth(currentMonth, cycles);

    let firstDay = `${currentMonth}-01`;
    let lastDay = `${currentMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;

    let prevMonth = month - 1;
    let prevYear = year;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear--;
    }

    let reportStart = `${prevYear}-${String(prevMonth).padStart(2, "0")}-26`;
    let reportEnd = `${year}-${String(month).padStart(2, "0")}-25`;

    if (targetCycle) {
      firstDay = targetCycle.startDate;
      lastDay = targetCycle.endDate;

      const rs = new Date(firstDay);
      rs.setDate(rs.getDate() - 5);
      const re = new Date(lastDay);
      re.setDate(re.getDate() - 5);

      reportStart = `${rs.getFullYear()}-${String(rs.getMonth() + 1).padStart(2, "0")}-${String(rs.getDate()).padStart(2, "0")}`;
      reportEnd = `${re.getFullYear()}-${String(re.getMonth() + 1).padStart(2, "0")}-${String(re.getDate()).padStart(2, "0")}`;
    }

    return {
      generalDates: buildDateRange(firstDay, lastDay),
      reportDates: buildDateRange(reportStart, reportEnd),
    };
  }, [currentMonth, cycles]);

  const hasWorkedInRange = (user: User, range: string[]) => {
    return shifts.some(
      (s) =>
        s.userId === user.id &&
        range.includes(s.date) &&
        s.station !== StationDefault.UNASSIGNED &&
        s.station !== StationDefault.OFF &&
        s.station !== "休假",
    );
  };

  const dailyWorkloadScopeKey=JSON.stringify([db.getPageReadEpoch(),generalDates[0],generalDates[generalDates.length-1],currentMonth,selectedDate,radiographers.map(person=>[person.id,person.personalCycles?.[currentMonth]])]);
  useEffect(()=>{
    let active=true,pending:Promise<void>|null=null,pendingEpoch=-1;
    const load=()=>{
      const epoch=db.getPageReadEpoch();if(pending&&pendingEpoch===epoch)return pending;pendingEpoch=epoch;setTrialWorkloadReady(false);setReportRead({key:"",checkedAt:"",error:""});
      if(!generalDates.length||!radiographers.length)return Promise.resolve();
      let minDate=generalDates[0],maxDate=generalDates[generalDates.length-1];
      for(const person of radiographers){const cycle=person.personalCycles?.[currentMonth];if(cycle?.startDate&&cycle.startDate<minDate)minDate=cycle.startDate;if(cycle?.endDate&&cycle.endDate>maxDate)maxDate=cycle.endDate;}
      if(selectedDate&&selectedDate<minDate)minDate=selectedDate;if(selectedDate&&selectedDate>maxDate)maxDate=selectedDate;
      const start=new Date(minDate+'T12:00:00');start.setDate(start.getDate()-5);const fetchFrom=toLocalISOString(start);
      pending=(async()=>{const [year,month]=currentMonth.split('-').map(Number);await db.loadDataForMonth(year,month,{requireComplete:true});await db.loadStatisticsRanges('radiographer',[{startDate:fetchFrom,endDate:maxDate}],refreshCycleDailyDataTrigger>0);return Promise.all([db.fetchDailyWorkloadsByRange(fetchFrom,maxDate),fetchTeachingAllocationsByRange(fetchFrom,maxDate)]);})().then(([daily,teaching])=>{
        if(!active||epoch!==db.getPageReadEpoch())return;setCycleDailyData(daily);setSavedTeachingAllocations(teaching);setTrialWorkloadReady(true);setReportRead({key:dailyWorkloadScopeKey,checkedAt:new Date().toISOString(),error:""});setCycleDailyDataDebug(`Success: fetched ${daily.length} rows, range: ${minDate} to ${maxDate}`);
      }).catch(error=>{if(active&&epoch===db.getPageReadEpoch()){setCycleDailyDataDebug(`Error: ${error.message}, range: ${minDate} to ${maxDate}`);setTrialWorkloadReady(false);setReportRead({key:"",checkedAt:"",error:error.message||"讀取失敗"});throw error;}}).finally(()=>{if(pendingEpoch===epoch)pending=null;});return pending;
    };
    void load().catch(()=>{});const unregister=db.registerPageRefresher(load,()=>!workloadEditRef.current,["daily","teaching","monthly","staff","roster"]);return()=>{active=false;unregister();};
  },[dailyWorkloadScopeKey,refreshCycleDailyDataTrigger]);

  useEffect(() => {
    const refreshData = () => {
      const weightSignature=JSON.stringify(db.settings.radiographerWorkloadWeights||{});
      if(weightSignature!==settingsWeightRef.current&&!weightDraftRef.current){settingsWeightRef.current=weightSignature;setWeights({...defaultWorkloadWeights,...db.settings.radiographerWorkloadWeights});}
      const groupSignature=JSON.stringify([(db.settings as any).radiographerGroups||[],(db.settings as any).radiographerGroupAssignments||{}]);
      if(groupSignature!==settingsGroupRef.current){settingsGroupRef.current=groupSignature;setGroups((db.settings as any).radiographerGroups||[]);setGroupAssignments((db.settings as any).radiographerGroupAssignments||{});}
      setRadiographers(
        db
          .getUsers()
          .filter(
            (u) => {
              const uCycle = u.personalCycles?.[currentMonth];
              const uDates = uCycle ? buildDateRange(uCycle.startDate, uCycle.endDate) : generalDates;
              return (
                u.isRadiographer === true &&
                !u.isPartTime &&
                (u.isActive !== false || hasWorkedInRange(u, uDates)) &&
                (!uDates.some((date) => isUserOnEmploymentPause(u, date)) ||
                  hasWorkedInRange(u, uDates))
              );
            }
          ),
      );
    };
    refreshData();
    return db.subscribe(refreshData);
  }, [generalDates]);

  const computeDailyTotalWeightedOrders = useCallback((date: string) => {
    const dStats = (db.settings as any).dailyStats?.[date];
    if (dStats && typeof dStats.total_weighted_orders === "number" && dStats.total_weighted_orders > 0) {
      return dStats.total_weighted_orders;
    }
    let total = 0;
    cycleDailyData.filter(d => d.date === date).forEach(d => {
      total += (d.mr || 0);
      total += (d.us || 0);
      total += (d.ct || 0);
      total += (d.dx || 0);
      total += (d.mg || 0);
      total += (d.bmd || 0);
      total += (d.cta || 0) * 3; // CTA is weighted 3
    });
    return total;
  }, [db.settings, cycleDailyData]);

  const workloadData = useMemo(() => {
    // 1. 自動分配教學點數：根據學生的排班與老師的搭班情況，按比例把學生的業績分配給指導老師
    const teachingAllocations: Record<string, Record<string, number>> = {};
    const teachingTrace:Record<string,TeachingTrace[]>={};
    const traceShiftsByDay=new Map<string,typeof shifts>();
    for(const shift of shifts){const key=JSON.stringify([shift.userId,shift.date]);const records=traceShiftsByDay.get(key);if(records)records.push(shift);else traceShiftsByDay.set(key,[shift]);}
    const learningDates: Record<string, Record<string, Set<string>>> = {};
    const teachingDates: Record<string, Record<string, Set<string>>> = {};
    const manuallyAllocatedStudentDays = new Set<string>();
    const manuallyAllocatedAmounts = new Map<string, number>();
    const manualMrAssignments = new Map<string, RadiographerTeachingAllocation[]>();

    const isLearningCat = (user: any, cat: string, shiftDate: string, station: string) => {
      if (cat === "超音波") {
        return isUltrasoundStationLearning(user, station, shiftDate);
      }
      const allCaps = [
        ...(user.learningCapabilities || []),
        ...(user.capabilities || []),
      ];
      if (allCaps.length === 0) return false;

      let matches = [];
      if (cat === "MR")
        matches = allCaps.filter((c: string) => c && c.startsWith("MR"));
      else if (cat === "CT")
        matches = allCaps.filter((c: string) => c && c.startsWith("CT"));
      else matches = allCaps.filter((c: string) => c && c.includes(cat));

      return matches.some((cap: string) => {
        const isExplicitLearning = user.learningCapabilities?.includes(cap);
        const schedDate = user.learningSchedules?.[cap];

        if (isExplicitLearning) {
          return !schedDate || shiftDate <= schedDate;
        } else {
          // 在獨立作業中，但如果系統留有畢業日期紀錄，且班表日期在該日期之前，則視為歷史學習！
          return schedDate && shiftDate <= schedDate;
        }
      });
    };

    const isStationCat = (station: string, cat: string) => {
      if (!station) return false;
      if (cat === "超音波")
        return station.startsWith("US") || station.includes("超音波");
      if (cat === "MR") return station.startsWith("MR");
      if (cat === "CT") return station.startsWith("CT");
      return station.includes(cat);
    };

    // 精確分配優先於排班推算。每筆數量只計入被指定的老師，不再平均分給同場人員。
    savedTeachingAllocations.forEach((allocation) => {
      if (selectedDate && allocation.date !== selectedDate) return;
      const student = radiographers.find(
        (candidate) => candidate.id === allocation.studentUserId,
      );
      const teacher = radiographers.find(
        (candidate) => candidate.id === allocation.teacherUserId,
      );
      if (!student || !teacher) return;

      const studentCycle = student.personalCycles?.[currentMonth];
      const studentDates = studentCycle
        ? buildDateRange(studentCycle.startDate, studentCycle.endDate)
        : generalDates;
      if (!studentDates.includes(allocation.date)) return;

      const category = getTeachingCategoryForField(allocation.workloadField);
      manuallyAllocatedStudentDays.add(
        `${allocation.studentUserId}|${allocation.date}|${category}`,
      );
      const fieldKey = `${allocation.studentUserId}|${allocation.date}|${allocation.workloadField}`;
      manuallyAllocatedAmounts.set(fieldKey, (manuallyAllocatedAmounts.get(fieldKey) || 0) + allocation.amount);
      if (category === "MR") {
        const key = `${allocation.studentUserId}|${allocation.date}`;
        manualMrAssignments.set(key, [
          ...(manualMrAssignments.get(key) || []),
          allocation,
        ]);
      }

      if (!learningDates[student.id]) learningDates[student.id] = {};
      if (!learningDates[student.id][category]) {
        learningDates[student.id][category] = new Set();
      }
      learningDates[student.id][category].add(allocation.date);

      if (!teachingDates[teacher.id]) teachingDates[teacher.id] = {};
      if (!teachingDates[teacher.id][category]) {
        teachingDates[teacher.id][category] = new Set();
      }
      teachingDates[teacher.id][category].add(allocation.date);

      const teachingFieldKey = `${allocation.workloadField}Teaching`;
      if (!teachingAllocations[teacher.id]) teachingAllocations[teacher.id] = {};
      teachingAllocations[teacher.id][teachingFieldKey] =
        (teachingAllocations[teacher.id][teachingFieldKey] || 0) +
        allocation.amount;
      (teachingTrace[teacher.id] ||= []).push({date:allocation.date,student:student.name,field:allocation.workloadField,amount:allocation.amount,source:"人工分配"});
    });

    radiographers.forEach((student) => {
      const studentCycle = student.personalCycles?.[currentMonth];
      const studentDates = studentCycle ? buildDateRange(studentCycle.startDate, studentCycle.endDate) : generalDates;
      const studentShifts = shifts.filter(
        (s) =>
          s.userId === student.id &&
          generalDates.includes(s.date) &&
          (!estimationStartDate || s.date <= estimationStartDate || includeEstimation) &&
          s.station !== StationDefault.UNASSIGNED &&
          s.station !== StationDefault.OFF &&
          s.station !== "休假",
      );

      const studentWorkloads = workloads.filter(
        (w) => w.radiographerName === student.name && w.date === currentMonth,
      );
      const sw = studentWorkloads.length > 0 ? studentWorkloads[0] : null;

      const stationCategories = ["MR", "CT", "超音波", "DX", "MG", "BMD"];

      stationCategories.forEach((cat) => {
        const processedDates = new Set<string>();

        studentShifts.forEach((shift) => {
          if (isStationCat(shift.station, cat) || (shift.learningStation && isStationCat(shift.learningStation, cat))) {
            if (processedDates.has(shift.date)) return;
            processedDates.add(shift.date);

            const explicitLearning = shift.learningStation && isStationCat(shift.learningStation, cat);
            const isLearning = explicitLearning || isLearningCat(student, cat, shift.date, shift.station);

            if (isLearning) {
              const inStudentCycle = studentDates.includes(shift.date);
              if (inStudentCycle) {
                if (!selectedDate || shift.date === selectedDate) {
                  if (!learningDates[student.id]) learningDates[student.id] = {};
                  if (!learningDates[student.id][cat])
                    learningDates[student.id][cat] = new Set();
                  learningDates[student.id][cat].add(shift.date);
                }
              }

              let teachersOnSameDay: any[] = [];
              let weightPerTeacher = 0;

              if (explicitLearning && shift.learningTeacherId) {
                // 有明確指定指導老師，直接灌給該老師
                const explicitTeacher = radiographers.find(r => r.id === shift.learningTeacherId);
                const teacherIsWorking = shifts.some(
                  (teacherShift) =>
                    teacherShift.userId === shift.learningTeacherId &&
                    teacherShift.date === shift.date &&
                    teacherShift.station !== StationDefault.OFF &&
                    teacherShift.station !== StationDefault.UNASSIGNED &&
                    teacherShift.station !== "休假",
                );
                if (
                  explicitTeacher &&
                  teacherIsWorking &&
                  canTeachLearningCategory(explicitTeacher, cat, shift.date)
                ) {
                  // 確認該老師在這天有在老師的個人週期內
                  const teacherCycle = explicitTeacher.personalCycles?.[currentMonth];
                  const teacherDates = teacherCycle ? buildDateRange(teacherCycle.startDate, teacherCycle.endDate) : generalDates;
                  if (teacherDates.includes(shift.date)) {
                    teachersOnSameDay = [explicitTeacher];
                    weightPerTeacher = 1; // 100% 點數給這位老師
                  }
                }
              } else {
                // 傳統邏輯：根據當天的崗位去找老師
                const studentStations = studentShifts
                  .filter(
                    (s) => (s.date === shift.date && isStationCat(s.station, cat)) || (s.date === shift.date && s.learningStation && isStationCat(s.learningStation, cat)),
                  )
                  .map((s) => s.learningStation && isStationCat(s.learningStation, cat) ? s.learningStation : s.station);

                teachersOnSameDay = radiographers.filter((r) => {
                  if (r.id === student.id) return false;
                  const teacherShiftsForDate = shifts.filter(
                    (s) => s.userId === r.id && s.date === shift.date,
                  );
                  if (teacherShiftsForDate.length === 0) return false;

                  // 老師的這天必須在老師「當前查詢月份的個人週期」內
                  const teacherCycle = r.personalCycles?.[currentMonth];
                  const teacherDates = teacherCycle ? buildDateRange(teacherCycle.startDate, teacherCycle.endDate) : generalDates;
                  if (!teacherDates.includes(shift.date)) return false;

                  // 老師必須跟學生在至少一個「完全相同」的崗位上
                  const hasMatchingStation = teacherShiftsForDate.some((ts) =>
                    studentStations.includes(ts.station),
                  );
                  if (!hasMatchingStation) return false;

                  const teacherIsLearning = isLearningCat(r, cat, shift.date, shift.station);
                  return !teacherIsLearning &&
                    (cat !== "MR" || canTeachLearningCategory(r, cat, shift.date));
                });
                if (teachersOnSameDay.length > 0) {
                  weightPerTeacher = 1 / teachersOnSameDay.length;
                }
              }

              const mrAssignments = manualMrAssignments.get(`${student.id}|${shift.date}`) || [];
              if (cat === "MR" && mrAssignments.length > 0 && teachersOnSameDay.length !== 1) {
                return;
              }

              if (teachersOnSameDay.length > 0) {

                // 從 cycleDailyData 中抓取該名學生「這一天」實際產出的工作量
                const dData = cycleDailyData.find(
                  (d) =>
                    d.radiographerName === student.name &&
                    d.date === shift.date,
                );

                let fields: string[] = [];
                if (cat === "MR")
                  fields = [
                    "mr",
                    "mrLargeMale",
                    "mrLargeFemale",
                    "mrMedium",
                    "mrSmall",
                  ];
                else if (cat === "CT")
                  fields = ["ct", "cta", "ctaPostProcessing"];
                else if (cat === "超音波")
                  fields = [
                    "us",
                    "usA",
                    "usBreast",
                    "usHeart",
                    "usThy",
                    "usCCA",
                    "usNeck",
                    "usPelvisFemale",
                    "usPelvisMale",
                    "usFibrosis",
                  ];
                else if (cat === "DX") fields = ["dx"];
                else if (cat === "MG") fields = ["mg"];
                else if (cat === "BMD") fields = ["bmd"];

                const getVal = (w: any, k: string) => {
                  if (!w) return 0;
                  return (
                    w[k] ||
                    w[
                      k.replace(
                        /[A-Z]/g,
                        (letter: string) => `_${letter.toLowerCase()}`,
                      )
                    ] ||
                    0
                  );
                };

                const manuallyAssigned = (field: string) =>
                  manuallyAllocatedAmounts.get(`${student.id}|${shift.date}|${field}`) || 0;
                const hasManualForCategory = manuallyAllocatedStudentDays.has(`${student.id}|${shift.date}|${cat}`);

                teachersOnSameDay.forEach((t) => {
                  if (!selectedDate || shift.date === selectedDate) {
                    // A fully allocated category must not create a zero-credit
                    // automatic teaching day on a different teacher.
                    if (cat !== "MR" && hasManualForCategory && !fields.some(field =>
                      getAutomaticTeachingRemainder(getVal(dData, field), manuallyAssigned(field), teachersOnSameDay.length) > 0,
                    )) return;
                    if (!teachingDates[t.id]) teachingDates[t.id] = {};
                    if (!teachingDates[t.id][cat])
                      teachingDates[t.id][cat] = new Set();
                    teachingDates[t.id][cat].add(shift.date);

                    fields.forEach((field) => {
                      const actualPoints = getVal(dData, field);
                      if (actualPoints > 0) {
                        if (
                          student.name === "張庭榕" &&
                          field === "usPelvisMale"
                        ) {
                          console.log("TEACHING DEBUG:", {
                            date: shift.date,
                            student: student.name,
                            teacher: t.name,
                            field,
                            actualPoints,
                            weightPerTeacher,
                            assignedVal: getAutomaticTeachingRemainder(actualPoints, manuallyAssigned(field), teachersOnSameDay.length),
                          });
                        }
                        const assignedVal = cat === "MR"
                          ? getAutomaticMrTeachingAmount(field, actualPoints, mrAssignments, teachersOnSameDay.length)
                          : getAutomaticTeachingRemainder(actualPoints, manuallyAssigned(field), teachersOnSameDay.length);
                        const teachingFieldKey = `${field}Teaching`;

                        if (!teachingAllocations[t.id])
                          teachingAllocations[t.id] = {};
                        teachingAllocations[t.id][teachingFieldKey] =
                          (teachingAllocations[t.id][teachingFieldKey] || 0) +
                          assignedVal;
                        if(assignedVal>0)(teachingTrace[t.id] ||= []).push({date:shift.date,student:student.name,field,amount:assignedVal,source:"自動分攤"});
                      }
                    });
                  }
                });
              }
            }
          }
        });
      });
    });

    return radiographers.map((user) => {
      const [year, month] = currentMonth.split("-").map(Number);
      const stats: any = {
        id: undefined,
        year,
        month,
        date: currentMonth,
        radiographerName: user.name,
        name: user.name,
        mr: 0,
        mrLargeMale: 0,
        mrLargeFemale: 0,
        mrMedium: 0,
        mrSmall: 0,
        mrPostProcessing: 0,
        us: 0,
        usA: 0,
        usBreast: 0,
        usHeart: 0,
        usThy: 0,
        usCCA: 0,
        usNeck: 0,
        usPelvisFemale: 0,
        usPelvisMale: 0,
        usFibrosis: 0,
        floorControl: 0,
        estFloorControl: 0,
        estFloorControlOrders: 0,
        assist: 0,
        scheduler: 0,
        ct: 0,
        cta: 0,
        ctaPostProcessing: 0,
        dx: 0,
        mg: 0,
        bmd: 0,
        reportTyping: 0,
        proofreader: 0,
        tsmcReport: 0,
        totalUnits: 0,
        mrTeaching: 0,
        mrLargeMaleTeaching: 0,
        mrLargeFemaleTeaching: 0,
        mrMediumTeaching: 0,
        mrSmallTeaching: 0,
        usTeaching: 0,
        usATeaching: 0,
        usBreastTeaching: 0,
        usHeartTeaching: 0,
        usThyTeaching: 0,
        usCCATeaching: 0,
        usNeckTeaching: 0,
        usPelvisFemaleTeaching: 0,
        usPelvisMaleTeaching: 0,
        usFibrosisTeaching: 0,
        ctTeaching: 0,
        dxTeaching: 0,
        mgTeaching: 0,
        bmdTeaching: 0,
        ctaTeaching: 0,
      };

      // 優先使用個人週期（如有），否則 fallback 到全域 generalDates
      const personalCycle = user.personalCycles?.[currentMonth];
      let userDates = personalCycle
        ? buildDateRange(personalCycle.startDate, personalCycle.endDate)
        : generalDates;
      
      if (selectedDate) {
        userDates = [selectedDate];
      }

      const userWorkloads = workloads.filter(
        (w) => w.radiographerName === user.name && w.date === currentMonth,
      );

      let wToUse: any = {
        ...(userWorkloads.length > 0 ? userWorkloads[0] : {}),
      };
      if (selectedDate) {
        // Zero out cycle-level roles and teaching points before merging daily data
        wToUse.floorControl = 0;
        wToUse.floorControlScore = 0;
        wToUse.floorControlOrders = 0;
        wToUse.estFloorControl = 0;
        wToUse.estFloorControlOrders = 0;
        wToUse.assist = 0;
        wToUse.scheduler = 0;
        wToUse.estOnsiteUnits = 0;
        wToUse.estRemoteUnits = 0;
        wToUse.mrTeaching = 0;
        wToUse.mrLargeMaleTeaching = 0;
        wToUse.mrLargeFemaleTeaching = 0;
        wToUse.mrMediumTeaching = 0;
        wToUse.mrSmallTeaching = 0;
        wToUse.usTeaching = 0;
        wToUse.usATeaching = 0;
        wToUse.usBreastTeaching = 0;
        wToUse.usHeartTeaching = 0;
        wToUse.usThyTeaching = 0;
        wToUse.usCCATeaching = 0;
        wToUse.usNeckTeaching = 0;
        wToUse.usPelvisFemaleTeaching = 0;
        wToUse.usPelvisMaleTeaching = 0;
        wToUse.usFibrosisTeaching = 0;
        wToUse.ctTeaching = 0;
        wToUse.ctaTeaching = 0;
        wToUse.dxTeaching = 0;
        wToUse.mgTeaching = 0;
        wToUse.bmdTeaching = 0;

        const dData = cycleDailyData.find(
          (d) => d.radiographerName === user.name && d.date === selectedDate,
        );
        if (dData) {
          wToUse = { ...wToUse, ...dData };
        } else {
          // Zero out daily count fields if no data for this day
          [
            "mr",
            "mrLargeMale",
            "mrLargeFemale",
            "mrMedium",
            "mrSmall",
            "mrPostProcessing",
            "us",
            "usA",
            "usBreast",
            "usHeart",
            "usThy",
            "usCCA",
            "usNeck",
            "usPelvisFemale",
            "usPelvisMale",
            "usFibrosis",
            "ct",
            "cta",
            "ctaPostProcessing",
            "dx",
            "mg",
            "bmd",
            "reportTyping",
            "proofreader",
            "tsmcReport"
          ].forEach((k) => {
            wToUse[k] = 0;
          });
        }
      } else {
        // Aggregate daily workloads within the user's personal cycle.
        // Only image proofing uses the cycle shifted five days earlier.
        const strictCycleStartDate =
          personalCycle?.startDate || generalDates[0];
        const strictCycleEndDate =
          personalCycle?.endDate || generalDates[generalDates.length - 1];

        const userDailyData = cycleDailyData.filter(
          (d) => d.radiographerName === user.name
        );

        if (userDailyData.length > 0) {
          [
            "mr", "mrLargeMale", "mrLargeFemale", "mrMedium", "mrSmall", "mrPostProcessing",
            "us", "usA", "usBreast", "usHeart", "usThy", "usCCA", "usNeck",
            "usPelvisFemale", "usPelvisMale", "usFibrosis", "ct", "cta", "ctaPostProcessing",
            "dx", "mg", "bmd", "reportTyping", "proofreader", "tsmcReport"
          ].forEach((k) => {
            wToUse[k] = userDailyData.reduce((sum, d) => {
              const isApplicable = isDailyWorkloadFieldApplicableToCycle(
                k,
                d.date,
                strictCycleStartDate,
                strictCycleEndDate,
              );
              return sum + (isApplicable ? (d[k] || 0) : 0);
            }, 0);
          });
        }
      }

      if (userWorkloads.length > 0) {
        stats.id = userWorkloads[0].id;
      }
      const w = wToUse;
      stats.mr += w.mr || 0;
      stats.mrLargeMale += w.mrLargeMale || w.mr_large_male || 0;
      stats.mrLargeFemale += w.mrLargeFemale || w.mr_large_female || 0;
      stats.mrMedium += w.mrMedium || w.mr_medium || 0;
      stats.mrSmall += w.mrSmall || w.mr_small || 0;
      stats.mrPostProcessing += w.mrPostProcessing || w.mr_post_processing || 0;
      stats.us += w.us || 0;
      stats.usA += w.usA || w.us_a || 0;
      stats.usBreast += w.usBreast || w.us_breast || 0;
      stats.usHeart += w.usHeart || w.us_heart || 0;
      stats.usThy += w.usThy || w.us_thy || 0;
      stats.usCCA += w.usCCA || w.us_cca || 0;
      stats.usNeck += w.usNeck || w.us_neck || 0;
      stats.usPelvisFemale += w.usPelvisFemale || w.us_pelvis_female || 0;
      stats.usPelvisMale += w.usPelvisMale || w.us_pelvis_male || 0;
      stats.usFibrosis += w.usFibrosis || w.us_fibrosis || 0;
      stats.ct += w.ct || 0;
      stats.dx += w.dx || 0;
      stats.mg += w.mg || 0;
      stats.bmd += w.bmd || 0;
      stats.cta += w.cta || 0;
      stats.ctaPostProcessing += w.ctaPostProcessing || w.cta_post_processing || 0;
      stats.reportTyping += w.reportEntry || w.reportTyping || 0;
      stats.proofreader += w.imageProofing || w.proofreader || 0;
      stats.tsmcReport += w.tsmcReport || w.tsmc_report || 0;

      const teacherAlloc = teachingAllocations[user.id];
      if (teacherAlloc) {
        stats.mrTeaching += normalizeMrTeachingAmount(teacherAlloc.mrTeaching || 0);
        stats.mrLargeMaleTeaching += normalizeMrTeachingAmount(teacherAlloc.mrLargeMaleTeaching || 0);
        stats.mrLargeFemaleTeaching += normalizeMrTeachingAmount(teacherAlloc.mrLargeFemaleTeaching || 0);
        stats.mrMediumTeaching += normalizeMrTeachingAmount(teacherAlloc.mrMediumTeaching || 0);
        stats.mrSmallTeaching += normalizeMrTeachingAmount(teacherAlloc.mrSmallTeaching || 0);
        stats.usTeaching += Math.round(teacherAlloc.usTeaching || 0);
        stats.usATeaching += Math.round(teacherAlloc.usATeaching || 0);
        stats.usBreastTeaching += Math.round(teacherAlloc.usBreastTeaching || 0);
        stats.usHeartTeaching += Math.round(teacherAlloc.usHeartTeaching || 0);
        stats.usThyTeaching += Math.round(teacherAlloc.usThyTeaching || 0);
        stats.usCCATeaching += Math.round(teacherAlloc.usCCATeaching || 0);
        stats.usNeckTeaching += Math.round(teacherAlloc.usNeckTeaching || 0);
        stats.usPelvisFemaleTeaching += Math.round(teacherAlloc.usPelvisFemaleTeaching || 0);
        stats.usPelvisMaleTeaching += Math.round(teacherAlloc.usPelvisMaleTeaching || 0);
        stats.usFibrosisTeaching += Math.round(teacherAlloc.usFibrosisTeaching || 0);
        stats.ctTeaching += Math.round(teacherAlloc.ctTeaching || 0);
        stats.dxTeaching += Math.round(teacherAlloc.dxTeaching || 0);
        stats.mgTeaching += Math.round(teacherAlloc.mgTeaching || 0);
        stats.bmdTeaching += Math.round(teacherAlloc.bmdTeaching || 0);
        stats.ctaTeaching += Math.round(teacherAlloc.ctaTeaching || 0);
      }

      // (Moved userDates calculation to the top of the mapping function)

      let offDays = 0;
      let validDays = 0;
      let workedDaysSoFar = 0;

      const dayTrace:WorkdayTrace[]=[];
      userDates.forEach((date) => {
        // [Modification]: Exclude dates before hireDate
        const dailyShifts=traceShiftsByDay.get(JSON.stringify([user.id,date]))||[];
        const detail={date,station:dailyShifts.map(s=>s.station).join('、'),roles:[...new Set(dailyShifts.flatMap(s=>s.specialRoles||[]))],included:false,throughCutoff:!estimationStartDate||date<=estimationStartDate,reason:''};
        if (user.hireDate && date < user.hireDate){dayTrace.push({...detail,reason:'到職前，不計入'});return;}
        
        validDays++;
        if (db.getUserStatusOnDate(user.id, date) === "OFF") {
          offDays++;
          dayTrace.push({...detail,reason:"出勤規則判定休假"});
        } else {
          dayTrace.push({...detail,included:true,reason:dailyShifts.length?"出勤規則判定上班":"系統輪班規則判定上班（未填崗位）"});
          if (!estimationStartDate || date <= estimationStartDate) {
            workedDaysSoFar++;
          }
        }
      });
      stats.calculationDays=dayTrace;
      stats.calculationTeaching=(teachingTrace[user.id]||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.student.localeCompare(b.student));
      stats.calculationFrom=userDates[0];stats.calculationTo=userDates.at(-1);
      stats.offDays = offDays;
      stats.workDays = validDays - offDays;
      stats.workedDaysSoFar = workedDaysSoFar;

      // 從排班計算各站點天數 (場控/輔控/排班等)
      const userShiftsInRange = shifts.filter(
        (s) =>
          s.userId === user.id &&
          userDates.includes(s.date) &&
          s.station !== StationDefault.UNASSIGNED &&
          s.station !== StationDefault.OFF &&
          s.station !== "休假",
      );

      let remoteDays = 0;
      let dazhiDays = 0;
      let beitouDays = 0;
      userShiftsInRange.forEach((s) => {
        const isRemote = s.station.includes("遠");
        const isDazhiSupport = s.specialRoles && s.specialRoles.includes(SPECIAL_ROLES.DAZHI_SUPPORT);
        const isDazhi = s.station.includes("大直") || (s.location && s.location.includes("大直"));

        if (isRemote) {
          remoteDays++;
          if (isDazhiSupport) dazhiDays++;
        } else if (isDazhi || isDazhiSupport) {
          dazhiDays++;
        } else {
          beitouDays++;
        }
      });
      stats.remoteDays = remoteDays;
      stats.dazhiDays = dazhiDays;
      stats.beitouDays = beitouDays;
      stats.onSiteDays = stats.workDays - remoteDays;

      let memo = personalCycle?.memo || "";
      let coopLeave = "";
      if (userDates.length > 0) {
        const coopDates: string[] = [];
        userShiftsInRange.forEach((s) => {
          if (s.specialRoles.includes("配合銷假")) {
            const d = new Date(s.date);
            coopDates.push(`${d.getMonth() + 1}/${d.getDate()}`);
          }
        });
        if (coopDates.length > 0) {
          coopLeave = coopDates.join(", ");
        }
        if (personalCycle && !memo) {
          memo = `${personalCycle.startDate.substring(5)} ~ ${personalCycle.endDate.substring(5)}`;
        }
      }
      stats.remarks = memo;
      stats.coopLeave = coopLeave;

      let floorControlScore = 0;
      let floorControlOrders = 0;
      let estFloorControl = 0;
      let estFloorControlOrders = 0;
      const allFloorControlShifts = userShiftsInRange.filter((s) =>
        s.station.includes("場控"),
      );
      const floorControlShifts = allFloorControlShifts.filter(
        (s) => !estimationStartDate || s.date <= estimationStartDate,
      );
      const futureFloorControlShifts = allFloorControlShifts.filter(
        (s) => estimationStartDate && s.date > estimationStartDate,
      );

      const floorControl = floorControlShifts.length;
      estFloorControl = futureFloorControlShifts.length;

      const pct = (weights.floorControlPercentage ?? 12) / 100;
      floorControlShifts.forEach((s) => {
        const totalOrders = computeDailyTotalWeightedOrders(s.date);
        floorControlScore += totalOrders * pct;
        floorControlOrders += totalOrders;
      });

      futureFloorControlShifts.forEach((s) => {
        const totalOrders = computeDailyTotalWeightedOrders(s.date);
        estFloorControlOrders += totalOrders;
      });

      const assist = userShiftsInRange.filter(
        (s) =>
          (s.specialRoles.includes(SPECIAL_ROLES.ASSIST) ||
            s.station.includes("輔控") ||
            s.station === "輔") &&
          (!estimationStartDate || s.date <= estimationStartDate),
      ).length;
      const scheduler = userShiftsInRange.filter(
        (s) =>
          (s.specialRoles.includes(SPECIAL_ROLES.SCHEDULER) ||
            s.station.includes("排班")) &&
          (!estimationStartDate || s.date <= estimationStartDate),
      ).length;
      stats.floorControl = floorControl;
      stats.estFloorControl = estFloorControl;
      stats.floorControlScore = floorControlScore;
      stats.floorControlOrders = floorControlOrders;
      stats.estFloorControlOrders = estFloorControlOrders;
      stats.assist = assist;
      stats.scheduler = scheduler;

      let estOnsiteUnits = 0;
      let estRemoteUnits = 0;
      if (estimationStartDate) {
        const futureShifts = shifts.filter(
          (s) =>
            s.userId === user.id &&
            userDates.includes(s.date) &&
            s.date > estimationStartDate &&
            s.station !== StationDefault.UNASSIGNED &&
            s.station !== StationDefault.OFF &&
            s.station !== "休假",
        );

        const shiftsByDate: Record<string, any[]> = {};
        futureShifts.forEach((s) => {
          if (!shiftsByDate[s.date]) shiftsByDate[s.date] = [];
          shiftsByDate[s.date].push(s);
        });

        const estDatesAdded: string[] = [];
        Object.entries(shiftsByDate).forEach(([date, dayShifts]) => {
          const isRemote = dayShifts.some((s) => s.station.includes("遠"));
          if (isRemote) estRemoteUnits += 30;
          else estOnsiteUnits += 30;
          estDatesAdded.push(date);
        });

        if (estDatesAdded.length > 0) {
          const dates = estDatesAdded.sort();
          const datesStr = dates
            .map(
              (d) =>
                parseInt(d.substring(5, 7)) +
                "/" +
                parseInt(d.substring(8, 10)),
            )
            .join("、");
          const estStr = `${datesStr}預估`;
          stats.estRemark = estStr;
        }
      }
      stats.estOnsiteUnits = estOnsiteUnits;
      stats.estRemoteUnits = estRemoteUnits;

      stats.onsiteUnits =
        computeUnits(stats, onsiteFieldKeys) +
        (includeEstimation ? estOnsiteUnits : 0);
      stats.remoteUnits =
        computeUnits(stats, remoteFieldKeys) +
        (includeEstimation ? estRemoteUnits : 0);
      stats.totalUnits =
        computeTotalUnits(stats) +
        (includeEstimation ? estOnsiteUnits + estRemoteUnits : 0);

      stats.learningDates = learningDates[user.id] || {};
      stats.teachingDates = teachingDates[user.id] || {};

      return stats;
    }).filter((stats: any) => {
      if (selectedDate) {
        const hasDailyData = cycleDailyData.some(
          (d) => d.radiographerName === stats.name && d.date === selectedDate
        );

        // 有實際工作量資料就顯示，不被班表狀態影響
        if (!hasDailyData) {
          const shift = shifts.find(
            (s) => s.userId === radiographers.find(r => r.name === stats.name)?.id && s.date === selectedDate
          );
          const isOff = !shift || shift.station === "休假" || shift.station === "OFF" || shift.station === StationDefault.OFF || shift.station === StationDefault.UNASSIGNED || shift.station === "" || shift.station === "未指派";
          if (isOff) return false;
        }

        const total = Math.round(
          computeUnits(stats, [...onsiteFieldKeys, ...remoteFieldKeys])
        );
        if (total === 0 && !hasDailyData) return false;
      }
      return true;
    });
  }, [
    radiographers,
    workloads,
    currentMonth,
    weights,
    generalDates,
    shifts,
    estimationStartDate,
    includeEstimation,
    cycleDailyData,
    selectedDate,
    cloudSchedule,
    savedTeachingAllocations,
  ]);

  // Sorted display data (must be after workloadData)
  const displayData = useMemo(() => {
    const base: any[] = isEditing ? Object.values(editingData) : workloadData;
    if (!sortField) return base;
    return [...base].sort((a, b) => {
      let va: number, vb: number;
      if (sortField === "onsiteUnits") {
        va =
          computeUnits(a, onsiteFieldKeys) +
          (includeEstimation ? a.estOnsiteUnits || 0 : 0);
        vb =
          computeUnits(b, onsiteFieldKeys) +
          (includeEstimation ? b.estOnsiteUnits || 0 : 0);
      } else if (sortField === "remoteUnits") {
        va =
          computeUnits(a, remoteFieldKeys) +
          (includeEstimation ? a.estRemoteUnits || 0 : 0);
        vb =
          computeUnits(b, remoteFieldKeys) +
          (includeEstimation ? b.estRemoteUnits || 0 : 0);
      } else if (sortField === "totalUnits") {
        va =
          computeTotalUnits(a) +
          (includeEstimation
            ? (a.estOnsiteUnits || 0) + (a.estRemoteUnits || 0)
            : 0);
        vb =
          computeTotalUnits(b) +
          (includeEstimation
            ? (b.estOnsiteUnits || 0) + (b.estRemoteUnits || 0)
            : 0);
      } else if (sortField === "dailyAvg") {
        const ta =
          computeTotalUnits(a) +
          (includeEstimation
            ? (a.estOnsiteUnits || 0) + (a.estRemoteUnits || 0)
            : 0);
        const tb =
          computeTotalUnits(b) +
          (includeEstimation
            ? (b.estOnsiteUnits || 0) + (b.estRemoteUnits || 0)
            : 0);
        const aDays =
          !includeEstimation && estimationStartDate
            ? a.workedDaysSoFar
            : a.workDays;
        const bDays =
          !includeEstimation && estimationStartDate
            ? b.workedDaysSoFar
            : b.workDays;
        va = aDays > 0 ? ta / aDays : 0;
        vb = bDays > 0 ? tb / bDays : 0;
      } else {
        va = Number(a[sortField]) || 0;
        vb = Number(b[sortField]) || 0;
      }
      const numA = Number(va) || 0;
      const numB = Number(vb) || 0;
      if (numA !== numB) return sortDir === "asc" ? numA - numB : numB - numA;
      return a.name.localeCompare(b.name);
    });
  }, [workloadData, editingData, isEditing, sortField, sortDir, weights]);

  const renderSortTh = (field: string, label: string, className = "") => {
    const active = sortField === field;
    return (
      <th
        key={field}
        onClick={() => handleSort(field)}
        className={`px-4 py-3 text-center cursor-pointer select-none hover:bg-slate-200 transition-colors ${className}`}
        title={`點擊以依「${label}」排序`}
      >
        <span className="flex items-center justify-center gap-1">
          {label}
          {active ? (
            sortDir === "asc" ? (
              <ChevronUp size={11} />
            ) : (
              <ChevronDown size={11} />
            )
          ) : (
            <ChevronsUpDown size={11} className="opacity-30" />
          )}
        </span>
      </th>
    );
  };

  const handleSort = (field: string) => {
    if (sortField === field) {
      if (sortDir === "desc") setSortDir("asc");
      else setSortField(null);
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const handleToggleEdit = () => {
    if (!isEditing) {
      const initData: Record<string, any> = {};
      workloadData.forEach((row) => {
        initData[row.name] = { ...row };
      });
      setEditingData(initData);
    }
    setIsEditing(!isEditing);
  };

  const handleInputChange = (
    userName: string,
    field: string,
    value: string,
  ) => {
    setEditingData((prev) => ({
      ...prev,
      [userName]: {
        ...prev[userName],
        [field]: parseInt(value) || 0,
      },
    }));
  };

  const handleWeightChange = (field: WorkloadFieldKey, value: string) => {
    weightDraftRef.current=true;
    setWeights((prev) => ({
      ...prev,
      [field]: parseFloat(value) || 0,
    }));
  };

  const updateMonthlyReportSection = (
    sectionIndex: number,
    updater: (section: RadiographerMonthlyReportSection) => RadiographerMonthlyReportSection,
  ) => {
    setMonthlyReportSections((previous) =>
      previous.map((section, index) =>
        index === sectionIndex ? updater(section) : section,
      ),
    );
  };

  const moveMonthlyReportSection = (sectionIndex: number, direction: -1 | 1) => {
    setMonthlyReportSections((previous) => {
      const targetIndex = sectionIndex + direction;
      if (targetIndex < 0 || targetIndex >= previous.length) return previous;
      const next = [...previous];
      [next[sectionIndex], next[targetIndex]] = [
        next[targetIndex],
        next[sectionIndex],
      ];
      return next;
    });
  };

  const moveMonthlyReportItem = (
    sectionIndex: number,
    itemIndex: number,
    direction: -1 | 1,
  ) => {
    updateMonthlyReportSection(sectionIndex, (section) => {
      const targetIndex = itemIndex + direction;
      if (targetIndex < 0 || targetIndex >= section.items.length) return section;
      const items = [...section.items];
      [items[itemIndex], items[targetIndex]] = [items[targetIndex], items[itemIndex]];
      return { ...section, items };
    });
  };

  const handleSaveMonthlyReportSections = async () => {
    setIsSavingMonthlyReport(true);
    try {
      const normalized = normalizeRadiographerMonthlyReportSections(
        monthlyReportSections,
      );
      db.settings.radiographerMonthlyReportSections =
        cloneRadiographerMonthlyReportSections(normalized);
      const { error } = await db.saveSettings();
      if (error) throw error;
      setMonthlyReportSections(
        cloneRadiographerMonthlyReportSections(normalized),
      );
      alert("劉雅萍月報內容已儲存，之後匯出會自動套用固定格式。");
    } catch (error) {
      console.error("Failed to save monthly report sections", error);
      alert("月報內容儲存失敗，請確認權限後再試。");
    } finally {
      setIsSavingMonthlyReport(false);
    }
  };

  // ── Group management ──────────────────────────────────────────
  const persistGroups = async (
    g: typeof groups,
    a: typeof groupAssignments,
  ) => {
    (db.settings as any).radiographerGroups = g;
    (db.settings as any).radiographerGroupAssignments = a;
    await db.saveSettings();
  };

  const handleAddGroup = async () => {
    if (!newGroupName.trim()) return;
    const updated = [
      ...groups,
      { id: generateUUID(), name: newGroupName.trim() },
    ];
    setGroups(updated);
    setNewGroupName("");
    await persistGroups(updated, groupAssignments);
  };

  const handleDeleteGroup = async (id: string) => {
    const updated = groups.filter((g) => g.id !== id);
    const newA = { ...groupAssignments };
    Object.keys(newA).forEach((uid) => {
      if (newA[uid] === id) delete newA[uid];
    });
    setGroups(updated);
    setGroupAssignments(newA);
    await persistGroups(updated, newA);
  };

  const handleRenameGroup = async (id: string, name: string) => {
    const updated = groups.map((g) => (g.id === id ? { ...g, name } : g));
    setGroups(updated);
    await persistGroups(updated, groupAssignments);
  };

  const handleAssignGroup = async (userId: string, groupId: string) => {
    const updated = { ...groupAssignments };
    if (!groupId) delete updated[userId];
    else updated[userId] = groupId;
    setGroupAssignments(updated);
    await persistGroups(groups, updated);
  };

  const handleMoveGroup = (id: string, dir: "up" | "down") => {
    setGroups((prev) => {
      const idx = prev.findIndex((g) => g.id === id);
      if (idx < 0) return prev;
      const newIdx = dir === "up" ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const updated = [...prev];
      [updated[idx], updated[newIdx]] = [updated[newIdx], updated[idx]];
      // fire-and-forget persist
      persistGroups(updated, groupAssignments);
      return updated;
    });
  };

  // ── LINE text (shared by preview + copy) ─────────────────────
  const reportOrderReferenceDate = generalDates[generalDates.length - 1] || `${currentMonth}-${String(new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5)), 0).getDate()).padStart(2, "0")}`;
  const reportOrderKey = `radiographer-monthly-order:v1:${currentUser.id}:${generalDates[0] || currentMonth}:${reportOrderReferenceDate}`;
  const [showReportOrder, setShowReportOrder] = useState(false);
  const [showTalentContribution, setShowTalentContribution] = useState(false);
  const [showContributionTrial, setShowContributionTrial] = useState(false);
  const [showGradeManagement, setShowGradeManagement] = useState(false);
  const [reportOrders, setReportOrders] = useState<Record<string, string[]>>({});
  const [reportOrderBirthDates, setReportOrderBirthDates] = useState<Record<string, string>>({});
  const [reportOrderError, setReportOrderError] = useState("");
  const manualReportOrder = canEditTeachingAllocations ? (reportOrders[reportOrderKey] ?? readMonthlyOrder(reportOrderKey)) : [];
  const reportOrderId = (name: string) => {
    const matches = radiographers.filter(user => user.name === name);
    return matches.length === 1 ? matches[0].id : `unmatched:${name}`;
  };
  const reportPoints = (row: any) => Math.round(computeTotalUnits(row) + (includeEstimation ? (row.estOnsiteUnits || 0) + (row.estRemoteUnits || 0) : 0));
  const reportTenure = (name: string) => {
    const matches = radiographers.filter(user => user.name === name);
    return matches.length === 1 ? tenureMonthsOnDate(matches[0].hireDate, reportOrderReferenceDate) : null;
  };
  const reportCategoryRank = (name: string) => {
    const groupId = groupAssignments[reportOrderId(name)];
    const index = groups.findIndex(group => group.id === groupId);
    return index < 0 ? groups.length : index;
  };
  const reportDefaultCompare = (a: any, b: any) => compareTenureWorkload(reportTenure(a.name), reportTenure(b.name), reportPoints(a), reportPoints(b));
  const reportOrderRows = applyMonthlyClassOrder(workloadData, manualReportOrder, row => reportOrderId(row.name), row => reportCategoryRank(row.name), reportDefaultCompare).map(row => {
    const id = reportOrderId(row.name);
    const user = radiographers.find(user => user.id === id);
    return { id, name: row.name, groupId: groups.some(group => group.id === groupAssignments[id]) ? groupAssignments[id] : "", groupName: groups.find(group => group.id === groupAssignments[id])?.name || "未分類", age: calculateAgeOnDate(reportOrderBirthDates[id], reportOrderReferenceDate), tenure: formatTenureOnDate(user?.hireDate, reportOrderReferenceDate), points: reportPoints(row) };
  });
  useEffect(() => {
    if ((!showReportOrder && !showTalentContribution) || !canEditTeachingAllocations) return;
    let active = true;
    setReportOrderBirthDates({});
    setReportOrderError("");
    fetchRadiographerBirthDates(radiographers.filter(u => u.isRadiographer).map(u => u.id)).then(data => {
      if (active) setReportOrderBirthDates(data);
    }).catch(() => { if (active) setReportOrderError("年紀資料讀取失敗，可重新開啟參考面板再試；其餘資料仍可查看。"); });
    return () => { active = false; };
  }, [showReportOrder, showTalentContribution, canEditTeachingAllocations, currentUser.id]);
  const trainingDaysText = (dates: Record<string, Set<string>> | undefined) => Object.entries(dates || {}).map(([category, dates]) => `${category}${dates.size}天`).join("、");
  const contributionDays = (row: any) => !includeEstimation && estimationStartDate ? row.workedDaysSoFar || 0 : row.workDays || 0;
  const talentRows = reportOrderRows.map(person => {
    const matches = radiographers.filter(user => user.id === person.id && user.isRadiographer);
    const row = workloadData.find(row => row.name === person.name);
    const personalRange = matches.length === 1 ? matches[0].personalCycles?.[currentMonth] : undefined;
    const from = selectedDate || personalRange?.startDate || generalDates[0] || `${currentMonth}-01`;
    const to = selectedDate || personalRange?.endDate || reportOrderReferenceDate;
    return { ...person, from, to, user: matches.length === 1 ? matches[0] : undefined, days: contributionDays(row || {}), teaching: trainingDaysText(row?.teachingDates), learning: trainingDaysText(row?.learningDates) };
  });
  const talentGradeLabels = useRadiographerGradeLabels(radiographers.filter(user => user.isRadiographer), currentUser, showTalentContribution, reportOrderReferenceDate);
  const updateReportOrder = (ids: string[]) => {
    if (!canEditTeachingAllocations) return;
    setReportOrders(previous => ({ ...previous, [reportOrderKey]: ids }));
    try {
      localStorage.setItem(reportOrderKey, JSON.stringify(ids));
      setReportOrderError("");
    } catch { setReportOrderError("瀏覽器無法保存設定，目前順序僅在本次頁面有效。"); }
  };

  const lineText = useMemo(() => {
    const startDate = generalDates[0] || "";
    const endDate = generalDates[generalDates.length - 1] || "";
    const days = generalDates.length;
    const [y, m] = currentMonth.split("-").map(Number);
    const cycle = cycles.find(
      (c) =>
        c.name === `${y}/${String(m).padStart(2, "0")}` ||
        c.name === `${y}/${m}`,
    );
    const mm = String(m).padStart(2, "0");
    let header = "";
    if (selectedDate) {
      const parts = selectedDate.split("-");
      header = `${parseInt(parts[1], 10)}/${parseInt(parts[2], 10)}工作量`;
    } else {
      header = `${y}第${mm}週期 \n（${startDate.slice(5).replace("-", "/")}~${endDate.slice(5).replace("-", "/")}）  ${days}天`;
      if (!includeEstimation && estimationStartDate) {
        header += `\n（統計至: ${estimationStartDate.slice(5).replace("-", "/")}）`;
      }
    }

    const grouped: Record<string, any[]> = {};
    const unassigned: any[] = [];
    groups.forEach((g) => {
      grouped[g.id] = [];
    });
    displayData.forEach((row) => {
      if (lineExcludedNames.includes(row.name)) return;

      const user = radiographers.find((r) => r.name === row.name);
      
      const gid = user ? groupAssignments[user.id] : undefined;
      if (gid && grouped[gid] !== undefined) grouped[gid].push(row);
      else unassigned.push(row);
    });

    const allRows = [...Object.values(grouped).flat(), ...unassigned];
    const wOnsite = allRows.length
      ? Math.max(
          ...allRows.map(
            (r) =>
              String(
                Math.round(
                  computeUnits(r, onsiteFieldKeys) +
                    (includeEstimation ? r.estOnsiteUnits || 0 : 0),
                ),
              ).length,
          ),
        )
      : 3;
    const wRemote = allRows.length
      ? Math.max(
          ...allRows.map(
            (r) =>
              String(
                Math.round(
                  computeUnits(r, remoteFieldKeys) +
                    (includeEstimation ? r.estRemoteUnits || 0 : 0),
                ),
              ).length,
          ),
        )
      : 3;
    const wTotal = allRows.length
      ? Math.max(
          ...allRows.map(
            (r) =>
              String(
                Math.round(
                  computeTotalUnits(r) +
                    (includeEstimation
                      ? (r.estOnsiteUnits || 0) + (r.estRemoteUnits || 0)
                      : 0),
                ),
              ).length,
          ),
        )
      : 3;
    const wDays = allRows.length
      ? Math.max(...allRows.map((r) => String(r.workDays || 0).length))
      : 2;

    const pad = (n: any, w: number) => String(n).padStart(w, " ");

    const fmt = (row: any) => {
      const onsite = Math.round(
        computeUnits(row, onsiteFieldKeys) +
          (includeEstimation ? row.estOnsiteUnits || 0 : 0),
      );
      const remote = Math.round(
        computeUnits(row, remoteFieldKeys) +
          (includeEstimation ? row.estRemoteUnits || 0 : 0),
      );
      const total = Math.round(
        computeTotalUnits(row) +
          (includeEstimation
            ? (row.estOnsiteUnits || 0) + (row.estRemoteUnits || 0)
            : 0),
      );
      const name2 = row.name.slice(-2);

      let firstLine = "";
      if (selectedDate) {
        firstLine = `${name2}：`;
      } else {
        firstLine = `${name2} ${pad(row.workDays, wDays)}天`;
        if (!includeEstimation && estimationStartDate) {
          firstLine += ` -已上${row.workedDaysSoFar}天`;
        }
        if (row.remarks) {
          firstLine += `（${row.remarks}）`;
        }
      }

      let secondLine = selectedDate ? "" : `  `;
      if (lineExportMode === "ALL" || lineExportMode === "ONSITE")
        secondLine += `現${pad(onsite, wOnsite)} `;
      if (lineExportMode === "ALL" || lineExportMode === "REMOTE")
        secondLine += `遠${pad(remote, wRemote)} `;
      if (lineExportMode === "ALL" || lineExportMode === "TOTAL")
        secondLine += `總${pad(total, wTotal)}`;
      if (lineExportMode === "TOTAL_AVG") {
        secondLine += `總${pad(total, wTotal)}`;
        if (!selectedDate) {
          const denom =
            !includeEstimation && estimationStartDate
              ? row.workedDaysSoFar
              : row.workDays;
          const avg = denom > 0 ? (total / denom).toFixed(1) : "0.0";
          secondLine += ` 均${pad(avg, 4)}`;
        }
      }

      let estRmk =
        includeEstimation && row.estRemark ? (selectedDate ? ` (${row.estRemark})` : `\n  (${row.estRemark})`) : "";
      secondLine += estRmk;

      let result = selectedDate ? `${firstLine}${secondLine.trim()}` : `${firstLine}\n${secondLine}`;

      let tRmk = [];
      // if (row.teachingDates && Object.keys(row.teachingDates).length > 0) {
      //   const parts = Object.entries(row.teachingDates).map(
      //     ([cat, dates]: any) => `${cat}${dates.size}天`,
      //   );
      //   tRmk.push(`教學：${parts.join("，")}`);
      // }
      if (row.learningDates && Object.keys(row.learningDates).length > 0) {
        const parts = Object.entries(row.learningDates).map(
          ([cat, dates]: any) => `${cat}${dates.size}天`,
        );
        tRmk.push(`學習：${parts.join("，")}`);
      }
      if (tRmk.length > 0) {
        result += `\n  ${tRmk.join(" / ")}`;
      }

      return result;
    };

    let text = header + "\n";
    groups.forEach((g) => {
      let rows = grouped[g.id] || [];
      if (!rows.length) return;
      text += `\n${g.name}\n`;
      if (!sortField) {
        rows = [...rows].sort(
          reportDefaultCompare,
        );
      }
      if (manualReportOrder.length) rows = applyMonthlyOrder(rows, manualReportOrder, row => reportOrderId(row.name), () => 0);
      text += rows.map((r) => fmt(r)).join(selectedDate ? "\n" : "\n\n") + "\n";
    });
    if (unassigned.length) {
      let rows = unassigned;
      if (rows.length > 0) {
        text += `\n(未分類)\n`;
        if (!sortField) {
          rows = [...rows].sort(
            reportDefaultCompare,
          );
        }
        if (manualReportOrder.length) rows = applyMonthlyOrder(rows, manualReportOrder, row => reportOrderId(row.name), () => 0);
      text += rows.map((r) => fmt(r)).join(selectedDate ? "\n" : "\n\n") + "\n";
      }
    }
    return text.trim();
  }, [
    displayData,
    manualReportOrder,
    includeEstimation,
    estimationStartDate,
    groups,
    groupAssignments,
    generalDates,
    currentMonth,
    cycles,
    radiographers,
    weights,
    sortField,
    lineExportMode,
    lineExcludedNames,
    selectedDate,
    shifts,
  ]);

  reportScopeRef.current=JSON.stringify([dailyWorkloadScopeKey,reportRead,includeEstimation,weights,groupAssignments,manualReportOrder,editingData,lineText,cycleDailyData,savedTeachingAllocations]);
  const captureReport=()=>beginReportExport(!db.isStatisticsSourceRefreshPending()&&trialWorkloadReady&&reportRead.key===dailyWorkloadScopeKey&&!db.getPageRecoveryStatus().refreshing,reportRead.error||db.getPageRecoveryStatus().error,()=>reportScopeRef.current+db.getStatisticsExportToken('radiographer'));
  const handleLineCopy = async () => {
    try {const check=captureReport();check();await navigator.clipboard.writeText(`${lineText}\n\n統計期間：${selectedDate||`${generalDates[0]}～${generalDates.at(-1)}`}\n${reportReadLabel(reportRead.checkedAt)}`);setLineCopied(true);setTimeout(()=>setLineCopied(false),2500);}
    catch(error){alert(error instanceof Error?error.message:'複製失敗，請重試。');}
  };

  const handleSaveWeights = async () => {
    setIsSavingWeights(true);
    try {
      db.settings.radiographerWorkloadWeights = { ...weights };
      await db.saveSettings();
      weightDraftRef.current=false;settingsWeightRef.current=JSON.stringify(weights);
      alert("💾 權重已儲存！");
    } catch (e) {
      console.error("Failed to save workload weights", e);
      alert("儲存權重失敗，請稍後再試。");
    } finally {
      setIsSavingWeights(false);
    }
  };

  const totalUnitsSum = workloadData.reduce(
    (sum, row) => sum + (row.totalUnits || 0),
    0,
  );

  const onSiteUnitsSum = workloadData.reduce(
    (sum, row) => sum + (row.onsiteUnits || 0),
    0,
  );

  const remoteUnitsSum = workloadData.reduce(
    (sum, row) => sum + (row.remoteUnits || 0),
    0,
  );

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (selectedDate) {
        const records = buildChangedDailyWorkloadRecords(
          selectedDate,
          Object.values(editingData),
          workloadData,
        );
        if (records.length === 0) {
          setIsEditing(false);
          alert("沒有需要儲存的單日變更。");
          return;
        }

        const savedRecords = await db.saveDailyWorkloads(records);
        setCycleDailyData((previous) =>
          mergeDailyWorkloadRecords(previous, savedRecords),
        );
        setRefreshCycleDailyDataTrigger((previous) => previous + 1);
        setIsEditing(false);
        alert(`已儲存 ${selectedDate} 的每日工作量！`);
        return;
      }

      const promises = Object.values(editingData).map((row) =>
        db.updateWorkload(row),
      );
      await Promise.all(promises);
      setIsEditing(false);
      alert("儲存成功！");
    } catch (e: any) {
      console.error("Save failed", e);
      const msg = e?.message || e?.error_description || JSON.stringify(e);
      alert(`儲存失敗：${msg}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportExcel = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const buffer = e.target?.result as ArrayBuffer;
      let rows: any[][] = [];

      // 嘗試解析為字串，檢查是否為 Salesforce 的 HTML 偽裝 Excel
      const decoder = new TextDecoder("utf-8");
      const text = decoder.decode(new Uint8Array(buffer));
      if (text.includes("<html") || text.includes("<table")) {
        // Salesforce 的 .xls 實際上是 HTML，包含多個 table
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, "text/html");
        const trs = doc.querySelectorAll("tr");
        rows = Array.from(trs).map((tr) =>
          Array.from(tr.querySelectorAll("td, th")).map(
            (td) => td.textContent?.trim() || "",
          ),
        );
      } else {
        // 真實的 Excel 檔案 (用 exceljs)
        const ExcelJS = await loadExcelJS();
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer);
        const worksheet = workbook.worksheets[0];
        worksheet.eachRow((row) => {
          const values = Array.isArray(row.values) ? row.values : [];
          rows.push(values.slice(1)); // exceljs row.values[0] 是 undefined
        });
      }

      // 無論是否已在編輯狀態，都以畫面上最新的資料作為基底
      const newData: Record<string, any> = {};
      workloadData.forEach((d) => {
        newData[d.radiographerName] = { ...d };
      });

      let matchCount = 0;

      // 取得目前系統上的所有放射師姓名
      const radiographerNames = Object.keys(newData);

      rows.forEach((row) => {
        if (!row || row.length === 0) return;

        // 在這一直行中尋找是否有儲存格等於放射師的姓名
        const nameIndex = row.findIndex(
          (cell) => cell && radiographerNames.includes(String(cell).trim()),
        );

        if (nameIndex !== -1) {
          const name = String(row[nameIndex]).trim();

          // 總計數量通常在該列的最後面，我們從最後面倒著找第一個數字
          let count = 0;
          for (let i = row.length - 1; i > nameIndex; i--) {
            // 移除可能存在的千分位逗號
            const valStr = String(row[i] || "").replace(/,/g, "");
            const parsed = parseInt(valStr, 10);
            if (!isNaN(parsed)) {
              count = parsed;
              break;
            }
          }

          if (newData[name]) {
            newData[name][importTarget] = count;
            matchCount++;
          }
        }
      });

      if (matchCount === 0) {
        const sampleCells = Array.from(
          new Set(
            rows
              .flat()
              .filter((c) => typeof c === "string" && c.trim().length > 1),
          ),
        ).slice(0, 10);
        alert(
          `警告：在檔案中找不到任何與系統相符的放射師姓名。\n\n系統預期的名字：${radiographerNames.slice(0, 5).join(", ")}...\n\n檔案中讀取到的內容：\n${sampleCells.join(", ")}\n\n(如果讀取到的內容是亂碼，表示這份 Excel 是 HTML 偽裝的，請在 Salesforce 改選「CSV」格式匯出)`,
        );
        return;
      }

      const targetName =
        workloadFieldMeta.find((field) => field.key === importTarget)?.label ||
        importTarget;

      setEditingData(newData);
      setIsEditing(true); // 自動開啟編輯模式讓使用者可以馬上儲存
      alert(
        `✅ 成功匯入 Excel！已對齊 ${matchCount} 位放射師的「${targetName}」量。請確認數據後按儲存。`,
      );
    };
    reader.readAsArrayBuffer(file);
    event.target.value = "";
  };

  const handleImportDailyExcel = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const buffer = e.target?.result as ArrayBuffer;
      let rows: any[][] = [];

      try {
        const ExcelJS = await loadExcelJS();
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer);
        const worksheet = workbook.worksheets[0];
        worksheet.eachRow((row) => {
          const values = Array.isArray(row.values) ? row.values : [];
          rows.push(values.slice(1));
        });
      } catch (err) {
        alert("無法讀取 Excel，請確認檔案格式是否正確 (.xlsx)");
        return;
      }

      if (rows.length < 2) return;

      const headers = rows[0].map((h) => String(h || "").trim());
      const dateIdx = headers.findIndex(
        (h) =>
          h === "日期" ||
          h === "Date" ||
          h.includes("Date") ||
          h.includes("日期"),
      );
      const nameIdx = headers.findIndex(
        (h) => h === "姓名" || h === "Name" || h === "放射師",
      );

      if (dateIdx === -1 || nameIdx === -1) {
        alert(
          `找不到「日期」或「姓名」欄位！這份 Excel 可能不是每日報表格式。\n檔案中的標題：\n${headers.join(", ")}`,
        );
        return;
      }

      // 欄位對應
      const fieldMap: Record<string, string> = {
        MR: "mr",
        "MR(大男)": "mrLargeMale",
        "MR(大女)": "mrLargeFemale",
        "MR(中)": "mrMedium",
        "MR(小)": "mrSmall",
        MR後處理: "mrPostProcessing",
        CT: "ct",
        超音波: "us",
        DX: "dx",
        MG: "mg",
        BMD: "bmd",
        CT後處理: "ctaPostProcessing",
        CTA後處理: "ctaPostProcessing",
      };

      const colIndices: Record<string, number> = {};
      Object.keys(fieldMap).forEach((key) => {
        const idx = headers.findIndex(
          (h) => h === key || h === fieldMap[key] || h.includes(key),
        );
        if (idx !== -1) colIndices[fieldMap[key]] = idx;
      });

      const radiographerNames = Object.keys(
        workloadData.reduce(
          (acc, d) => ({ ...acc, [d.radiographerName]: 1 }),
          {},
        ),
      );

      const dailyRecords: Partial<RadiographerDailyWorkload>[] = [];

      // 無論是否已在編輯狀態，都以畫面上最新的資料作為基底
      const newData: Record<string, any> = {};
      workloadData.forEach((d) => {
        newData[d.radiographerName] = { ...d };
      });

      let parsedCount = 0;

      rows.slice(1).forEach((row) => {
        const dateStr = String(row[dateIdx] || "").trim();
        const nameStr = String(row[nameIdx] || "").trim();

        if (!dateStr || !nameStr || !radiographerNames.includes(nameStr))
          return;

        // Convert Excel date or text to YYYY-MM-DD
        let formattedDate = dateStr;
        const dObj = new Date(dateStr);
        if (!isNaN(dObj.getTime())) {
          formattedDate = dObj.toISOString().split("T")[0];
        } else {
          // Excel serial date to JS Date
          const serial = parseFloat(dateStr);
          if (!isNaN(serial)) {
            const jsDate = new Date(
              Math.round((serial - 25569) * 86400 * 1000),
            );
            formattedDate = jsDate.toISOString().split("T")[0];
          }
        }

        const record: Partial<RadiographerDailyWorkload> = {
          date: formattedDate,
          radiographerName: nameStr,
        };

        // Sum into monthly data
        if (!newData[nameStr]) newData[nameStr] = {};

        const existingDData = cycleDailyData.find(
          (d) => d.date === formattedDate && d.radiographerName === nameStr
        );

        Object.keys(colIndices).forEach((field) => {
          const valStr = String(row[colIndices[field]] || "0").replace(
            /,/g,
            ""
          );
          const val = parseFloat(valStr) || 0;
          
          // 無論是 0 還是大於 0，只要欄位在 Excel 有出現就寫入 record，讓後端能正確覆蓋/清空
          (record as Record<string, number | string | undefined>)[field] = val;
          
          // 計算差異值 (Delta) 加到 UI 的 newData 上，避免重複匯入時數字疊加
          const oldVal = existingDData ? (existingDData[field] || 0) : 0;
          const delta = val - oldVal;
          if (delta !== 0) {
            newData[nameStr][field] = (newData[nameStr][field] || 0) + delta;
          }
        });

        dailyRecords.push(record);
        parsedCount++;
      });

      if (parsedCount === 0) {
        alert("找不到任何有效的資料列！請確認人員名稱與系統相符。");
        return;
      }

      try {
        await db.saveDailyWorkloads(dailyRecords);
        setRefreshCycleDailyDataTrigger(prev => prev + 1);
        setEditingData(newData);
        setIsEditing(true);
        alert(
          `✅ 成功匯入並儲存 ${parsedCount} 筆每日明細資料！\n\n畫面上的月總量已自動更新，請確認總量無誤後點擊「儲存」按鈕以更新本週期的月總量。`,
        );
      } catch (err) {
        alert("儲存每日明細失敗：" + err);
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = "";
  };

  const handleExportDaily = async () => {
    try {
      const check=captureReport();
      const startDate = generalDates[0];
      const endDate = generalDates[generalDates.length - 1];
      if (!startDate || !endDate) return;

      const dailyData = cycleDailyData.filter(row=>row.date>=startDate&&row.date<=endDate).map(row=>({...row}));
      if (dailyData.length === 0) {
        alert(`這段期間 (${startDate} ~ ${endDate}) 沒有找到每日明細資料。`);
        return;
      }

      const ExcelJS = await loadExcelJS();
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("每日工作量明細");
      initializeExcelWorkbook(workbook, `每日放射師工作量明細 ${startDate} ~ ${endDate}`);

      worksheet.columns = [
        { header: "日期", key: "date", width: 15 },
        { header: "姓名", key: "radiographerName", width: 15 },
        { header: "MR", key: "mr", width: 10 },
        { header: "MR(大男)", key: "mrLargeMale", width: 10 },
        { header: "MR(大女)", key: "mrLargeFemale", width: 10 },
        { header: "MR(中)", key: "mrMedium", width: 10 },
        { header: "MR(小)", key: "mrSmall", width: 10 },
        { header: "MR後處理", key: "mrPostProcessing", width: 12 },
        { header: "CT", key: "ct", width: 10 },
        { header: "超音波", key: "us", width: 10 },
        { header: "DX", key: "dx", width: 10 },
        { header: "MG", key: "mg", width: 10 },
        { header: "BMD", key: "bmd", width: 10 },
        { header: "CT後處理", key: "ctaPostProcessing", width: 10 },
      ];

      // Sort by date, then name
      dailyData.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.radiographerName.localeCompare(b.radiographerName);
      });

      dailyData.forEach((d) => worksheet.addRow(d));

      worksheet.spliceRows(1, 0, [], []);
      styleExcelTitle(worksheet, "每日放射師工作量明細", 14);
      worksheet.mergeCells(2, 1, 2, 14);
      worksheet.getCell(2, 1).value = `統計區間：${startDate} ~ ${endDate}；${reportReadLabel(reportRead.checkedAt)}`;
      worksheet.getCell(2, 1).font = { name: "微軟正黑體", italic: true, color: { argb: "FF475569" } };
      worksheet.getCell(2, 1).alignment = { horizontal: "center", vertical: "middle" };
      finalizeExcelWorksheet(worksheet, { headerRows: [3], dataStartRow: 4, lastColumn: 14, freezeRows: 3, autoFilter: true });

      const buffer = await workbook.xlsx.writeBuffer();
      check();
      downloadExcelBuffer(buffer, `每日放射師工作量明細_${startDate}_${endDate}.xlsx`);
    } catch (e: any) {
      console.error("Export daily Excel failed", e);
      alert(`匯出每日 Excel 失敗: ${e.message}`);
    }
  };

  const handleExport = async () => {
    try {
      const check=captureReport();
      const ExcelJS = await loadExcelJS();
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("工作量統計");
      initializeExcelWorkbook(workbook, `放射師工作量統計 ${currentMonth}`);

      const assistantNames = getRadiographerAssistantNames(radiographers);
      const summaryWorkloadData = orderMonthlySummaryRows(
        workloadData,
        assistantNames,
      );
      const filteredDisplayData = excludeRowsFromRankedSheets(
        displayData,
        assistantNames,
      );

      // 取得標題資訊
      const startDate = generalDates[0] || "";
      const endDate = generalDates[generalDates.length - 1] || "";
      const [y, m] = currentMonth.split("-").map(Number);
      const mm = String(m).padStart(2, "0");
      const cycleText = `第${m}週期`;
      const dateRangeText =
        startDate && endDate
          ? `${startDate.substring(5).replace("-", "/")}-${endDate.substring(5).replace("-", "/")}`
          : "";
      const titleText = `${y}年 ${mm}月放射師工作量統計（排班週期：${cycleText} (${dateRangeText})）`;
      const reportReferenceDate =
        endDate || `${currentMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
      const exportedUsers = radiographers.filter((user) =>
        summaryWorkloadData.some((row) => row.name === user.name),
      );
      const birthDateUsers = exportedUsers.filter(
        (user) => user.isRadiographer,
      );
      const birthDatesByUserId = await fetchRadiographerBirthDates(
        birthDateUsers.map((user) => user.id),
      );
      const getAgeForName = (name: string): number | "" => {
        const user = exportedUsers.find((candidate) => candidate.name === name);
        if (!user) return "";
        return calculateAgeOnDate(
          birthDatesByUserId[user.id],
          reportReferenceDate,
        ) ?? "";
      };
      let gradeRecords: GradeSummaryRecord[] = [];
      let gradeReadWarning = "";
      try { gradeRecords = await fetchGradeSummary(exportedUsers.filter(user => user.isRadiographer && canReadGrades(currentUser, user.id)).map(user => user.id), currentUser.authUserId); }
      catch (error) { gradeReadWarning = gradeError(error); }
      const getGradeForName = (name: string) => {
        const matches = exportedUsers.filter(user => user.name === name && user.isRadiographer);
        if (matches.length !== 1) return "不適用／待核對人員";
        if (!canReadGrades(currentUser, matches[0].id)) return "限本人／主管查看";
        if (gradeReadWarning) return "核定資料未就緒";
        const grade = effectiveGrade(gradeRecords, matches[0].id, reportReferenceDate);
        return grade ? `T${grade.level}${grade.effective_date! > toLocalISOString(new Date()) ? "（預定）" : ""}` : "未核定";
      };
      const missingBirthDateNames = birthDateUsers
        .filter((user) => !birthDatesByUserId[user.id])
        .map((user) => user.name);

      // 1. 新增第一列 Title (合併 A 到 AN) 40 欄
      worksheet.mergeCells("A1:AN1");
      const titleCell = worksheet.getCell("A1");
      titleCell.value = titleText;
      titleCell.font = { size: 16, bold: true, name: "微軟正黑體" };
      titleCell.alignment = { vertical: "middle", horizontal: "center" };
      worksheet.getRow(1).height = 35;

      // 2. 準備第二與第三列 (合併欄位與子標題)
      worksheet.mergeCells("A2:A3");
      worksheet.getCell("A2").value = "年紀";

      worksheet.mergeCells("B2:B3");
      worksheet.getCell("B2").value = "姓名";

      worksheet.mergeCells("C2:J2");
      worksheet.getCell("C2").value = "上班天數";

      worksheet.mergeCells("K2:AF2");
      worksheet.getCell("K2").value = "現場工作量";

      worksheet.mergeCells("AG2:AI2");
      worksheet.getCell("AG2").value = "遠班工作量";

      worksheet.mergeCells("AJ2:AJ3");
      worksheet.getCell("AJ2").value = "現場加權";

      worksheet.mergeCells("AK2:AK3");
      worksheet.getCell("AK2").value = "遠班加權";

      worksheet.mergeCells("AL2:AL3");
      worksheet.getCell("AL2").value = "總加權";

      worksheet.mergeCells("AM2:AM3");
      worksheet.getCell("AM2").value = "教學與學習";

      worksheet.mergeCells("AN2:AN3");
      worksheet.getCell("AN2").value = "預估日期";

      // 欄位標題 (Row 3)
      const headersRow3 = [
        "", // A3 (merged)
        "", // B3 (merged)
        "上班天數",
        "現場天數",
        "遠班",
        "北投天數",
        "大直天數",
        "休假",
        "備註",
        "配合銷假",
        "場控",
        "輔控",
        "排班",
        "MR大男",
        "MR大女",
        "MR中",
        "MR小",
        "MR後處理",
        "腹",
        "乳",
        "心",
        "甲",
        "頸動脈",
        "P女",
        "P男",
        "肝纖",
        "CT",
        "CTA",
        "CT後處理",
        "DX",
        "MG",
        "BMD",
        "報告登打",
        "影像校對",
        "台積電報告",
        "", // AJ3
        "", // AK3
        "", // AL3
        "", // AM3
        "", // AN3 (merged)
      ];
      worksheet.getRow(3).values = headersRow3;

      // 設定標題列樣式 (Row 2 & 3)
      [2, 3].forEach((r) => {
        const row = worksheet.getRow(r);
        row.height = r === 3 ? 35 : 25;
        for (let i = 1; i <= 40; i++) {
          const cell = row.getCell(i);
          cell.font = {
            bold: true,
            size: 12,
            name: "微軟正黑體",
            color: { argb: "FF333333" },
          };
          cell.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
          };

          // 區塊最後一欄使用粗線劃分
          const isBlockEnd = [
            1, 2, 10, 13, 18, 26, 32, 35, 36, 37, 38, 39, 40,
          ].includes(i);
          cell.border = {
            top: { style: "thin", color: { argb: "FFCCCCCC" } },
            left: { style: "thin", color: { argb: "FFCCCCCC" } },
            bottom: { style: "thin", color: { argb: "FFCCCCCC" } },
            right: {
              style: isBlockEnd ? "medium" : "thin",
              color: { argb: isBlockEnd ? "FF888888" : "FFCCCCCC" },
            },
          };

          // 預設底色
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF2F2F2" },
          };
        }
      });

      // 覆寫第二列主標題與最後三欄加權顏色的底色
      worksheet.getCell("C2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE2EFDA" },
      }; // 淡綠色 - 上班天數
      worksheet.getCell("K2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFF2CC" },
      }; // 淡黃色 - 現場工作量
      worksheet.getCell("AG2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDDEBF7" },
      }; // 淡藍色 - 遠班工作量

      // 覆寫三個加權欄位 (Row 2, AI, AJ, AK) 的底色
      worksheet.getCell("AJ2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFF2CC" },
      }; // 現場加權 (黃色系)
      worksheet.getCell("AK2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDDEBF7" },
      }; // 遠班加權 (藍色系)
      worksheet.getCell("AL2").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFCE4D6" },
      }; // 總加權 (橘色系)

      const sortDesc = (a: any, b: any) => {
        const ta = Math.round(
          computeTotalUnits(a) +
            (includeEstimation
              ? (a.estOnsiteUnits || 0) + (a.estRemoteUnits || 0)
              : 0),
        );
        const tb = Math.round(
          computeTotalUnits(b) +
            (includeEstimation
              ? (b.estOnsiteUnits || 0) + (b.estRemoteUnits || 0)
              : 0),
        );
        const tenureForName = (name: string) => {
          const matches = exportedUsers.filter(user => user.name === name);
          return matches.length === 1 ? tenureMonthsOnDate(matches[0].hireDate, reportReferenceDate) : null;
        };
        const categoryDifference = reportCategoryRank(a.name) - reportCategoryRank(b.name);
        if (categoryDifference) return categoryDifference;
        const aRank = manualReportOrder.indexOf(reportOrderId(a.name));
        const bRank = manualReportOrder.indexOf(reportOrderId(b.name));
        if (aRank >= 0 || bRank >= 0) return (aRank < 0 ? Number.MAX_SAFE_INTEGER : aRank) - (bRank < 0 ? Number.MAX_SAFE_INTEGER : bRank);
        return compareTenureWorkload(tenureForName(a.name), tenureForName(b.name), ta, tb);
      };

      // 資料列
      [...summaryWorkloadData].sort(sortDesc).forEach((row) => {
        const isAssistantRow = assistantNames.has(row.name);
        let richTextValue: any = { richText: [] };
        if (row.teachingDates && Object.keys(row.teachingDates).length > 0) {
          const parts = Object.entries(row.teachingDates).map(
            ([cat, dates]: any) => `${cat}${dates.size}天`,
          );
          richTextValue.richText.push({
            text: `教學：${parts.join("，")}`,
            font: { color: { argb: "FFD32F2F" }, name: "微軟正黑體", size: 11 },
          });
        }
        if (row.learningDates && Object.keys(row.learningDates).length > 0) {
          const parts = Object.entries(row.learningDates).map(
            ([cat, dates]: any) => `${cat}${dates.size}天`,
          );
          if (richTextValue.richText.length > 0)
            richTextValue.richText.push({ text: "\n" });
          richTextValue.richText.push({
            text: `學習：${parts.join("，")}`,
            font: { color: { argb: "FF1976D2" }, name: "微軟正黑體", size: 11 },
          });
        }
        const teachingLearningRemark =
          richTextValue.richText.length > 0 ? richTextValue : "";

        const excelRow = worksheet.addRow([
          getAgeForName(row.name),
          row.name,
          row.workDays || 0,
          row.onSiteDays || 0,
          row.remoteDays || 0,
          row.beitouDays || 0,
          row.dazhiDays || 0,
          row.offDays || 0,
          row.remarks || "",
          row.coopLeave || "",
          row.floorControl || 0,
          row.assist || 0,
          row.scheduler || 0,
          (row.mrLargeMale || 0) + ((row as any).mrLargeMaleTeaching || 0),
          (row.mrLargeFemale || 0) + ((row as any).mrLargeFemaleTeaching || 0),
          (row.mrMedium || 0) + ((row as any).mrMediumTeaching || 0),
          (row.mrSmall || 0) + ((row as any).mrSmallTeaching || 0),
          row.mrPostProcessing || 0,
          (row.usA || 0) + ((row as any).usATeaching || 0),
          (row.usBreast || 0) + ((row as any).usBreastTeaching || 0),
          (row.usHeart || 0) + ((row as any).usHeartTeaching || 0),
          (row.usThy || 0) +
            (row.usNeck || 0) +
            ((row as any).usThyTeaching || 0) +
            ((row as any).usNeckTeaching || 0), // 甲 = Thy + Neck
          (row.usCCA || 0) + ((row as any).usCCATeaching || 0), // 頸動脈(CCA) = CCA
          (row.usPelvisFemale || 0) +
            ((row as any).usPelvisFemaleTeaching || 0),
          (row.usPelvisMale || 0) + ((row as any).usPelvisMaleTeaching || 0),
          (row.usFibrosis || 0) + ((row as any).usFibrosisTeaching || 0),
          (row.ct || 0) + ((row as any).ctTeaching || 0),
          (row.cta || 0) + ((row as any).ctaTeaching || 0),
          row.ctaPostProcessing || 0,
          (row.dx || 0) + ((row as any).dxTeaching || 0),
          (row.mg || 0) + ((row as any).mgTeaching || 0),
          (row.bmd || 0) + ((row as any).bmdTeaching || 0),
          row.reportTyping || 0,
          row.proofreader || 0,
          row.tsmcReport || 0,
          Math.round(
            computeUnits(row, onsiteFieldKeys) +
              (includeEstimation ? row.estOnsiteUnits || 0 : 0),
          ),
          Math.round(
            computeUnits(row, remoteFieldKeys) +
              (includeEstimation ? row.estRemoteUnits || 0 : 0),
          ),
          Math.round(
            computeTotalUnits(row) +
              (includeEstimation
                ? (row.estOnsiteUnits || 0) + (row.estRemoteUnits || 0)
                : 0),
          ),
          teachingLearningRemark,
          row.estRemark || "",
        ]);

        excelRow.height = 35; // 讓資料列也能換行
        excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { size: 11, name: "微軟正黑體" };
          cell.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
          };

          const isBlockEnd = [
            1, 2, 10, 13, 18, 26, 32, 35, 36, 37, 38, 39, 40,
          ].includes(colNumber);
          cell.border = {
            top: { style: "thin", color: { argb: "FFEEEEEE" } },
            left: { style: "thin", color: { argb: "FFEEEEEE" } },
            bottom: { style: "thin", color: { argb: "FFEEEEEE" } },
            right: {
              style: isBlockEnd ? "medium" : "thin",
              color: { argb: isBlockEnd ? "FF888888" : "FFEEEEEE" },
            },
          };

          // 資料列最後三欄顏色
          if (colNumber === 36) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFFFF9E6" },
            }; // 極淡黃
          } else if (colNumber === 37) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFF0F6FA" },
            }; // 極淡藍
          } else if (colNumber === 38) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFFDF3EB" },
            }; // 極淡橘
          }

          if (isAssistantRow && colNumber >= 3) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFE7E6E6" },
            };
            cell.font = {
              ...cell.font,
              color: { argb: "FF666666" },
            };
          }
        });
      });

      // 設定欄寬
      worksheet.columns = [
        { width: 8 }, // A: 年紀
        { width: 12 }, // B: 姓名
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 25 },
        { width: 18 }, // B-I: 上班天數~配合銷假
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 9 },
        { width: 9 },
        { width: 8 },
        { width: 8 },
        { width: 12 }, // 17: MR後處理
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 },
        { width: 8 }, // 30: MG
        { width: 8 }, // 31: BMD (J-AE: 現場工作量)
        { width: 10 }, // 32: 報告登打
        { width: 10 }, // 33: 影像校對
        { width: 12 }, // 34: 台積電報告 (AF-AH: 遠班工作量)
        { width: 12 }, // 35: 現場加權
        { width: 12 }, // 36: 遠班加權
        { width: 12 }, // 37: 總加權
        { width: 30 }, // 38: 教學與學習
        { width: 20 }, // 39: 預估日期 (AI-AM)
      ];

      // --- 第二個工作表：排序 ---
      const worksheet2 = workbook.addWorksheet("排序");

      const groupedData: Record<string, any[]> = {};
      const unassignedData: any[] = [];
      groups.forEach((g) => {
        groupedData[g.id] = [];
      });
      filteredDisplayData.forEach((row) => {
        const user = radiographers.find((r) => r.name === row.name);
        const gid = user ? groupAssignments[user.id] : undefined;
        if (gid && groupedData[gid] !== undefined) groupedData[gid].push(row);
        else unassignedData.push(row);
      });

      const applyHeaderStyle = (rowObj: any, bgArgb: string) => {
        rowObj.height = 35;
        rowObj.eachCell({ includeEmpty: true }, (cell: any) => {
          cell.font = {
            bold: true,
            size: 12,
            name: "微軟正黑體",
            color: { argb: "FF333333" },
          };
          cell.alignment = {
            vertical: "middle",
            horizontal: "center",
            wrapText: true,
          };
          cell.border = {
            top: { style: "thin", color: { argb: "FFCCCCCC" } },
            left: { style: "thin", color: { argb: "FFCCCCCC" } },
            bottom: { style: "thin", color: { argb: "FFCCCCCC" } },
            right: { style: "thin", color: { argb: "FFCCCCCC" } },
          };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: bgArgb },
          };
        });
      };

      const renderGroupSheet2 = (title: string, rows: any[]) => {
        if (rows.length === 0) return;
        rows.sort(sortDesc);

        const titleRow = worksheet2.addRow([title, "", "", "", "", "", ""]);
        worksheet2.mergeCells(titleRow.number, 1, titleRow.number, 7);
        applyHeaderStyle(titleRow, "FFDDEBF7");
        titleRow.getCell(1).alignment = {
          vertical: "middle",
          horizontal: "left",
          indent: 1,
        };

        const colHeaderRow = worksheet2.addRow([
          "年紀",
          "姓名",
          "上班天數",
          "現場單位",
          "遠班單位",
          "總單位",
          "教學與學習",
        ]);
        applyHeaderStyle(colHeaderRow, "FFF2F2F2");

        rows.forEach((row) => {
          const onsite = Math.round(
            computeUnits(row, onsiteFieldKeys) +
              (includeEstimation ? row.estOnsiteUnits || 0 : 0),
          );
          const remote = Math.round(
            computeUnits(row, remoteFieldKeys) +
              (includeEstimation ? row.estRemoteUnits || 0 : 0),
          );
          const total = Math.round(
            computeTotalUnits(row) +
              (includeEstimation
                ? (row.estOnsiteUnits || 0) + (row.estRemoteUnits || 0)
                : 0),
          );

          let richTextValue: any = { richText: [] };
          if (row.teachingDates && Object.keys(row.teachingDates).length > 0) {
            const parts = Object.entries(row.teachingDates).map(
              ([cat, dates]: any) => `${cat}${dates.size}天`,
            );
            richTextValue.richText.push({
              text: `教學：${parts.join("，")}`,
              font: {
                color: { argb: "FFD32F2F" },
                name: "微軟正黑體",
                size: 11,
              },
            });
          }
          if (row.learningDates && Object.keys(row.learningDates).length > 0) {
            const parts = Object.entries(row.learningDates).map(
              ([cat, dates]: any) => `${cat}${dates.size}天`,
            );
            if (richTextValue.richText.length > 0)
              richTextValue.richText.push({ text: "\n" });
            richTextValue.richText.push({
              text: `學習：${parts.join("，")}`,
              font: {
                color: { argb: "FF1976D2" },
                name: "微軟正黑體",
                size: 11,
              },
            });
          }
          const teachingLearningRemark =
            richTextValue.richText.length > 0 ? richTextValue : "";

          const dataRow = worksheet2.addRow([
            getAgeForName(row.name),
            row.name,
            row.workDays || 0,
            onsite,
            remote,
            total,
            teachingLearningRemark,
          ]);

          dataRow.height = 35;
          dataRow.eachCell({ includeEmpty: true }, (cell: any) => {
            cell.font = { size: 11, name: "微軟正黑體" };
            cell.alignment = {
              vertical: "middle",
              horizontal: "center",
              wrapText: true,
            };
            cell.border = {
              top: { style: "thin", color: { argb: "FFEEEEEE" } },
              left: { style: "thin", color: { argb: "FFEEEEEE" } },
              bottom: { style: "thin", color: { argb: "FFEEEEEE" } },
              right: { style: "thin", color: { argb: "FFEEEEEE" } },
            };
          });
        });

        worksheet2.addRow([]);
      };

      groups.forEach((g) => renderGroupSheet2(g.name, groupedData[g.id]));
      renderGroupSheet2("未分組", unassignedData);

      worksheet2.columns = [
        { width: 8 },
        { width: 15 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 30 },
      ];

      // --- 第三個工作表：排序+檢查量 ---
      const worksheet3 = workbook.addWorksheet("排序+檢查量");

      const renderGroupSheet3 = (title: string, rows: any[]) => {
        if (rows.length === 0) return;
        rows.sort(sortDesc);

        const titleRow = worksheet3.addRow([
          title,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
        ]);
        worksheet3.mergeCells(titleRow.number, 1, titleRow.number, 16);
        applyHeaderStyle(titleRow, "FFDDEBF7");
        titleRow.getCell(1).alignment = {
          vertical: "middle",
          horizontal: "left",
          indent: 1,
        };

        const colHeaderRow = worksheet3.addRow([
          "年紀",
          "姓名",
          "上班天數",
          "現場單位",
          "場控天數",
          "MR",
          "MR後處理",
          "US",
          "CT+CTA",
          "CT後處理",
          "BMD+DX+MG",
          "影像校對",
          "報告登打",
          "遠班單位",
          "總單位",
          "教學與學習",
        ]);
        applyHeaderStyle(colHeaderRow, "FFF2F2F2");

        // 將現場單位與其附件上黃色，遠班上藍色，總單位上橘色
        for (let i = 4; i <= 13; i++) {
          colHeaderRow.getCell(i).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFFF2CC" },
          };
        }
        colHeaderRow.getCell(14).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFDDEBF7" },
        };
        colHeaderRow.getCell(15).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFCE4D6" },
        };

        rows.forEach((row) => {
          const onsite = Math.round(
            computeUnits(row, onsiteFieldKeys) +
              (includeEstimation ? row.estOnsiteUnits || 0 : 0),
          );
          const remote = Math.round(
            computeUnits(row, remoteFieldKeys) +
              (includeEstimation ? row.estRemoteUnits || 0 : 0),
          );
          const total = Math.round(
            computeTotalUnits(row) +
              (includeEstimation
                ? (row.estOnsiteUnits || 0) + (row.estRemoteUnits || 0)
                : 0),
          );

          const mrTotal = row.mr || 0;
          const mrPostTotal = row.mrPostProcessing || 0;
          const usTotal = row.us || 0;
          const ctCtaTotal = (row.ct || 0) + (row.cta || 0);
          const ctaPostTotal = row.ctaPostProcessing || 0;
          const bmdDxMgTotal = (row.bmd || 0) + (row.dx || 0) + (row.mg || 0);
          const proofTotal = row.proofreader || row.imageProofing || 0;
          const reportTotal = row.reportTyping || row.reportEntry || 0;

          let richTextValue: any = { richText: [] };
          if (row.teachingDates && Object.keys(row.teachingDates).length > 0) {
            const parts = Object.entries(row.teachingDates).map(
              ([cat, dates]: any) => `${cat}${dates.size}天`,
            );
            richTextValue.richText.push({
              text: `教學：${parts.join("，")}`,
              font: {
                color: { argb: "FFD32F2F" },
                name: "微軟正黑體",
                size: 11,
              },
            });
          }
          if (row.learningDates && Object.keys(row.learningDates).length > 0) {
            const parts = Object.entries(row.learningDates).map(
              ([cat, dates]: any) => `${cat}${dates.size}天`,
            );
            if (richTextValue.richText.length > 0)
              richTextValue.richText.push({ text: "\n" });
            richTextValue.richText.push({
              text: `學習：${parts.join("，")}`,
              font: {
                color: { argb: "FF1976D2" },
                name: "微軟正黑體",
                size: 11,
              },
            });
          }
          const teachingLearningRemark =
            richTextValue.richText.length > 0 ? richTextValue : "";

          const dataRow = worksheet3.addRow([
            getAgeForName(row.name),
            row.name,
            row.workDays || 0,
            onsite,
            row.floorControl || 0,
            mrTotal,
            mrPostTotal,
            usTotal,
            ctCtaTotal,
            ctaPostTotal,
            bmdDxMgTotal,
            proofTotal,
            reportTotal,
            remote,
            total,
            teachingLearningRemark,
          ]);

          dataRow.height = 35;
          dataRow.eachCell({ includeEmpty: true }, (cell: any) => {
            cell.font = { size: 11, name: "微軟正黑體" };
            cell.alignment = {
              vertical: "middle",
              horizontal: "center",
              wrapText: true,
            };
            cell.border = {
              top: { style: "thin", color: { argb: "FFEEEEEE" } },
              left: { style: "thin", color: { argb: "FFEEEEEE" } },
              bottom: { style: "thin", color: { argb: "FFEEEEEE" } },
              right: { style: "thin", color: { argb: "FFEEEEEE" } },
            };
          });
        });

        worksheet3.addRow([]);
      };

      groups.forEach((g) => renderGroupSheet3(g.name, groupedData[g.id]));
      renderGroupSheet3("未分組", unassignedData);

      worksheet3.columns = [
        { width: 8 }, // 年紀
        { width: 12 }, // 姓名
        { width: 10 }, // 上班天數
        { width: 10 }, // 現場單位
        { width: 10 }, // 場控天數
        { width: 10 }, // MR
        { width: 14 }, // MR後處理
        { width: 10 }, // US
        { width: 12 }, // CT+CTA
        { width: 14 }, // CT後處理
        { width: 16 }, // BMD+DX+MG
        { width: 14 }, // 影像校對
        { width: 14 }, // 報告登打
        { width: 10 }, // 遠班單位
        { width: 10 }, // 總單位
        { width: 30 }, // 教學與學習
      ];

      const getTenureForName = (name: string) => {
        const matches = exportedUsers.filter(user => user.name === name);
        return matches.length === 1 ? formatTenureOnDate(matches[0].hireDate, reportReferenceDate) : "";
      };
      const skillSnapshotDate = toLocalISOString(new Date());
      const skillReportForName = (name: string) => {
        const matches = exportedUsers.filter(user => user.name === name && user.isRadiographer);
        return buildSkillReport(matches.length === 1 ? matches[0] : undefined);
      };
      [worksheet, worksheet2, worksheet3].forEach(sheet => {
        addTenureColumn(sheet, getTenureForName);
        addMonthlyReportColumn(sheet, 3, "已具備技能", name => skillReportForName(name)?.coverage || "—");
        addMonthlyReportColumn(sheet, 4, "技能分布", name => skillReportForName(name)?.distribution || "—");
        addMonthlyReportColumn(sheet, 5, "學習中技能", name => skillReportForName(name)?.learning || "—");
        sheet.getColumn(4).width = 55;
        sheet.getColumn(5).width = 28;
        moveMonthlyNameFirst(sheet, 6);
      });
      const talentSheet = workbook.addWorksheet("職等與貢獻參考");
      talentSheet.addRow(["職等參考與本期貢獻"]);
      talentSheet.addRow([`工作量：${startDate}～${endDate}；年紀／年資／職等基準：${reportReferenceDate}；技能擷取：${skillSnapshotDate}（目前登錄，非歷史月底快照）；${includeEstimation ? "工作量含預估／採排定工作日" : "不含預估"}`]);
      talentSheet.addRow(["姓名", "分類", "年紀", "年資", "已具備技能", "技能分布", "學習中技能", "核定職等", "工作量總單位", "計算工作日", "每工作日單位", "教學紀錄", "學習紀錄", "覆核說明"]);
      [...summaryWorkloadData].sort(sortDesc).forEach(row => {
        const skills = skillReportForName(row.name);
        const units = reportPoints(row), days = contributionDays(row);
        talentSheet.addRow([row.name, groups.find(group => group.id === groupAssignments[reportOrderId(row.name)])?.name || "未分類", getAgeForName(row.name), getTenureForName(row.name), skills?.coverage || "—", skills?.distribution || "—", skills?.learning || "—", getGradeForName(row.name), units, days, contributionPerDay(units, days), trainingDaysText(row.teachingDates), trainingDaysText(row.learningDates), "技能涵蓋不代表熟練；品質、leadership、配合與特殊貢獻待覆核；年紀不換算加分；未自動計算 PPF"]);
      });
      if (gradeReadWarning) { const warningRow = talentSheet.addRow([`職等欄未能載入：${gradeReadWarning}`]); talentSheet.mergeCells(warningRow.number, 1, warningRow.number, 14); }
      talentSheet.mergeCells("A1:N1");
      talentSheet.mergeCells("A2:N2");
      talentSheet.columns = [14,16,8,12,14,55,28,12,18,14,18,30,30,60].map(width => ({ width }));
      talentSheet.getColumn(11).numFmt = "0.0";
      finalizeExcelWorksheet(talentSheet, { headerRows: [3], dataStartRow: 4, lastColumn: 14, freezeRows: 3, autoFilter: false });
      emphasizeMonthlyNames(talentSheet, summaryWorkloadData.map(row => row.name));
      talentSheet.getRow(3).eachCell((cell, col) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col <= 8 ? "FFE6ECF5" : "FFE1F0EA" } }; cell.font = { ...cell.font, bold: true, color: { argb: col <= 8 ? "FF17365D" : "FF226044" } }; });
      const skillSheet = workbook.addWorksheet("技能明細");
      const matrixPeople = [...summaryWorkloadData].sort(sortDesc).flatMap(row => {
        const matches = exportedUsers.filter(user => user.name === row.name && user.isRadiographer);
        return matches.length === 1 ? [{ name: row.name, group: groups.find(group => group.id === groupAssignments[matches[0].id])?.name || "未分類", user: matches[0] }] : [];
      });
      writeSkillReviewMatrix(skillSheet, matrixPeople, skillSnapshotDate, `${startDate}～${endDate}`);
      // 個人工作表最後建立，固定排在所有月報與技能工作表之後。
      const liuyapingData = workloadData.find((r) => r.name === "劉雅萍");
      if (liuyapingData) {
        // 隱藏格線，讓整體看起來更像 Dashboard
        const ws4 = workbook.addWorksheet("劉雅萍", {
          views: [{ showGridLines: false }],
        });

        ws4.columns = [
          { width: 3 }, // A: Spacer / Indent
          { width: 30 }, // B: Primary Label / Text
          { width: 12 }, // C: Value 1
          { width: 15 }, // D: Label 2 / Suffix
          { width: 12 }, // E: Value 2
          { width: 35 }, // F: Extra text / Notes
        ];

        // Helpers
        const addHeader = (
          title: string,
          bg: string,
          fontColor: string = "FFFFFFFF",
        ) => {
          const r = ws4.addRow(["", title, "", "", "", ""]);
          ws4.mergeCells(`B${r.number}:F${r.number}`);
          r.height = 35;
          r.getCell(2).font = {
            name: "微軟正黑體",
            size: 16,
            bold: true,
            color: { argb: fontColor },
          };
          r.getCell(2).alignment = { vertical: "middle", horizontal: "center" };
          for (let i = 2; i <= 6; i++) {
            r.getCell(i).fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: bg },
            };
          }
          return r;
        };

        const addSubHeader = (title: string) => {
          ws4.addRow([]); // spacer
          const r = ws4.addRow(["", title, "", "", "", ""]);
          ws4.mergeCells(`B${r.number}:F${r.number}`);
          r.height = 25;
          r.getCell(2).font = {
            name: "微軟正黑體",
            size: 14,
            bold: true,
            color: { argb: "FF0052CC" },
          };
          r.getCell(2).alignment = { vertical: "middle", horizontal: "left" };
          for (let i = 2; i <= 6; i++) {
            r.getCell(i).border = {
              bottom: { style: "medium", color: { argb: "FF0052CC" } },
            };
          }
        };

        const addMetricRow = (
          label1: string,
          val1: number,
          suffix1: string,
          label2?: string,
          val2?: number,
          suffix2?: string,
        ) => {
          const r = ws4.addRow([
            "",
            label1,
            val1,
            suffix1,
            label2 || "",
            val2 !== undefined ? val2 : "",
          ]);
          r.height = 22;
          r.getCell(2).font = {
            name: "微軟正黑體",
            size: 12,
            bold: true,
            color: { argb: "FF555555" },
          };
          r.getCell(2).alignment = { vertical: "middle", horizontal: "left" };

          r.getCell(3).font = {
            name: "微軟正黑體",
            size: 14,
            bold: true,
            color: { argb: "FFD32F2F" },
          };
          r.getCell(3).alignment = { vertical: "middle", horizontal: "center" };

          r.getCell(4).font = {
            name: "微軟正黑體",
            size: 12,
            color: { argb: "FF777777" },
          };
          r.getCell(4).alignment = { vertical: "middle", horizontal: "left" };

          if (label2) {
            r.getCell(5).font = {
              name: "微軟正黑體",
              size: 12,
              bold: true,
              color: { argb: "FF555555" },
            };
            r.getCell(5).alignment = {
              vertical: "middle",
              horizontal: "right",
            };
            r.getCell(6).font = {
              name: "微軟正黑體",
              size: 14,
              bold: true,
              color: { argb: "FF1976D2" },
            };
            r.getCell(6).alignment = {
              vertical: "middle",
              horizontal: "center",
            };

            // Add suffix2 to F if needed? Actually we can just append it to label2 or just put it in F
            if (suffix2) {
              const f = r.getCell(7); // Column G isn't defined in columns but we can put suffix there, or just keep it simple.
              // Let's just put it in F and let it align left
              r.getCell(7).value = suffix2;
              r.getCell(7).font = {
                name: "微軟正黑體",
                size: 12,
                color: { argb: "FF777777" },
              };
              r.getCell(7).alignment = {
                vertical: "middle",
                horizontal: "left",
              };
            }
          }
          return r;
        };

        const addTextRow = (text: string, isIndented = false) => {
          const prefix = isIndented ? "    " : "";
          const r = ws4.addRow(["", prefix + text, "", "", "", ""]);
          ws4.mergeCells(`B${r.number}:F${r.number}`);
          r.height = Math.max(22, Math.min(58, Math.ceil((prefix.length + text.length) / 48) * 20));
          r.getCell(2).font = {
            name: "微軟正黑體",
            size: 12,
            color: { argb: isIndented ? "FF555555" : "FF333333" },
          };
          r.getCell(2).alignment = {
            vertical: "middle",
            horizontal: "left",
            wrapText: true,
          };
          return r;
        };

        // Header
        addHeader(`劉雅萍 工作職責與績效總覽 (${y}年第${m}週期)`, "FF0F4C81"); // Dark blue

        // 1. 出勤與工時 (Summary box)
        addSubHeader("【出勤與工時彙總】");
        const totalDays = liuyapingData.workDays || 0;
        const remoteDays = liuyapingData.remoteDays || 0;
        const nonRemoteDays = totalDays - remoteDays;

        // Put "總天" first as requested
        addMetricRow(
          "◆ 總上班天數",
          totalDays,
          "天",
          "總時數",
          totalDays * 8,
          "小時",
        );
        addMetricRow(
          "◆ 遠距天數",
          remoteDays,
          "天",
          "遠距時數",
          remoteDays * 8,
          "小時",
        );
        addMetricRow(
          "◆ 現場/非遠距天數",
          nonRemoteDays,
          "天",
          "現場時數",
          nonRemoteDays * 8,
          "小時",
        );

        // 2. 影像報告
        addSubHeader("【影像報告】");
        const reportTyping = liuyapingData.reportTyping || 0;
        const proofreader = liuyapingData.proofreader || 0;
        const tsmcReport = liuyapingData.tsmcReport || 0;

        addMetricRow("• 報告登打", reportTyping, "份");
        addMetricRow("• 校對影像", proofreader, "份"); // put extra note in label2
        addMetricRow("• 台積電登打校對", tsmcReport, "份");

        // 3+. 可在畫面動態調整的文字區塊；Excel 樣式仍由此處統一控制。
        monthlyReportSections.forEach((section) => {
          const sectionTitle = formatRadiographerMonthlyReportSectionTitle(
            section.title,
          );
          if (!sectionTitle) return;
          addSubHeader(sectionTitle);
          section.items.forEach((item) => {
            const formatted = formatRadiographerMonthlyReportItem(item);
            if (!formatted.text) return;
            addTextRow(formatted.text, formatted.isIndented);
          });
        });
      }

      [worksheet, worksheet2, worksheet3].forEach(sheet => {
        const note = sheet.addRow([`技能擷取日期：${skillSnapshotDate}`]);
        sheet.mergeCells(note.number, 1, note.number, sheet === worksheet ? 44 : sheet === worksheet2 ? 11 : 20);
      });

      finalizeExcelWorksheet(worksheet, { headerRows: [2, 3], dataStartRow: 4, lastColumn: 44, freezeRows: 3, autoFilter: false, alternatingRows: false });
      finalizeExcelWorksheet(worksheet2, { headerRows: [], dataStartRow: 1, lastColumn: 11, freezeRows: 2, freezeColumns: 1, autoFilter: false, alternatingRows: false });
      finalizeExcelWorksheet(worksheet3, { headerRows: [], dataStartRow: 1, lastColumn: 20, freezeRows: 2, freezeColumns: 1, autoFilter: false, alternatingRows: false });
      [worksheet, worksheet2, worksheet3].forEach(sheet => emphasizeMonthlyNames(sheet, summaryWorkloadData.map(row => row.name)));
      const ws4 = workbook.getWorksheet("劉雅萍");
      if (ws4) finalizeExcelWorksheet(ws4, { headerRows: [], dataStartRow: 1, lastColumn: 6, freezeRows: 0, freezeColumns: 0, autoFilter: false, alternatingRows: false });
      const reportNames = summaryWorkloadData.map(row => row.name);
      optimizeMonthlyReadability(worksheet, { names: reportNames, headerRows: [2, 3], skillTextColumns: [5, 6] });
      optimizeMonthlyReadability(worksheet2, { names: reportNames, skillTextColumns: [5, 6] });
      optimizeMonthlyReadability(worksheet3, { names: reportNames, skillTextColumns: [5, 6] });
      optimizeMonthlyReadability(talentSheet, { names: reportNames, headerRows: [3], skillTextColumns: [6, 7, 14] });
      optimizeMonthlyReadability(skillSheet, { names: reportNames, headerRows: [3, 4] });
      worksheet.getRow(3).height = Math.max(worksheet.getRow(3).height || 0, 44);
      skillSheet.getRow(4).height = Math.max(skillSheet.getRow(4).height || 0, 44);
      worksheet2.getColumn(2).width = 7;
      worksheet2.getColumn(3).width = 11;
      worksheet2.getColumn(4).width = 12;
      worksheet2.getColumn(10).width = 14;
      worksheet2.pageSetup.printTitlesRow = "2:2";
      worksheet3.pageSetup.printTitlesRow = "2:2";
      if (ws4) optimizeMonthlyReadability(ws4, { names: [] });
      setMonthlyReportTitle(worksheet, `${y}年 ${mm}月放射師工作量統計`, `排班週期：${cycleText}（${dateRangeText}）；${reportReadLabel(reportRead.checkedAt)}`);
      [worksheet, worksheet2, worksheet3].forEach(placeMonthlyAgeBeforeName);
      const buffer = await workbook.xlsx.writeBuffer();
      check();
      downloadExcelBuffer(buffer, `放射師工作量統計_${currentMonth}.xlsx`);
      const exportWarnings = [missingBirthDateNames.length ? `以下放射師尚未設定出生年月日，年紀欄留白：${missingBirthDateNames.join("、")}` : "", gradeReadWarning ? `核定職等資料未能載入：${gradeReadWarning}` : ""].filter(Boolean);
      if (exportWarnings.length) alert(`Excel 已匯出。\n${exportWarnings.join("\n")}`);

    } catch (e: any) {
      console.error("Excel export failed", e);
      alert(`匯出 Excel 失敗: ${e.message}`);
    }
  };



  const reportSourceError=reportRead.error||(db.isStatisticsSourceRefreshPending()?db.getPageRecoveryStatus().error:'');
  const traceRow=traceSelection?workloadData.find((row:any)=>row.name===traceSelection.name):undefined;
  return (
    <div className="h-full flex flex-col bg-slate-50 relative z-20">
      {traceRow&&traceSelection&&<WorkloadTraceDialog key={traceSelection.name} tab={traceSelection.tab} field={traceSelection.field} onTab={tab=>setTraceSelection({...traceSelection,tab,field:undefined})} onClose={()=>setTraceSelection(null)} labels={Object.fromEntries(workloadFieldMeta.map(f=>[f.key,f.label]))} model={{name:traceRow.name,from:traceRow.calculationFrom,to:traceRow.calculationTo,days:traceRow.calculationDays||[],teaching:traceRow.calculationTeaching||[],units:workloadUnitBreakdown(traceRow,[...onsiteFieldKeys,...remoteFieldKeys],weights),teachingTotals:workloadFieldMeta.filter(f=>f.key.endsWith('Teaching')).map(f=>({field:f.key,amount:traceRow[f.key]||0})),workDays:traceRow.workDays,workedDaysSoFar:traceRow.workedDaysSoFar,cutoff:estimationStartDate,includeEstimation,estimated:(traceRow.estOnsiteUnits||0)+(traceRow.estRemoteUnits||0),ready:!db.isStatisticsSourceRefreshPending()&&trialWorkloadReady&&reportRead.key===dailyWorkloadScopeKey,readAt:reportRead.checkedAt,singleDate:!!selectedDate}}/>}
      <div role={reportSourceError?'alert':'status'} className={`shrink-0 px-4 py-2 text-xs ${reportSourceError?'bg-red-50 text-red-700':'bg-slate-100 text-slate-600'}`}>
        統計期間：{generalDates[0]} ～ {generalDates.at(-1)}（含個人跨月週期與報告區間）｜{reportSourceError?`資料未完整：${reportSourceError}`:db.isStatisticsSourceRefreshPending()?'來源已更新，正在自動核對…':reportRead.key===dailyWorkloadScopeKey?reportReadLabel(reportRead.checkedAt):'資料讀取中，暫停匯出／複製'}
        <button type="button" className="ml-3 underline" onClick={()=>void db.requestPageRecovery("manual")}>重新核對</button>
        <span className="ml-2">此為 App 讀取狀態，不代表每一天上游檢查量皆已同步。</span>
      </div>
      <div className="flex-none px-4 py-3 md:px-6 md:py-4 bg-white border-b border-slate-200 shadow-sm">
        <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-3">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="p-1.5 md:p-2 bg-emerald-50 text-emerald-600 rounded-lg shrink-0">
              <BarChart3 className="w-5 h-5 md:w-6 md:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                <span>放射師工作量</span>
              </h2>
              <div className="text-[10px] md:text-xs text-slate-500 font-bold mt-1.5 flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded shrink-0">
                    一般
                  </span>
                  <span className="truncate">
                    {generalDates[0]?.replace(/-/g, "/")} ~{" "}
                    {generalDates[generalDates.length - 1]?.replace(/-/g, "/")}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="px-1.5 py-0.5 bg-purple-50 text-purple-600 rounded shrink-0">
                    影像校對
                  </span>
                  <span className="truncate">
                    {reportDates[0]?.replace(/-/g, "/")} ~{" "}
                    {reportDates[reportDates.length - 1]?.replace(/-/g, "/")}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-3 flex-wrap md:flex-nowrap w-full md:w-auto">
            {cycles && cycles.length > 0 ? (
              <select
                value={currentMonth}
                onChange={(e) => setCurrentMonth(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-2 py-1.5 outline-none focus:ring-2 focus:ring-emerald-500 font-bold text-slate-700 bg-white"
              >
                {!cycles.some(c => getRadiographerCycleMonthKey(c) === currentMonth) && (
                  <option value={currentMonth}>自訂月份 ({currentMonth})</option>
                )}
                {cycles.map((c) => {
                  const val = getRadiographerCycleMonthKey(c);
                  const month = Number(val.slice(5));
                  return (
                    <option key={c.id} value={val}>
                      {c.name.includes("/") ? `第 ${month} 週期 (${c.name})` : c.name}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                type="month"
                value={currentMonth}
                onChange={(e) => setCurrentMonth(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-2 py-1.5 outline-none focus:ring-2 focus:ring-emerald-500 font-bold text-slate-700 bg-white"
              />
            )}

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                單日
              </span>
              <select
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-sm bg-transparent outline-none focus:ring-0 font-bold text-slate-700 appearance-none cursor-pointer"
              >
                <option value="">(全部)</option>
                {generalDates.map((d) => (
                  <option key={d} value={d}>
                    {d.substring(5)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                統計至
              </span>
              <input
                type="date"
                value={estimationStartDate}
                onChange={(e) => setEstimationStartDate(e.target.value)}
                className="text-sm bg-transparent outline-none focus:ring-0 font-bold text-slate-700"
              />
              <label className="flex items-center gap-1 ml-2 cursor-pointer border-l border-slate-300 pl-2">
                <input
                  type="checkbox"
                  checked={includeEstimation}
                  onChange={(e) => setIncludeEstimation(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                  計入總和
                </span>
              </label>
            </div>

            {isEditing ? (
              <>
                <button
                  onClick={handleToggleEdit}
                  className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-sm font-bold transition-colors"
                >
                  <X size={16} /> 取消
                </button>
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className={`flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-lg text-sm font-bold transition-colors shadow-sm ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <Save size={16} /> {isSaving ? "儲存中..." : "儲存變更"}
                </button>
              </>
            ) : (
              <>
                {/* 匯入群組 */}
                <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg shadow-sm">
                  <div className="flex items-center pl-1.5">
                    <span className="text-xs text-slate-500 font-bold whitespace-nowrap">
                      目標:
                    </span>
                    <select
                      value={importTarget}
                      onChange={(e) =>
                        setImportTarget(e.target.value as WorkloadFieldKey)
                      }
                      className="text-xs text-slate-700 bg-transparent py-1 outline-none font-bold ml-1"
                    >
                      {workloadFieldMeta.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 text-xs font-bold transition-colors cursor-pointer rounded ml-1">
                      <UploadCloud size={14} /> 單欄匯入
                      <input
                        type="file"
                        accept=".xls,.xlsx,.csv"
                        className="hidden"
                        onChange={handleImportExcel}
                      />
                    </label>
                  </div>

                  <div className="w-px h-4 bg-slate-200 mx-1"></div>

                  <label
                    className="flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 px-2 py-1 text-xs font-bold transition-colors cursor-pointer rounded border border-blue-200"
                    title="匯入每日報表格式的 Excel"
                  >
                    <UploadCloud size={14} /> 每日報表匯入
                    <input
                      type="file"
                      accept=".xls,.xlsx,.csv"
                      className="hidden"
                      onChange={handleImportDailyExcel}
                    />
                  </label>
                </div>

                {/* 匯出群組 */}
                <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg shadow-sm">
                  <button
                    onClick={handleExportDaily}
                    className="flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 px-2.5 py-1 rounded text-xs font-bold transition-colors"
                    title={`匯出 ${currentMonth} 期間的每日明細`}
                  >
                    <FileSpreadsheet size={14} /> 單日匯出
                  </button>
                  <div className="w-px h-4 bg-slate-200 mx-0.5"></div>

                  <button
                    onClick={handleExport}
                    className="flex items-center gap-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 px-2.5 py-1 rounded text-xs font-bold transition-colors"
                  >
                    <FileSpreadsheet size={14} /> 月總匯出
                  </button>
                  {canEditTeachingAllocations && <button type="button" onClick={() => setShowGradeManagement(v => !v)} className="rounded border border-violet-200 px-2.5 py-1 text-xs font-bold text-violet-800">職等資格／核定</button>}
                  {canEditTeachingAllocations && <button type="button" onClick={() => setShowContributionTrial(v => !v)} className="rounded border border-teal-200 px-2.5 py-1 text-xs font-bold text-teal-800">貢獻紀錄／試算</button>}
                  {canEditTeachingAllocations && <button type="button" onClick={() => setShowTalentContribution(v => !v)} className="rounded border border-sky-200 px-2.5 py-1 text-xs font-bold text-sky-800">職等／貢獻參考</button>}
                  {canEditTeachingAllocations && <button type="button" onClick={() => setShowReportOrder(v => !v)} className="px-2.5 py-1 text-xs font-bold text-teal-700 rounded border border-teal-200">月報排序微調{manualReportOrder.length ? "（已套用）" : ""}</button>}
                </div>


                {/* 工具群組 */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleToggleEdit}
                    className="flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-sm"
                  >
                    <Edit3 size={14} /> 編輯
                  </button>
                  <button
                    onClick={() => setShowGroupPanel((v) => !v)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border shadow-sm ${
                      showGroupPanel
                        ? "bg-violet-600 text-white border-violet-700"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <Tag size={14} /> 分類
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <div className="mb-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div
                className="cursor-pointer group flex items-center gap-2"
                onClick={() => setShowWeights(!showWeights)}
              >
                <div className="flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 group-hover:bg-slate-200 text-slate-500 transition-colors">
                  {showWeights ? (
                    <ChevronUp size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-800">
                    權重設定
                  </div>
                  <div className="text-xs text-slate-500">
                    設定各類別的單位權重，儲存後會套用於總單位計算。
                  </div>
                </div>
              </div>
              {showWeights && (
                <button
                  onClick={handleSaveWeights}
                  disabled={isSavingWeights}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-white ${isSavingWeights ? "bg-slate-400" : "bg-emerald-600 hover:bg-emerald-700"}`}
                >
                  {isSavingWeights ? "儲存中..." : "儲存權重"}
                </button>
              )}
            </div>

            {showWeights && (
              <div className="mt-4 pt-4 border-t border-slate-100 animate-in fade-in slide-in-from-top-2">
                <div className="text-sm font-bold text-slate-700 mb-3">
                  一般項目權重
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                  {workloadFieldMeta
                    .filter(
                      (f) =>
                        !f.key.endsWith("Teaching") &&
                        f.key !== "floorControlOrders",
                    )
                    .map((field) => (
                      <label
                        key={field.key}
                        className="block text-xs text-slate-600"
                      >
                        <div className="mb-1 font-medium text-slate-800">
                          {field.label}
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={weights[field.key]}
                          onChange={(e) =>
                            handleWeightChange(field.key, e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-emerald-500/20"
                        />
                      </label>
                    ))}
                </div>

                <div className="text-sm font-bold text-slate-700 mb-3 mt-6 pt-4 border-t border-slate-100">
                  教學項目權重
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                  {workloadFieldMeta
                    .filter((f) => f.key.endsWith("Teaching"))
                    .map((field) => (
                      <label
                        key={field.key}
                        className="block text-xs text-slate-600"
                      >
                        <div className="mb-1 font-medium text-slate-800">
                          {field.label}
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={weights[field.key]}
                          onChange={(e) =>
                            handleWeightChange(field.key, e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-orange-50/50 px-2 py-2 text-sm text-slate-900 outline-none focus:border-orange-500 focus:ring-orange-500/20"
                        />
                      </label>
                    ))}
                </div>
              </div>
            )}
          </div>
          <div className="bg-white border border-sky-200 rounded-2xl p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <button
                type="button"
                onClick={() => setShowMonthlyReportEditor((visible) => !visible)}
                className="group flex items-center gap-2 text-left"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-50 text-sky-600 transition-colors group-hover:bg-sky-100">
                  {showMonthlyReportEditor ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-800">劉雅萍月報內容</div>
                  <div className="text-xs text-slate-500">
                    編輯文字、類型與順序；匯出時自動套用固定 Excel 格式。
                  </div>
                </div>
              </button>
              {showMonthlyReportEditor && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMonthlyReportSections(
                        cloneRadiographerMonthlyReportSections(
                          DEFAULT_RADIOGRAPHER_MONTHLY_REPORT_SECTIONS,
                        ),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    恢復預設
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMonthlyReportSections}
                    disabled={isSavingMonthlyReport}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-white ${
                      isSavingMonthlyReport
                        ? "bg-slate-400"
                        : "bg-sky-600 hover:bg-sky-700"
                    }`}
                  >
                    <Save size={14} />
                    {isSavingMonthlyReport ? "儲存中..." : "儲存月報內容"}
                  </button>
                </div>
              )}
            </div>

            {showMonthlyReportEditor && (
              <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                <div className="rounded-lg bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-800">
                  「項目」會自動加 •，「子項目」會自動加 &gt;&gt; 並縮排；不需要自行輸入符號或空格。
                </div>

                {monthlyReportSections.map((section, sectionIndex) => (
                  <div
                    key={section.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="flex flex-col gap-2 md:flex-row md:items-center">
                      <input
                        value={section.title}
                        onChange={(event) =>
                          updateMonthlyReportSection(sectionIndex, (current) => ({
                            ...current,
                            title: event.target.value,
                          }))
                        }
                        placeholder="區段名稱"
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-sky-400"
                      />
                      <div className="flex items-center gap-1 self-end md:self-auto">
                        <button
                          type="button"
                          onClick={() => moveMonthlyReportSection(sectionIndex, -1)}
                          disabled={sectionIndex === 0}
                          className="rounded p-1.5 text-slate-500 hover:bg-white disabled:opacity-25"
                          title="區段上移"
                        >
                          <ChevronUp size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveMonthlyReportSection(sectionIndex, 1)}
                          disabled={sectionIndex === monthlyReportSections.length - 1}
                          className="rounded p-1.5 text-slate-500 hover:bg-white disabled:opacity-25"
                          title="區段下移"
                        >
                          <ChevronDown size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMonthlyReportSections((previous) =>
                              previous.filter((_, index) => index !== sectionIndex),
                            )
                          }
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="刪除區段"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2">
                      {section.items.map((item, itemIndex) => (
                        <div
                          key={item.id}
                          className="grid gap-2 rounded-lg border border-slate-100 bg-white p-2 md:grid-cols-[112px_minmax(0,1fr)_auto] md:items-center"
                        >
                          <select
                            value={item.kind}
                            onChange={(event) =>
                              updateMonthlyReportSection(sectionIndex, (current) => ({
                                ...current,
                                items: current.items.map((currentItem, index) =>
                                  index === itemIndex
                                    ? {
                                        ...currentItem,
                                        kind: event.target.value as RadiographerMonthlyReportItemKind,
                                      }
                                    : currentItem,
                                ),
                              }))
                            }
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold text-slate-700 outline-none focus:border-sky-400"
                          >
                            <option value="heading">小標題</option>
                            <option value="bullet">項目 •</option>
                            <option value="nestedBullet">縮排項目 •</option>
                            <option value="detail">子項目 &gt;&gt;</option>
                          </select>
                          <textarea
                            rows={2}
                            value={item.text}
                            onChange={(event) =>
                              updateMonthlyReportSection(sectionIndex, (current) => ({
                                ...current,
                                items: current.items.map((currentItem, index) =>
                                  index === itemIndex
                                    ? { ...currentItem, text: event.target.value }
                                    : currentItem,
                                ),
                              }))
                            }
                            placeholder="輸入月報內容"
                            className="min-w-0 resize-y rounded-md border border-slate-200 px-2 py-1.5 text-sm text-slate-800 outline-none focus:border-sky-400"
                          />
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => moveMonthlyReportItem(sectionIndex, itemIndex, -1)}
                              disabled={itemIndex === 0}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-50 disabled:opacity-20"
                              title="項目上移"
                            >
                              <ChevronUp size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveMonthlyReportItem(sectionIndex, itemIndex, 1)}
                              disabled={itemIndex === section.items.length - 1}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-50 disabled:opacity-20"
                              title="項目下移"
                            >
                              <ChevronDown size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateMonthlyReportSection(sectionIndex, (current) => ({
                                  ...current,
                                  items: current.items.filter((_, index) => index !== itemIndex),
                                }))
                              }
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="刪除項目"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateMonthlyReportSection(sectionIndex, (current) => ({
                          ...current,
                          items: [
                            ...current.items,
                            {
                              id: generateUUID(),
                              kind: "bullet",
                              text: "",
                            },
                          ],
                        }))
                      }
                      className="mt-3 inline-flex items-center gap-1 rounded-lg border border-dashed border-sky-300 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-50"
                    >
                      <Plus size={13} /> 新增項目
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setMonthlyReportSections((previous) => [
                      ...previous,
                      { id: generateUUID(), title: "新區段", items: [] },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-sky-400 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-50"
                >
                  <Plus size={14} /> 新增區段
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <div className="text-sm font-bold text-slate-800">現場加權</div>
              <div className="mt-2 text-3xl font-bold text-emerald-700">
                {Math.round(onSiteUnitsSum)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                其他檢查項目的加權總和。
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <div className="text-sm font-bold text-slate-800">遠班加權</div>
              <div className="mt-2 text-3xl font-bold text-sky-700">
                {Math.round(remoteUnitsSum)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                報告登打與影像校對的加權總和。
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <div className="text-sm font-bold text-slate-800">總加權</div>
              <div className="mt-2 text-3xl font-bold text-emerald-700">
                {Math.round(totalUnitsSum)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                現場與遠班加總的整體工作量。
              </div>
            </div>
          </div>
        </div>

        {showTalentContribution && canEditTeachingAllocations && <TalentContribution rows={talentRows} date={toLocalISOString(new Date())} range={selectedDate || `${generalDates[0] || currentMonth}～${reportOrderReferenceDate}`} estimated={includeEstimation} error={reportOrderError} gradeLabels={talentGradeLabels} gradeAsOf={reportOrderReferenceDate} />}

        {showContributionTrial && canEditTeachingAllocations && <ContributionTrialPanel key={`${currentUser.id}:${currentUser.authUserId}`} rows={talentRows} currentUser={currentUser} estimated={includeEstimation} workloadReady={trialWorkloadReady} />}

        {showGradeManagement && canEditTeachingAllocations && <GradeManagement key={`${currentUser.id}:${currentUser.authUserId}`} people={radiographers} currentUser={currentUser} />}

        {/* Group Panel */}
        {showGroupPanel && (
          <div className="bg-white border border-violet-200 rounded-2xl p-4 shadow-sm mb-4">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-bold text-violet-800 flex items-center gap-2">
                <Tag size={14} /> 分類管理
              </div>
              <button
                onClick={() => setShowGroupPanel(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex gap-2 mb-3">
              <input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddGroup()}
                placeholder="輸入分類名稱（如：技術領導、儲備leader）..."
                className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-violet-400"
              />
              <button
                onClick={handleAddGroup}
                className="bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-sm font-bold flex items-center gap-1"
              >
                <Plus size={14} /> 新增
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {groups.length === 0 && (
                <div className="text-xs text-slate-400 italic">
                  尚未建立分類，新增後可在下方每人的下拉選單中指定
                </div>
              )}
              {groups.map((g, idx) => (
                <div
                  key={g.id}
                  className="flex items-center gap-1 bg-violet-50 border border-violet-200 pl-2 pr-1 py-1 rounded-lg"
                >
                  {/* reorder */}
                  <div className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => handleMoveGroup(g.id, "up")}
                      disabled={idx === 0}
                      className="text-violet-400 hover:text-violet-700 disabled:opacity-20 leading-none p-0.5"
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveGroup(g.id, "down")}
                      disabled={idx === groups.length - 1}
                      className="text-violet-400 hover:text-violet-700 disabled:opacity-20 leading-none p-0.5"
                    >
                      <ChevronDown size={13} />
                    </button>
                  </div>
                  <input
                    value={g.name}
                    onChange={(e) => handleRenameGroup(g.id, e.target.value)}
                    className="text-sm font-medium text-violet-800 bg-transparent border-none outline-none w-24"
                  />
                  <button
                    onClick={() => handleDeleteGroup(g.id)}
                    className="text-violet-200 hover:text-red-500 transition-colors"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                    放射師姓名
                  </th>
                  {showGroupPanel && groups.length > 0 && (
                    <th className="px-3 py-3 text-center text-violet-600 bg-violet-50/50 whitespace-nowrap">
                      分類
                    </th>
                  )}
                  {workloadFieldMeta
                    .filter(
                      (f) =>
                        !f.key.endsWith("Teaching") &&
                        f.key !== "floorControlPercentage",
                    )
                    .map((field) =>
                      renderSortTh(
                        field.key,
                        field.label,
                        `${getHeaderStyle(field.key)} ${shouldRenderCategorySeparator(field.key) ? "border-r-2 border-slate-300" : ""}`,
                      ),
                    )}
                  {renderSortTh(
                    "onsiteUnits",
                    "現場加權",
                    "bg-slate-100 text-slate-700",
                  )}
                  {renderSortTh(
                    "remoteUnits",
                    "遠班加權",
                    "bg-slate-100 text-slate-700",
                  )}
                  {renderSortTh(
                    "totalUnits",
                    "總加權",
                    "bg-slate-100 text-slate-700",
                  )}
                  {renderSortTh(
                    "dailyAvg",
                    "日平均",
                    "bg-emerald-50 text-emerald-700",
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayData.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        workloadFieldMeta.filter(
                          (f) =>
                            !f.key.endsWith("Teaching") &&
                            f.key !== "floorControlPercentage",
                        ).length + (showGroupPanel ? 5 : 4)
                      }
                      className="px-4 py-8 text-center text-slate-400 font-medium"
                    >
                      無資料
                    </td>
                  </tr>
                ) : (
                  displayData.map((row: any, idx) => {
                    const user = radiographers.find((r) => r.name === row.name);
                    const assignedGroupId = user
                      ? groupAssignments[user.id] || ""
                      : "";
                    const assignedGroup = groups.find(
                      (g) => g.id === assignedGroupId,
                    );
                    return (
                      <tr
                        key={row.name}
                        className="hover:bg-slate-50/50 transition-colors"
                      >
                        <td className="px-4 py-2.5 font-bold text-slate-800 sticky left-0 bg-white border-r border-slate-100 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>{row.name}</span>
                            {!isEditing&&<button type="button" onClick={()=>setTraceSelection({name:row.name,tab:'days'})} className="text-[10px] border border-slate-200 rounded px-1.5 py-0.5 text-slate-600 hover:bg-teal-50">計算來源</button>}
                            <button
                              onClick={() => setSelectedRadiographerForDetails(row.name)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-teal-50 text-teal-600 border border-teal-200 hover:bg-teal-100 hover:text-teal-700 transition-colors"
                              title="檢視/編輯單日明細"
                            >
                              📅 明細
                            </button>
                          </div>
                        </td>
                        {showGroupPanel && groups.length > 0 && (
                          <td className="px-2 py-2.5 text-center">
                            <select
                              value={assignedGroupId}
                              onChange={(e) =>
                                user &&
                                handleAssignGroup(user.id, e.target.value)
                              }
                              className="text-xs border border-slate-200 rounded px-1.5 py-1 bg-white text-slate-700 outline-none focus:ring-1 focus:ring-violet-400 max-w-[80px]"
                            >
                              <option value="">－</option>
                              {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        {workloadFieldMeta
                          .filter(
                            (f) =>
                              !f.key.endsWith("Teaching") &&
                              f.key !== "floorControlPercentage",
                          )
                          .map((field) => {
                            const isScheduleField =
                              scheduleDerivedFieldKeys.includes(field.key);
                            const getTeachingCount = (baseKey: string) => {
                              const teachingKey = `${baseKey}Teaching`;
                              return (row as any)[teachingKey] || 0;
                            };
                            const teachingCount = getTeachingCount(field.key);
                            const hasTeaching = teachingCount > 0;

                            return (
                              <td
                                key={field.key}
                                className={`px-4 py-2.5 text-center font-medium ${field.key === "cta" || field.key === "ctaPostProcessing" ? "bg-teal-50/10 text-teal-600 font-bold" : field.key === "reportTyping" ? "bg-indigo-50/10 text-indigo-600 font-bold" : field.key === "proofreader" ? "bg-purple-50/10 text-purple-600 font-bold" : "text-slate-700"} ${shouldRenderCategorySeparator(field.key) ? "border-r-2 border-slate-300" : ""}`}
                              >
                                {isEditing && !isScheduleField ? (
                                  <div className="flex flex-col items-center gap-1">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0"
                                        value={row[field.key]}
                                        onChange={(e) =>
                                          handleInputChange(
                                            row.name,
                                            field.key,
                                            e.target.value,
                                          )
                                        }
                                        className="w-16 text-center border border-emerald-200 rounded px-1 py-1 text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-emerald-50/50"
                                      />
                                      {hasTeaching && (
                                        <span
                                          className="text-[10px] text-orange-600 font-bold whitespace-nowrap"
                                          title="教學數量"
                                        >
                                          (+{teachingCount})
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-row items-center justify-center gap-1">
                                    <span role={field.key==='workDays'?'button':undefined} tabIndex={field.key==='workDays'?0:undefined} aria-label={field.key==='workDays'?`${row.name}上班天數計算明細`:undefined} onClick={()=>{if(field.key==='workDays')setTraceSelection({name:row.name,tab:'days'});}} onKeyDown={event=>{if(field.key==='workDays'&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setTraceSelection({name:row.name,tab:'days'});}}} className={field.key==='workDays'?'cursor-pointer underline decoration-dotted underline-offset-4':''}>
                                      {field.key === "usThy"
                                        ? (() => {
                                            const v =
                                              (row.usThy || 0) +
                                              (row.usNeck || 0);
                                            return v
                                              ? Math.round(+v * 10) / 10
                                              : "-";
                                          })()
                                        : scheduleDerivedFieldKeys.includes(
                                              field.key,
                                            ) ||
                                            field.key === "floorControlOrders"
                                          ? row[field.key] || "-"
                                          : (() => {
                                              const v = row[field.key];
                                              return v
                                                ? Math.round(+v * 10) / 10
                                                : "-";
                                            })()}
                                    </span>
                                    {field.key === "floorControl" &&
                                      row.estFloorControl > 0 && (
                                        <span
                                          className="text-[10px] text-emerald-600 font-bold whitespace-nowrap ml-0.5"
                                          title="預估場控天數"
                                        >
                                          (+{row.estFloorControl})
                                        </span>
                                      )}
                                    {field.key === "floorControlOrders" &&
                                      row.estFloorControlOrders > 0 && (
                                        <span
                                          className="text-[10px] text-emerald-600 font-bold whitespace-nowrap ml-0.5"
                                          title="預估場控醫令"
                                        >
                                          (+{row.estFloorControlOrders})
                                        </span>
                                      )}
                                    {hasTeaching && (
                                      <button type="button" onClick={()=>setTraceSelection({name:row.name,tab:'teaching',field:field.key})}
                                        className="text-xs text-orange-600 font-bold whitespace-nowrap underline decoration-dotted underline-offset-4"
                                        title="查看教學分配來源"
                                      >
                                        (+{teachingCount})
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        <td className="px-4 py-2.5 text-center font-bold text-slate-800 bg-slate-50">
                          {Math.round(
                            computeUnits(row, onsiteFieldKeys) +
                              (includeEstimation ? row.estOnsiteUnits || 0 : 0),
                          )}
                          {row.estOnsiteUnits > 0 && !includeEstimation && (
                            <span className="text-xs text-emerald-600 block leading-tight">
                              +{row.estOnsiteUnits}(預估)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center font-bold text-slate-800 bg-slate-50">
                          {Math.round(
                            computeUnits(row, remoteFieldKeys) +
                              (includeEstimation ? row.estRemoteUnits || 0 : 0),
                          )}
                          {row.estRemoteUnits > 0 && !includeEstimation && (
                            <span className="text-xs text-emerald-600 block leading-tight">
                              +{row.estRemoteUnits}(預估)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center font-bold text-slate-800 bg-slate-50">
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            <div className="flex items-center gap-1">
                              <button type="button" disabled={isEditing} onClick={()=>setTraceSelection({name:row.name,tab:'units'})} title="查看總點值計算來源" className="underline decoration-dotted underline-offset-4 disabled:no-underline">
                                {Math.round(
                                  computeTotalUnits(row) +
                                    (includeEstimation
                                      ? (row.estOnsiteUnits || 0) +
                                        (row.estRemoteUnits || 0)
                                      : 0),
                                )}
                              </button>
                            </div>
                            {(row.estOnsiteUnits > 0 ||
                              row.estRemoteUnits > 0) &&
                              !includeEstimation && (
                                <span className="text-xs text-emerald-600 block leading-tight">
                                  +
                                  {(row.estOnsiteUnits || 0) +
                                    (row.estRemoteUnits || 0)}
                                  (預估)
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-center font-bold text-emerald-700 bg-emerald-50/50">
                          {(!includeEstimation && estimationStartDate
                            ? row.workedDaysSoFar
                            : row.workDays) > 0
                            ? (
                                Math.round(
                                  ((computeTotalUnits(row) +
                                    (includeEstimation
                                      ? (row.estOnsiteUnits || 0) +
                                        (row.estRemoteUnits || 0)
                                      : 0)) /
                                    (!includeEstimation && estimationStartDate
                                      ? row.workedDaysSoFar
                                      : row.workDays)) *
                                    10,
                                ) / 10
                              ).toFixed(1)
                            : "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* LINE Preview */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mt-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50 gap-3">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                <MessageSquare size={15} className="text-green-600" />
                LINE 複製預覽
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-normal">
                  顯示內容：
                  <select
                    value={lineExportMode}
                    onChange={(e) => setLineExportMode(e.target.value as any)}
                    className="border border-slate-200 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-green-400"
                  >
                    <option value="ALL">綜合 (全部)</option>
                    <option value="ONSITE">現場單位</option>
                    <option value="REMOTE">遠距單班</option>
                    <option value="TOTAL">總單位</option>
                    <option value="TOTAL_AVG">總單位 + 日平均</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 font-normal">
                  單日過濾：
                  <select
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="border border-slate-200 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-green-400"
                  >
                    <option value="">(全部)</option>
                    {generalDates.map((d) => (
                      <option key={d} value={d}>
                        {d.substring(5)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-col md:items-end gap-2">
              <div className="flex items-center gap-1.5 flex-wrap md:justify-end max-w-full md:max-w-[500px]">
                <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
                  顯示人員：
                </span>
                {radiographers.map((r) => (
                  <label
                    key={r.id}
                    className={`text-[11px] px-1.5 py-0.5 rounded cursor-pointer transition-colors border select-none ${!lineExcludedNames.includes(r.name) ? "bg-emerald-50 text-emerald-700 border-emerald-200 font-bold" : "bg-white text-slate-400 border-slate-200"}`}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={!lineExcludedNames.includes(r.name)}
                      onChange={(e) => {
                        if (e.target.checked)
                          setLineExcludedNames((prev) =>
                            prev.filter((n) => n !== r.name),
                          );
                        else setLineExcludedNames((prev) => [...prev, r.name]);
                      }}
                    />
                    {r.name}
                  </label>
                ))}
              </div>
              <button
                onClick={handleLineCopy}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition-colors w-fit ${
                  lineCopied
                    ? "bg-green-600 text-white"
                    : "bg-green-50 hover:bg-green-100 text-green-700 border border-green-200"
                }`}
              >
                {lineCopied ? (
                  <>
                    <Check size={14} /> 已複製！
                  </>
                ) : (
                  <>
                    <MessageSquare size={14} /> 複製到剪貼簿
                  </>
                )}
              </button>
            </div>
          </div>
          <pre className="p-4 text-sm font-mono text-slate-700 whitespace-pre overflow-x-auto leading-relaxed bg-white">
            {lineText}
          </pre>
        </div>
      </div>

      {showReportOrder && canEditTeachingAllocations && <MonthlyReportOrder rows={reportOrderRows} custom={manualReportOrder.length > 0} error={reportOrderError} onChange={updateReportOrder} onReset={() => updateReportOrder([])} onClose={() => setShowReportOrder(false)} />}
      <DailyDetailsModal
        isOpen={!!selectedRadiographerForDetails}
        onClose={() => setSelectedRadiographerForDetails(null)}
        radiographerName={selectedRadiographerForDetails || ""}
        cycleStartDate={(() => {
          if (!selectedRadiographerForDetails) return undefined;
          const user = radiographers.find(r => r.name === selectedRadiographerForDetails);
          return user?.personalCycles?.[currentMonth]?.startDate || (generalDates.length > 0 ? generalDates[0] : undefined);
        })()}
        cycleEndDate={(() => {
          if (!selectedRadiographerForDetails) return undefined;
          const user = radiographers.find(r => r.name === selectedRadiographerForDetails);
          return user?.personalCycles?.[currentMonth]?.endDate || (generalDates.length > 0 ? generalDates[generalDates.length - 1] : undefined);
        })()}
        dates={(() => {
          if (selectedDate) return [selectedDate];
          if (!selectedRadiographerForDetails) return generalDates;
          const user = radiographers.find(r => r.name === selectedRadiographerForDetails);
          if (!user) return generalDates;
          const uCycle = user.personalCycles?.[currentMonth];
          
          let cycleStart = uCycle ? uCycle.startDate : (generalDates.length > 0 ? generalDates[0] : null);
          let cycleEnd = uCycle ? uCycle.endDate : (generalDates.length > 0 ? generalDates[generalDates.length - 1] : null);
          
          if (!cycleStart || !cycleEnd) return generalDates;
          
          const expandedDates = [];
          const current = new Date(cycleStart);
          current.setDate(current.getDate() - 5);
          const end = new Date(cycleEnd);
          while (current <= end) {
            expandedDates.push(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`);
            current.setDate(current.getDate() + 1);
          }
          return expandedDates;
        })()}
        initialData={cycleDailyData.filter(d => d.radiographerName === selectedRadiographerForDetails)}
        allShifts={shifts}
        radiographers={radiographers}
        studentUserId={
          radiographers.find(
            (user) => user.name === selectedRadiographerForDetails,
          )?.id || ""
        }
        teachingAllocations={savedTeachingAllocations.filter(
          (allocation) =>
            allocation.studentUserId ===
            radiographers.find(
              (user) => user.name === selectedRadiographerForDetails,
            )?.id,
        )}
        canEditTeachingAllocations={canEditTeachingAllocations}
        userShifts={(() => {
          if (!selectedRadiographerForDetails) return [];
          const user = radiographers.find(r => r.name === selectedRadiographerForDetails);
          if (!user) return [];
          return shifts.filter(s => s.userId === user.id);
        })()}
        weights={weights}
        getDailyTotalOrders={computeDailyTotalWeightedOrders}
        onSave={async (records) => {
          await db.saveDailyWorkloads(records);
          setRefreshCycleDailyDataTrigger(prev => prev + 1);
        }}
        onSaveTeachingAllocations={async (allocations, dates) => {
          const student = radiographers.find(
            (user) => user.name === selectedRadiographerForDetails,
          );
          if (!student) throw new Error("找不到學員資料");
          const saved = await replaceTeachingAllocationsForStudent(
            student.id,
            dates,
            allocations,
            currentUser.id,
          );
          setSavedTeachingAllocations((previous) => [
            ...previous.filter(
              (allocation) =>
                allocation.studentUserId !== student.id ||
                !dates.includes(allocation.date),
            ),
            ...saved,
          ]);
        }}
      />
    </div>
  );
};

export default RadiographerWorkloadPage;
