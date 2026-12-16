import { describe, expect, it } from "vitest";
import { UserRole } from "../types";
import { isProtectedEditorRole, requiresSupabaseLogin } from "./supabaseAuth";

describe("Supabase login and protected editor roles", () => {
  it("requires secure login for health management without granting radiographer editor rights", () => {
    for (const role of [UserRole.HM_SUPERVISOR, UserRole.HM_STAFF]) {
      expect(requiresSupabaseLogin(role)).toBe(true);
      expect(isProtectedEditorRole(role)).toBe(false);
    }
    for (const role of [UserRole.SUPERVISOR, UserRole.SYSTEM_ADMIN]) {
      expect(requiresSupabaseLogin(role)).toBe(true);
      expect(isProtectedEditorRole(role)).toBe(true);
    }
    for (const role of [UserRole.VIEWER, UserRole.RADIOGRAPHER_STAFF]) {
      expect(requiresSupabaseLogin(role)).toBe(false);
      expect(isProtectedEditorRole(role)).toBe(false);
    }
  });
});

it('requires authenticated identity for permission-based physician editors without radiographer privileges',()=>{
 for(const role of [UserRole.PHYSICIAN_ADMIN,UserRole.VIEWER]){
  expect(requiresSupabaseLogin({role,permissions:['physician_edit']})).toBe(true);
  expect(isProtectedEditorRole(role)).toBe(false);
 }
 expect(requiresSupabaseLogin({role:UserRole.PHYSICIAN_ADMIN,permissions:[]})).toBe(false);
 expect(requiresSupabaseLogin({role:UserRole.PHYSICIAN_ADMIN})).toBe(true);
 expect(requiresSupabaseLogin({role:UserRole.VIEWER,permissions:[]})).toBe(false);
});

it('does not let a permission-based editor silently use anonymous database access',async()=>{
 const {signInProtectedEditor}=await import('./supabaseAuth');
 await expect(signInProtectedEditor({role:UserRole.PHYSICIAN_ADMIN,permissions:['physician_edit']} as any,'unused')).rejects.toThrow('尚未完成安全登入設定');
});
