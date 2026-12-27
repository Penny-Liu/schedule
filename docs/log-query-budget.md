# Log Query 查核預算

Log Query 是閱讀日誌時掃描的資料量；Log Ingestion 是系統收集的新日誌量，兩者與資料庫大小、App 查詢回應大小及 Egress 分開。回傳少量分組結果不代表只掃描少量日誌。

2026-12-27 為定位版本衝突重試曾多次查近 24 小時日誌，這些管理查核本身會增加 Log Query。無法僅憑 Dashboard 的 15.27 GB 將全部用量歸因給 App 或某次查詢。

後續維護：

- 停止週期性掃描或長時間開啟 Logs Explorer 自動刷新。
- 已知問題先用程式碼與短小的資料庫 metadata 查核；測試用隔離 PostgreSQL，避免反覆查正式日誌。
- 必須看日誌時，先選明確服務及短時間窗，以一次聚合涵蓋所需欄位；擴大範圍前確認必要性。
- 驗證上線以 workflow、正式站資源及結構核對為主，不為了確認成功而反覆掃描整天日誌。
- 用量頁按小時更新；已掃描／已收集的用量不會因修正而倒扣。

第四、第五批未加入任何 Logs Explorer／Management Logs API 呼叫；App 本機讀取診斷也不是遠端日誌掃描。

官方：https://supabase.com/docs/guides/platform/manage-your-usage/logs-query
