import {PageReadVersions} from './pageReadVersions';
import {recordAuthVersionCheck,recordAuthMetadataReuse} from './readDiagnostics';
import {readAuthMetadataVersions,refreshVersionedAuthMetadata,type AuthMetadataBaseline} from './authMetadataVersions';
import {inheritHMCycleOrder,orderHMStations} from './healthMgmtRoster';
import {normalizeLeaveRejectionReason} from './leaveRejection';
import {departmentGroup,departmentPerson,departmentKey,hmShiftPatch,doctorShiftPatch,departmentWriteError,validateDepartmentReceipt,mergeDepartmentReceipt,type DepartmentGroup,type DepartmentModule,type DepartmentRow} from "./departmentShiftWrites";
import {shiftWriteChange,leaveShiftVersions,decodeShift,shiftWriteError,mergeCommittedShifts,shiftKey,validateShiftReceipt,type ShiftChange} from "./versionedShiftWrites";
import {validateRadiographerShiftBatch} from "./shiftChangeReview";
import {ScopedRealtime} from "./scopedRealtime";
import {pageRealtimeTables} from "./realtimeScope";
import {dataUserKey,landingPage,pageDataPlan,pageDateWindow,workloadMonthFilter,visibleMonthKeys} from "./pageDataPlan";
import {hmStationTasks,hmTaskStationKey,withHMRequiredTasks} from "./healthMgmtTasks";
import { mergeStatisticsRanges, missingStatisticsRanges, type StatisticsRange } from "./statisticsCoverage";
import { validatePreLeavePriority } from "./preLeavePriority";
import {
  User,
  Shift,
  HealthMgmtShift,
  LeaveRequest,
  SystemSettings,
  StationDefault,
  SYSTEM_OFF,
  RosterCycle,
  DateEventType,
  Holiday,
  LeaveStatus,
  LeaveType,
  StaffGroup,
  SPECIAL_ROLES,
  CycleAnchor,
  DailyManpowerStats,
  Doctor,
  WeekdaySetting,
  DoctorShift,
  ReportAssistant,
  CloudScheduleEntry,
  UserRole,
  PERMISSIONS,
  HealthMgmtStaff,
  AnesthesiaStaff,
  AnesthesiaShift,
  OperationLog,
  RadiographerWorkload,
  RadiographerDailyWorkload,
  MeetingRoomBooking,
  GeneAppointment,
} from "../types";
import { supabase } from "./supabaseClient";
import { saveSandboxPersonalPassword } from "./personalPassword";
import {
  assertPasswordMigrationReadyForRole,
  getDefaultPasswordForRole,
  getPasswordTransitionForAccessUpdate,
  passwordForSupabaseAuth,
} from "./passwordPolicy.mjs";
import {
  generateUUID,
  isUserOnEmploymentPause,
  toLocalISOString,
} from "./utils";
import {
  getGroupDRestIndexForDate,
  shouldUseGroupDRotationOverShift,
} from "./groupDRotation";

const SCHEDULE_STORAGE_KEY = "radiology_schedule_data";
const MEETING_ROOM_FULL_ACCESS = [
  PERMISSIONS.VIEW_MEETING_ROOM,
  PERMISSIONS.EDIT_MEETING_ROOM,
];

// Helper: Get permissions by role for backward compatibility
export const getPermissionsByRole = (role: UserRole): string[] => {
  switch (role) {
    case UserRole.SYSTEM_ADMIN:
      return Object.values(PERMISSIONS);
    case UserRole.SUPERVISOR:
      return [
        PERMISSIONS.VIEW_CLOUD_SCHEDULE,
        PERMISSIONS.EDIT_CLOUD_SCHEDULE,
        PERMISSIONS.VIEW_STAFF,
        PERMISSIONS.EDIT_STAFF,
        PERMISSIONS.VIEW_PHYSICIAN,
        PERMISSIONS.VIEW_STATS,
        PERMISSIONS.EDIT_SETTINGS,
        PERMISSIONS.VIEW_HEALTH_MGMT,
        PERMISSIONS.VIEW_ANESTHESIA,
        PERMISSIONS.VIEW_DASHBOARD_STAFF,
        PERMISSIONS.VIEW_DASHBOARD_STATION,
        PERMISSIONS.VIEW_DASHBOARD_TODAY,
        ...MEETING_ROOM_FULL_ACCESS,
      ];
    case UserRole.PHYSICIAN_ADMIN:
    case UserRole.SCHEDULER:
      return [
        PERMISSIONS.VIEW_CLOUD_SCHEDULE,
        PERMISSIONS.VIEW_PHYSICIAN,
        PERMISSIONS.EDIT_PHYSICIAN,
        PERMISSIONS.MANAGE_DOCTORS,
        PERMISSIONS.VIEW_DOCTOR_STATS,
        PERMISSIONS.EDIT_DOCTOR_STATS,
        PERMISSIONS.VIEW_DASHBOARD_STAFF,
        PERMISSIONS.VIEW_DASHBOARD_STATION,
        PERMISSIONS.VIEW_DASHBOARD_TODAY,
        ...MEETING_ROOM_FULL_ACCESS,
      ];
    case UserRole.HM_SUPERVISOR:
      return [
        PERMISSIONS.VIEW_CLOUD_SCHEDULE,
        PERMISSIONS.VIEW_HEALTH_MGMT,
        PERMISSIONS.EDIT_HEALTH_MGMT,
        PERMISSIONS.VIEW_ANESTHESIA,
        PERMISSIONS.EDIT_ANESTHESIA,
        PERMISSIONS.VIEW_STAFF, // Allow HM Supervisor to view staff list
        PERMISSIONS.EDIT_SETTINGS,
        ...MEETING_ROOM_FULL_ACCESS,
      ];
    case UserRole.HM_STAFF:
      return [PERMISSIONS.VIEW_CLOUD_SCHEDULE, PERMISSIONS.VIEW_HEALTH_MGMT, ...MEETING_ROOM_FULL_ACCESS];
    case UserRole.FINANCE:
      return [PERMISSIONS.VIEW_PHYSICIAN, PERMISSIONS.VIEW_DOCTOR_STATS, ...MEETING_ROOM_FULL_ACCESS];
    case UserRole.VIEWER:
      return [PERMISSIONS.VIEW_PHYSICIAN, PERMISSIONS.VIEW_MEETING_ROOM];
    default: // RADIOGRAPHER_STAFF
      return [
        PERMISSIONS.VIEW_CLOUD_SCHEDULE, 
        PERMISSIONS.VIEW_PHYSICIAN,
        PERMISSIONS.VIEW_DASHBOARD_STAFF,
        PERMISSIONS.VIEW_DASHBOARD_STATION,
        PERMISSIONS.VIEW_DASHBOARD_TODAY,
        ...MEETING_ROOM_FULL_ACCESS,
      ];
  }
};

export const normalizeUserPermissions = (
  role: UserRole,
  permissions?: string[] | null,
): string[] =>
  role === UserRole.VIEWER
    ? [...getPermissionsByRole(UserRole.VIEWER), ...(permissions || []).filter(permission => permission === DEVELOPER_SANDBOX)]
    : permissions || getPermissionsByRole(role);

/** Same effective permissions used by login, live refresh and the staff preview. */
export function resolveLoadedUserPermissions(user:Pick<User,'role'|'permissions'|'isRadiographer'|'isHealthMgmt'>):string[]{
  let permissions = user.permissions !== null && user.permissions !== undefined
      ? [...user.permissions] : getPermissionsByRole(user.role);

  if (permissions.includes("staff_edit") || permissions.includes("settings_edit")) {
    if (user.isHealthMgmt && !permissions.includes("health_mgmt_edit")) permissions.push("health_mgmt_edit");
    if (user.isRadiographer && !permissions.includes("edit_cloud_schedule")) permissions.push("edit_cloud_schedule");
  }
  if (user.isHealthMgmt && !permissions.includes("health_mgmt_view")) permissions.push("health_mgmt_view");

  // Legacy mapping: automatically grant new dashboard permissions to existing users who should have them
  const hasAnyNewDashPerm = permissions.includes(PERMISSIONS.VIEW_DASHBOARD_STAFF) ||
            permissions.includes(PERMISSIONS.VIEW_DASHBOARD_STATION) ||
            permissions.includes(PERMISSIONS.VIEW_DASHBOARD_TODAY);

  if (!hasAnyNewDashPerm) {
    if (user.role === UserRole.SUPERVISOR || user.role === UserRole.SYSTEM_ADMIN || user.role === UserRole.SCHEDULER || user.role === UserRole.RADIOGRAPHER_STAFF) {
      permissions.push(PERMISSIONS.VIEW_DASHBOARD_STAFF);
      permissions.push(PERMISSIONS.VIEW_DASHBOARD_STATION);
      permissions.push(PERMISSIONS.VIEW_DASHBOARD_TODAY);
    }
  }
  if (user.isRadiographer && !permissions.includes("physician_view")) permissions.push("physician_view");

  // Meeting-room access used to be open to every signed-in role.
  // Preserve that behavior for existing non-viewer accounts while the
  // public VIEWER remains intentionally read-only.
  if (
    user.role !== UserRole.VIEWER &&
    !permissions.includes(PERMISSIONS.VIEW_MEETING_ROOM) &&
    !permissions.includes(PERMISSIONS.EDIT_MEETING_ROOM)
  ) {
    permissions.push(...MEETING_ROOM_FULL_ACCESS);
  }

  // The announced VIEWER credential is public. Never honor custom or
  // legacy permissions that could expand it beyond the approved views.
  if (user.role === UserRole.VIEWER) {
    permissions = [...getPermissionsByRole(UserRole.VIEWER), ...(user.permissions || []).filter((permission: string) => permission === DEVELOPER_SANDBOX)];
  }

  return Array.from(new Set(permissions));
}

import { fetchAssistantData, AssistantData } from "./assistantService";
import {visibleAssistantNames,saveAssistantCancellation,type AssistantCancellation} from "./assistantCancellations";
import { DEVELOPER_SANDBOX, isDeveloperSandboxActive, syncSandboxPersonalPassword } from './developerSandbox';

const isUserCertifiedOnDate = (user: User | undefined | null, cap: string, date: string): boolean => {
  if (!user) return false;
  if (user.capabilities?.includes(cap)) return true;
  if (user.learningCapabilities?.includes(cap) && user.learningSchedules && user.learningSchedules[cap] && date > user.learningSchedules[cap]) return true;
  return false;
};

class Store {
  loadedMonths: Set<string> = new Set();
  users: User[] = [];
  healthMgmtStaff: HealthMgmtStaff[] = [];
  anesthesiaStaff: AnesthesiaStaff[] = [];
  shifts: Shift[] = [];
  healthMgmtShifts: HealthMgmtShift[] = [];
  anesthesiaShifts: AnesthesiaShift[] = [];
  leaves: LeaveRequest[] = [];
  assistantShifts: AssistantData = {};
  assistantCancellations: AssistantCancellation[] = [];
  assistantSync = { pending: false, updatedAt: '', error: '' };
  private assistantReadVersion = 0;
  getAssistantNames(date: string) { return visibleAssistantNames(this.assistantShifts[date] || [], date, this.assistantCancellations); }
  async refreshAssistantData(start: string, end: string) {
    const version = ++this.assistantReadVersion, identity = dataUserKey(this.currentUser);
    this.assistantSync = {...this.assistantSync, pending: true, error: ''}; this.notifyListeners();
    try {
      const [names, cancellations] = await Promise.all([
        fetchAssistantData(),
        this.fetchPaginated('assistant_cancellations', q => q.gte('date', start).lte('date', end).order('date').order('source_name')),
      ]);
      if (cancellations.error) throw new Error(cancellations.error.code === '42P01' || cancellations.error.code === 'PGRST205' ? '助理取消功能的資料庫更新尚未套用' : cancellations.error.message);
      if (version !== this.assistantReadVersion || identity !== dataUserKey(this.currentUser)) return false;
      // The sheet is a complete snapshot, including successful empty results.
      this.assistantShifts = names;
      this.assistantCancellations = [...this.assistantCancellations.filter(row => row.date < start || row.date > end), ...(cancellations.data || [])];
      this.assistantSync = {pending: false, updatedAt: new Date().toISOString(), error: ''}; this.notifyListeners(); return true;
    } catch (error) {
      if (version === this.assistantReadVersion && identity === dataUserKey(this.currentUser)) {
        this.assistantSync = {...this.assistantSync, pending: false, error: error instanceof Error ? error.message : '工讀班表讀取失敗'};this.notifyListeners();
      }
      return false;
    }
  }
  async setAssistantCancelled(date: string, name: string, cancelled: boolean) {
    const identity = dataUserKey(this.currentUser);
    if (!this.currentUser || ![UserRole.SYSTEM_ADMIN, UserRole.SUPERVISOR].includes(this.currentUser.role)) throw new Error('沒有助理取消權限');
    const previous = this.assistantCancellations.find(row => row.date === date && row.source_name === name);
    const saved = await saveAssistantCancellation(date, name, cancelled, previous);
    if (identity !== dataUserKey(this.currentUser)) return;
    // Invalidate any older sheet request that started before this confirmed change.
    ++this.assistantReadVersion; this.assistantSync = {...this.assistantSync, pending: false};
    this.assistantCancellations = [...this.assistantCancellations.filter(row => row.date !== date || row.source_name !== name), saved];this.notifyListeners();
  }
  settings: SystemSettings = {
    stations: Object.values(StationDefault),
    cycles: [],
    holidays: [],
    stationRequirements: {},
    cycleStartDate: "2025-11-06",
    cycleAnchors: [],
    stationDisplayOrder: [],
    doctorStations: [
      { name: "影像", location: "北投" },
      { name: "遠", location: "北投" },
      { name: "支援", location: "大直" },
      { name: "眼科", location: "台中" },
      { name: "耳鼻喉科", location: "台中" },
      { name: "婦科", location: "台中" },
    ], // Default values
    doctorSpecialties: ["家醫科", "腸胃科", "影像醫學部", "一般名醫", "其他"], // Default values
    defaultDoctorWorkTime: "08:30-17:30",
    doctorWorkTimeOptions: ["08:30-17:30", "08:00-12:00", "13:30-17:30"],
  };
  doctors: Doctor[] = [];
  doctorShifts: DoctorShift[] = [];
  reportAssistants: ReportAssistant[] = [];
  cloudScheduleEntries: CloudScheduleEntry[] = [];
  currentUser: User | null = null;
  operationLogs: OperationLog[] = [];
  workloads: RadiographerWorkload[] = [];
  meetingRoomBookings: MeetingRoomBooking[] = [];
  geneAppointments: GeneAppointment[] = [];
  isLoaded: boolean = false;
  authLoadError: string | null = null;
  connectionStatus: { type: "Supabase" | "Mock"; details?: string } = {
    type: "Supabase",
  }; // Default assumption
  private listeners: (() => void)[] = [];
  private settingsRowId: string | number = 1; // Default to 1, but dynamic
  private realtime=new ScopedRealtime(supabase,(table,payload)=>this.receivePageChange(table,payload),()=>{void this.requestPageRecovery('realtime');},()=>{this.realtimeInterrupted=true;if(this.currentUser&&!this.needsReauthentication&&(!this.recoveryStatus.error||this.recoveryStatus.error.includes('即時連線'))){this.recoveryStatus={...this.recoveryStatus,error:'即時連線暫時中斷，重新連線後會核對資料。',blocked:true};this.notifyListeners();}});
  private realtimeInterrupted=false;
  private realtimeTables:string[]=[];
  private pageReadEpoch=0;
  getPageReadEpoch(){return this.pageReadEpoch;}
  getStatisticsExportToken(kind:'radiographer'|'doctor'|'healthMgmt'){
    return JSON.stringify([this.pageReadEpoch,dataUserKey(this.currentUser),this.getPageRecoveryStatus(),this.users,this.settings,
      kind==='healthMgmt'?[this.healthMgmtStaff,this.healthMgmtShifts]:kind==='doctor'?[this.doctors,this.doctorShifts]:[this.statisticsSourceRevision,this.statisticsSourcePending,this.shifts,this.doctorShifts,this.cloudScheduleEntries,this.workloads,this.leaves]]);
  }

  private foreground=true;
  private online=true;
  private activityListeners=new Set<(active:boolean)=>void>();
  private bufferedChanges:{table:string;payload:any}[]=[];
  private statisticsSourceRevision=0;
  private statisticsSourcePending=false;
  private statisticsSourceDirty=new Set<string>();
  private statisticsSourceSeen=new Map<string,string>();
  private statisticsSourceTimer:ReturnType<typeof setTimeout>|undefined;
  private statisticsSourceRunning=false;
  private statisticsSourceRunId=0;
  isStatisticsSourceRefreshPending(){return this.statisticsSourcePending;}
  private cancelStatisticsSourceTimer(){if(this.statisticsSourceTimer)clearTimeout(this.statisticsSourceTimer);this.statisticsSourceTimer=undefined;}
  private scheduleStatisticsSourceRefresh(){
    if(this.statisticsSourceTimer||this.statisticsSourceRunning||!this.isPageActive()||!this.currentUser||!pageDataPlan(this.currentUser,this.activeDataPage).workloads)return;
    const epoch=this.pageReadEpoch,page=this.activeDataPage,identity=dataUserKey(this.currentUser);
    this.statisticsSourceTimer=setTimeout(()=>{
      this.statisticsSourceTimer=undefined;
      const current=()=>epoch===this.pageReadEpoch&&page===this.activeDataPage&&identity===dataUserKey(this.currentUser)&&this.isPageActive();
      if(!current()||!this.statisticsSourcePending)return;
      const revision=this.statisticsSourceRevision,runId=++this.statisticsSourceRunId;this.statisticsSourceRunning=true;
      void (async()=>{
        // A recovery already in flight may have read its sources before this notice.
        if(this.recoveryPromise)await this.recoveryPromise;
        if(current()&&this.statisticsSourcePending)await this.requestPageRecovery('source');
      })().finally(()=>{
        if(runId!==this.statisticsSourceRunId)return;
        this.statisticsSourceRunning=false;
        if(current()&&this.statisticsSourcePending&&this.statisticsSourceRevision!==revision&&!this.recoveryStatus.error&&!this.recoveryStatus.blocked)this.scheduleStatisticsSourceRefresh();
      });
    },600);
  }
  private receiveStatisticsSourceNotice(payload:any){
    const row=payload.new;
    if(!row||!['daily','monthly','teaching','staff','roster'].includes(row.source)||typeof row.version!=='string'||this.statisticsSourceSeen.get(row.source)===row.version)return;
    this.statisticsSourceSeen.set(row.source,row.version);this.statisticsSourceDirty.add(row.source);this.statisticsSourceRevision++;this.statisticsSourcePending=true;
    this.notifyListeners();this.scheduleStatisticsSourceRefresh();
  }

  private pageRefreshers=new Set<{page:string;identity:string;run:()=>Promise<unknown>;allowed:()=>boolean;sources?:string[]}>();
  private visiblePeriods=new Map<string,{start:string;end:string}>();
  private visibleStatistics=new Map<string,{kind:'doctor'|'radiographer'|'healthMgmt';ranges:StatisticsRange[]}>();
  private recoveryStatus={refreshing:false,error:'',blocked:false,lastSuccess:0};
  private recoveryPromise:Promise<void>|null=null;
  private recoveryTimer:ReturnType<typeof setTimeout>|undefined;
  private recoveryResolve:(()=>void)|undefined;
  private lastRecoveryKey='';
  private lastRecoveryTime=0;
  private needsReauthentication=false;

  constructor() {
    // We do not load in constructor anymore because it needs to be async
  }

  subscribe(listener: () => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((l) => l());
  }

  // 操作日誌記錄
  logOperation(
    operation: OperationLog["operation"],
    module: OperationLog["module"],
    details: OperationLog["details"],
  ) {
    if (!this.currentUser) return;

    const logEntry: OperationLog = {
      id: generateUUID(),
      timestamp: new Date().toISOString(),
      userId: this.currentUser.id,
      userName: this.currentUser.name,
      operation,
      module,
      details,
    };

    this.operationLogs.unshift(logEntry); // 最新的在前面

    // 保留最近 1000 條記錄
    if (this.operationLogs.length > 1000) {
      this.operationLogs = this.operationLogs.slice(0, 1000);
    }

    // 儲存到 localStorage
    try {
      if (!isDeveloperSandboxActive()) {
        localStorage.setItem("operation_logs", JSON.stringify(this.operationLogs));
      }
    } catch (e) {
      console.warn("Failed to save operation logs to localStorage:", e);
    }

    console.log(
      `[LOG] ${this.currentUser.name} performed ${operation} on ${module}:`,
      details,
    );

    this.persistOperationLogToServer(logEntry);
  }

  private async persistOperationLogToServer(logEntry: OperationLog) {
    try {
      const { data, error } = await supabase
        .from("operation_logs")
        .insert({
          id: logEntry.id,
          timestamp: logEntry.timestamp,
          user_id: logEntry.userId,
          user_name: logEntry.userName,
          operation: logEntry.operation,
          module: logEntry.module,
          details: logEntry.details,
        })
        .select();
      if (error) {
        throw error;
      }
      console.log("[LOG] persisted operation log to Supabase:", data);
    } catch (e) {
      console.error("Failed to persist operation log to Supabase:", e);
      console.error(
        "If operation_logs table is missing or has RLS restrictions, please create the table and configure insert policies.",
      );
    }
  }

  // 取得操作日誌
  getOperationLogs(): OperationLog[] {
    return [...this.operationLogs];
  }

