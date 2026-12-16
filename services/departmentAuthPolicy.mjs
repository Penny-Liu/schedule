/** Matches physician edit eligibility in save_department_shift_changes; never grants editor rights. */
export function needsPhysicianSecureLogin(user) {
 return Boolean(user?.permissions?.includes('physician_edit')) ||
  (user?.permissions == null && ['PHYSICIAN_ADMIN','SCHEDULER'].includes(user?.role));
}
