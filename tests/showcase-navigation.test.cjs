const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function setup(href){
 const calls=[],events={},stored={};
 const scope={console,URL,URLSearchParams,document:{},WAR_DEMO_ONLY:false,
  location:{href,search:new URL(href).search,replace:url=>calls.push(['replace',url]),reload:()=>calls.push(['reload'])},
  sessionStorage:{setItem:(k,v)=>stored[k]=v},
  window:{addEventListener:(name,fn)=>events[name]=fn}};
 vm.createContext(scope);
 const root=path.resolve(__dirname,'..');
 // Load the actual class and showcase extension without constructing the engine.
 const source=fs.readFileSync(path.join(root,'js/game.js'),'utf8');
 vm.runInContext(source,scope);
 vm.runInContext(fs.readFileSync(path.join(root,'js/showcase.js'),'utf8'),scope);
 const game=vm.runInContext('Object.create(Game.prototype)',scope);
 game.renderer={};scope.game=game;
 return {scope,game,calls,events,stored};
}

// "StoneAge in Explore civilizations shows a Stable, an Archery Range and an academy" (asp67, 29 December 2026).
test('the showcase places no building before its age, and none a people lacks',()=>{
 const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
 const scope={console,Math,addEventListener(){},location:{search:''},document:{}};scope.window=scope;vm.createContext(scope);
 vm.runInContext(read('js/civilizations.js')+'\n'+read('js/buildings.js')+'\nfunction Game(){}\n'+read('js/showcase.js')+'\nthis.Game=Game;this.CIV=CIVILIZATIONS;',scope,{filename:'showcase'});
 const can=scope.Game.showcaseBuildable, late=['stable','archery_range','academy','temple'];
 for(const civ of Object.keys(scope.CIV)){
  for(const type of ['house','town_center','barracks','tower','farm'])assert.ok(can(civ,type,'stone'),civ+' '+type);
  for(const type of late)assert.ok(!can(civ,type,'stone'),civ+' has a '+type+' in the Stone Age');
  assert.ok(!can(civ,'temple','neolithic'));assert.ok(can(civ,'temple','iron'));
  assert.equal(can(civ,'stable','iron'),civ!=='maya');
  assert.ok(can(civ,'archery_range','neolithic')&&can(civ,'academy','neolithic'),civ);
 }
});

test('switching civilization replaces the current showcase history entry',()=>{
 const {game,calls}=setup('http://localhost:8080/game/?full=1#view');
 game._showcaseCivilization='greek';game.loadShowcaseCivilization('egyptian');
 assert.equal(calls[0][0],'replace');
 const url=new URL(calls[0][1]);assert.equal(url.searchParams.get('civ'),'egyptian');
 assert.equal(url.searchParams.get('showcase'),'1');assert.equal(url.searchParams.get('full'),'1');assert.equal(url.hash,'#view');
});

test('Back leaves every civilization and reload cannot reopen the showcase',()=>{
 for(const civ of ['greek','egyptian','yamato','persian']){
  const {game,calls,stored}=setup(`http://localhost:8080/game/?showcase=1&civ=${civ}&full=1#view`);
  game._showcaseCivilization=civ;game.gameStarted=true;game.spectatorMode=false;
  game.confirmCancelGame();assert.equal(game.gameStarted,false);assert.equal(stored.altertum_return,'start');
  assert.equal(calls[0][0],'replace');assert.equal(calls[0][1],'http://localhost:8080/game/?full=1#view');
  const next=setup(calls[0][1]);let starts=0;next.game.startVisualShowcase=()=>starts++;
  next.events.load();assert.equal(starts,0,'clean destination stays in the menu');
 }
});

test('Main menu clears direct-link routing even after the demo ends',()=>{
 const {game,calls}=setup('http://localhost:8080/?showcase=1&civ=persian');
 game.reloadToMenu();assert.deepEqual(calls,[['replace','http://localhost:8080/']]);
});

test('ordinary campaigns and arenas retain their existing return destinations',()=>{
 for(const spectatorMode of [false,true]){
  const {game,calls,stored}=setup('http://localhost:8080/?full=1');
  game.spectatorMode=spectatorMode;game.confirmCancelGame();
  assert.deepEqual(calls,[['reload']]);assert.equal(stored.altertum_return,spectatorMode?'arena':'mode');
 }
});

test('showcase selectors preserve terrain and age in the URL and menu clears them',()=>{
 const {game,calls}=setup('http://localhost:5173/?showcase=1&civ=greek');
 game._showcaseCivilization='greek';game.loadShowcaseCivilization('yamato','winter','bronze');
 const url=new URL(calls[0][1]);assert.equal(url.searchParams.get('terrain'),'winter');assert.equal(url.searchParams.get('age'),'bronze');
 const next=setup(url.href);next.game.reloadToMenu();assert.equal(next.calls[0][1],'http://localhost:5173/');
});

test('previewing fire changes the view without damaging the building or changing lighting',()=>{
 const {game}=setup('http://localhost:5173/?showcase=1');
 const target={x:3,z:8,set(x,y,z){this.x=x;this.z=z;}};
 game.renderer={cameraTarget:target,_halfH:62,_yaw:0,_pitch:.6,_cameraMoveId:0,
   visualStyle:'classic',_clampTarget(){}};
 game.disableActionCam=()=>{};
 const b=Object.freeze({x:40,z:64,health:120,_fireBox:{ex:3,ey:5,ez:4}});
 game.previewShowcaseFire(b);
 assert.equal(game._showcaseFire,undefined);
 game._showcaseCivilization='roman';
 game.previewShowcaseFire(b);
 assert.equal(game._showcaseFire,b);
 assert.equal(target.x,40);
 game.previewShowcaseFire({...b,x:20});
 assert.equal(target.x,20);
 game.previewShowcaseFire(null);
 assert.equal(game._showcaseFire,null);
 assert.deepEqual([target.x,target.z,game.renderer._halfH],[3,8,62]);
 assert.equal(game.renderer.visualStyle,'classic');
 assert.equal(b.health,120);
});
