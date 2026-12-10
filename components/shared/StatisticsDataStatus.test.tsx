import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import StatisticsDataStatus from './StatisticsDataStatus';
it('separates loading and read failures from a confirmed zero',()=>{
 expect(renderToStaticMarkup(<StatisticsDataStatus days={[]} loading/>)).toContain('讀取中');
 expect(renderToStaticMarkup(<StatisticsDataStatus days={[]} error="連線失敗"/>)).toContain('讀取失敗');
 const html=renderToStaticMarkup(<StatisticsDataStatus days={[{date:'2026-11-30',ready:false,zero:true},{date:'2026-12-01',ready:true,zero:true,syncedAt:'2026-12-10T01:00:00Z'}]}/>);
 expect(html).toContain('數值為零 1 天');expect(html).toContain('未同步／未完整 1 天');expect(html).toContain('2026-11-30');expect(html).toContain('2026-12-01');
});
