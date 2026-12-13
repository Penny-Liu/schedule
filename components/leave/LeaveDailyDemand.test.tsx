import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import LeaveDailyDemand from './LeaveDailyDemand';
it('renders separate MR and US pairs plus expandable examination details',()=>{
 const html=renderToStaticMarkup(<LeaveDailyDemand campus="beitou" stats={{beitou_clients:25,beitou_bmd:7,beitou_cta:4,beitou_mr:15,beitou_mr_orders:31,beitou_ultrasound:22,beitou_ultrasound_fibrosis:4,beitou_ultrasound_heart:3}}/>);
 expect(html).toContain('MR客戶 15，醫令 31');expect(html).toContain('US醫令 18，心超 3');expect(html.split('<details')[0]).toContain('>BMD<');expect(html.split('<details')[0]).toContain('>7<');expect(html.split('<details')[0]).not.toContain('>CT<');expect(html.split('<details')[0]).toContain('>CTA<');expect(html.split('<details')[0]).toContain('>4<');expect(html).toContain('<details');expect(html).toContain('MR 大男');expect(html).toContain('未登錄');
});
it('respects ultrasound visibility and does not invent Dazhi MR/CT counts',()=>{
 const html=renderToStaticMarkup(<LeaveDailyDemand campus="dazhi" showUltrasound={false} stats={{dazhi_clients:0,dazhi_ultrasound:22,dazhi_ultrasound_heart:3}}/>);
 expect(html).not.toMatch(/US|心超|肝纖|MR|CTA/);expect(html).toContain('GI');expect(html).toContain('>0<');expect(html).toContain('—');
});
