import { PERMISSIONS, type User } from '../types';
/** Display preference only; does not grant editing or access to the schedule itself. */
export function canViewUltrasoundOrders(user: Pick<User, 'permissions'>): boolean {
  return !user.permissions?.includes(PERMISSIONS.HIDE_ULTRASOUND_ORDERS);
}
export function setUltrasoundOrderVisibility(permissions: string[], visible: boolean): string[] {
  const next = permissions.filter(permission => permission !== PERMISSIONS.HIDE_ULTRASOUND_ORDERS);
  return visible ? next : [...next, PERMISSIONS.HIDE_ULTRASOUND_ORDERS];
}
