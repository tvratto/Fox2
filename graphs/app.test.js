const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');

const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'app.css'),'utf8');

assert.ok(html.includes('>Today</button>'));
assert.ok(html.includes('>Tracking</button>'));
assert.ok(html.includes('>History</button>'));
assert.ok(html.includes('>Log</button>'));
assert.ok(html.includes('id="start-tracking-shortcut" type="button">Add tracking</button>')&&app.includes('id="start-tracking-main" type="button">Add tracking</button>'),
  'optional tracking actions should use the lighter Add tracking label');
['>Progress</button>','>Data</button>','>Analysis</button>','Squad','Fat Use Score'].forEach(oldCopy=>{
  assert.ok(!html.includes(oldCopy),`production shell should not contain ${oldCopy}`);
});

assert.ok(app.includes("slice(-3).map"),'Before should use at most three prior completed days');
assert.ok(app.includes('for(var i=0;i<30;i++)'),'Tracking should always render all 30 positions');
assert.ok(app.includes("date===localToday&&record&&record.dayState==='provisional'"),
  'Today should be visibly provisional');
assert.ok(app.includes('filter(function(record){return record&&record.eligibleForTracking;})'),
  'partial days must not enter Tracking calculations');
assert.ok(app.includes("status='stopped'"),'stopped periods should be saved to Log');
assert.ok(app.includes("status='completed'"),'Day 30 should complete into Log');
assert.ok(app.includes("select=local_date,local_minute,ppm"),'History should load the complete measurement series');
assert.ok(app.includes('function renderHistory()'),'History should render the measurement graph');
assert.ok(app.includes("record.displayDailyFatUse!==null?String(record.displayDailyFatUse):'—'"),'History should show Daily Fat Use under each day');
['daily-fat-use-info','metric-info-dialog'].forEach(id=>{
  assert.ok(html.includes(`id="${id}"`),`${id} should remain available for plain-language context`);
});
assert.ok(app.includes('This shows your fat use at that moment.'),
  'tapping a measurement should explain what the point represents');
assert.ok(app.includes("ctx.fillText('3 WEEKS'")&&app.includes('pillW=220'),
  'History should preserve the established centered three-week range pill');
assert.ok(!app.includes('historyPage')&&!app.includes('history-earlier')&&!app.includes('history-later'),
  'History should stay focused on the latest three weeks without Earlier/Later controls');
assert.ok(app.includes("document.getElementById('log-content')"),'Log should render Tracking results separately');
assert.ok(app.includes("p_expected_revision:trackingRevision"),
  'Tracking saves should remain protected from stale tabs');
assert.ok(!app.includes('window.prompt('),'management controls should use the product sheet, not a browser prompt');
assert.ok(!app.includes('Saved on this phone'),'the interface should not expose an unclear local-fallback message');
assert.ok(!app.includes('Saved just now')&&!html.includes('id="sync-status"'),
  'successful background persistence should not add status copy to Today');
assert.ok(app.includes("'/rest/v1/rpc/get_share_snapshot'"),'frozen share links should remain readable');
assert.ok(app.includes("'/rest/v1/rpc/create_share_snapshot'"),'new frozen share links should remain available');
assert.ok(app.includes("downloadCsv('fox2-measurements.csv'"),'measurement export should remain available');
assert.ok(app.includes("downloadCsv('fox2-daily-fat-use.csv'"),'Daily Fat Use export should remain available');
assert.ok(app.includes("new BroadcastChannel('fox2-sync-'"),'NFC sync should update an established results page');
assert.ok(html.includes('id="utility-button"'),'share and export should use one quiet utility control');
assert.ok(!html.includes('>Community</button>'),'deferred Community must not create an empty tab');
assert.ok(!html.includes('today-insight')&&!app.includes('Fox2TodayInsights'),
  'Today should stay focused on the graph and the optional Tracking route');

