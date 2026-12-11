export function sanitizeDiagnosticMessage(value: string): string {
  return value.slice(0, 4000)
    .replace(/Bearer\s+\S+/gi, 'Bearer [已隱藏]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[已隱藏憑證]')
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/g, '[已隱藏金鑰]')
    .replace(/https?:\/\/[^\s<>"']+/g, url => {
      try { const parsed = new URL(url); return parsed.origin + parsed.pathname; }
      catch { return '[網址已隱藏]'; }
    });
}
export function formatErrorDiagnostics(error: unknown, context: {time: string; userAgent: string; pathname: string}) {
  const message = error instanceof Error ? error.message :
    typeof error === 'string' ? error : '未取得錯誤訊息';
  const name = error instanceof Error ? error.name : 'Error';
  // Never include the full URL, session, account, form values or component props.
  const path = context.pathname.split(/[?#]/)[0];
  return ['排班系統錯誤資訊', `時間：${context.time}`, `頁面：${path}`,
    `瀏覽器：${context.userAgent}`, `錯誤類型：${name}`,
    `錯誤訊息：${sanitizeDiagnosticMessage(message)}`].join('\n');
}
