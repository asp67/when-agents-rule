const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function harness(storage=new Map()){
    const param=()=>{let value=0;return {get value(){return value;},set value(v){if(!Number.isFinite(v)||Math.abs(v)>3.402823466e38)throw new TypeError('AudioParam requires a finite float');value=v;},cancelScheduledValues(){},setTargetAtTime(v){this.value=v;},setValueAtTime(v){this.value=v;}};};
    const node=()=>({gain:param(),pan:param(),frequency:param(),playbackRate:param(),connect(){},disconnect(){},start(){},stop(){this.onended?.();}});
    let contexts=0,active=true,visible=true;
    const document={hidden:false,addEventListener(){},getElementById:()=>({classList:{contains:()=>active}})};
    class Context {
        constructor(){contexts++;this.currentTime=0;this.state='suspended';this.destination={};}
        createGain(){return node();}createStereoPanner(){return node();}createBiquadFilter(){return node();}createBufferSource(){return node();}
        createDynamicsCompressor(){return {...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()};}
        createBuffer(channels,length,rate){const data=new Float32Array(length);return {getChannelData:()=>data,sampleRate:rate,duration:length/rate};}
        async resume(){this.state='running';}async suspend(){this.state='suspended';}
    }
    const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
    const scope=vm.createContext({window:{AudioContext:Context},document,sessionStorage,localStorage:{getItem(){return null;},setItem(){}},console,Math:Object.create(Math),setTimeout,clearTimeout,atob});
    scope.Math.random=()=>{throw Error('Audio must not consume gameplay randomness');};
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/audio-samples.js'),'utf8'),scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/audio.js'),'utf8')+'\nthis.WarAudio=WarAudio;',scope);
    const game={gameStarted:true,pauseState:'running',spectatorMode:false,fogOfWar:{isPositionCurrentlyVisible:()=>visible},renderer:{cameraTarget:{x:0,z:0},_halfH:65,_yaw:0,units:[],buildings:[]}};
    const sound=new scope.WarAudio(game);
    return {sound,game,document,scope,setVisible:v=>visible=v,setScreen:v=>active=v,contexts:()=>contexts};
}
test('footsteps follow grass, snow, sand and dry gravel patches for walkers and horses',()=>{
    const {sound:s,scope}=harness(),unit={x:20,z:0};
    assert.equal(s.footstepKind(unit,'summer'),'step');
    assert.equal(s.footstepKind(unit,'winter'),'snow');
    assert.equal(s.footstepKind(unit,'desert'),'snow');
    let cover=0;
    scope.TexGen={grassCoverSampler:()=>()=>cover};
    for(const theme of ['summer','winter','desert']) {
        assert.equal(s.footstepKind(unit,theme),'gravel');
        assert.equal(s.footstepKind({...unit,unitType:'cavalry'},theme),'hoofGravel');
    }
    cover=1;
    assert.equal(s.footstepKind(unit,'summer'),'step');
    assert.equal(s.footstepKind(unit,'desert'),'snow');
    assert.equal(s.footstepKind({...unit,unitType:'cavalry'},'desert'),'hoofSnow');
    // In the desert's tall straw (build 1573) it is grass one walks through; the other lands have none.
    s.game.renderer={...s.game.renderer,_savanna:x=>x>10?1:0};
    assert.equal(s.footstepKind(unit,'desert'),'step');
    assert.equal(s.footstepKind({...unit,unitType:'cavalry'},'desert'),'hoof');
    assert.equal(s.footstepKind({...unit,x:0},'desert'),'snow');
    assert.equal(s.footstepKind(unit,'winter'),'snow');
});
test('movement cadence follows effective speed while work sounds keep their timing',()=>{
    for(const [speed,pace] of [[1,1],[1.5,1.25],[2,1.5],[4,2]]) {
        for(const kind of ['step','snow','gravel','hoof','hoofSnow','hoofGravel','chop','mine']) {
            const {sound:s,game}=harness();game.simSpeed=speed;
            const gap=kind==='chop'||kind==='mine'?.5:(kind.startsWith('hoof')?.28:.42)/pace;
            assert.equal(s.allow(kind,{x:0,z:0},0),true);
            assert.equal(s.allow(kind,{x:0,z:0},gap-.001),false);
            assert.equal(s.allow(kind,{x:0,z:0},gap+.001),true);
        }
    }
    const {sound:s,game}=harness();game.simSpeed=4;game.effectiveSimSpeed=()=>1;
    assert.equal(s.movementCadence(),1);
});

