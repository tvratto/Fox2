(function(){
  'use strict';

  var SUPABASE_URL='https://byysvwdsbpmbypflqcjs.supabase.co';
  var SUPABASE_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXN2d2RzYnBtYnlwZmxxY2pzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTEwNTYsImV4cCI6MjA5NDE4NzA1Nn0.uAKOkd9vNhtN7umEGrVLcQLNjWOnn33n-xKVT25mFzw';
  var params=new URLSearchParams(window.location.search);
  var deviceId=params.get('id')||'';
  var dailyByDate={};
  var measurementHistory=[];
  var payloadDays=[];
  var payloadMeta=null;
  var timeMeta=null;
  var localToday='';
  var trackingState={v:2,tracking:{active:null,history:[]}};
  var trackingRevision=0;
  var startMode='new';
  var trackingDraft=[];
  var trackingTestSaving=false;
  var maxTrackingChanges=4;
  var shareToken=params.get('share')||'';
  var sharedSnapshot=null;
  var readOnlyShare=false;
  var handoffGeneration=3;
  var handoffChannel=null;
  var handoffExisting=false;
  var handoffNonce=String(Date.now())+Math.random();
  var selectedTodayDate='';
  var selectedTrackingWeek='';
  var historyMode='measurements';
  var tagRows=new Map(),tagLoads=new Map(),tagDraft=null,tagSaving=false;
  var dayTags=[
    ['✏️','Note'],['🍎','Snack'],['🍽️','Meal'],['🥩','Protein'],['💧','Hydration'],
    ['🍳','Low carb'],['🍕','High carb'],['🍷','Alcohol'],['🚶','Walk'],['🏃','Run'],
    ['🏋️','Workout'],['⏱️','Fasting'],['😴','Poor sleep']
  ];

  function headers(extra){
    return Object.assign({
      apikey:SUPABASE_KEY,
      Authorization:'Bearer '+SUPABASE_KEY,
      'Content-Type':'application/json'
    },extra||{});
  }

  async function loadFrozenShare(){
    if(!/^[0-9a-f]{40}$/.test(shareToken)) return true;
    try{
      try{ sharedSnapshot=JSON.parse(sessionStorage.getItem('fox2-frozen-share:'+shareToken)||'null'); }catch(error){ sharedSnapshot=null; }
      if(!sharedSnapshot){
        var response=await fetch(SUPABASE_URL+'/rest/v1/rpc/get_share_snapshot',{method:'POST',headers:headers(),body:JSON.stringify({p_token:shareToken})});
        if(!response.ok) throw new Error('Share lookup failed');
        sharedSnapshot=await response.json();
        if(!sharedSnapshot||sharedSnapshot.v!==1||!sharedSnapshot.payload) throw new Error('Share unavailable');
        sessionStorage.setItem('fox2-frozen-share:'+shareToken,JSON.stringify(sharedSnapshot));
      }
      readOnlyShare=true;
      Object.keys(sharedSnapshot.payload||{}).forEach(function(key){
        var value=sharedSnapshot.payload[key];
        if(value!==null&&value!==undefined&&value!=='') params.set(key,String(value));
      });
      // Some frozen links predate the final v2 x/m/r contract. Decode those
      // payloads through the preserved legacy path instead of rejecting them.
      if(params.get('x')&&(!params.get('m')||!params.get('r'))){params.delete('x');params.delete('m');params.delete('r');}
      document.getElementById('shared-banner').hidden=false;
      return true;
    }catch(error){
      document.getElementById('loading-card').hidden=true;
      document.getElementById('unsupported-state').hidden=false;
      document.getElementById('unsupported-state').querySelector('h1').textContent='This shared FOX2 snapshot is unavailable.';
      document.getElementById('unsupported-copy').textContent='Ask the owner for a new link.';
      return false;
    }
  }

  function handoffStorageKey(kind){
    return 'fox2-'+kind+':'+deviceId.replace(/[^A-Za-z0-9_-]/g,'');
  }

  function setupSyncHandoff(){
    if(!deviceId||readOnlyShare||typeof BroadcastChannel==='undefined') return;
    var presenceKey=handoffStorageKey('results-presence');
    var updateKey=handoffStorageKey('sync-update');
    var instanceId=String(Date.now())+Math.random();
    var incomingPayload=!!params.get('d')&&params.get('handoff')!=='1';
    window.name='fox2-results-'+deviceId.replace(/[^A-Za-z0-9_-]/g,'');
    handoffChannel=new BroadcastChannel('fox2-sync-'+deviceId.replace(/[^A-Za-z0-9_-]/g,''));

    function markPresent(){
      try{localStorage.setItem(presenceKey,JSON.stringify({instanceId:instanceId,generation:handoffGeneration,updatedAt:Date.now()}));}catch(error){}
    }
    function replaceWith(url){
      if(!url) return;
      try{localStorage.setItem(updateKey,JSON.stringify({url:url,updatedAt:Date.now()}));}catch(error){}
      window.location.replace(url);
    }
    function applyPendingUpdate(){
      try{
        var pending=JSON.parse(localStorage.getItem(updateKey)||'null');
        if(!pending||!pending.url) return;
        var next=new URL(pending.url,window.location.origin);
        var nextRevision=Number(next.searchParams.get('sync_rev')||pending.updatedAt||0);
        var currentRevision=Number(params.get('sync_rev')||0);
        if(nextRevision>currentRevision) window.location.replace(next.toString());
      }catch(error){}
    }
    handoffChannel.addEventListener('message',function(event){
      var incoming=event.data||{};
      if(incoming.deviceId!==deviceId) return;
      if(incoming.type==='probe'&&Number(incoming.generation||0)>=2){
        handoffChannel.postMessage({type:'present',deviceId:deviceId,nonce:incoming.nonce||'',generation:handoffGeneration});
      }else if(incoming.type==='present'&&incoming.nonce===handoffNonce&&Number(incoming.generation||0)>=2){
        handoffExisting=true;
      }else if(incoming.type==='updated'&&incoming.resultsUrl){
        replaceWith(incoming.resultsUrl);
      }else if(incoming.type==='focus'){
        window.focus();
      }
    });
    if(incomingPayload){
      handoffChannel.postMessage({type:'probe',deviceId:deviceId,nonce:handoffNonce,generation:handoffGeneration});
    }else{
      markPresent();
      setInterval(markPresent,30000);
      applyPendingUpdate();
      document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible') applyPendingUpdate();});
      window.addEventListener('storage',function(event){if(event.key===updateKey) applyPendingUpdate();});
    }
  }

  function finishSyncHandoff(ok){
    if(params.get('sync')==='1'&&window.parent!==window){
      window.parent.postMessage({type:'fox2-sync-complete',deviceId:deviceId,ok:!!ok},window.location.origin);
    }
    if(!ok||!handoffChannel) return;
    if(!handoffExisting){
      try{localStorage.setItem(handoffStorageKey('results-presence'),JSON.stringify({instanceId:String(Date.now())+Math.random(),generation:handoffGeneration,updatedAt:Date.now()}));}catch(error){}
      return;
    }
    var url=new URL(window.location.href);
    url.searchParams.delete('sync');
    url.searchParams.set('handoff','1');
    url.searchParams.set('sync_rev',String(Date.now()));
    handoffChannel.postMessage({type:'updated',deviceId:deviceId,resultsUrl:url.toString(),generation:handoffGeneration});
    handoffChannel.postMessage({type:'focus',deviceId:deviceId,generation:handoffGeneration});
    document.getElementById('nfc-sync-handoff').hidden=false;
    window.close();
  }

  function escapeHtml(value){
    return String(value==null?'':value).replace(/[&<>'"]/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c];
    });
  }

  function isoDate(date){
    return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')+'-'+String(date.getUTCDate()).padStart(2,'0');
  }

  function addDays(iso,amount){
    var date=new Date(iso+'T00:00:00Z');
    date.setUTCDate(date.getUTCDate()+amount);
    return isoDate(date);
  }

  function daysBetween(start,end){
    return Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000);
  }

  function formatDate(iso,options){
    if(!iso) return '—';
    return new Intl.DateTimeFormat(undefined,options||{month:'short',day:'numeric'}).format(new Date(iso+'T12:00:00Z'));
  }

  function mean(values){
    return values.length?values.reduce(function(sum,value){return sum+value;},0)/values.length:null;
  }

  function tierClass(record){ return record&&record.tierKey?'tier-'+record.tierKey:''; }
  var zoneStroke=['#22D3EE','#4ADE80','#A855F7','#FF8C00'];
  var orangeFillBottom='#ffb367';
  var orangeFillTop='#762907';
  var graphLineColor='#ffb600';
  var brightScoreOrange='#FFB400';
  var darkScoreOrange='#BD4900';
  var amberScoreText='#EF7900';
  var scoreColorThreshold=100;
  var chartPalette='zones';
  var chartPaletteKey='fox2-chart-palette';
  var zoneRgb=[[34,211,238],[74,222,128],[168,85,247],[255,140,0]];
  var zoneThresholds=[2.5,4.5,7.5];
  var zoneBlendWidth=.55;
  function zoneIndex(value){var rounded=Math.round(Number(value)||0);return rounded<=2?0:rounded<=4?1:rounded<=7?2:3;}
  function tierColor(value){ return zoneStroke[zoneIndex(value)]; }
  function measurementMarkerStyle(value,compact){
    var tier=zoneIndex(value);
    if(compact) return {radius:[2.5,3.5,4.5,5.5][tier],fontSize:[11,12,14,15][tier],glow:[0,3,6,10][tier]};
    return {radius:[13,17,21,25][tier],fontSize:[15,19,22,25][tier],glow:[6,14,24,36][tier]};
  }

  function blendedZoneRgb(value){
    value=Math.max(0,Number(value)||0);
    var color=zoneRgb[0];
    for(var index=0;index<zoneThresholds.length;index++){
      var threshold=zoneThresholds[index],next=zoneRgb[index+1];
      if(value<=threshold-zoneBlendWidth) return color;
      if(value<threshold+zoneBlendWidth){
        var progress=(value-(threshold-zoneBlendWidth))/(zoneBlendWidth*2);
        progress=progress*progress*(3-2*progress);
        return color.map(function(channel,channelIndex){return Math.round(channel+(next[channelIndex]-channel)*progress);});
      }
      color=next;
    }
    return color;
  }

  function zoneRgba(value,alpha){
    var rgb=blendedZoneRgb(value);
    return 'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+','+alpha+')';
  }

  function orangeFillGradient(ctx,baseline,top){
    var gradient=ctx.createLinearGradient(0,baseline,0,Math.min(baseline-1,top));
    gradient.addColorStop(0,orangeFillBottom);
    gradient.addColorStop(1,orangeFillTop);
    return gradient;
  }

  function continuousZoneGradient(ctx,baseline,top,ceiling,alpha){
    var gradient=ctx.createLinearGradient(0,baseline,0,top);
    var values=[0,ceiling];
    zoneThresholds.forEach(function(threshold){values.push(threshold-zoneBlendWidth,threshold+zoneBlendWidth);});
    values=values.filter(function(value){return value>=0&&value<=ceiling;}).sort(function(a,b){return a-b;});
    values.filter(function(value,index){return !index||Math.abs(value-values[index-1])>.0001;}).forEach(function(value){
      gradient.addColorStop(ceiling?value/ceiling:0,zoneRgba(value,alpha));
    });
    return gradient;
  }

  function continuousTimeGradient(ctx,samples,xForSample,alpha){
    var firstX=xForSample(samples[0]),lastX=xForSample(samples[samples.length-1]);
    if(lastX<=firstX) return zoneRgba(samples[0].value,alpha);
    var gradient=ctx.createLinearGradient(firstX,0,lastX,0),lastOffset=-1;
    samples.forEach(function(sample,index){
      var offset=Math.max(0,Math.min(1,(xForSample(sample)-firstX)/(lastX-firstX)));
      if(index>0&&index<samples.length-1&&offset-lastOffset<.003) return;
      gradient.addColorStop(Math.max(offset,lastOffset),zoneRgba(sample.value,alpha));
      lastOffset=offset;
    });
    return gradient;
  }

  function catmullSamples(knots){
    if(knots.length<2) return knots.slice();
    var first=knots[0],second=knots[1],last=knots[knots.length-1],beforeLast=knots[knots.length-2];
    var reflectedFirst={x:2*first.x-second.x,y:2*first.y-second.y};
    var reflectedLast={x:2*last.x-beforeLast.x,y:2*last.y-beforeLast.y};
    var extended=[reflectedFirst].concat(knots).concat([reflectedLast]),samples=[];
    for(var i=0;i<knots.length-1;i++){
      var p0=extended[i],p1=extended[i+1],p2=extended[i+2],p3=extended[i+3];
      var steps=Math.max(8,Math.ceil(Math.abs(p2.x-p1.x)/2));
      for(var step=0;step<steps;step++){
        var t=step/steps,t2=t*t,t3=t2*t;
        samples.push({
          x:.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
          y:.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3)
        });
      }
    }
    samples.push(knots[knots.length-1]);
    return samples;
  }

  function drawHistoryCurve(ctx,knots,baseline,lineWidth,shadowBlur,top,ceiling){
    var samples=catmullSamples(knots);if(samples.length<2) return;
    ctx.beginPath();ctx.moveTo(samples[0].x,baseline);ctx.lineTo(samples[0].x,samples[0].y);
    var peak=samples[0].y;
    for(var i=1;i<samples.length;i++){
      ctx.lineTo(samples[i].x,samples[i].y);
      peak=Math.min(peak,samples[i].y);
    }
    ctx.lineTo(samples[samples.length-1].x,baseline);ctx.closePath();
    ctx.fillStyle=chartPalette==='orange'?orangeFillGradient(ctx,baseline,Math.max(top,peak)):continuousZoneGradient(ctx,baseline,top,ceiling,.38);ctx.fill();
    ctx.lineWidth=lineWidth;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(samples[0].x,samples[0].y);
    for(var lineIndex=1;lineIndex<samples.length;lineIndex++) ctx.lineTo(samples[lineIndex].x,samples[lineIndex].y);
    ctx.strokeStyle=chartPalette==='orange'?graphLineColor:continuousZoneGradient(ctx,baseline,top,ceiling,1);ctx.shadowColor='rgba(255,255,255,.24)';ctx.shadowBlur=shadowBlur;ctx.stroke();
    ctx.shadowBlur=0;
  }

  function constrainedDerivatives(xs,ys){
    var count=xs.length,slopes=[];
    for(var i=0;i<count-1;i++) slopes.push((ys[i+1]-ys[i])/(xs[i+1]-xs[i]||1));
    if(count===2) return [slopes[0],slopes[0]];
    var derivatives=new Array(count);
    for(var index=1;index<count-1;index++){
      var before=slopes[index-1],after=slopes[index];
      derivatives[index]=before*after<=0?0:2/(1/before+1/after);
    }
    derivatives[0]=1.5*slopes[0]-.5*derivatives[1];
    derivatives[count-1]=1.5*slopes[count-2]-.5*derivatives[count-2];
    return derivatives;
  }

  function sampleConstrainedKnots(knots,from,to){
    if(knots.length<2||to<=from) return [];
    if(knots.length===2){
      var linear=[];
      for(var minute=Math.ceil(from);minute<=Math.floor(to);minute++){
        var ratio=(minute-knots[0].minute)/(knots[1].minute-knots[0].minute||1);
        linear.push({minute:minute,value:Math.max(0,knots[0].value+(knots[1].value-knots[0].value)*ratio)});
      }
      return linear;
    }
    var xs=knots.map(function(knot){return knot.minute;}),ys=knots.map(function(knot){return knot.value;}),derivatives=constrainedDerivatives(xs,ys),samples=[];
    for(var minute=Math.ceil(from);minute<=Math.floor(to);minute++){
      var segment=0;while(segment<xs.length-2&&minute>=xs[segment+1]) segment++;
      var width=xs[segment+1]-xs[segment]||1,t=(minute-xs[segment])/width,t2=t*t,t3=t2*t;
      var value=(2*t3-3*t2+1)*ys[segment]+(t3-2*t2+t)*width*derivatives[segment]+(-2*t3+3*t2)*ys[segment+1]+(t3-t2)*width*derivatives[segment+1];
      samples.push({minute:minute,value:Math.max(0,value)});
    }
    return samples;
  }


  function drawTodayArea(ctx,samples,baseline,top,x,y){
    if(samples.length<2) return;
    var peak=y(samples[0].value);
    ctx.beginPath();ctx.moveTo(x(samples[0].minute),baseline);ctx.lineTo(x(samples[0].minute),peak);
    for(var index=1;index<samples.length;index++){
      var sampleY=y(samples[index].value);
      ctx.lineTo(x(samples[index].minute),sampleY);
      peak=Math.min(peak,sampleY);
    }
    ctx.lineTo(x(samples[samples.length-1].minute),baseline);ctx.closePath();
    var todayX=function(sample){return x(sample.minute);};
    ctx.fillStyle=chartPalette==='orange'?orangeFillGradient(ctx,baseline,Math.max(top,peak)):continuousTimeGradient(ctx,samples,todayX,.38);ctx.fill();
  }

  function drawTodayLine(ctx,samples,x,y){
    if(samples.length<2) return;
    ctx.beginPath();ctx.moveTo(x(samples[0].minute),y(samples[0].value));
    for(var index=1;index<samples.length;index++) ctx.lineTo(x(samples[index].minute),y(samples[index].value));
    var todayX=function(sample){return x(sample.minute);};
    ctx.strokeStyle=chartPalette==='orange'?graphLineColor:continuousTimeGradient(ctx,samples,todayX,1);ctx.lineWidth=2.8;ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowColor='rgba(255,255,255,.24)';ctx.shadowBlur=9;ctx.stroke();ctx.shadowBlur=0;
  }

  function modeledMidnightAnchor(date){
    var previous=recordForDate(addDays(date,-1));
    var readings=previous&&Array.isArray(previous.readings)?previous.readings.filter(function(reading){
      return Number.isFinite(Number(reading.minute))&&Number.isFinite(Number(reading.value));
    }).slice().sort(function(a,b){return Number(a.minute)-Number(b.minute);}):[];
    if(!readings.length) return 0;
    var lastValue=Number(readings[readings.length-1].value);
    return Math.max(0,1.03+.714*lastValue);
  }

  function buildTodayCurve(displayDate,visibleStart,visibleEnd){
    visibleStart=Number.isFinite(visibleStart)?visibleStart:-144;
    visibleEnd=Number.isFinite(visibleEnd)?visibleEnd:1584;
    var actual=[];
    for(var offset=-2;offset<=2;offset++){
      var date=addDays(displayDate,offset),record=dailyByDate[date]||payloadDays.find(function(day){return day.localDate===date;})||null;
      if(date>localToday||!record||!Array.isArray(record.readings)) continue;
      record.readings.forEach(function(reading){actual.push({date:date,localMinute:Number(reading.minute),minute:offset*1440+Number(reading.minute),value:Number(reading.value)});});
    }
    actual.sort(function(a,b){return a.minute-b.minute;});
    var curvePoints=actual.slice();
    for(var boundaryOffset=-1;boundaryOffset<=1;boundaryOffset++){
      var boundaryDate=addDays(displayDate,boundaryOffset);
      if(boundaryDate>localToday) continue;
      var boundaryMinute=boundaryOffset*1440;
      if(!curvePoints.some(function(point){return point.minute===boundaryMinute;})){
        var anchorValue=modeledMidnightAnchor(boundaryDate);
        if(anchorValue>0) curvePoints.push({date:boundaryDate,localMinute:0,minute:boundaryMinute,value:anchorValue,synthetic:true});
      }
    }
    curvePoints.sort(function(a,b){return a.minute-b.minute;});
    var rawMax=Math.max.apply(null,actual.filter(function(point){return point.minute>=visibleStart&&point.minute<=visibleEnd;}).map(function(point){return point.value;}).concat([0]));
    var ceiling=todayCurveCeiling(rawMax),rawSegments=[],current=[];
    curvePoints.forEach(function(point){if(current.length&&point.minute-current[current.length-1].minute>1440){rawSegments.push(current);current=[];}current.push(point);});
    if(current.length) rawSegments.push(current);
    var sampled=[];
    rawSegments.forEach(function(segment,index){
      var knots=segment.map(function(point){return {minute:point.minute,value:point.value};}),first=knots[0],last=knots[knots.length-1],firstDayStart=Math.floor(first.minute/1440)*1440;
      if(first.minute>firstDayStart&&first.minute-firstDayStart<=1440&&!knots.some(function(knot){return knot.minute===firstDayStart;})) knots.push({minute:firstDayStart,value:0});
      var lastDayEnd=Math.floor(last.minute/1440)*1440+1440;
      if(index<rawSegments.length-1&&last.minute<lastDayEnd&&lastDayEnd-last.minute<=1440&&!knots.some(function(knot){return knot.minute===lastDayEnd;})) knots.push({minute:lastDayEnd,value:0});
      knots.sort(function(a,b){return a.minute-b.minute;});
      var from=Math.max(visibleStart,knots[0].minute),to=Math.min(visibleEnd,knots[knots.length-1].minute);
      var segmentSamples=sampleConstrainedKnots(knots,from,to);if(segmentSamples.length>=2) sampled.push(segmentSamples);
    });
    return {start:visibleStart,end:visibleEnd,ceiling:ceiling,segments:sampled,actual:actual.filter(function(point){return point.minute>=visibleStart&&point.minute<=visibleEnd;})};
  }

  function todayCurveCeiling(rawMax){
    rawMax=Math.max(0,Number(rawMax)||0);
    return Math.max(3,Math.round(rawMax)+3);
  }

  async function restoreLatestPayload(){
    if(params.get('d')||!deviceId) return false;
    var select='last_t_param,last_d_param,last_a_param,last_s_param,last_ws_param,last_tz_param,last_x_param,last_m_param,last_r_param,time_zone,firmware_ver,patient_id';
    try{
      var response=await fetch(SUPABASE_URL+'/rest/v1/devices?device_id=eq.'+encodeURIComponent(deviceId)+'&select='+select+'&limit=1',{headers:headers()});
      var rows=response.ok?await response.json():[];
      if(!rows.length||!rows[0].last_d_param) return false;
      var row=rows[0];
      var url=new URL(window.location.href);
      [['t','last_t_param'],['d','last_d_param'],['a','last_a_param'],['s','last_s_param'],['ws','last_ws_param'],['tz','last_tz_param'],['x','last_x_param'],['m','last_m_param'],['r','last_r_param'],['z','time_zone'],['v','firmware_ver'],['p','patient_id']].forEach(function(pair){
        var value=row[pair[1]];
        if(value!==null&&value!==undefined&&value!=='') url.searchParams.set(pair[0],value);
        else url.searchParams.delete(pair[0]);
      });
      window.location.replace(url.toString());
      return true;
    }catch(error){ return false; }
  }

  function payloadWindowStart(dayCount,tzOffset){
    var ws=params.get('ws')||'';
    var wsDay=parseInt(ws,36);
    var fw=parseFloat(params.get('v')||'0');
    if(isFinite(wsDay)&&wsDay>0){
      if(fw>0&&fw<=3.042) wsDay-=dayCount-1;
      return wsDay*86400;
    }
    var shifted=new Date(Date.now()-tzOffset*60000);
    var day=Math.floor(Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),shifted.getUTCDate())/86400000);
    var daysToSaturday=(6-shifted.getUTCDay()+7)%7;
    return (day+daysToSaturday-(dayCount-1))*86400;
  }

  function parsePayload(){
    var dParam=params.get('d')||'';
    var blocks=dParam?dParam.split('|'):[];
    var dayCount=blocks.length||21;
    payloadMeta=Fox2PayloadCodec.decode(params,dayCount);
    if(!payloadMeta.supported) return [];
    timeMeta=Fox2TimeCodec.decode(params,payloadMeta);

    var tzRaw=params.get('tz');
    var tzOffset=tzRaw!==null&&tzRaw!==''?parseInt(tzRaw,10):new Date().getTimezoneOffset();
    if(!isFinite(tzOffset)) tzOffset=new Date().getTimezoneOffset();
    var shifted=new Date(Date.now()-tzOffset*60000);
    localToday=isoDate(shifted);
    var windowStart=payloadWindowStart(dayCount,tzOffset);
    var inferredToday=Math.floor((Date.parse(localToday+'T00:00:00Z')/1000-windowStart)/86400);
    var aParam=params.get('a')||'';
    var fixedAuc={};
    var legacyAuc={};
    if(aParam&&aParam.indexOf(':')<0&&aParam.indexOf(',')<0){
      for(var ai=0;ai*2+2<=aParam.length;ai++){
        var fixed=parseInt(aParam.slice(ai*2,ai*2+2),36);
        if(isFinite(fixed)) fixedAuc[ai]=fixed;
        if(fixed>0) legacyAuc[ai]=fixed;
      }
    }else if(aParam){
      aParam.split(',').forEach(function(part,index){
        var pair=part.split(':');
        var slot=pair.length===2?parseInt(pair[0],36):index;
        var value=parseFloat(pair.length===2?pair[1]:pair[0]);
        if(isFinite(slot)&&isFinite(value)&&value>0) legacyAuc[slot]=value;
      });
    }

    return blocks.map(function(block,index){
      var colon=block.indexOf(':');
      var encoded=colon>=0?block.slice(colon+1):'';
      var dayEpoch=windowStart+index*86400;
      var date=isoDate(new Date(dayEpoch*1000));
      var readings=[];
      for(var i=0;i+4<=encoded.length;i+=4){
        var minute=parseInt(encoded.slice(i,i+2),36);
        var value=parseInt(encoded.slice(i+2,i+4),36)/10;
        if(isFinite(minute)&&isFinite(value)) readings.push({minute:minute,value:value});
      }
      var metaDay=payloadMeta.days&&payloadMeta.days[index]||{};
      var measured=typeof metaDay.measured==='boolean'?metaDay.measured:(legacyAuc[index]!==undefined||readings.length>0);
      var future=payloadMeta.schemaVersion===2?!!metaDay.isFuture:index>inferredToday;
      var dayState=payloadMeta.schemaVersion===2?metaDay.dayState:(future?null:index===inferredToday?'provisional':'complete');
      if(!measured) dayState=null;
      var authoritative=payloadMeta.schemaVersion===2?measured&&fixedAuc[index]!==undefined:legacyAuc[index]!==undefined;
      var auc=payloadMeta.schemaVersion===2?fixedAuc[index]:legacyAuc[index];
      var represented=payloadMeta.schemaVersion===2
        ?metaDay.representedMinutes
        :(dayState==='complete'?1440:Fox2PayloadCodec.inferLegacyRepresentedMinutes(readings));
      var record=Fox2DailyRecord.normalizeDay({
        localDate:date,
        measured:measured,
        canonicalAuc:auc,
        aucAuthoritative:authoritative,
        representedMinutes:represented,
        dayState:dayState,
        scoreAlgorithm:payloadMeta.scoreAlgorithm,
        payloadSchema:payloadMeta.schemaLabel
      });
      record.readings=readings;
      record.isFuture=future;
      return record;
    });
  }

  async function loadDailyHistory(){
    if(!deviceId||readOnlyShare) return [];
    try{
      return await Fox2DataFetch.fetchAllRows(SUPABASE_URL,'/rest/v1/daily_scores?device_id=eq.'+encodeURIComponent(deviceId)+'&select=day_date,auc_score,represented_duration_minutes,score_algorithm,payload_ver&order=day_date.asc',headers());
    }catch(error){ return []; }
  }

  async function loadMeasurementHistory(){
    if(!deviceId||readOnlyShare) return [];
    try{
      return await Fox2DataFetch.fetchAllRows(SUPABASE_URL,'/rest/v1/readings?device_id=eq.'+encodeURIComponent(deviceId)+'&select=local_date,local_minute,ppm&order=reading_ts.asc',headers());
    }catch(error){ return []; }
  }

  function mergeDailyHistory(rows){
    dailyByDate={};
    (rows||[]).forEach(function(row){
      if(!row||!row.day_date||!Number.isFinite(Number(row.auc_score))) return;
      var represented=Number(row.represented_duration_minutes)||null;
      if(!represented&&String(row.day_date)<localToday) represented=1440;
      var record=Fox2DailyRecord.normalizeDay({
        localDate:String(row.day_date),measured:true,canonicalAuc:Number(row.auc_score),
        aucAuthoritative:true,representedMinutes:represented,
        dayState:represented===1440?'complete':'provisional',
        scoreAlgorithm:row.score_algorithm,payloadSchema:row.payload_ver
      });
      dailyByDate[record.localDate]=record;
    });
    if(readOnlyShare&&sharedSnapshot&&Array.isArray(sharedSnapshot.days)){
      sharedSnapshot.days.forEach(function(day){
        if(!day||!day.date||!Number.isFinite(Number(day.score))) return;
        var record=Fox2DailyRecord.normalizeDay({
          localDate:String(day.date),measured:true,canonicalAuc:Number(day.score),
          aucAuthoritative:true,representedMinutes:1440,dayState:'complete',
          scoreAlgorithm:null,payloadSchema:'frozen_v1'
        });
        dailyByDate[record.localDate]=record;
      });
    }
    payloadDays.forEach(function(record){
      if(!record.measured||record.canonicalAuc===null) return;
      var existing=dailyByDate[record.localDate];
      var merged=existing?Fox2DailyRecord.mergeRecord(existing,record,{incomingIsNewer:true}):record;
      merged.readings=record.readings;
      dailyByDate[record.localDate]=merged;
    });
  }

  function mergeMeasurementHistory(rows){
    var byKey={};
    (rows||[]).forEach(function(row){
      var date=String(row&&row.local_date||'');
      var minute=Number(row&&row.local_minute);
      var value=Number(row&&row.ppm);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(minute)||!Number.isFinite(value)) return;
      var point={date:date,minute:Math.max(0,Math.min(1439,minute)),value:value};
      byKey[date+':'+point.minute+':'+value]=point;
    });
    payloadDays.forEach(function(day){
      (day.readings||[]).forEach(function(reading){
        var point={date:day.localDate,minute:Number(reading.minute),value:Number(reading.value)};
        if(!Number.isFinite(point.minute)||!Number.isFinite(point.value)) return;
        byKey[point.date+':'+point.minute+':'+point.value]=point;
      });
    });
    measurementHistory=Object.keys(byKey).map(function(key){return byKey[key];}).sort(function(a,b){
      return a.date===b.date?a.minute-b.minute:a.date.localeCompare(b.date);
    });
    measurementHistory.forEach(function(point){
      var record=dailyByDate[point.date];if(!record) return;
      if(!Array.isArray(record.readings)) record.readings=[];
      if(!record.readings.some(function(reading){return Number(reading.minute)===point.minute&&Number(reading.value)===point.value;})) record.readings.push({minute:point.minute,value:point.value});
      record.readings.sort(function(a,b){return a.minute-b.minute;});
    });
  }

  function formatTime(minute){
    var hour=Math.floor(minute/60),minutes=minute%60;
    var suffix=hour>=12?'PM':'AM';
    var display=hour%12||12;
    return display+':'+String(minutes).padStart(2,'0')+' '+suffix;
  }

  function availableTodayDates(){
    var dates=Object.keys(dailyByDate).concat(payloadDays.map(function(day){return day.localDate;})).filter(function(date){
      var record=recordForDate(date);return date&&date<=localToday&&record&&record.measured;
    });
    var selected=selectedTodayDate||localToday;
    if(selected&&selected<=localToday&&!dates.includes(selected)) dates.push(selected);
    if(localToday&&!dates.includes(localToday)) dates.push(localToday);
    return Array.from(new Set(dates)).sort();
  }

  function shouldCelebrateWeekDay(date,measured){
    if(date!==localToday) return false;
    var key='fox2-week-day-seen:'+(deviceId||'demo')+':'+date;
    try{
      if(!measured){localStorage.removeItem(key);return false;}
      if(localStorage.getItem(key)) return false;
      localStorage.setItem(key,'1');return true;
    }catch(error){return false;}
  }

  function renderDayRail(){
    var rail=document.getElementById('day-rail'),displayed=selectedTodayDate||localToday;
    var end=addDays(displayed,2);
    if(end>localToday) end=localToday;
    var focused=rail.contains(document.activeElement);
    rail.innerHTML=Array.from({length:5},function(_,index){
      var date=addDays(end,index-4),record=recordForDate(date),today=date===localToday,selected=date===displayed;
      var classes=['day-rail-button'];
      if(today) classes.push('is-today');
      if(shouldCelebrateWeekDay(date,!!(record&&record.measured))) classes.push('is-celebrating');
      var title=today?'Today':formatDate(date,{weekday:'short'});
      var label=formatDate(date,{weekday:'long',month:'long',day:'numeric'})+(record&&record.measured?'':', no measurements');
      var disabled=readOnlyShare&&!record&&!selected?' disabled':'';
      return '<button class="'+classes.join(' ')+'" type="button" data-rail-date="'+date+'" aria-label="'+escapeHtml(label)+'" aria-pressed="'+selected+'"'+disabled+'><span>'+escapeHtml(title)+'</span><span>'+escapeHtml(formatDate(date))+'</span><i aria-hidden="true"></i></button>';
    }).join('');
    if(focused) rail.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }

  function clearDayPointPopup(target){
    var handlers=target&&target._pointPopupHandlers;if(!handlers) return;
    target.removeEventListener('touchstart',handlers.touchstart);
    target.removeEventListener('touchend',handlers.touchend);
    target.removeEventListener('click',handlers.click);
    target._pointPopupHandlers=null;
  }

  function bindDayPointPopup(target,canvas,dots){
    if(target.id!=='day-chart') return;
    var popup=document.createElement('div');popup.className='point-popup';popup.hidden=true;popup.innerHTML='<strong></strong><span></span><p>This shows your fat use at that moment.</p>';target.appendChild(popup);
    var startX=0,startY=0,startAt=0,lastTouch=0,hitRadius=44;
    function hide(){popup.hidden=true;}
    function handle(clientX,clientY){
      var rect=canvas.getBoundingClientRect(),x=clientX-rect.left,y=clientY-rect.top,best=null,bestDistance=hitRadius*hitRadius;
      dots.forEach(function(dot){var dx=dot.x-x,dy=dot.y-y,distance=dx*dx+dy*dy;if(distance<bestDistance){best=dot;bestDistance=distance;}});
      if(!best){hide();return;}
      var value=popup.querySelector('strong'),time=popup.querySelector('span');value.textContent='Zone '+Math.round(best.value);value.style.color=tierColor(best.value);time.textContent=formatTime(best.minute);
      popup.hidden=false;var left=Math.max(4,Math.min(best.x-popup.offsetWidth/2,target.clientWidth-popup.offsetWidth-4)),above=best.y-popup.offsetHeight-12,top=above>=4?above:best.y+18;popup.style.left=left+'px';popup.style.top=top+'px';
    }
    function touchstart(event){var touch=event.touches&&event.touches[0];if(!touch) return;startX=touch.clientX;startY=touch.clientY;startAt=Date.now();}
    function touchend(event){var touch=event.changedTouches&&event.changedTouches[0];if(!touch) return;lastTouch=Date.now();if(lastTouch-startAt<300&&Math.abs(touch.clientX-startX)<14&&Math.abs(touch.clientY-startY)<14) handle(touch.clientX,touch.clientY);}
    function click(event){if(Date.now()-lastTouch<500) return;handle(event.clientX,event.clientY);}
    target.addEventListener('touchstart',touchstart,{passive:true});target.addEventListener('touchend',touchend,{passive:true});target.addEventListener('click',click);
    target._pointPopupHandlers={touchstart:touchstart,touchend:touchend,click:click};
  }

  function todayPlotX(minute,width){return width*(.1+.8*minute/1440);}

  function renderDayChart(record,displayDate,target,empty,animation){
    clearDayPointPopup(target);
    if(target._timelineFrame) cancelAnimationFrame(target._timelineFrame);
    var readings=record&&record.readings||[];
    empty.hidden=!!readings.length;
    var curve=buildTodayCurve(displayDate);
    target.innerHTML='<canvas aria-hidden="true"></canvas>';
    target.setAttribute('aria-label','Fat Use Zone measurements for '+formatDate(displayDate,{weekday:'long',month:'long',day:'numeric'}));
    var canvas=target.querySelector('canvas'),width=target.clientWidth,height=target.clientHeight,dpr=window.devicePixelRatio||1;
    canvas.width=width*dpr;canvas.height=height*dpr;
    if(!width||!height) return;
    var ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    var base=height-24,padT=22,ceiling=curve.ceiling;
    var x=function(minute){return todayPlotX(minute,width);};
    var y=function(value){return base-Math.max(0,Math.min(ceiling,value))/ceiling*(base-padT);};
    var dots=[];

    function vertical(minute,top){
      var xx=x(minute);ctx.beginPath();ctx.moveTo(xx,top);ctx.lineTo(xx,base);ctx.stroke();
    }

    function draw(progress){
      ctx.clearRect(0,0,width,height);
      ctx.strokeStyle='rgba(255,255,255,.08)';ctx.lineWidth=1;
      [360,720,1080].forEach(function(minute){vertical(minute,padT);});
      ctx.strokeStyle='rgba(255,255,255,.24)';ctx.setLineDash([4,6]);
      [0,1440].forEach(function(minute){vertical(minute,14);});
      ctx.setLineDash([]);
      if(readings.length){
        var reveal=animation&&progress<1?animation.fromMinute+(animation.toMinute-animation.fromMinute)*progress:curve.end;
        ctx.save();ctx.beginPath();ctx.rect(0,padT,x(reveal),base-padT);ctx.clip();
        curve.segments.forEach(function(samples){drawTodayArea(ctx,samples,base,padT,x,y);});
        ctx.restore();
        curve.segments.forEach(function(samples){drawTodayLine(ctx,samples,x,y);});
      }
      ctx.strokeStyle='rgba(255,255,255,.19)';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(6,base);ctx.lineTo(width-6,base);ctx.stroke();

      dots=[];
      if(readings.length) curve.actual.filter(function(item){return item.date===displayDate;}).forEach(function(item){
        var xx=x(item.minute),yy=y(item.value),color=tierColor(item.value);
        dots.push({x:xx,y:yy,value:item.value,minute:item.localMinute,date:item.date});
        ctx.beginPath();ctx.arc(xx,yy,7,0,Math.PI*2);ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=12;ctx.fill();ctx.shadowBlur=0;
        ctx.fillStyle='#fff';ctx.font='800 14px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom';
        ctx.fillText(Math.round(item.value),xx,yy-10);
      });

      ctx.fillStyle='#a5a5ab';ctx.font='650 11px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='center';ctx.textBaseline='alphabetic';
      [[0,'12a'],[360,'6a'],[720,'12p'],[1080,'6p'],[1440,'12a']].forEach(function(pair){ctx.fillText(pair[1],x(pair[0]),base+17);});
      if(animation&&animation.scoreElement){
        var animatedScore=Math.round(animation.fromScore+(animation.toScore-animation.fromScore)*progress);
        setTimelineScore(animation.scoreElement,animatedScore);
      }
    }

    if(animation&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      var started=performance.now(),duration=2000;
      draw(0);
      function frame(now){
        var raw=Math.min(1,(now-started)/duration),eased=1-Math.pow(1-raw,3);draw(eased);
        if(raw<1) target._timelineFrame=requestAnimationFrame(frame);else bindDayPointPopup(target,canvas,dots);
      }
      target._timelineFrame=requestAnimationFrame(frame);
    }else{
      draw(1);bindDayPointPopup(target,canvas,dots);
    }
  }

  function recordForDate(date){
    return dailyByDate[date]||payloadDays.find(function(day){return day.localDate===date;})||null;
  }

  function dailyScoreColor(value){
    return Math.round(value)>=scoreColorThreshold?amberScoreText:brightScoreOrange;
  }

  function setTimelineScore(element,value){
    element.textContent=value===null?'—':String(value);
    element.style.color=value===null?'':dailyScoreColor(value);
  }

  function dailyBarBackground(value){
    return Math.round(value)>=scoreColorThreshold?darkScoreOrange:brightScoreOrange;
  }

  function noMeasurementCopy(date){
    return date===localToday?'Take a measurement, then tap your phone to see it here.':'No measurements';
  }

  function tagsAvailable(){return !!deviceId&&!readOnlyShare;}

  function tagRowUrl(date){
    return SUPABASE_URL+'/rest/v1/day_tags?device_id=eq.'+encodeURIComponent(deviceId)+'&day_date=eq.'+date;
  }

  function renderDayTagLine(line,date){
    line.hidden=!tagsAvailable();
    if(line.hidden) return;
    var row=tagRows.get(date),events=row&&Array.isArray(row.events)?row.events:[];
    var loading=!tagRows.has(date),displayed=events.filter(function(event){return event&&Number.isFinite(event.minute)&&event.minute>=0&&event.minute<1440;});
    line.classList.toggle('is-empty',!displayed.length);
    line.textContent=displayed.length||loading?'':'Drag tags here';
    events.forEach(function(event,index){
      if(!displayed.includes(event)) return;
      var button=document.createElement('button');
      button.type='button';button.dataset.tagIndex=index;
      button.style.left=todayPlotX(event.minute,100)+'%';
      button.textContent=event.icon;
      button.setAttribute('aria-label',(event.name||'Tag')+' at '+formatTime(event.minute));
      if(event.note) button.title=event.note;
      line.appendChild(button);
    });
  }

  function showTagStatus(message){
    var status=document.getElementById('day-tag-status');
    status.textContent=message;status.hidden=!message;
  }

  async function refreshDayTags(date){
    if(!tagsAvailable()||tagRows.has(date)||tagLoads.has(date)) return;
    showTagStatus('');
    var load=(async function(){
      var response=await fetch(tagRowUrl(date)+'&select=events,tray_tags,note,updated_at&limit=1',{headers:headers()});
      if(!response.ok) throw new Error('Tag read failed');
      var rows=await response.json();
      tagRows.set(date,rows[0]||null);
    })();
    tagLoads.set(date,load);
    try{await load;}
    catch(error){if(selectedTodayDate===date) showTagStatus('Tags couldn’t load. Tap the date to try again.');}
    finally{tagLoads.delete(date);}
    if(selectedTodayDate===date) renderDayTagLine(document.getElementById('day-tag-line'),date);
  }

  function openDayTagEditor(tag,index,minute){
    if(tagSaving) return;
    var date=selectedTodayDate;
    if(!tagRows.has(date)){
      if(!tagLoads.has(date)) refreshDayTags(date);
      return;
    }
    var row=tagRows.get(date),existing=row&&Array.isArray(row.events)?row.events[index]:null;
    if(!tag&&!existing) return;
    var event=existing||{icon:tag[0],name:tag[1]};
    var record=recordForDate(date),readings=record&&record.readings||[];
    if(minute==null) minute=existing?existing.minute:readings.length?readings[readings.length-1].minute:720;
    tagDraft={date:date,index:index,event:event,row:row};
    document.getElementById('day-tag-title').textContent=event.name||'Tag';
    document.getElementById('day-tag-time').value=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
    document.getElementById('day-tag-note-field').hidden=event.icon!=='✏️';
    document.getElementById('day-tag-note').value=event.note||'';
    document.getElementById('day-tag-error').hidden=true;
    document.getElementById('day-tag-remove').hidden=!existing;
    document.getElementById('day-tag-dialog').showModal();
  }

  async function persistDayTag(date,row,index,event){
    var events=row&&Array.isArray(row.events)?row.events.slice():[];
    var tray=row&&Array.isArray(row.tray_tags)?row.tray_tags.slice():[];
    if(!event) events.splice(index,1);
    else{
      if(index===null) events.push(event);
      else events[index]=event;
      if(!tray.includes(event.icon)) tray.push(event.icon);
    }
    var payload={events:events,tray_tags:tray,updated_at:new Date().toISOString()};
    var url=row?tagRowUrl(date)+'&updated_at='+(row.updated_at?'eq.'+encodeURIComponent(row.updated_at):'is.null'):SUPABASE_URL+'/rest/v1/day_tags';
    if(!row) Object.assign(payload,{device_id:deviceId,day_date:date,note:''});
    var response=await fetch(url,{method:row?'PATCH':'POST',headers:headers({Prefer:'return=representation'}),body:JSON.stringify(payload)});
    if(!response.ok&&response.status!==409) throw new Error('Tag write failed');
    var saved=response.ok?await response.json():[];
    if(!saved.length){
      tagRows.delete(date);
      await refreshDayTags(date);
      return false;
    }
    tagRows.set(date,saved[0]);
    if(selectedTodayDate===date) renderDayTagLine(document.getElementById('day-tag-line'),date);
    return true;
  }

  async function saveDayTag(remove){
    if(!tagDraft||tagSaving) return;
    var draft=tagDraft,dialog=document.getElementById('day-tag-dialog'),errorCopy=document.getElementById('day-tag-error'),event=null;
    if(!remove){
      var value=document.getElementById('day-tag-time').value.split(':').map(Number);
      event=Object.assign({},draft.event,{minute:value[0]*60+value[1]});
      if(event.icon==='✏️') event.note=document.getElementById('day-tag-note').value.trim();
    }
    var controls=[document.getElementById('day-tag-save'),document.getElementById('day-tag-remove'),document.getElementById('day-tag-close')];
    tagSaving=true;controls.forEach(function(button){button.disabled=true;});errorCopy.hidden=true;
    try{
      var saved=await persistDayTag(draft.date,draft.row,draft.index,event);
      dialog.close();
      if(!saved) showTagStatus('These tags changed elsewhere. Please try again.');
    }catch(error){errorCopy.textContent='This tag couldn’t be saved. Please try again.';errorCopy.hidden=false;}
    finally{tagSaving=false;controls.forEach(function(button){button.disabled=false;});}
  }

  async function dropDayTag(drag,minute){
    if(tagSaving||drag.date!==selectedTodayDate) return;
    var removing=minute===null;
    if(removing&&drag.index===null) return;
    if(drag.index===null&&drag.tag[0]==='✏️'){
      if(!tagRows.has(drag.date)){
        try{await (tagLoads.get(drag.date)||refreshDayTags(drag.date));}catch(error){return;}
      }
      if(drag.date===selectedTodayDate) openDayTagEditor(drag.tag,null,minute);
      return;
    }
    tagSaving=true;
    try{
      if(!tagRows.has(drag.date)) await (tagLoads.get(drag.date)||refreshDayTags(drag.date));
      if(!tagRows.has(drag.date)) throw new Error('Tags unavailable');
      var row=tagRows.get(drag.date);
      var event=drag.index===null?{icon:drag.tag[0],name:drag.tag[1]}:row&&row.events[drag.index];
      if(!event||event.minute===minute) return;
      showTagStatus('');
      var saved=await persistDayTag(drag.date,row,drag.index,removing?null:Object.assign({},event,{minute:minute}));
      if(!saved&&drag.date===selectedTodayDate) showTagStatus('These tags changed elsewhere. Please try again.');
    }catch(error){
      if(drag.date===selectedTodayDate) showTagStatus(removing?'This tag couldn’t be removed. Please try again.':'This tag couldn’t be saved. Please try again.');
    }finally{tagSaving=false;}
  }

  function bindDayTags(){
    var tray=document.getElementById('day-tag-tray'),line=document.getElementById('day-tag-line'),plot=document.getElementById('day-chart');
    var dialog=document.getElementById('day-tag-dialog'),ghost=document.getElementById('day-tag-ghost'),cursor=document.getElementById('day-tag-cursor');
    var drag=null,suppressClickUntil=0;
    tray.innerHTML=dayTags.map(function(tag,index){
      return '<button type="button" draggable="false" data-tray-tag="'+index+'"><span aria-hidden="true">'+tag[0]+'</span>'+tag[1]+'</button>';
    }).join('');
    tray.addEventListener('click',function(event){
      var button=event.target.closest('[data-tray-tag]');
      if(button&&Date.now()>=suppressClickUntil) openDayTagEditor(dayTags[button.dataset.trayTag],null,null);
    });
    function dropLocation(x,y){
      var graph=plot.getBoundingClientRect(),axis=line.getBoundingClientRect();
      if(line.hidden||!graph.width||x<graph.left-8||x>graph.right+8||y<graph.top-8||y>axis.bottom+4) return null;
      var minute=((x-graph.left)/graph.width-.1)/.8*1440;
      minute=Math.max(0,Math.min(1439,Math.round(minute/15)*15));
      return {minute:minute,x:graph.left+todayPlotX(minute,graph.width),top:graph.top,height:axis.top-graph.top};
    }
    function clearDrag(){
      if(!drag) return;
      drag.source.style.touchAction='';
      drag.source.classList.remove('is-tag-dragging');
      drag=null;ghost.hidden=true;cursor.hidden=true;line.classList.remove('is-target');
    }
    function hidePlacedTagTime(){
      var marker=plot.querySelector('.is-placed-time');
      if(marker) marker.remove();
    }
    function showPlacedTagTime(minute){
      hidePlacedTagTime();
      var marker=document.createElement('div'),label=document.createElement('span');
      marker.className='day-tag-cursor is-placed-time';
      marker.style.left=todayPlotX(minute,100)+'%';
      marker.setAttribute('aria-hidden','true');
      label.textContent=formatTime(minute);
      marker.appendChild(label);
      plot.appendChild(marker);
      setTimeout(function(){marker.remove();},1600);
    }
    function updateDrag(x,y){
      ghost.style.left=x+'px';ghost.style.top=y+'px';
      var drop=dropLocation(x,y);
      var removing=drag.index!==null&&!drop;
      ghost.classList.toggle('is-removing',removing);
      ghost.lastElementChild.textContent=removing?'Release to delete':drag.tag[1];
      cursor.hidden=!drop;line.classList.toggle('is-target',!!drop);
      if(!drop) return;
      cursor.style.left=drop.x+'px';cursor.style.top=drop.top+'px';cursor.style.height=drop.height+'px';
      cursor.firstElementChild.textContent=formatTime(drop.minute);
    }
    function startDrag(x,y){
      hidePlacedTagTime();
      drag.active=true;drag.source.classList.add('is-tag-dragging');
      drag.source.style.touchAction='none';
      if(drag.kind==='pointer'){
        try{drag.source.setPointerCapture(drag.id);}catch(error){}
      }
      ghost.firstElementChild.textContent=drag.tag[0];
      ghost.hidden=false;updateDrag(x,y);
    }
    function press(target,point,id,kind){
      if(drag||tagSaving) return;
      var source=target.closest('[data-tray-tag],[data-tag-index]');
      if(!source) return;
      var date=selectedTodayDate,row=tagRows.get(date),index=null;
      var tag=dayTags[source.dataset.trayTag];
      if(source.hasAttribute('data-tag-index')){
        index=Number(source.dataset.tagIndex);
        var event=row&&row.events[index];
        if(!event) return;
        tag=[event.icon,event.name||'Tag'];
      }
      suppressClickUntil=0;
      drag={kind:kind,id:id,source:source,tag:tag,index:index,date:date,x:point.clientX,y:point.clientY,active:false};
    }
    function move(event,point){
      var dx=point.clientX-drag.x,dy=point.clientY-drag.y;
      if(!drag.active){
        var adx=Math.abs(dx),ady=Math.abs(dy);
        var distance=Math.sqrt(adx*adx+ady*ady);
        if(drag.index===null?distance<3:distance<=7) return;
        // October's tray starts a drag on upward motion and leaves sideways motion to native scrolling.
        if(drag.index===null&&!(ady>adx*.36&&dy<0)) return;
        if(event.cancelable) event.preventDefault();
        startDrag(point.clientX,point.clientY);
        return;
      }
      if(event.cancelable) event.preventDefault();
      updateDrag(point.clientX,point.clientY);
    }
    function release(event,point){
      var finished=drag,drop=finished.active&&dropLocation(point.clientX,point.clientY);
      clearDrag();
      if(!finished.active) return;
      if(event.cancelable) event.preventDefault();
      suppressClickUntil=Date.now()+450;
      if(drop) dropDayTag(finished,drop.minute);
      else if(finished.index!==null) dropDayTag(finished,null);
    }
    function findTouch(event){
      return Array.from(event.changedTouches).find(function(touch){return touch.identifier===drag.id;});
    }
    [tray,line].forEach(function(surface){
      surface.addEventListener('contextmenu',function(event){event.preventDefault();});
      surface.addEventListener('dragstart',function(event){event.preventDefault();});
      surface.addEventListener('pointerdown',function(event){
        if(event.pointerType!=='touch'&&event.button===0) press(event.target,event,event.pointerId,'pointer');
      });
      surface.addEventListener('touchstart',function(event){
        if(event.touches.length!==1){clearDrag();return;}
        var touch=event.changedTouches[0];
        if(touch) press(event.target,touch,touch.identifier,'touch');
      },{passive:true});
    });
    window.addEventListener('pointermove',function(event){if(drag&&drag.kind==='pointer'&&drag.id===event.pointerId) move(event,event);});
    window.addEventListener('pointerup',function(event){if(drag&&drag.kind==='pointer'&&drag.id===event.pointerId) release(event,event);});
    window.addEventListener('pointercancel',function(event){if(drag&&drag.kind==='pointer'&&drag.id===event.pointerId) clearDrag();});
    document.addEventListener('touchmove',function(event){if(drag&&drag.kind==='touch'){var touch=findTouch(event);if(touch) move(event,touch);}}, {passive:false});
    document.addEventListener('touchend',function(event){if(drag&&drag.kind==='touch'){var touch=findTouch(event);if(touch) release(event,touch);}}, {passive:false});
    document.addEventListener('touchcancel',function(event){if(drag&&drag.kind==='touch'&&findTouch(event)) clearDrag();}, {passive:true});
    window.addEventListener('blur',clearDrag);
    line.addEventListener('click',function(event){
      var button=event.target.closest('[data-tag-index]');
      if(!button||Date.now()<suppressClickUntil) return;
      var index=Number(button.dataset.tagIndex),row=tagRows.get(selectedTodayDate);
      var placed=row&&row.events[index];
      if(!placed) return;
      if(placed.icon==='✏️') openDayTagEditor(null,index,null);
      else showPlacedTagTime(placed.minute);
    });
    document.getElementById('day-tag-form').addEventListener('submit',function(event){event.preventDefault();saveDayTag(false);});
    document.getElementById('day-tag-remove').addEventListener('click',function(){saveDayTag(true);});
    document.getElementById('day-tag-close').addEventListener('click',function(){dialog.close();});
    dialog.addEventListener('cancel',function(event){if(tagSaving) event.preventDefault();});
  }

  function scoreRingBandAreas(curve){
    var areas=[0,0,0,0],edges=[0].concat(zoneThresholds).concat([Infinity]);
    curve.segments.forEach(function(samples){
      for(var index=1;index<samples.length;index++){
        var previous=samples[index-1],current=samples[index];
        var minutes=Math.max(0,Number(current.minute)-Number(previous.minute));
        var height=Math.max(0,(Number(previous.value)+Number(current.value))/2);
        if(!minutes||!Number.isFinite(height)) continue;
        for(var band=0;band<areas.length;band++){
          var thickness=Math.max(0,Math.min(height,edges[band+1])-edges[band]);
          areas[band]+=thickness*minutes;
        }
      }
    });
    return areas;
  }

  function scoreRingColorStops(curve,totalSpan){
    var areas=scoreRingBandAreas(curve),total=areas.reduce(function(sum,area){return sum+area;},0);
    if(!total||!totalSpan) return [{position:0,rgb:zoneRgb[0]},{position:totalSpan,rgb:zoneRgb[0]}];
    var lastBand=areas.reduce(function(last,area,index){return area>0?index:last;},0);
    var stops=[{position:0,rgb:zoneRgb[0]}],cumulative=0;
    for(var band=0;band<lastBand;band++){
      cumulative+=areas[band];
      var boundary=cumulative/total*totalSpan;
      var previousSpan=areas[band]/total*totalSpan,nextSpan=areas[band+1]/total*totalSpan;
      var blend=Math.min(totalSpan*.02,previousSpan*.35,nextSpan*.35);
      stops.push({position:Math.max(0,boundary-blend),rgb:zoneRgb[band]});
      stops.push({position:Math.min(totalSpan,boundary+blend),rgb:zoneRgb[band+1]});
    }
    stops.push({position:totalSpan,rgb:zoneRgb[lastBand]});
    return stops;
  }

  function populateTimelineCard(card,date){
    var record=recordForDate(date),available=record&&record.measured&&Number.isFinite(record.displayDailyFatUse);
    var button=card.querySelector('.timeline-score-button');
    card.querySelector('.day-summary-kicker').textContent=date===localToday?'Today':date===addDays(localToday,-1)?'Yesterday':formatDate(date,{weekday:'long'});
    card.querySelector('.day-summary-date').textContent=formatDate(date);
    button.hidden=!available;
    button.dataset.scoreDate=date;
    setTimelineScore(button.querySelector('.timeline-score-value'),available?record.displayDailyFatUse:null);
    var empty=card.querySelector('.empty-copy');
    empty.textContent=noMeasurementCopy(date);
    renderDayTagLine(card.querySelector('.day-tag-line'),date);
    return {record:record,empty:empty};
  }

  function timelineSyncAnimation(record,date,scoreElement){
    if(readOnlyShare||date!==localToday||!record||record.displayDailyFatUse===null||!Array.isArray(record.readings)||!record.readings.length) return null;
    var latestMinute=Math.max.apply(null,record.readings.map(function(reading){return Number(reading.minute)||0;}));
    var current={score:Number(record.displayDailyFatUse),minute:latestMinute};
    var key='fox2-timeline-seen:'+(deviceId||'demo')+':'+date,previous=null;
    try{previous=JSON.parse(localStorage.getItem(key)||'null');localStorage.setItem(key,JSON.stringify(current));}catch(error){}
    if(!previous||!Number.isFinite(Number(previous.score))||!Number.isFinite(Number(previous.minute))) return null;
    var fromScore=Number(previous.score),fromMinute=Number(previous.minute);
    if(current.score<=fromScore||current.minute<=fromMinute) return null;
    return {fromScore:fromScore,toScore:current.score,fromMinute:fromMinute,toMinute:current.minute,scoreElement:scoreElement};
  }

  function buildGhostDayCard(date){
    if(!date) return null;
    var live=document.querySelector('[data-day-slot="current"] .timeline-card');
    var card=live.cloneNode(true);
    card.classList.add('is-ghost');card.removeAttribute('aria-labelledby');card.setAttribute('aria-hidden','true');card.inert=true;
    card.querySelectorAll('[id]').forEach(function(node){node.removeAttribute('id');});
    populateTimelineCard(card,date);
    return card;
  }

  function refreshDayPager(){
    var track=document.getElementById('day-card-track');if(!track) return;
    var dates=availableTodayDates(),index=dates.indexOf(selectedTodayDate),previous=index>0?dates[index-1]:null,next=index>=0&&index<dates.length-1?dates[index+1]:null;
    [['previous',previous],['next',next]].forEach(function(pair){
      var panel=track.querySelector('[data-day-slot="'+pair[0]+'"]');panel.innerHTML='';var card=buildGhostDayCard(pair[1]);
      if(card){panel.appendChild(card);renderDayChart(recordForDate(pair[1]),pair[1],card.querySelector('.day-chart'),card.querySelector('.empty-copy'));}
    });
    track.classList.add('is-dragging');track.style.transform='translateX(-100%)';void track.offsetWidth;track.classList.remove('is-dragging');
  }

  function renderToday(){
    document.getElementById('loading-card').hidden=true;
    document.getElementById('today-content').hidden=false;
    var displayDate=selectedTodayDate||localToday;
    var record=dailyByDate[displayDate]||payloadDays.find(function(day){return day.localDate===displayDate;})||null;
    if(readOnlyShare&&!record){
      var sharedDates=Object.keys(dailyByDate).sort();
      displayDate=sharedDates.length?sharedDates[sharedDates.length-1]:localToday;
      record=dailyByDate[displayDate]||null;
    }
    selectedTodayDate=displayDate;
    showTagStatus('');
    document.getElementById('day-tag-tray').hidden=!tagsAvailable();
    var card=document.querySelector('[data-day-slot="current"] .timeline-card');
    var populated=populateTimelineCard(card,displayDate);
    var currentScore=card.querySelector('.timeline-score-value');
    var animation=timelineSyncAnimation(record,displayDate,currentScore);
    renderDayChart(record,displayDate,card.querySelector('.day-chart'),populated.empty,animation);
    refreshDayPager();
    renderDayRail();
    refreshDayTags(displayDate);
  }

  function completedRecords(){
    return Object.keys(dailyByDate).sort().map(function(date){return dailyByDate[date];}).filter(function(record){return record&&record.eligibleForTracking;});
  }

  function beforeDatesFor(startDate){
    return completedRecords().filter(function(record){return record.localDate<startDate;}).slice(-3).map(function(record){return record.localDate;});
  }

  function emptyTrackingState(){ return {v:2,tracking:{active:null,history:[]}}; }

  function normalizeTrackingState(remote){
    if(remote&&remote.v===2&&remote.tracking){
      return {v:2,tracking:{active:remote.tracking.active||null,history:Array.isArray(remote.tracking.history)?remote.tracking.history:[]},legacy:remote.legacy||null};
    }
    var state=emptyTrackingState();
    if(remote&&remote.v===1) state.legacy=remote;
    return state;
  }

  function trackingStorageKey(){ return 'fox2-tracking-v2:'+(deviceId||'local'); }

  function medicationStorageKey(id){return trackingStorageKey()+':medication:'+id;}

  function hasTestMedication(item){
    return !!item&&Object.prototype.hasOwnProperty.call(item,'testMedication');
  }

  function medicationForTracking(item){
    if(readOnlyShare) return null;
    if(hasTestMedication(item)) return item.testMedication;
    try{return JSON.parse(localStorage.getItem(medicationStorageKey(item.id))||'null');}
    catch(error){return null;}
  }

  function trackingChanges(item){
    if(!item) return [];
    var habits=Array.isArray(item.changes)?item.changes:[item.name];
    var changes=habits.filter(function(text){return typeof text==='string'&&text.trim();}).slice(0,maxTrackingChanges).map(function(text){return {text:text};});
    var medication=medicationForTracking(item);
    if(changes.length<maxTrackingChanges&&medication&&typeof medication.drug==='string'&&typeof medication.dose==='string'){
      changes.push({drug:medication.drug,dose:medication.dose});
    }
    return changes;
  }

  function trackingChangeLabel(change){
    return change.text||change.drug+' · '+change.dose;
  }

  function trackingHeading(item){
    var changes=trackingChanges(item);
    if(!changes.length) return {title:item.name,details:''};
    if(changes.length===1&&changes[0].text) return {title:changes[0].text,details:''};
    return {title:changes.length===1?'GLP-1 medication':'Your changes',details:'<ul class="tracking-change-list">'+changes.map(function(change){
      return '<li>'+escapeHtml(trackingChangeLabel(change))+'</li>';
    }).join('')+'</ul>'};
  }

  function storeTrackingMedication(id,entries){
    var medication=entries.find(function(change){return change.drug;});
    var key=medicationStorageKey(id);
    try{
      if(medication) localStorage.setItem(key,JSON.stringify({drug:medication.drug,dose:medication.dose}));
      else if(localStorage.getItem(key)!==null) localStorage.removeItem(key);
      return true;
    }catch(error){return false;}
  }

  async function loadTracking(){
    if(readOnlyShare){
      var sharedTracking=sharedSnapshot&&sharedSnapshot.program&&sharedSnapshot.program.tracking;
      trackingState=normalizeTrackingState(sharedTracking||null);
      return;
    }
    try{ trackingState=normalizeTrackingState(JSON.parse(localStorage.getItem(trackingStorageKey())||'null')); }catch(error){ trackingState=emptyTrackingState(); }
    if(!deviceId) return;
    try{
      var response=await fetch(SUPABASE_URL+'/rest/v1/rpc/get_device_program_state',{method:'POST',headers:headers(),body:JSON.stringify({p_device_id:deviceId})});
      var remote=response.ok?await response.json():null;
      if(remote&&remote.state){trackingState=normalizeTrackingState(remote.state);trackingRevision=Number(remote.revision)||0;localStorage.setItem(trackingStorageKey(),JSON.stringify(trackingState));}
    }catch(error){}
  }

  async function saveTracking(){
    if(readOnlyShare) return false;
    localStorage.setItem(trackingStorageKey(),JSON.stringify(trackingState));
    if(!deviceId) return true;
    try{
      var response=await fetch(SUPABASE_URL+'/rest/v1/rpc/save_device_program_state',{method:'POST',headers:headers(),body:JSON.stringify({p_device_id:deviceId,p_state:trackingState,p_expected_revision:trackingRevision})});
      var result=response.ok?await response.json():null;
      if(result&&result.ok){trackingRevision=Number(result.revision)||trackingRevision+1;return true;}
      if(result&&result.conflict&&result.state){trackingState=normalizeTrackingState(result.state);trackingRevision=Number(result.revision)||0;localStorage.setItem(trackingStorageKey(),JSON.stringify(trackingState));renderTracking();renderLog();}
    }catch(error){}
    return false;
  }

  function activeMetrics(active){
    var before=(active.beforeDates||[]).map(function(date){return dailyByDate[date];}).filter(function(record){return record&&record.eligibleForTracking;});
    var tracked=completedRecords().filter(function(record){return record.localDate>=active.startDate&&record.localDate<=active.endDate;});
    var beforeMean=mean(before.map(function(record){return record.dailyFatUse;}));
    var currentMean=mean(tracked.map(function(record){return record.dailyFatUse;}));
    var change=beforeMean&&currentMean!==null?(currentMean-beforeMean)/beforeMean*100:null;
    return {before:before,tracked:tracked,beforeMean:beforeMean,currentMean:currentMean,change:change};
  }

  async function finalizeExpiredTracking(){
    if(readOnlyShare) return;
    var active=trackingState.tracking.active;
    if(!active||localToday<=active.endDate) return;
    active.status='completed';active.actualEndDate=active.endDate;
    trackingState.tracking.history.unshift(active);
    trackingState.tracking.active=null;
    await saveTracking();
  }

  function renderTrackingIntro(){
    if(readOnlyShare) return '<article class="card tracking-intro"><p class="eyebrow">Shared snapshot</p><h1>No Tracking period</h1><p class="tracking-intro-copy">This frozen snapshot does not include a Tracking comparison.</p></article>';
    return '<article class="card tracking-intro"><h2>Track a change</h2><p class="tracking-intro-copy">Choose something you want to try. FOX2 will compare your Daily Fat Use for the next 30 days with your earlier days.</p><button class="primary-button" id="start-tracking-main" type="button">Add tracking</button></article>';
  }

  function renderTrackingWeek(monday){
    var days=Array.from({length:7},function(_,index){
      var date=addDays(monday,index),record=date<=localToday?recordForDate(date):null;
      return {date:date,record:record,score:record&&Number.isFinite(record.displayDailyFatUse)?record.displayDailyFatUse:null};
    });
    var ceiling=Math.max.apply(null,[120].concat(days.map(function(day){return day.score||0;})));
    var populated=days.some(function(day){return day.score!==null;});
    var columns=days.map(function(day){
      var date=day.date,score=day.score,today=date===localToday;
      var partial=score!==null&&today&&day.record.dayState==='provisional';
      var dayLabel=formatDate(date,{weekday:'short',timeZone:'UTC'});
      var fullDate=formatDate(date,{weekday:'long',month:'short',day:'numeric',timeZone:'UTC'});
      var label=fullDate+(score!==null?': '+score+(partial?' so far':''):date>localToday?': upcoming':': no measurements');
      var bar='',value=date<=localToday?'—':'';
      if(score!==null){
        var height=Math.max(2,score/ceiling*100);
        bar='<i class="tracking-week-bar'+(partial?' is-partial':'')+'" style="height:'+height+'%;--bar-color:'+dailyBarBackground(score)+'"></i>';
        value=String(score);
      }
      return '<li class="tracking-week-day'+(today?' is-today':'')+'"><span class="sr-only">'+escapeHtml(label)+'</span><div class="tracking-week-slot" aria-hidden="true">'+bar+'<span class="tracking-week-value"'+(score===null?'':' style="color:'+dailyScoreColor(score)+'"')+'>'+value+'</span></div><span aria-hidden="true">'+escapeHtml(dayLabel)+'</span></li>';
    }).join('');
    return '<ul class="tracking-week-bars" aria-label="Daily Fat Use, Monday through Sunday">'+columns+'</ul>'+(populated?'':'<p class="tracking-week-empty">No measurements this week.</p>');
  }

  function trackingWeekDates(){
    var current=mondayFor(localToday),first=current;
    Object.keys(dailyByDate).concat(payloadDays.map(function(day){return day.localDate;})).forEach(function(date){
      if(date>=first) return;
      var record=recordForDate(date);
      if(record&&Number.isFinite(record.displayDailyFatUse)) first=mondayFor(date);
    });
    return Array.from({length:1+daysBetween(first,current)/7},function(_,i){return addDays(first,i*7);});
  }

  function renderTrackingWeekPager(){
    return '<section class="card tracking-week" aria-labelledby="tracking-week-title">'
      +'<header class="tracking-week-header"><button type="button" data-week-step="-1" aria-label="Previous week">‹</button>'
      +'<div aria-live="polite"><h2 id="tracking-week-title">This week</h2><p class="tracking-week-range"></p></div>'
      +'<button type="button" data-week-step="1" aria-label="Next week">›</button></header>'
      +'<div class="tracking-week-viewport" role="region" aria-label="Weekly Daily Fat Use" tabindex="0"></div></section>';
  }

  function bindTrackingWeek(target){
    var card=target.querySelector('.tracking-week');
    var viewport=card.querySelector('.tracking-week-viewport'),weeks=trackingWeekDates(),last=weeks.length-1;
    var index=weeks.indexOf(selectedTrackingWeek),width=0;
    if(index<0) index=last;
    var previous=card.querySelector('[data-week-step="-1"]'),next=card.querySelector('[data-week-step="1"]');
    var title=card.querySelector('h2'),range=card.querySelector('.tracking-week-range');
    var panels=weeks.map(function(){
      var panel=document.createElement('div');
      panel.className='tracking-week-panel';
      panel.inert=true;
      viewport.appendChild(panel);
      return panel;
    });
    function showWeek(newIndex){
      panels[index].inert=true;
      index=newIndex;
      panels[index].inert=false;
      selectedTrackingWeek=weeks[index];
      [index-1,index,index+1].forEach(function(i){
        if(panels[i]&&!panels[i].firstChild) panels[i].innerHTML=renderTrackingWeek(weeks[i]);
      });
      previous.disabled=index===0;
      next.disabled=index===last;
      var options={month:'short',day:'numeric',timeZone:'UTC'};
      var dates=formatDate(weeks[index],options)+' – '+formatDate(addDays(weeks[index],6),options);
      title.textContent=index===last?'This week':dates;
      range.textContent=index===last?dates+' · Daily Fat Use':'Daily Fat Use';
    }
    function resize(){
      var newWidth=viewport.clientWidth;
      if(!newWidth||newWidth===width) return;
      width=newWidth;
      viewport.scrollLeft=index*width;
    }
    function step(amount){
      resize();
      var destination=Math.max(0,Math.min(last,index+amount));
      if(width&&destination!==index){
        viewport.scrollTo({left:destination*width,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      }
    }
    viewport.addEventListener('scroll',function(){
      if(!width||viewport.clientWidth!==width) return;
      var visible=Math.max(0,Math.min(last,Math.round(viewport.scrollLeft/width)));
      if(visible!==index) showWeek(visible);
    },{passive:true});
    previous.addEventListener('click',function(){step(-1);});
    next.addEventListener('click',function(){step(1);});
    viewport.addEventListener('keydown',function(event){
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight') return;
      event.preventDefault();
      step(event.key==='ArrowLeft'?-1:1);
    });
    showWeek(index);
    resize();
    if(typeof ResizeObserver==='function'){
      target._weekResizeObserver=new ResizeObserver(resize);
      target._weekResizeObserver.observe(viewport);
    }
  }

  function barHtml(record,isToday){
    if(!record||record.displayDailyFatUse===null) return '<i class="tracking-bar is-missing"></i>';
    var height=Math.max(3,Math.min(100,record.dailyFatUse/240*100));
    return '<i class="tracking-bar '+(isToday?'is-today':'')+'" style="height:'+height+'%;background:'+dailyBarBackground(record.displayDailyFatUse)+'" title="'+escapeHtml(record.localDate+': '+record.displayDailyFatUse)+'"></i>';
  }

  function renderActiveTracking(active){
    var metrics=activeMetrics(active);
    var day=Math.max(1,Math.min(30,daysBetween(active.startDate,localToday)+1));
    var changeCopy=metrics.change===null?'Your comparison will appear after a completed day.':Math.round(Math.abs(metrics.change))+'% '+(metrics.change>=0?'higher':'lower')+' than before';
    var bars=[];
    for(var b=0;b<3;b++) bars.push(barHtml(metrics.before[b]||null,false));
    for(var i=0;i<30;i++){
      var date=addDays(active.startDate,i);
      var record=dailyByDate[date]||null;
      bars.push(barHtml(record,date===localToday&&record&&record.dayState==='provisional'));
    }
    var maxLine=Math.max(240,metrics.beforeMean||0,metrics.currentMean||0);
    var beforeBottom=metrics.beforeMean===null?null:Math.min(100,metrics.beforeMean/maxLine*100);
    var currentBottom=metrics.currentMean===null?null:Math.min(100,metrics.currentMean/maxLine*100);
    var heading=trackingHeading(active);
    return '<section><header class="tracking-header"><div><p class="eyebrow">Day '+day+' of 30</p><div class="tracking-title-row"><h1>'+escapeHtml(heading.title)+'</h1>'+(readOnlyShare?'':'<button class="info-button" id="tracking-info" aria-label="About and manage tracking">i</button>')+'</div>'+heading.details+'</div><span class="tracking-day">'+formatDate(active.startDate)+'–'+formatDate(active.endDate)+'</span></header><div class="change-summary '+(metrics.change===null?'is-neutral':'')+'">'+escapeHtml(changeCopy)+'</div><p class="change-subtitle">Uses completed Daily Fat Use only.</p><div class="card tracking-chart-card"><div class="tracking-chart"><div class="tracking-plot">'+bars.join('')+'<span class="start-line"><span>Start</span></span>'+(beforeBottom===null?'':'<span class="average-line before" style="bottom:'+beforeBottom+'%"><span>Before '+Math.round(metrics.beforeMean)+'</span></span>')+(currentBottom===null?'':'<span class="average-line current" style="bottom:'+currentBottom+'%"><span>Current '+Math.round(metrics.currentMean)+'</span></span>')+'</div><div class="tracking-axis"><span>Before</span><span>Day 1</span><span>Day 30</span></div></div></div><div class="tracking-legend"><span style="color:#aaa">Before</span><span style="color:#eee">Current</span></div></section>';
  }

  function renderTracking(){
    var target=document.getElementById('tracking-content');
    var active=trackingState.tracking.active;
    if(target._weekResizeObserver) target._weekResizeObserver.disconnect();
    var week=readOnlyShare?'':renderTrackingWeekPager();
    target.innerHTML=active?renderActiveTracking(active)+week:week+renderTrackingIntro();
    if(!readOnlyShare) bindTrackingWeek(target);
    var start=document.getElementById('start-tracking-main');if(start) start.addEventListener('click',openStartDialog);
    var info=document.getElementById('tracking-info');if(info) info.addEventListener('click',openTrackingInfo);
  }

  function mondayFor(iso){
    var date=new Date(iso+'T00:00:00Z');
    var offset=(date.getUTCDay()+6)%7;
    date.setUTCDate(date.getUTCDate()-offset);
    return isoDate(date);
  }

  function setHistoryMode(graph,mode){
    historyMode=mode;
    var track=graph.querySelector('.history-mode-track');
    track.style.transform=mode==='daily'?'translateX(-50%)':'translateX(0%)';
    graph.dataset.historyMode=mode;
    graph.querySelectorAll('.history-mode-panel').forEach(function(panel){panel.setAttribute('aria-hidden',panel.dataset.mode===mode?'false':'true');});
    graph.querySelectorAll('.history-view-indicator i').forEach(function(dot,index){dot.classList.toggle('is-active',index===(mode==='daily'?1:0));});
  }

  function bindHistoryModeSwipe(graph){
    if(!graph) return;
    var track=graph.querySelector('.history-mode-track'),active=false,startX=0,startY=0,lastX=0,lastAt=0,velocity=0,locked='';
    function begin(x,y){active=true;startX=lastX=x;startY=y;lastAt=performance.now();velocity=0;locked='';track.classList.add('is-dragging');}
    function move(x,y,event){
      if(!active) return;var dx=x-startX,dy=y-startY;
      if(!locked&&Math.max(Math.abs(dx),Math.abs(dy))>6) locked=Math.abs(dx)>Math.abs(dy)*.7?'x':'y';
      if(locked!=='x') return;if(event.cancelable) event.preventDefault();
      var now=performance.now(),elapsed=Math.max(1,now-lastAt);velocity=(x-lastX)/elapsed*16.7;lastX=x;lastAt=now;
      if((historyMode==='measurements'&&dx>0)||(historyMode==='daily'&&dx<0)) dx*=.28;
      track.style.transform='translateX(calc('+(historyMode==='daily'?'-50%':'0%')+' + '+dx+'px))';
    }
    function finish(x){
      if(!active) return;active=false;track.classList.remove('is-dragging');
      var dx=x-startX,threshold=Math.min(110,Math.max(50,graph.clientWidth*.22)),fast=Math.abs(velocity)>.8&&Math.abs(dx)>24,next=historyMode;
      if(locked==='x'&&(dx<-threshold||(fast&&velocity<0))&&historyMode==='measurements') next='daily';
      else if(locked==='x'&&(dx>threshold||(fast&&velocity>0))&&historyMode==='daily') next='measurements';
      setHistoryMode(graph,next);locked='';
    }
    function cancel(){active=false;locked='';track.classList.remove('is-dragging');setHistoryMode(graph,historyMode);}
    graph.addEventListener('pointerdown',function(event){if(event.pointerType==='touch'||event.button!==0) return;begin(event.clientX,event.clientY);},{passive:true});
    window.addEventListener('pointermove',function(event){if(event.pointerType==='touch') return;move(event.clientX,event.clientY,event);},{passive:false});
    window.addEventListener('pointerup',function(event){if(event.pointerType==='touch') return;finish(event.clientX);},{passive:true});
    window.addEventListener('pointercancel',cancel,{passive:true});
    graph.addEventListener('touchstart',function(event){if(event.touches.length!==1) return;var touch=event.touches[0];begin(touch.clientX,touch.clientY);},{passive:true});
    graph.addEventListener('touchmove',function(event){if(event.touches.length!==1) return;var touch=event.touches[0];move(touch.clientX,touch.clientY,event);},{passive:false});
    graph.addEventListener('touchend',function(event){var touch=event.changedTouches[0];finish(touch?touch.clientX:lastX);},{passive:true});
    graph.addEventListener('touchcancel',cancel,{passive:true});
  }

  function renderHistory(){
    var target=document.getElementById('history-content');
    if(!measurementHistory.length){target.innerHTML='<div class="card history-empty">Your measurements will appear here after you sync.</div>';return;}
    var pointsByWeek={};
    measurementHistory.forEach(function(point){var week=mondayFor(point.date);(pointsByWeek[week]||(pointsByWeek[week]=[])).push(point);});
    var firstWeek=mondayFor(measurementHistory[0].date),lastWeek=mondayFor(measurementHistory[measurementHistory.length-1].date),allWeeks=[];
    for(var week=firstWeek;week<=lastWeek;week=addDays(week,7)) allWeeks.push(week);
    var endIndex=allWeeks.length,startIndex=Math.max(0,endIndex-3),visibleWeeks=allWeeks.slice(startIndex,endIndex);
    while(visibleWeeks.length<3) visibleWeeks.unshift(addDays(visibleWeeks[0]||lastWeek,-7));
    var visiblePoints=[];visibleWeeks.forEach(function(start){visiblePoints=visiblePoints.concat(pointsByWeek[start]||[]);});
    var maxValue=Math.max.apply(null,visiblePoints.map(function(point){return point.value;}).concat([8]));
    var ceiling=maxValue<=8?8:maxValue<=10?10:maxValue<=20?20:Math.ceil(maxValue/5)*5;
    var visibleScores=[];visibleWeeks.forEach(function(start){for(var scoreDay=0;scoreDay<7;scoreDay++){var scoreRecord=dailyByDate[addDays(start,scoreDay)];if(scoreRecord&&scoreRecord.displayDailyFatUse!==null) visibleScores.push(Number(scoreRecord.displayDailyFatUse));}});
    var maxScore=Math.max.apply(null,visibleScores.concat([120])),scoreCeiling=Math.ceil(maxScore/20)*20;
    var rangeStart=visibleWeeks[0],rangeEnd=addDays(visibleWeeks[visibleWeeks.length-1],6);
    target.innerHTML='<div class="history-graph" data-history-mode="'+historyMode+'"><div class="history-mode-track"><div class="history-mode-panel" data-mode="measurements"><canvas class="history-canvas" width="400" height="510" role="img" aria-label="Fat Use Zone measurements from '+escapeHtml(rangeStart)+' through '+escapeHtml(rangeEnd)+'"></canvas></div><div class="history-mode-panel" data-mode="daily"><canvas class="history-canvas" width="400" height="510" role="img" aria-label="Daily Fat Use bars from '+escapeHtml(rangeStart)+' through '+escapeHtml(rangeEnd)+'"></canvas></div></div><div class="history-view-indicator" aria-hidden="true"><i></i><i></i></div></div>';
    var dpr=window.devicePixelRatio||1,CW=400,CH=510;
    function drawHistoryCanvas(canvas,mode){
    canvas.width=CW*dpr;canvas.height=CH*dpr;var ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle='#111';ctx.fillRect(0,0,CW,CH);
    var PAD=14,PILL_H=28,PILL_PAD=8,GRAPH_H=90,LABEL_H=14,AVG_H=36,ROW_GAP=12,gLeft=20,gRight=382,plotWidth=gRight-gLeft;
    var rangeText=formatDate(rangeStart,{month:'short',day:'numeric'})+' – '+formatDate(rangeEnd,{month:'short',day:'numeric'}),pillW=220,pillLeft=CW/2-pillW/2,pillCY=PAD+PILL_H/2;
    ctx.fillStyle='#f5c842';ctx.beginPath();ctx.roundRect(pillLeft,PAD,pillW,PILL_H,PILL_H/2);ctx.fill();
    ctx.fillStyle='#1a1a2e';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 16px -apple-system,BlinkMacSystemFont,sans-serif';var weeksWidth=ctx.measureText('3 WEEKS').width;ctx.font='15px -apple-system,BlinkMacSystemFont,sans-serif';var rangeWidth=ctx.measureText(rangeText).width,totalWidth=weeksWidth+rangeWidth,gap=pillW-totalWidth-20,weeksX=pillLeft+10+weeksWidth/2,separatorX=pillLeft+10+weeksWidth+gap/2,rangeX=separatorX+gap/2+rangeWidth/2;
    ctx.font='bold 16px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText('3 WEEKS',weeksX,pillCY+1);ctx.fillStyle='rgba(26,26,46,.35)';ctx.fillRect(separatorX,PAD+7,1,PILL_H-14);ctx.fillStyle='#1a1a2e';ctx.font='15px -apple-system,BlinkMacSystemFont,sans-serif';ctx.fillText(rangeText,rangeX,pillCY+1);
    var rowTop=PAD+PILL_H+PILL_PAD,dayLetters=['m','t','w','t','f','s','s'];
    visibleWeeks.forEach(function(start,weekIndex){
      var points=(pointsByWeek[start]||[]).slice().sort(function(a,b){return a.date===b.date?a.minute-b.minute:a.date.localeCompare(b.date);});
      var gTop=rowTop,gBottom=gTop+GRAPH_H,bandWidth=plotWidth/7;
      function absoluteMinute(point){return daysBetween(start,point.date)*1440+Number(point.minute);}
      function xMinute(minute){return gLeft+minute/(7*1440)*plotWidth;}
      function yValue(value){return gBottom-Math.max(0,Math.min(ceiling,value))/ceiling*GRAPH_H;}
      for(var day=0;day<7;day++){
        var bandX=gLeft+day*bandWidth;if(day%2===1){ctx.fillStyle='rgba(255,255,255,.04)';ctx.fillRect(bandX,gTop,bandWidth,GRAPH_H);}if(day>0){ctx.strokeStyle='rgba(255,255,255,.15)';ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(bandX,gTop);ctx.lineTo(bandX,gBottom);ctx.stroke();}
      }
      ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(gLeft,gBottom);ctx.lineTo(gRight,gBottom);ctx.stroke();
      if(mode==='daily'){
        for(var barDay=0;barDay<7;barDay++){
          var barDate=addDays(start,barDay),barRecord=dailyByDate[barDate]||null,barScore=barRecord&&barRecord.displayDailyFatUse!==null?Number(barRecord.displayDailyFatUse):null;
          if(barScore===null||!Number.isFinite(barScore)) continue;
          var barHeight=Math.max(3,Math.min(GRAPH_H,barScore/scoreCeiling*GRAPH_H)),barWidth=Math.min(28,bandWidth*.52),barX=gLeft+(barDay+.5)*bandWidth-barWidth/2,barY=gBottom-barHeight;
          ctx.fillStyle=dailyBarBackground(barScore);
          ctx.shadowColor='rgba(255,255,255,.12)';ctx.shadowBlur=6;ctx.beginPath();ctx.roundRect(barX,barY,barWidth,barHeight,[5,5,1,1]);ctx.fill();ctx.shadowBlur=0;
        }
      }else{
      var segments=[];
      if(points.length){var segment=[points[0]];for(var p=1;p<points.length;p++){var previousAbs=absoluteMinute(points[p-1]),currentAbs=absoluteMinute(points[p]);if(currentAbs-previousAbs>1440){segments.push(segment);segment=[];}segment.push(points[p]);}segments.push(segment);}
      ctx.save();ctx.beginPath();ctx.rect(gLeft,gTop,plotWidth,GRAPH_H);ctx.clip();
      segments.forEach(function(segment,segmentIndex){
        var knots=[],first=segment[0],last=segment[segment.length-1],firstAbs=absoluteMinute(first),lastAbs=absoluteMinute(last),previousPoint=null,nextPoint=null;
        for(var before=measurementHistory.length-1;before>=0;before--){if(measurementHistory[before].date<first.date||(measurementHistory[before].date===first.date&&measurementHistory[before].minute<first.minute)){previousPoint=measurementHistory[before];break;}}
        for(var after=0;after<measurementHistory.length;after++){if(measurementHistory[after].date>last.date||(measurementHistory[after].date===last.date&&measurementHistory[after].minute>last.minute)){nextPoint=measurementHistory[after];break;}}
        if(segmentIndex===0&&previousPoint&&firstAbs-(daysBetween(start,previousPoint.date)*1440+previousPoint.minute)<=1440) knots.push({minute:daysBetween(start,previousPoint.date)*1440+previousPoint.minute,value:previousPoint.value});
        else knots.push({minute:Math.floor(firstAbs/1440)*1440,value:0});
        segment.forEach(function(point){knots.push({minute:absoluteMinute(point),value:point.value});});
        if(segmentIndex===segments.length-1&&nextPoint&&(daysBetween(start,nextPoint.date)*1440+nextPoint.minute)-lastAbs<=1440) knots.push({minute:daysBetween(start,nextPoint.date)*1440+nextPoint.minute,value:nextPoint.value});
        else if(last.date<localToday) knots.push({minute:(Math.floor(lastAbs/1440)+1)*1440,value:0});
        drawHistoryCurve(ctx,knots.map(function(knot){return {x:xMinute(knot.minute),y:yValue(knot.value)};}),gBottom,1.5,0,gTop,ceiling);
      });
      ctx.restore();
      points.forEach(function(point,index){
        var x=xMinute(absoluteMinute(point)),y=yValue(point.value);
        var color=tierColor(point.value),marker=measurementMarkerStyle(point.value,true);
        ctx.beginPath();
        ctx.arc(x,y,marker.radius,0,Math.PI*2);
        ctx.fillStyle=color;
        ctx.shadowColor=color;
        ctx.shadowBlur=marker.glow;
        ctx.fill();
        ctx.shadowBlur=0;
        if(index%2===1||index===points.length-1){
          ctx.font='bold '+marker.fontSize+'px -apple-system,BlinkMacSystemFont,sans-serif';
          ctx.textAlign='center';
          ctx.textBaseline='bottom';
          ctx.fillText(Math.round(point.value),x,y-marker.radius-2);
        }
      });
      }
      for(var labelIndex=0;labelIndex<7;labelIndex++){
        var center=gLeft+(labelIndex+.5)*bandWidth,date=addDays(start,labelIndex),record=dailyByDate[date]||null,average=record&&record.displayDailyFatUse!==null?String(record.displayDailyFatUse):'—';
        ctx.fillStyle='rgba(255,255,255,.55)';ctx.font='12px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='center';ctx.textBaseline='top';ctx.fillText(dayLetters[labelIndex],center,gBottom+3);
        ctx.fillStyle='#666';
        if(record&&record.displayDailyFatUse!==null){
          ctx.fillStyle=dailyScoreColor(record.displayDailyFatUse);
        }ctx.font='19px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textBaseline='middle';ctx.fillText(average,center,gBottom+30);
      }
      rowTop+=GRAPH_H+LABEL_H+AVG_H+ROW_GAP;
    });
    ctx.fillStyle='#f5c842';ctx.font='bold 12px -apple-system,BlinkMacSystemFont,sans-serif';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText('DAILY FAT USE',20,CH-5);
    }
    target.querySelectorAll('.history-mode-panel').forEach(function(panel){drawHistoryCanvas(panel.querySelector('canvas'),panel.dataset.mode);});
    var graph=target.querySelector('.history-graph');setHistoryMode(graph,historyMode);bindHistoryModeSwipe(graph);
  }

  function historyMetrics(item){ return activeMetrics(item); }
  function renderLog(){
    var target=document.getElementById('log-content');
    var items=trackingState.tracking.history||[];
    if(!items.length){target.innerHTML='<div class="card history-empty">Completed and stopped tracking periods will appear here.</div>';return;}
    target.innerHTML='<div class="history-list">'+items.map(function(item){
      var metrics=historyMetrics(item);
      var result=metrics.change===null?'—':Math.round(Math.abs(metrics.change))+'% '+(metrics.change>=0?'higher':'lower');
      var heading=trackingHeading(item);
      return '<article class="card history-card"><div class="history-card-head"><div><p class="eyebrow">'+(item.status==='stopped'?'Stopped':'Completed')+'</p><h2>'+escapeHtml(heading.title)+'</h2>'+heading.details+'</div><strong>'+escapeHtml(result)+'</strong></div><div class="history-meta"><span>'+formatDate(item.startDate)+'–'+formatDate(item.actualEndDate||item.endDate)+'</span><span>'+metrics.tracked.length+' measured '+(metrics.tracked.length===1?'day':'days')+'</span></div></article>';
    }).join('')+'</div>';
  }

  function setActiveView(view){
    document.querySelectorAll('.tab').forEach(function(tab){var active=tab.dataset.view===view;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',active?'true':'false');tab.tabIndex=active?0:-1;});
    document.querySelectorAll('.panel').forEach(function(panel){
      var active=panel.id==='panel-'+view;panel.hidden=!active;panel.inert=!active;panel.setAttribute('aria-hidden',active?'false':'true');panel.classList.toggle('is-active',active);
    });
  }

  let aboutScroll=0;
  let resultsScroll=0;
  let previousResultsView='today';

  function switchView(view){
    const nextTab=document.getElementById('tab-'+view);
    if(!nextTab) return;
    const previousView=document.querySelector('.tab.is-active').dataset.view;
    if(previousView===view) return;

    if(view==='about'){
      resultsScroll=Math.max(0,window.scrollY);
      previousResultsView=previousView;
    } else if(previousView==='about'){
      aboutScroll=Math.max(0,window.scrollY);
    }

    setActiveView(view);
    if(view==='about'){
      const frame=document.getElementById('about-frame');
      if(!frame.hasAttribute('src')) frame.src=frame.dataset.src;
      window.scrollTo(0,aboutScroll);
    } else if(previousView==='about'){
      window.scrollTo(0,view===previousResultsView?resultsScroll:0);
    }
  }

  function bindAboutFrame(){
    const frame=document.getElementById('about-frame');
    let observer;
    frame.addEventListener('load',function(){
      if(observer) observer.disconnect();
      const body=frame.contentDocument?.body;
      if(!body) return;
      function resize(){
        // The parent document scrolls. Measure the content, not the frame viewport.
        const height=Math.ceil(body.getBoundingClientRect().height);
        if(height>0) frame.style.height=height+'px';
      }
      observer=new ResizeObserver(resize);
      observer.observe(body);
      resize();
    });
  }

  function bindDayPager(){
    var viewport=document.getElementById('day-card-viewport'),track=document.getElementById('day-card-track');
    if(!viewport||!track||viewport.dataset.pagerBound) return;viewport.dataset.pagerBound='true';
    var active=false,snapping=false,startX=0,startY=0,lastX=0,lastAt=0,velocity=0,locked='';
    function begin(x,y){if(snapping) return;active=true;startX=lastX=x;startY=y;lastAt=performance.now();velocity=0;locked='';track.classList.add('is-dragging');}
    function move(x,y,event){
      if(!active) return;var dx=x-startX,dy=y-startY;
      if(!locked&&Math.max(Math.abs(dx),Math.abs(dy))>8) locked=Math.abs(dx)>Math.abs(dy)*1.08?'x':'y';
      if(locked!=='x') return;if(event&&event.cancelable) event.preventDefault();
      var now=performance.now(),elapsed=Math.max(1,now-lastAt);velocity=(x-lastX)/elapsed*16.7;lastX=x;lastAt=now;
      var dates=availableTodayDates(),index=dates.indexOf(selectedTodayDate),drag=dx;
      if((index<=0&&dx>0)||(index>=dates.length-1&&dx<0)) drag=dx*.28;
      track.style.transform='translateX(calc(-100% + '+drag+'px))';
    }
    function snap(offset,callback){track.classList.remove('is-dragging');track.style.transform='translateX('+offset+')';window.setTimeout(callback||function(){},270);}
    function finish(x){
      if(!active) return;active=false;var dx=x-startX,dates=availableTodayDates(),index=dates.indexOf(selectedTodayDate),threshold=Math.min(110,Math.max(50,viewport.clientWidth*.22)),fast=Math.abs(velocity)>.8&&Math.abs(dx)>24,next=index;
      if(locked==='x'&&(dx>threshold||(fast&&velocity>0))&&index>0) next=index-1;
      else if(locked==='x'&&(dx<-threshold||(fast&&velocity<0))&&index<dates.length-1) next=index+1;
      if(next!==index){
        var direction=next<index?'0%':'-200%',startingDate=selectedTodayDate;
        snapping=true;
        snap(direction,function(){snapping=false;if(selectedTodayDate===startingDate){selectedTodayDate=dates[next];renderToday();}});
      }
      else snap('-100%');locked='';
    }
    function cancel(){active=false;locked='';snap('-100%');}
    viewport.addEventListener('pointerdown',function(event){if(event.pointerType==='touch'||event.button!==0||event.target.closest('button,a,input')) return;begin(event.clientX,event.clientY);},{passive:true});
    window.addEventListener('pointermove',function(event){if(active) move(event.clientX,event.clientY,event);},{passive:false});
    window.addEventListener('pointerup',function(event){if(active) finish(event.clientX);},{passive:true});
    window.addEventListener('pointercancel',cancel,{passive:true});
    viewport.addEventListener('touchstart',function(event){if(event.target.closest('button,a,input')) return;var touch=event.touches&&event.touches[0];if(touch) begin(touch.clientX,touch.clientY);},{passive:true});
    viewport.addEventListener('touchmove',function(event){var touch=event.touches&&event.touches[0];if(active&&touch) move(touch.clientX,touch.clientY,event);},{passive:false});
    viewport.addEventListener('touchend',function(event){var touch=event.changedTouches&&event.changedTouches[0];if(active&&touch) finish(touch.clientX);else if(active) cancel();},{passive:true});
    viewport.addEventListener('touchcancel',cancel,{passive:true});
    if(typeof ResizeObserver==='function'){
      new ResizeObserver(function(){
        if(!selectedTodayDate||!viewport.clientWidth||!viewport.clientHeight||active||snapping) return;
        var chart=document.getElementById('day-chart'),canvas=chart.querySelector('canvas'),dpr=window.devicePixelRatio||1;
        if(canvas&&canvas.width===Math.floor(chart.clientWidth*dpr)&&canvas.height===Math.floor(chart.clientHeight*dpr)) return;
        renderDayChart(recordForDate(selectedTodayDate),selectedTodayDate,chart,document.getElementById('today-empty'));
        refreshDayPager();
      }).observe(viewport);
    }
  }

  function openStartDialog(){
    if(trackingTestSaving) return;
    startMode='new';
    trackingDraft=[];
    configureStartDialog('What do you want to track?','Add tracking',true,true,true);
    document.getElementById('tracking-name').value='';
    document.getElementById('tracking-start').value=localToday;
    showStartForm();
  }

  function updateStartFormButton(){
    var date=document.getElementById('tracking-start'),field=document.getElementById('tracking-name-field');
    var nameReady=field.hidden||trackingDraft.length>0||!!typedTrackingChange();
    var dateReady=!date.required||!!date.value&&date.validity.valid;
    document.getElementById('tracking-form-submit').disabled=trackingTestSaving||!(nameReady&&dateReady);
  }

  function typedTrackingChange(){
    return document.getElementById('tracking-name').value.trim().slice(0,80);
  }

  function hasTrackingChange(text){
    return trackingDraft.some(function(change){return change.text&&change.text.toLowerCase()===text.toLowerCase();});
  }

  function refreshTrackingChoices(){
    var typed=typedTrackingChange(),reserved=typed&&!hasTrackingChange(typed)?1:0;
    var add=document.getElementById('tracking-custom-add'),full=trackingDraft.length>=maxTrackingChanges;
    add.hidden=!typed;add.disabled=full||!reserved;
    var noRoom=trackingDraft.length+reserved>=maxTrackingChanges;
    document.querySelectorAll('#tracking-ideas button:not([data-tracking-custom])').forEach(function(button){
      button.disabled=noRoom||(button.hasAttribute('data-tracking-glp')?trackingDraft.some(function(change){return change.drug;}):hasTrackingChange(button.textContent.trim()));
    });
    updateStartFormButton();
  }

  function renderTrackingDraft(){
    var selected=document.getElementById('tracking-selected'),full=trackingDraft.length>=maxTrackingChanges;
    selected.innerHTML=trackingDraft.map(function(change,index){
      var label=escapeHtml(trackingChangeLabel(change));
      return '<li><span>'+label+'</span><button type="button" data-remove-change="'+index+'" aria-label="Remove '+label+'">×</button></li>';
    }).join('');
    selected.hidden=!trackingDraft.length;
    document.getElementById('tracking-compose').hidden=full;
    refreshTrackingChoices();
  }

  function showStartForm(){
    var date=document.getElementById('tracking-start');
    if(date.required) date.defaultValue=date.value;
    document.getElementById('tracking-form-error').hidden=true;
    renderTrackingDraft();
    document.getElementById('start-dialog').showModal();
  }

  function bindTrackingIdeas(dialog){
    var field=document.getElementById('tracking-name-field'),name=document.getElementById('tracking-name');
    var toggle=document.getElementById('tracking-ideas-toggle'),ideas=document.getElementById('tracking-ideas');
    function setOpen(open){
      ideas.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
    }
    function afterAdd(){
      renderTrackingDraft();
      if(trackingDraft.length===maxTrackingChanges){
        setOpen(false);
        document.querySelector('#tracking-selected li:last-child button').focus();
      }
    }
    function addTyped(){
      var text=typedTrackingChange();
      if(!text||hasTrackingChange(text)||trackingDraft.length>=maxTrackingChanges) return;
      trackingDraft.push({text:text});
      name.value='';
      afterAdd();
      if(trackingDraft.length<maxTrackingChanges) toggle.focus();
    }
    document.getElementById('tracking-custom-add').addEventListener('click',addTyped);
    document.getElementById('tracking-selected').addEventListener('click',function(event){
      var remove=event.target.closest('[data-remove-change]');
      if(!remove) return;
      trackingDraft.splice(Number(remove.dataset.removeChange),1);
      renderTrackingDraft();
      toggle.focus();
    });
    toggle.addEventListener('click',function(){setOpen(ideas.hidden);});
    ideas.addEventListener('click',function(event){
      var option=event.target.closest('button');
      if(!option||option.disabled) return;
      if(option.hasAttribute('data-tracking-custom')){setOpen(false);name.focus();name.select();return;}
      if(option.hasAttribute('data-tracking-glp')){setOpen(false);openGlpDialog();return;}
      trackingDraft.push({text:option.textContent.trim()});
      afterAdd();
      if(trackingDraft.length<maxTrackingChanges) toggle.focus();
    });
    name.addEventListener('input',function(){
      if(/[\r\n]/.test(name.value)){
        var start=name.selectionStart,end=name.selectionEnd;
        name.value=name.value.replace(/[\r\n]/g,' ');
        name.setSelectionRange(start,end);
      }
      setOpen(false);
      refreshTrackingChoices();
    });
    name.addEventListener('keydown',function(event){
      if(event.key!=='Enter'||event.isComposing) return;
      event.preventDefault();
      addTyped();
    });
    dialog.addEventListener('click',function(event){if(!field.contains(event.target)) setOpen(false);});
    dialog.addEventListener('keydown',function(event){
      if(event.key!=='Escape'||ideas.hidden) return;
      event.preventDefault();
      setOpen(false);
      toggle.focus();
    });
    dialog.addEventListener('close',function(){setOpen(false);});
  }

  function openGlpDialog(){
    var form=document.getElementById('tracking-glp-form');
    form.reset();
    form.dispatchEvent(new Event('input'));
    document.getElementById('tracking-glp-storage-note').textContent=deviceId
      ?'Medication and dose sync with this FOX2 device.'
      :'This comparison is saved in this browser.';
    document.getElementById('tracking-glp-dialog').showModal();
  }

  function bindGlpDialog(){
    var dialog=document.getElementById('tracking-glp-dialog'),form=document.getElementById('tracking-glp-form');
    var drug=document.getElementById('tracking-glp-drug'),other=document.getElementById('tracking-glp-other');
    var dose=document.getElementById('tracking-glp-dose'),add=document.getElementById('tracking-glp-add');
    function selectedDrug(){return drug.value==='other'?other.value.trim():drug.value;}
    function update(){
      document.getElementById('tracking-glp-other-field').hidden=drug.value!=='other';
      add.disabled=!selectedDrug()||!dose.value.trim();
    }
    form.addEventListener('input',update);
    form.addEventListener('change',update);
    document.getElementById('tracking-glp-close').addEventListener('click',function(){dialog.close();});
    dialog.addEventListener('close',function(){
      if(document.getElementById('start-dialog').open){
        var target=trackingDraft.length>=maxTrackingChanges?document.querySelector('#tracking-selected li:last-child button'):document.getElementById('tracking-ideas-toggle');
        target.focus();
      }
    });
    form.addEventListener('submit',function(event){
      event.preventDefault();
      update();
      if(add.disabled||trackingDraft.length>=maxTrackingChanges) return;
      trackingDraft.push({drug:selectedDrug(),dose:dose.value.trim()});
      renderTrackingDraft();
      dialog.close();
    });
  }

  function configureStartDialog(title,button,showName,showStart,showNote){
    document.getElementById('start-dialog-title').textContent=title;
    document.getElementById('tracking-form-submit').textContent=button;
    document.getElementById('tracking-name-field').hidden=!showName;
    document.getElementById('tracking-start-field').hidden=!showStart;
    document.getElementById('tracking-form-note').hidden=!showNote;
    document.getElementById('tracking-start').required=showStart;
  }

  function openTrackingInfo(){
    var active=trackingState.tracking.active;if(!active) return;
    document.getElementById('info-start-date').textContent=formatDate(active.startDate,{year:'numeric',month:'long',day:'numeric'});
    document.getElementById('info-end-date').textContent=formatDate(active.endDate,{year:'numeric',month:'long',day:'numeric'});
    document.getElementById('tracking-info-dialog').showModal();
  }

  function openMetricInfo(kind,date){
    date=date||selectedTodayDate||localToday;
    var record=recordForDate(date);
    if(!record||record.displayDailyFatUse===null) return;
    var dialog=document.getElementById('metric-info-dialog');
    var eyebrow=document.getElementById('metric-info-eyebrow');
    var title=document.getElementById('metric-info-title');
    var copy=document.getElementById('metric-info-copy');
    eyebrow.textContent=record.dayState==='provisional'?'Today so far':'Completed day';
    title.textContent=record.displayDailyFatUse+' Daily Fat Use';
    copy.textContent='Daily Fat Use comes from the filled area under this day’s curve. 120 is a reference number, not a grade.';
    if(record.dayState==='provisional') copy.textContent+=' Today’s number can still change as you add measurements.';
    dialog.showModal();
  }

  function confirmAction(title,copy,label){
    return new Promise(function(resolve){
      var dialog=document.getElementById('confirm-dialog');
      document.getElementById('confirm-title').textContent=title;
      document.getElementById('confirm-copy').textContent=copy;
      document.getElementById('confirm-action').textContent=label;
      dialog.addEventListener('close',function done(){dialog.removeEventListener('close',done);resolve(dialog.returnValue==='confirm');});
      dialog.showModal();
    });
  }

  async function handleInfoAction(action){
    var active=trackingState.tracking.active;if(!active) return;
    if(trackingTestSaving) return;
    if(action==='edit-name'){
      startMode='edit-name';
      trackingDraft=trackingChanges(active);
      configureStartDialog('Edit changes','Save changes',true,false,false);
      document.getElementById('tracking-name').value='';
      showStartForm();
    }else if(action==='edit-start'){
      startMode='edit-start';
      configureStartDialog('Change start date','Change date',false,true,false);
      document.getElementById('tracking-start').value=active.startDate;
      showStartForm();
    }else if(action==='stop'){
      var okay=await confirmAction('Stop tracking?','This will save the dates and results collected so far in Log.','Stop tracking');
      if(okay){active.status='stopped';active.actualEndDate=localToday;trackingState.tracking.history.unshift(active);trackingState.tracking.active=null;await saveTracking();renderTracking();renderLog();switchView('log');}
    }
  }

  async function saveStartForm(){
    var dialog=document.getElementById('start-dialog');
    var start=document.getElementById('tracking-start').value;
    var current=trackingState.tracking.active;
    if(startMode==='edit-start'){
      if(!current||!start) return;
      dialog.close();
      var okay=await confirmAction('Change the start date?','This will choose new Before days and recalculate the comparison.','Change date');
      if(!okay) return;
      Object.assign(current,{startDate:start,endDate:addDays(start,29),beforeDates:beforeDatesFor(start)});
      await saveTracking();renderTracking();renderLog();
      return;
    }
    var entries=trackingDraft.slice(),typed=typedTrackingChange();
    if(typed&&entries.length<maxTrackingChanges&&!hasTrackingChange(typed)) entries.push({text:typed});
    if(!entries.length||(startMode==='new'&&!start)||(startMode==='edit-name'&&!current)) return;
    var id=startMode==='edit-name'?current.id:('tracking-'+Date.now());
    var medication=entries.find(function(entry){return entry.drug;});
    var syncMedication=!readOnlyShare&&!!deviceId&&(!!medication||startMode==='edit-name'&&hasTestMedication(current));
    if(!syncMedication&&!storeTrackingMedication(id,entries)){
      var error=document.getElementById('tracking-form-error');
      error.textContent='Couldn’t save these changes in this browser.';
      error.hidden=false;
      return;
    }
    var changes=entries.filter(function(entry){return entry.text;}).map(function(entry){return entry.text;});
    var name=changes.length>1?'Your changes':changes[0]||'Tracked change';
    if(syncMedication){
      var updated=startMode==='edit-name'?Object.assign({},current,{name:name,changes:changes}):{
        id:id,name:name,changes:changes,startDate:start,
        endDate:addDays(start,29),actualEndDate:null,status:'active',beforeDates:beforeDatesFor(start)
      };
      updated.testMedication=medication?{drug:medication.drug,dose:medication.dose}:null;
      var status=document.getElementById('tracking-form-error');
      trackingTestSaving=true;status.hidden=true;updateStartFormButton();
      trackingState.tracking.active=updated;
      try{
        if(!await saveTracking()) throw new Error('Medication sync did not confirm a save');
        dialog.close();renderTracking();renderLog();switchView('tracking');
      }catch(error){
        if(trackingState.tracking.active===updated){
          trackingState.tracking.active=current;
          try{localStorage.setItem(trackingStorageKey(),JSON.stringify(trackingState));}catch(storageError){}
        }
        status.textContent='Couldn’t confirm medication sync. Please reopen Tracking and try again.';
        status.hidden=false;
      }finally{trackingTestSaving=false;updateStartFormButton();}
      return;
    }
    dialog.close();
    if(startMode==='edit-name'){
      Object.assign(current,{name:name,changes:changes});
      await saveTracking();renderTracking();renderLog();
      return;
    }
    trackingState.tracking.active={
      id:id,name:name,changes:changes,startDate:start,
      endDate:addDays(start,29),actualEndDate:null,status:'active',beforeDates:beforeDatesFor(start)
    };
    await saveTracking();renderTracking();renderLog();switchView('tracking');
  }

  function latestMeasurementIso(){
    var latest=null;
    payloadDays.forEach(function(day){(day.readings||[]).forEach(function(reading){var value=day.localDate+'T'+String(Math.floor(reading.minute/60)).padStart(2,'0')+':'+String(reading.minute%60).padStart(2,'0')+':00.000Z';if(!latest||value>latest) latest=value;});});
    return latest;
  }

  async function savePayload(){
    var dParam=params.get('d')||'';
    if(readOnlyShare||!deviceId||!dParam||!payloadMeta||!payloadMeta.supported) return true;
    try{
      var check=await fetch(SUPABASE_URL+'/rest/v1/devices?device_id=eq.'+encodeURIComponent(deviceId)+'&select=last_ws_param,last_measurement_at&limit=1',{headers:headers()});
      var rows=check.ok?await check.json():[];
      var stored=rows[0]||{};
      var incomingWs=parseInt(params.get('ws')||'0',36)||0;
      var storedWs=parseInt(stored.last_ws_param||'0',36)||0;
      var incomingLatest=latestMeasurementIso();
      var isCurrent=incomingWs>storedWs||(incomingWs===storedWs&&Date.parse(incomingLatest||0)>=Date.parse(stored.last_measurement_at||0));
      if(!isCurrent) return true;

      var patient=params.get('p')||null,clinic=params.get('c')||null;
      // The existing history stream contains Zone values, including averaged
      // values for grouped readings. Supabase exposes the legacy ppm column
      // as zone and attaches actual measured ppm through the diagnostic RPC.
      var readingRows=[];
      payloadDays.forEach(function(day){(day.readings||[]).forEach(function(reading){
        var localTs=day.localDate+'T'+String(Math.floor(reading.minute/60)).padStart(2,'0')+':'+String(reading.minute%60).padStart(2,'0')+':00.000Z';
        var utcTs=timeMeta&&timeMeta.utcCapable?Fox2TimeCodec.localToUtcIso(day.localDate,reading.minute,timeMeta.timeZone):null;
        readingRows.push({device_id:deviceId,patient_id:patient,clinic_id:clinic,reading_ts:localTs,reading_utc_ts:utcTs,local_date:day.localDate,local_minute:reading.minute,time_zone:timeMeta&&timeMeta.timeZone,time_basis:timeMeta&&timeMeta.timeBasis,ppm:reading.value,payload_ver:payloadMeta.schemaLabel});
      });});
      var scoreRows=payloadDays.filter(function(day){return day.measured&&day.canonicalAuc!==null;}).map(function(day){return Object.assign({device_id:deviceId,patient_id:patient,clinic_id:clinic,day_date:day.localDate,auc_score:day.canonicalAuc,time_zone:timeMeta&&timeMeta.timeZone,time_basis:timeMeta&&timeMeta.timeBasis,payload_ver:payloadMeta.schemaLabel},Fox2DailyRecord.persistenceFields(day));});
      var writes=[];
      if(readingRows.length){
        var saveReadings=fetch(SUPABASE_URL+'/rest/v1/readings?on_conflict=device_id,reading_ts',{method:'POST',headers:headers({Prefer:'resolution=ignore-duplicates,return=minimal'}),body:JSON.stringify(readingRows)});
        var diagnostic=params.get('sd');
        var diagnosticRow=Fox2PayloadCodec.measurementDiagnosticReading(diagnostic,readingRows);
        if(diagnosticRow){
          saveReadings=saveReadings.then(function(response){
            if(!response.ok) return response;
            return fetch(SUPABASE_URL+'/rest/v1/rpc/save_measurement_diagnostic',{
              method:'POST',headers:headers(),body:JSON.stringify({
                p_device_id:deviceId,p_reading_ts:diagnosticRow.reading_ts,
                p_firmware:params.get('v'),p_payload:diagnostic
              })
            });
          });
        }
        writes.push(saveReadings);
      }
      if(scoreRows.length) writes.push(fetch(SUPABASE_URL+'/rest/v1/daily_scores?on_conflict=device_id,day_date',{method:'POST',headers:headers({Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify(scoreRows)}));
      var utcRows=readingRows.filter(function(row){return !!row.reading_utc_ts;});
      var latestUtc=utcRows.length?utcRows.reduce(function(latest,row){return !latest||row.reading_utc_ts>latest?row.reading_utc_ts:latest;},null):null;
      var device={device_id:deviceId,patient_id:patient,clinic_id:clinic,last_scan_at:new Date().toISOString(),last_measurement_at:incomingLatest,last_measurement_utc_at:latestUtc,payload_ver:payloadMeta.schemaLabel,firmware_ver:params.get('v')||null,last_t_param:params.get('t')||null,last_d_param:dParam,last_a_param:params.get('a')||null,last_s_param:params.get('s')||null,last_ws_param:params.get('ws')||null,last_tz_param:params.get('tz')||null,last_x_param:params.get('x')||null,last_m_param:params.get('m')||null,last_r_param:params.get('r')||null,time_zone:timeMeta&&timeMeta.timeZone,time_basis:timeMeta&&timeMeta.timeBasis,current_utc_offset_minutes:timeMeta&&timeMeta.utcOffsetMinutes};
      writes.push(fetch(SUPABASE_URL+'/rest/v1/devices?on_conflict=device_id',{method:'POST',headers:headers({Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify(device)}));
      var results=await Promise.all(writes);
      var ok=results.every(function(response){return response.ok;});
      return ok;
    }catch(error){return false;}
  }

  function csvCell(value){
    var text=String(value===null||value===undefined?'':value);
    return /[",\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
  }

  function downloadCsv(filename,rows){
    var csv=rows.map(function(row){return row.map(csvCell).join(',');}).join('\n')+'\n';
    var link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    link.download=filename;
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(function(){URL.revokeObjectURL(link.href);},0);
  }

  async function exportMeasurements(){
    var rows=[['date','time','fat_use_zone']];
    if(deviceId&&!readOnlyShare){
      try{
        var history=await Fox2DataFetch.fetchAllRows(SUPABASE_URL,'/rest/v1/readings?device_id=eq.'+encodeURIComponent(deviceId)+'&select=local_date,local_minute,ppm&order=reading_ts.asc',headers());
        history.forEach(function(reading){rows.push([reading.local_date,formatTime(Number(reading.local_minute)||0),Number(reading.ppm).toFixed(1)]);});
      }catch(error){}
    }
    if(rows.length===1){
      payloadDays.forEach(function(day){(day.readings||[]).forEach(function(reading){rows.push([day.localDate,formatTime(reading.minute),reading.value.toFixed(1)]);});});
    }
    downloadCsv('fox2-measurements.csv',rows);
  }

  function exportDailyAverages(){
    var rows=[['date','daily_fat_use','tier','status']];
    Object.keys(dailyByDate).sort().forEach(function(date){
      var record=dailyByDate[date];
      if(!record||record.displayDailyFatUse===null) return;
      rows.push([date,record.displayDailyFatUse,record.tierLabel,record.dayState]);
    });
    downloadCsv('fox2-daily-fat-use.csv',rows);
  }

  function shareSnapshotPayload(){
    var payload={};
    ['ws','d','a','t','s','h','tz','v','p','c','x','m','r'].forEach(function(key){var value=params.get(key);if(value) payload[key]=value;});
    function shareableTrackingItem(item){
      if(!item) return null;
      var shared=Object.assign({},item);
      delete shared.testMedication;
      return shared;
    }
    var sharedTracking={v:2,tracking:{
      active:shareableTrackingItem(trackingState.tracking.active),
      history:trackingState.tracking.history.map(shareableTrackingItem)
    },legacy:trackingState.legacy||null};
    return {
      v:1,captured_at:new Date().toISOString(),
      program:{tracking:sharedTracking},payload:payload,
      days:Object.keys(dailyByDate).sort().slice(-60).map(function(date){return {date:date,score:dailyByDate[date].canonicalAuc};}).filter(function(day){return Number.isFinite(Number(day.score));}),
      analysis:{readings:[],scores:[]}
    };
  }

  function copyText(text){
    if(navigator.clipboard&&navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var field=document.createElement('textarea');field.value=text;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();document.execCommand('copy');field.remove();return Promise.resolve();
  }

  async function shareResults(){
    var status=document.getElementById('utility-status');
    status.textContent='Preparing secure share link…';
    try{
      var token=readOnlyShare&&/^[0-9a-f]{40}$/.test(shareToken)?shareToken:'';
      if(!token){
        var response=await fetch(SUPABASE_URL+'/rest/v1/rpc/create_share_snapshot',{method:'POST',headers:headers(),body:JSON.stringify({p_snapshot:shareSnapshotPayload(),p_expires_at:null})});
        if(!response.ok) throw new Error('Snapshot creation failed');
        token=String(await response.json()).replace(/^"|"$/g,'');
        if(!/^[0-9a-f]{40}$/.test(token)) throw new Error('Invalid share token');
      }
      var url=new URL('/graphs/',window.location.origin);url.searchParams.set('share',token);
      if(navigator.share){await navigator.share({title:'FOX2 results',url:url.toString()});status.textContent='Shared.';}
      else{await copyText(url.toString());status.textContent='Share link copied.';}
    }catch(error){
      if(error&&error.name==='AbortError') status.textContent='';
      else status.textContent='Share link could not be created. Check your connection and try again.';
    }
  }

  function bindChartPalette(){
    var toggle=document.getElementById('chart-palette');
    var shell=document.querySelector('.app-shell');
    try{if(localStorage.getItem(chartPaletteKey)==='orange') chartPalette='orange';}catch(error){}
    toggle.checked=chartPalette==='orange';
    shell.dataset.chartPalette=chartPalette;
    toggle.addEventListener('change',function(){
      chartPalette=toggle.checked?'orange':'zones';
      shell.dataset.chartPalette=chartPalette;
      try{localStorage.setItem(chartPaletteKey,chartPalette);}catch(error){}
      if(document.getElementById('today-content').hidden) return;
      var card=document.querySelector('[data-day-slot="current"] .timeline-card');
      renderDayChart(recordForDate(selectedTodayDate),selectedTodayDate,card.querySelector('.day-chart'),card.querySelector('.empty-copy'));
      refreshDayPager();
      renderTracking();
      renderHistory();
    });
  }

  function bindUi(){
    bindChartPalette();
    bindAboutFrame();
    var tabs=Array.from(document.querySelectorAll('.tab'));
    tabs.forEach(function(tab,index){
      tab.addEventListener('click',function(){
        if(tab.dataset.view==='today'&&tab.classList.contains('is-active')&&selectedTodayDate!==localToday){
          selectedTodayDate=localToday;renderToday();
        }
        switchView(tab.dataset.view);
      });
      tab.addEventListener('keydown',function(event){
        var next=index;
        if(event.key==='ArrowLeft') next=(index+tabs.length-1)%tabs.length;
        else if(event.key==='ArrowRight') next=(index+1)%tabs.length;
        else if(event.key==='Home') next=0;
        else if(event.key==='End') next=tabs.length-1;
        else return;
        event.preventDefault();switchView(tabs[next].dataset.view);tabs[next].focus();
      });
    });
    bindDayPager();
    document.getElementById('day-card-viewport').addEventListener('click',function(event){
      var score=event.target.closest('.timeline-score-button');
      if(score&&!score.closest('.is-ghost')) openMetricInfo('score',score.dataset.scoreDate);
    });
    document.getElementById('day-rail').addEventListener('click',function(event){
      var day=event.target.closest('[data-rail-date]');if(!day) return;
      selectedTodayDate=day.dataset.railDate;renderToday();
    });
    bindDayTags();
    document.getElementById('start-tracking-shortcut').addEventListener('click',function(){
      if(trackingState.tracking.active) switchView('tracking');
      else openStartDialog();
    });
    var startDialog=document.getElementById('start-dialog'),startForm=document.getElementById('start-form');
    var startDate=document.getElementById('tracking-start');
    function restoreClearedStartDate(){
      if(startDate.required&&!startDate.value) startDate.value=startDate.defaultValue;
      updateStartFormButton();
    }
    bindTrackingIdeas(startDialog);
    bindGlpDialog();
    document.getElementById('tracking-form-close').addEventListener('click',function(){startDialog.close();});
    startForm.addEventListener('input',updateStartFormButton);
    startForm.addEventListener('change',updateStartFormButton);
    startDate.addEventListener('change',restoreClearedStartDate);
    startDate.addEventListener('blur',restoreClearedStartDate);
    startDate.addEventListener('keydown',function(event){
      if(event.key!=='Enter'||startDate.value) return;
      event.preventDefault();
      restoreClearedStartDate();
    });
    startForm.addEventListener('submit',function(event){
      event.preventDefault();
      updateStartFormButton();
      if(!startDialog.open||document.getElementById('tracking-form-submit').disabled) return;
      saveStartForm();
    });
    document.getElementById('tracking-info-dialog').addEventListener('close',function(){var action=this.returnValue;if(action&&action!=='cancel') handleInfoAction(action);});
    document.getElementById('utility-button').addEventListener('click',function(){document.getElementById('utility-status').textContent='';document.getElementById('utility-dialog').showModal();});
    document.getElementById('share-results').addEventListener('click',shareResults);
    document.getElementById('export-measurements').addEventListener('click',exportMeasurements);
    document.getElementById('export-daily').addEventListener('click',exportDailyAverages);
    document.getElementById('nfc-sync-return').addEventListener('click',function(){if(handoffChannel) handoffChannel.postMessage({type:'focus',deviceId:deviceId,generation:handoffGeneration});window.close();});
  }

  async function init(){
    bindUi();
    if(!await loadFrozenShare()) return;
    if(readOnlyShare) document.getElementById('start-tracking-shortcut').hidden=true;
    setupSyncHandoff();
    if(await restoreLatestPayload()) return;
    payloadDays=parsePayload();
    if(payloadMeta&&!payloadMeta.supported){
      document.getElementById('loading-card').hidden=true;
      document.getElementById('unsupported-state').hidden=false;
      document.getElementById('unsupported-copy').textContent=payloadMeta.reason;
      return;
    }
    if(!localToday) localToday=isoDate(new Date());
    var results=await Promise.all([loadDailyHistory(),loadMeasurementHistory(),loadTracking()]);
    mergeDailyHistory(results[0]);
    mergeMeasurementHistory(results[1]);
    await finalizeExpiredTracking();
    renderToday();renderTracking();renderHistory();renderLog();
    var saved=await savePayload();
    finishSyncHandoff(saved);
  }

  init();
})();
