import { distance, fixLifetime, gpsPosition, trackMarker, walkDirectory,
  type GpsPlan, type WalkDirectory, type WalkFix, type WalkMarker } from '@baser/navigation';
import type { RouteType } from '@baser/types';

export type GpsView = {
  phase: 'waiting' | 'ready' | 'walking' | 'check' | 'paused' | 'ended';
  message: string;
  plan?: GpsPlan;
  index?: number;
  meters?: number;
  accuracy?: number;
};

// One session per explicit user gesture. No browser coordinates leave this closure.
export function gpsSession(endId: string, preference: RouteType, ar: boolean,
  load: (signal: AbortSignal)=>Promise<WalkDirectory>, update: (view: GpsView, speak: boolean)=>void) {
  const t=(a:string,b:string)=>ar?a:b;
  const label=(m:WalkMarker)=>ar?m.ar:m.en;
  const format=(m:number)=>Math.round(m)+t(' متر',' m');
  const compass = ar ? ['الشمال','الشمال الشرقي','الشرق','الجنوب الشرقي','الجنوب','الجنوب الغربي','الغرب','الشمال الغربي']
    : ['north','northeast','east','southeast','south','southwest','west','northwest'];
  const lost=t('توقف. دقة الموقع غير كافية أو القراءة قديمة. أعد المحاولة في مكان مكشوف.',
    'Stop. Location is inaccurate or stale. Retry in an open area.');
  const changed=t('توقف. تغيرت بيانات المسار. حدّد موقعك مجددًا.','Stop. Route data changed. Locate again.');
  const network=t('توقف. تعذّر التحقق من مسارات الجامعة. افحص الاتصال.','Stop. Cannot verify campus routes. Check the connection.');
  const waiting=t('انتظر في مكانك حتى يتحدد موقعك بدقة عشرة أمتار أو أفضل.','Stay still until location accuracy is within ten metres.');
  let view: GpsView={phase:'waiting',message:waiting};
  let directory: ReturnType<typeof walkDirectory> | undefined;
  let fix: WalkFix | undefined;
  let monitor: ReturnType<typeof trackMarker> | undefined;
  let request: AbortController | undefined;
  let watch: number | undefined, timer: number | undefined;
  let disposed=false, verified=0, lastSpeech=0, spokenDistance=Infinity;
  let started=Date.now(), sampleRequested=0, approaching=false;

  function show(next:GpsView,speak=true) {
    if (disposed) return;
    view=next;
    if (speak) {
      lastSpeech=Date.now();
      spokenDistance=next.meters ?? Infinity;
    }
    update(next,speak);
  }
  function dispose() {
    disposed=true;
    if (watch!==undefined) navigator.geolocation.clearWatch(watch);
    window.clearInterval(timer);
    request?.abort();
    fix=undefined;
    monitor=undefined;
    window.removeEventListener('offline',offline);
    window.removeEventListener('pagehide',hide);
    document.removeEventListener('visibilitychange',visibility);
  }
  function stop(message:string,ended=false) {
    show({phase:ended?'ended':'paused',message});
    dispose();
  }
  function offline(){stop(network);}
  function hide(){stop(t('توقف الإرشاد عند مغادرة الصفحة. أعد تحديد موقعك.','Guidance stopped when you left the page. Locate again.'));}
  function visibility(){if(document.hidden)hide();}

  async function refresh() {
    if (disposed || request) return;
    const controller=new AbortController();
    request=controller;
    const timeout=window.setTimeout(()=>{if(!disposed)stop(network);},10000);
    try {
      const data=await load(controller.signal);
      if (disposed) return;
      directory=walkDirectory(data,preference);
      verified=Date.now();
      const plan=view.plan;
      if (plan && directory.plan(plan.start?.id ?? null,endId)?.signature!==plan.signature) return stop(changed);
      if (fix && !monitor) preview(fix);
    } catch { if (!disposed) stop(network); }
    finally { window.clearTimeout(timeout); request=undefined; }
  }
  function preview(position: WalkFix) {
    if (!directory) return;
    const xy=gpsPosition(position,Date.now());
    if (!xy) return stop(lost);
    const accuracy=position.coords.accuracy!;
    const plan=directory.locate(xy,accuracy,endId);
    if (plan==='outside') return stop(t('أنت خارج نطاق نقاط التجربة. جرّب قرب معلم مسجّل في الجامعة.',
      'Outside the trial area. Retry near a campus landmark.'));
    if (plan==='blocked') return stop(t('هذه النقطة غير مناسبة لتجربة المشي. راجع المرافق.','This point is unavailable for the walking trial. Check with your companion.'));
    const first=plan.targets[0];
    const meters=distance(xy,first.xy);
    const message=plan.start ? t('البداية المحتملة عند '+label(plan.start)+'، ثم '+label(first)+'. تأكد من البداية والممر مع المرافق قبل الضغط على بدء.',
      'Possible start at '+label(plan.start)+', then '+label(first)+'. Confirm the start and walkway with your companion before starting.')
      : t('لا يوجد مسار مؤكد من موقعك. المسافة المباشرة إلى الوجهة نحو '+format(meters)+'. يمكنك متابعة المسافة فقط دون تعليمات سير.',
        'No confirmed route here. Direct distance about '+format(meters)+'. Distance tracking only, without walking directions.');
    show({phase:'ready',plan,meters,accuracy,message},view.phase!=='ready' || view.plan?.signature!==plan.signature);
  }
  function progress(position: WalkFix,plan:GpsPlan,index:number,first=false) {
    const result=monitor!(position,Date.now());
    if (result==='duplicate') return;
    if (result==='lost' || result==='jump') return stop(lost);
    if (result==='deviation') return stop(t('توقف. ابتعدت عن نطاق النقاط المسجلة. تحقق من الممر مع المرافق وأعد تحديد موقعك.',
      'Stop. Outside the expected area. Check the walkway with your companion and locate again.'));
    const {meters,accuracy,check,bearing,receding}=result;
    const target=label(plan.targets[index]);
    const close=meters<=(approaching && !first ? 16 : 12);
    const message=check ? t('توقف. أنت قرب '+target+'. طابق المكان مع المرافق ثم أكّد.',
        'Stop. Near '+target+'. Verify with your companion before confirming.')
      : close ? t('توقف وتحقق من '+target+' مع المرافق. المسافة نحو '+format(meters)+'.'+(meters>9?' لا تقترب إلا بإرشاد المرافق.':' انتظر ثبات الموقع.'),
        'Stop and check '+target+' with your companion. About '+format(meters)+'.'+(meters>9?' Only approach with your companion.':' Wait for a stable fix.'))
      : (receding?t('المسافة تزداد. تحقق مع المرافق. ','Distance increasing. Check with your companion. '):'') +
        (first ? t('المسافة المباشرة إلى '+target+' نحو '+format(meters)+'.','Direct distance to '+target+', about '+format(meters)+'.')
          : t('المسافة الآن نحو '+format(meters)+'.','About '+format(meters)+' now.')) +
        (plan.start ? t(' تقع النقطة في جهة '+compass[bearing]+' تقريبًا.'+(first?' اتبع الممر مع المرافق.':''),
          ' The point is roughly to the '+compass[bearing]+'.'+(first?' Stay on the walkway with your companion.':'')):'');
    const speak=first || check!==(view.phase==='check') || close!==approaching ||
      (Date.now()-lastSpeech>=9000 && Math.abs(meters-spokenDistance)>=10);
    approaching=close;
    show({phase:check?'check':'walking',plan,index,meters,accuracy,message},speak);
  }
  function receive(position:WalkFix) {
    if (disposed) return;
    const now=Date.now();
    if (document.hidden) return hide();
    if (fix && position.timestamp<=fix.timestamp) return;
    if (!gpsPosition(position,now)) {
      if (view.phase!=='waiting') return stop(lost);
      fix=undefined;
      show({phase:'waiting',message:waiting,accuracy:position.coords.accuracy ?? undefined},false);
      return;
    }
    if (fix && !gpsPosition(fix,now)) return stop(lost);
    fix=position;
    if (monitor) progress(position,view.plan!,view.index!);
    else preview(position);
  }
  function advance(signature:string,index:number) {
    const {phase,plan}=view;
    if (disposed || !plan || plan.signature!==signature || index!==(view.index??-1) ||
        (phase!=='ready' && phase!=='check')) return;
    if (document.hidden) return hide();
    if (!fix || !gpsPosition(fix,Date.now())) return stop(lost);
    if (Date.now()-verified>30000 || !navigator.onLine) return stop(network);
    const next=index+1;
    if (next===plan.targets.length) return stop(t('تم تأكيد الوصول إلى '+label(plan.targets[index])+'. انتهى تتبع الموقع.',
      'Confirmed arrival at '+label(plan.targets[index])+'. Location tracking stopped.'),true);
    monitor=trackMarker(next===0?plan.start:plan.targets[index],plan.targets[next]);
    progress(fix,plan,next,true);
  }
  function begin() {
    if (disposed || timer!==undefined) return;
    if (!navigator.geolocation || !window.isSecureContext) return stop(t('تحديد الموقع غير متاح. افتح الرابط الآمن في متصفح الهاتف.','Location unavailable. Open the secure link in your phone browser.'));
    if (!navigator.onLine) return stop(network);
    if (document.hidden) return hide();
    started=Date.now();
    show(view);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('offline',offline);
    timer=window.setInterval(()=>{
      if (disposed) return;
      const now=Date.now();
      if (document.hidden) return hide();
      if ((fix && now-fix.timestamp>fixLifetime) || (!fix && now-started>30000)) return stop(lost);
      if (verified && now-verified>30000) return stop(network);
      if (now-verified>=20000) void refresh();
      // Some browsers suppress watch events while standing still at a sign.
      // Request fresh evidence without recycling a cached position.
      if (fix && now-fix.timestamp>=2000 && now-sampleRequested>=2500) {
        sampleRequested=now;
        navigator.geolocation.getCurrentPosition(receive,error=>{
          if (!disposed && error.code===1) stop(lost);
        },{enableHighAccuracy:true,maximumAge:0,timeout:2000});
      }
    },500);
    void refresh();
    try {
      watch=navigator.geolocation.watchPosition(receive,error=>{
        if (disposed) return;
        stop(error.code===1 ? t('اسمح بالموقع الدقيق لهذا الموقع من إعدادات المتصفح ثم أعد المحاولة.',
          'Allow precise location for this site in browser settings, then retry.') : lost);
      },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
    } catch { stop(lost); }
  }
  return {begin,advance,dispose,stop};
}