assert.ok(css.includes('.average-line.before'));
assert.ok(css.includes('border-top-style:dashed'));
assert.ok(css.includes('.tracking-bar.is-today'));
assert.ok(css.includes('.history-canvas'));
assert.ok(app.includes('function catmullSamples(knots)'),'Today and History should preserve fitted curves');
assert.ok(app.includes('reflectedFirst')&&app.includes('reflectedLast'),
  'History should preserve the original reflected spline endpoints');
assert.ok(app.includes('function constrainedDerivatives(xs,ys)')&&app.includes('function sampleConstrainedKnots(knots,from,to)'),
  'Today should use the established constrained spline fit');
assert.ok(!html.includes('id="panel-track"')&&!css.includes('.panel-track'),
  'primary tabs should not be horizontally swipeable pages');
assert.ok(app.includes('function bindDayPager()')&&css.includes('.day-card-track.is-dragging'),
  'Today should preserve the finger-following day-card pager');
assert.ok(app.includes("if(localToday&&!dates.includes(localToday)) dates.push(localToday)"),
  'an empty current day should remain reachable after swiping through measured days');
assert.ok(app.includes("tab.dataset.view==='today'&&tab.classList.contains('is-active')")&&app.includes('selectedTodayDate=localToday;renderToday()'),
  'tapping the active Today tab should return directly to the current day');
assert.ok(app.includes('function shouldCelebrateWeekDay(date,measured)')&&css.includes('@keyframes week-day-pulse'),
  'the first measured state for Today should receive one quiet pulse');
assert.ok(app.indexOf('panel.appendChild(card)')<app.indexOf('renderDayChart(recordForDate(pair[1])'),
  'neighbor graphs should render only after their phone-width panels are mounted');
assert.ok(app.includes("date===localToday?'Take a measurement, then tap your phone to see it here.':'No measurements'"),
  'past empty days should use a neutral no-measurements message');
assert.ok(app.includes('record.dailyFatUse/240*100'),
  'Tracking bars should use cumulative Daily Fat Use');
assert.ok(app.includes('before.map(function(record){return record.dailyFatUse;})'),
  'Tracking comparisons should use completed Daily Fat Use');
assert.ok(!html.includes('id="latest-reading"')&&!html.includes('>Latest</span>'),
  'the graph should not repeat the latest measurement in a permanent header block');
assert.ok(app.includes('function bindDayPointPopup(target,canvas,dots)')&&app.includes("value.textContent='Zone '"),
  'tapping a daily graph point should reveal its Zone and time');
assert.ok(css.includes('.app-shell{height:100svh')&&css.includes('.day-card-viewport{flex:1 1 auto;min-height:0}'),
  'the Today card should fit within the mobile viewport');
['#22D3EE','#4ADE80','#A855F7','#FF8C00'].forEach(color=>{
  assert.ok(app.includes(color),`graphs should preserve established color ${color}`);
});
assert.ok(app.includes('function todayCurveCeiling(rawMax)')&&app.includes('Math.round(rawMax)+3'),
  'Today should scale to the highest visible measurement plus three');
assert.ok(app.includes('radius:[2.5,3.5,4.5,5.5]')&&app.includes('fontSize:[11,12,14,15]')&&app.includes('measurementMarkerStyle(point.value,true)'),
  'History markers should use the same restrained tier-size hierarchy at compact scale');
assert.ok(app.includes("historyMode='measurements'")&&app.includes("next='daily'")&&app.includes('function bindHistoryModeSwipe(graph)')&&app.includes("track.style.transform='translateX(calc("),
  'History should use a finger-following horizontal swipe between its two views');
assert.ok(app.includes("Math.abs(dx)>Math.abs(dy)*.7?'x':'y'")&&app.includes("graph.addEventListener('touchmove'")&&app.includes("graph.addEventListener('touchend'"),
  'History should accept diagonal phone swipes through a dedicated touch path');
assert.ok(app.includes("dx<-threshold||(fast&&velocity<0))&&historyMode==='measurements') next='daily'")&&app.includes("dx>threshold||(fast&&velocity>0))&&historyMode==='daily') next='measurements'"),
  'a left swipe should open Daily Fat Use bars and a right swipe should return to measurements');