test('audio starts off without allocating a context and synthesizes finite bounded buffers on opt-in',async()=>{
    const h=harness();assert.equal(h.sound.enabled,false);assert.equal(h.contexts(),0);
    await h.sound.setEnabled(true);assert.equal(h.contexts(),1);
    for(const choices of Object.values(h.sound.buffers))for(const buffer of choices){
        let peak=0;for(const n of buffer.getChannelData(0)){assert.ok(Number.isFinite(n));peak=Math.max(peak,Math.abs(n));}
        assert.ok(peak>0&&peak<1);
    }
    for(const [kind,dryDuration] of Object.entries({built:.425,research:.55,trained:.35,start:1.15,elimination:.9,victory:1.24,defeat:1.35,warning:.55,underAttack:.95})) {
        const buffer=h.sound.buffers[kind][0],data=buffer.getChannelData(0);
        assert.equal(buffer.sampleRate,20000);
        assert.ok(Math.abs(buffer.duration-(dryDuration+.48)*1.2-.88)<2/buffer.sampleRate,kind);
        const tail=data.slice(Math.ceil((dryDuration+.48)*1.2*buffer.sampleRate));
        assert.ok(tail.some(v=>Math.abs(v)>.00001),kind+' has an audible echo tail');
        assert.equal(Math.abs(data[data.length-1]),0);
    }
    assert.equal(h.sound.buffers.command[0].duration,.65);
});
test('spectator captions only accompany admitted audible horns and carry specific completion details',async()=>{
 const h=harness(),s=h.sound,shown=[];h.game.spectatorMode=true;
 h.game.ui={showSpectatorSoundCaption:e=>shown.push(e)};
 const owner={civilization:'egyptian'},building={x:0,z:0,name:'House',civilization:'egyptian'};
 owner.buildings=[building];h.game.getOwnerByBuilding=()=>owner;
 s.completed('built',building);assert.equal(shown.length,0);
 await s.setEnabled(true);
 s.completed('built',{...building,x:999});assert.equal(shown.length,0);
 s.completed('built',{...building,mesh:{visible:false}});assert.equal(shown.length,0);
 s.completed('built',building);assert.equal(shown[0].name,'House');assert.equal(shown[0].civilization,'egyptian');
 s.completed('built',building);assert.equal(shown.length,1);
 s.completed('research',null,owner,{name:'Horseback riding'});assert.equal(shown[1].name,'Horseback riding');
 s.completed('trained',building,owner,{name:'Rider'});assert.equal(shown.length,2); // two-voice budget
 for(const v of [...s.voices])v.source.stop();s.ctx.currentTime+=2;
 s.levels.master=0;s.completed('trained',building,owner,{name:'Rider'});assert.equal(shown.length,2);
 s.levels.master=.5;s.levels.effects=0;s.notify('start',false,{});assert.equal(shown.length,2);
 for(const v of [...s.voices])v.source.stop();s.ctx.currentTime+=2;s.levels.effects=.6;
 s.completed('research',null,owner,{kind:'age',age:'iron'});assert.equal(shown[2].kind,'ageUp');
 h.game.spectatorMode=false;s.notify('elimination',false,{civilization:'greek'});assert.equal(shown.length,3);
});

test('advancing plays the full answering horn once and leaves ordinary research independent',async()=>{
    const {sound:s,game}=harness();
    game.player={age:'stone',civilization:'greek'};
    await s.setEnabled(true);
    s.matchEvents();
    game.player.age='neolithic';
    s.completed('research',null,game.player,{kind:'age',age:'neolithic'});
    s.matchEvents();
    assert.equal(s.voices.size,1);
    const horn=[...s.voices][0].source.buffer;
    assert.equal(horn.sampleRate,24000);
    assert.equal(horn.duration,2.84);
    assert.equal(s.buffers.ageUp[3],horn);
    assert.ok(horn.getChannelData(0).slice(24000*1.5).some(v=>Math.abs(v)>.05));
    assert.equal(s.completed('research',null,game.player,{name:'Masonry'}),true);
    assert.equal([...s.voices][1].source.buffer,s.buffers.research[0]);
});

test('a late Grand echo yields its slot to the next completion',async()=>{
    const {sound:s}=harness();
    await s.setEnabled(true);
    assert.equal(s.notify('trained'),true);
    const unit=[...s.voices][0];
    assert.ok(Math.abs(s.duckUntil-1.196)<.0001);
    s.ctx.currentTime=.5;
    assert.equal(s.notify('built'),true);
    assert.notEqual(s.notify('research'),true);
    s.ctx.currentTime=1.1;
    assert.ok(unit.source.buffer.duration>s.ctx.currentTime);
    assert.equal(s.notify('research'),true);
    assert.equal(s.voices.has(unit),false);
    assert.equal(s.voices.size,2);
});

