export function beginReportExport(ready:boolean,error:string,readToken:()=>string){
 if(error)throw new Error(`資料尚未完整，暫停匯出：${error}`);
 if(!ready)throw new Error('統計期間資料尚未完整讀取，請完成讀取後再匯出或複製。');
 const token=readToken();
 return ()=>{if(readToken()!==token)throw new Error('匯出期間資料或統計範圍已變動，已取消匯出。請核對畫面後重新操作。');};
}
export const reportReadLabel=(checkedAt:string)=>`資料讀取確認：${new Date(checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}`;