assert.ok(app.includes('history-mode-track')&&app.includes('history-mode-panel')&&css.includes('.history-mode-track.is-dragging{transition:none}'),
  'both History views should remain mounted side by side for a real snapping transition');
assert.ok(app.includes('dailyGoalMet(barScore)?orangeFillGradient(ctx,gBottom,barY):belowGoalBarColor'),
  'History bars should use the shared daily score palette');
assert.ok(app.includes('?dailyBarBackground(score):dailyFatUseColor(score)')&&app.includes('dailyBarBackground(record.displayDailyFatUse)'),
  'both Tracking charts should use the same daily score palette');

const savedPalette=new Map();
function chartSession(){
  let change;
  const shell={dataset:{}};
  const toggle={
    checked:false,
    addEventListener(type,listener){assert.equal(type,'change');change=listener;}
  };
  const sandbox={
    window:{location:{search:''}},URLSearchParams,
    localStorage:{getItem:key=>savedPalette.get(key),setItem:(key,value)=>savedPalette.set(key,value)},
    document:{
      getElementById:id=>id==='chart-palette'?toggle:{hidden:true},
      querySelector:()=>shell
    }
  };
  vm.runInNewContext(app.replace('  init();','  bindChartPalette();globalThis.chartColors={drawTodayArea,drawTodayLine,drawHistoryCurve,dailyBarBackground,orangeFillGradient,setTimelineScore};'),sandbox);
  return {...sandbox.chartColors,toggle,shell,choose:checked=>{toggle.checked=checked;change();}};
}
function drawCurves(session,gradients=[]){
  const drawn=[];
  const canvas={
    beginPath(){},moveTo(){},lineTo(){},closePath(){},
    createLinearGradient(...coordinates){gradients.push(coordinates);return {stops:[],addColorStop(offset,color){this.stops.push([offset,color]);}};},
    fill(){drawn.push(this.fillStyle);},stroke(){drawn.push(this.strokeStyle);}
  };
  const samples=[{minute:0,value:1},{minute:1,value:8}];
  const identity=value=>value;
  session.drawTodayArea(canvas,samples,10,0,identity,identity);
  session.drawTodayLine(canvas,samples,identity,identity);
  session.drawHistoryCurve(canvas,[{x:0,y:1},{x:1,y:8}],10,1.5,0,0,8);
  return drawn.map(style=>style.stops||style);
}
assert.ok(html.indexOf('id="tab-log"')<html.indexOf('id="chart-palette"')&&html.includes('role="switch" id="chart-palette" aria-label="Orange charts"'),
  'the chart palette switch should sit beside the tabs and have an accessible name');
const session=chartSession();
assert.equal(session.shell.dataset.chartPalette,'zones');
assert.equal(session.toggle.checked,false);
const zoneCurves=drawCurves(session);
assert.ok(zoneCurves.every(stops=>stops.length>1),'the original palette should retain both curve gradients');
session.choose(true);
assert.equal(session.shell.dataset.chartPalette,'orange');
const orangeStops=[[0,'#ffb367'],[1,'#762907']];
let orangeGradientCoordinates;
session.orangeFillGradient({
  createLinearGradient(...args){orangeGradientCoordinates=args;return {addColorStop(){}};}
},80,10);
assert.deepEqual(orangeGradientCoordinates,[0,80,0,10],
  'the light orange stop should anchor to the bottom and the dark stop to the top');

const orangeCurveGradients=[];
assert.deepEqual(drawCurves(session,orangeCurveGradients),[orangeStops,'#ffb600',orangeStops,'#ffb600'],
  'Orange should draw daily and History curves with the orange gradient');
assert.deepEqual(orangeCurveGradients,[[0,10,0,1],[0,10,0,1]],
  'short curves should still use the full gradient between the baseline and plotted peak');

