import type { ReferenceMap } from '@baser/navigation';
import { VoiceCommands } from './VoiceCommands';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import type { NavigationPoint } from '@baser/types';
import { gpsSession, type GpsView } from '../services/gps-session';
import SupabaseService from '../services/SupabaseService';
import VoiceService from '../services/VoiceService';
import { useNavigationStore } from '../store/useNavigationStore';
import { getInterfaceTheme } from './BlindInterface';

const mapUrl='/field/assets/campus-walk-v1.json';
let cached:ReferenceMap|undefined;
async function referenceMap(signal:AbortSignal) {
  if(cached) return cached;
  const response=await fetch(mapUrl,{signal,credentials:'omit'});
  if(!response.ok) throw new Error('Map unavailable');
  const map=await response.json() as ReferenceMap;
  if(!map.edges?.length || !map.bounds?.length || !map.nodes?.length) throw new Error('Invalid map');
  cached=map;
  return map;
}
export default function GpsWalk({point}:{point:NavigationPoint}) {
  const router=useRouter();
  const {language,isMuted,toggleMute,isHighContrast,routeTypePreference}=useNavigationStore();
  const ar=language==='ar';
  const t=(a:string,b:string)=>ar?a:b;
  const theme=getInterfaceTheme(isHighContrast);
  const micActive=useRef(false);
  const session=useRef<ReturnType<typeof gpsSession>|null>(null);
  const [view,setView]=useState<GpsView>();
  const {phase,plan,index,accuracy,meters,map}=view??{};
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
  function locate(explore:boolean) {
    session.current?.dispose();
    if (!window.speechSynthesis) {
      setView({phase:'paused',message:t('النطق غير متاح. جرّب متصفحًا يدعم قراءة النص.','Speech unavailable. Try a browser with speech synthesis.')});
      return;
    }
    if (isMuted) toggleMute();
    session.current=gpsSession(point.id,routeTypePreference,ar,async signal=>{
      if(!explore) return SupabaseService.walkDirectory(signal);
      const [directory,reference]=await Promise.all([SupabaseService.mapDirectory(signal),referenceMap(signal)]);
      return {...directory,reference};
    },(next,speak)=>{
      setView(next);
      // A routine distance update must not cut off a spoken request. Safety
      // notices, confirmations and route changes still take priority.
      if(speak && !(micActive.current && next.phase==='walking' && next.map?.stage==='route')) announce(next.message);
    });
    session.current.begin();
  }
  function repeat(){
    if (isMuted) toggleMute();
    announce(active ? view!.message : name+'. '+safety);
  }
  function end(){
    session.current?.stop(t('انتهى تتبع الموقع.','Location tracking stopped.'),true);
  }
  function command(intent:'repeat'|'remaining'|'reroute'|'stop'){
    if(!active) return;
    if(intent==='stop') return end();
    if(intent==='reroute' && phase==='walking') return session.current?.recalculate();
    if(intent==='remaining' && meters!==undefined){
      const what=map?.stage==='route'?t('المتبقي على الخريطة','On the map'):map?.stage==='entry' && phase==='walking'?t('إلى بداية الخريطة','To the map start'):
        plan?.start?t('إلى النقطة التالية','To the next point'):t('المسافة المباشرة','Direct distance');
      return announce(what+' '+Math.round(meters)+t(' متر تقريبًا.',' metres.'));
    }
    repeat();
  }
  const ok=phase==='ready' || phase==='check';
  const last=index===((plan?.targets.length??0)-1);
  const target=plan?.targets[index??0];
  const confirm=phase==='check' ? last ? t('تأكيد الوصول مع المرافق','Confirm arrival with companion')
    : t('تأكيد النقطة والمتابعة','Confirm point and continue')
    : map ? t('معي مرافق وتحقّقنا من الممر، ابدأ','Companion and walkway checked, start')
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
      .gpswalk .modes{border-inline-start:4px solid ${theme.accent};padding-inline-start:14px;margin:16px 0}
      .gpswalk .modes p{font-size:16px;margin-top:6px;color:${theme.textMuted}}
      .gpswalk summary{cursor:pointer;padding:12px 0;font-weight:bold}
      .gpswalk a{color:${theme.accent};text-decoration:underline}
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
        {map && <strong>{phase==='ready'?t('معاينة خريطة الحرم','Campus map preview'):phase==='check'?t('تحقّق من الوصول','Check arrival'):map.stage==='entry'?t('إلى بداية الخريطة','To the map start'):map.stage==='route'?t('المتبقي على الخريطة','Mapped distance left'):map.stage==='verify'?t('تحقق من المسار','Checking route'):t('المسافة المباشرة','Direct distance')}</strong>}
        {!map && target && <strong>{plan?.start ? t('النقطة ','Point ')+((index??0)+1)+' / '+plan.targets.length+' · '+(ar?target.ar:target.en) : t('المسافة فقط','Distance only')}</strong>}
        {meters!==undefined && <b>{Math.round(meters)} {t('متر تقريبًا','m approx.')}</b>}
        <p role="status" aria-live="off" style={{color:phase==='paused'||phase==='check'?theme.warning:theme.text}}>{view.message}</p>
        {!!map?.reroutes && <small>{t('مرات إعادة الحساب','Recalculations')} · {map.reroutes}</small>}
        {accuracy!==undefined && <small>{t('دقة الموقع المقدّرة ± ','Estimated accuracy ± ')}{Math.ceil(accuracy)} {t('متر','m')}</small>}
      </section>}
      {!active && <div className="modes">
        <strong>{t('خريطة الحرم من موقعي','Campus map from my location')}</strong>
        <p>{t('يمين ويسار وإعادة حساب تلقائية في الخارج. تشمل الخريطة طرق خدمة للسيارات. استخدمها مع مرافق مبصر لتحديد ممر مشاة. لم تُفحص الإتاحة على هذه الخريطة.',
          'Outdoor turns and automatic rerouting. Includes vehicle service roads. Use a sighted companion to identify a walkway. Accessibility is unverified.')}</p>
        <button className="primary" onClick={()=>locate(true)}>{t('تحديد موقعي واستكشاف الخريطة','Locate me and explore the map')}</button>
        <button onClick={()=>locate(false)}>{t('مسارات الدليل حسب تفضيلات الوصول','Directory routes by accessibility preference')}</button>
      </div>}
      {ok && plan && <button key={phase+plan.signature+index} className="primary" onClick={()=>session.current?.advance(plan.signature,index??-1)}>{confirm}</button>}
      <div className="actions">
        <button onClick={repeat}>{active?t('إعادة النطق','Repeat'):t('اختبار الصوت','Test sound')}</button>
        {active && <button onClick={()=>session.current?.stop(pause)}>{t('إيقاف مؤقت','Pause')}</button>}
      </div>
      {phase==='walking' && <button onClick={()=>session.current?.recalculate()}>{t('إعادة حساب المسار','Recalculate route')}</button>}
      {active && <button className="stop" onClick={end}>{t('إنهاء التتبع','End tracking')}</button>}
      {phase==='walking' && <VoiceCommands screen="walk" action={command} mic={value=>{micActive.current=value;}} />}
      {map && map.turns.length>0 && <details>
        <summary>{t('منعطفات الخريطة','Mapped turns')} · {map.turns.length}</summary>
        <ol>{map.turns.map((cue,i)=><li key={i}>{cue}</li>)}</ol>
      </details>}
      {view && <p>{safety}</p>}
      {plan?.start && <details>
        <summary>{t('نقاط المسار المسجّلة','Recorded route points')}</summary>
        <ol>{[plan.start,...plan.targets].map((m,i)=><li key={i} aria-current={i===(index??-1)+1?'step':undefined}>{ar?m.ar:m.en}</li>)}</ol>
      </details>}
      <small>{t('يستخدم بصير الموقع على جهازك أثناء فتح الصفحة فقط. المسافة المرسومة لا تشمل الوصلات إلى المدخل. تأكد من سماع الصوت قبل الحركة. الطوارئ والبلاغات متوقفة.',
        'Baser uses your location on this device only while the page is open. Mapped distances exclude unmapped approaches. Verify audio before moving. Emergency calls and reports are disabled.')}</small>
      <small style={{marginTop:10}}><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · <a href={mapUrl} download>ODbL 1.0</a></small>
      <button style={{marginTop:16}} onClick={()=>{session.current?.dispose(); VoiceService.stop(); router.replace('/destination');}}>{t('اختيار وجهة أخرى','Choose another destination')}</button>
    </main>
  </div>;
}
