import { isWaypoint } from '@baser/navigation';
import React, { useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { useNavigationStore } from '../store/useNavigationStore';
import { cases, outcomes, parseTrial, trialCsv, type Trial } from '../lib/web-trial';
import { supportsVoiceInput } from '../services/voice-input';
import SupabaseService from '../services/SupabaseService';
import VoiceService from '../services/VoiceService';
import { getInterfaceTheme } from './BlindInterface';

const key = 'baser.field.web.session.v1';
let memory: Trial | undefined;
function restore(){
  if(memory) return memory;
  try { return parseTrial(sessionStorage.getItem(key)); } catch { return parseTrial(null); }
}

export default function FieldSession(){
  const router=useRouter();
  const formId=React.useId();
  const {language,setLanguage,isHighContrast,isMuted,toggleMute}=useNavigationStore();
  const ar=language==='ar';
  const t=(a:string,b:string)=>ar?a:b;
  const theme=getInterfaceTheme(isHighContrast);
  const [state,setState]=useState(restore);
  const [temporary,setTemporary]=useState(false);
  const [count,setCount]=useState<number|null>(null);
  const [attempt,retry]=useState(0);
  const [message,setMessage]=useState('');
  const [cap,setCap]=useState({voice:false,camera:false,location:false});
  useFocusEffect(React.useCallback(()=>{
    setState(restore());
    setMessage('');
    return ()=>VoiceService.stop();
  },[]));
  useFocusEffect(React.useCallback(()=>{
    setCap({voice:supportsVoiceInput(),camera:!!navigator.mediaDevices?.getUserMedia,location:!!navigator.geolocation});
    let current=true;
    setCount(null);
    SupabaseService.getNavigationPoints().then(points=>{if(current)setCount(points.filter(p => !isWaypoint(p)).length);})
      .catch(()=>{if(current)setCount(0);});
    const online=()=>retry(value=>value+1);
    const offline=()=>{ current=false; setCount(0); };
    window.addEventListener('online',online);
    window.addEventListener('offline',offline);
    return ()=>{
      current=false;
      window.removeEventListener('online',online);
      window.removeEventListener('offline',offline);
    };
  },[attempt]));

  function update(patch:Partial<Trial>){
    memory={...state,...patch};
    setState(memory);setMessage('');
    try {sessionStorage.setItem(key,JSON.stringify(memory));setTemporary(false);}
    catch {setTemporary(true);}
  }
  function download(){
    const now=new Date().toISOString();
    const url=URL.createObjectURL(new Blob([trialCsv(state,ar,now)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');
    a.download='Baser-web-'+now.replace(/[:.]/g,'-')+'.csv';a.href=url;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    setMessage(t('تحقق من حفظ ملف CSV في التنزيلات قبل إغلاق التبويب.','Check your downloads for the CSV before closing this tab.'));
  }
  function sound(){
    if(isMuted)toggleMute();
    void VoiceService.speak(t('مرحبًا بك في تجربة بصير على الويب. اختر وجهتك للمشي مع مرافق في الخارج. طلبات المساعدة متوقفة.','Welcome to the Baser web trial. Choose a destination to walk outdoors with a companion. Help requests are disabled.'),language);
  }
  const links=[
    ['/home',t('الأوامر الصوتية','Voice commands')],['/destination',t('البحث عن وجهة','Find a destination')],
    ['/qr-scanner',t('مسح رمز الموقع','Scan a card')],['/where-am-i',t('أين أنا؟','Where am I?')],
    ['/settings',t('إعدادات الوصول','Accessibility')],['/permissions',t('إعداد الأذونات','Permissions')],
  ] as const;
  const done=cases.filter(([id])=>!!state.results[id]).length;
  const passed=cases.filter(([id])=>state.results[id]==='pass').length;
  return <div className="pilot" dir={ar?'rtl':'ltr'} style={{overflowY:'auto',flex:1,minHeight:0,background:theme.background,color:theme.text}}>
    <style>{`
    .pilot *{box-sizing:border-box}
    .pilot main{width:min(100%,800px);margin:auto;padding:20px 16px 64px;font:17px/1.65 system-ui,sans-serif}
    .pilot h1,.pilot h2,.pilot p{margin:0 0 10px}.pilot h1{font-size:clamp(26px,5vw,38px);line-height:1.35}
    .pilot h2{font-size:22px}.pilot p{color:${theme.textMuted}}.pilot strong,.pilot small{color:${theme.accent}}
    .pilot .row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .pilot .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:10px}
    .pilot button,.pilot input,.pilot select,.pilot textarea{background:${theme.surface};border:1px solid ${theme.border};color:${theme.text};font:inherit;font-size:16px;padding:10px 13px;min-height:48px;border-radius:13px;max-width:100%}
    .pilot input,.pilot textarea{width:100%;display:block}.pilot label{font-weight:bold;min-width:0}
    .pilot button{cursor:pointer;font-weight:bold}.pilot .cta{background:${theme.accent};color:${theme.buttonText};border:none}
    .pilot :focus-visible{outline:3px solid ${theme.warning};outline-offset:3px}
    .pilot section{margin:18px 0;padding:18px;border:1px solid ${theme.borderSoft};background:${theme.backgroundRaised};border-radius:20px}
    .pilot .task{border-top:1px solid ${theme.border};padding:16px 0 4px}.pilot .task p{font-size:16px;margin-top:8px}
    .pilot progress{width:100%;height:12px;accent-color:${theme.accent};margin-bottom:12px}
    `}</style>
    <main>
      <div className="row"><strong>{t('بصير  /  تجربة الجامعة','Baser  /  Campus trial')}</strong>
        <button onClick={()=>{VoiceService.stop();setLanguage(ar?'en':'ar');}}>{t('English','العربية')}</button></div>
      <section>
        <h1>{t('جرّب بصير في الحرم الجامعي','Try Baser on campus')}</h1>
        <p>{t('اختر وجهتك ثم «تحديد موقعي واستكشاف الخريطة» لسماع المنعطفات وإعادة الحساب تلقائيًا. جرّب المشي في الخارج مع مرافق مبصر وأبقِ الصفحة مفتوحة. الطوارئ والبلاغات متوقفة.','Choose a destination and explore the map for turns and automatic rerouting. Walk outdoors with a sighted companion and keep this page open. Emergency requests and reports are disabled.')}</p>
        <button className="cta" style={{width:'100%',marginBottom:12}} onClick={()=>{VoiceService.stop();router.push('/destination');}}>{t('اختر وجهة للمشي بالصوت وGPS','Choose a destination for a GPS voice walk')}</button>
        <div className="row"><button onClick={sound}>{t('اختبار الصوت','Test sound')}</button>
        <strong role="status">{count===null?t('فحص الدليل…','Checking directory…'):count?t('الدليل متصل · '+count+' وجهة','Online · '+count+' destinations'):t('الدليل غير متاح','Directory unavailable')}</strong>
        {count===0&&<button onClick={()=>retry(attempt+1)}>{t('إعادة الفحص','Retry')}</button>}</div>
      </section>
      <nav aria-label={t('أدوات التجربة','Trial tools')} className="grid">
        {links.map(([path,label])=><button key={path} onClick={()=>{VoiceService.stop();router.push(path);}}>{label}</button>)}
      </nav>
      <p style={{fontSize:15,marginTop:12}}>{t('يتطلب البحث والمسح اتصالًا. قد يرسل المتصفح الكلام لخدمة التعرّف عند تشغيل الميكروفون.','Search and scans need internet. Your browser may send speech to its recognition service.')}</p>
      {!cap.voice&&<p>{t('لا يتوفر التعرّف الصوتي هنا. استخدم البحث بالكتابة.','Speech recognition unavailable. Use typed search.')}</p>}
      {!cap.camera&&<p>{t('الكاميرا غير متاحة في هذا المتصفح.','Camera unavailable in this browser.')}</p>}
      {!cap.location&&<p>{t('تحديد الموقع غير متاح.','Location unavailable.')}</p>}
      <section>
        <div className="row"><h2>{t('سجل الاختبار','Test record')}</h2><strong aria-live="polite">{t('سُجّل ','Recorded ')}{done} / {cases.length} · {t('نجح ','Passed ')}{passed}</strong></div>
        <progress aria-label={t('تقدّم التوثيق','Checks recorded')} value={done} max={cases.length}/>
        <p>{temporary?t('التخزين غير متاح. نزّل السجل قبل التحديث.','Storage unavailable. Download before reloading.'):t('النتائج يدوية وتبقى في هذا التبويب. نزّلها قبل إغلاقه. لا تكتب بيانات شخصية.','Record observations manually. Download before closing the tab. Do not include personal details.')}</p>
        <div className="grid" style={{marginBottom:16}}>
          <label>{t('رمز المحطة','Station code')}<input placeholder="A1" maxLength={80} value={state.station} onChange={e=>update({station:e.target.value})}/></label>
          <label>{t('الجهاز والمتصفح','Device and browser')}<input placeholder="iPhone · Safari" maxLength={80} value={state.device} onChange={e=>update({device:e.target.value})}/></label>
        </div>
        {cases.map(([id,title,hint,en,desc],i)=><div className="task" key={id}>
          <div className="row"><label htmlFor={formId+id}>{i+1}. {t(title,en)}</label>
            <select id={formId+id} value={state.results[id]||''} onChange={e=>update({results:{...state.results,[id]:e.target.value}})}>
              {outcomes.map(([code,a,b])=><option value={code} key={code}>{t(a,b)}</option>)}
            </select></div><p>{t(hint,desc)}</p>
        </div>)}
        <label>{t('الملاحظات وأرقام الفحوص المتعثرة','Notes and failed check numbers')}<textarea rows={3} maxLength={600} value={state.notes} onChange={e=>update({notes:e.target.value})}/></label>
        <div className="row" style={{marginTop:16}}><button className="cta" onClick={download}>{t('تنزيل النتائج CSV','Download CSV')}</button>
          <button onClick={()=>{if(window.confirm(t('مسح نتائج هذا التبويب؟ نزّل نسخة أولًا.','Clear this tab’s results? Download a copy first.')))update(parseTrial(null));}}>{t('جلسة جديدة','New session')}</button></div>
        <p role="status">{message}</p>
      </section>
    </main>
  </div>;
}
