import {subscribeLiveAccess} from "./services/liveAccessUpdates";
import {accessiblePageAfterUpdate} from "./services/navigationAccess";
import ErrorBoundary from './components/shared/AppErrorBoundary';
import {setReadDiagnostics,clearReadDiagnostics} from './services/readDiagnostics';
import {bindPageLifecycle} from "./services/pageLifecycle";
import {dataUserKey,landingPage} from "./services/pageDataPlan";
import React, { lazy, Suspense, useState, useEffect } from "react";
import { AdministrativeCategory, User, LeaveStatus, PERMISSIONS, UserRole } from "./types";
import Sidebar from "./components/Sidebar";
import LoginPage from "./pages/LoginPage";
import { db } from "./services/store";
import { AlertTriangle, Loader2 } from "lucide-react";
import ChangePasswordPage from "./pages/ChangePasswordPage";
import { isPasswordMigrationReadyForRole } from "./services/passwordPolicy.mjs";
import { signOutSupabaseAuth } from "./services/supabaseAuth";
import { isDeveloperSandboxActive, startDeveloperSandbox } from "./services/developerSandbox";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const LeavePage = lazy(() => import("./pages/LeavePage"));
const StaffPage = lazy(() => import("./pages/StaffPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const StatisticsPage = lazy(() => import("./pages/StatisticsPage"));
const DoctorManagerPage = lazy(() => import("./pages/DoctorManagerPage"));
const PhysicianSchedulePage = lazy(() => import("./pages/PhysicianSchedulePage"));
const PhysicianSettingsPage = lazy(() => import("./pages/PhysicianSettingsPage"));
const DoctorStatisticsPage = lazy(() => import("./pages/DoctorStatisticsPage"));
const CloudSchedulePage = lazy(() => import("./pages/CloudSchedulePage"));
const HealthMgmtPage = lazy(() => import("./pages/HealthMgmtPage"));
const AdministrativeSchedulePage = lazy(() => import("./pages/AdministrativeSchedulePage"));
const MeetingRoomPage = lazy(() => import("./pages/MeetingRoomPage"));
const GenePage = lazy(() => import("./pages/GenePage"));
const SkillDashboardPage = lazy(() => import("./pages/SkillDashboardPage"));
const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  useEffect(()=>{setReadDiagnostics(false);clearReadDiagnostics();},[currentUser?.id,currentUser?.role,currentUser?.authUserId]);
  const [currentPage, setCurrentPage] = useState("dashboard");
  const [isLoading, setIsLoading] = useState(true);
  const [readyPageKey,setReadyPageKey]=useState("");
  const [pageError,setPageError]=useState("");
  const [pageAttempt,setPageAttempt]=useState(0);
  const [recoveryStatus,setRecoveryStatus]=useState(db.getPageRecoveryStatus());
  const [pageLoadStatus,setPageLoadStatus]=useState(db.getPageLoadStatus("dashboard"));
  useEffect(()=>{
    const refresh=()=>{const status=db.getPageLoadStatus(currentPage);setPageLoadStatus(previous=>JSON.stringify(previous)===JSON.stringify(status)?previous:status);const recovery=db.getPageRecoveryStatus();setRecoveryStatus(previous=>JSON.stringify(previous)===JSON.stringify(recovery)?previous:recovery);};
    refresh();return db.subscribe(refresh);
  },[currentPage]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessNotice,setAccessNotice]=useState('');
  useEffect(()=>{
    if(!currentUser)return;
    return subscribeLiveAccess(db,currentUser,latest=>{
      setReadyPageKey('');setPageError('');setCurrentUser(latest);
      setCurrentPage(page=>accessiblePageAfterUpdate(latest,page));
      setAccessNotice('你的權限已更新，已依最新設定重新載入畫面。');
    });
  },[currentUser]);


  // Init Data from Supabase & Auto-Refresh Setup
  useEffect(() => {
    let disposed = false;
    let removeResumeListener: (() => Promise<void>) | undefined;
    const init = async () => {
      try {
        await db.initializeAuthData();
        if (!disposed) setAuthError(db.authLoadError);
      } catch (error) {
        if (!disposed) setAuthError(error instanceof Error ? error.message : "無法載入登入資料");
      } finally {
        if (!disposed) setIsLoading(false);
      }
    };
    init();

    const lifecycle=bindPageLifecycle(window,document,navigator,{activity:(visible,online)=>db.setPageActivity(visible,online),recover:()=>{void db.requestPageRecovery('focus');}});
    // StrictMode and remounts must not leave duplicate native resume listeners.
    import("@capacitor/app").then(async ({ App: CapApp }) => {
      if (disposed) return;
      const listener = await CapApp.addListener("appStateChange", ({ isActive }) => {
        if(!disposed)lifecycle.native(isActive);
      });
      if (disposed) await listener.remove();
      else removeResumeListener = () => listener.remove();
    }).catch(error => console.warn("Unable to register app resume listener", error));
    return () => {
      disposed = true;lifecycle.dispose();db.setPageActivity(false);
      void removeResumeListener?.();
    };
  }, []);

  const handleLogin = async (user: User) => {
    startDeveloperSandbox(user);
    setIsLoading(true);
    setCurrentUser(user);
    db.currentUser = user;

    // During the legacy-to-Auth transition, weak-password users may authenticate
    // only far enough to replace their password. Do not load application data yet.
    if (user.mustChangePassword || !isPasswordMigrationReadyForRole(user.password, user.role)) {
      setIsLoading(false);
      return;
    }
    
    const page=landingPage(user);
    setCurrentPage(page);setReadyPageKey("");setPageError("");
    try {
      await db.initializeDataForUser(user,false,page);
      setReadyPageKey(`${dataUserKey(user)}:${page}`);
    } catch (error) {
      setPageError(error instanceof Error?error.message:"畫面資料載入失敗");
    }
    setIsLoading(false);
  };

  useEffect(()=>{
    if(!currentUser||isLoading||currentUser.mustChangePassword||!isPasswordMigrationReadyForRole(currentUser.password,currentUser.role))return;
    const key=`${dataUserKey(currentUser)}:${currentPage}`;
    if(readyPageKey===key)return;
    let active=true;setPageError("");
    db.initializeDataForUser(currentUser,false,currentPage).then(()=>{if(active)setReadyPageKey(key);}).catch(error=>{if(active)setPageError(error.message||"畫面資料載入失敗");});
    return()=>{active=false;};
  },[currentUser,currentPage,isLoading,pageAttempt,readyPageKey,recoveryStatus.lastSuccess]);

  const handleLogout = async () => {
    if (isDeveloperSandboxActive()) {
      // Reload clears both the simulation journal and all module caches.
      window.location.reload();
      return;
    }
    await signOutSupabaseAuth();
    db.logout();
    setCurrentUser(null);
  };

  // --- Notification Logic ---
  const [hasPendingLeaves, setHasPendingLeaves] = useState(false);

  useEffect(() => {
    if (!currentUser) return;

    const checkNotifications = () => {
      const leaves = db.getLeaves();
      let hasPending = false;

      if (
        currentUser.role === "SUPERVISOR" ||
        currentUser.role === "SYSTEM_ADMIN"
      ) {
        // Supervisor: Check for any PENDING leaves
        hasPending = leaves.some((l) => l.status === LeaveStatus.PENDING);
      }

      if (!hasPending) {
        // All Users: Check for Swap requests needing their agreement
        hasPending = leaves.some(
          (l) =>
            l.targetUserId === currentUser.id && l.targetApproval === "PENDING",
        );
      }

      setHasPendingLeaves(hasPending);
    };

    // Initial check
    checkNotifications();

    // Subscribe to store updates
    const unsubscribe = db.subscribe(checkNotifications);
    return () => unsubscribe();
  }, [currentUser]);

  if (isLoading) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-gray-50 text-gray-500">
        <Loader2 size={48} className="animate-spin text-teal-600 mb-4" />
        <p className="text-lg font-medium">系統載入中...</p>
        <p className="text-sm">正在從資料庫同步最新排班資訊</p>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-red-50 px-6 text-center">
        <AlertTriangle size={48} className="text-red-600 mb-4" />
        <h1 className="text-xl font-bold text-red-900 mb-2">無法載入登入資料</h1>
        <p className="text-sm text-red-700 max-w-xl mb-6">{authError}</p>
        <button
          type="button"
          className="rounded-lg bg-red-700 px-4 py-2 text-white hover:bg-red-800"
          onClick={() => window.location.reload()}
        >
          重新載入
        </button>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} />;
  }

  // FORCE PASSWORD CHANGE CHECK
  if (
    currentUser.mustChangePassword ||
    !isPasswordMigrationReadyForRole(currentUser.password, currentUser.role)
  ) {
    return (
      <ChangePasswordPage
        currentUser={currentUser}
        onPasswordChanged={handleLogin}
        onLogout={handleLogout}
      />
    );
  }

  const renderPage = () => {
    switch (currentPage) {
      case "dashboard":
        return <DashboardPage currentUser={currentUser} />;
      case "statistics":
        return <StatisticsPage currentUser={currentUser} />;
      case "leave":
        return <LeavePage currentUser={currentUser} />;
      case "staff":
        return <StaffPage currentUser={currentUser} />;
      case "settings":
        return <SettingsPage currentUser={currentUser} />;
      case "doctors":
        return <DoctorManagerPage currentUser={currentUser} />;
      case "doctor_statistics":
        return <DoctorStatisticsPage currentUser={currentUser} />;
      case "physician_settings":
        return <PhysicianSettingsPage currentUser={currentUser} />;
      case "physician_schedule":
        return <PhysicianSchedulePage currentUser={currentUser} />;
      case "cloud_schedule":
        if (!currentUser.permissions?.includes(PERMISSIONS.VIEW_CLOUD_SCHEDULE)) {
          return <PhysicianSchedulePage currentUser={currentUser} />;
        }
        return <CloudSchedulePage currentUser={currentUser} />;
      case "health_mgmt":
        return <HealthMgmtPage key="hm-schedule" currentUser={currentUser} />;
      case "health_mgmt_statistics":
        if(currentUser.role!==UserRole.SYSTEM_ADMIN&&!currentUser.permissions?.includes(PERMISSIONS.VIEW_HEALTH_MGMT))return <div className="p-6">權限不足</div>;
        return <HealthMgmtPage key="hm-statistics" currentUser={currentUser} section="statistics" />;
      case "administrative_schedule":
        return (
          <AdministrativeSchedulePage
            currentUser={currentUser}
            categories={[
              AdministrativeCategory.CUSTOMER_SERVICE,
              AdministrativeCategory.GENERAL_AFFAIRS,
              AdministrativeCategory.IT,
              AdministrativeCategory.REPORTING,
              AdministrativeCategory.ADMIN,
            ]}
            title="行政排班管理"
          />
        );
      case "gene_schedule":
        return (
          <AdministrativeSchedulePage
            currentUser={currentUser}
            categories={[AdministrativeCategory.GENE, AdministrativeCategory.GENE_H]}
            title="基因排班管理"
          />
        );
      case "meeting_room":
        if (!currentUser.permissions?.includes(PERMISSIONS.VIEW_MEETING_ROOM)) {
          return <PhysicianSchedulePage currentUser={currentUser} />;
        }
        return <MeetingRoomPage currentUser={currentUser} />;
      case "gene":
        return <GenePage currentUser={currentUser} />;
      case "skill_dashboard":
        return <SkillDashboardPage currentUser={currentUser} />;
      default:
        return <DashboardPage currentUser={currentUser} />;
    }
  };

  return (
    <ErrorBoundary>
      <div className="flex flex-col h-screen bg-gray-50 text-gray-900 font-sans overflow-hidden">
        {isDeveloperSandboxActive() && (
          <div role="status" className="shrink-0 bg-amber-100 text-amber-950 border-b border-amber-300 px-4 py-2 text-sm">
            <strong>開發沙盒｜本機模擬</strong>　除本人個人密碼會正式儲存外，新增、修改、刪除僅在本次操作生效。重新整理或登出即清除模擬資料；對外同步與上傳停用。
          </div>
        )}
        {/* Top Navigation */}
        <Sidebar
          currentUser={currentUser}
          onNavigate={setCurrentPage}
          currentPage={currentPage}
          onLogout={handleLogout}
          hasPendingLeaves={hasPendingLeaves}
        />

        {recoveryStatus.error&&recoveryStatus.blocked&&<div role="status" className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{recoveryStatus.error}<button type="button" className="ml-3 underline" onClick={()=>void db.requestPageRecovery('manual')}>重新核對</button></div>}
        {accessNotice&&<div role="status" className="shrink-0 border-b border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">{accessNotice}<button type="button" className="ml-3 underline" onClick={()=>setAccessNotice('')}>關閉</button></div>}
        {/* Main Content Area */}
        <main className="flex-1 overflow-hidden relative">
          <div className="h-full" inert={recoveryStatus.refreshing||Boolean(recoveryStatus.error&&!recoveryStatus.blocked)}>
          <Suspense
            fallback={
              <div className="h-full w-full flex items-center justify-center bg-gray-50 text-gray-500">
                <Loader2 size={36} className="animate-spin text-teal-600" />
              </div>
            }
          >
            {readyPageKey===`${dataUserKey(currentUser)}:${currentPage}`?renderPage():<div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-slate-600"><p role={pageError?"alert":"status"}>{pageError||"正在載入此畫面需要的資料…"}</p>{pageError&&<button type="button" onClick={()=>setPageAttempt(value=>value+1)} className="rounded-lg bg-teal-700 px-4 py-2 text-white">重新載入此畫面</button>}</div>}
          </Suspense>
          </div>
          {recoveryStatus.refreshing&&!recoveryStatus.error&&<div className="absolute inset-0 z-[60] cursor-wait bg-transparent" aria-busy="true"><p role="status" className="mx-auto mt-3 w-fit rounded-full border border-teal-200 bg-white px-4 py-2 text-xs text-teal-800 shadow-sm">正在核對最新資料，完成後即可操作…</p></div>}
          {recoveryStatus.error&&!recoveryStatus.blocked&&<div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-white/95 p-6 text-slate-700"><p role={recoveryStatus.error?'alert':'status'}>{recoveryStatus.error||'正在核對目前畫面資料…'}</p>{recoveryStatus.error&&<div className="flex gap-3"><button type="button" onClick={()=>void db.requestPageRecovery('manual')} className="rounded-lg bg-teal-700 px-4 py-2 text-white">重新核對</button><button type="button" onClick={()=>void handleLogout()} className="rounded-lg border px-4 py-2">重新登入</button></div>}</div>}
          {readyPageKey===`${dataUserKey(currentUser)}:${currentPage}`&&!recoveryStatus.refreshing&&(pageLoadStatus.pending>0||pageLoadStatus.error)&&<div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-white/95 p-6 text-slate-700"><p role={pageLoadStatus.error?"alert":"status"}>{pageLoadStatus.error||"正在讀取所選月份與週期，請稍候…"}</p>{pageLoadStatus.error&&pageLoadStatus.pending===0&&<button type="button" onClick={()=>void db.loadDataForMonth(pageLoadStatus.year,pageLoadStatus.month,{requireComplete:true,page:currentPage}).catch(()=>{})} className="rounded-lg bg-teal-700 px-4 py-2 text-white">重新讀取這個月份</button>}</div>}
        </main>
      </div>
    </ErrorBoundary>
  );
};

export default App;
