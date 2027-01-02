import { campusGuide, inCampus, type WalkTurn, type ReferenceMap, type MapReading, distance, fixLifetime, gpsPosition, trackMarker, walkDirectory,
  type GpsPlan, type WalkDirectory, type WalkFix, type WalkMarker } from '@baser/navigation';
import type { RouteType } from '@baser/types';

export type GpsView = {
  phase: 'waiting' | 'ready' | 'walking' | 'check' | 'paused' | 'ended';
  message: string;
  plan?: GpsPlan;
  index?: number;
  meters?: number;
  accuracy?: number;
  map?: MapReading;
  routine?: boolean;
};

// One session per explicit user gesture. No browser coordinates leave this closure.
export function gpsSession(endId: string, preference: RouteType, ar: boolean,
  load: (signal: AbortSignal)=>Promise<WalkDirectory & {reference?:ReferenceMap}>, update: (view: GpsView, speak: boolean)=>void) {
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
  let guide: ReturnType<typeof campusGuide> | undefined;
  let reference: ReferenceMap | undefined;
  let caution=false;
  let restrictions='', deviations=0, deviationAt=-Infinity;
  const unavailable=t('توقف. لا يوجد اتصال مناسب بالخريطة هنا. استعن بالمرافق.','Stop. No suitable map connection here. Ask your companion.');
  const turnName=(turn:Exclude<WalkTurn,'conflict'>)=>(ar?
    {left:'يسارًا',right:'يمينًا',back:'للخلف',straight:'للأمام',slight_left:'قليلًا إلى اليسار',slight_right:'قليلًا إلى اليمين'}:
    {left:'left',right:'right',back:'back',straight:'straight',slight_left:'slightly left',slight_right:'slightly right'})[turn];
  let monitor: ReturnType<typeof trackMarker> | undefined;
  let request: AbortController | undefined;
  let watch: number | undefined, timer: number | undefined;
  let disposed=false, verified=0, lastSpeech=0, spokenDistance=Infinity;
  let started=Date.now(), sampleRequested=0, announcedTurn=-1;
  let lastCue='';
  const conflict=t('توقف. اتجاه الانعطاف غير مؤكد. تحقّق من الممر مع المرافق قبل المتابعة.',
    'Stop. Conflicting turn directions. Check the walkway with your companion before continuing.');
  const remaining=(plan:GpsPlan,index:number,meters:number)=>
    plan.lengths.slice(index+1).reduce((total,length)=>total+length,meters);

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
    guide=undefined;
    reference=undefined;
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
      if(data.reference){
        reference=data.reference;
        const target=directory.plan(null,endId)?.targets[0];
        if(!target) return stop(changed);
        const blocked=data.points.filter(p=>p.is_hazard || !p.is_accessible);
        const ids=new Set(blocked.map(p=>p.id));
        for(const id of data.limits?.blocked??[]) ids.add(id);
        caution=!!data.limits?.caution.includes(endId);
        if(ids.has(endId)) return stop(unavailable);
        for(const route of data.routes) if(route.status!=='active'){
          ids.add(route.start_point_id);ids.add(route.end_point_id);
        }
        const barriers=data.points.filter(p=>ids.has(p.id) && p.longitude!=null && p.latitude!=null)
          .map(p=>[p.longitude!,p.latitude!] as [number,number]);
        const signature=JSON.stringify([data.limits?.revision,barriers.sort(),data.routes.map(r=>r.id+r.status).sort()]);
        if(guide && signature!==restrictions) return stop(changed);
        restrictions=signature;
        guide??=campusGuide(reference,target.xy,ar,barriers);
      }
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
    if(guide && reference){
      const plan=directory.plan(null,endId);
      if(!plan || !inCampus(xy,reference.bounds)) return stop(unavailable);
      const direct=distance(xy,plan.targets[0].xy);
      const message=(caution?t('تنبيه، سجّل الدليل تحذيرًا قرب هذه الوجهة. ','Caution recorded near this destination. '):'')+t('المسافة المباشرة نحو '+format(direct)+'. قد تمر الخريطة بمحاذاة طرق سيارات. لا تبدأ إلا مع مرافق مبصر يتحقق من ممر المشاة.',
        'Direct distance about '+format(direct)+'. Routes may follow vehicle roads. Only start with a sighted companion who checks the walkway.');
      show({phase:'ready',plan,meters:direct,accuracy,message,map:{meters:direct,stage:'entry',message,speak:false,routine:false,reroutes:0,turns:[]}},view.phase!=='ready');
      return;
    }
    const plan=directory.locate(xy,accuracy,endId);
    if (plan==='outside') return stop(t('أنت خارج نطاق نقاط التجربة. جرّب قرب معلم مسجّل في الجامعة.',
      'Outside the trial area. Retry near a campus landmark.'));
    if (plan==='blocked') return stop(t('هذه النقطة غير مناسبة لتجربة المشي. راجع المرافق.','This point is unavailable for the walking trial. Check with your companion.'));
    const first=plan.targets[0];
    const meters=remaining(plan,0,distance(xy,first.xy));
    const destination=label(plan.targets[plan.targets.length-1]);
    const message=plan.start ? t('المسار إلى '+destination+' نحو '+format(meters)+'. تحقّق من البداية وممر المشاة مع المرافق قبل البدء.',
      'Route to '+destination+', about '+format(meters)+'. Confirm the start and walkway with your companion before starting.')
      : t('لا يوجد مسار مؤكد من موقعك. المسافة المباشرة إلى الوجهة نحو '+format(meters)+'. يمكنك متابعة المسافة فقط دون تعليمات سير.',
        'No confirmed route here. Direct distance about '+format(meters)+'. Distance tracking only, without walking directions.');
    show({phase:'ready',plan,meters,accuracy,message},view.phase!=='ready' || view.plan?.signature!==plan.signature);
  }
  function mapProgress(position:WalkFix,plan:GpsPlan,check:boolean,recalculate=false){
    const xy=gpsPosition(position,Date.now());
    if(!xy) return stop(lost);
    const accuracy=position.coords.accuracy!;
    const map=guide!.read(xy,accuracy,position.timestamp,recalculate);
    if(!map) return stop(unavailable);
    const message=check?t('توقف. تحقق من '+label(plan.targets[0])+' مع المرافق ثم أكّد الوصول.',
      'Stop. Verify '+label(plan.targets[0])+' with your companion before confirming arrival.'):map.message;
    show({phase:check?'check':'walking',plan,index:0,map,meters:map.meters,accuracy,message,routine:!check && map.routine},
      check!==(view.phase==='check') || (!check && map.speak));
  }
  function recalculate(){
    if(disposed || !fix || !view.plan || !monitor || document.hidden) return;
    if(!gpsPosition(fix,Date.now())) return stop(lost);
    if(!navigator.onLine || Date.now()-verified>30000) return stop(network);
    if(guide) return mapProgress(fix,view.plan,view.phase==='check',true);
    monitor=undefined;
    deviations=0;
    preview(fix);
  }
  function progress(position: WalkFix,plan:GpsPlan,index:number,first=false): void {
    const result=monitor!(position,Date.now());
    if (result==='duplicate') return;
    if (result==='lost' || result==='jump') return stop(lost);
    if (result==='deviation'){
      if(position.timestamp-deviationAt>=1000){deviations++;deviationAt=position.timestamp;}
      if(deviations>=3) return recalculate();
      return show({phase:'walking',plan,index,message:t('توقف. أتحقق من الانحراف.','Stop. Checking for a deviation.')},deviations===1);
    }
    const recovering=deviations>0;
    deviations=0;
    if(guide) return mapProgress(position,plan,result.check);
    const {meters:gap,accuracy,bearing,receding}=result;
    const final=index===plan.targets.length-1;
    const meters=remaining(plan,index,gap);
    const turn=plan.turns[index];
    if (!final && turn==='conflict' && gap<=25) return stop(conflict);
    if (!final && result.passed && view.phase!=='check') {
      if (!navigator.onLine || Date.now()-verified>30000) return stop(network);
      monitor=trackMarker(plan.targets[index],plan.targets[index+1]);
      return progress(position,plan,index+1,true);
    }

    // Avoid reading out intermediate distances as if they were the distance
    // to the destination. A run of straight segments has one spoken cue.
    const previousTurn=index>0 ? plan.turns[index-1] : undefined;
    const turned=first && previousTurn && previousTurn!=='straight' && previousTurn!=='conflict';
    const manual=!final && (result.needsCheck || (view.phase==='check' && !first && result.check));
    const check=final ? result.check : manual;
    const remainingText=t('المتبقي نحو '+format(meters)+'.','About '+format(meters)+' remaining.');
    let cue='distance', message=remainingText;
    if (manual) {
      cue='verify';
      message=t('توقف. تعذّر التحقق من تقدّمك تلقائيًا. تأكد من موقعك مع المرافق قبل المتابعة.',
        'Stop. Progress is uncertain. Verify your position with your companion before continuing.');
    } else if (check) {
      cue='arrival';
      message=t('توقف. تحقّق من '+label(plan.targets[index])+' مع المرافق ثم أكّد الوصول.',
        'Stop. Verify '+label(plan.targets[index])+' with your companion before confirming arrival.');
    } else if (receding) {
      cue='away';
      message=t('توقف. المسافة تزداد. تحقق من الاتجاه مع المرافق.',
        'Stop. Distance is increasing. Check the direction with your companion.');
    } else if (final && gap<=12) {
      cue='near';
      message=t('توقف قرب الوجهة وانتظر ثبات الموقع. '+remainingText,
        'Stop near the destination and wait for a stable fix. '+remainingText);
    } else if (!final && gap<=9 && accuracy>5 && turn!=='straight') {
      cue='uncertain';
      message=t('توقف. تحقّق من المنعطف مع المرافق حتى تتحسن دقة الموقع.',
        'Stop. Verify the bend with your companion until location accuracy improves.');
    } else if (!final && gap<=25 && turn!=='straight' && turn!=='conflict') {
      cue='turn';
      message=t('بعد نحو '+format(gap)+' يتجه المسار '+turnName(turn)+'.',
        'In about '+format(gap)+' the route bends '+turnName(turn)+'.');
    } else if (plan.start) {
      message=t('اتجاه المسار نحو '+compass[bearing]+'. ','Route heads '+compass[bearing]+'. ')+remainingText;
    }
    if (turned && !check && !receding && cue!=='uncertain') {
      message=t('عند المنعطف يتجه المسار '+turnName(previousTurn)+'. تحقق مع المرافق. ',
        'At the bend the route goes '+turnName(previousTurn)+'. Verify with your companion. ')+message;
    }
    if (first && index===0 && cue==='turn') {
      message=t('اتجاه المسار نحو '+compass[bearing]+'. ','Route heads '+compass[bearing]+'. ')+message;
    }
    const urgent=cue!=='distance' && (cue!=='turn' ? lastCue!==cue : announcedTurn!==index);
    const routine=cue==='distance' && Date.now()-lastSpeech>=20000 && Math.abs(meters-spokenDistance)>=30;
    const speak=(first && index===0) || !!turned || urgent || recovering ||
      (!first && (routine || (lastCue!==cue && ['verify','away','arrival','near','uncertain'].includes(lastCue))));
    if(cue==='turn') announcedTurn=index;
    lastCue=cue;
    show({phase:check?'check':'walking',plan,index,meters,accuracy,message,routine:routine && !first && !recovering},speak);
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
    if (next===0) { lastCue=''; announcedTurn=-1; }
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
  return {begin,advance,dispose,stop,recalculate};
}