  private async fetchPaginated(
    tableName: string,
    queryModifier?: (query: any) => any,
  ) {
    let allData: any[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;
    let lastError = null;

    while (hasMore) {
      let query = supabase
        .from(tableName)
        .select("*")
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (queryModifier) {
        query = queryModifier(query);
      }

      const { data, error } = await query;

      if (error) {
        console.error(`Error fetching ${tableName} page ${page}:`, error);
        lastError = error;
        hasMore = false;
      } else if (data) {
        allData = [...allData, ...data];
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    console.log(`[Pagination] Total ${tableName} fetched: ${allData.length}`);
    return { data: allData, error: lastError };
  }

  
  // Helper: Fetch data by date range
  private async fetchShiftsByRange(startDate: string, endDate: string, filter?: (q: any) => any) {
    return this.fetchPaginated("shifts", (q) => {
      let query = q.gte("date", startDate).lte("date", endDate).order("id");
      if (filter) query = filter(query);
      return query;
    });
  }

  private async fetchHealthMgmtShiftsByRange(startDate: string, endDate: string, filter?: (q: any) => any) {
    return this.fetchPaginated("health_mgmt_shifts", (q) => {
      let query = q.gte("date", startDate).lte("date", endDate).order("id");
      if (filter) query = filter(query);
      return query;
    });
  }

  private async fetchDoctorShiftsByRange(startDate: string, endDate: string) {
    return this.fetchPaginated("doctor_shifts", (q) => q.gte("date", startDate).lte("date", endDate).order("id"));
  }
  
  private async fetchAnesthesiaShiftsByRange(startDate: string, endDate: string) {
    return this.fetchPaginated("anesthesia_shifts", (q) => q.gte("date", startDate).lte("date", endDate));
  }

  private async fetchWorkloadsByRange(startMonth: string, endMonth: string) {
    return this.fetchPaginated("radiographer_workload",q=>q.or(workloadMonthFilter(startMonth,endMonth)).order("year").order("month").order("id"));
  }
  
  private async fetchLeavesByRange(startDate: string, _endDate: string) {
    return this.fetchPaginated("leaves", (q) => q.gte("endDate", startDate));
  }
  
  private async fetchMeetingRoomsByRange(startDate: string, endDate: string) {
    return this.fetchPaginated("meeting_room_bookings", (q) => q.gte("date", startDate).lte("date", endDate));
  }

  // Generate date window
  private getWindowDates(baseDate: Date) {
    const start = new Date(baseDate.getFullYear(), baseDate.getMonth() - 1, 1);
    const end = new Date(baseDate.getFullYear(), baseDate.getMonth() + 7, 0); 
    return {
      startDate: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`,
      endDate: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`,
      startMonth: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
      endMonth: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}`
    };
  }

  // Statistics have their own coverage: the schedule's rolling-window marker
  // does not prove that all sources required by a personal cycle are loaded.
  private pendingStatisticsReads=0;
  private statisticsCoverage = new Map<string, StatisticsRange[]>();
  private statisticsLoadQueue: Promise<void> = Promise.resolve();
  private statisticsSession = 0;

  loadStatisticsRanges(kind: "radiographer" | "doctor" | "healthMgmt", ranges: StatisticsRange[], force = false): Promise<void> {
    if (isDeveloperSandboxActive()) return Promise.resolve();
    this.visibleStatistics.set(this.activeDataPage,{kind,ranges:mergeStatisticsRanges(ranges)});
    const actor = this.currentUser;
    const session = this.statisticsSession;this.pendingStatisticsReads++;
    const identity = () => JSON.stringify([this.currentUser?.id, this.currentUser?.role,
      [...(this.currentUser?.permissions || [])].sort(), this.currentUser?.isRadiographer,this.currentUser?.isHealthMgmt,this.currentUser?.healthMgmtLocation]);
    const scope = identity();
    const key = `${session}:${scope}:${kind}`;
    const run = this.statisticsLoadQueue.catch(() => {}).then(async () => {
      const assertActor = () => {
        if (!actor || session !== this.statisticsSession || identity() !== scope)
          throw new Error("登入已變更，請重新載入統計。");
      };
      assertActor();
      const privileged = [UserRole.SYSTEM_ADMIN, UserRole.SUPERVISOR, UserRole.SCHEDULER,
        UserRole.FINANCE, UserRole.PHYSICIAN_ADMIN].includes(actor!.role);
      const perms = actor!.permissions || [];
      const allowed = kind === "healthMgmt"
        ? actor!.role===UserRole.SYSTEM_ADMIN || [UserRole.HM_SUPERVISOR,UserRole.HM_STAFF].includes(actor!.role) || actor!.isHealthMgmt || perms.includes(PERMISSIONS.VIEW_HEALTH_MGMT) || perms.includes(PERMISSIONS.EDIT_HEALTH_MGMT)
        : kind === "doctor"
        ? privileged || perms.includes(PERMISSIONS.VIEW_PHYSICIAN)
        : privileged || actor!.isRadiographer || perms.includes(PERMISSIONS.VIEW_STATS) ||
          perms.includes(PERMISSIONS.VIEW_DASHBOARD_STAFF) || perms.includes(PERMISSIONS.VIEW_DASHBOARD_STATION) ||
          perms.includes(PERMISSIONS.VIEW_DASHBOARD_TODAY) || perms.includes(PERMISSIONS.VIEW_CLOUD_SCHEDULE);
      if (!allowed) throw new Error("沒有讀取班表統計的權限。");
      const covered = this.statisticsCoverage.get(key) || [];
      const gaps = force ? mergeStatisticsRanges(ranges) : missingStatisticsRanges(ranges, covered);
      // Invalidate forced ranges before reading, so a failed refresh cannot be reused.
      if (force) this.statisticsCoverage.set(key, missingStatisticsRanges(covered, ranges));
      for (const range of gaps) {
        const { startDate, endDate } = range;
        const inRange = (row: { date: string }) => row.date >= startDate && row.date <= endDate;
        const targets=kind==='healthMgmt'?['health_mgmt_shifts']:kind==='radiographer'?['doctor_shifts','shifts','leaves','cloud_schedule_entries']:['doctor_shifts'];
        const proof=await this.pageVersions.begin(supabase,`statistics:${kind}:${scope}`,targets,startDate,endDate,!!this.currentUser?.authUserId);assertActor();
        const empty=()=>Promise.resolve({data:null,error:null});
        const requests = [kind === "healthMgmt" ? (proof.needs('health_mgmt_shifts')?this.fetchHealthMgmtShiftsByRange(startDate,endDate):empty()) : (proof.needs('doctor_shifts')?this.fetchDoctorShiftsByRange(startDate,endDate):empty())];
        if (kind === "radiographer") requests.push(
          proof.needs('shifts')?this.fetchShiftsByRange(startDate, endDate):empty(),
          proof.needs('leaves')?this.fetchPaginated("leaves", q => q.gte("endDate", startDate).lte("startDate", endDate).order("id")):empty(),
          proof.needs('cloud_schedule_entries')?this.fetchPaginated("cloud_schedule_entries", q => q.gte("date", startDate).lte("date", endDate).order("id")):empty(),
        );
        const results = await Promise.all(requests);
        assertActor();
        const failure = results.find(result => result.error);
        if (failure) throw new Error(`班表資料未完整載入：${failure.error?.message || "請重試"}`);
        const parse = (rows: any[]) => rows.map(row => { const mapped = { ...row }; this.mapFromDbFields(mapped); return mapped; });
        const replace = <T extends { date: string }>(old: T[], rows: T[]) => [...old.filter(row => !inRange(row)), ...rows];
        if(kind === "healthMgmt" && results[0].data) {
          this.healthMgmtShifts=replace(this.healthMgmtShifts,parse(results[0].data).map(row=>{
            const [task,location]=String(row.task||'').split('@@');
            return {...row,task:task||undefined,location:location||row.location};
          }));
        } else if(kind!=="healthMgmt" && results[0].data) this.doctorShifts = replace(this.doctorShifts, parse(results[0].data));
        if (kind === "radiographer") {
          if(results[1].data)this.shifts = replace(this.shifts, parse(results[1].data));
          const overlaps = (row: LeaveRequest) => row.endDate >= startDate && row.startDate <= endDate;
          if(results[2].data)this.leaves = [...this.leaves.filter(row => !overlaps(row)), ...parse(results[2].data)];
          if(results[3].data)this.cloudScheduleEntries = replace(this.cloudScheduleEntries, results[3].data.map((e: any) => ({
            id: e.id, date: e.date, doctorId: e.doctor_id,
            assistantIds: e.assistant_ids || [], proofreaderUserId: e.proofreader_user_id,
          })));
        }
        await proof.finish(()=>{try{assertActor();return true;}catch{return false;}});assertActor();
        this.statisticsCoverage.set(key, mergeStatisticsRanges([...(this.statisticsCoverage.get(key) || []), range]));
        this.notifyListeners();
      }
    });
    const tracked=run.finally(()=>{if(session===this.statisticsSession){this.pendingStatisticsReads=Math.max(0,this.pendingStatisticsReads-1);this.flushPageChanges();}});
    this.statisticsLoadQueue = tracked;
    return tracked;
  }

  private pageVersions=new PageReadVersions();
  private pageLoads=new Map<string,{pending:number;error:string;year:number;month:number}>();
  getPageLoadStatus(page:string){return this.pageLoads.get(page)||{pending:0,error:'',year:0,month:0};}

  async loadPageDateRange(start:string,end:string,page=this.activeDataPage){
    this.visiblePeriods.set(page,{start,end});
    await Promise.all(visibleMonthKeys(start,end).map(key=>{const [year,month]=key.split('-').map(Number);return this.loadDataForMonth(year,month,{requireComplete:true,page,trackView:false});}));
  }

  loadDataForMonth(year:number,month:number,options?:{requireComplete?:boolean;page?:string;trackView?:boolean}):Promise<void>{
    const user=this.currentUser;if(!user)return Promise.reject(new Error("請先登入再載入班表"));
    const page=options?.page||this.activeDataPage,identity=dataUserKey(user),session=this.statisticsSession;
    const window=pageDateWindow(year,month,page,this.settings);
    if(options?.trackView!==false)this.visiblePeriods.set(page,{start:window.startDate,end:window.endDate});
    const key=JSON.stringify([identity,page,year,month,window]);
    if(this.moduleMonths.has(key))return Promise.resolve();
    const oldStatus=this.getPageLoadStatus(page);
    this.pageLoads.set(page,{pending:oldStatus.pending+1,error:'',year,month});this.notifyListeners();
    const run=this.dataLoadQueue.catch(()=>{}).then(async()=>{
      if(this.moduleMonths.has(key))return;
      const assertActor=()=>{if(session!==this.statisticsSession||dataUserKey(this.currentUser)!==identity)throw new Error("登入已變更，請重新載入畫面。");};
      assertActor();
      await this.readPageMonth(year,month,page,assertActor);assertActor();
      this.moduleMonths.add(key);this.loadedMonths.add(`${year}-${String(month).padStart(2,'0')}`);
    });
    const tracked=run.catch(error=>{
      if(session===this.statisticsSession){const status=this.getPageLoadStatus(page);if(status.year===year&&status.month===month)this.pageLoads.set(page,{...status,error:error.message||'資料讀取失敗'});}
      throw error;
    }).finally(()=>{
      if(session===this.statisticsSession){const status=this.getPageLoadStatus(page);this.pageLoads.set(page,{...status,pending:Math.max(0,status.pending-1)});this.flushPageChanges();this.notifyListeners();}
    });
    this.dataLoadQueue=tracked;return tracked;
  }

  private async readPageMonth(year:number,month:number,page:string,assertActor:()=>void){
    const {startDate,endDate,startMonth,endMonth}=pageDateWindow(year,month,page,this.settings);
    const plan=pageDataPlan(this.currentUser!,page);
    const targets=[...(plan.radio||plan.radioSupport?['shifts']:[]),...(plan.hm||plan.hmSupport?['health_mgmt_shifts']:[]),...(plan.doctorShifts?['doctor_shifts']:[]),...(plan.anesthesia?['anesthesia_shifts']:[]),...(plan.workloads?['radiographer_workload']:[]),...(plan.leaves?['leaves']:[]),...(plan.meeting?['meeting_room_bookings']:[]),...(plan.gene?['gene_appointments']:[]),...(plan.cloud?['cloud_schedule_entries']:[])];
    const proof=await this.pageVersions.begin(supabase,`month:${page}:${dataUserKey(this.currentUser)}`,targets,startDate,endDate,!!this.currentUser?.authUserId);assertActor();
    const needs=(table:string)=>proof.needs(table);
    const empty=()=>Promise.resolve({data:null,error:null});
    const shiftsReq=needs('shifts')&&plan.radio?this.fetchShiftsByRange(startDate,endDate):needs('shifts')&&plan.radioSupport?this.fetchShiftsByRange(startDate,endDate,q=>q.or('station.ilike.%主%,station.ilike.%輔%,station.ilike.%場控%,specialRoles.cs.["輔班"]')):empty();
    const hmShiftsReq=needs('health_mgmt_shifts')&&plan.hm?this.fetchHealthMgmtShiftsByRange(startDate,endDate):needs('health_mgmt_shifts')&&plan.hmSupport?this.fetchHealthMgmtShiftsByRange(startDate,endDate,q=>q.or('task.ilike.%主控%,station.ilike.%主控%,task.ilike.%輔控%,station.ilike.%輔控%,task.ilike.%專案%')):empty();
    const dShiftsReq=needs('doctor_shifts')&&plan.doctorShifts?this.fetchDoctorShiftsByRange(startDate,endDate):empty();
    const aneShiftsReq=needs('anesthesia_shifts')&&plan.anesthesia?this.fetchAnesthesiaShiftsByRange(startDate,endDate):empty();
    const workloadsReq=needs('radiographer_workload')&&plan.workloads?this.fetchWorkloadsByRange(startMonth,endMonth):empty();
    const leavesReq=needs('leaves')&&plan.leaves?this.fetchLeavesByRange(startDate,endDate):empty();
    const meetingRoomsReq=needs('meeting_room_bookings')&&plan.meeting?this.fetchMeetingRoomsByRange(startDate,endDate):empty();
    const geneReq=needs('gene_appointments')&&plan.gene?this.fetchPaginated('gene_appointments',q=>q.gte('date',startDate).lte('date',endDate).order('id')):empty();
    const assistantReq=plan.assistants?this.refreshAssistantData(startDate,endDate):Promise.resolve(false);
    const [shiftsRes,hmShiftsRes,dShiftsRes,aneShiftsRes,workloadsRes,leavesRes,meetingRoomsRes,assistantRes,geneRes]=await Promise.all([shiftsReq,hmShiftsReq,dShiftsReq,aneShiftsReq,workloadsReq,leavesReq,meetingRoomsReq,assistantReq,geneReq]);
    assertActor();
    const failed=[shiftsRes,hmShiftsRes,dShiftsRes,aneShiftsRes,workloadsRes,leavesRes,meetingRoomsRes,geneRes].find(result=>result.error);
    if(failed)throw new Error(`班表資料未完整載入：${failed.error?.message||'請重試'}`);
    if(plan.cloud&&needs('cloud_schedule_entries')){await this.loadCloudScheduleData(startDate,endDate,assertActor);assertActor();}
    const merge = (existing: any[], incoming: any[]) => {
      const incomingIds = new Set(incoming.map(i => i.id));
      return [...existing.filter(e => !incomingIds.has(e.id)), ...incoming];
    };
    

    if (shiftsRes.data) {
      const parsed = shiftsRes.data.map((s: any) => { const m = {...s}; this.mapFromDbFields(m); return m; });
      this.shifts = merge(this.shifts.filter(row=>row.date<startDate||row.date>endDate||!plan.radio&&!(/主|輔|場控/.test(row.station)||(row.specialRoles||[]).includes('輔班'))),parsed);
    }
    if (hmShiftsRes.data) {
      const parsed = hmShiftsRes.data.map((s: any) => {
        const m = {...s}; this.mapFromDbFields(m);
        let task = m.task || ""; let location = undefined;
        if (task.includes("@@")) { const p = task.split("@@"); task = p[0]; location = p[1]; }
        m.task = task || undefined; m.location = location;
        return m;
      });
      this.healthMgmtShifts = merge(this.healthMgmtShifts.filter(row=>row.date<startDate||row.date>endDate||!plan.hm&&!(/主控|輔控/.test(row.station)||/主控|輔控|專案/.test(row.task||''))),parsed);
    }
    if (dShiftsRes.data) {
      const parsed = dShiftsRes.data.map((s: any) => { const m = {...s}; this.mapFromDbFields(m); return m; });
      this.doctorShifts = merge(this.doctorShifts.filter(row=>row.date<startDate||row.date>endDate),parsed);
    }
    if (aneShiftsRes.data) {
      const parsed = aneShiftsRes.data.map((s: any) => { const m = {...s}; this.mapFromDbFields(m); return m; });
      this.anesthesiaShifts = merge(this.anesthesiaShifts.filter(row=>row.date<startDate||row.date>endDate),parsed);
    }
    if (workloadsRes.data) {
      const parsed = workloadsRes.data.map((w: any) => ({
          id: w.id,
          year: w.year,
          month: w.month,
          date: w.year && w.month ? `${w.year}-${String(w.month).padStart(2, "0")}` : "",
          radiographerName: w.radiographerName || w.radiographer_name || "",
          mr: w.mr || 0,
          mrLargeMale: w.mrLargeMale || w.mr_large_male || 0,
          mrLargeFemale: w.mrLargeFemale || w.mr_large_female || 0,
          mrMedium: w.mrMedium || w.mr_medium || 0,
          mrSmall: w.mrSmall || w.mr_small || 0,
          mrPostProcessing: w.mrPostProcessing || w.mr_post_processing || 0,
          us: w.us || 0,
          usA: w.usA || w.us_a || 0,
          usBreast: w.usBreast || w.us_breast || 0,
          usHeart: w.usHeart || w.us_heart || 0,
          usThy: w.usThy || w.us_thy || 0,
          usCCA: w.usCCA || w.us_cca || 0,
          usNeck: w.usNeck || w.us_neck || 0,
          usPelvisFemale: w.usPelvisFemale || w.us_pelvis_female || 0,
          usPelvisMale: w.usPelvisMale || w.us_pelvis_male || 0,
          usFibrosis: w.usFibrosis || w.us_fibrosis || 0,
          ct: w.ct || 0,
          dx: w.dx || 0,
          mg: w.mg || 0,
          bmd: w.bmd || 0,
          cta: w.cta || 0,
          ctaPostProcessing: w.ctaPostProcessing || w.cta_post_processing || 0,
          reportTyping: w.reportTyping || w.report_typing || w.reportEntry || w.report_entry || 0,
          proofreader: w.proofreader || w.imageProofing || w.image_proofing || 0,
          tsmcReport: w.tsmcReport || w.tsmc_report || 0,
          floorControl: w.floorControl || w.floor_control || 0,
          assist: w.assist || 0,
          scheduler: w.scheduler || 0,
          mrTeaching: w.mrTeaching || w.mr_teaching || 0,
          mrLargeMaleTeaching: w.mrLargeMaleTeaching || w.mr_large_male_teaching || 0,
          mrLargeFemaleTeaching: w.mrLargeFemaleTeaching || w.mr_large_female_teaching || 0,
          mrMediumTeaching: w.mrMediumTeaching || w.mr_medium_teaching || 0,
          mrSmallTeaching: w.mrSmallTeaching || w.mr_small_teaching || 0,
          usTeaching: w.usTeaching || w.us_teaching || 0,
          usATeaching: w.usATeaching || w.us_a_teaching || 0,
          usBreastTeaching: w.usBreastTeaching || w.us_breast_teaching || 0,
          usHeartTeaching: w.usHeartTeaching || w.us_heart_teaching || 0,
          usThyTeaching: w.usThyTeaching || w.us_thy_teaching || 0,
          usCCATeaching: w.usCCATeaching || w.us_cca_teaching || 0,
          usNeckTeaching: w.usNeckTeaching || w.us_neck_teaching || 0,
          usPelvisFemaleTeaching: w.usPelvisFemaleTeaching || w.us_pelvis_female_teaching || 0,
          usPelvisMaleTeaching: w.usPelvisMaleTeaching || w.us_pelvis_male_teaching || 0,
          usFibrosisTeaching: w.usFibrosisTeaching || w.us_fibrosis_teaching || 0,
          ctTeaching: w.ctTeaching || w.ct_teaching || 0,
          dxTeaching: w.dxTeaching || w.dx_teaching || 0,
          mgTeaching: w.mgTeaching || w.mg_teaching || 0,
          bmdTeaching: w.bmdTeaching || w.bmd_teaching || 0,
          ctaTeaching: w.ctaTeaching || w.cta_teaching || 0,
      }));
      this.workloads = merge(this.workloads.filter(row=>row.date<startMonth||row.date>endMonth), parsed);
    }
    if (leavesRes.data) {
      const parsed = leavesRes.data.map((l: any) => { const m = {...l}; this.mapFromDbFields(m); return m; });
      this.leaves = merge(this.leaves.filter(row=>row.endDate<startDate), parsed);
    }
    if (geneRes.data) {
        const parsed = geneRes.data.map((b) => { const m = {...b}; this.mapFromDbFields(m); return m; });
        this.geneAppointments = merge(this.geneAppointments.filter(row=>row.date<startDate||row.date>endDate),parsed);
      }
      
      if (meetingRoomsRes.data) {
      const parsed = meetingRoomsRes.data.map((b: any) => { const m = {...b}; this.mapFromDbFields(m); return m; });
      this.meetingRoomBookings = merge(this.meetingRoomBookings.filter(row=>row.date<startDate||row.date>endDate),parsed);
    }
    await proof.finish(()=>{try{assertActor();return true;}catch{return false;}});assertActor();
    
    this.notifyListeners();
  }


  // New method to fetch all data from Supabase
  
  private authMetadataSnapshotComplete=false;
  private authMetadataBaseline:AuthMetadataBaseline|null=null;
  private authMetadataVersionsUnavailable=false;
  private async refreshAuthForRecovery(user:User,isCurrent:()=>boolean,force=false){
    if(force){await this.initializeAuthData(true);return;}
    const identity=user.authUserId?`${user.id}:${user.authUserId}`:null;
    const baseline=await refreshVersionedAuthMetadata({
      identity,baseline:this.authMetadataBaseline,isCurrent,onReuse:recordAuthMetadataReuse,
      cacheUsable:()=>this.isLoaded&&!this.authLoadError&&this.authMetadataSnapshotComplete,
      readVersion:async()=>{
        if(this.authMetadataVersionsUnavailable)return null;
        recordAuthVersionCheck();
        const result=await readAuthMetadataVersions(supabase);
        if(result.unavailable)this.authMetadataVersionsUnavailable=true;
        return result.version;
      },
      reload:()=>this.initializeAuthData(true),
    });
    if(isCurrent())this.authMetadataBaseline=baseline;
  }
  private authLoadInFlight: Promise<void> | null = null;

  async initializeAuthData(force: boolean = false) {
    if(force)this.authMetadataBaseline=null;
    // Share only the ongoing request; forced login refreshes still run after it settles.
    if (this.authLoadInFlight) return this.authLoadInFlight;
    if (this.isLoaded && !force) return;
    const pending = this.loadAuthData();
    this.authLoadInFlight = pending;
    try {
      await pending;
    } finally {
      if (this.authLoadInFlight === pending) this.authLoadInFlight = null;
    }
  }

  private async loadAuthData() {
    this.authMetadataSnapshotComplete=false;
    this.authLoadError = null;

    try {
      console.log("[Store] Loading Auth Data from Supabase...");
      const [usersRes, settingsRes] = await Promise.all([
        this.fetchPaginated("users"),
        supabase.from("settings").select("*"),
      ]);

      if (usersRes.data && usersRes.data.length > 0) {
        this.users = usersRes.data.map((u: any) => {
          const mappedUser = { ...u };
          this.mapFromDbFields(mappedUser);

          // Auto-graduation logic
          if (mappedUser.learningSchedules) {
            const today = toLocalISOString(new Date());
            let needsUpdate = false;
            
            const updatedSchedules = { ...mappedUser.learningSchedules };
            const updatedLearning = [...(Array.isArray(mappedUser.learningCapabilities) ? mappedUser.learningCapabilities : [])];
            const updatedCapabilities = [...(Array.isArray(mappedUser.capabilities) ? mappedUser.capabilities : [])];

            for (const [station, endDate] of Object.entries(mappedUser.learningSchedules)) {
              if (endDate && today >= (endDate as string)) {
                
                // Only graduate if they are currently in learningCapabilities
                const index = updatedLearning.indexOf(station);
                if (index !== -1) {
                  needsUpdate = true;
                  updatedLearning.splice(index, 1);
                  
                  // Add to independent capabilities
                  if (!updatedCapabilities.includes(station)) {
                    updatedCapabilities.push(station);
                  }
                }
              }
            }

            if (needsUpdate) {
              mappedUser.learningSchedules = Object.keys(updatedSchedules).length > 0 ? updatedSchedules : undefined;
              mappedUser.learningCapabilities = updatedLearning;
              mappedUser.capabilities = updatedCapabilities;
              
              // Asynchronously update DB
              if (this.currentUser && !isDeveloperSandboxActive()) supabase.from("users").update({
                capabilities: mappedUser.capabilities,
                learning_capabilities: mappedUser.learningCapabilities,
                learning_schedules: mappedUser.learningSchedules
              } as any).eq("id", mappedUser.id).then(({ error }) => {
                if (error) console.error(`Failed to auto-graduate ${mappedUser.name}`, error);
                else console.log(`Auto-graduated ${mappedUser.name} learning schedules`);
              });
            }
          }

          return { ...mappedUser, permissions: resolveLoadedUserPermissions(mappedUser) };
        });
        this.connectionStatus = { type: "Supabase", details: `Loaded ${this.users.length} users` };
      } else {
        this.users = [];
        this.authLoadError = usersRes.error?.message || "Supabase did not return any users.";
        this.connectionStatus = { type: "Supabase", details: this.authLoadError };
      }

      let finalSettingsData = null;
      if (settingsRes.data && settingsRes.data.length > 0) {
        finalSettingsData = settingsRes.data[0].data;
        this.settingsRowId = settingsRes.data[0].id;
      } else if (settingsRes.error && settingsRes.error.code === "PGRST116") {
        const fallbackRes = await supabase.from("settings").select("id, data").limit(1).single();
        if (fallbackRes.data && fallbackRes.data.data) {
          finalSettingsData = fallbackRes.data.data;
          this.settingsRowId = fallbackRes.data.id;
        }
      }
      if (finalSettingsData) {
        this.settings = { ...this.settings, ...finalSettingsData };
      } else {
        this.authLoadError ||= settingsRes.error?.message || '系統設定未完整讀取，請重新核對';
      }
      this.authMetadataSnapshotComplete=!usersRes.error&&!!finalSettingsData&&!this.authLoadError;
      this.ensureSettingsIntegrity();

      // Mark as loaded so App can proceed to Login Screen
      this.isLoaded = true;
    } catch (e: any) {
      console.error("Failed to fetch auth data", e);
      this.users = [];
      this.authLoadError = e?.message || "Unable to load authentication data from Supabase.";
      this.connectionStatus = { type: "Supabase", details: this.authLoadError };
      this.isLoaded = true;
    }
  }

  private activeDataPage="dashboard";
  private moduleIdentity="";
  private initializedPages=new Set<string>();
  private moduleMonths=new Set<string>();
  private moduleMetadata=new Set<string>();
  private moduleRequests=new Map<string,Promise<void>>();
  private dataLoadQueue:Promise<void>=Promise.resolve();

  private resetModuleData(){
    this.cancelStatisticsSourceTimer();this.statisticsSourceRunId++;this.statisticsSourceRunning=false;this.statisticsSourcePending=false;this.statisticsSourceDirty.clear();this.statisticsSourceSeen.clear();this.statisticsSourceRevision++;
    this.shiftMutationSequences.clear();this.deletedShiftIds.clear();this.departmentDeleted.health_mgmt.clear();this.departmentDeleted.physician.clear();
    this.pageReadEpoch++;
    void this.realtime.stop();this.realtimeTables=[];this.bufferedChanges=[];this.visiblePeriods.clear();this.visibleStatistics.clear();
    if(this.recoveryTimer)clearTimeout(this.recoveryTimer);this.recoveryTimer=undefined;this.recoveryResolve?.();this.recoveryResolve=undefined;this.recoveryPromise=null;
    this.recoveryStatus={refreshing:false,error:'',blocked:false,lastSuccess:0};this.lastRecoveryKey='';this.lastRecoveryTime=0;this.needsReauthentication=false;
    this.statisticsSession++;this.pendingStatisticsReads=0;this.statisticsCoverage.clear();this.loadedMonths.clear();
    this.pageVersions.clear();this.initializedPages.clear();this.moduleMonths.clear();this.moduleMetadata.clear();this.moduleRequests.clear();this.pageLoads.clear();
    this.shifts=[];this.leaves=[];this.workloads=[];this.doctors=[];this.doctorShifts=[];
    this.healthMgmtStaff=[];this.healthMgmtShifts=[];this.anesthesiaStaff=[];this.anesthesiaShifts=[];
    this.meetingRoomBookings=[];this.geneAppointments=[];this.cloudScheduleEntries=[];this.reportAssistants=[];this.assistantShifts={};this.assistantCancellations=[];this.assistantSync={pending:false,updatedAt:'',error:''};++this.assistantReadVersion;this.operationLogs=[];
  }

  async initializeDataForUser(user:User,force=false,page?:string,refreshOptions?:{visibleOnly?:boolean}){
    if(this.needsReauthentication)throw new Error('帳號或權限已變更，請重新登入後繼續');
    const identity=dataUserKey(user);
    if(this.moduleIdentity!==identity){this.resetModuleData();this.moduleIdentity=identity;this.activeDataPage=page||landingPage(user);}
    if(page&&page!==this.activeDataPage&&this.recoveryPromise)this.cancelPageRecovery();
    if(page&&page!==this.activeDataPage){this.cancelStatisticsSourceTimer();this.statisticsSourceRunId++;this.statisticsSourceRunning=false;}
    this.activeDataPage=page||this.activeDataPage;
    const target=this.activeDataPage,now=new Date(),key=`${identity}:${target}:${now.getFullYear()}-${now.getMonth()+1}`;
    const startingSession=this.statisticsSession;
    await this.setupRealtimeSubscription();
    if(this.statisticsSourcePending)this.scheduleStatisticsSourceRefresh();
    if(startingSession!==this.statisticsSession||dataUserKey(this.currentUser)!==identity)throw new Error('登入已變更，請重新載入畫面。');
    const pending=this.moduleRequests.get(key);if(pending)return pending;
    if(!force&&this.initializedPages.has(key))return;
    let forceMonths=force?[...this.moduleMonths].map(value=>JSON.parse(value)).filter(value=>value[0]===identity&&value[1]===target).map(value=>({year:value[2] as number,month:value[3] as number})):[];
    const statisticsKind=['dashboard','statistics','skill_dashboard'].includes(target)?'radiographer':['physician_schedule','doctor_statistics','cloud_schedule'].includes(target)?'doctor':target==='health_mgmt_statistics'?'healthMgmt':null;
    let forceRanges=force&&statisticsKind?mergeStatisticsRanges([...this.statisticsCoverage].filter(([key])=>key.endsWith(`:${statisticsKind}`)).flatMap(([,ranges])=>ranges)):[];
    if(force&&refreshOptions?.visibleOnly){
      const visible=this.visiblePeriods.get(target),statistics=this.visibleStatistics.get(target);
      forceRanges=statistics?.kind===statisticsKind?statistics.ranges:[];
      forceMonths=visible?visibleMonthKeys(visible.start,visible.end).map(key=>{const [year,month]=key.split('-').map(Number);return {year,month};}):forceRanges.length?[]:[{year:now.getFullYear(),month:now.getMonth()+1}];
    }
    if(force){
      this.moduleMetadata.delete('pending-leaves');
      this.statisticsSession++;this.pendingStatisticsReads=0;this.pageLoads.clear();this.moduleRequests.clear();
      this.initializedPages.clear();this.moduleMonths.clear();this.loadedMonths.clear();this.statisticsCoverage.clear();
    }
    const session=this.statisticsSession;
    const assertActor=()=>{if(session!==this.statisticsSession||dataUserKey(this.currentUser)!==identity)throw new Error("登入已變更，請重新載入畫面。");};
    const plan=pageDataPlan(user,target);
    const run=(async()=>{
      assertActor();
      // Keep the global pending-leave badge accurate without downloading the radiographer module.
      if(!plan.leaves&&(user.isRadiographer||[UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role))&&!this.moduleMetadata.has('pending-leaves')){
        const pendingLeaves=await this.fetchPaginated('leaves',query=>query.or(`status.eq.${LeaveStatus.PENDING},targetApproval.eq.PENDING`).order('id'));assertActor();
        if(pendingLeaves.error)throw new Error(`待核准通知讀取失敗：${pendingLeaves.error.message}`);
        const records=pendingLeaves.data.map((row:any)=>{const mapped={...row};this.mapFromDbFields(mapped);return mapped;});
        this.leaves=[...this.leaves.filter(row=>row.status!==LeaveStatus.PENDING&&row.targetApproval!=='PENDING'),...records];this.moduleMetadata.add('pending-leaves');
      }
      const metadataTargets=[...(plan.doctors?['doctors']:[]),...(plan.hmStaff?['health_mgmt_staff']:[]),...(plan.anesthesia?['anesthesia_staff']:[])];
      const metadataProof=await this.pageVersions.begin(supabase,`metadata:${identity}`,metadataTargets,null,null,!!user.authUserId);assertActor();
      for(const [needed,table] of [[plan.doctors,'doctors'],[plan.hmStaff,'health_mgmt_staff'],[plan.anesthesia,'anesthesia_staff']] as const){
        if(!needed||this.moduleMetadata.has(table)&&!metadataProof.needs(table))continue;
        const result=await this.fetchPaginated(table);assertActor();
        if(result.error)throw new Error(`人員資料載入失敗：${result.error.message}`);
        const rows=result.data.map((row:any)=>{const mapped={...row};this.mapFromDbFields(mapped);return mapped;});
        if(table==='doctors')this.doctors=rows.map((row:any)=>({...row,capabilities:row.capabilities||[],locations:row.locations||[]}));
        if(table==='health_mgmt_staff')this.healthMgmtStaff=rows;
        if(table==='anesthesia_staff')this.anesthesiaStaff=rows;
        this.moduleMetadata.add(table);
      }
      await metadataProof.finish(()=>{try{assertActor();return true;}catch{return false;}});assertActor();
      const months=refreshOptions?.visibleOnly?forceMonths:[{year:now.getFullYear(),month:now.getMonth()+1},...forceMonths];
      await Promise.all(months.map(value=>this.loadDataForMonth(value.year,value.month,{requireComplete:true,page:target,trackView:false})));assertActor();
      if(forceRanges.length&&statisticsKind){await this.loadStatisticsRanges(statisticsKind,forceRanges,true);assertActor();}
      this.initializedPages.add(key);this.notifyListeners();
    })();
    this.moduleRequests.set(key,run);
    try{await run;}finally{if(this.moduleRequests.get(key)===run)this.moduleRequests.delete(key);this.flushPageChanges();}
  }


  // [New] Update Radiographer Workload
  async updateWorkload(w: Partial<RadiographerWorkload>) {
    if (!this.currentUser) return;
    try {
      // 只送 snake_case key，對應 Supabase 實際欄位名稱
      const payload = {
        year: w.year,
        month: w.month,
        radiographerName: w.radiographerName,
        mr: w.mr,
        mr_large_male: w.mrLargeMale,
        mr_large_female: w.mrLargeFemale,
        mr_medium: w.mrMedium,
        mr_small: w.mrSmall,
        mr_post_processing: w.mrPostProcessing ?? 0,
        us: w.us,
        us_a: w.usA,
        us_breast: w.usBreast,
        us_heart: w.usHeart,
        us_thy: w.usThy,
        us_cca: w.usCCA,
        us_neck: w.usNeck,
        us_pelvis_female: w.usPelvisFemale,
        us_pelvis_male: w.usPelvisMale,
        us_fibrosis: w.usFibrosis,
        ct: w.ct,
        dx: w.dx,
        mg: w.mg,
        bmd: w.bmd,
        cta_post_processing: w.ctaPostProcessing ?? 0,
        report_entry: w.reportTyping,
        image_proofing: w.proofreader,
        tsmc_report: w.tsmcReport,
      };

      const { data, error } = await supabase
        .from("radiographer_workload")
        .upsert(payload, { onConflict: "year,month,radiographerName" })
        .select();
      
      if (error) throw error;
      if (data && data.length > 0) {
        w.id = data[0].id;
      }

      // Update local state
      const existingIdx = this.workloads.findIndex(
        (work) =>
          work.radiographerName === w.radiographerName &&
          work.year === w.year &&
          work.month === w.month,
      );

      const fullWorkload: RadiographerWorkload = {
        id: w.id,
        year: w.year!,
        month: w.month!,
        date:
          w.year && w.month
            ? `${w.year}-${String(w.month).padStart(2, "0")}`
            : "",
        radiographerName: w.radiographerName!,
        mr: w.mr || 0,
        mrLargeMale: w.mrLargeMale || 0,
        mrLargeFemale: w.mrLargeFemale || 0,
        mrMedium: w.mrMedium || 0,
        mrSmall: w.mrSmall || 0,
        mrPostProcessing: w.mrPostProcessing || 0,
        us: w.us || 0,
        usA: w.usA || 0,
        usBreast: w.usBreast || 0,
        usHeart: w.usHeart || 0,
        usThy: w.usThy || 0,
        usCCA: w.usCCA || 0,
        usNeck: w.usNeck || 0,
        usPelvisFemale: w.usPelvisFemale || 0,
        usPelvisMale: w.usPelvisMale || 0,
        usFibrosis: w.usFibrosis || 0,
        ct: w.ct || 0,
        dx: w.dx || 0,
        mg: w.mg || 0,
        bmd: w.bmd || 0,
        cta: w.cta || 0,
        ctaPostProcessing: w.ctaPostProcessing || 0,
        reportTyping: w.reportTyping || 0,
        proofreader: w.proofreader || 0,
        tsmcReport: w.tsmcReport || 0,
        floorControl: w.floorControl || 0,
        assist: w.assist || 0,
        scheduler: w.scheduler || 0,
      };

      if (existingIdx >= 0) {
        this.workloads[existingIdx] = fullWorkload;
      } else {
        this.workloads.push(fullWorkload);
      }
      this.notifyListeners();
    } catch (e) {
      console.error("Failed to update workload:", e);
      throw e;
    }
  }

  // [New] Save Daily Workloads
  async saveDailyWorkloads(records: Partial<RadiographerDailyWorkload>[]) {
    if (!this.currentUser) throw new Error("尚未登入，無法儲存每日工作量");
    if (records.length === 0) return [];
    try {
      const payloads = records.map(w => {
        const payload: any = {
          date: w.date,
          radiographer_name: w.radiographerName,
        };

        const fieldMapping: Record<string, string> = {
          mr: "mr",
          mrLargeMale: "mr_large_male",
          mrLargeFemale: "mr_large_female",
          mrMedium: "mr_medium",
          mrSmall: "mr_small",
          mrPostProcessing: "mr_post_processing",
          us: "us",
          usA: "us_a",
          usBreast: "us_breast",
          usHeart: "us_heart",
          usThy: "us_thy",
          usCCA: "us_cca",
          usNeck: "us_neck",
          usPelvisFemale: "us_pelvis_female",
          usPelvisMale: "us_pelvis_male",
          usFibrosis: "us_fibrosis",
          ct: "ct",
          cta: "cta",
          dx: "dx",
          mg: "mg",
          bmd: "bmd",
          ctaPostProcessing: "cta_post_processing",
          reportTyping: "report_entry",
          proofreader: "image_proofing",
          tsmcReport: "tsmc_report",
          total: "total"
        };

        Object.keys(fieldMapping).forEach(key => {
          const wKey = key as keyof RadiographerDailyWorkload;
          if (w[wKey] !== undefined) {
            payload[fieldMapping[key]] = w[wKey];
          }
        });

        return payload;
      });

      const savedRecords: RadiographerDailyWorkload[] = [];
      // upsert in batches of 100 to avoid payload limits
      for (let i = 0; i < payloads.length; i += 100) {
        const batch = payloads.slice(i, i + 100);
        const { data, error } = await supabase
          .from("radiographer_daily_workload")
          .upsert(batch, { onConflict: "date,radiographer_name" })
          .select("*");
        if (error) throw error;
        if (!data || data.length !== batch.length) {
          throw new Error(
            `每日工作量寫入驗證失敗：預期 ${batch.length} 筆，實際回傳 ${data?.length || 0} 筆`,
          );
        }
        data.forEach((row) => {
          const mapped = { ...row };
          this.mapFromDbFields(mapped);
          savedRecords.push(mapped as RadiographerDailyWorkload);
        });
      }
      console.log(`Saved ${payloads.length} daily workloads.`);
      return savedRecords;
    } catch (e) {
      console.error("[Store] Error saving daily workloads", e);
      throw e;
    }
  }

  // [New] Fetch Daily Workloads
  async fetchDailyWorkloadsByRange(startDate: string, endDate: string): Promise<RadiographerDailyWorkload[]> {
    try {
      const { data, error } = await supabase
        .from("radiographer_daily_workload")
        .select("*")
        .gte("date", startDate)
        .lte("date", endDate);
      
      if (error) throw error;
      if (!data) return [];
      
      return data.map(d => {
        const m = { ...d };
        this.mapFromDbFields(m);
        return m as any;
      });
    } catch (e) {
      console.error("[Store] Error fetching daily workloads", e);
      return [];
    }
  }

  // [New] Cleanup Tool for Duplicates
  async cleanupDuplicateShifts() {
    console.log("Starting DB Cleanup...");
    try {
      // 1. Fetch ALL raw shifts
      const { data: allShifts, error } = await supabase
        .from("shifts")
        .select("*");
      if (error || !allShifts) throw new Error("Fetch failed");

      // 2. Identify Duplicates
      const uniqueMap = new Map<string, Shift>();
      const idsToDelete: string[] = [];

      allShifts.forEach((s: any) => {
        const key = `${s.date}_${s.user_id}_${s.station}`;
        if (uniqueMap.has(key)) {
          idsToDelete.push(s.id);
        } else {
          uniqueMap.set(key, s);
        }
      });

      console.log(`Found ${idsToDelete.length} duplicates to delete.`);

      // 3. Delete Duplicates in chunks
      const chunkSize = 200;
      if (idsToDelete.length > 0) {
        for (let i = 0; i < idsToDelete.length; i += chunkSize) {
          const chunk = idsToDelete.slice(i, i + chunkSize);
          const { error: delError } = await supabase
            .from("shifts")
            .delete()
            .in("id", chunk);
          if (delError) console.error("Delete chunk failed:", delError);
        }
      }

      // 4. Refresh Data
      await this.initializeAuthData(true);
      if (this.currentUser) await this.initializeDataForUser(this.currentUser, true);
      return idsToDelete.length;
    } catch (e) {
      console.error("Cleanup failed:", e);
      throw e;
    }
  }

  // [New] Cleanup Tool for Non-Radiographer Shifts
  async cleanupNonRadiographerShifts(startDate: string, endDate: string) {
    console.log(
      `Cleaning up non-radiographer shifts from ${startDate} to ${endDate}...`,
    );
    try {
      // Find all users who are NOT radiographers
      const nonRadUserIds = this.users
        .filter((u) => u.isRadiographer === false)
        .map((u) => u.id);
      if (nonRadUserIds.length === 0) return 0;

      // Find all shifts in the range belonging to these users
      const shiftsToDelete = this.shifts.filter(
        (s) =>
          s.date >= startDate &&
          s.date <= endDate &&
          nonRadUserIds.includes(s.userId),
      );

      if (shiftsToDelete.length === 0) return 0;

      const idsToDelete = shiftsToDelete.map((s) => s.id);
      console.log(`Found ${idsToDelete.length} invalid shifts to delete.`);

      // Delete in chunks
      const chunkSize = 200;
      for (let i = 0; i < idsToDelete.length; i += chunkSize) {
        const chunk = idsToDelete.slice(i, i + chunkSize);
        const { error: delError } = await supabase
          .from("shifts")
          .delete()
          .in("id", chunk);
        if (delError) console.error("Delete chunk failed:", delError);
      }

      // Refresh Local State
      this.shifts = this.shifts.filter((s) => !idsToDelete.includes(s.id));
      this.notifyListeners();
      return idsToDelete.length;
    } catch (e) {
      console.error("Non-radiographer cleanup failed:", e);
      throw e;
    }
  }

  // [New] Force Clear Data for Specific Month (Nuclear Option)
  async forceClearMonth(yearMonth: string) {
    // yearMonth format: "YYYY-MM"
    console.log(`Force Clearing Month: ${yearMonth}`);
    try {
      const [year, month] = yearMonth.split("-").map(Number);
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      // Calculate end date (last day of month)
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, "0")}-${lastDay}`;

      console.log(`Deleting shifts from ${startDate} to ${endDate}...`);

      // Delete ALL shifts in this range
      const { error: delError } = await supabase
        .from("shifts")
        .delete()
        .gte("date", startDate)
        .lte("date", endDate);

      if (delError) {
        console.error("Force clear failed:", delError);
        throw delError;
      }

      // Refresh Data
      await this.initializeAuthData(true);
      if (this.currentUser) await this.initializeDataForUser(this.currentUser, true);
      return true;
    } catch (e) {
      console.error("Force clear exception:", e);
      throw e;
    }
  }

  getPageRecoveryStatus(){return this.recoveryStatus;}
  getActiveDataPage(){return this.activeDataPage;}
  isPageActive(){return this.foreground&&this.online;}
  subscribePageActivity(listener:(active:boolean)=>void){this.activityListeners.add(listener);return()=>{this.activityListeners.delete(listener);};}
  registerPageRefresher(run:()=>Promise<unknown>,allowed:()=>boolean=()=>true,sources?:string[]){
    const entry={page:this.activeDataPage,identity:dataUserKey(this.currentUser),run,allowed,sources};this.pageRefreshers.add(entry);return()=>{this.pageRefreshers.delete(entry);};
  }
  private async setupRealtimeSubscription(){
    const user=this.currentUser;
    if(!user||!this.foreground||!this.online||isDeveloperSandboxActive()){await this.realtime.stop();return;}
    const tables=pageRealtimeTables(user,this.activeDataPage),newlyActive=tables.filter(table=>!this.realtimeTables.includes(table));
    if(newlyActive.length){
      this.initializedPages.clear();this.statisticsCoverage.clear();
      for(const table of newlyActive)this.moduleMetadata.delete(table);
      for(const key of this.moduleMonths){const value=JSON.parse(key);if(pageRealtimeTables(user,value[1]).some(table=>newlyActive.includes(table)))this.moduleMonths.delete(key);}
    }
    this.realtimeTables=tables;
    await this.realtime.setScope(dataUserKey(user),tables,{users:`id=eq.${user.id}`});
  }
  setPageActivity(active:boolean,online=this.online){
    const wasActive=this.isPageActive();this.foreground=active;this.online=online;
    const nowActive=this.isPageActive();
    if(!nowActive){
      this.cancelStatisticsSourceTimer();this.statisticsSourceRunId++;this.statisticsSourceRunning=false;
      void this.realtime.stop();this.realtimeInterrupted=true;
      if(wasActive){
        this.pageReadEpoch++;this.statisticsSession++;this.pendingStatisticsReads=0;this.cancelPageRecovery();this.bufferedChanges=[];
        this.initializedPages.clear();this.moduleMonths.clear();this.moduleMetadata.delete('pending-leaves');this.statisticsCoverage.clear();this.moduleRequests.clear();this.pageLoads.clear();
        this.dataLoadQueue=Promise.resolve();this.statisticsLoadQueue=Promise.resolve();
      }
    }
    if(!online&&this.currentUser&&(!this.recoveryStatus.error||this.recoveryStatus.blocked)){this.recoveryStatus={...this.recoveryStatus,error:'目前離線，恢復連線後會重新核對資料。',blocked:true};this.notifyListeners();}
    for(const listener of this.activityListeners)listener(nowActive);
    if(nowActive&&!wasActive)void this.requestPageRecovery('resume');
  }
  private cancelPageRecovery(){
    if(this.recoveryTimer)clearTimeout(this.recoveryTimer);this.recoveryTimer=undefined;
    this.recoveryResolve?.();this.recoveryResolve=undefined;this.recoveryPromise=null;
    this.recoveryStatus={...this.recoveryStatus,refreshing:false};this.notifyListeners();
  }
  requestPageRecovery(reason='focus'):Promise<void>{
    const user=this.currentUser;if(!user||!this.isPageActive()||isDeveloperSandboxActive())return Promise.resolve();
    if(this.needsReauthentication){this.recoveryStatus={...this.recoveryStatus,refreshing:false,error:'帳號或權限已變更，請重新登入後繼續',blocked:false};this.notifyListeners();return Promise.resolve();}
    const key=`${dataUserKey(user)}:${this.activeDataPage}`;
    if(this.recoveryPromise)return this.recoveryPromise;
    if(reason!=='realtime'&&reason!=='source'&&reason!=='manual'&&this.lastRecoveryKey===key&&Date.now()-this.lastRecoveryTime<5000&&!this.realtimeInterrupted)return Promise.resolve();
    const page=this.activeDataPage,identity=dataUserKey(user),epoch=this.pageReadEpoch;
    this.recoveryStatus={...this.recoveryStatus,refreshing:true,error:'',blocked:false};this.notifyListeners();
    const pending=new Promise<void>(resolve=>{
      this.recoveryResolve=resolve;
      this.recoveryTimer=setTimeout(()=>{
        this.recoveryTimer=undefined;
        void this.recoverPage(user,page,identity,epoch,reason).catch(error=>{
          if(this.recoveryPromise===pending&&dataUserKey(this.currentUser)===identity&&this.activeDataPage===page){this.recoveryStatus={...this.recoveryStatus,error:error.message||'資料核對失敗，請重試',blocked:false};}
        }).finally(()=>{
          if(this.recoveryPromise===pending){this.recoveryPromise=null;this.recoveryResolve=undefined;this.recoveryStatus={...this.recoveryStatus,refreshing:false};this.flushPageChanges();this.notifyListeners();}
          resolve();
        });
      },200);
    });
    this.recoveryPromise=pending;return pending;
  }
  private async recoverPage(user:User,page:string,identity:string,epoch:number,reason:string){
    if(reason==='manual')this.pageVersions.clear();
    const sourceRevision=this.statisticsSourceRevision,sources=new Set(this.statisticsSourceDirty);
    const noticeRefresh=reason==='source';
    const sourceOnly=noticeRefresh&&sources.size>0&&[...sources].every(source=>source==='daily'||source==='teaching');
    const current=()=>epoch===this.pageReadEpoch&&dataUserKey(this.currentUser)===identity&&this.activeDataPage===page&&this.isPageActive();
    if(!current())return;
    if(user.authUserId){
      const result=await supabase.auth.getUser();if(!current())return;
      // Network/server failures do not prove that the signed-in identity changed.
      if(result.error){
        const status=result.error.status;
        if(status===401||status===403){this.needsReauthentication=true;throw new Error('安全登入已失效，請重新登入後繼續');}
        throw new Error('暫時無法核對登入狀態，請確認連線後按「重新核對」；不需重整網頁。');
      }
      if(result.data.user?.id!==user.authUserId){this.needsReauthentication=true;throw new Error('安全登入已變更，請重新登入後繼續');}
    }
    await this.refreshAuthForRecovery(user,current,reason==='manual');if(!current())return;
    if(this.authLoadError)throw new Error(this.authLoadError);
    const latest=this.users.find(person=>person.id===user.id);
    if(this.applyAccessRefresh(latest)==='reauthenticate')throw new Error('安全登入已變更，請重新登入後繼續');
    if(dataUserKey(this.currentUser)!==identity)return;
    if([...this.pageRefreshers].some(entry=>entry.page===page&&entry.identity===identity&&!entry.allowed())){
      this.recoveryStatus={...this.recoveryStatus,blocked:true,error:'有未儲存的變更，請先儲存或放棄，再重新核對資料。'};return;
    }

    if(!sourceOnly){await this.initializeDataForUser(user,true,page,{visibleOnly:true});if(!current())return;}
    await Promise.all([...this.pageRefreshers].filter(entry=>entry.page===page&&entry.identity===identity&&(!noticeRefresh||!entry.sources||entry.sources.some(source=>sources.has(source)))).map(entry=>this.pageRefreshers.has(entry)?entry.run():Promise.resolve()));
    if(!current())return;
    if(sourceRevision===this.statisticsSourceRevision){this.statisticsSourceDirty.clear();this.statisticsSourcePending=false;this.cancelStatisticsSourceTimer();}
    this.realtimeInterrupted=!this.realtime.isConnected;this.lastRecoveryKey=`${identity}:${page}`;this.lastRecoveryTime=Date.now();
    this.recoveryStatus={refreshing:true,error:this.realtimeInterrupted?'目前資料已核對，即時連線仍在重連。':'',blocked:this.realtimeInterrupted,lastSuccess:Date.now()};
  }
  /** Accept only freshly loaded account data; password/account changes still require login. */
  applyAccessRefresh(latest:User|undefined):'unchanged'|'updated'|'reauthenticate'{
    const previous=this.currentUser;
    if(!previous)return 'unchanged';
    if(latest)latest={...latest,permissions:resolveLoadedUserPermissions(latest)};
    if(!latest||latest.id!==previous.id||latest.isActive===false||latest.mustChangePassword||latest.authUserId!==previous.authUserId||latest.password!==previous.password){
      this.needsReauthentication=true;void this.realtime.stop();return 'reauthenticate';
    }
    if(dataUserKey(latest)===dataUserKey({...previous,permissions:resolveLoadedUserPermissions(previous)}))return 'unchanged';
    this.resetModuleData();this.moduleIdentity='';this.currentUser=latest;this.notifyListeners();
    return 'updated';
  }
  private receivePageChange(table:string,payload:any){
    this.pageVersions.invalidate(table);
    if(table==='statistics_source_notifications'){this.receiveStatisticsSourceNotice(payload);return;}
    if(this.pendingStatisticsReads||this.moduleRequests.size||this.getPageLoadStatus(this.activeDataPage).pending||this.recoveryStatus.refreshing){this.bufferedChanges.push({table,payload});return;}
    this.applyPageChange(table,payload);
  }
  private flushPageChanges(){
    if(this.pendingStatisticsReads||this.moduleRequests.size||this.getPageLoadStatus(this.activeDataPage).pending||this.recoveryStatus.refreshing)return;
    const changes=this.bufferedChanges.splice(0);for(const change of changes)this.applyPageChange(change.table,change.payload);
  }
  private applyPageChange(table:string,payload:any){
    if(table==='statistics_source_notifications'){this.receiveStatisticsSourceNotice(payload);return;}
    if(table==='users'){if((payload.new?.id||payload.old?.id)===this.currentUser?.id)void this.requestPageRecovery('manual');return;}
    if(table==='assistant_cancellations'){
      const row=payload.new;
      if(row?.date && row?.source_name){
        ++this.assistantReadVersion;this.assistantSync={...this.assistantSync,pending:false};
        this.assistantCancellations=[...this.assistantCancellations.filter(item=>item.date!==row.date||item.source_name!==row.source_name),row];this.notifyListeners();
      }
      return;
    }
    const handlers:Record<string,(value:any)=>void>={shifts:value=>this.handleRealtimeShiftUpdate(value),health_mgmt_shifts:value=>this.handleRealtimeHMShiftUpdate(value),health_mgmt_staff:value=>this.handleRealtimeHMStaffUpdate(value),doctors:value=>this.handleRealtimeDoctorUpdate(value),doctor_shifts:value=>this.handleRealtimeDoctorShiftUpdate(value),leaves:value=>this.handleRealtimeLeaveUpdate(value),settings:value=>this.handleRealtimeSettingsUpdate(value),anesthesia_staff:value=>this.handleRealtimeAnesStaffUpdate(value),anesthesia_shifts:value=>this.handleRealtimeAnesShiftUpdate(value),meeting_room_bookings:value=>this.handleRealtimeMeetingRoomUpdate(value),gene_appointments:value=>this.handleRealtimeGeneAppointmentUpdate(value)};
    if(table==='cloud_schedule_entries'){
      const row=payload.new||{},old=payload.old||{};this.cloudScheduleEntries=this.cloudScheduleEntries.filter(entry=>entry.id!==(row.id||old.id));
      if(payload.eventType!=='DELETE')this.cloudScheduleEntries.push({id:row.id,date:row.date,doctorId:row.doctor_id,assistantIds:row.assistant_ids||[],proofreaderUserId:row.proofreader_user_id});this.notifyListeners();return;
    }
    if(table==='administrative_shifts'||table==='administrative_staff'){void this.requestPageRecovery('realtime');return;}
    handlers[table]?.(payload);
  }

  private handleRealtimeShiftUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    const record = { ...newRecord };
    if (record.id) this.mapFromDbFields(record);
    if(eventType==='DELETE'&&oldRecord.id)this.deletedShiftIds.add(oldRecord.id);
    else if(record.id)this.deletedShiftIds.delete(record.id);
    const touched=eventType==='DELETE'?this.shifts.find(s=>s.id===oldRecord.id):record;
    if(touched?.userId&&touched?.date)this.shiftMutationSequences.set(shiftKey(touched),(this.shiftMutationSequences.get(shiftKey(touched))||0)+1);

    if (eventType === "INSERT" || eventType === "UPDATE") {
      const index = this.shifts.findIndex((s) => s.id === record.id);
      if (index !== -1) {
        this.shifts[index] = record as Shift;
      } else {
        // Check for optimistic match by userId and date if it was an INSERT
        const slotIndex = this.shifts.findIndex(
          (s) => s.userId === record.userId && s.date === record.date,
        );
        if (slotIndex >= 0) {
          this.shifts[slotIndex] = record as Shift;
        } else {
          this.shifts.push(record as Shift);
        }
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.shifts = this.shifts.filter((s) => s.id !== oldRecord.id);
      this.notifyListeners();
    }
  }

  private handleRealtimeAnesStaffUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if (eventType === "INSERT" || eventType === "UPDATE") {
      const mapped = {
        id: newRecord.id,
        name: newRecord.name,
        alias: newRecord.alias,
        isActive: newRecord.is_active,
        locations: newRecord.locations || [],
        role: newRecord.role,
        displayOrder: newRecord.display_order,
      };
      const index = this.anesthesiaStaff.findIndex((s) => s.id === mapped.id);
      if (index !== -1) this.anesthesiaStaff[index] = mapped;
      else this.anesthesiaStaff.push(mapped);
    } else if (eventType === "DELETE") {
      this.anesthesiaStaff = this.anesthesiaStaff.filter(
        (s) => s.id !== oldRecord.id,
      );
    }
    this.notifyListeners();
  }

  private handleRealtimeAnesShiftUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if (eventType === "INSERT" || eventType === "UPDATE") {
      const mapped = {
        ...newRecord,
        userId: newRecord.user_id,
        workTime: newRecord.work_time,
        scheduled_station: newRecord.scheduled_station,
      };
      const index = this.anesthesiaShifts.findIndex((s) => s.id === mapped.id);
      if (index !== -1) this.anesthesiaShifts[index] = mapped;
      else this.anesthesiaShifts.push(mapped);
    } else if (eventType === "DELETE") {
      this.anesthesiaShifts = this.anesthesiaShifts.filter(
        (s) => s.id !== oldRecord.id,
      );
    }
    this.notifyListeners();
  }

  private handleRealtimeHMShiftUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if(eventType==='DELETE')this.departmentDeleted.health_mgmt.add(oldRecord.id);else if(newRecord.id)this.departmentDeleted.health_mgmt.delete(newRecord.id);
    const record = { ...newRecord };
    if (record.id) this.mapFromDbFields(record);

    if (eventType === "INSERT" || eventType === "UPDATE") {
      // Unpack location
      let task = record.task || "";
      let location = undefined;
      if (task.includes("@@")) {
        const parts = task.split("@@");
        task = parts[0];
        location = parts[1];
      }
      if (task === "") task = undefined;
      record.task = task;
      record.location = location;

      const index = this.healthMgmtShifts.findIndex((s) => s.id === record.id);
      if (index !== -1) {
        this.healthMgmtShifts[index] = record as HealthMgmtShift;
      } else {
        const slotIndex = this.healthMgmtShifts.findIndex(
          (s) => s.userId === record.userId && s.date === record.date,
        );
        if (slotIndex >= 0) {
          this.healthMgmtShifts[slotIndex] = record as HealthMgmtShift;
        } else {
          this.healthMgmtShifts.push(record as HealthMgmtShift);
        }
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.healthMgmtShifts = this.healthMgmtShifts.filter(
        (s) => s.id !== oldRecord.id,
      );
      this.notifyListeners();
    }
  }

  private handleRealtimeHMStaffUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if (eventType === "INSERT" || eventType === "UPDATE") {
      const index = this.healthMgmtStaff.findIndex(
        (s) => s.id === newRecord.id,
      );
      if (index !== -1) {
        this.healthMgmtStaff[index] = {
          ...newRecord,
          isActive: newRecord.is_active,
          role: newRecord.role,
          location: newRecord.location,
          displayOrder: newRecord.display_order,
          hireDate: newRecord.hire_date,
          terminationDate: newRecord.termination_date,
        } as HealthMgmtStaff;
      } else {
        this.healthMgmtStaff.push({
          id: newRecord.id,
          name: newRecord.name,
          alias: newRecord.alias,
          isActive: newRecord.is_active,
          role: newRecord.role || "VIEWER",
          location: newRecord.location,
          displayOrder: newRecord.display_order,
          hireDate: newRecord.hire_date,
          terminationDate: newRecord.termination_date,
        });
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.healthMgmtStaff = this.healthMgmtStaff.filter(
        (s) => s.id !== oldRecord.id,
      );
      this.notifyListeners();
    }
  }

  private handleRealtimeUserUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    const record = { ...newRecord };
    if (record.id) this.mapFromDbFields(record);

    if (eventType === "INSERT" || eventType === "UPDATE") {
      const permissions = normalizeUserPermissions(
        record.role as UserRole,
        record.permissions,
      );
      const index = this.users.findIndex((u) => u.id === record.id);
      if (index !== -1) {
        this.users[index] = {
          ...(record as User),
          permissions,
        };
      } else {
        this.users.push({
          ...(record as User),
          permissions,
        });
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.users = this.users.filter((u) => u.id !== oldRecord.id);
      this.notifyListeners();
    }
  }

  private handleRealtimeDoctorUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    const record = { ...newRecord };
    if (record.id) {
      // Doctors mapping is slightly different in initializeData
      const mapped = {
        ...record,
        capabilities: record.capabilities || [],
        locations: record.locations || [],
        excludedDays: record.excluded_days || [],
        excludedAutoScheduleLocations:
          record.excluded_auto_schedule_locations || [],
        isPartTime: record.is_part_time || false,
        monthlyTargetShifts: record.monthly_target_shifts,
        displayOrder: record.display_order,
        fixedShifts: record.fixed_shifts || [],
        personalCycles: record.personal_cycles,
        isActive: record.is_active !== false,
        weekdaySettings: (record.weekday_settings || []).map((s: any) => ({
          dayOfWeek: s.dayOfWeek,
          workTime: s.workTime,
          task: s.task || s.memo,
        })),
      };

      if (eventType === "INSERT" || eventType === "UPDATE") {
        const index = this.doctors.findIndex((d) => d.id === mapped.id);
        if (index !== -1) {
          this.doctors[index] = mapped as Doctor;
        } else {
          this.doctors.push(mapped as Doctor);
        }
        this.notifyListeners();
      }
    }

