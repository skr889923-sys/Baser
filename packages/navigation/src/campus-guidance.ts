import { bearingDegrees, inCampus, referencePlanner, walkProgress, type MapWalk, type ReferenceMap } from './campus-walk';
import { distance, type Position } from './network';

export type MapReading={
  message:string; meters:number; speak:boolean; routine:boolean; reroutes:number; turns:string[];
  stage:'entry'|'route'|'verify'|'exit'|'arrival';
};

// A reference route describes the shape of the map, not a guarantee that a
// pedestrian can use a road. Both unmapped approaches stay with the companion.
export function campusGuide(map:ReferenceMap,goal:Position,ar:boolean,blocked:Position[]=[]){
  const graph=referencePlanner(map,blocked);
  const t=(a:string,b:string)=>ar?a:b;
  const m=(v:number)=>Math.max(0,Math.round(v))+t(' متر',' m');
  const words=ar? {left:'يسارًا',right:'يمينًا',back:'للخلف',straight:'للأمام'} :
    {left:'left',right:'right',back:'back',straight:'straight'};
  const compass=ar?['الشمال','الشمال الشرقي','الشرق','الجنوب الشرقي','الجنوب','الجنوب الغربي','الغرب','الشمال الغربي']:
    ['north','northeast','east','southeast','south','southwest','west','northwest'];
  const direction=(a:Position,b:Position)=>compass[(Math.round(bearingDegrees(a,b)/45)+8)%8];
  let path:MapWalk|null=null, along=0, furthest=0, misses=0, lastMiss=-Infinity;
  let joined=false, leaving=false, reroutes=0, lastRoute=-Infinity, moved=false;
  let lastKey='',lastAt=-Infinity,lastMeters=Infinity;
  let turns:string[]=[], lastRoad=false, bestExit=Infinity;
  function reset(xy:Position,now:number) {
    path=graph.route(xy,goal);
    if(!path) return false;
    lastRoute=now;
    along=furthest=misses=0;
    moved=false;
    lastRoad=false;bestExit=Infinity;
    joined=distance(xy,path.entry)<=10;
    leaving=path.length<8 || distance(xy,goal)<=12;
    turns=path.turns.map(turn=>t('عند '+m(turn.at)+' من بداية الخريطة، ','At '+m(turn.at)+' from the map start, ')+words[turn.direction]);
    return true;
  }
  function read(xy:Position,accuracy:number,now:number,recalculate=false):MapReading|null {
    if(!inCampus(xy,map.bounds)||blocked.some(p=>distance(xy,p)<=10)) return null;
    let prefix='';
    function rebuild(){
      if(!reset(xy,now)) return false;
      reroutes++;
      prefix=t('تم تحديث المسار. تحقق من الاتجاه مع المرافق. ','Route updated. Verify the direction with your companion. ');
      return true;
    }
    function say(stage:MapReading['stage'],message:string,meters:number,key:string):MapReading{
      const interval=stage==='route'?18:12;
      const routine=!prefix && lastKey===key && stage==='route' && !key.startsWith('turn');
      const speak=!!prefix || lastKey!==key || (!key.startsWith('turn') && now-lastAt>=12500 && Math.abs(meters-lastMeters)>=interval);
      if(speak){lastKey=key;lastAt=now;lastMeters=meters;}
      return {stage,message:prefix+message,meters,speak,routine,reroutes,turns};
    }
    if(recalculate ? !rebuild() : !path && !reset(xy,now)) return null;
    if(!path) return null;
    const direct=distance(xy,goal);
    if(leaving){
      bestExit=Math.min(bestExit,direct);
      if(direct-bestExit>14+accuracy && now-lastRoute>8000){
        if(now-lastMiss>=1000){misses++;lastMiss=now;}
        if(misses<3) return say('verify',t('توقف. المسافة تزداد.','Stop. Distance is increasing.'),direct,'verify');
        if(!rebuild()) return null;
      }else misses=0;
    }
    if(!leaving && !joined){
      const gap=distance(xy,path.entry);
      if(gap<=10) joined=true;
      else if(now-lastRoute>=6000 && gap>15){
        // A companion may choose a different access point than the nearest one.
        if(!reset(xy,now)) return null;
      }
      if(!joined) return say('entry',t('بداية الخريطة نحو '+m(distance(xy,path.entry))+' جهة '+direction(xy,path.entry)+'. الوصلة غير مرسومة. دع المرافق يختار الممر.',
        'Map start about '+m(distance(xy,path.entry))+' '+direction(xy,path.entry)+'. Unmapped access. Let your companion choose the walkway.'),distance(xy,path.entry),'entry');
    }
    if(!leaving){
      const match=walkProgress(path,xy,along);
      const off=match.offset>9+accuracy || furthest-match.at>10+accuracy;
      if(off){
        if(now-lastMiss>=1000){misses++;lastMiss=now;}
        if(misses<3 || now-lastRoute<5000) return say('verify',t('توقف مع المرافق. أتحقق من الانحراف.','Stop with your companion. Checking a possible deviation.'),direct,'verify');
        if(!rebuild()) return null;
        if(!joined && !leaving) return say('entry',t('الوصول للخريطة غير مرسوم. دع المرافق يختار الممر.','Unmapped access. Let your companion choose the walkway.'),distance(xy,path.entry),'entry');
      } else {
        misses=0;
        along=match.at;
        if(along>Math.max(8,2*accuracy)) moved=true;
        furthest=Math.max(along,furthest);
        if(path.length-along<=9 && distance(xy,path.exit)<=12) leaving=true;
      }
    }
    if(leaving || direct<=9){
      const close=direct<=12;
      return say(close?'arrival':'exit',close?t('توقف قرب الوجهة وانتظر ثبات الموقع.','Stop near the destination and wait for a stable fix.'):
        t('انتهى الجزء المرسوم. الوجهة على بعد نحو '+m(direct)+' جهة '+direction(xy,goal)+'. أكمل فقط مع المرافق.',
          'Mapped section ends. Destination about '+m(direct)+' '+direction(xy,goal)+'. Continue only with your companion.'),direct,close?'arrival':'exit');
    }
    const remaining=path.length-along;
    const turn=path.turns.find(v=>v.at>furthest-6);
    const segment=path.segments.find(s=>s.start+s.length>along+3) ?? path.segments[path.segments.length-1];
    const heading=direction(segment.a,segment.b);
    const intro=segment.road && !lastRoad?t('محاذاة طريق خدمة. التزم بممر المشاة مع المرافق. ','Along a service road. Use only a footpath with your companion. '):'';
    lastRoad=segment.road;
    const remain=t('متبقٍ على الخريطة '+m(remaining)+'.','Mapped distance remaining '+m(remaining)+'.');
    const delta=turn?turn.at-along:Infinity;
    if(turn && delta<=35){
      const side=words[turn.direction];
      const near=turn.at-furthest<=10;
      const cue=near?t('عند هذا المنعطف يتجه المسار '+side+'. تحقق مع المرافق.','The route bends '+side+' here. Check with your companion.')
        :t('بعد نحو '+m(delta)+' يتجه المسار '+side+'.','Route bends '+side+' in about '+m(delta)+'.');
      // Before movement there is no observed heading. Name the approach.
      const approach=moved?'':t('اتجاه المسار نحو '+heading+'. ','Route heads '+heading+'. ');
      return say('route',approach+cue+(segment.road?t(' انتبه لطريق الخدمة.',' Watch for vehicles.'):''),
        remaining,'turn'+turn.at+near);
    }
    return say('route',intro+t('المسار نحو '+heading+'. ','Route heads '+heading+'. ')+remain,remaining,'route'+segment.road+(turn?.at??'end'));
  }
  return {read};
}
