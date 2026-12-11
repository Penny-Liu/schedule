import React,{useState} from 'react';
import {copyTextToClipboard} from '../../services/clipboard';
import {formatErrorDiagnostics,sanitizeDiagnosticMessage} from '../../services/errorDiagnostics';
function ErrorScreen({error}:{error:Error|null}) {
  const [copyStatus,setCopyStatus]=useState('');
  const [diagnostics]=useState(()=>formatErrorDiagnostics(error,{
    time:new Date().toISOString(),
    pathname:typeof location==='undefined'?'':location.pathname,
    userAgent:typeof navigator==='undefined'?'未提供':navigator.userAgent,
  }));
  const copy=async()=>{
    try{setCopyStatus(await copyTextToClipboard(diagnostics)?'錯誤資訊已複製，可貼給系統管理員。':'無法自動複製，請選取下方資訊複製或保留畫面。');}
    catch{setCopyStatus('無法自動複製，請選取下方資訊複製或保留畫面。');}
  };
  return <main className="min-h-screen bg-red-50 p-5 flex items-center justify-center text-slate-800"><section role="alert" className="w-full max-w-xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm space-y-4">
    <h1 className="text-xl font-bold text-red-800">畫面暫時無法開啟</h1>
    <p className="text-sm">請先複製錯誤資訊，再重新整理 App。若持續發生，請將資訊提供給系統管理員。</p>
    <p className="break-words rounded-lg bg-red-50 p-3 text-sm text-red-800">{sanitizeDiagnosticMessage(error?.message||'未取得錯誤訊息')}</p>
    <div className="flex flex-wrap gap-3"><button type="button" onClick={copy} className="rounded-lg bg-slate-800 px-4 py-2 text-white">複製錯誤資訊</button><button type="button" onClick={()=>window.location.reload()} className="rounded-lg border px-4 py-2">重新整理 App</button></div>
    <p role="status" aria-live="polite" className="text-sm">{copyStatus}</p>
    <details><summary className="cursor-pointer text-sm font-semibold">查看錯誤資訊</summary><textarea aria-label="錯誤資訊" readOnly value={diagnostics} className="mt-2 w-full h-52 rounded-lg border p-3 text-xs"/></details>
    <p className="text-xs text-slate-500">資訊僅供你手動複製，不會自動上傳；不讀取帳號或申請表內容。</p>
  </section></main>;
}
export default class AppErrorBoundary extends React.Component<{children:React.ReactNode},{hasError:boolean;error:Error|null}> {
  state={hasError:false,error:null as Error|null};
  static getDerivedStateFromError(error:unknown){return {hasError:true,error:error instanceof Error?error:new Error(typeof error==='string'?error:'未取得錯誤訊息')};}
  componentDidCatch(error:Error,errorInfo:React.ErrorInfo){console.error('Uncaught error:',error,errorInfo);}
  render(){return this.state.hasError?<ErrorScreen error={this.state.error}/>:this.props.children;}
}