    if (eventType === "DELETE") {
      this.doctors = this.doctors.filter((d) => d.id !== oldRecord.id);
      this.notifyListeners();
    }
  }

  private handleRealtimeDoctorShiftUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if(eventType==='DELETE')this.departmentDeleted.physician.add(oldRecord.id);else if(newRecord.id)this.departmentDeleted.physician.delete(newRecord.id);
    const record = { ...newRecord };
    if (record.id) {
      const mapped = {
        ...record,
        doctorId: record.doctor_id || record.doctorId,
        explanationTaskType:
          record.explanation_task_type || record.explanationTaskType,
        workTime: record.work_time || record.workTime,
      };

      if (eventType === "INSERT" || eventType === "UPDATE") {
        const index = this.doctorShifts.findIndex((s) => s.id === mapped.id);
        if (index !== -1) {
          this.doctorShifts[index] = mapped as DoctorShift;
        } else {
          this.doctorShifts.push(mapped as DoctorShift);
        }
        this.notifyListeners();
      }
    }

    if (eventType === "DELETE") {
      this.doctorShifts = this.doctorShifts.filter(
        (s) => s.id !== oldRecord.id,
      );
      this.notifyListeners();
    }
  }

  private handleRealtimeLeaveUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    const record = { ...newRecord };
    if (record.id) this.mapFromDbFields(record);

    if (eventType === "INSERT" || eventType === "UPDATE") {
      const index = this.leaves.findIndex((l) => l.id === record.id);
      if (index !== -1) {
        this.leaves[index] = record as LeaveRequest;
      } else {
        this.leaves.push(record as LeaveRequest);
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.leaves = this.leaves.filter((l) => l.id !== oldRecord.id);
      this.notifyListeners();
    }
  }

  private handleRealtimeOperationLogUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if (!newRecord && !oldRecord) return;

    const mapLog = (record: any): OperationLog => ({
      id: record.id,
      timestamp: record.timestamp,
      userId: record.user_id || record.userId,
      userName: record.user_name || record.userName,
      operation: record.operation,
      module: record.module,
      details: record.details,
    });

    if (eventType === "INSERT") {
      const log = mapLog(newRecord);
      this.operationLogs = [
        log,
        ...this.operationLogs.filter((item) => item.id !== log.id),
      ];
      if (this.operationLogs.length > 1000) {
        this.operationLogs = this.operationLogs.slice(0, 1000);
      }
      try {
        localStorage.setItem(
          "operation_logs",
          JSON.stringify(this.operationLogs),
        );
      } catch (e) {
        console.warn("Failed to cache realtime operation logs:", e);
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      const log = mapLog(oldRecord);
      this.operationLogs = this.operationLogs.filter(
        (item) => item.id !== log.id,
      );
      this.notifyListeners();
    }
  }

  
  // --- Gene Appointments ---
  getGeneAppointments() {
    return [...this.geneAppointments];
  }

  async addGeneAppointments(appointments: GeneAppointment[]) {
    // PRE-FLIGHT CONCURRENCY CHECK
    for (const b of appointments) {
      const { data: existing, error: checkError } = await supabase
        .from("gene_appointments")
        .select("id")
        .eq("date", b.date)
        .lt("start_time", b.endTime)
        .gt("end_time", b.startTime);
      
      if (checkError) throw checkError;
      if (existing && existing.length > 0) {
        throw new Error("OVERLAP_DETECTED");
      }
    }

    this.geneAppointments.push(...appointments);
    this.notifyListeners();

    try {
      const records = appointments.map((b) => ({
        id: b.id,
        date: b.date,
        start_time: b.startTime,
        end_time: b.endTime,
        medical_record_number: b.medicalRecordNumber,
        registered_by: b.registeredBy,
        companion_count: b.companionCount,
        is_online: b.isOnline
      }));
      const { error } = await supabase.from("gene_appointments").insert(records);
      if (error) throw error;
      
      
      this.logOperation("assign", "gene", {
        affectedCount: appointments.length,
        note: `新增基因預約 ${appointments.length} 筆`,
      });
    } catch (e) {
      console.error("Failed to add gene appointments:", e);
      const ids = appointments.map((b) => b.id);
      this.geneAppointments = this.geneAppointments.filter((b) => !ids.includes(b.id));
      this.notifyListeners();
      throw e;
    }
  }

  async deleteGeneAppointment(id: string) {
    const bookingToDel = this.geneAppointments.find((b) => b.id === id);
    this.geneAppointments = this.geneAppointments.filter((b) => b.id !== id);
    this.notifyListeners();

    try {
      const { error } = await supabase.from("gene_appointments").delete().eq("id", id);
      if (error) throw error;
      if (bookingToDel) {
        this.logOperation("delete", "gene", {
          date: bookingToDel.date,
          note: `刪除基因預約 ${bookingToDel.date} ${bookingToDel.startTime}`,
        });
      }
    } catch (e) {
      console.error("Failed to delete gene appointment:", e);
      if (bookingToDel) {
        this.geneAppointments.push(bookingToDel);
      }
      this.notifyListeners();
      throw e;
    }
  }

  // --- Meeting Room Bookings ---
  getMeetingRoomBookings() {
    return [...this.meetingRoomBookings];
  }

  async addMeetingRoomBookings(bookings: MeetingRoomBooking[]) {
    if (!this.currentUser?.permissions?.includes(PERMISSIONS.EDIT_MEETING_ROOM)) {
      throw new Error("您只有查看會議室時段的權限");
    }
    this.meetingRoomBookings.push(...bookings);
    this.notifyListeners();

    try {
      const records = bookings.map((b) => ({
        id: b.id,
        date: b.date,
        start_time: b.startTime,
        end_time: b.endTime,
        unit: b.unit,
        purpose: b.purpose,
        user_id: b.userId,
      }));
      const { error } = await supabase
        .from("meeting_room_bookings")
        .insert(records);
      if (error) throw error;

      // 記錄操作日誌
      if (bookings.length > 0) {
        this.logOperation("assign", "meeting_room", {
          date: bookings[0].date,
          station: bookings[0].unit,
          task: bookings[0].purpose,
          affectedCount: bookings.length,
          note: `預約會議室 (${bookings[0].startTime}~${bookings[0].endTime})`,
        });
      }
    } catch (e) {
      console.error("Failed to add meeting room bookings:", e);
      const ids = bookings.map((b) => b.id);
      this.meetingRoomBookings = this.meetingRoomBookings.filter(
        (b) => !ids.includes(b.id),
      );
      this.notifyListeners();
      throw e;
    }
  }

  async deleteMeetingRoomBooking(id: string) {
    if (!this.currentUser?.permissions?.includes(PERMISSIONS.EDIT_MEETING_ROOM)) {
      throw new Error("您只有查看會議室時段的權限");
    }
    const bookingToDel = this.meetingRoomBookings.find((b) => b.id === id);
    this.meetingRoomBookings = this.meetingRoomBookings.filter(
      (b) => b.id !== id,
    );
    this.notifyListeners();

    try {
      const { error } = await supabase
        .from("meeting_room_bookings")
        .delete()
        .eq("id", id);
      if (error) throw error;

      // 記錄操作日誌
      if (bookingToDel) {
        this.logOperation("delete", "meeting_room", {
          date: bookingToDel.date,
          station: bookingToDel.unit,
          task: bookingToDel.purpose,
          note: `取消會議室預約 (${bookingToDel.startTime}~${bookingToDel.endTime})`,
        });
      }
    } catch (e) {
      console.error("Failed to delete meeting room booking:", e);
      throw e;
    }
  }

  private handleRealtimeMeetingRoomUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    if (eventType === "INSERT" || eventType === "UPDATE") {
      const mapped: MeetingRoomBooking = {
        id: newRecord.id,
        date: newRecord.date,
        startTime: newRecord.start_time,
        endTime: newRecord.end_time,
        unit: newRecord.unit,
        purpose: newRecord.purpose,
        userId: newRecord.user_id,
      };
      const index = this.meetingRoomBookings.findIndex(
        (b) => b.id === mapped.id,
      );
      if (index !== -1) {
        this.meetingRoomBookings[index] = mapped;
      } else {
        this.meetingRoomBookings.push(mapped);
      }
    } else if (eventType === "DELETE") {
      this.meetingRoomBookings = this.meetingRoomBookings.filter(
        (b) => b.id !== oldRecord.id,
      );
    }
    this.notifyListeners();
  }

  private handleRealtimeGeneAppointmentUpdate(payload: any) {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    const record = { ...newRecord };
    if (record.id) this.mapFromDbFields(record);

    if (eventType === "INSERT" || eventType === "UPDATE") {
      const index = this.geneAppointments.findIndex((b) => b.id === record.id);
      if (index !== -1) {
        this.geneAppointments[index] = record as GeneAppointment;
      } else {
        this.geneAppointments.push(record as GeneAppointment);
      }
      this.notifyListeners();
    } else if (eventType === "DELETE") {
      this.geneAppointments = this.geneAppointments.filter((b) => b.id !== oldRecord.id);
      this.notifyListeners();
    }
  }

  private handleRealtimeSettingsUpdate(payload: any) {
    const { eventType, new: newRecord } = payload;
    if (eventType === "UPDATE" || eventType === "INSERT") {
      if (newRecord.id === this.settingsRowId) {
        this.settings = { ...this.settings, ...newRecord.data };
        this.notifyListeners();
      }
    }
  }

  private loadFromLocalStorage() {
    // Legacy fallback - Disabled for DB enforcement
    console.warn("Supabase fetch failed. Application requires DB connection.");
    this.users = [];
    this.isLoaded = true;
  }

  private ensureSettingsIntegrity() {
    // Logic from previous load() to ensure structure is correct
    if (!this.settings.stationRequirements)
      this.settings.stationRequirements = {};
    if (!this.settings.cycleStartDate)
      this.settings.cycleStartDate = "2024-01-01";
    if (!this.settings.stationDisplayOrder)
      this.settings.stationDisplayOrder = [];
    if (!this.settings.cycleAnchors) this.settings.cycleAnchors = [];
    if (!this.settings.stationNotes) this.settings.stationNotes = {};
    
    // Ensure "助理" station exists
    let needSave = false;
    if (!this.settings.stations.includes(StationDefault.ASSISTANT)) {
      this.settings.stations.push(StationDefault.ASSISTANT);
      needSave = true;
    }
    
    // Ensure ASSISTANT is under TECH_SUPPORT in display order
    if (this.settings.stationDisplayOrder && this.settings.stationDisplayOrder.length > 0) {
      const order = this.settings.stationDisplayOrder;
      const techIdx = order.indexOf(StationDefault.TECH_SUPPORT);
      const asstIdx = order.indexOf(StationDefault.ASSISTANT);
      
      if (techIdx !== -1) {
        if (asstIdx === -1) {
          // Insert right after TECH_SUPPORT
          order.splice(techIdx + 1, 0, StationDefault.ASSISTANT);
          needSave = true;
        } else if (asstIdx > techIdx + 1 || asstIdx < techIdx) {
          // Move to right after TECH_SUPPORT
          order.splice(asstIdx, 1); // remove from current
          const newTechIdx = order.indexOf(StationDefault.TECH_SUPPORT); // recalculate in case it shifted
          order.splice(newTechIdx + 1, 0, StationDefault.ASSISTANT);
          needSave = true;
        }
      }
    }
    
    if (needSave && this.isLoaded && this.currentUser) {
      this.saveSettings();
    }
    if (!this.settings.holidays) {
      this.settings.holidays = [];
    } else {
      this.settings.holidays = this.settings.holidays.map((h) => ({
        ...h,
        id: h.id || `${h.date}-${h.name}-${h.type}`,
        type: h.type || DateEventType.NATIONAL,
      }));
    }
    this.settings.stations.forEach((s) => {
      if (s !== SYSTEM_OFF) {
        const req = this.settings.stationRequirements[s];
        if (!req || !Array.isArray(req)) {
          const oldVal = typeof req === "number" ? req : 1;
          this.settings.stationRequirements[s] = [
            oldVal,
            oldVal,
            oldVal,
            oldVal,
            oldVal,
            oldVal,
            oldVal,
          ];
        }
      }
    });

    if (!this.settings.healthMgmtStations) {
      this.settings.healthMgmtStations = [
        "H",
        "G",
        "櫃1",
        "櫃2",
        "櫃3",
        "櫃助",
        "營1",
        "營2",
        "行政班",
      ];
    }

    if (!this.settings.healthMgmtTasks) {
      this.settings.healthMgmtTasks = [
        "主控",
        "輔控",
        "晚班",
        "排班",
        "call班",
      ];
    }

    // Migration: healthMgmtStations -> healthMgmtStationsByLocation
    if (!this.settings.healthMgmtStationsByLocation) {
      this.settings.healthMgmtStationsByLocation = {
        北投: [...(this.settings.healthMgmtStations || [])],
        大直: [...(this.settings.healthMgmtStations || [])],
      };
    }

    // Migration: healthMgmtTasks -> healthMgmtTasksByLocation
    if (!this.settings.healthMgmtTasksByLocation) {
      this.settings.healthMgmtTasksByLocation = {
        北投: [...(this.settings.healthMgmtTasks || [])],
        大直: [...(this.settings.healthMgmtTasks || [])],
      };
    }

    if (!this.settings.healthMgmtCycles) {
      this.settings.healthMgmtCycles = [];
    }

    if (!this.settings.healthMgmtTimes) {
      this.settings.healthMgmtTimes = [
        "07:30-15:30",
        "08:00-16:00",
        "08:30-16:30",
        "09:00-17:00",
        "12:00-20:00",
        "13:30-21:30",
      ];
    }

    if (!this.settings.healthMgmtTimesByLocation) {
      this.settings.healthMgmtTimesByLocation = {
        北投: [...(this.settings.healthMgmtTimes || [])],
        大直: [...(this.settings.healthMgmtTimes || [])],
      };
    }
  }

  // --- Data Persistence Methods (Sync Local + Async Remote) ---

  // Settings
  async saveSettings() {
    this.authMetadataBaseline=null;
    // 1. Local update (already done by caller usually)
    // 2. Remote update
    // This row is loaded at login. An upsert invokes BEFORE INSERT guards even
    // on conflict and misclassifies unchanged foreign-campus cycles as new.
    const { error } = await supabase
      .from("settings")
      .update({ data: this.settings })
      .eq("id", this.settingsRowId)
      .select("id")
      .single(); // Require a receipt: RLS may otherwise silently update zero rows.

    if (error) {
      console.error("Error saving settings:", error);
      if (error.code === "42501") {
        console.warn(
          "Settings auto-save skipped (Supabase RLS policy). Using defaults.",
        );
      }
    }
    return { error };
  }

  async refreshSettings() {
    this.authMetadataBaseline=null;
    const { data, error } = await supabase
      .from("settings")
      .select("id, data")
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Error refreshing settings:", error);
      return { error };
    }

    if (data?.data) {
      this.settingsRowId = data.id;
      this.settings = { ...this.settings, ...data.data };
      this.ensureSettingsIntegrity();
      this.notifyListeners();
    }

    return { error: null };
  }

  // Auth
  login(username: string): User | undefined {
    const user = this.users.find((u) => u.username === username);
    if (user) {
      this.currentUser = user;
      return user;
    }
    return undefined;
  }

  logout() {
    this.authMetadataBaseline=null;this.authMetadataVersionsUnavailable=false;
    this.statisticsSession++;
    this.statisticsCoverage.clear();
    this.loadedMonths.clear();
    this.resetModuleData();this.moduleIdentity="";
    this.currentUser = null;
  }

  async changePassword(userId: string, newPass: string) {
    return this.updateUserPassword(userId, newPass);
  }

  async resetPassword(userId: string) {
    const u = this.users.find((u) => u.id === userId);
    if (!u) throw new Error("User not found");
    if (u.authUserId && !isDeveloperSandboxActive()) {
      throw new Error("此帳號已啟用安全登入，請由使用者登入後自行修改密碼");
    }
    const temporaryPassword = getDefaultPasswordForRole(u.role);

    const { error } = await supabase
      .from("users")
      .update({ password: temporaryPassword, must_change_password: true })
      .eq("id", userId);
    if (error) throw error;

    u.password = temporaryPassword;
    u.mustChangePassword = true;
    this.notifyListeners();
    return temporaryPassword;
  }

  async updateUserPassword(userId: string, newPass: string) {
    const u = this.users.find((u) => u.id === userId);
    if (!u) throw new Error("User not found");
    assertPasswordMigrationReadyForRole(newPass, u.role);

    if (isDeveloperSandboxActive()) {
      if (this.currentUser?.id !== userId) {
        throw new Error("只能修改目前登入帳號的個人密碼");
      }
      await saveSandboxPersonalPassword(u, newPass);
      syncSandboxPersonalPassword(userId, newPass);
      u.password = newPass;
      u.mustChangePassword = false;
      if (this.currentUser) {
        this.currentUser.password = newPass;
        this.currentUser.mustChangePassword = false;
      }
      this.notifyListeners();
      return;
    }

    if (u.authUserId && !isDeveloperSandboxActive()) {
      const { data: authData } = await supabase.auth.getUser();
      if (authData.user?.id !== u.authUserId) {
        throw new Error("安全登入已失效，請重新登入後再修改密碼");
      }
      const authPassword = await passwordForSupabaseAuth(newPass, u.role);
      const { error: authError } = await supabase.auth.updateUser({
        password: authPassword,
      });
      if (authError) throw authError;
    }

    const { error } = await supabase
      .from("users")
      .update({ password: newPass, must_change_password: false })
      .eq("id", userId);
    if (error) throw error;

    u.password = newPass;
    u.mustChangePassword = false;
    this.notifyListeners();
  }

  // Users
  getUsers() {
    const orderMap = new Map(
      (this.settings.userDisplayOrder || []).map((id, index) => [id, index])
    );

    // Sort users: 
    // 1. Regular users by display order (ordered first, then new users at 9999)
    // 2. RADIOGRAPHER_ASSISTANT always at the very bottom
    return [...this.users].sort((a, b) => {
      const isAssistantA = a.role === "RADIOGRAPHER_ASSISTANT";
      const isAssistantB = b.role === "RADIOGRAPHER_ASSISTANT";

      // Assistants always go last
      if (isAssistantA && !isAssistantB) return 1;
      if (!isAssistantA && isAssistantB) return -1;

      const orderA = orderMap.has(a.id) ? orderMap.get(a.id)! : 9999;
      const orderB = orderMap.has(b.id) ? orderMap.get(b.id)! : 9999;
      return orderA - orderB;
    });
  }

  async updateUserDisplayOrder(newOrder: string[]) {
    this.settings.userDisplayOrder = newOrder;
    await this.saveSettings();
  }

  async addUser(user: User) {
    const userToSave = {
      ...user,
      permissions:
        user.permissions !== undefined
          ? user.permissions
          : getPermissionsByRole(user.role),
    };
    // 轉換為 DB 格式
    const dbUser: any = { ...userToSave };
    this.mapToDbFields(dbUser);

    const { error } = await supabase.from("users").insert(dbUser);
    if (error) {
      console.error("Failed to add user to Supabase:", error);
      throw error;
    }

    this.users.push(userToSave);
    this.notifyListeners();
  }

  private mapToDbFields(obj: any) {
    const mapping: Record<string, string> = {
      isRadiographer: "is_radiographer",
      isPartTime: "is_part_time",
      isHealthMgmt: "is_health_mgmt",
      preLeavePriority: "pre_leave_priority",
      rejectionReason: "rejection_reason",
      authUserId: "auth_user_id",
      healthMgmtLocation: "health_mgmt_location",
      isActive: "is_active",
      resignationDate: "resignation_date",
      groupIndex: "group_index",
      groupId: "group_id",
      mustChangePassword: "must_change_password",
      avatarUrl: "avatar_url",
      personalCycles: "personal_cycles",
      primaryStation: "primary_station",
      learningCapabilities: "learning_capabilities",
      learningSchedules: "learning_schedules",
      unlockedSkills: "unlocked_skills",
      learningSkills: "learning_skills",
      excludedCapabilities: "excluded_capabilities",
      specialRoles: "special_roles",
      learningStation: "learning_station",
      learningTeacherId: "learning_teacher_id",
      groupHistory: "group_history",
      userId: "user_id",
      targetUserId: "target_user_id",
      returnDate: "return_date",
      approverId: "approver_id",
      processedAt: "processed_at",
      roleToSwap: "role_to_swap",
      targetRoleToSwap: "target_role_to_swap",
      targetApproval: "target_approval",
      permissions: "permissions",
      workTime: "work_time",
      displayOrder: "display_order",
      monthlyTargetShifts: "monthly_target_shifts",
      excludedDays: "excluded_days",
      excludedAutoScheduleLocations: "excluded_auto_schedule_locations",
      fixedShifts: "fixed_shifts",
      weekdaySettings: "weekday_settings",
      explanationTaskType: "explanation_task_type",
      isAutoGenerated: "is_auto_generated",
      isRoleAutoGenerated: "is_role_auto_generated",
      doctorId: "doctor_id",
      startDate: "start_date",
      endDate: "end_date",
      startTime: "start_time",
      endTime: "end_time",
      hireDate: "hire_date",
      terminationDate: "termination_date",
      radiographerName: "radiographer_name",
      mrLargeMale: "mr_large_male",
      mrLargeFemale: "mr_large_female",
      mrMedium: "mr_medium",
      mrSmall: "mr_small",
      mrPostProcessing: "mr_post_processing",
      usA: "us_a",
      usBreast: "us_breast",
      usHeart: "us_heart",
      usThy: "us_thy",
      usCCA: "us_cca",
      usNeck: "us_neck",
      usPelvisFemale: "us_pelvis_female",
      usPelvisMale: "us_pelvis_male",
      ctaPostProcessing: "cta_post_processing",
      reportTyping: "report_entry",
      proofreader: "image_proofing",
      tsmcReport: "tsmc_report"
};
    Object.keys(mapping).forEach((key) => {
      if (key in obj && key !== mapping[key]) {
        let val = obj[key];
        if (val === "" && (key.includes("Date") || key.includes("Time"))) {
          val = null;
        }
        obj[mapping[key]] = val;
        delete obj[key];
      }
    });
  }

  private mapFromDbFields(obj: any) {
    const mapping: Record<string, string> = {
      is_radiographer: "isRadiographer",
      is_part_time: "isPartTime",
      is_health_mgmt: "isHealthMgmt",
      pre_leave_priority: "preLeavePriority",
      rejection_reason: "rejectionReason",
      auth_user_id: "authUserId",
      health_mgmt_location: "healthMgmtLocation",
      is_active: "isActive",
      resignation_date: "resignationDate",
      group_index: "groupIndex",
      group_id: "groupId",
      must_change_password: "mustChangePassword",
      avatar_url: "avatarUrl",
      personal_cycles: "personalCycles",
      primary_station: "primaryStation",
      learning_capabilities: "learningCapabilities",
      learning_schedules: "learningSchedules",
      unlocked_skills: "unlockedSkills",
      learning_skills: "learningSkills",
      excluded_capabilities: "excludedCapabilities",
      special_roles: "specialRoles",
      learning_station: "learningStation",
      learning_teacher_id: "learningTeacherId",
      group_history: "groupHistory",
      target_user_id: "targetUserId",
      return_date: "returnDate",
      approver_id: "approverId",
      processed_at: "processedAt",
      role_to_swap: "roleToSwap",
      target_role_to_swap: "targetRoleToSwap",
      target_approval: "targetApproval",
      permissions: "permissions",
      user_id: "userId",
      work_time: "workTime",
      display_order: "displayOrder",
      monthly_target_shifts: "monthlyTargetShifts",
      excluded_days: "excludedDays",
      excluded_auto_schedule_locations: "excludedAutoScheduleLocations",
      fixed_shifts: "fixedShifts",
      weekday_settings: "weekdaySettings",
      explanation_task_type: "explanationTaskType",
      is_auto_generated: "isAutoGenerated",
      doctor_id: "doctorId",
      start_date: "startDate",
      end_date: "endDate",
      start_time: "startTime",
      end_time: "endTime",
      hire_date: "hireDate",
      termination_date: "terminationDate",
      radiographer_name: "radiographerName",
      companion_count: "companionCount",
      is_online: "isOnline",
      medical_record_number: "medicalRecordNumber",
      registered_by: "registeredBy",
      mr_large_male: "mrLargeMale",
      mr_large_female: "mrLargeFemale",
      mr_medium: "mrMedium",
      mr_small: "mrSmall",
      mr_post_processing: "mrPostProcessing",
      us_a: "usA",
      us_breast: "usBreast",
      us_heart: "usHeart",
      us_thy: "usThy",
      us_cca: "usCCA",
      us_neck: "usNeck",
      us_pelvis_female: "usPelvisFemale",
      us_pelvis_male: "usPelvisMale",
      us_fibrosis: "usFibrosis",
      cta_post_processing: "ctaPostProcessing",
      report_entry: "reportTyping",
      image_proofing: "proofreader",
      tsmc_report: "tsmcReport"
};
    Object.keys(mapping).forEach((key) => {
      if (key in obj && key !== mapping[key]) {
        obj[mapping[key]] = obj[key];
        delete obj[key];
      }
    });

    if (typeof obj.startTime === "string" && obj.startTime.length >= 8) {
      obj.startTime = obj.startTime.slice(0, 5);
    }
    if (typeof obj.endTime === "string" && obj.endTime.length >= 8) {
      obj.endTime = obj.endTime.slice(0, 5);
    }
  }

  async updateUser(id: string, updates: Partial<User>) {
    const existingUser = this.users.find((u) => u.id === id);
    if (!existingUser) throw new Error("User not found");

    const nextRole = updates.role ?? existingUser.role;
    const touchesAccess = updates.role !== undefined || updates.permissions !== undefined;
    const transition = getPasswordTransitionForAccessUpdate(
      updates.password ?? existingUser.password,
      nextRole,
      touchesAccess,
    );
    const temporaryPassword = transition.temporaryPassword;
    const normalizedUpdates: Partial<User> = { ...updates, ...transition.updates };

    const dbUpdates: any = { ...normalizedUpdates };
    this.mapToDbFields(dbUpdates);

    const { error } = await supabase
      .from("users")
      .update(dbUpdates)
      .eq("id", id);
    if (error) {
      console.error("Failed to update user in Supabase:", error);
      throw error;
    }

    this.users = this.users.map((u) =>
      u.id === id ? { ...u, ...normalizedUpdates } : u,
    );
    if(this.currentUser?.id===id){
      const result=this.applyAccessRefresh(this.users.find(u=>u.id===id));
      if(result==='reauthenticate')this.recoveryStatus={...this.recoveryStatus,error:'安全登入已變更，請重新登入後繼續',blocked:false};
    }
    this.notifyListeners();
    return { temporaryPassword };
  }

  async deleteUser(id: string) {
    // Soft delete: set isActive to false instead of removing the record
    const user = this.users.find((u) => u.id === id);
    if (user) {
      user.isActive = false;
      // Sync to DB
      const { error } = await supabase
        .from("users")
        .update({ is_active: false })
        .eq("id", id);

      if (error) {
        console.error("Failed to soft delete user in Supabase:", error);
        throw error;
      }

      // [User Request] Cascade delete: Remove all shifts associated with this user
      try {
        const { error: shiftDelError } = await supabase
          .from("shifts")
          .delete()
          .eq("user_id", id);

        if (shiftDelError) {
          console.error(
            "Failed to delete user shifts in Supabase:",
            shiftDelError,
          );
        } else {
          // Remove from local state
          this.shifts = this.shifts.filter((s) => s.userId !== id);
        }
      } catch (e) {
        console.error("Cascade delete shifts exception:", e);
      }

      this.notifyListeners();
    }
  }

  // --- Health Mgmt Staff Operations ---

  getHealthMgmtStaff() {
    return [...this.healthMgmtStaff];
  }

  async addHealthMgmtStaff(staff: HealthMgmtStaff) {
    const { error } = await supabase.from("health_mgmt_staff").insert({
      id: staff.id,
      name: staff.name,
      alias: staff.alias,
      is_active: staff.isActive,
      role: staff.role || "VIEWER",
      location: staff.location,
      display_order: staff.displayOrder,
      designation: staff.designation,
      hire_date: staff.hireDate === "" ? null : staff.hireDate,
      termination_date: staff.terminationDate === "" ? null : staff.terminationDate,
    });
    if (error) {
      console.error("Failed to add health mgmt staff to Supabase:", error);
      throw error;
    }

    this.healthMgmtStaff = [...this.healthMgmtStaff, staff];
    this.notifyListeners();
  }

  async updateHealthMgmtStaff(id: string, updates: Partial<HealthMgmtStaff>) {
    this.healthMgmtStaff = this.healthMgmtStaff.map((s) =>
      s.id === id ? { ...s, ...updates } : s,
    );

    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.alias !== undefined) dbUpdates.alias = updates.alias;
    if (updates.isActive !== undefined) dbUpdates.is_active = updates.isActive;
    if (updates.role !== undefined) dbUpdates.role = updates.role;
    if (updates.location !== undefined) dbUpdates.location = updates.location;
    if (updates.displayOrder !== undefined)
      dbUpdates.display_order = updates.displayOrder;
    if (updates.designation !== undefined)
      dbUpdates.designation = updates.designation;
    if (updates.hireDate !== undefined) dbUpdates.hire_date = updates.hireDate === "" ? null : updates.hireDate;
    if (updates.terminationDate !== undefined)
      dbUpdates.termination_date = updates.terminationDate === "" ? null : updates.terminationDate;

    if (Object.keys(dbUpdates).length > 0) {
      const { error } = await supabase
        .from("health_mgmt_staff")
        .update(dbUpdates)
        .eq("id", id);
      if (error) {
        console.error("Failed to update health mgmt staff in Supabase:", error);
        throw error;
      }
    }
    this.notifyListeners();
  }

  async deleteHealthMgmtStaff(id: string) {
    // Soft delete for HM staff too
    const staff = this.healthMgmtStaff.find((s) => s.id === id);
    if (staff) {
      staff.isActive = false;
      const { error } = await supabase
        .from("health_mgmt_staff")
        .update({ is_active: false })
        .eq("id", id);

      if (error) {
        console.error(
          "Failed to soft delete health mgmt staff in Supabase:",
          error,
        );
        throw error;
      }
      this.notifyListeners();
    }
  }

  // --- Anesthesia Staff Management ---
  getAnesthesiaStaff() {
    return [...this.anesthesiaStaff];
  }

  async addAnesthesiaStaff(staff: AnesthesiaStaff) {
    console.log("[Store] Adding anesthesia staff:", staff);
    const { error } = await supabase.from("anesthesia_staff").insert({
      id: staff.id,
      name: staff.name,
      alias: staff.alias,
      is_active: staff.isActive,
      locations: staff.locations || [],
      role: staff.role || "VIEWER",
      display_order: staff.displayOrder,
    });
    if (error) {
      console.error("[Store] addAnesthesiaStaff Supabase error:", error);
      throw error;
    }
    console.log("[Store] addAnesthesiaStaff success");
    this.anesthesiaStaff.push(staff);
    this.notifyListeners();
  }

  async updateAnesthesiaStaff(id: string, updates: Partial<AnesthesiaStaff>) {
    console.log("[Store] Updating anesthesia staff:", id, updates);
    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.alias !== undefined) dbUpdates.alias = updates.alias;
    if (updates.isActive !== undefined) dbUpdates.is_active = updates.isActive;
    if (updates.locations !== undefined)
      dbUpdates.locations = updates.locations;
    if (updates.role !== undefined) dbUpdates.role = updates.role;
    if (updates.displayOrder !== undefined)
      dbUpdates.display_order = updates.displayOrder;

    const { error } = await supabase
      .from("anesthesia_staff")
      .update(dbUpdates)
      .eq("id", id);
    if (error) {
      console.error("[Store] updateAnesthesiaStaff Supabase error:", error);
      throw error;
    }
    console.log("[Store] updateAnesthesiaStaff success");

    const index = this.anesthesiaStaff.findIndex((s) => s.id === id);
    if (index !== -1) {
      this.anesthesiaStaff[index] = {
        ...this.anesthesiaStaff[index],
        ...updates,
      };
      this.notifyListeners();
    }
  }

  async deleteAnesthesiaStaff(id: string) {
    // Soft delete
    const staff = this.anesthesiaStaff.find((s) => s.id === id);
    if (staff) {
      staff.isActive = false;
      const { error } = await supabase
        .from("anesthesia_staff")
        .update({ is_active: false })
        .eq("id", id);

      if (error) {
        console.error(
          "Failed to soft delete anesthesia staff in Supabase:",
          error,
        );
        throw error;
      }
      this.notifyListeners();
    }
  }

  // --- Anesthesia Shifts ---
  getAnesthesiaShifts() {
    return [...this.anesthesiaShifts];
  }

  async assignAnesthesiaShift(
    userId: string,
    date: string,
    station: string,
    location?: string,
    task?: string,
    workTime?: string,
    note?: string,
  ) {
    let shift = this.anesthesiaShifts.find(
      (s) => s.userId === userId && s.date === date,
    );
    const id = shift ? shift.id : generateUUID();

    if (station === "") {
      // Delete if station is empty
      if (shift) {
        const { error } = await supabase
          .from("anesthesia_shifts")
          .delete()
          .eq("id", id);
        if (error) throw error;
        this.anesthesiaShifts = this.anesthesiaShifts.filter(
          (s) => s.id !== id,
        );
      }
    } else {
      const dbData = {
        id,
        user_id: userId,
        date,
        station,
        location,
        task,
        work_time: workTime,
        note,
      };

      const { error } = await supabase.from("anesthesia_shifts").upsert(dbData);
      if (error) throw error;

      if (shift) {
        Object.assign(shift, { station, location, task, workTime, note });
      } else {
        this.anesthesiaShifts.push({
          id,
          userId,
          date,
          station,
          location,
          task,
          workTime,
          note,
        });
      }
    }

    // 記錄操作日誌
    const user = this.users.find((u) => u.id === userId);
    this.logOperation(station === "" ? "clear" : "assign", "anesthesia", {
      date,
      personId: userId,
      personName: user?.name || userId,
      station,
      location,
      task,
      oldValue: shift?.station,
      newValue: station,
    });

    this.notifyListeners();
  }

  // -------------------------------------------------------------------------------- //
  // Shifts
  getShifts(startDate: string, endDate: string) {
    if (!startDate && !endDate) return [...this.shifts];
    return this.shifts.filter((s) => s.date >= startDate && s.date <= endDate);
  }

  getShift(userId: string, date: string): Shift | undefined {
    return this.shifts.find((s) => s.userId === userId && s.date === date);
  }

  private pendingShiftWrites=new Set<string>();
  private shiftMutationSequences=new Map<string,number>();
  private deletedShiftIds=new Set<string>();
  private captureShiftMutations(changes:ShiftChange[]){return new Map(changes.map(c=>[shiftKey(c),this.shiftMutationSequences.get(shiftKey(c))||0]));}
  private publishCommittedShifts(changes:ShiftChange[],data:any,seen:Map<string,number>){
    const decoded:Shift[]=data.rows.map(decodeShift);
    const eligible=changes.filter(c=>{
      const key=shiftKey(c),saved=decoded.find(s=>shiftKey(s)===key),now=this.getShift(c.userId,c.date);
      if(saved&&this.deletedShiftIds.has(saved.id))return false;
      return (this.shiftMutationSequences.get(key)||0)===seen.get(key)||!!saved&&now?.revision===saved.revision;
    });
    this.shifts=mergeCommittedShifts(this.shifts,eligible,decoded,data.deleted);
    eligible.forEach(c=>{const key=shiftKey(c);this.shiftMutationSequences.set(key,(this.shiftMutationSequences.get(key)||0)+1);});
  }
  private async commitShiftChanges(changes:ShiftChange[],attempts:Shift[]=[]){
    const identity=dataUserKey(this.currentUser),epoch=this.pageReadEpoch;
    const seen=this.captureShiftMutations(changes);
    const keys=changes.map(change=>identity+shiftKey(change));
    if(keys.some(key=>this.pendingShiftWrites.has(key)))return {error:new Error('這筆班表正在儲存，請稍候。')};
    keys.forEach(key=>this.pendingShiftWrites.add(key));
    try{
      const {data,error}=await supabase.rpc('save_radiographer_shift_changes',{p_changes:changes});
      if(error)throw error;
      if(!validateShiftReceipt(changes,data))throw new Error('未取得完整儲存確認，請重新核對班表。');
      if(identity!==dataUserKey(this.currentUser)||epoch!==this.pageReadEpoch)throw new Error('畫面或登入已變更，已停止套用舊回應，請重新讀取。');
      this.publishCommittedShifts(changes,data,seen);
      this.notifyListeners();return {error:null};
    }catch(error){const failure=shiftWriteError(error,attempts);const person=this.users.find(u=>u.id===(failure as any).userId);if(person)failure.message=person.name+'\n'+failure.message;return {error:failure};}
    finally{keys.forEach(key=>this.pendingShiftWrites.delete(key));}
  }
  async upsertShift(shift:Shift){
    if(['休假','OFF','SYSTEM_OFF'].includes(shift.station))shift={...shift,specialRoles:[],workTime:undefined,supportLocation:undefined};
    const validation=validateRadiographerShiftBatch([shift]);if(validation)return {error:new Error(validation)};
    const oldShift=this.getShift(shift.userId,shift.date);
    let change:ShiftChange;try{change=shiftWriteChange(shift,oldShift);}catch(error){return {error:shiftWriteError(error)};}
    const result=await this.commitShiftChanges([change],[shift]);if(result.error)return result;
    // 記錄操作日誌
    const user = this.users.find((u) => u.id === shift.userId);

    // 記錄崗位變化
    if (oldShift?.station !== shift.station) {
      this.logOperation("assign", "radiographer", {
        date: shift.date,
        personId: shift.userId,
        personName: user?.name || shift.userId,
        station: shift.station,
        oldValue: oldShift?.station,
        newValue: shift.station,
      });
    }

    // 記錄特殊任務變化
    const oldRoles = oldShift?.specialRoles || [];
    const newRoles = shift.specialRoles || [];
    const addedRoles = newRoles.filter((r) => !oldRoles.includes(r));
    const removedRoles = oldRoles.filter((r) => !newRoles.includes(r));

    if (addedRoles.length > 0 || removedRoles.length > 0) {
      this.logOperation("任務調整", "radiographer", {
        date: shift.date,
        personId: shift.userId,
        personName: user?.name || shift.userId,
        operation: "任務調整",
        addedTasks: addedRoles.join(", "),
        removedTasks: removedRoles.join(", "),
        currentTasks: newRoles.join(", "),
        note: `任務調整：${addedRoles.length > 0 ? `新增 ${addedRoles.join(", ")}` : ""}${addedRoles.length > 0 && removedRoles.length > 0 ? "，" : ""}${removedRoles.length > 0 ? `移除 ${removedRoles.join(", ")}` : ""}`,
      });
    }

    if ((oldShift?.workTime || "") !== (shift.workTime || "")) {
      this.logOperation("update", "radiographer", {
        date: shift.date,
        personId: shift.userId,
        personName: user?.name || shift.userId,
        oldValue: oldShift?.workTime || "未設定",
        newValue: shift.workTime || "已清除",
        note: shift.workTime
          ? `設定上班時間 ${shift.workTime}`
          : "清除上班時間",
      });
    }

    return { error: null };
  }

  async deleteShift(userId:string,date:string){
    const existing=this.getShift(userId,date);
    if(!existing?.revision)throw new Error('缺少班表版本，請重新讀取後再刪除。');
    const result=await this.commitShiftChanges([{userId,date,expected_revision:existing.revision,delete:true}]);
    if(result.error)throw result.error;
    this.logOperation('delete','radiographer',{date,personId:userId,note:'刪除放射師排班'});
  }

  // --- Health Mgmt Shift Operations ---

  getHealthMgmtShifts(startDate?: string, endDate?: string) {
    if (!startDate && !endDate) return [...this.healthMgmtShifts];
    return this.healthMgmtShifts.filter(
      (s) => s.date >= (startDate || "") && s.date <= (endDate || "9999"),
    );
  }

  private departmentPending=new Set<string>();
  private departmentDeleted={health_mgmt:new Set<string>(),physician:new Set<string>()};
  private async commitDepartment(module:DepartmentModule,groups:DepartmentGroup[],scope?:{from:string;to:string;expected_rows:{id:string;revision:string}[]}){
    const identity=dataUserKey(this.currentUser),epoch=this.pageReadEpoch;
    const keys=groups.map(g=>identity+module+departmentKey(g.personId,g.date));
    if(keys.some(k=>this.departmentPending.has(k)))throw new Error('這筆班表正在儲存，請稍候。');
    keys.forEach(k=>this.departmentPending.add(k));
    try{
      const {data,error}=await supabase.rpc('save_department_shift_changes',{p_module:module,p_groups:groups,p_scope:scope||null});
      if(error)throw error;
      if(!validateDepartmentReceipt(module,groups,data))throw new Error('未取得完整儲存確認，請重新核對班表。');
      if(identity!==dataUserKey(this.currentUser)||epoch!==this.pageReadEpoch)throw new Error('登入或畫面已變更，請重新讀取確認儲存結果。');
      if(module==='health_mgmt')this.healthMgmtShifts=mergeDepartmentReceipt(module,this.healthMgmtShifts,groups,data.groups,this.departmentDeleted[module]) as HealthMgmtShift[];
      else this.doctorShifts=mergeDepartmentReceipt(module,this.doctorShifts,groups,data.groups,this.departmentDeleted[module]) as DoctorShift[];
      for(const change of data.cloud_changes){
        const before=change.before;if(!before)continue;
        const index=this.cloudScheduleEntries.findIndex(entry=>entry.id===before.id);if(index<0)continue;
        const current=this.cloudScheduleEntries[index];
        if(JSON.stringify(current.assistantIds||[])!==JSON.stringify(before.assistant_ids||[])||(current.proofreaderUserId||null)!==(before.proofreader_user_id||null))continue;
        if(!change.after)this.cloudScheduleEntries.splice(index,1);
        else this.cloudScheduleEntries[index]={...current,assistantIds:change.after.assistant_ids||[],proofreaderUserId:change.after.proofreader_user_id||undefined};
      }
      this.notifyListeners();
    }catch(error){throw departmentWriteError(error);}
    finally{keys.forEach(k=>this.departmentPending.delete(k));}
  }
  async saveHealthMgmtShifts(shifts:HealthMgmtShift[],reviewed:HealthMgmtShift[]=this.getHealthMgmtShifts()){
    const groups=shifts.map(shift=>{
      const before=reviewed.filter(s=>s.userId===shift.userId&&s.date===shift.date);
      const existing=before.find(s=>s.id===shift.id)||before[0];
      const clear=!shift.station?.trim()&&!shift.task&&!shift.location;
      return departmentGroup('health_mgmt',shift.userId,shift.date,before,clear?before.map(s=>({id:s.id,delete:true})):[{id:existing?.id,patch:hmShiftPatch(shift)}]);
    });
    await this.commitDepartment('health_mgmt',groups);
  }
  async upsertHealthMgmtShift(shift:HealthMgmtShift,reviewed?:HealthMgmtShift[]){
    const baseline=reviewed||this.getHealthMgmtShifts().filter(s=>s.userId===shift.userId&&s.date===shift.date).map(s=>({...s,revision:shift.revision}));
    await this.saveHealthMgmtShifts([shift],baseline);
    this.logOperation(shift.station||shift.task||shift.location?'assign':'clear','health_mgmt',{date:shift.date,personId:shift.userId,personName:this.healthMgmtStaff.find(s=>s.id===shift.userId)?.name||shift.userId,station:shift.station,location:shift.location,task:shift.task});
  }
  async deleteHealthMgmtShift(userId:string,date:string,reviewed:HealthMgmtShift[]=this.getHealthMgmtShifts()){
    const before=reviewed.filter(s=>s.userId===userId&&s.date===date);
    await this.commitDepartment('health_mgmt',[departmentGroup('health_mgmt',userId,date,before,before.map(s=>({id:s.id,delete:true})))]);
    if(before.length)this.logOperation('clear','health_mgmt',{date,personId:userId,personName:this.healthMgmtStaff.find(s=>s.id===userId)?.name||userId,oldValue:before.map(s=>s.station).join('、'),location:before[0].location,note:'清除當日班表'});
  }

  // Leaves
  getLeaves() {
    return this.leaves;
  }

  async addLeave(leave: LeaveRequest) {
    const { error } = await supabase.from("leaves").insert(leave);
    if (error) {
      console.error("Failed to insert leave:", error);
      throw error;
    }
    this.leaves.push(leave);
    this.notifyListeners();
  }

  async deleteLeave(id: string) {
    this.leaves = this.leaves.filter((l) => l.id !== id);
    const { error } = await supabase.from("leaves").delete().eq("id", id);
    if (error) {
      console.error("Failed to delete leave:", error);
    }
    this.notifyListeners();
  }

  async updateLeaveTargetApproval(
    id: string,
    approvalStatus: "AGREED" | "REJECTED",
  ) {
    const leaveIndex = this.leaves.findIndex((l) => l.id === id);
    if (leaveIndex === -1) return;

    const leave = this.leaves[leaveIndex];
    const newStatus =
      approvalStatus === "REJECTED" ? LeaveStatus.REJECTED : leave.status;

    const updates = { targetApproval: approvalStatus, status: newStatus };

    const { data, error } = await supabase
      .from("leaves")
      .update(updates)
      .eq("id", id)
      .eq("status", LeaveStatus.PENDING)
      .eq("targetApproval", "PENDING")
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("此申請已回覆或處理，請重新整理後確認。");

    this.leaves[leaveIndex] = { ...leave, ...updates };
    this.notifyListeners();
  }

  async updatePreLeavePriority(id: string, priority: number | null) {
    const actor = this.currentUser;
    if (!actor || ![UserRole.SUPERVISOR, UserRole.SYSTEM_ADMIN].includes(actor.role)) throw new Error("只有放射師主管或系統管理員可設定優先休順序");
    const leave = this.leaves.find(l => l.id === id);
    const user = leave && this.users.find(u => u.id === leave.userId);
    validatePreLeavePriority(leave, user, priority, this.leaves);
    const { data, error } = await supabase.from("leaves").update({ pre_leave_priority: priority }).eq("id", id).select("id").maybeSingle();
    if (error) throw new Error(error.code === "23505" ? "同一天已有相同順位，請先清除原順位再調整" : error.code === "42703" || error.code === "PGRST204" ? "優先休順序尚未完成資料庫 SQL 更新" : error.message);
    if (!data) throw new Error("未能儲存，請確認登入與修改權限");
    this.leaves = this.leaves.map(l => l.id === id ? { ...l, preLeavePriority: priority } : l);
    this.notifyListeners();
  }

  async updateLeaveStatus(id:string,status:LeaveStatus,approverId:string,reviewed?:{revision?:string;shifts:Pick<Shift,'userId'|'date'|'revision'>[]},rejectionReason?:string){
    const reason=status===LeaveStatus.REJECTED?normalizeLeaveRejectionReason(rejectionReason):undefined;
    if(status===LeaveStatus.REJECTED&&(!this.currentUser||![UserRole.SUPERVISOR,UserRole.SYSTEM_ADMIN].includes(this.currentUser.role)||approverId!==this.currentUser.id))throw new Error('只有放射師主管或系統管理員可駁回申請。');
    const leave=this.leaves.find(l=>l.id===id);
    if(!leave?.revision)throw new Error('缺少申請版本，請重新讀取後再核准。');
    if(reviewed&&reviewed.revision!==leave.revision)throw new Error('申請已被其他人更新，未覆寫，請重新讀取後確認。');
    const identity=dataUserKey(this.currentUser),epoch=this.pageReadEpoch;
    if(status===LeaveStatus.APPROVED){
      const changes=leaveShiftVersions(leave,reviewed?.shifts||this.shifts),seen=this.captureShiftMutations(changes);
      const {data,error}=await supabase.rpc('approve_radiographer_leave_atomic',{p_leave_id:id,p_expected_revision:leave.revision,p_expected_shifts:changes});
      if(error)throw shiftWriteError(error);
      if(data?.leave?.id!==id||data.leave.status!==LeaveStatus.APPROVED||!data.leave.revision||!validateShiftReceipt(changes,data))throw new Error('未取得完整核准確認，請重新核對。');
      if(identity!==dataUserKey(this.currentUser)||epoch!==this.pageReadEpoch)throw new Error('登入或畫面已變更，請重新讀取核准結果。');
      this.publishCommittedShifts(changes,data,seen);
      const mapped={...data.leave};this.mapFromDbFields(mapped);
      this.leaves=this.leaves.map(l=>l.id===id&&(l.revision===leave.revision||l.revision===mapped.revision)?mapped:l);
      this.logOperation('update','radiographer',{leaveId:id,operation:'請假整筆核准',leaveType:leave.type,startDate:leave.startDate,endDate:leave.endDate,note:'班表與申請狀態已於同一筆交易儲存'});
    }else{
      const {data,error}=await supabase.from('leaves').update({status,approverId,processedAt:new Date().toISOString(),...(status===LeaveStatus.REJECTED?{rejection_reason:reason}:{})}).eq('id',id).eq('revision',leave.revision).eq('status',LeaveStatus.PENDING).select().single();
      if(error||!data)throw shiftWriteError(error?.code==='PGRST116'?{code:'40001',message:'申請已被處理或變更，未覆寫，請重新讀取。'}:error||{code:'40001',message:'申請已被處理，請重新讀取。'});
      if(status===LeaveStatus.REJECTED&&(data.status!==status||data.rejection_reason!==reason||data.approverId!==approverId||!data.revision))throw new Error('未取得完整駁回確認，請重新核對處理結果。');
      if(identity!==dataUserKey(this.currentUser)||epoch!==this.pageReadEpoch)throw new Error('登入或畫面已變更，請重新讀取處理結果。');
      const mapped={...data};this.mapFromDbFields(mapped);this.leaves=this.leaves.map(l=>l.id===id&&(l.revision===leave.revision||l.revision===mapped.revision)?mapped:l);
    }
    this.notifyListeners();
  }

  // Settings: Stations
  getStations(): string[] {
    return this.settings.stations;
  }

  getHealthMgmtStations(location?: string): string[] {
    const byLoc = this.settings.healthMgmtStationsByLocation;
    if (location && byLoc && byLoc[location]) {
      return orderHMStations(byLoc[location]);
    }
    // Fallback or aggregate
    if (byLoc) {
      const all = Object.values(byLoc).flat();
      if (all.length > 0) return [...new Set(all)];
    }
    return (
      this.settings.healthMgmtStations || [
        "H",
        "G",
        "櫃1",
        "櫃2",
        "櫃3",
        "櫃助",
        "營1",
        "營2",
        "行政班",
      ]
    );
  }

  async updateHealthMgmtStations(stations: string[], location?: string) {
    if (location) {
      if (!this.settings.healthMgmtStationsByLocation)
        this.settings.healthMgmtStationsByLocation = {};
      this.settings.healthMgmtStationsByLocation[location] = stations;
    } else {
      this.settings.healthMgmtStations = stations;
    }
    await this.saveSettings();
    this.notifyListeners();
  }

  getHealthMgmtTasks(location?: string): string[] {
    const byLoc=this.settings.healthMgmtTasksByLocation;
    if(location&&byLoc?.[location])return withHMRequiredTasks(byLoc[location]);
    const all=byLoc?Object.values(byLoc).flat():[];
    return withHMRequiredTasks(all.length?all:this.settings.healthMgmtTasks||["主控","輔控","晚班","排班","call班"]);
  }

  getHealthMgmtStationTasks(location:string,station:string):string[]{
    return hmStationTasks(location,station,this.settings.healthMgmtTasksByStation?.[location],this.getHealthMgmtTasks(location));
  }
  async updateHealthMgmtStationTasks(location:string,station:string,tasks:string[]){
    const previous=this.settings.healthMgmtTasksByStation;
    const key=hmTaskStationKey(station,location);if(!key||key==='假')throw new Error('請選擇有效崗位');
    const value=[...new Set(tasks.map(task=>task.trim()).filter(Boolean))];
    this.settings.healthMgmtTasksByStation={...previous,[location]:{...previous?.[location],[key]:value}};
    const {error}=await this.saveSettings();
    if(error){this.settings.healthMgmtTasksByStation=previous;this.notifyListeners();throw new Error(`健管崗位任務儲存失敗：${error.message}`);}
    this.notifyListeners();
  }

  async updateHealthMgmtTasks(tasks: string[], location?: string) {
    const previous=this.settings.healthMgmtTasks;
    const previousByLocation=this.settings.healthMgmtTasksByLocation;
    const value=withHMRequiredTasks(tasks);
    if(location)this.settings.healthMgmtTasksByLocation={...previousByLocation,[location]:value};
    else this.settings.healthMgmtTasks=value;
    const {error}=await this.saveSettings();
    if(error){
      this.settings.healthMgmtTasks=previous;
      this.settings.healthMgmtTasksByLocation=previousByLocation;
      this.notifyListeners();
      throw new Error(`健管任務儲存失敗：${error.message}`);
    }
    this.notifyListeners();
  }

  getHealthMgmtTimes(location?: string): string[] {
    const byLoc = this.settings.healthMgmtTimesByLocation;
    if (location && byLoc && byLoc[location]) {
      return byLoc[location];
    }
    if (byLoc) {
      const all = Object.values(byLoc).flat();
      if (all.length > 0) return [...new Set(all)];
    }
    return (
      this.settings.healthMgmtTimes || [
        "07:30-15:30",
        "08:00-16:00",
        "08:30-16:30",
        "09:00-17:00",
        "12:00-20:00",
        "13:30-21:30",
      ]
    );
  }

  async updateHealthMgmtTimes(times: string[], location?: string) {
    if (location) {
      if (!this.settings.healthMgmtTimesByLocation)
        this.settings.healthMgmtTimesByLocation = {};
      this.settings.healthMgmtTimesByLocation[location] = times;
    } else {
      this.settings.healthMgmtTimes = times;
    }
    await this.saveSettings();
    this.notifyListeners();
  }

  getHealthMgmtLeaveTypes(): string[] {
    return (
      this.settings.healthMgmtLeaveTypes || ["V", "婚", "病", "事", "產", "投", "原"]
    );
  }

  async updateHealthMgmtLeaveTypes(types: string[]) {
    this.settings.healthMgmtLeaveTypes = types;
    await this.saveSettings();
    this.notifyListeners();
  }

  getHealthMgmtCycles(): RosterCycle[] {
    const cycles=this.settings.healthMgmtCycles || [];
    return cycles.map(cycle=>inheritHMCycleOrder(cycle,cycles));
  }

  async addHealthMgmtCycle(cycle: RosterCycle) {
    if (!this.settings.healthMgmtCycles) this.settings.healthMgmtCycles = [];
    this.settings.healthMgmtCycles.unshift(cycle);
    await this.saveSettings();
    this.notifyListeners();
  }

  async updateHealthMgmtCycle(id: string, updates: Partial<RosterCycle>) {
    if (!this.settings.healthMgmtCycles) return;
    const previous=this.settings.healthMgmtCycles;
    this.settings.healthMgmtCycles = previous.map((c) => c.id === id ? { ...c, ...updates } : c);
    const {error}=await this.saveSettings();
    if(error){this.settings.healthMgmtCycles=previous;this.notifyListeners();throw new Error(`健管週期儲存失敗：${error.message}`);}
    this.notifyListeners();
  }

  async deleteHealthMgmtCycle(id: string) {
    if (!this.settings.healthMgmtCycles) return;
    this.settings.healthMgmtCycles = this.settings.healthMgmtCycles.filter(
      (c) => c.id !== id,
    );
    await this.saveSettings();
    this.notifyListeners();
  }

  getStationRequirements() {
    return this.settings.stationRequirements || {};
  }

  async addStation(name: string) {
    if (!this.settings.stations.includes(name)) {
      this.settings.stations.push(name);
      this.settings.stationRequirements[name] = [1, 1, 1, 1, 1, 1, 1];
      await this.saveSettings();
    }
  }
  async removeStation(name: string) {
    this.settings.stations = this.settings.stations.filter((s) => s !== name);
    delete this.settings.stationRequirements[name];
    await this.saveSettings();
  }
  async updateStationRequirement(
    name: string,
    dayIndex: number,
    count: number,
  ) {
    if (!this.settings.stationRequirements) {
      this.settings.stationRequirements = {};
    }
    if (!this.settings.stationRequirements[name]) {
      this.settings.stationRequirements[name] = [0, 0, 0, 0, 0, 0, 0];
    }
    this.settings.stationRequirements[name][dayIndex] = count;
    await this.saveSettings();
  }

  // Settings: Display Order
  getStationDisplayOrder(): string[] {
    const currentStations = this.settings.stations.filter(
      (s) => s !== StationDefault.UNASSIGNED,
    );
    const specialRoles = [
      SPECIAL_ROLES.OPENING,
      SPECIAL_ROLES.LATE,
      SPECIAL_ROLES.ASSIST,
      SPECIAL_ROLES.SCHEDULER,
    ];
    const systemRows = [StationDefault.UNASSIGNED, SYSTEM_OFF];
    const allItems = [
      ...new Set([...currentStations, ...specialRoles, ...systemRows]),
    ];
    const savedOrder = this.settings.stationDisplayOrder || [];
    const mergedOrder = [
      ...savedOrder.filter((item) => allItems.includes(item)),
      ...allItems.filter((item) => !savedOrder.includes(item)),
    ];

    // 如果「助理」是新加入且尚未被使用者儲存排序過，自動把它移到「行政」下面
    if (
      !savedOrder.includes(StationDefault.ASSISTANT) &&
      mergedOrder.includes(StationDefault.ASSISTANT)
    ) {
      const adminIdx = mergedOrder.indexOf(StationDefault.ADMIN);
      if (adminIdx !== -1) {
        const assistIdx = mergedOrder.indexOf(StationDefault.ASSISTANT);
        mergedOrder.splice(assistIdx, 1);
        const newAdminIdx = mergedOrder.indexOf(StationDefault.ADMIN);
        mergedOrder.splice(newAdminIdx + 1, 0, StationDefault.ASSISTANT);
      }
    }

    return mergedOrder;
  }

  async updateStationDisplayOrder(newOrder: string[]) {
    this.settings.stationDisplayOrder = newOrder;
    await this.saveSettings();
  }

  // Settings: Cycles
  getCycles() {
    return this.settings.cycles;
  }
  async addCycle(cycle: RosterCycle) {
    this.settings.cycles.push(cycle);
    this.settings.cycles.sort(
      (a, b) =>
        new Date(b.startDate).getTime() - new Date(a.startDate).getTime(),
    );
    await this.saveSettings();
  }
  async deleteCycle(id: string) {
    this.settings.cycles = this.settings.cycles.filter((c) => c.id !== id);
    await this.saveSettings();
  }

  async toggleCycleConfirmation(cycleId: string, isConfirmed: boolean) {
    const cycleIndex = this.settings.cycles.findIndex((c) => c.id === cycleId);
    if (cycleIndex >= 0) {
      this.settings.cycles[cycleIndex].isConfirmed = isConfirmed;
      await this.saveSettings();
    }
  }

  getCycleStartDate() {
    return this.settings.cycleStartDate || "2024-01-01";
  }

  async updateCycleStartDate(date: string) {
    this.settings.cycleStartDate = date;
    await this.saveSettings();
  }

  // Settings: Cycle Anchors (Reset Points)
  getCycleAnchors() {
    return this.settings.cycleAnchors || [];
  }

  async addCycleAnchor(effectiveDate: string, anchorDate: string) {
    if (!this.settings.cycleAnchors) this.settings.cycleAnchors = [];
    // Remove existing anchor for same effectiveDate if exists
    this.settings.cycleAnchors = this.settings.cycleAnchors.filter(
      (a) => a.effectiveDate !== effectiveDate,
    );
    this.settings.cycleAnchors.push({ effectiveDate, anchorDate });
    // Sort by effective date descending (newest first)
    this.settings.cycleAnchors.sort((a, b) =>
      b.effectiveDate.localeCompare(a.effectiveDate),
    );

    const { error } = await this.saveSettings();
    if (error) throw error;
  }

  async removeCycleAnchor(effectiveDate: string) {
    if (!this.settings.cycleAnchors) return;
    this.settings.cycleAnchors = this.settings.cycleAnchors.filter(
      (a) => a.effectiveDate !== effectiveDate,
    );

    const { error } = await this.saveSettings();
    if (error) throw error;
  }

  // Settings: Holidays / Events
  getHolidays() {
    return this.settings.holidays || [];
  }

  async addHoliday(holiday: Holiday) {
    if (!this.settings.holidays) this.settings.holidays = [];
    // Check for exact duplicate (date + name + type) to avoid double-adding
    if (
      !this.settings.holidays.some(
        (h) =>
          h.date === holiday.date &&
          h.name === holiday.name &&
          h.type === holiday.type,
      )
    ) {
      const newHoliday = {
        ...holiday,
        id:
          holiday.id ||
          `h-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      };
      this.settings.holidays.push(newHoliday);
      this.settings.holidays.sort((a, b) => a.date.localeCompare(b.date));
      await this.saveSettings();
    }
  }

  async removeHoliday(id: string) {
    if (this.settings.holidays) {
      // First try removing by ID
      const initialCount = this.settings.holidays.length;
      this.settings.holidays = this.settings.holidays.filter(
        (h) => h.id !== id,
      );

      // Fallback for legacy calls that pass 'date': remove all on that date if ID didn't match anything
      if (this.settings.holidays.length === initialCount) {
        this.settings.holidays = this.settings.holidays.filter(
          (h) => h.date !== id,
        );
      }

      await this.saveSettings();
    }
  }

  async removeHolidaysByDateAndType(date: string, type: DateEventType) {
    if (this.settings.holidays) {
      this.settings.holidays = this.settings.holidays.filter(
        (h) => !(h.date === date && h.type === type),
      );
      await this.saveSettings();
    }
  }

  getEvent(date: string): Holiday | undefined {
    return this.settings.holidays?.find((h) => h.date === date);
  }

  importTaiwanHolidays() {
    // ... (Keep existing holiday list logic)
    const rawHolidays = [
      { date: "2025-10-10", name: "國慶日" },
      { date: "2026-01-01", name: "元旦" },
      { date: "2026-02-16", name: "除夕" },
      { date: "2026-02-17", name: "春節" },
      { date: "2026-02-28", name: "和平紀念日" },
      { date: "2026-04-04", name: "兒童清明" },
      { date: "2026-05-01", name: "勞動節" },
      { date: "2026-06-19", name: "端午節" },
      { date: "2026-09-25", name: "中秋節" },
      { date: "2026-10-10", name: "國慶日" },
    ];

    const today = toLocalISOString(new Date());
    const futureHolidays = rawHolidays.filter((h) => h.date >= today);

    let addedCount = 0;
    if (!this.settings.holidays) this.settings.holidays = [];

    futureHolidays.forEach((h) => {
      if (!this.settings.holidays.some((exist) => exist.date === h.date)) {
        this.settings.holidays.push({
          date: h.date,
          name: h.name,
          type: DateEventType.NATIONAL,
        });
        addedCount++;
      }
    });

    this.settings.holidays.sort((a, b) => a.date.localeCompare(b.date));
    this.saveSettings();
    return addedCount;
  }

  getEffectiveGroupAndIndex(user: User, targetDate: string): { groupId: StaffGroup, groupIndex?: number } {
    if (!user.groupHistory || user.groupHistory.length === 0) {
      return { groupId: user.groupId, groupIndex: user.groupIndex };
    }
    
    // History is presumed to be dates when the group changes.
    // If targetDate is >= a history entry's date, we use that entry's group.
    // So we sort by date ascending.
    const sortedHistory = [...user.groupHistory].sort((a,b) => a.date.localeCompare(b.date));
    let effectiveGroup = user.groupId;
    let effectiveIndex = user.groupIndex;
    
    for (const entry of sortedHistory) {
      if (targetDate >= entry.date) {
        effectiveGroup = entry.groupId;
        effectiveIndex = entry.groupIndex;
      } else {
        break;
      }
    }
    
    return { groupId: effectiveGroup, groupIndex: effectiveIndex };
  }

  // Base Status Logic (Modified to include today check)
  calculateBaseStatus(dateStr: string, groupId: string): string | null {
    // 1. Find the applicable anchor
    // We want the LATEST anchor where effectiveDate <= dateStr
    // Since anchors are sorted descending by effectiveDate, we find the first one that matches.
    const anchors = this.settings.cycleAnchors || [];
    const applicableAnchor = anchors.find((a) => dateStr >= a.effectiveDate);

    let refDateStr = this.settings.cycleStartDate || "2024-01-01";

    // If an anchor is found, use it. The anchor's 'anchorDate' acts as the NEW 'cycleStartDate'.
    // BUT, we must ensure the calculation treats 'anchorDate' as Day 0 (or Day 1) relative to itself.
    // Actually, if we just swap 'referenceDate', the math `target - ref` works perfectly.
    if (applicableAnchor) {
      refDateStr = applicableAnchor.anchorDate;
    }

    const referenceDate = new Date(refDateStr);
    const targetDate = new Date(dateStr);
    const ref = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
    );
    const target = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
    );
    const diffTime = target.getTime() - ref.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return null;
    let offset = 0;
    if (groupId === StaffGroup.GROUP_B) offset = 2;
    if (groupId === StaffGroup.GROUP_C) offset = 4;
    const cycleDay = (diffDays + offset) % 6;
    if (cycleDay >= 4) {
      return SYSTEM_OFF;
    }
    return null;
  }

  getUserStatusOnDate(userId: string, dateStr: string): "WORK" | "OFF" {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return "OFF";

    if (isUserOnEmploymentPause(user, dateStr)) {
      return "OFF";
    }

    // Check Hire Date
    if (user.hireDate && dateStr < user.hireDate) {
      return "OFF";
    }

    // Check Resignation Date
    if (user.isActive === false && user.resignationDate) {
      if (dateStr > user.resignationDate) {
        return "OFF";
      }
    } else if (user.isActive === false && !user.resignationDate) {
      // If resigned but no date... assume effective immediately?
      // Or maybe they are just "Inactive" generally.
      // Logic in Dashboard allows them if they have shifts.
      // But for NEW assignments, they should be OFF.
    }

    const effectiveGroup = !user.isPartTime
      ? this.getEffectiveGroupAndIndex(user, dateStr)
      : undefined;
    const shift = this.shifts.find(
      (s) => s.userId === userId && s.date === dateStr,
    );
    const useGroupDRotation = shouldUseGroupDRotationOverShift(
      dateStr,
      effectiveGroup?.groupId,
      shift,
    );
    // Explicit override: If assigned to OFF, it's OFF.
    if (shift && !useGroupDRotation && shift.station === SYSTEM_OFF) {
      return "OFF";
    }

    // Explicit override: If record exists and NOT OFF, it is WORK.
    // Since we now use "Nuclear Persistence" (Delete-then-Insert), any record here is intentional.
    // So even "Unassigned" means the user was explicitly set to be available/working.
    if (shift && !useGroupDRotation) {
      return "WORK";
    }

    // If no shift record at all: Check underlying status
    const event = this.getEvent(dateStr);
    if (event && event.type === DateEventType.CLOSED) {
      return "OFF";
    }

    // Part-Time users skip Group Cycle logic entirely
    if (effectiveGroup) {
      const { groupId, groupIndex } = effectiveGroup;

      // --- Group D: Sunday off plus a four-week balanced Mon-Sat rotation ---
      if (groupId === StaffGroup.GROUP_D) {
        const d = new Date(dateStr + "T00:00:00");
        // Sunday is always OFF
        if (d.getDay() === 0) {
          return "OFF";
        }

        // Before 2026-11-03 this preserves the original modulo-four result.
        // The balanced cycle starts from day zero on 2026-11-03.
        const refStr = this.settings.cycleStartDate || "2024-01-01";

        // Four-week balanced table: one of four people rests on each
        // non-Sunday day; every person covers all six weekday positions.
        const myIndex = groupIndex ?? 0;
        const restIndex = getGroupDRestIndexForDate(dateStr, refStr);
        const result = restIndex === myIndex ? "OFF" : "WORK";
        return result;
      }

      // --- Groups A/B/C: existing 6-day cycle logic ---
      const baseStatus = this.calculateBaseStatus(dateStr, groupId);
      if (baseStatus === SYSTEM_OFF) {
        return "OFF";
      }
    }

    const approvedLeave = this.leaves.find(
      (l) =>
        l.userId === userId &&
        l.status === LeaveStatus.APPROVED &&
        dateStr >= l.startDate &&
        dateStr <= l.endDate,
    );
    if (approvedLeave) return "OFF";

    return "WORK";
  }

  getUsersOffOnDate(dateStr: string): User[] {
    return this.users.filter(
      (user) => this.getUserStatusOnDate(user.id, dateStr) === "OFF",
    );
  }

  getUsersWorkingOnDate(dateStr: string): User[] {
    return this.users.filter(
      (user) => this.getUserStatusOnDate(user.id, dateStr) === "WORK",
    );
  }

  // Batch Upsert
  async upsertShifts(shiftsToUpsert:Shift[]){
    const validation=validateRadiographerShiftBatch(shiftsToUpsert);if(validation)return {error:new Error(validation)};
    if(!shiftsToUpsert.length)return {error:null};
    let changes:ShiftChange[];
    try{changes=shiftsToUpsert.map(shift=>shiftWriteChange(shift,this.getShift(shift.userId,shift.date)));}catch(error){return {error:shiftWriteError(error)};}
    const result=await this.commitShiftChanges(changes,shiftsToUpsert);
    if(!result.error)this.logOperation('update','radiographer',{operation:'班表批次儲存',affectedCount:shiftsToUpsert.length,note:'整批版本核對成功後儲存'});
    return result;
  }

  // Daily Stats
  getDailyStats(date: string) {
    return this.settings.dailyStats?.[date];
  }

  async updateDailyStats(date: string, stats: Partial<DailyManpowerStats>) {
    if (!this.settings.dailyStats) this.settings.dailyStats = {};

    const existing = this.settings.dailyStats[date] || {
      beitou_clients: 0,
      beitou_health_explanations: 0,
      beitou_cta: 0,
      dazhi_clients: 0,
      dazhi_metabolism_clients: 0,
      dazhi_nutrition_consultations: 0,
      dazhi_health_explanations: 0,
      dazhi_metabolism_explanations: 0,
      beitou_gi: 0,
      beitou_mr: 0,
      beitou_ultrasound_clients: 0,
      dazhi_gi: 0,
      beitou_total: 0,
    };

    this.settings.dailyStats[date] = { ...existing, ...stats };
    await this.saveSettings();
    this.notifyListeners();
  }

  // --- Doctor Management ---

  getDoctors() {
    // Sort by displayOrder (ascending), with undefined values at the end
    return [...this.doctors].sort((a, b) => {
      const orderA = a.displayOrder ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.displayOrder ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    });
  }

  async addDoctor(
    name: string,
    alias?: string,
    capabilities: string[] = [],
    locations: string[] = [],
    excludedDays: number[] = [],
    excludedAutoScheduleLocations: string[] = [],
    isPartTime: boolean = false,
    specialty?: string,
    monthlyTargetShifts?: number,
    weekdaySettings: WeekdaySetting[] = [],
  ): Promise<{ success: boolean; error?: string; id?: string }> {
    const newDoctor: Doctor = {
      id: generateUUID(),
      name,
      alias: alias || name[0],
      capabilities,
      locations,
      excludedDays,
      excludedAutoScheduleLocations,
      specialty,
      isPartTime,
      monthlyTargetShifts,
      fixedShifts: [],
      weekdaySettings,
    };
    this.doctors.push(newDoctor); // Optimistic update
    this.notifyListeners();

    try {
      // Map camelCase to snake_case for DB if needed
      const { error } = await supabase.from("doctors").insert({
        id: newDoctor.id,
        name,
        alias: newDoctor.alias,
        capabilities,
        locations,
        excluded_days: excludedDays,
        excluded_auto_schedule_locations: excludedAutoScheduleLocations,
        specialty: specialty,
        is_part_time: isPartTime,
        monthly_target_shifts: newDoctor.monthlyTargetShifts,
        is_active: true, // New doctors are active
        fixed_shifts: [],
        weekday_settings: weekdaySettings,
        personal_cycles: newDoctor.personalCycles,
      });
      if (error) throw error;
      return { success: true, id: newDoctor.id };
    } catch (error: any) {
      console.error("Failed to add doctor:", error);

      // Critical: Allow offline/mock testing if connection fails
      if (
        error.messsage?.includes("Failed to fetch") ||
        error.message?.includes("fetch") ||
        this.connectionStatus.type === "Mock"
      ) {
        console.warn(
          "[Mock] Supabase failed, keeping local change for addDoctor",
        );
        return { success: true, id: newDoctor.id };
      }

      // Revert optimistic update
      this.doctors = this.doctors.filter((d) => d.id !== newDoctor.id);
      this.notifyListeners();
      return { success: false, error: error.message || JSON.stringify(error) };
    }
  }

  async updateDoctor(doctor: Doctor) {
    this.doctors = this.doctors.map((d) => (d.id === doctor.id ? doctor : d));
    this.notifyListeners(); // Notify immediately

    try {
      const { error } = await supabase
        .from("doctors")
        .update({
          name: doctor.name,
          alias: doctor.alias,
          capabilities: doctor.capabilities,
          locations: doctor.locations,
          excluded_days: doctor.excludedDays,
          excluded_auto_schedule_locations:
            doctor.excludedAutoScheduleLocations,
          specialty: doctor.specialty,
          is_part_time: doctor.isPartTime,
          monthly_target_shifts: doctor.monthlyTargetShifts,
          display_order: doctor.displayOrder,
          fixed_shifts: doctor.fixedShifts,
          weekday_settings: doctor.weekdaySettings,
          personal_cycles: doctor.personalCycles,
          is_active: doctor.isActive,
        })
        .eq("id", doctor.id);
      if (error) throw error;
    } catch (error: any) {
      console.error("Failed to update doctor:", error);
      if (
        error.message?.includes("Failed to fetch") ||
        error.message?.includes("fetch") ||
        this.connectionStatus.type === "Mock"
      ) {
        console.warn(
          "[Mock] Supabase failed, saving local change for updateDoctor",
        );
      }
    }
  }

  async reorderDoctor(doctorId: string, direction: "up" | "down") {
    const sortedDoctors = this.getDoctors();
    const currentIndex = sortedDoctors.findIndex((d) => d.id === doctorId);

    if (currentIndex === -1) return;

    // Check boundaries
    if (direction === "up" && currentIndex === 0) return; // Already at top
    if (direction === "down" && currentIndex === sortedDoctors.length - 1)
      return; // Already at bottom

    const targetIndex =
      direction === "up" ? currentIndex - 1 : currentIndex + 1;
    const currentDoctor = sortedDoctors[currentIndex];
    const targetDoctor = sortedDoctors[targetIndex];

    // Swap displayOrder values
    const tempOrder = currentDoctor.displayOrder ?? currentIndex;
    const newTargetOrder = targetDoctor.displayOrder ?? targetIndex;

    currentDoctor.displayOrder = newTargetOrder;
    targetDoctor.displayOrder = tempOrder;

    this.doctors = this.doctors.map((d) => {
      if (d.id === currentDoctor.id) return currentDoctor;
      if (d.id === targetDoctor.id) return targetDoctor;
      return d;
    });

    this.notifyListeners(); // Optimistic Update

    // Persist to database
    try {
      await Promise.all([
        supabase
          .from("doctors")
          .update({ display_order: currentDoctor.displayOrder })
          .eq("id", currentDoctor.id),
        supabase
          .from("doctors")
          .update({ display_order: targetDoctor.displayOrder })
          .eq("id", targetDoctor.id),
      ]);
    } catch (error) {
      console.error("Failed to persist doctor order:", error);
      // Revert? Complex. For now just warn.
    }
  }

  async deleteDoctor(id: string) {
    // Soft delete: update isActive instead of removing
    const doctor = this.doctors.find((d) => d.id === id);
    if (doctor) {
      doctor.isActive = false;

      // Also remove future shifts locally to keep UI consistent
      const today = toLocalISOString(new Date());
      this.doctorShifts = this.doctorShifts.filter(
        (s) => !(s.doctorId === id && s.date >= today),
      );

      this.notifyListeners();

      try {
        // 1. Soft delete doctor
        const { error: docError } = await supabase
          .from("doctors")
          .update({ is_active: false })
          .eq("id", id);
        if (docError) throw docError;

        // 2. Remove future shifts of this doctor (orphaned/ghost shifts)
        const { error: shiftError } = await supabase
          .from("doctor_shifts")
          .delete()
          .eq("doctorId", id)
          .gte("date", today);
        if (shiftError) throw shiftError;
      } catch (e: any) {
        console.error("Failed to soft delete doctor or clean up shifts:", e);
      }
    }
  }

  // --- Doctor Schedule ---

  getDoctorShifts() {
    return [...this.doctorShifts];
  }

  async refreshDoctorShifts() {
    console.log("[Store] Refreshing Doctor Shifts...");
    const { startDate, endDate } = this.getWindowDates(new Date());
    const { data, error } = await this.fetchDoctorShiftsByRange(startDate, endDate);
    if (error) throw new Error(`醫師班表更新失敗：${error.message}`);
    if (data) {
      const historical = this.doctorShifts.filter(shift => shift.date < startDate || shift.date > endDate);
      this.doctorShifts = [...historical, ...data.map((s: any) => ({
        ...s,
        doctorId: s.doctor_id || s.doctorId,
        explanationTaskType: s.explanation_task_type || s.explanationTaskType,
        workTime: s.work_time || s.workTime,
        note: s.note,
        location: s.location,
        task: s.task,
        scheduled_station: s.scheduled_station,
      }))];
      this.notifyListeners();
    }
  }

  getDoctorShift(doctorId: string, date: string) {
    return this.doctorShifts.find(
      (s) => s.doctorId === doctorId && s.date === date,
    );
  }

  async saveDoctorShifts(shifts:DoctorShift[],reviewed:DoctorShift[]=this.getDoctorShifts(),matchDay=false){
    const map=new Map<string,DepartmentGroup>();
    for(const shift of shifts){
      const key=departmentKey(shift.doctorId,shift.date);
      let group=map.get(key);
      if(!group){group=departmentGroup('physician',shift.doctorId,shift.date,reviewed,[]);map.set(key,group);}
      const existing=reviewed.find(s=>s.doctorId===shift.doctorId&&s.date===shift.date&&s.id===shift.id)||(matchDay?reviewed.find(s=>s.doctorId===shift.doctorId&&s.date===shift.date&&!group!.changes.some(c=>c.id===s.id)):undefined);
      group.changes.push({id:existing?.id,patch:doctorShiftPatch(shift),pair_explanation:shift.station==='婦科'});
    }
    await this.commitDepartment('physician',[...map.values()]);
  }
  async assignDoctor(doctorId:string,date:string,station:string,workTime?:string,note?:string,location?:string,task?:string,reviewed:DoctorShift[]=this.getDoctorShifts()){
    const before=reviewed.filter(s=>s.doctorId===doctorId&&s.date===date),existing=before[0];
    const patch=doctorShiftPatch({station,workTime,note,location,task});
    await this.commitDepartment('physician',[departmentGroup('physician',doctorId,date,before,[{id:existing?.id,patch,pair_explanation:station==='婦科'}])]);
    this.logOperation('assign','physician',{date,personId:doctorId,personName:this.doctors.find(d=>d.id===doctorId)?.name||doctorId,oldValue:existing?.station,newValue:station,station,location,task});
  }
  async assignDoctorSchedule(doctorId:string,date:string,scheduledStation:string,workTime?:string,note?:string,location?:string,task?:string,reviewed:DoctorShift[]=this.getDoctorShifts()){
    const before=reviewed.filter(s=>s.doctorId===doctorId&&s.date===date),existing=before[0];
    const patch=doctorShiftPatch({scheduled_station:scheduledStation,workTime,note,location,task,...(!existing?{station:'未分配'}:{})});
    await this.commitDepartment('physician',[departmentGroup('physician',doctorId,date,before,[{id:existing?.id,patch}])]);
    this.logOperation('assign','physician',{date,personId:doctorId,station:scheduledStation,personName:this.doctors.find(d=>d.id===doctorId)?.name||doctorId,oldValue:existing?.scheduled_station,newValue:scheduledStation,location,task});
  }
  async removeDoctorFromStation(doctorId:string,date:string,reviewed:DoctorShift[]=this.getDoctorShifts()){
    const before=reviewed.filter(s=>s.doctorId===doctorId&&s.date===date);
    if(!before.length)return;
    await this.commitDepartment('physician',[departmentGroup('physician',doctorId,date,before,[{id:before[0].id,delete:true}])]);
  }
  async cycleExplanationTaskType(shiftId:string,reviewed:DoctorShift[]=this.getDoctorShifts()){
    const shift=reviewed.find(s=>s.id===shiftId);if(!shift)return;
    const next=shift.explanationTaskType==='with_task'?'standalone':shift.explanationTaskType==='standalone'?null:'with_task';
    await this.commitDepartment('physician',[departmentGroup('physician',shift.doctorId,shift.date,reviewed,[{id:shift.id,patch:{explanation_task_type:next}}])]);
  }

  // Check if a specific month is locked (YYYY-MM)
  isMonthLocked(yearMonth: string): boolean {
    return this.settings.lockedMonths?.includes(yearMonth) ?? false;
  }

  // Toggle lock status for a month
  async toggleMonthLock(yearMonth: string) {
    let current = this.settings.lockedMonths || [];
    if (current.includes(yearMonth)) {
      current = current.filter((m) => m !== yearMonth);
    } else {
      current = [...current, yearMonth];
    }
    this.settings.lockedMonths = current;
    await this.saveSettings();
    this.notifyListeners();
    return this.isMonthLocked(yearMonth);
  }

  // New: Safer "Complete" button logic - Batch Upsert
  // Does NOT delete data. Only overwrites/adds.
  async commitShiftsForRange(
    startDate: string,
    endDate: string,
    latestShifts?: Shift[],
  ) {
    console.log(
      `[Sync] Committing shifts for range ${startDate} to ${endDate}...`,
    );

    // 1. Get local shifts to save
    const sourceShifts = latestShifts || this.shifts;
    const shiftsToCommit = sourceShifts.filter(
      (s) => s.date >= startDate && s.date <= endDate,
    );

    if (shiftsToCommit.length === 0) {
      console.log("[Sync] No shifts to save in this range.");
      return { error: null };
    }

    return this.upsertShifts(shiftsToCommit);
  }

  // --- Auto Schedule Functions ---

  // Optimized Auto Schedule with Strict Priority and Gap Minimization
  // Fisher-Yates Shuffle Helper
  private shuffleArray<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = array[i];
      array[i] = array[j];
      array[j] = temp;
    }
    return array;
  }

  /**
   * Auto-pair Gynecology + Explanation shifts
   * When a non-part-time doctor is assigned to "婦科", automatically add "解說" shift
   */
  async resortDoctorsBySpecialty() {
    // Use custom specialty order from settings
    const specialtyOrder = this.settings.doctorSpecialties || [
      "影像醫學部",
      "家醫科",
      "腸胃科",
      "其他",
    ];

    const getRank = (doc: Doctor) => {
      let rank = 999;
      const s = (doc.specialty || "").trim();
      if (s) {
        const idx = specialtyOrder.indexOf(s);
        if (idx !== -1) {
          rank = idx;
        }
      }
      // Part-time penalty (append to end)
      if (doc.isPartTime) {
        rank += 1000;
      }
      return rank;
    };

    const sorted = [...this.doctors].sort((a, b) => {
      const rankA = getRank(a);
      const rankB = getRank(b);
      if (rankA !== rankB) return rankA - rankB;
      // Secondary sort by Name
      return a.name.localeCompare(b.name, "zh-TW");
    });

    // Apply new order
    this.doctors = sorted.map((d, i) => ({ ...d, displayOrder: i }));
    this.notifyListeners();

    // Persist to DB
    for (const doc of this.doctors) {
      await supabase
        .from("doctors")
        .update({ display_order: doc.displayOrder })
        .eq("id", doc.id);
    }
    return true;
  }

  async clearDoctorShifts(startDate:string,endDate:string,reviewed:DoctorShift[]=this.getDoctorShifts()){
    const rows=reviewed.filter(s=>s.date>=startDate&&s.date<=endDate);
    const groups=[...new Set(rows.map(s=>departmentKey(s.doctorId,s.date)))].map(key=>{const [personId,date]=JSON.parse(key);const before=rows.filter(s=>s.doctorId===personId&&s.date===date);return departmentGroup('physician',personId,date,before,before.map(s=>({id:s.id,delete:true})));});
    await this.commitDepartment('physician',groups,{from:startDate,to:endDate,expected_rows:rows.map(s=>{if(!s.revision)throw new Error('缺少班表版本，請重新讀取。');return {id:s.id,revision:s.revision};})});
    this.logOperation('clear','physician',{dateRange:{start:startDate,end:endDate},affectedCount:rows.length,note:'整批版本核對後清除'});
  }

  async autoScheduleDoctors(
    startDate: string,
    endDate: string,
    targetDaysPerDoctor?: Record<string, number>,
    commit: boolean = true,
  ) {
    console.log(`[Auto] Scheduling Doctors from ${startDate} to ${endDate}...`);

    // 1. Prepare
    const assignments: DoctorShift[] = [];
    const start = new Date(startDate);
    const end = new Date(endDate);
    const dayMs = 24 * 60 * 60 * 1000;

    // Load existing shifts to prevent double booking or respect manual
    // Strategy: Overwrite only generated? Or overwrite all?
    // For "One Click", we usually want to fill gaps or Full Re-schedule.
    // Let's assume Full Re-schedule for the empty slots, but if we want to overwrite, we should clear first.
    // For now, let's just FILL EMPTY slots for specific stations.

    // Actually, user probably wants a fresh schedule.
    // Let's clear existing auto-generated ones? Or all?
    // Safe bet: Clear all doctor shifts in range? Or maybe just overlapping ones?
    // Let's try to be smart: Fill gaps.

    const reviewed=this.getDoctorShifts();
    const stationsToSchedule = this.settings.doctorStations || [];

    // Count existing shifts for this month to respect targets.
    // CRITICAL: Ignore PREVIOUS auto-generated shifts to allow fresh re-calculation.
    const doctorShiftCounts = new Map<string, number>();
    this.doctorShifts.forEach((s) => {
      if (s.date >= startDate && s.date <= endDate && !s.isAutoGenerated) {
        const current = doctorShiftCounts.get(s.doctorId) || 0;
        doctorShiftCounts.set(s.doctorId, current + 1);
      }
    });

    // Map to track local per-day assignments for station quota and double-booking checks
    const dailyAssignedIds = new Map<string, Set<string>>();
    const dailyShiftsForQuota = new Map<string, DoctorShift[]>();

    // --- ROUND 1: Assign ALL Fixed Shifts for the month ---
    // This pass IGNORES station quotas and prioritizes fixed duties
    for (let t = start.getTime(); t <= end.getTime(); t += dayMs) {
      const currentD = new Date(t);
      const dateStr = toLocalISOString(currentD);
      const dayOfWeek = currentD.getDay();

      // Honor Clinic Closures
      const event = this.getEvent(dateStr);
      if (event && event.type === DateEventType.CLOSED) continue;

      // Initialize daily tracking with MANUAL shifts only
      const manualInDb = this.doctorShifts.filter(
        (s) => s.date === dateStr && !s.isAutoGenerated,
      );
      const assignedSet = new Set(manualInDb.map((s) => s.doctorId));
      dailyAssignedIds.set(dateStr, assignedSet);
      dailyShiftsForQuota.set(dateStr, [...manualInDb]);

      for (const doc of this.doctors) {
        if (doc.fixedShifts && doc.fixedShifts.length > 0) {
          for (const fixed of doc.fixedShifts) {
            if (fixed.dayOfWeek === dayOfWeek) {
              if (assignedSet.has(doc.id)) continue;

              // Enforce Target Limit
              const currentCount = doctorShiftCounts.get(doc.id) || 0;
              const target = targetDaysPerDoctor
                ? (targetDaysPerDoctor[doc.id] ?? 99)
                : 99;

              if (currentCount >= target) continue;

              const ws = doc.weekdaySettings?.find(
                (w) => w.dayOfWeek === dayOfWeek,
              );

              const newFixedShift: DoctorShift = {
                id: generateUUID(),
                doctorId: doc.id,
                date: dateStr,
                station: fixed.station,
                scheduled_station: fixed.station,
                location: fixed.location,
                workTime: fixed.workTime || ws?.workTime,
                isAutoGenerated: true,
                task: ws?.task || "",
                note: "", // Clear note, as we moved to task
              };
              assignments.push(newFixedShift);
              assignedSet.add(doc.id);
              doctorShiftCounts.set(doc.id, currentCount + 1);

              // Important: Track for ROUND 2 quota checks
              dailyShiftsForQuota.get(dateStr)?.push(newFixedShift);
            }
          }
        }
      }
    }

    // --- ROUND 2: Fill Required Station Quotas ---
    for (let t = start.getTime(); t <= end.getTime(); t += dayMs) {
      const currentD = new Date(t);
      const dateStr = toLocalISOString(currentD);
      const dayOfWeek = currentD.getDay();

      const event = this.getEvent(dateStr);
      if (event && event.type === DateEventType.CLOSED) continue;

      const assignedDoctorIds = dailyAssignedIds.get(dateStr)!;
      const existingShifts = dailyShiftsForQuota.get(dateStr)!;

      const loopStations = this.shuffleArray([...stationsToSchedule]);

      for (const stationConfig of loopStations) {
        const stationName = stationConfig.name;
        const stationLocation = stationConfig.location;

        if (["眼科", "耳鼻喉科", "婦科"].includes(stationName)) continue;

        const stationKey = `${stationName}_${stationLocation}`;
        const requirements = this.settings.stationRequirements || {};

        let requiredCount = requirements[stationKey]?.[dayOfWeek];
        if (requiredCount === undefined)
          requiredCount = requirements[stationName]?.[dayOfWeek];

        if (requiredCount === undefined || requiredCount === 0) continue;

        let currentAssignedCount = existingShifts.filter(
          (s) =>
            (s.scheduled_station || s.station) === stationName &&
            s.location === stationLocation,
        ).length;

        while (currentAssignedCount < requiredCount) {
          const potentialCandidates = this.doctors.filter((doc) => {
            if (doc.isPartTime) return false;
            if (targetDaysPerDoctor && targetDaysPerDoctor[doc.id] === 0)
              return false;
            if (!doc.capabilities?.includes(stationName)) return false;
            if (doc.excludedDays?.includes(dayOfWeek)) return false;
            if (
              doc.locations &&
              doc.locations.length > 0 &&
              !doc.locations.includes(stationLocation)
            )
              return false;
            if (doc.excludedAutoScheduleLocations?.includes(stationLocation))
              return false;
            if (assignedDoctorIds.has(doc.id)) return false;

            const currentCount = doctorShiftCounts.get(doc.id) || 0;
            const target = targetDaysPerDoctor
              ? targetDaysPerDoctor[doc.id] || 0
              : 99;
            return currentCount < target;
          });

          if (potentialCandidates.length === 0) break;

          potentialCandidates.sort((a, b) => {
            const countA = doctorShiftCounts.get(a.id) || 0;
            const countB = doctorShiftCounts.get(b.id) || 0;
            return countA - countB;
          });

          const winner = potentialCandidates[0];
          const ws = winner.weekdaySettings?.find(
            (w) => w.dayOfWeek === dayOfWeek,
          );

          const newShift: DoctorShift = {
            id: generateUUID(),
            doctorId: winner.id,
            date: dateStr,
            station: stationName,
            scheduled_station: stationName,
            location: stationLocation,
            isAutoGenerated: true,
            workTime: ws?.workTime,
            task: ws?.task || "",
          };

          assignments.push(newShift);
          assignedDoctorIds.add(winner.id);
          existingShifts.push(newShift);
          const currentCount = doctorShiftCounts.get(winner.id) || 0;
          doctorShiftCounts.set(winner.id, currentCount + 1);
          currentAssignedCount++;
        }
      }
    }

    if(assignments.length>0&&commit)await this.saveDoctorShifts(assignments,reviewed,true);

    // 記錄操作日誌
    this.logOperation("auto_schedule", "physician", {
      dateRange: { start: startDate, end: endDate },
      affectedCount: assignments.length,
      note: "自動排班醫師",
    });

    return commit ? assignments.length : assignments;
  }

  async autoSchedule(startDate: string, endDate: string) {
    const start = new Date(startDate);
    const end = new Date(endDate);

    // 1. Clear ALL auto-generated shifts in the range first
    const shiftsToClear: Shift[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dateStr = toLocalISOString(d);
      const shiftsOfDay = this.shifts.filter(
        (s) => s.date === dateStr && s.isAutoGenerated,
      );
      shiftsOfDay.forEach((s) => {
        shiftsToClear.push({...s,station:StationDefault.UNASSIGNED});
      });
    }
    {const result=await this.upsertShifts(shiftsToClear);if(result.error)throw result.error;}

    // Initialize Station Counts for Fairness
    const stationCounts: Record<string, Record<string, number>> = {};
    this.users.forEach((u) => {
      stationCounts[u.id] = {};
      this.settings.stations.forEach((s) => (stationCounts[u.id][s] = 0));
    });

    // Pre-count existing assignments
    const shiftsInRange = this.getShifts(startDate, endDate);
    shiftsInRange.forEach((s) => {
      if (
        s.station &&
        s.station !== StationDefault.UNASSIGNED &&
        s.station !== SYSTEM_OFF
      ) {
        if (stationCounts[s.userId]) {
          if (stationCounts[s.userId][s.station] !== undefined) {
            stationCounts[s.userId][s.station]++;
          } else {
            stationCounts[s.userId][s.station] = 1;
          }
        }
      }
    });

    // 2. Define Strict Priority Order
    const strictPriority = [
      "大直",
      "場控",
      "遠距",
      "遠班",
      "US",
      "US1",
      "US2",
      "US3",
      "US4",
      "MR",
      "MR3T",
      "MR1.5T",
      "CT",
      "BMD",
      "BMD/DX",
      "技術支援",
      "行政",
    ];

    const requirements = this.settings.stationRequirements;

    start.setTime(new Date(startDate).getTime());

    // Iterate Day by Day
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dateStr = toLocalISOString(d);
      const dayOfWeek = d.getDay();

      const event = this.getEvent(dateStr);
      if (event && event.type === DateEventType.CLOSED) continue;

      let slotsNeeded: string[] = [];
      const activeStations = this.settings.stations.filter(
        (s) => s !== SYSTEM_OFF && s !== StationDefault.UNASSIGNED,
      );

      activeStations.forEach((st) => {
        const reqCount = requirements[st] ? requirements[st][dayOfWeek] : 0;
        for (let i = 0; i < reqCount; i++) {
          slotsNeeded.push(st);
        }
      });

      slotsNeeded.sort((a, b) => {
        const idxA = strictPriority.findIndex((p) => a.includes(p));
        const idxB = strictPriority.findIndex((p) => b.includes(p));
        const valA = idxA === -1 ? 999 : idxA;
        const valB = idxB === -1 ? 999 : idxB;
        return valA - valB;
      });

      const allWorkingUsers = this.users.filter((user) => {
        if (user.isActive === false && (!user.resignationDate || user.resignationDate < dateStr)) return false; // Skip resigned users
        if (user.isPartTime) return false; // Skip part-time staff for auto-scheduling
        if (user.isRadiographer === false) return false; // Skip non-radiographers
        const status = this.getUserStatusOnDate(user.id, dateStr);
        if (status !== "WORK") return false;
        const existingShift = this.shifts.find(
          (s) => s.userId === user.id && s.date === dateStr,
        );

        // Strict: If user is on Leave (Manually or Auto), SKIP
        if (existingShift && existingShift.station === SYSTEM_OFF) return false;

        if (
          existingShift &&
          !existingShift.isAutoGenerated &&
          existingShift.station !== StationDefault.UNASSIGNED &&
          existingShift.station !== "未分配"
        ) {
          return false;
        }
        return true;
      });

      let bestAllocation: { userId: string; station: string }[] = [];
      let minUnfilledCount = Infinity;

      // Run 50 simulations (CPU bound, fast)
      for (let attempt = 0; attempt < 50; attempt++) {
        const currentAllocation: { userId: string; station: string }[] = [];
        // const pool = [...allWorkingUsers].sort(() => Math.random() - 0.5); // already defined above if needed, but we use shuffledPool below
        const unfilledSlots: string[] = [];

        // Fisher-Yates Shuffle for true randomness
        const shuffledPool = this.shuffleArray([...allWorkingUsers]);

        for (const slot of slotsNeeded) {
          // Apply Fairness Logic to ALL slots (previously only '場控')
          // Sort by: Least assignments first, then Random order (preserved from shuffledPool)
          const sortedPool = [...shuffledPool].sort((a, b) => {
            const countA = stationCounts[a.id][slot] || 0;
            const countB = stationCounts[b.id][slot] || 0;
            return countA - countB; // Ascending: Less assignments -> Higher priority
          });

          const candidateIndex = sortedPool.findIndex((u) => {
            const isCertified = isUserCertifiedOnDate(u, slot, dateStr);
            // Explicitly exclude learners from auto-schedule
            if (!isCertified) return false;

            const existingShift = this.shifts.find(
              (s) => s.userId === u.id && s.date === dateStr,
            );
            if (existingShift) {
              // STRICT RULE: If assigning Field Control, Remote, or Dazhi, User CANNOT have any Special Role
              const roles = existingShift.specialRoles || [];
              const hasAnySpecialRole = roles.length > 0;

              // 1. Field Control (場控) Strict Rules
              // CANNOT have any special role
              if (slot.includes("場控")) {
                if (hasAnySpecialRole) return false;
              }

              // 2. Remote (遠班/距) Strict Rules
              // CANNOT have any special role
              if (slot.includes("遠")) {
                if (hasAnySpecialRole) return false;
              }
            }
            return true;
          });

          if (candidateIndex >= 0) {
            const winner = sortedPool[candidateIndex];
            currentAllocation.push({ userId: winner.id, station: slot });

            // Remove winner from shuffledPool so they can't be assigned again in this day
            const winnerInMainPoolIdx = shuffledPool.findIndex(
              (u) => u.id === winner.id,
            );
            if (winnerInMainPoolIdx !== -1) {
              shuffledPool.splice(winnerInMainPoolIdx, 1);
            }
          } else {
            unfilledSlots.push(slot);
          }
        }

        if (unfilledSlots.length < minUnfilledCount) {
          minUnfilledCount = unfilledSlots.length;
          bestAllocation = currentAllocation;
          if (minUnfilledCount === 0 && attempt > 10) break;
        }
      }

      // Update Real Counts based on Best Allocation
      for (const alloc of bestAllocation) {
        if (
          stationCounts[alloc.userId] &&
          stationCounts[alloc.userId][alloc.station] !== undefined
        ) {
          stationCounts[alloc.userId][alloc.station]++;
        }
      }

      // Apply Best Allocation (Batch)
      const dailyBatch: Shift[] = [];
      for (const alloc of bestAllocation) {
        const existingShiftIdx = this.shifts.findIndex(
          (s) => s.userId === alloc.userId && s.date === dateStr,
        );
        if (existingShiftIdx >= 0) {
          const s = { ...this.shifts[existingShiftIdx] }; // Clone
          s.station = alloc.station;
          s.isAutoGenerated = true;
          dailyBatch.push(s);
        } else {
          dailyBatch.push({
            id: `${alloc.userId}-${dateStr}`,
            userId: alloc.userId,
            date: dateStr,
            station: alloc.station,
            specialRoles: [],
            isAutoGenerated: true,
          });
        }
      }

      // Handle Unassigned (Leftovers)
      const assignedIds = bestAllocation.map((a) => a.userId);
      const leftovers = allWorkingUsers.filter(
        (u) => !assignedIds.includes(u.id),
      );

      for (const user of leftovers) {
        const existingShiftIdx = this.shifts.findIndex(
          (s) => s.userId === user.id && s.date === dateStr,
        );
        if (existingShiftIdx >= 0) {
          const s = { ...this.shifts[existingShiftIdx] };
          s.station = StationDefault.UNASSIGNED;
          s.isAutoGenerated = true;

          // Dedupe: If already in dailyBatch (unlikely unless logic is flawed), update it
          const inBatchIdx = dailyBatch.findIndex((b) => b.id === s.id);
          if (inBatchIdx >= 0) dailyBatch[inBatchIdx] = s;
          else dailyBatch.push(s);
        }
      }

      {const result=await this.upsertShifts(dailyBatch);if(result.error)throw result.error;}
    }
  }

  // --- Auto Schedule Special Roles ---
  async autoAssignSpecialRoles(
    startDate: string,
    endDate: string,
    targetRoles: string[],
  ) {
    console.log("[Store] autoAssignSpecialRoles called", {
      startDate,
      endDate,
      targetRoles,
    });
    const start = new Date(startDate);
    const end = new Date(endDate);
    const dateRange = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dateRange.push(toLocalISOString(d));
    }

    // 0. Pre-Clear Auto-Generated Special Roles in Range
    // [MODIFIED] User Request: "Once task is assigned, do not clear".
    // We SKIP clearing logic to ensure manual/previous assignments are preserved.
    /*
        // FIX: Only clear roles that were AUTO-GENERATED (isRoleAutoGenerated === true)
        const shiftsToClear = this.getShifts(startDate, endDate).filter(s => s.isRoleAutoGenerated && s.specialRoles.length > 0);
        if (shiftsToClear.length > 0) {
            console.log(`[Store] Clearing ${shiftsToClear.length} auto-generated special role shifts...`);
            const clearedShifts = shiftsToClear.map(s => ({
                ...s,
                specialRoles: [], // Clear roles
                // If station is also unassigned, we might want to keep it as unassigned or delete? 
                // Currently just clearing roles.
            }));
            {const result=await this.upsertShifts(clearedShifts);if(result.error)throw result.error;}
        }
        */

    // 1. Initialize Fairness Counters (Count existing special roles in this range)
    const roleCounts: Record<string, Record<string, number>> = {}; // { userId: { ROLE: count } }
    this.users.forEach((u) => {
      roleCounts[u.id] = {};
      targetRoles.forEach((r) => (roleCounts[u.id][r] = 0));
    });

    // Pre-count existing assignments to ensure global fairness
    const shiftsInRange = this.getShifts(startDate, endDate);
    shiftsInRange.forEach((s) => {
      s.specialRoles.forEach((r) => {
        if (roleCounts[s.userId] && roleCounts[s.userId][r] !== undefined) {
          roleCounts[s.userId][r]++;
        }
      });
    });

    // 2. Iterate each day
    for (const dateStr of dateRange) {
      // Shuffle roles to avoid priority bias
      const dailyRoles = [...targetRoles].sort(() => Math.random() - 0.5);

      for (const role of dailyRoles) {
        // Check if role is already filled for this day
        // STRICT RULE: Only 1 person per role per day
        const filledShifts = this.getShifts(dateStr, dateStr).filter((s) =>
          s.specialRoles.includes(role),
        );
        if (filledShifts.length > 0) continue; // Already assigned

        // Find Candidates
        // Randomize candidates FIRST to ensure "Random Start" when counts are tied
        const shuffledUsers = [...this.users].sort(() => Math.random() - 0.5);

        const candidates = shuffledUsers.filter((u) => {
          if (u.isActive === false && (!u.resignationDate || u.resignationDate < dateStr)) return false; // Skip resigned users
          if (u.isRadiographer === false) return false; // Skip non-radiographers (e.g. admins)
          if (u.isPartTime) return false; // Skip part-time staff

          // a. Must be WORKING
          const status = this.getUserStatusOnDate(u.id, dateStr);
          if (status !== "WORK") return false;

          // b. Must have Capability for the Role
          // User Request: Users must explicitly have the role checked in user management.
          const isCertified = isUserCertifiedOnDate(u, role, dateStr);
          const isLearning = u.learningCapabilities?.includes(role);
          if (!isCertified && !isLearning) {
            return false;
          }

          const shift = this.getShifts(dateStr, dateStr).find(
            (s) => s.userId === u.id,
          );

          // Strict: If user is on Leave, SKIP immediately
          if (shift && shift.station === SYSTEM_OFF) return false;

          if (shift) {
            const existing = shift.specialRoles || [];
            const station = shift.station || "";

            // 1. STATION CONFLICTS (崗位衝突)
            // User Request: 開機/晚班不能是「場控」、「遠班」、「大直」 (and by extension logic, generally remote/admin roles usually avoid special roles)
            if (
              station.includes("場控") ||
              station.includes("遠") ||
              station.includes("大直")
            ) {
              return false; // Cannot assign opening/late to these stations
            }

            // 2. SPECIAL ROLE CONFLICTS (特殊任務互斥衝突)
            if (existing.length > 0) {
              // Target: OPENING (開機)
              if (role === SPECIAL_ROLES.OPENING) {
                // 可以跟輔班 (ASSIST) 並存，但不能跟 晚班(LATE)、排班(SCHEDULER)
                if (
                  existing.includes(SPECIAL_ROLES.LATE) ||
                  existing.includes(SPECIAL_ROLES.SCHEDULER)
                )
                  return false;
              }
              // Target: LATE (晚班)
              else if (role === SPECIAL_ROLES.LATE) {
                // 不能跟 開機(OPENING)、輔班(ASSIST)、排班(SCHEDULER)
                if (
                  existing.includes(SPECIAL_ROLES.OPENING) ||
                  existing.includes(SPECIAL_ROLES.ASSIST) ||
                  existing.includes(SPECIAL_ROLES.SCHEDULER)
                )
                  return false;
              }
              // Target: ASSIST (輔班)
              else if (role === SPECIAL_ROLES.ASSIST) {
                // 可以跟開機並存，但不能跟晚班、排班
                if (
                  existing.includes(SPECIAL_ROLES.LATE) ||
                  existing.includes(SPECIAL_ROLES.SCHEDULER)
                )
                  return false;
              }
              // Target: SCHEDULER (排班)
              else if (role === SPECIAL_ROLES.SCHEDULER) {
                // 排班不能跟開機、晚班、輔班
                if (
                  existing.includes(SPECIAL_ROLES.OPENING) ||
                  existing.includes(SPECIAL_ROLES.LATE) ||
                  existing.includes(SPECIAL_ROLES.ASSIST)
                )
                  return false;
              }
            }
          }

          return true;
        });

        if (candidates.length === 0) continue;

        // Sort by Fairness (Count) then Randomness
        // Since we already shuffled users, the random tie-breaker is implicit in the stable sort
        // but we add it explicitly to be safe.
        candidates.sort((a, b) => {
          const countA = roleCounts[a.id][role] || 0;
          const countB = roleCounts[b.id][role] || 0;
          // Lower count has PRIORITY (Ascending sort)
          return countA - countB;
        });

        // Pick the winner
        const winner = candidates[0];

        // Assign
        const winnerShift = this.getShifts(dateStr, dateStr).find(
          (s) => s.userId === winner.id,
        );
        if (winnerShift) {
          const uniqueRoles = new Set([
            ...(winnerShift.specialRoles || []),
            role,
          ]);
          const newRoles = Array.from(uniqueRoles);

          const saved=await this.upsertShift({
            ...winnerShift,
            specialRoles: newRoles,
            isRoleAutoGenerated: true,
          });

          if(saved.error)throw saved.error;
          // Update Count
          roleCounts[winner.id][role]++;
        } else {
          // Create new shift if strictly needed (unlikely if we filtered by WORK/Schedule existence)
          const saved=await this.upsertShift({
            id: `${winner.id}-${dateStr}`,
            userId: winner.id,
            date: dateStr,
            station: StationDefault.UNASSIGNED,
            specialRoles: [role],
            isAutoGenerated: true, // It is auto-generated in general
            isRoleAutoGenerated: true, // Specific flag for Role
          });
          if(saved.error)throw saved.error;
          roleCounts[winner.id][role]++;
        }
      }
    }
    this.notifyListeners();

    // 記錄自動排任務操作日誌
    this.logOperation("auto_schedule", "radiographer", {
      operation: "自動排任務",
      startDate,
      endDate,
      roles: targetRoles.join(", "),
      note: `自動分配任務：${targetRoles.join(", ")} (${startDate} 至 ${endDate})`,
    });
  }

  async refreshAfterDatabaseMaintenance() {
    await this.initializeAuthData(true);
    if (this.currentUser) await this.initializeDataForUser(this.currentUser, true);
    this.notifyListeners();
  }

  // ── 影像雲班表 ────────────────────────────────────────
  getReportAssistants(): ReportAssistant[] {
    return [...this.reportAssistants];
  }

  async addReportAssistant(assistant: ReportAssistant) {
    try {
      const { error } = await supabase.from("report_assistants").insert({
        id: assistant.id,
        name: assistant.name,
        color: assistant.color,
        is_active: assistant.isActive ?? true,
      });
      if (error) throw error;
      this.reportAssistants = [...this.reportAssistants, assistant];
      this.notifyListeners();
    } catch (e) {
      console.error("[Store] addReportAssistant failed", e);
      throw e;
    }
  }

  async updateReportAssistant(assistant: ReportAssistant) {
    try {
      const { error } = await supabase
        .from("report_assistants")
        .update({
          name: assistant.name,
          color: assistant.color,
          is_active: assistant.isActive ?? true,
        })
        .eq("id", assistant.id);
      if (error) throw error;
      this.reportAssistants = this.reportAssistants.map((a) =>
        a.id === assistant.id ? assistant : a,
      );
      this.notifyListeners();
    } catch (e) {
      console.error("[Store] updateReportAssistant failed", e);
      throw e;
    }
  }

  async deleteReportAssistant(id: string) {
    try {
      const { error } = await supabase
        .from("report_assistants")
        .delete()
        .eq("id", id);
      if (error) throw error;
      this.reportAssistants = this.reportAssistants.filter((a) => a.id !== id);
      this.notifyListeners();
    } catch (e) {
      console.error("[Store] deleteReportAssistant failed", e);
      throw e;
    }
  }

  getCloudScheduleEntries(): CloudScheduleEntry[] {
    return [...this.cloudScheduleEntries];
  }

  private isImagingRelated(station?: string, task?: string): boolean {
    if (!station && !task) return false;
    const s = (station || "").toLowerCase();
    const t = (task || "").toLowerCase();
    // 影像相關站別與任務關鍵字
    const keywords = [
      "影像",
      "支援",
      "遠",
      "ct",
      "mr",
      "us",
      "解說",
      "bmd",
      "remote",
    ];
    return keywords.some((k) => s.includes(k) || t.includes(k));
  }

  private shouldPreserveCloudSchedule(
    oldShift: DoctorShift | undefined,
    newShift: any,
  ): boolean {
    if (!oldShift) return true;

    // 1. 地點異動 -> 清除 (安全性考量，避免助理跨點指派錯誤)
    if (oldShift.location !== newShift.location) return false;

    // 2. 判斷新舊任務是否皆屬「影像/雲班表」範疇
    const wasImaging = this.isImagingRelated(
      oldShift.scheduled_station || oldShift.station,
      oldShift.task,
    );
    const isImaging = this.isImagingRelated(
      newShift.scheduled_station ||
        newShift.station ||
        newShift.scheduled_station,
      newShift.task,
    );

    // 如果原本是影像任務，且新任務也是影像任務，則保留
    if (wasImaging && isImaging) return true;

    // 3. 其餘情況 (例如改到休假、行政) 則維持清除
    return false;
  }

  getCloudScheduleEntry(
    date: string,
    doctorId: string,
  ): CloudScheduleEntry | undefined {
    return this.cloudScheduleEntries.find(
      (e) => e.date === date && e.doctorId === doctorId,
    );
  }

  async upsertCloudScheduleEntry(entry: CloudScheduleEntry) {
    const exists = this.cloudScheduleEntries.find(
      (e) => e.date === entry.date && e.doctorId === entry.doctorId,
    );
    if (exists) {
      this.cloudScheduleEntries = this.cloudScheduleEntries.map((e) =>
        e.date === entry.date && e.doctorId === entry.doctorId
          ? { ...e, ...entry }
          : e,
      );
    } else {
      this.cloudScheduleEntries = [...this.cloudScheduleEntries, entry];
    }
    this.notifyListeners();
    try {
      const { data, error } = await supabase
        .from("cloud_schedule_entries")
        .upsert(
          {
            date: entry.date,
            doctor_id: entry.doctorId,
            assistant_ids: entry.assistantIds,
            proofreader_user_id: entry.proofreaderUserId ?? null,
          },
          { onConflict: "date, doctor_id" },
        )
        .select();

      if (error) {
        console.error(
          "[Store] upsertCloudScheduleEntry Supabase Error:",
          error,
        );
        throw error;
      }

      console.log("[Store] upsertCloudScheduleEntry Success:", data);

      // 記錄操作日誌
      const doctor = this.doctors.find((d) => d.id === entry.doctorId);
      this.logOperation("update", "cloud_schedule", {
        date: entry.date,
        personId: entry.doctorId,
        personName: doctor?.name || entry.doctorId,
        note: `助理: ${entry.assistantIds?.join(", ") || "無"}, 校對: ${entry.proofreaderUserId || "無"}`,
      });

      // Update local ID if we got one back
      if (data && data[0]) {
        const saved = data[0];
        this.cloudScheduleEntries = this.cloudScheduleEntries.map((e) =>
          e.date === saved.date && e.doctorId === saved.doctor_id
            ? { ...e, id: saved.id }
            : e,
        );
        this.notifyListeners();
      }
    } catch (e: any) {
      console.error("[Store] upsertCloudScheduleEntry Catch Error:", e);
      throw e;
    }
  }

  // ── 影像雲班表輔助：醫師異動時自動清除助理與校對 ──────────

  /** 當醫師改班，將原本安排的助理和校對清除 */
  private async clearCloudScheduleHelpers(date: string, doctorId: string) {
    const existingEntry = this.cloudScheduleEntries.find(
      (e) => e.date === date && e.doctorId === doctorId,
    );
    if (existingEntry) {
      const updatedEntry = {
        ...existingEntry,
        assistantIds: [],
        proofreaderUserId: undefined,
      };

      // 更新本地
      this.cloudScheduleEntries = this.cloudScheduleEntries.map((e) =>
        e.date === date && e.doctorId === doctorId ? updatedEntry : e,
      );
      this.notifyListeners();

      // 若原本資料庫已有紀錄，直接更新為空
      if (existingEntry.id) {
        try {
          await supabase
            .from("cloud_schedule_entries")
            .update({
              assistant_ids: [],
              proofreader_user_id: null,
            })
            .eq("id", existingEntry.id);
        } catch (e) {
          console.error("[Store] clearCloudScheduleHelpers fail:", e);
        }
      }
    }
  }

  /** 當醫師取消排班或變更為禁排，將影像雲班表完全刪除 */
  public async deleteCloudScheduleEntry(date: string, doctorId: string) {
    const existingEntry = this.cloudScheduleEntries.find(
      (e) => e.date === date && e.doctorId === doctorId,
    );
    if (existingEntry) {
      this.cloudScheduleEntries = this.cloudScheduleEntries.filter(
        (e) => !(e.date === date && e.doctorId === doctorId),
      );
      this.notifyListeners();

      if (existingEntry.id) {
        try {
          await supabase
            .from("cloud_schedule_entries")
            .delete()
            .eq("id", existingEntry.id);
        } catch (e) {
          console.error("[Store] deleteCloudScheduleEntry fail:", e);
        }
      }
    }
  }

  private async loadCloudScheduleData(startDate:string,endDate:string,assertActor:()=>void){
    const [assistants,entries]=await Promise.all([
      this.fetchPaginated('report_assistants'),
      this.fetchPaginated('cloud_schedule_entries',q=>q.gte('date',startDate).lte('date',endDate).order('id')),
    ]);
    assertActor();
    if(assistants.error||entries.error)throw new Error(`影像雲資料載入失敗：${assistants.error?.message||entries.error?.message}`);
    this.reportAssistants=assistants.data.map((row:any)=>({id:row.id,name:row.name,color:row.color,isActive:row.is_active}));
    this.cloudScheduleEntries=[...this.cloudScheduleEntries.filter(row=>row.date<startDate||row.date>endDate),...entries.data.map((row:any)=>({id:row.id,date:row.date,doctorId:row.doctor_id,assistantIds:row.assistant_ids||[],proofreaderUserId:row.proofreader_user_id}))];
  }

  getStationNote(date: string, station: string): string {
    const key = `${date}_${station}`;
    return this.settings.stationNotes?.[key] || "";
  }

  async setStationNote(date: string, station: string, note: string) {
    if (!this.settings.stationNotes) {
      this.settings.stationNotes = {};
    }
    const key = `${date}_${station}`;
    if (note.trim() === "") {
      delete this.settings.stationNotes[key];
    } else {
      this.settings.stationNotes[key] = note;
    }
    await this.saveSettings();
  }
}

export const db = new Store();