test('bow and crossbow are synthesized by the game, never read from stored audio',async()=>{
 const {sound:s}=harness();
 await s.setEnabled(true);
 const stored=fs.readFileSync(path.join(__dirname,'../js/audio-samples.js'),'utf8');
 assert.deepEqual([...stored.matchAll(/^ {4}(\w+): \[/gm)].map(m=>m[1]),['ageUp'],'only the synthesized age call is stored');
 const made=[],make=s.makeBuffer.bind(s);
 s.makeBuffer=kind=>{made.push(kind);return make(kind);};
 for(const kind of ['bow','crossbow'])for(let i=0;i<4;i++)if(!s.buffers[kind].ready(i))s.buffers[kind][i];
 assert.deepEqual(made,[...Array(4).fill('bow'),...Array(4).fill('crossbow')]);
});

test('crossbow units use their own release and towers share the bow release at the same gain',()=>{
 const {sound:s}=harness(),heard=[],from={x:0,z:0};
 s.emit=(kind,position,gain)=>heard.push([kind,position,gain]);
 s.projectile(from,'arrow',{type:'crossbowman'});
 s.projectile(from,'arrow',{type:'archer'});
 s.projectile(from,'arrow');
 s.projectile(from,'stone');
 assert.deepEqual(heard,[['crossbow',from,.21],['bow',from,.21],['bow',from,.21]]);
});

test('sword infantry use steel clashes while clubs, mounted weapons and building hits retain their sounds',()=>{
 const {sound:s}=harness(),heard=[];s.enabled=true;s.emit=kind=>heard.push(kind);
 const unit={unitType:'infantry',x:0,z:0},building={type:'house',x:0,z:0};
 for(const type of ['militia','warrior','champion','cavalry','worker','archer'])s.combat({type},unit);
 s.combat({type:'champion'},building);
 assert.deepEqual(heard,['impact','steel','steel','impact','impact','impact','stone']);
});

test('hidden enemies and explored-only locations cannot emit sounds; spectators follow visible meshes',async()=>{
    const h=harness();await h.sound.setEnabled(true);h.setVisible(false);
    h.sound.emit('impact',{x:0,z:0},.5);assert.equal(h.sound.voices.size,0);
    h.game.spectatorMode=true;h.sound.emit('impact',{x:0,z:0,mesh:{visible:false}},.5);assert.equal(h.sound.voices.size,0);
    h.sound.emit('impact',{x:0,z:0},.5);assert.equal(h.sound.voices.size,1);
});
test('large battles are bounded by voice and wall-clock admission limits at any sim speed',async()=>{
    const h=harness();await h.sound.setEnabled(true);h.game.simSpeed=4;
    for(let i=0;i<500;i++)h.sound.emit('impact',{x:(i%7)*10-30,z:Math.floor(i/7)%7*10-30},.5);
    assert.ok(h.sound.voices.size<=14);assert.ok(h.sound.recent.length<=20);
    for(const voice of h.sound.voices)assert.ok(voice.source.playbackRate.value>.9&&voice.source.playbackRate.value<1.1);
});
test('camera cuts attenuate existing effects and zoomed-out scenes are quieter',async()=>{
    const h=harness();await h.sound.setEnabled(true);
    const s=h.sound,point={x:20,z:0};const near=s.spatial(point).gain;
    h.game.renderer._halfH=400;assert.ok(s.spatial(point).gain<near);
    h.game.renderer._halfH=65;s.emit('impact',point);const voice=[...s.voices][0];
    h.game.renderer.cameraTarget={x:500,z:500};s.update();assert.equal(voice.gain.gain.value,0);
});
test('pause, hidden tabs, menus, replay and disable silence audio without queued catch-up',async()=>{
    for(const mode of ['pause','hidden','menu','replay','disable']){
        const h=harness();await h.sound.setEnabled(true);h.sound.update();h.sound.emit('impact',{x:0,z:0});
        if(mode==='pause')h.game.pauseState='paused';
        if(mode==='hidden')h.document.hidden=true;
        if(mode==='menu')h.setScreen(false);
        if(mode==='replay')h.game.renderer.replayMode=true;
        if(mode==='disable')await h.sound.setEnabled(false);else h.sound.update();
        assert.equal(h.sound.master.gain.value,0,mode);assert.equal(h.sound.voices.size,0,mode);
        assert.equal(h.sound.cells.size,0,mode);
    }
});
test('only real moving groups generate steps, and a stationary unit does not',async()=>{
    const h=harness();await h.sound.setEnabled(true);
    const u={x:0,z:0,isMoving:true,unitType:'military'};h.game.renderer.units=[u];h.sound.update();
    h.sound.ctx.currentTime=.2;h.sound.update();assert.equal(h.sound.voices.size,0);
    u.x=1;h.sound.ctx.currentTime=.4;h.sound.update();assert.equal(h.sound.voices.size,1);
});
test('auditions are explicit showcase-only actions and do not move or damage entities',async()=>{
    const h=harness();await h.sound.audition('impact');assert.equal(h.contexts(),0);
    h.game._showcaseCivilization='greek';h.setVisible(false);
    await h.sound.audition('unknown');assert.equal(h.contexts(),0);
    const before=JSON.stringify(h.game.renderer);
    await h.sound.audition('impact');assert.equal(h.sound.enabled,false);assert.equal(h.contexts(),0);
    await h.sound.setEnabled(true);
    await h.sound.audition('impact');assert.equal(h.sound.enabled,true);assert.equal(h.sound.voices.size,1);
    assert.equal(JSON.stringify(h.game.renderer),before);
    h.game._showcaseCivilization=null;
    assert.equal(h.sound.visible({x:0,z:0,audioPreview:true}),false);
});

test('mute is shared across scenes, survives internal navigation, and resets on browser reload',async()=>{
 const storage=new Map(),first=harness(storage);await first.sound.setEnabled(true);
 first.setScreen(false);first.sound.update();assert.equal(first.sound.enabled,true);
 first.setScreen(true);first.sound.update();assert.equal(first.sound.enabled,true);
 first.sound.preserveForNavigation();const next=harness(storage);await Promise.resolve();
 assert.equal(next.sound.enabled,true);assert.equal(storage.size,0);
 const reload=harness(storage);assert.equal(reload.sound.enabled,false);assert.equal(reload.contexts(),0);
 await next.sound.setEnabled(false);next.sound.preserveForNavigation();
 const muted=harness(storage);assert.equal(muted.sound.enabled,false);assert.equal(muted.contexts(),0);
});
test('worker sounds require actual gathering, exclude travel/carrying and cover food farms',()=>{
    const {sound:s}=harness();
    const u={type:'worker',task:'harvesting',isHarvesting:true,harvestTarget:{type:'wood',amount:100}};
    for(const [resource,expected] of [['wood','chop'],['food','harvest'],['gold','mine'],['stone','mine']]){
        u.harvestTarget.type=resource;assert.equal(s.workerSound(u),expected);
    }
    for(const overrides of [{isMoving:true},{carryingResource:true},{isAttacking:true},{isHarvesting:false},{task:'building'},{harvestTarget:{type:'wood',amount:0}}])
        assert.equal(s.workerSound({...u,...overrides}),null);
    const farm={...u,task:'farm_work',farmRef:{health:100,foodAmount:20},harvestTimer:500};
    assert.equal(s.workerSound(farm),'harvest');
    for(const overrides of [{harvestTimer:0},{farmRef:{health:0,foodAmount:20}},{farmRef:{health:100,foodAmount:0}},{farmRef:{health:100,foodAmount:20,underConstruction:true}}])
        assert.equal(s.workerSound({...farm,...overrides}),null);
});
test('soft everyday samples have no sharp discontinuities or abrupt start',async()=>{
    const {sound:s}=harness();await s.setEnabled(true);
    for(const kind of ['step','snow','chop','harvest','mine','bow','impact','stone','build','built','research','trained'])for(const buffer of s.buffers[kind]){
        const data=buffer.getChannelData(0);let peak=0,jump=0;
        for(let i=1;i<data.length;i++){peak=Math.max(peak,Math.abs(data[i]));jump=Math.max(jump,Math.abs(data[i]-data[i-1]));}
        assert.equal(data[0],0);assert.ok(jump<.04,kind);assert.ok(peak>0&&peak<.5,kind);
    }
});
test('nearby gathering plays ambient work and respects the per-cell real-time cadence',async()=>{
    const h=harness();await h.sound.setEnabled(true);
    h.game.renderer.units=[{x:0,z:0,type:'worker',task:'harvesting',isHarvesting:true,harvestTarget:{type:'wood',amount:100}}];
    h.sound.update();assert.equal(h.sound.voices.size,1);
    const first=[...h.sound.voices][0];assert.ok(h.sound.buffers.chop.includes(first.source.buffer));
    first.source.stop();h.sound.ctx.currentTime=.2;h.sound.update();assert.equal(h.sound.voices.size,0);
    h.sound.ctx.currentTime=1.2;h.sound.update();assert.equal(h.sound.voices.size,1);
});

test('construction textures only play for workers actively building or repairing',()=>{
 const {sound:s}=harness(),site={health:20,maxHealth:100,underConstruction:true};
 const worker={type:'worker',task:'building',isBuilding:true,buildTarget:site};
 assert.equal(s.workerSound(worker),'build');
 for(const patch of [{isMoving:true},{isAttacking:true},{isBuilding:false},{buildTarget:{health:0}},{buildTarget:{health:100,maxHealth:100}}])
  assert.equal(s.workerSound({...worker,...patch}),null);
 assert.equal(s.workerSound({...worker,task:'repairing',repairTarget:{health:50,maxHealth:100}}),'build');
});

test('completion sounds obey mute, visibility and cadence and research uses an owned visible building',async()=>{
 const h=harness(),b={x:0,z:0,health:100};h.sound.completed('built',b);assert.equal(h.contexts(),0);
 await h.sound.setEnabled(true);h.sound.completed('built',b);h.sound.completed('built',b);assert.equal(h.sound.voices.size,1);
 h.setVisible(false);h.sound.completed('trained',b);assert.equal(h.sound.voices.size,1);
 h.setVisible(true);h.sound.completed('research',null,{buildings:[{...b,mesh:{visible:false}},b]});
 assert.equal(h.sound.voices.size,2);assert.equal([...h.sound.voices][1].notice,true);
 h.game.pauseState='paused';h.sound.completed('trained',b);assert.equal(h.sound.voices.size,2);
});

test('notifications have reserved capacity, own completions work off camera and outcomes survive match end',async()=>{
 const h=harness(),s=h.sound;h.game.player={};await s.setEnabled(true);s.update();
 for(let i=0;i<30;i++)s.emit('impact',{x:(i%5)*15-30,z:Math.floor(i/5)*15-30},.3);
 assert.equal([...s.voices].filter(v=>!v.notice).length,12);
 s.completed('research',null,h.game.player);s.completed('trained',{owner:'player',x:500,z:500});
 assert.equal([...s.voices].filter(v=>v.notice).length,2);
 s.notify('victory',true);h.game.gameStarted=false;h.setScreen(false);s.update();
 assert.equal(s.voices.size,1);assert.equal([...s.voices][0].persist,true);assert.ok(s.master.gain.value>0);
 await s.setEnabled(false);assert.equal(s.voices.size,0);assert.equal(s.ctx.state,'suspended');
});

test('non-positional notifications retain their volume and stay centred across camera moves and zoom',async()=>{
 const h=harness(),s=h.sound;await s.setEnabled(true);s.update();
 for(const kind of ['command','commandAction','start','elimination','victory','defeat','warning','research','trained','built','wonderLost']){
  h.game.renderer.cameraTarget={x:0,z:0};h.game.renderer._halfH=25;s.ctx.currentTime+=2;
  assert.equal(s.notify(kind),true);const near=[...s.voices][0],gain=near.gain.gain.value;
  assert.equal(near.pan,undefined,'notifications bypass spatial panning');
  h.game.renderer.cameraTarget={x:10000,z:-10000};h.game.renderer._halfH=1500;s.ctx.currentTime+=.2;s.update();
  assert.equal(near.gain.gain.value,gain,kind+' does not fade with camera movement');
  near.source.stop();s.ctx.currentTime+=2;s.notify(kind);
  const far=[...s.voices][0];assert.equal(far.gain.gain.value,gain,kind+' starts at the same volume when zoomed out');
  far.source.stop();
 }
});

test('hoofbeats match walking intensity including their faster cadence, without a hard strike',async()=>{
 const {sound:s}=harness();await s.setEnabled(true);
 const measure=kind=>{let energy=0,peak=0,jump=0;for(const b of s.buffers[kind]){
  const d=b.getChannelData(0);for(let i=0;i<d.length;i++){
   energy+=d[i]*d[i]/b.sampleRate;peak=Math.max(peak,Math.abs(d[i]));
   if(i)jump=Math.max(jump,Math.abs(d[i]-d[i-1]));
  }
 }return {energy:energy/4/(kind.startsWith('hoof')?.28:.42),peak,jump};};
 for(const [walk,horse] of [['step','hoof'],['snow','hoofSnow'],['gravel','hoofGravel']]) {
 const foot=measure(walk),hoof=measure(horse);
 assert.ok(hoof.energy/foot.energy>.7&&hoof.energy/foot.energy<1.3);
 assert.ok(hoof.peak<=foot.peak*1.1);assert.ok(hoof.jump<.04);
 }
});

test('worker slots skip cooldown groups and rotate to other nearby activities',async()=>{
 const h=harness(),s=h.sound;await s.setEnabled(true);
 h.game.renderer.units=Array.from({length:5},(_,i)=>({x:i*15,z:0,type:'worker',task:'harvesting',isHarvesting:true,harvestTarget:{type:i===4?'food':'wood',amount:100}}));
 s.update();assert.equal(s.voices.size,3);for(const v of [...s.voices])v.source.stop();
 s.ctx.currentTime=.2;s.update();assert.equal(s.voices.size,2);
 assert.ok([...s.voices].some(v=>s.buffers.harvest.includes(v.source.buffer)));
});

test('elimination and wonder warnings trigger only at transitions, not every tick',()=>{
 const h=harness(),s=h.sound,heard=[],wonder={isWonder:true,health:100};
 const owner={buildings:[wonder],_wonderHold:0};h.game.spectatorMode=true;h.game.aiManager={aiPlayers:[owner]};
 h.game.isPlayerEliminated=o=>!!o.gone;s.notify=kind=>heard.push(kind);
 s.matchEvents();s.matchEvents();assert.deepEqual(heard,['warning']);
 owner._wonderHold=540000;s.matchEvents();s.matchEvents();assert.deepEqual(heard,['warning','warning']);
 owner._wonderHold=570000;s.matchEvents();owner._wonderHold=590000;s.matchEvents();assert.equal(heard.length,4);
 owner.gone=true;s.matchEvents();s.matchEvents();assert.equal(heard.filter(k=>k==='elimination').length,1);
});

test('successful game completion hooks fire once, not while construction, training or research is pending',()=>{
 const scope=vm.createContext({console,Math,getCivilization:()=>({techTree:{test:{}}}),createUnit:()=>({health:100})});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/rng.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/math.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/game.js'),'utf8')+'\nthis.Game=Game;',scope);
 const g=Object.create(scope.Game.prototype),events=[];
 const owner={units:[],buildings:[],resources:{updatePopulation(){}},currentResearch:{techId:'test',duration:100,progress:0}};
 Object.assign(g,{player:owner,aiManager:{aiPlayers:[]},sound:{completed:(kind)=>events.push(kind)},renderer:{addUnit(){}},
  noteWonder(){},getOwnerByBuilding:()=>owner,recomputeMaxPopulation(){},getOwner:()=>owner});
 const site={type:'house',underConstruction:true,health:20,maxHealth:100};
 g.completeConstruction(site);g.completeConstruction(site);assert.deepEqual(events,['built']);
 const factory={owner:'player',x:0,z:0,isProducing:true,productionType:'worker',productionDuration:100,productionProgress:0};
 g.getAllBuildings=()=>[factory];g.updateProduction(50);assert.deepEqual(events,['built']);
 g.updateProduction(50);g.updateProduction(50);assert.deepEqual(events,['built','trained']);
 g.completeResearch=()=>{owner.currentResearch=null;};g.updateResearchProgress(50);assert.equal(events.length,2);
 g.updateResearchProgress(50);g.updateResearchProgress(50);assert.deepEqual(events,['built','trained','research']);
});

// Real Web Audio rejects NaN/Infinity; the old permissive fake hid this crash.
test('non-finite positions cannot abort combat audio or frame updates',async()=>{
 const {sound:s,game}=harness();await s.setEnabled(true);
 for(const value of [NaN,Infinity,-Infinity,undefined,'-252-2.5']){
  assert.doesNotThrow(()=>s.combat({type:'warrior'},{x:value,z:0}));
  assert.equal(s.voices.size,0);
 }
 const point={x:0,z:0};s.emit('impact',point);point.x=NaN;
 assert.doesNotThrow(()=>s.update());assert.equal([...s.voices][0].gain.gain.value,0);
 game.renderer.cameraTarget.x=NaN;s.ctx.currentTime+=1;
 assert.doesNotThrow(()=>s.update());assert.doesNotThrow(()=>s.emit('bow',{x:0,z:0}));
 assert.equal(s.enabled,true,'bad positions are silenced without disabling healthy audio');
});
test('bad volume and ramp values never reach Web Audio parameters',async()=>{
 const {sound:s}=harness();await s.setEnabled(true);
 assert.doesNotThrow(()=>s.emit('impact',{x:0,z:0},NaN));assert.equal(s.voices.size,0);
 assert.doesNotThrow(()=>s.ramp(s.master.gain,Infinity));assert(Number.isFinite(s.master.gain.value));
});

test('unexpected audio API failures mute sound without escaping to gameplay',async()=>{
 const {sound:s}=harness();await s.setEnabled(true);
 s.ctx.createStereoPanner=()=>{throw new TypeError('Simulated device failure');};
 assert.doesNotThrow(()=>s.combat({type:'warrior'},{x:0,z:0}));
 assert.equal(s.enabled,false);assert.equal(s.diagnostics.lastError.operation,'emit');
 assert.doesNotThrow(()=>s.update());
});


test('walking and mounted footsteps use 37.5 percent gain on every surface without reducing other effects',async()=>{
 const {sound:s}=harness();await s.setEnabled(true);
 for(const kind of ['step','snow','gravel','hoof','hoofSnow','hoofGravel','bow','heal']){
  s.ctx.currentTime+=2;s.emit(kind,{x:0,z:0},.13);
  const voice=[...s.voices].at(-1);assert.equal(voice.volume,['bow','heal'].includes(kind)?.13:.13*.375,kind);
  voice.source.stop();
 }
});


// In winter the wind leaves room for the gusts (build 1480).
test('wind uses half the prior gain in every biome and keeps zoom attenuation',async()=>{
 const {sound:s,game}=harness();await s.setEnabled(true);
 await new Promise(r=>setTimeout(r,0));   // the ambience loops follow the unmute by a tick
 for(const [theme,gain] of [['summer',.03],['winter',.05*.62],['desert',.04]]){
  game.renderer._theme=theme;
  for(const [zoom,scale] of [[65,1],[200,.5]]){
   game.renderer._halfH=zoom;s.ctx.currentTime+=2;s.update();
   assert.ok(Math.abs(s.wind.gain.gain.value-gain*scale)<1e-9,theme+' '+zoom);
  }
 }
});
// The analyzer's re-simulated replay sounds (b1320): it is no live match and no game
// screen, yet it plays while the replay plays, at the replay's speed, and stops with it.
test('a playing replay sounds at its own speed, and a paused one is silent',async()=>{
    const h=harness();await h.sound.setEnabled(true);
    h.game.gameStarted=false;h.setScreen(false);h.game.renderer.replayMode=true;
    let pace=4;h.sound.replayPace=()=>pace;
    assert.equal(h.sound.active(),true);
    assert.equal(h.sound.movementCadence(),2,'the replay\'s speed, not the live game\'s');
    assert.equal(h.sound.emit('impact',{x:0,z:0}),true);
    h.sound.ctx.currentTime=2;assert.equal(h.sound.notify('trained'),true);
    pace=0;h.sound.update();
    assert.equal(h.sound.active(),false);assert.equal(h.sound.master.gain.value,0);
    assert.equal([...h.sound.voices].filter(v=>!v.persist).length,0,'a pause stops what was sounding');
    h.sound.ctx.currentTime=4;assert.notEqual(h.sound.notify('built'),true);
    // A replay without a pace (the still analyzer) stays silent, as before.
    h.sound.replayPace=null;assert.equal(h.sound.active(),false);
    // Leaving the replay hands back to the live game's own conditions.
    h.sound.replayPace=()=>4;h.game.renderer.replayMode=false;assert.equal(h.sound.active(),false);
});
test('a replay worker sounds the work its scene names, which a live unit works out itself',()=>{
    const {sound:s}=harness();
    assert.equal(s.workerSound({type:'worker',workSound:'chop'}),'chop');
    assert.equal(s.workerSound({type:'worker',workSound:null,task:'harvesting',isHarvesting:true,harvestTarget:{type:'wood',amount:9}}),null);
    assert.equal(s.workerSound({type:'worker',task:'harvesting',isHarvesting:true,harvestTarget:{type:'gold',amount:9}}),'mine');
});

test('the diorama follows timber and masonry, with the original visibility and voice limits',async()=>{
    const h=harness(),s=h.sound;
    await s.setEnabled(true);
    const house={x:0,z:0,type:'house',health:0};
    for(const [age,type,hit,loss] of [
        ['stone','house','timber','frame'],['neolithic','house','timber','frame'],
        ['bronze','house','stone','collapse'],['iron','tower','stone','collapse'],
        ['iron','farm','timber','frame']
    ]){
        const b={...house,age,type};
        s.ctx.currentTime+=2;
        s.combat({type:'warrior'},b);
        s.buildingLost(b);
        assert.equal(s.voices.size,2);
        const [impact,fall]=[...s.voices];
        assert.ok(s.buffers[hit].includes(impact.source.buffer));
        assert.ok(s.buffers[loss].includes(fall.source.buffer));
        assert.equal(fall.source.playbackRate.value,1);
        assert.ok(impact.source.playbackRate.value>=.96&&impact.source.playbackRate.value<=1.04);
        impact.source.stop();fall.source.stop();
    }
    s.ctx.currentTime+=2;
    s.buildingLost(house,false);
    assert.equal(s.voices.size,0,'removal must not reveal hidden buildings');
    s.combat({},house);
    s.combat({},{...house,age:'stone'});
    assert.equal(s.voices.size,1,'materials share the same impact budget');
});

test('bows and crossbows play 20 percent lower, structural hits and collapses play natively at 1x on beat',async()=>{
    const {sound:s}=harness();
    const at=p=>[...s.constructor.KINDS].filter(k=>s.constructor.pitchOf(k)===p).sort();
    assert.deepEqual(at(.8),['bow','crossbow']);
    assert.deepEqual(at(.64),[]);
    assert.equal(at(1).length,s.constructor.KINDS.length-2);
    await s.setEnabled(true);
    // Every collapse variant lands its main structural failure right on LANDING (0.86s).
    for(const kind of ['frame','collapse','wonderLost'])for(let i=0;i<4;i++){
        const b=s.buffers[kind][i],d=b.getChannelData(0),w=Math.round(.01*b.sampleRate),loud=[];
        for(let j=0;j+w<d.length;j+=w)loud.push(d.slice(j,j+w).reduce((e,v)=>e+v*v,0));
        const heard=loud.findIndex(e=>e>.3*Math.max(...loud))*.01;
        assert.ok(heard>s.constructor.LANDING-.2&&heard<s.constructor.LANDING+.05,kind+i+' '+heard);
    }
});

test('landing shifts the structural collapse contact without stretching or transposing it',async()=>{
    const {sound:s,game}=harness();
    await s.setEnabled(true);
    game.simSpeed=4;
    game.renderer.collapseLanding=p=>p?.x===7?1.32:.78;
    for(const kind of ['frame','collapse','wonderLost']){
        const base=s.buffers[kind][0],rate=base.sampleRate;
        const data=base.getChannelData(0);
        const start=Math.round(.68*rate);
        assert.ok(data.slice(start,start+rate/3).some(x=>Math.abs(x)>.06));
        for(const [x,seconds] of [[7,1.32],[2,.78]]){
            const shifted=s.syncFall(base,{x,z:1},1).getChannelData(0);
            const shift=Math.round((seconds-s.constructor.LANDING)*rate);
            assert.deepEqual(shifted.slice(0,1500),data.slice(0,1500));
            assert.deepEqual(shifted.slice(start+shift),data.slice(start));
        }
    }
    s.buildingLost({isWonder:true,owner:'player',x:7,z:1});
    const [voice]=s.voices;
    assert.equal(voice.notice,true);
    assert.equal(voice.source.playbackRate.value,1);
    assert.ok(Math.abs(voice.source.buffer.duration-s.buffers.wonderLost[0].duration-.46)<.0001);
    assert.ok(Math.abs(s.duckUntil-s.ctx.currentTime-voice.source.buffer.duration-.2)<.0001);
});
test('a building falling in a full battle is heard, and takes the place of the quietest hit',async()=>{
    // asp67, b1464: the collapse went missing when arrow and building hits had used up the budget.
    const h=harness();await h.sound.setEnabled(true);
    for(let i=0;i<500;i++)h.sound.emit('impact',{x:(i%7)*10-30,z:Math.floor(i/7)%7*10-30},.5);
    const before=[...h.sound.voices];assert.ok(before.length>=12,'the battle fills the voices');
    assert.equal(h.sound.emit('impact',{x:40,z:40},.5),false,'an ordinary hit is still refused');
    const quietest=before.slice().sort((a,b)=>a.gain.gain.value-b.gain.gain.value)[0];
    for(const kind of ['collapse','frame']){
        assert.equal(h.sound.emit(kind,{x:kind==='frame'?-60:60,z:0},.4),true,kind+' plays');
        assert.ok([...h.sound.voices].some(v=>v.falling),kind+' is playing');
        assert.ok(h.sound.voices.size<=12,'the bound holds');
    }
    assert.equal(h.sound.voices.has(quietest),false,'the quietest hit made room');
    assert.equal(h.sound.diagnostics.yielded,2);
});

// The foreground of a flat camera (asp67, 29 December 2026: "fighting sounds are not playing in
// explore civilization"): loudness went by the middle of the picture, which a flat view puts far behind a fight.
test('with a flat camera a fight before the viewer is heard; the usual view is as it was',()=>{
    const {sound:s,game}=harness(),r=game.renderer,at=(x,z)=>s.spatial({x,z}).gain;
    r._halfH=26;r._yaw=0;
    const usual=[[0,0],[0,20],[0,40],[0,60],[20,10],[0,-30]], was=usual.map(p=>at(...p));
    r._pitch=Math.atan(.5);assert.deepEqual(usual.map(p=>at(...p)),was,'the usual tilt hears as before');
    r._pitch=1.2;assert.deepEqual(usual.map(p=>at(...p)),was,'and so does a steeper one');
    assert.equal(at(0,60),0);
    r._pitch=5*Math.PI/180;
    assert.ok(at(0,60)>.9&&at(0,90)>.9,'between the viewer and the middle of the picture it is near');
    assert.equal(at(0,-30),was[5],'behind the middle nothing changes');
    assert.ok(at(60,60)===0&&at(0,190)===0,'far to the side and behind the viewer it is not heard');
    assert.equal(s.spatial({nature:true,x:0,z:60}).gain,0,'the birds keep the place they were given');
    r._yaw=Math.PI/2;assert.ok(at(60,0)>.9&&at(0,60)===0,'toward the viewer turns with the camera');
    r._pitch=undefined;r._yaw=0;assert.deepEqual(usual.map(p=>at(...p)),was,'a renderer without a tilt is the usual view');
    // No step on the way down.
    let last=0;for(let d=26;d>=-12;d-=.5){r._pitch=d*Math.PI/180;const g=at(0,45);assert.ok(g>=last-1e-9&&g-last<.12,d+' degrees: '+g);last=g;}
});
