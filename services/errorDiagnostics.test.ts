import {expect,it} from 'vitest';
import {formatErrorDiagnostics,sanitizeDiagnosticMessage} from './errorDiagnostics';
const context={time:'2026-12-11T12:00:00Z',pathname:'/schedule/?token=private#patient',userAgent:'iPhone; CPU iPhone OS 17_7 like Mac OS X; Safari'};
it('preserves useful error text and browser version without page query parameters',()=>{
 const text=formatErrorDiagnostics(new RangeError('nonSundayCount must be a non-negative integer'),context);
 expect(text).toContain('RangeError');expect(text).toContain('nonSundayCount');expect(text).toContain('OS 17_7');expect(text).toContain('頁面：/schedule/');expect(text).not.toContain('token=');expect(text).not.toContain('#patient');
});
it('redacts URL credentials, queries, fragments and bearer tokens',()=>{
 const text=sanitizeDiagnosticMessage('Failed https://user:password@example.com/page?secret=123#private Bearer supersecret');
 expect(text).toContain('https://example.com/page');for(const value of ['password','secret=123','private','supersecret'])expect(text).not.toContain(value);
});
it('redacts raw JWTs and secret keys, and bounds copied error length',()=>{
 const text=sanitizeDiagnosticMessage('eyJabc.abcdef.ghijk sb_secret_abcdef');expect(text).not.toContain('eyJabc');expect(text).not.toContain('sb_secret_');expect(sanitizeDiagnosticMessage('a'.repeat(10000))).toHaveLength(4000);
});
it('does not serialize arbitrary thrown objects or their form/session data',()=>{
 const text=formatErrorDiagnostics({token:'secret',patient:'private'},context);expect(text).toContain('未取得錯誤訊息');expect(text).not.toContain('secret');expect(text).not.toContain('private');
});
