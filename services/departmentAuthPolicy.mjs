/** Matches physician edit eligibility in save_department_shift_changes; never grants editor rights. */
export function needsPhysicianSecureLogin(user) {
 return Boolean(user?.permissions?.includes('physician_edit')) ||
  (user?.permissions == null && ['PHYSICIAN_ADMIN','SCHEDULER'].includes(user?.role));
}

/** Authentication requirement only; database permissions and campus checks still apply. */
export function needsHealthMgmtSecureLogin(user) {
 const permissions = user?.permissions ?? [];
 return permissions.includes('health_mgmt_edit') || permissions.includes('anesthesia_edit') ||
  (Boolean(user?.isHealthMgmt ?? user?.is_health_mgmt) &&
   (permissions.includes('staff_edit') || permissions.includes('settings_edit')));
}
