/** Shared validation for the supervisor's explanation; kept separate from the applicant's reason. */
export function normalizeLeaveRejectionReason(reason: string | undefined): string {
 const text=(reason||'').trim();
 if(!text||Array.from(text).length>500)throw new Error('請填寫 1～500 字的駁回原因。');
 return text;
}
