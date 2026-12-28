import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import type { NavigationPoint } from '@baser/types';
import { gpsSession, type GpsView } from '../services/gps-session';
import SupabaseService from '../services/SupabaseService';
import VoiceService from '../services/VoiceService';
import { useNavigationStore } from '../store/useNavigationStore';
import { getInterfaceTheme } from './BlindInterface';

export default function GpsWalk({point}:{point:NavigationPoint}) {
  const router=useRouter();
  const {language,isMuted,toggleMute,isHighContrast,routeTypePreference}=useNavigationStore();
  const ar=language==='ar';
  const t=(a:string,b:string)=>ar?a:b;
  const theme=getInterfaceTheme(isHighContrast);
  const session=useRef<ReturnType<typeof gpsSession>|null>(null);
  const [view,setView]=useState<GpsView>();
  const {phase,plan,index,accuracy,meters}=view??{};
  const active=!!phase && phase!=='ended' && phase!=='paused';
  const name=ar?point.name_ar:point.name_en;
  const pause=t('توقف التتبع. أعد تحديد موقعك للمتابعة.','Tracking paused. Locate again to resume.');
  const safety=t('تجربة خارجية مع مرافق مبصر. أبقِ الشاشة مفتوحة. الاتجاه جغرافي تقريبي، ولا يكشف العوائق أو أماكن العبور.',
    'Outdoor trial with a sighted companion. Keep this page open. Bearings are approximate. Obstacles and crossings are not detected.');
  useFocusEffect(useCallback(()=>{
    setView(undefined);
    return ()=>{
      session.current?.dispose();
      session.current=null;
      VoiceService.stop();
    };
  },[language,point.id,routeTypePreference]));
  useEffect(()=>{
    if (isMuted) session.current?.stop(pause);
  },[isMuted,pause]);

  function announce(message:string) {
    void VoiceService.speakParts([{text:message}],language,()=>{
      session.current?.dispose();
      setView({phase:'paused',message:t('توقف. تعذّر تشغيل الصوت. تحقق من توفر صوت عربي على الجهاز، ثم اضغط اختبار الصوت قبل إعادة تحديد موقعك.',
        'Stop. Speech failed. Check that an English voice is available, then test sound before locating again.')});
    });
  }
  function locate() {
    session.current?.dispose();
    if (!window.speechSynthesis) {
      setView({phase:'paused',message:t('النطق غير متاح. جرّب متصفحًا يدعم قراءة النص.','Speech unavailable. Try a browser with speech synthesis.')});
      return;
    }
    if (isMuted) toggleMute();
    session.current=gpsSession(point.id,routeTypePreference,ar,signal=>SupabaseService.walkDirectory(signal),(next,speak)=>{
      setView(next);
      if (speak) announce(next.message);
    });
    session.current.begin();
  }
  function repeat(){
    if (isMuted) toggleMute();
    announce(active ? view!.message : name+'. '+safety);
  }
  const ok=phase==='ready' || phase==='check';
  const last=index===((plan?.targets.length??0)-1);
  const target=plan?.targets[index??0];
  const confirm=phase==='check' ? last ? t('تأكيد الوصول مع المرافق','Confirm arrival with companion')
    : t('تأكيد النقطة والمتابعة','Confirm point and continue')
    : plan?.start ? t('تأكيد البداية وبدء الإرشاد مع المرافق','Confirm start and begin with companion')
    : t('متابعة المسافة فقط','Track distance only');

  return <div dir={ar?'rtl':'ltr'} className="gpswalk" style={{flex:1,minHeight:0,overflowY:'auto',background:theme.background,color:theme.text}}>
    <style>{`
      .gpswalk *{box-sizing:border-box}
      .gpswalk main{width:min(100%,650px);padding:20px 16px 48px;margin:auto;font:17px/1.55 system-ui,sans-serif}
      .gpswalk h1,.gpswalk p{margin:0 0 10px}.gpswalk h1{font-size:clamp(25px,5vw,36px);line-height:1.4}
      .gpswalk section{border-radius:20px;padding:16px;background:${theme.backgroundRaised};border:1px solid ${theme.border};margin:15px 0}
      .gpswalk strong,.gpswalk b{color:${theme.accent}}.gpswalk b{display:block;font-size:34px}
      .gpswalk small{display:block;font-size:15px;color:${theme.textMuted}}
      .gpswalk button{background:${theme.surface};color:${theme.text};border:1px solid ${theme.border};font:inherit;font-weight:bold;cursor:pointer;border-radius:14px;min-height:54px;padding:10px;width:100%;margin-bottom:10px}
      .gpswalk button.primary{background:${theme.accent};color:${theme.buttonText};border:none}
      .gpswalk button.stop{color:${theme.danger};border-color:${theme.danger}}
      .gpswalk button:focus-visible{outline:3px solid ${theme.warning};outline-offset:3px}
      .gpswalk .actions{display:flex;gap:10px}
      .gpswalk li[aria-current=step]{font-weight:bold;color:${theme.accent}}
    `}</style>
    <main>
      <strong>{t('المشي بالصوت وGPS  /  الوجهة','Voice & GPS walk  /  Destination')}</strong>
      <h1>{name}</h1>
      {!view && <p>{safety}</p>}
      {view && <section>
        {target && <strong>{plan?.start ? t('النقطة ','Point ')+((index??0)+1)+' / '+plan.targets.length+' · '+(ar?target.ar:target.en) : t('المسافة فقط','Distance only')}</strong>}
        {meters!==undefined && <b>{Math.round(meters)} {t('متر تقريبًا','m approx.')}</b>}
        <p role="status" aria-live="off" style={{color:phase==='paused'||phase==='check'?theme.warning:theme.text}}>{view.message}</p>
        {accuracy!==undefined && <small>{t('دقة الموقع المقدّرة ± ','Estimated accuracy ± ')}{Math.ceil(accuracy)} {t('متر','m')}</small>}
      </section>}
      {!active && <button className="primary" onClick={locate}>{view?t('تحديد موقعي مجددًا','Locate again'):t('تحديد موقعي وبدء الصوت','Locate me and enable voice')}</button>}
      {ok && plan && <button key={phase+plan.signature+index} className="primary" onClick={()=>session.current?.advance(plan.signature,index??-1)}>{confirm}</button>}
      <div className="actions">
        <button onClick={repeat}>{active?t('إعادة النطق','Repeat'):t('اختبار الصوت','Test sound')}</button>
        {active && <button onClick={()=>session.current?.stop(pause)}>{t('إيقاف مؤقت','Pause')}</button>}
      </div>
      {active && <button className="stop" onClick={()=>session.current?.stop(t('انتهى تتبع الموقع.','Location tracking stopped.'),true)}>{t('إنهاء التتبع','End tracking')}</button>}
      {view && <p>{safety}</p>}
      {plan?.start && <details>
        <summary>{t('نقاط المسار المسجّلة','Recorded route points')}</summary>
        <ol>{[plan.start,...plan.targets].map((m,i)=><li key={i} aria-current={i===(index??-1)+1?'step':undefined}>{ar?m.ar:m.en}</li>)}</ol>
      </details>}
      <small>{t('يستخدم بصير الموقع على جهازك أثناء فتح الصفحة فقط. تُقاس المسافات بخط مستقيم. تأكد من سماع الصوت قبل الحركة. الطوارئ والبلاغات متوقفة.',
        'Baser uses your location on this device only while the page is open. Distances are straight-line estimates. Verify audio before moving. Emergency calls and reports are disabled.')}</small>
      <button style={{marginTop:16}} onClick={()=>{session.current?.dispose(); VoiceService.stop(); router.replace('/destination');}}>{t('اختيار وجهة أخرى','Choose another destination')}</button>
    </main>
  </div>;
}