let goalColor;
const scoreText={classList:{toggle(name,active){assert.equal(name,'is-goal-met');goalColor=active;}}};
session.setTimelineScore(scoreText,99);
assert.equal(scoreText.textContent,'99');
assert.equal(goalColor,false);
session.setTimelineScore(scoreText,100);
assert.equal(scoreText.textContent,'100');
assert.equal(goalColor,true);
assert.ok(/class="timeline-score-value"[^>]*>[^<]*<\/strong>\s*<span>points<\/span>/.test(html),
  'Today should place points after the number');
[0,99,99.49].forEach(score=>assert.equal(session.dailyBarBackground(score),'#808080'));
[99.5,100,101,181].forEach(score=>assert.equal(session.dailyBarBackground(score),'linear-gradient(to top,#ffb367,#762907)'));
const reloaded=chartSession();
assert.equal(reloaded.toggle.checked,true);
assert.deepEqual(drawCurves(reloaded),drawCurves(session));
reloaded.choose(false);
assert.deepEqual(drawCurves(reloaded),zoneCurves);
assert.ok(css.includes('.history-view-indicator')&&css.includes('top:21px;right:13px')&&css.includes('touch-action:pan-y')&&!css.includes('.history-pager'),
  'History should show a quiet upper-right two-page indicator while preserving vertical scrolling');
assert.ok(app.includes('function modeledMidnightAnchor(date)')&&app.includes('1.03+.714*lastValue'),
  'Today should use the firmware midnight-anchor formula when the prior day was measured');
assert.ok(app.includes('synthetic:true')&&app.includes('curvePoints=actual.slice()'),
  'modeled midnight anchors should shape the curve without becoming measurement markers');
assert.ok(app.includes('var anchorValue=modeledMidnightAnchor(boundaryDate)')&&app.includes('if(anchorValue>0) curvePoints.push'),
  'a modeled anchor should end a measured day without drawing a synthetic curve across an empty day');
assert.ok(app.includes('color=tierColor(item.value)')&&app.includes('color=tierColor(point.value)'),
  'actual measurement dots should retain categorical tier colors');

['analysis.js','copy-generator.js','state-engine.js'].forEach(filename=>{
  assert.equal(fs.existsSync(path.join(__dirname,filename)),false,
    `${filename} should not remain in the replacement runtime`);
});

const migration=fs.readFileSync(path.join(__dirname,'..','supabase','migrations','202611120001_canonical_daily_records.sql'),'utf8');
['daily_average','day_state','measurement_count','measurement_count_known','payload_schema_version'].forEach(redundant=>{
  assert.ok(!migration.includes(`add column if not exists ${redundant}`),
    `${redundant} should be derived instead of stored`);
});

const stateMigration=fs.readFileSync(path.join(__dirname,'..','supabase','migrations','202611120002_tracking_state_v2.sql'),'utf8');
assert.ok(stateMigration.includes("p_state->>'v' not in ('1', '2')"));
assert.ok(stateMigration.includes("jsonb_typeof(p_state->'tracking') <> 'object'"));

assert.ok(html.includes('id="day-rail"')&&app.includes('data-rail-date')&&app.includes('selectedTodayDate=day.dataset.railDate;renderToday()'),
  'the October date strip should select the daily graph');
assert.equal((html.match(/class="timeline-score-button"/g)||[]).length,1,
  'Today should show one score above the selected day’s curve');
assert.ok(app.includes('drawTodayArea(ctx,samples,base,padT,x,y)')&&app.includes('curve=buildTodayCurve(displayDate)'),
  'Today should draw the filled constrained curve for the selected date');
assert.ok(app.includes("item.date===displayDate")&&app.includes("ctx.fillText(pair[1],x(pair[0]),base+17)"),
  'Today should label the selected day’s own readings and times');
assert.ok(html.includes('id="day-tag-tray"')&&app.includes("method:row?'PATCH':'POST'")&&app.includes("select=events,tray_tags,note,updated_at"),
  'the tag tray should read and edit existing daily tags');
assert.ok(app.includes("openMetricInfo('score',score.dataset.scoreDate)")&&app.includes('120 is a reference number'),
  'the single daily score should still open its explanation');

console.log('simplified app tests passed');
