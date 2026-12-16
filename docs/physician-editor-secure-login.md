# 醫師排班編輯帳號的安全登入

`save_department_shift_changes(text,jsonb,jsonb)` 僅開放 authenticated 執行，函式內仍查核 public.users 的角色、physician_edit 權限與對應規則。系統管理員能儲存、部分已勾編輯醫師排班帳號失敗，是因為後者仍走舊登入，沒有 Supabase Auth 身分／工作階段，而不是手機瀏覽器差異。

登入判斷改為接收完整帳號，將明確 physician_edit 與既有 PHYSICIAN_ADMIN／SCHEDULER 無自訂權限的預設編輯帳號納入安全登入。isProtectedEditorRole 維持只涵蓋放射師主管與系統管理員，不賦予放射師編輯權限。資料庫函式與院區限制不調整，也不開放 anon 執行。

可執行只讀預檢：

```
npm run auth:migrate -- --roles=PHYSICIAN_ADMIN --physician-editors-only
```

兩個有 physician_edit 的帳號已在使用者同意後完成同專案 Auth 連結，並通過各自的安全登入與空異動 RPC 權限驗證。遷移腳本可透過 --physician-editors-only 限定範圍，初始與結尾驗證使用相同範圍；套用仍需要 --apply --confirm-existing-passwords。操作不得輸出密碼、使用預設密碼替換、把帳號改成 SYSTEM_ADMIN 或開放匿名函式。

完成連結與部署後，相關同仁需登出再登入取得自己的安全工作階段；不會自動重送先前失敗的排班草稿。
