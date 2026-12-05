const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function setup(arrows=1){
 const scope={console:{log(){}},BUILDING_DEFS:{town_center:{},tower:{}},towerPower:()=>({attack:10,arrows}),setTimeout:()=>{},Math};vm.createContext(scope);
 const read=p=>fs.readFileSync(path.join(__dirname,'../js/',p),'utf8');
 vm.runInContext(read('simulation/rng.js'),scope);vm.runInContext(read('simulation/math.js'),scope);vm.runInContext(read('game.js'),scope);
 vm.runInContext(read('openai-ai.js'),scope);vm.runInContext(read('standing-orders.js'),scope);
 const Game=vm.runInContext('Game',scope),Manager=vm.runInContext('OpenAIAIManager',scope);
 const g=Object.create(Game.prototype);g.clock=Game.newClock();const m=Object.create(Manager.prototype),owner={id:'a',units:[],buildings:[]},enemy=[];
 let id=0;const unit=(type='warrior',x=0,z=0,speed=1)=>({id:'u'+(++id),handle:id,type,unitType:type==='priest'?'support':'infantry',owner:'a',x,z,speed,health:100,maxHealth:100,attack:type==='priest'?0:10,range:type==='priest'?3:1,_orderToken:1});
 Object.assign(g,{getAllUnits:()=>owner.units.concat(enemy),getAllBuildings:()=>[],clampSlot:(x,z)=>({x,z}),clampToMap:(x,z)=>({x,z}),
  renderer:{units:owner.units,updateUnitPosition(){},flashHit(){},spawnProjectile(){}},aiManager:{aiPlayers:[owner],isVisibleTo:(_,x,z)=>owner.units.some(u=>Math.hypot(u.x-x,u.z-z)<=30)},
  combatMultiplier:()=>1,recordBattleDamage(){},notifyCombat(){},destroyTarget:e=>e.health=0,resumeWorkerAfterCombat(){}});
 const issue=(mode='march',to={x:100,z:0},options={})=>g.setStandingOrder(m,owner,owner.units,to,{mode,formation:'line',...options});
 const step=(ms=150,combat=false)=>{for(let n=0;n<ms;n+=50){g._standingOrders.update(50);g.measureFormationLead();g.updateUnitMovement(50);if(combat)g.updateCombat(50);}};
 const rival=(x,z=0)=>{const e={...unit('warrior',x,z),owner:'b',health:10000};enemy.push(e);return e;};
 return {g,m,owner,unit,enemy,rival,issue,step};
}
test('player formations share slowest pace and retain priests; None clears shape and pace',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 h.g.findResourceNodeAtPosition=()=>null;h.g.hasPendingBuildings=()=>false;
 const foot=h.unit('warrior',0,0,1),priest=h.unit('priest',-2,0,2),horse=h.unit('horse',2,0,3);
 h.owner.units.push(foot,priest,horse);for(const u of h.owner.units)u.owner='player';
 h.g.renderer.selectedUnits=h.owner.units;
 for(const shape of ['line','wedge','block','screen']){
  h.g.moveUnits(100,0,shape);
  const group=foot._standingOrder;
  assert.equal(group.owner.id,'player');assert.equal(group.mode,'guard');assert.equal(group.shape,shape);assert.equal(group.units.length,3);
  for(const u of h.owner.units){assert.equal(u.marchSpeed,1);assert.ok(u.formationGroup);assert.ok(group.slots.has(u));}
 }
 h.g.moveUnits(80,20,'');for(const u of h.owner.units){assert.equal(u.marchSpeed,null);assert.equal(u.formationGroup,null);}
 assert.equal(h.g._standingOrders.groups.size,1);
});

test('player attack formations retain the target and only command captured living owned units',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 const foot=h.unit(),priest=h.unit('priest'),other=h.unit(),dead=h.unit();
 h.owner.units.push(foot,priest,other,dead);for(const u of h.owner.units)u.owner='player';dead.health=0;
 const foe=h.rival(15);h.g.renderer.selectedUnits=[other];
 h.g.attackTarget(foe,'block',[foot,priest,dead,foe]);
 assert.equal(foot._standingOrder.target,foe);assert.equal(foot._standingOrder.mode,'guard');assert.equal(foot._standingOrder.units.length,2);
 assert.equal(priest._standingOrder,foot._standingOrder);assert.equal(other._standingOrder,undefined);
 assert.equal(dead._standingOrder,undefined);assert.equal(foe._standingOrder,undefined);
 h.g.moveUnits(30,0,undefined,[]);assert.equal(foot._standingOrder.target,foe);
});

test('player group resource orders still gather instead of joining the marching formation',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 const worker=h.unit('worker'),soldier=h.unit();h.owner.units.push(worker,soldier);
 for(const u of h.owner.units)u.owner='player';h.g.renderer.selectedUnits=h.owner.units;
 const node={x:10,z:20,type:'wood',amount:100};h.g.findResourceNodeAtPosition=()=>node;
 h.g.moveUnits(10,20,'line');assert.equal(worker.task,'harvesting');assert.equal(worker.harvestTarget,node);
 assert.equal(worker._standingOrder,undefined);assert.equal(soldier._standingOrder.units.length,1);assert.equal(soldier._standingOrder.mode,'guard');
});

test('a single player soldier guards during movement and after arrival without a formation',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 h.g.fogOfWar={isPositionVisible:()=>true};h.g.findResourceNodeAtPosition=()=>null;
 const soldier=h.unit();soldier.owner='player';h.owner.units.push(soldier);h.g.renderer.selectedUnits=[soldier];
 h.g.moveUnits(80,0);const group=soldier._standingOrder;
 assert.equal(group.mode,'guard');assert.equal(group.shape,null);assert.equal(soldier.marchSpeed,null);
 const enemy=h.rival(10);h.step();assert.equal(soldier.attackTarget,enemy);
 enemy.health=0;h.step();assert.equal(soldier._standingOrder,group);
 Object.assign(soldier,group.slots.get(soldier));soldier.isMoving=false;h.step();assert.equal(group.atPost,true);
 const next=h.rival(88);h.step();assert.equal(soldier.attackTarget,next);assert.equal(group.to.x,80);
});

test('single-player targeted attacks guard the final target site and engage the next nearby enemy',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 h.g.fogOfWar={isPositionVisible:()=>true};
 const soldier=h.unit();soldier.owner='player';h.owner.units.push(soldier);h.g.renderer.selectedUnits=[soldier];
 const target=h.rival(10);h.g.attackTarget(target);const group=soldier._standingOrder;
 assert.equal(group.mode,'guard');assert.equal(group.target,target);h.step();assert.equal(soldier.attackTarget,target);
 target.x=20;target.health=0;h.step();assert.equal(group.target,null);assert.equal(group.to.x,20);
 assert.equal(group.mode,'guard');assert.equal(soldier._standingOrder,group);
 const next=h.rival(22);h.step();assert.equal(soldier.attackTarget,next);
});

test('right-click feedback distinguishes accepted work and attacks from movement, with forgiving resource clicks',()=>{
 const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
 const worker=h.unit('worker');worker.owner='player';h.owner.units.push(worker);h.g.renderer.selectedUnits=[worker];
 h.g.hasPendingBuildings=()=>false;const heard=[];h.g.sound={notify:k=>heard.push(k)};
 const node={type:'wood',x:0,z:0,amount:100},hidden={type:'food',x:2,z:0,amount:100};
 h.g.terrain={resources:[hidden,node]};h.g.fogOfWar={isPositionVisible:(x,z)=>x!==2};
 h.g.moveUnits(3,0);assert.equal(worker.harvestTarget,node);assert.equal(heard.pop(),'commandAction');
 h.g.moveUnits(8,0);assert.equal(worker.task,null);assert.equal(heard.pop(),'command');
 node.amount=0;h.g.moveUnits(1,0);assert.equal(worker.task,null);assert.equal(heard.pop(),'command');
 h.g.attackTarget(h.rival(10));assert.equal(heard.pop(),'commandAction');
});

test('scout ignores visible enemies and continues its destination',()=>{
 const h=setup();h.owner.units.push(h.unit());h.rival(5);h.issue('scout');h.step(2000,true);
 assert.ok(h.owner.units[0].x>0);assert.equal(h.owner.units[0].attackTarget,null);
});
test('guard remains active after arrival and excludes hidden enemies',()=>{
 const h=setup();const u=h.unit();h.owner.units.push(u);const g=h.issue('guard',{x:0,z:0});
 const hidden=h.rival(100);h.step();assert.equal(u.attackTarget,null);
 hidden.x=10;h.step();assert.equal(u.attackTarget,hidden);
 hidden.health=0;h.step();assert.equal(g.fighting,false);assert.ok(g.slots.has(u));
 const next=h.rival(8);h.step();assert.equal(u.attackTarget,next);
});
test('incidental pursuit stops at its leash and restores the original destination',()=>{
 const h=setup();const u=h.unit();h.owner.units.push(u);const e=h.rival(10);const g=h.issue();h.step();assert.equal(u.attackTarget,e);
 e.x=50;h.step();assert.equal(u.attackTarget,null);assert.equal(g.fighting,false);assert.equal(g.to.x,100);assert.ok(u.isMoving);
});
test('an unproductive chase is dropped without suppressing an explicit target attack',()=>{
 for(const explicit of [false,true]){
  const h=setup();const u=h.unit();h.owner.units.push(u);const e=h.rival(12);h.issue('march',{x:80,z:0},explicit?{target:e}:{});
  for(let i=0;i<40;i++)h.g._standingOrders.update(150);
  assert.equal(u.attackTarget===e,explicit);
 }
});
test('patrol waits for the priest before reversing and continues repeatedly',()=>{
 const h=setup();h.owner.units.push(h.unit(),h.unit('priest',-8,0,.6));const g=h.issue('patrol',{x:10,z:0});
 const fighter=h.owner.units[0],priest=h.owner.units[1];Object.assign(fighter,g.slots.get(fighter));h.g._standingOrders.update(150);assert.equal(g.to.x,10);
 Object.assign(priest,g.slots.get(priest));h.g._standingOrders.update(150);assert.notEqual(g.to.x,10);
 for(const u of h.owner.units)Object.assign(u,g.slots.get(u));h.g._standingOrders.update(150);assert.equal(g.to.x,10);
});
test('regrouping reuses the slowdown that lets the slow priest catch up',()=>{
 const h=setup();const fast=h.unit('warrior',8,0,2),priest=h.unit('priest',0,0,.6);h.owner.units.push(fast,priest);const g=h.issue();
 const e=h.rival(12);h.step();e.health=0;h.step();assert.equal(g.fighting,false);
 h.g.measureFormationLead();assert.equal(fast.marchSpeed,.6);assert.ok(h.g.moveSpeedOf(fast,50)<.6);assert.equal(h.g.moveSpeedOf(priest,50),.6);
});
test('partial reassignment rebuilds only survivors and preserves the new order',()=>{
 const h=setup();const a=h.unit(),b=h.unit('priest');h.owner.units.push(a,b);const old=h.issue('guard',{x:0,z:0});
 b._orderToken=2;const fresh=h.g.setStandingOrder(h.m,h.owner,[b],{x:80,z:30},{mode:'scout'});
 assert.equal(old.units.length,1);assert.equal(b._standingOrder,fresh);assert.equal(old.mode,'guard');
 h.step();assert.equal(b.targetX,80);assert.equal(b.targetZ,30);
 a.health=0;h.step();assert.equal(h.g._standingOrders.groups.has(old),false);
});
test('state reports assignments once with membership and patrol endpoints, without engagement chatter',()=>{
 const h=setup();h.owner.units.push(h.unit(),h.unit('priest'));h.issue('patrol',{x:20,z:0});
 const rows=h.g._standingOrders.summary(h.owner);assert.equal(rows.length,1);assert.equal(rows[0].unitIds.length,2);assert.equal(rows[0].mode,'patrol');assert.ok(rows[0].from);assert.equal(rows[0].engaging,undefined);
});

test('priests occupy ranged slots in every shape, including after regrouping',()=>{
 for(const shape of ['line','wedge','block','screen']){
  const h=setup(),priest=h.unit('priest');
  const archers=Array.from({length:4},()=>({...h.unit(),type:'archer',range:12}));
  const melee=Array.from({length:8},()=>h.unit());
  h.owner.units.push(priest,...archers,...melee);
  const check=()=>{
   const {slots}=h.m.formationSlots(h.owner.units,shape);
   assert.equal(slots.size,h.owner.units.length);
   assert.ok(slots.get(priest).f<=Math.min(...archers.map(u=>slots.get(u).f)),shape);
   assert.ok(slots.get(priest).f<Math.max(...melee.map(u=>slots.get(u).f)),shape);
  };
  check();const g=h.issue('guard',{x:10,z:0},{formation:shape});
  const e=h.rival(12);h.step();assert.equal(priest.attackTarget,null);
  e.health=0;h.step();assert.equal(g.fighting,false);
  assert.ok(g.slots.has(priest));assert.ok(priest.formationGroup);check();
 }
});

test('patrol completes multiple legs through the real movement and formation slowdown',()=>{
 const h=setup();h.owner.units.push(h.unit('warrior',0,0,2),h.unit('priest',-3,0,.6));
 const g=h.issue('patrol',{x:20,z:0});let turns=0,previous=g.to.x;
 for(let i=0;i<600;i++){h.step(150);if(g.to.x!==previous){turns++;previous=g.to.x;}}
 assert.ok(turns>=2,`only ${turns} patrol turns`);
});

test('military target preference ignores workers and priests',()=>{
 const h=setup();const u=h.unit();h.owner.units.push(u);
 const worker=h.rival(3);worker.type='worker';
 const priest=h.rival(4);priest.unitType='support';priest.attack=0;
 const warrior=h.rival(10);h.issue('guard',{x:0,z:0},{targets:'military'});h.step();
 assert.equal(u.attackTarget,warrior);
});

test('a fresh economic order is never overwritten by the previous army assignment',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);h.issue();
 u._orderToken++;u.task={type:'gather'};u.targetX=7;u.targetZ=8;h.step();
 assert.equal(u._standingOrder,null);assert.equal(u.targetX,7);assert.equal(u.targetZ,8);
 assert.equal(h.g._standingOrders.groups.size,0);
});

test('a visible named target updates the approach even when it moves only a little per scan',()=>{
 const h=setup();h.owner.units.push(h.unit());const e=h.rival(40);
 h.g.aiManager.isVisibleTo=()=>true;
 const g=h.issue('march',{x:40,z:0},{target:e});
 for(let i=0;i<10;i++){e.x++;h.g._standingOrders.update(150);}
 assert.ok(g.leg.x>40);assert.equal(g.to.x,50);
 e.health=0;h.g._standingOrders.update(150);
 assert.equal(h.g._standingOrders.summary(h.owner)[0].order,'attack_target');
});

test('siege attackers keep damaging buildings and wonders without a false stalled chase',()=>{
 for(const [isWonder,range] of [[false,1],[true,1],[false,12],[true,12]]){
  const h=setup(),u=h.unit();u.range=range;h.owner.units.push(u);
  const building={id:'building',owner:'b',type:isWonder?'monument':'town_center',isWonder,x:(range>1?range:1.5)+(isWonder?4.6:3.5)-.1,z:0,health:10000};
  h.g.getAllBuildings=()=>[building];h.issue('march',{x:20,z:0},{attack:true});
  for(let i=0;i<50;i++){
   h.g._standingOrders.update(150);h.g.updateCombat(150);
   assert.equal(u.attackTarget,building,`lost siege target at ${i*150}ms (wonder=${isWonder}, range=${range})`);
  }
  assert.ok(building.health<9950);
 }
});

test('a building under fire stays the target out of sight while it stands in reach (b1324)',()=>{
 // asp67's hard match, 5 Dec: crossbowmen 16.4 from a house, reach 17, sight 15. The house
 // was seen only while their priest stood nearer; it stepped back, the target was dropped
 // and blocked for 5 s, and one arrow flew every 15-20 s.
 const h=setup(),u=h.unit('crossbowman');Object.assign(u,{unitType:'ranged',range:13.5});h.owner.units.push(u);
 const house={id:'house',owner:'b',type:'town_center',x:16.4,z:0,health:10000};
 h.g.getAllBuildings=()=>[house];h.issue('march',{x:0,z:0},{attack:true});
 let seen=true;h.g.aiManager.isVisibleTo=()=>seen;
 h.g._standingOrders.update(150);assert.equal(u.attackTarget,house);
 seen=false;
 for(let i=0;i<70;i++){
  h.g._standingOrders.update(150);h.g.updateCombat(150);
  assert.equal(u.attackTarget,house,`dropped the house out of sight at ${i*150}ms`);
 }
 assert.equal(house.health,10000-10*10,'one arrow a second for 10.5 s');
 // Out of reach and out of sight it is let go, as before.
 u.x=-10;h.g._standingOrders.update(150);assert.equal(u.attackTarget,null);
});

test('one stalled pursuer does not make squadmates abandon their reachable target',()=>{
 const h=setup(),stuck=h.unit(),fighter=h.unit('warrior',11);h.owner.units.push(stuck,fighter);
 const e=h.rival(12);h.issue();
 for(let i=0;i<40;i++)h.g._standingOrders.update(150);
 assert.equal(stuck.attackTarget,null);assert.equal(fighter.attackTarget,e);
});

test('casualties and partial reassignment rebuild slots without resetting live fights',()=>{
 for(const reassign of [false,true]){
  const h=setup(),fighter=h.unit(),other=h.unit('warrior',2);h.owner.units.push(fighter,other);
  const target=h.rival(10);const g=h.issue();h.step();assert.equal(fighter.attackTarget,target);
  h.rival(fighter.x+.5); // now closer, but not a reason to abandon a living target
  if(reassign)other._orderToken++;else other.health=0;
  h.g._standingOrders.update(50);
  assert.equal(fighter.attackTarget,target);assert.equal(g.fighting,true);assert.equal(g.slots.size,1);
  h.g._standingOrders.update(150);assert.equal(fighter.attackTarget,target);
 }
});

test('an unformed army settles in distinct slots after combat instead of contesting one point',()=>{
 const h=setup();h.owner.units.push(...Array.from({length:10},(_,i)=>h.unit(i===9?'priest':'warrior',i*.1,0)));
 const e=h.rival(10),g=h.issue('march',{x:20,z:0},{formation:null});h.step();e.health=0;h.step(30000);
 assert.equal(g.fighting,false);
 const slots=[...g.slots.values()];
 for(let i=0;i<slots.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(slots[i].x-slots[j].x,slots[i].z-slots[j].z)>=1.8);
 assert.ok(h.owner.units.every(u=>!u.isMoving));
 // Let the renderer's friendly-separation rule act between simulation slices.
 for(let n=0;n<100;n++){
  for(let i=0;i<h.owner.units.length;i++)for(let j=0;j<i;j++){
   const a=h.owner.units[i],b=h.owner.units[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
   if(d<1.2&&d>.01){const push=(1.2-d)*.03; a.x-=dx/d*push;a.z-=dz/d*push;b.x+=dx/d*push;b.z+=dz/d*push;}
  }
  h.step();assert.ok(h.owner.units.every(u=>!u.isMoving));
 }
});

test('post-battle formation stays intact beside buildings and within map edges',()=>{
 for(const edge of [false,true]){
  const h=setup();h.owner.units.push(...Array.from({length:12},(_,i)=>h.unit(i===11?'priest':'warrior',i,0)));
  const building={type:'town_center',x:20,z:0,health:100};h.g.getAllBuildings=()=>[building];
  // Exercise the actual slot clamp with a building ring and a map boundary.
  delete h.g.clampSlot;
  if(edge)h.g.clampToMap=(x,z)=>({x:Math.min(20,x),z});
  const e=h.rival(10),g=h.issue('guard',{x:20,z:0});h.step();e.health=0;h.step(30000);
  assert.equal(g.fighting,false);assert.ok(h.owner.units.every(u=>!u.isMoving));
  const slots=[...g.slots.values()];
  for(const s of slots){assert.ok(Math.hypot(s.x-20,s.z)>=5);if(edge)assert.ok(s.x<=20);}
  for(let i=0;i<slots.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(slots[i].x-slots[j].x,slots[i].z-slots[j].z)>=1.8);
  assert.ok(h.owner.units.every(u=>u.formationGroup===h.owner.units[0].formationGroup));
 }
});

test('a pursuit continues beyond the acquisition boundary and tolerates brief outer-boundary crossings',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);h.g.aiManager.isVisibleTo=()=>true;
 const e=h.rival(30);h.issue();h.g._standingOrders.update(150);assert.equal(u.attackTarget,e);
 for(const x of [49,55,63,65,63,65,63]){e.x=x;h.g._standingOrders.update(150);assert.equal(u.attackTarget,e);}
 e.x=70;for(let i=0;i<8;i++)h.g._standingOrders.update(150);
 assert.equal(u.attackTarget,null);
});

test('a failed chase does not restart on a timer without a better opportunity',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);const e=h.rival(20);h.issue();
 for(let i=0;i<150;i++)h.g._standingOrders.update(150);
 assert.equal(u.attackTarget,null);
 e.x=12;h.g._standingOrders.update(150);assert.equal(u.attackTarget,e);
});

test('closing after a detour counts as progress without beating the old closest distance',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);h.g.aiManager.isVisibleTo=()=>true;
 const e=h.rival(8);h.issue();h.g._standingOrders.update(150);
 e.x=30;
 for(let i=0;i<50;i++){if(i%5===0)e.x-=1;h.g._standingOrders.update(150);assert.equal(u.attackTarget,e);}
});

test('boundary grace does not grant attacks or tracking through lost vision',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);const e=h.rival(15);h.issue();h.g._standingOrders.update(150);
 h.g.aiManager.isVisibleTo=()=>false;h.g._standingOrders.update(150);assert.equal(u.attackTarget,null);
});

test('a tower hitting even a priest instantly redirects every formation fighter in its range until destroyed',()=>{
 const h=setup(),a=h.unit(),b=h.unit('archer',2),priest=h.unit('priest');b.range=12;
 // A tower's real firing range (BUILDING_DEFS.tower.range): both fighters stand inside it.
 h.owner.units.push(a,b,priest);const original=h.rival(8),tower=Object.assign(h.rival(15),{type:'tower',range:18});
 const g=h.issue('march',{x:80,z:0},{target:original});h.step();
 h.g.noteRetaliation(priest,tower);
 assert.equal(a.attackTarget,tower);assert.equal(b.attackTarget,tower);assert.equal(priest.attackTarget,null);
 for(let i=0;i<60;i++)h.g._standingOrders.update(150);
 assert.equal(a.attackTarget,tower);assert.equal(b.attackTarget,tower);assert.equal(g.target,original);
 tower.health=0;h.g._standingOrders.update(150);assert.equal(a.attackTarget,original);
});

test('alternating tower volleys queue focus targets without ping-pong or stealing reassigned units',()=>{
 const h=setup(),a=h.unit(),b=h.unit('warrior',2);h.owner.units.push(a,b);
 const first=Object.assign(h.rival(12),{type:'tower',range:18}),second=Object.assign(h.rival(14),{type:'tower',range:18});
 h.issue('guard',{x:0,z:0});h.g.noteRetaliation(a,first);h.g.noteRetaliation(b,second);
 assert.equal(a.attackTarget,first);assert.equal(b.attackTarget,first);
 b._orderToken++;const other=h.g.setStandingOrder(h.m,h.owner,[b],{x:60,z:0},{mode:'scout'});
 first.health=0;h.g._standingOrders.update(150);assert.equal(a.attackTarget,second);assert.equal(b.attackTarget,null);assert.equal(b._standingOrder,other);
 second.health=0;h.g._standingOrders.update(150);assert.equal(a._standingOrder.fighting,false);assert.equal(a._standingOrder.mode,'guard');
});

test('scout orders defend against tower fire, then resume scouting',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);const tower=Object.assign(h.rival(10),{type:'tower',range:18});
 h.issue('scout');h.g.noteRetaliation(u,tower);h.step();assert.equal(u.attackTarget,tower);tower.health=0;h.step();assert.equal(u.attackTarget,null);assert.equal(u._standingOrder.mode,'scout');
});

test('a tower plays one bow release per volley, not per projectile or idle timer',()=>{
 const h=setup(2);h.owner.units.push(h.unit('warrior',1),h.unit('warrior',2));
 const tower={type:'tower',owner:'b',x:0,z:0,health:1000,range:6};h.g.getAllBuildings=()=>[tower];
 const sounds=[],shots=[];h.g.sound={projectile:(from,kind)=>sounds.push([from,kind])};
 h.g.renderer.spawnProjectile=(...args)=>shots.push(args);h.g.noteRetaliation=()=>{};
 h.g.updateTowerAttack(1499);assert.equal(sounds.length,0);
 h.g.updateTowerAttack(1);assert.equal(sounds.length,1);assert.equal(shots.length,2);
 assert.equal(sounds[0][0],tower);assert.equal(sounds[0][1],'arrow');
 h.g.updateTowerAttack(1500);assert.equal(sounds.length,2);assert.equal(shots.length,4);
 h.owner.units.forEach(u=>u.x=100);h.g.updateTowerAttack(1500);assert.equal(sounds.length,2);
 tower.underConstruction=true;h.owner.units.forEach(u=>u.x=1);h.g.updateTowerAttack(1500);assert.equal(sounds.length,2);
});

test('an actual tower volley immediately redirects the formation before the next order scan (b1103: the whole group)',()=>{
 const h=setup(),a=h.unit(),b=h.unit('warrior',2),priest=h.unit('priest',4);
 h.owner.units.push(a,b,priest);
 const tower={id:'tower',type:'tower',owner:'b',x:8,z:0,health:1000,range:6};h.g.getAllBuildings=()=>[tower];
 h.issue('march',{x:50,z:0});h.g.updateTowerAttack(1500);
 assert.equal(priest.health,90);assert.equal(a.attackTarget,tower);assert.equal(b.attackTarget,tower);assert.equal(priest.attackTarget,null);
});

test('mobile retaliation overrides a siege, gives way to towers, and resumes the saved siege',()=>{
 const h=setup(),u=h.unit(),other=h.unit('warrior',1);h.owner.units.push(u,other);
 const original=Object.assign(h.rival(20),{type:'town_center'}),raider=h.rival(10),tower=Object.assign(h.rival(15),{type:'tower',range:18});
 // Both soldiers stand inside the tower's firing range (18), so the tower is theirs (b1085).
 const g=h.issue('march',{x:20,z:0},{target:original});h.g.noteRetaliation(u,raider);
 assert.equal(other.attackTarget,raider);h.g.noteRetaliation(u,tower);assert.equal(other.attackTarget,tower);
 h.g.noteRetaliation(other,raider);assert.equal(u.attackTarget,tower);
 tower.health=0;h.g._standingOrders.update(150);assert.equal(u.attackTarget,raider);
 raider.health=0;h.g._standingOrders.update(150);assert.equal(u.attackTarget,original);assert.equal(g.target,original);
});

test('a hit makes each member choose: inside the tower range the tower, outside it a mobile attacker, then the tower again (b1085)',()=>{
 // The head of a column stands in a tower's range; its tail, 45 off, is shot by a raider.
 // The tail used to be bound to the tower with the head and walked on into it unanswered.
 const h=setup(),head=h.unit('warrior',0),tail=h.unit('warrior',-30);h.owner.units.push(head,tail);
 const tower=Object.assign(h.rival(15),{type:'tower',range:18}),raider=h.rival(-36);
 const g=h.issue('march',{x:15,z:0},{target:tower});
 h.g.noteRetaliation(head,tower);
 assert.equal(head.attackTarget,tower);assert.equal(tail.attackTarget,tower,'nobody shoots the tail yet: it joins the group target');
 h.g.noteRetaliation(tail,raider);
 assert.equal(head.attackTarget,tower,'inside the firing range it stays on the tower');
 assert.equal(tail.attackTarget,raider,'outside it, it answers the raider');
 h.g._standingOrders.update(150);
 assert.equal(head.attackTarget,tower);assert.equal(tail.attackTarget,raider,'and the scan keeps both answers');
 raider.health=0;h.g._standingOrders.update(150);
 assert.equal(tail.attackTarget,tower,'with the raider gone it rejoins the tower');assert.equal(g.target,tower);
});

// asp67, 17 Oct 2026 (b1103): "If a group gets attacked by a tower, the whole group
// retaliates." b1101 left the members outside the tower's range to their order, and a big
// army stood at the tower's edge, halted by the fight, while the few in range fought it
// alone and the rest were drawn in one volley at a time.
test('a tower that shot the group is fought by the whole group, also by members outside its range (b1103)',()=>{
 const h=setup(),near=h.unit('warrior',45,10),passer=h.unit('warrior',30,0);h.owner.units.push(near,passer);
 // A real tower is a building, not one of the enemy units a march would answer anyway.
 const tower={id:'tower',type:'tower',owner:'b',x:50,z:25,health:1000,maxHealth:1000,range:18};h.g.getAllBuildings=()=>[tower];
 h.issue('march',{x:120,z:0});
 h.g.noteRetaliation(near,tower);
 assert.equal(near.attackTarget,tower,'the member in its range answers it');
 assert.equal(passer.attackTarget,tower,'and the one 32 off joins it');
 near.health=0;   // killed at the tower
 h.step(6000);    // longer than a tower is remembered without volleys
 assert.equal(passer.attackTarget,tower,'the fight goes on while a member is on its way to it');
});

// The fight is over once nobody fights the tower any more: no volleys, nobody in its range
// and nobody on the way to it. Then it is no longer the group's threat (b1101, b1103).
test('a tower nobody fights any more leaves the group\'s threats (b1101, b1103)',()=>{
 const h=setup(),near=h.unit('warrior',45,10),far=h.unit('warrior',-60,0);h.owner.units.push(near,far);
 // A real tower is a building, not one of the enemy units a march would answer anyway.
 const tower={id:'tower',type:'tower',owner:'b',x:50,z:25,health:1000,maxHealth:1000,range:18};h.g.getAllBuildings=()=>[tower];
 const g=h.issue('march',{x:-200,z:0});
 h.g.noteRetaliation(near,tower);
 assert.notEqual(far.attackTarget,tower,'beyond chase reach (114 off) it is not pulled across the map');
 near.health=0;
 h.step(6000);
 assert.ok(!(g.threats||[]).includes(tower),'the tower has left the threats');
 assert.notEqual(far.attackTarget,tower);
});

test('an uncatchable retaliatory threat is abandoned and the scout assignment resumes',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);const raider=h.rival(20);
 const g=h.issue('scout',{x:80,z:0});h.g.noteRetaliation(u,raider);
 for(let i=0;i<50;i++)h.g._standingOrders.update(150);
 assert.equal(u.attackTarget,null);assert.equal(g.threats.length,0);assert.equal(g.fighting,false);
 assert.equal(g.to.x,80);assert.ok(u.isMoving);
 h.g.noteRetaliation(u,raider);assert.equal(u.attackTarget,null); // another hit cannot restart the same stalled chase
 raider.x=u.x+1;h.g.noteRetaliation(u,raider);assert.equal(u.attackTarget,raider); // immediate defense when reachable
});

test('formation priest does not alternate between its hold and a distant patient',()=>{
 const h=setup(),p=h.unit('priest'),w=h.unit('warrior',10);w.health=50;
 h.owner.units.push(p,w);h.g.getOwner=()=>h.owner;h.g.recordBattleHealing=()=>{};
 h.issue('guard',{x:0,z:0});p.isMoving=false;p.targetX=0;p.targetZ=0;
 h.g.updateHealing(50);assert.equal(p.isMoving,false);assert.equal(p.targetX,0);
 w.x=2;h.g.updateHealing(50);assert.ok(w.health>50,'still heals within reach');
 p._standingOrder=null;w.x=20;h.g.updateHealing(50);assert.equal(p.isMoving,true,'unassigned priests still approach patients');
});

test('combat hold releases old marching guidance and reserves separate places',()=>{
 const h=setup(),p=h.unit('priest'),w=h.unit();h.owner.units.push(p,w);
 const group=h.issue();h.rival(10);h.step();
 assert.equal(group.fighting,true);assert.equal(p.formationAxis,null);assert.equal(p.formationGroup,null);
 const hold=group.holdSlots.get(p);h.step();assert.equal(group.holdSlots.get(p),hold);
 assert.ok(Math.hypot(hold.x-group.holdSlots.get(w).x,hold.z-group.holdSlots.get(w).z)>1.8);
});

test('fast riders cannot overshoot a nearby resting slot or melee target',()=>{
 const h=setup(),u=h.unit('cavalry',0,0,20);h.owner.units.push(u);
 Object.assign(u,{isMoving:true,targetX:.7,targetZ:0});h.g.updateUnitMovement(100);
 assert.equal(u.x,.7);h.g.updateUnitMovement(100);assert.equal(u.isMoving,false);
 const e=h.rival(2.7);Object.assign(u,{isAttacking:true,attackTarget:e});h.g.updateCombat(100);
 assert.ok(u.x>=1.2&&u.x<=1.5);assert.equal(u.attackTarget,e);
});

test('named building assault continues through nearby buildings and units, then regroups',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);
 const building=x=>({owner:'b',type:'town_center',x,z:0,health:100,maxHealth:100});
 const first=building(5),second=building(12),hidden=building(100);
 h.g.getAllBuildings=()=>[first,second,hidden];
 const group=h.issue('march',{x:5,z:0},{target:first});h.step();assert.equal(u.attackTarget,first);
 first.health=0;h.step();assert.equal(u.attackTarget,second);assert.equal(group.order,'attack_target');
 const worker=h.rival(15);worker.type='worker';second.health=0;h.step();assert.equal(u.attackTarget,worker);
 worker.health=0;h.step();assert.equal(u.attackTarget,null);assert.equal(group.fighting,false);
 assert.ok(u.formationGroup,'rebuilds formation when local targets are exhausted');
});

test('player Guard attacks destroy successive buildings without new orders, then hold and regroup',()=>{
 for(const shape of [undefined,'','line','wedge','block','screen']){
  const h=setup();h.owner.id='player';h.g.player=h.owner;h.g.openAIAIManager=h.m;h.m._orderSeq=0;
  h.g.fogOfWar={isPositionVisible:(x,z)=>z!==100};
  const soldiers=[h.unit('warrior',0,0,3)];
  if(shape!==undefined)soldiers.push(h.unit('warrior',0,2,3),h.unit('priest',-2,0,4));
  soldiers.forEach(u=>{u.owner='player';h.owner.units.push(u);});h.g.renderer.selectedUnits=soldiers;
  const building=(x,z=0)=>({owner:'b',type:'town_center',x,z,health:20,maxHealth:20});
  const first=building(5),second=building(15),third=building(25),distant=building(160),hidden=building(5,100);
  h.g.getAllBuildings=()=>[first,second,third,distant,hidden];
  const destroyed=[];h.g.destroyTarget=e=>{e.health=0;destroyed.push(e);};
  h.g.attackTarget(first,shape);const group=soldiers[0]._standingOrder;
  for(let i=0;i<600&&third.health>0;i++)h.step(100,true);
  assert.deepEqual(destroyed,[first,second,third],String(shape));
  assert.equal(group.mode,'guard');assert.equal(group.attack,true);assert.equal(group.order,'attack_target');
  h.step(30000,true);
  assert.equal(group.fighting,false);assert.equal(group.settled,true);assert.equal(group.atPost,true);
  assert.equal(distant.health,20);assert.equal(hidden.health,20);
  for(const u of soldiers){assert.equal(u._standingOrder,group);assert.equal(u.attackTarget,null);}
  if(shape)assert.ok(soldiers.every(u=>u.formationGroup),'formation returns after clearing the site');
 }
});

test('completing a distant named objective anchors continuation at the arrived army',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);
 h.g.aiManager.isVisibleTo=()=>true;
 const first={owner:'b',type:'town_center',x:30,z:0,health:100};
 const next={...first,x:160},far={...first,x:240};h.g.getAllBuildings=()=>[first,next,far];
 const group=h.issue('march',{x:150,z:0},{target:first});h.step();assert.equal(u.attackTarget,first);
 u.x=145;first.x=150;first.health=0;h.step();assert.equal(u.attackTarget,next);assert.equal(group.anchor.x,145);
 next.health=0;h.step();assert.equal(u.attackTarget,null,'does not turn continuation into a map-wide hunt');
});

test('ordinary movement does not become an unsolicited building assault',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);
 h.g.getAllBuildings=()=>[{owner:'b',type:'town_center',x:5,z:0,health:100}];
 h.issue();h.step();assert.equal(u.attackTarget,null);
});

test('formation priest reaches wounded comrades thirty units ahead and channels without reversing',()=>{
 const h=setup(),p=h.unit('priest',0,0,2),w=h.unit('warrior',30);w.health=20;
 h.owner.units.push(p,w);h.g.getOwner=()=>h.owner;h.g.recordBattleHealing=()=>{};h.g.renderer.spawnDust=()=>{};
 const group=h.issue();h.rival(31);let previous=0;
 for(let i=0;i<120;i++){
  h.step(50);h.g.updateHealing(50);
  assert.ok(p.x>=previous-.001,'priest must not return toward original hold');previous=p.x;
 }
 assert.ok(Math.hypot(p.x-w.x,p.z-w.z)<=h.g.healingRange());assert.ok(w.health>20);assert.equal(p.attackTarget,null);
 assert.equal(group.fighting,true);
});

test('formation support keeps its patient and picks a legal nearby healing position',()=>{
 const h=setup(),p=h.unit('priest'),a=h.unit('warrior',30),b=h.unit('warrior',32);
 a.health=b.health=50;h.owner.units.push(p,a,b);const g=h.issue();g.anchor={x:0,z:0};
 h.g.clampSlot=(x,z)=>x<30?{x:35,z}:({x,z});
 const position=h.g._standingOrders.supportPosition(g,p,g.units,{x:0,z:0});
 assert.ok(position.x>=30);assert.ok(Math.hypot(position.x-a.x,position.z-a.z)<h.g.healingRange());
 b.x=5;h.g._standingOrders.supportPosition(g,p,g.units,{x:0,z:0});assert.equal(p._formationPatient,a);
 a.health=100;h.g._standingOrders.supportPosition(g,p,g.units,{x:0,z:0});assert.equal(p._formationPatient,b);
});

test('healthy priests follow advancing ranged ranks and regroup only with the army',()=>{
 const h=setup(),p=h.unit('priest'),a=h.unit('archer',10);a.range=12;
 h.owner.units.push(p,a);const e=h.rival(20);h.g.aiManager.isVisibleTo=()=>true;
 const group=h.issue('march',{x:100,z:0},{target:e});h.step();
 const originalHold=group.holdSlots.get(p).x;
 a.x=60;e.x=70;h.step();assert.ok(p.targetX>50);assert.ok(p.targetX<60);
 assert.equal(p.formationGroup,null);assert.equal(p.attackTarget,null);
 a.health=50;h.step();assert.equal(p._formationPatient,a);
 a.health=100;h.step();assert.ok(p.targetX>50,'finishing healing must not send priest back');
 assert.notEqual(p.targetX,originalHold);
 e.health=0;h.step();assert.equal(group.fighting,false);assert.ok(p.formationGroup);
 assert.equal(p.targetX,group.slots.get(p).x);
});

test('settled block priest completes an out-of-range heal before returning to its rear slot',()=>{
 const h=setup(),p=h.unit('priest',0,0,2);
 const soldiers=Array.from({length:40},()=>h.unit());h.owner.units.push(...soldiers,p);
 h.g.getOwner=()=>h.owner;h.g.recordBattleHealing=()=>{};h.g.renderer.spawnDust=()=>{};
 const g=h.issue('guard',{x:40,z:0},{formation:'block'});
 for(const u of g.units){Object.assign(u,g.slots.get(u));u.isMoving=false;}
 const patient=soldiers.sort((a,b)=>Math.hypot(b.x-p.x,b.z-p.z)-Math.hypot(a.x-p.x,a.z-p.z))[0];
 assert.ok(Math.hypot(patient.x-p.x,patient.z-p.z)>h.g.healingRange());patient.health=80;
 let distance=Math.hypot(patient.x-p.x,patient.z-p.z),healed=false;
 for(let i=0;i<600;i++){
  h.step(50);h.g.updateHealing(50);
  const next=Math.hypot(patient.x-p.x,patient.z-p.z);
  if(!healed&&patient.health<100)assert.ok(next<=distance+.001,'must not return to slot before healing finishes');
  distance=next;if(patient.health===100)healed=true;
 }
 assert.equal(healed,true);const slot=g.slots.get(p);
 assert.ok(Math.hypot(p.x-slot.x,p.z-slot.z)<.5);assert.equal(g.fighting,false);
});

test('a stopped formation priest heals nearby friendlies outside its order while another rank is late',()=>{
 const h=setup(),p=h.unit('priest',0,0,2),late=h.unit('warrior',-30,0,.1);
 h.owner.units.push(p,late);
 h.g.getOwner=()=>h.owner;h.g.recordBattleHealing=()=>{};h.g.renderer.spawnDust=()=>{};
 const group=h.issue('guard',{x:0,z:0});
 Object.assign(p,group.slots.get(p));p.isMoving=false;
 const patient=h.unit('warrior',p.x+10,p.z);patient.health=80;h.owner.units.push(patient);
 const enemy=h.rival(p.x+2,p.z);enemy.health=20;h.g.aiManager.isVisibleTo=()=>false;
 let healed=false;
 for(let i=0;i<400;i++){h.step(50);h.g.updateHealing(50);if(patient.health===100)healed=true;}
 assert.equal(healed,true);assert.equal(enemy.health,20);
 assert.equal(group.settled,false,'healing must not wait for the distant rank');
 assert.equal(p._healingFormation,null);
 assert.equal(p.targetX,group.slots.get(p).x);assert.equal(p.targetZ,group.slots.get(p).z);
 assert.equal(p.marchSpeed,late.marchSpeed,'return respects the slow rank instead of racing to the destination');
 assert.ok(p.formationGroup,'restores formation guidance after the trip');
});

test('formation healing interrupts marching but does not chase distant unrelated patients',()=>{
 const h=setup(),p=h.unit('priest'),w=h.unit('warrior',2);h.owner.units.push(p,w);
 const group=h.issue('scout',{x:100,z:0});const patient=h.unit('warrior',10);patient.health=50;h.owner.units.push(patient);
 h.step(500);assert.equal(p._formationPatient,patient);assert.notEqual(p.targetX,group.slots.get(p).x);
 patient.x=200;const fallback={x:0,z:0};
 assert.equal(h.g._standingOrders.supportPosition(group,p,group.units,fallback),fallback);
});

test('every nearby formation priest approaches and contributes healing while the body slows',()=>{
 const h=setup(),p=h.unit('priest',0,0,2),q=h.unit('priest',-8,0,2),w=h.unit('warrior',1,0,3);
 h.owner.units.push(p,q,w);const group=h.issue('march',{x:100,z:0});
 const patient=h.unit('warrior',12);patient.health=10;h.owner.units.push(patient);
 const credit=new Map();h.g.getOwner=()=>h.owner;h.g.renderer.spawnDust=()=>{};
 h.g.recordBattleHealing=(u,hp)=>credit.set(u,(credit.get(u)||0)+hp);
 h.step(150);assert.equal(p._formationPatient,patient);assert.equal(q._formationPatient,patient);
 assert.ok(h.g.moveSpeedOf(w,50)<w.marchSpeed,'body slows for healing priests');
 for(let i=0;i<800;i++){h.step(50);h.g.updateHealing(50);}
 assert.ok(credit.get(p)>0);assert.ok(credit.get(q)>0);assert.equal(patient.health,100);
 assert.equal(p._healingFormation,null);assert.equal(q._healingFormation,null);
 assert.equal(p._standingOrder,group);assert.ok(p.formationGroup);assert.ok(q.formationGroup);
});

test('retaliation immediately closes toward the attacker instead of the old formation destination',()=>{
 const h=setup(),a=h.unit('warrior'),b=h.unit('warrior',-3);h.owner.units.push(a,b);
 h.issue('scout',{x:-100,z:0});const enemy=h.rival(8);
 h.g.noteRetaliation(a,enemy);const before=b.x;h.step(50,true);
 assert.equal(b.attackTarget,enemy);assert.ok(b.x>before);assert.equal(b.formationOffset,null);
});

test('a priest finishing a heal rejoins marching pace before the distant destination',()=>{
 const h=setup(),p=h.unit('priest',0,0,3),w=h.unit('warrior',0,0,1);
 h.owner.units.push(w,p);const group=h.issue('march',{x:300,z:0});
 const patient=h.unit('warrior',5);patient.health=50;h.owner.units.push(patient);
 h.step(150);assert.ok(p._healingFormation);assert.equal(p.marchSpeed,null);
 patient.health=100;h.g._standingOrders.update(150);
 assert.equal(p._healingFormation,null);assert.ok(p.formationAxis);assert.equal(p.formationGroup,w.formationGroup);
 assert.equal(p.marchSpeed,w.marchSpeed);assert.ok(p.x<20,'restored well before the destination');
 // Place both in their moving ranks, still hundreds of units from arrival.
 for(const u of [p,w]){const slot=group.slots.get(u);u.x=slot.x-250;u.z=slot.z;u.isMoving=true;}
 h.g.measureFormationLead();assert.equal(h.g.moveSpeedOf(p,50),h.g.moveSpeedOf(w,50));
 const relative=p.x-w.x;h.step(10000);
 assert.ok(Math.abs((p.x-w.x)-relative)<.1,'faster priest must not pull ahead again');
});

test('live combat facing ignores an outward separation nudge but marching follows actual travel',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/engine/gamerenderer.js'),'utf8');
 const fragment=source.slice(source.indexOf('const facingTarget='),source.indexOf('let d = want - dir;',source.indexOf('const facingTarget=')));
 const facing=new Function('u','prev',fragment+'return want; }} return null;');
 const u={x:0,z:0,isMoving:true,isAttacking:true,attackTarget:{x:10,z:0,health:100}};
 assert.equal(facing(u,{x:1,z:0}),Math.PI/2);
 u.isAttacking=false;assert.equal(facing(u,{x:1,z:0}),-Math.PI/2);
});

test('repeated hits on an ally do not restart a defenders failed chase',()=>{
 const h=setup(),u=h.unit(),ally=h.unit('priest',20);h.owner.units.push(u,ally);
 h.g.aiManager.isVisibleTo=()=>true;const attacker=h.rival(22);const group=h.issue('scout');
 h.g.noteRetaliation(ally,attacker);h.g._standingOrders.update(150);
 attacker.x=130;h.g._standingOrders.update(150);assert.equal(u.attackTarget,null);
 for(let i=0;i<40;i++){
  h.g.noteRetaliation(ally,attacker);assert.equal(u.attackTarget,null,'incoming hits must not rearm the same failed chase');
  h.g._standingOrders.update(150);
 }
 assert.equal(group.fighting,false);
 attacker.x=u.x+1;h.g.noteRetaliation(ally,attacker);h.g._standingOrders.update(150);
 assert.equal(u.attackTarget,attacker,'a genuinely reachable threat can be engaged again');
});

test('reachable retaliation is not recalled by a distant old battle anchor',()=>{
 const h=setup(),u=h.unit(),ally=h.unit('priest');h.owner.units.push(u,ally);h.g.aiManager.isVisibleTo=()=>true;
 const attacker=h.rival(1);const group=h.issue();h.g.noteRetaliation(ally,attacker);
 group.anchor={x:-150,z:0};
 for(let i=0;i<20;i++){h.g._standingOrders.update(150);assert.equal(u.attackTarget,attacker);}
 attacker.x=120;h.g._standingOrders.update(150);assert.equal(u.attackTarget,null,'leash applies again when pursuit is necessary');
});

test('far wing joins the same siege as nearby ranks instead of waiting for the building to fall',()=>{
 for(const named of [true,false]){
  const h=setup(),near=h.unit('warrior',20),far=h.unit('warrior',-30);h.owner.units.push(near,far);
  h.g.aiManager.isVisibleTo=()=>true;
  const house={owner:'b',type:'town_center',x:25,z:0,health:1000};h.g.getAllBuildings=()=>[house];
  h.issue('march',{x:25,z:0},named?{target:house}:{attack:true});h.step();
  assert.equal(near.attackTarget,house);assert.equal(far.attackTarget,house);
  const before=far.x;h.step(1000,true);assert.ok(far.x>before);assert.ok(house.health>0);
 }
});

test('a distant explicit target preserves the approach formation until engagement begins',()=>{
 const h=setup(),a=h.unit(),b=h.unit('warrior',-10);h.owner.units.push(a,b);
 h.g.aiManager.isVisibleTo=()=>true;const house={owner:'b',type:'town_center',x:200,z:0,health:1000};
 h.g.getAllBuildings=()=>[house];h.issue('march',{x:200,z:0},{target:house});h.step();
 assert.equal(a.attackTarget,null);assert.equal(b.attackTarget,null);assert.ok(a.formationGroup);assert.ok(b.isMoving);
 a.x=170;h.step();assert.equal(a.attackTarget,house);assert.equal(b.attackTarget,house);
});

test('attack clocks advance under repeated outward separation nudges for melee and archers',()=>{
 for(const range of [1,12]){
  const h=setup(),u=h.unit();u.range=range;h.owner.units.push(u);
  const reach=range===1?1.5:range;const enemy=h.rival(reach+.01);h.issue('scout');h.g.noteRetaliation(u,enemy);
  for(let i=0;i<80;i++){
   h.g._standingOrders.update(50);h.g.updateCombat(50);
   u.x-=.03; // renderer separates crowded friendlies after each simulation frame
  }
  assert.ok(enemy.health<=9970,'must keep landing blows despite crowd nudges');
  assert.equal(u.attackTarget,enemy);
 }
});

test('sub-pixel range errors cannot freeze the attack timer on the spot',()=>{
 for(const range of [1,12]){
  const h=setup(),u=h.unit('warrior',100);u.range=range;h.owner.units.push(u);
  const reach=range===1?1.5:range,e=h.rival(100+reach+1e-12);
  Object.assign(u,{attackTarget:e,isAttacking:true});
  for(let i=0;i<40;i++)h.g.updateCombat(50);
  assert.equal(e.health,9980);assert.equal(u.isMoving,false);
 }
});

// An order on a Wonder outranks everything but retaliation (29 Sep 2026: armies sent at a
// Wonder ground through every villager and house on the way). The control run with an
// ordinary building as the target shows the same route DOES draw the army off.
function wonderRoute(isWonder){
 const h=setup(),u=h.unit('warrior',0,0,2);h.owner.units.push(u);
 const house={owner:'b',type:'town_center',x:22,z:4,health:100,maxHealth:100};
 const villager=Object.assign(h.rival(30,-3),{type:'worker',attack:0});
 const target={id:'monument',owner:'b',type:isWonder?'monument':'town_center',isWonder,x:70,z:0,health:5000,maxHealth:5000};
 h.g.getAllBuildings=()=>[house,target];
 const group=h.issue('march',{x:70,z:0},{target});
 return {h,u,house,villager,target,group};
}
test('an army ordered at a Wonder passes villagers and houses on the way and strikes the Wonder',()=>{
 const c=wonderRoute(false);
 for(let i=0;i<300&&c.target.health===5000;i++)c.h.step(100,true);
 assert.ok(c.house.health<100||c.villager.health<10000,'control: an ordinary assault is drawn off by what it passes');
 const w=wonderRoute(true);
 for(let i=0;i<400&&w.target.health===5000;i++){w.h.step(100,true);
  assert.ok(w.u.attackTarget==null||w.u.attackTarget===w.target,'only the Wonder is a target, at '+i*100+'ms');}
 assert.ok(w.target.health<5000,'the Wonder was reached and struck');
 assert.equal(w.house.health,100,'the house was left alone');assert.equal(w.villager.health,10000,'the villager was left alone');
});
test('on a Wonder run the army still answers an attacker, then returns to the Wonder; once it falls the assault goes on',()=>{
 const w=wonderRoute(true);w.h.step(300,true);
 const raider=w.h.rival(8,2);w.h.g.noteRetaliation(w.u,raider);
 assert.equal(w.u.attackTarget,raider,'retaliation still comes first');
 raider.health=0;w.h.step(150);
 assert.equal(w.u.attackTarget,null,'not the house or the villager after the raider');
 for(let i=0;i<400&&w.target.health===5000;i++)w.h.step(100,true);
 assert.ok(w.target.health<5000,'back on the Wonder');assert.equal(w.house.health,100);
 w.target.health=0;w.house.x=w.u.x+3;w.house.z=w.u.z;w.h.step(150);
 assert.equal(w.u.attackTarget,w.house,'with the Wonder down, the ordinary assault resumes nearby');
});

// Retaliation on the Platform (29 Sep 2026, a live match replayed): towers reach 18 and a
// soldier sees 15, and groups can be spread across the map. Four ways an army ignored or
// yo-yoed with what was shooting it.
test('a tower firing from beyond sight is answered, and stays the focus after it stops firing',()=>{
 const h=setup(),a=h.unit(),b=h.unit('warrior',-2);h.owner.units.push(a,b);
 h.g.aiManager.isVisibleTo=(_,x,z)=>h.owner.units.some(u=>u.health>0&&Math.hypot(u.x-x,u.z-z)<=15);   // WAR's foot sight
 const target={id:'barracks',type:'town_center',owner:'b',x:0,z:4,health:5000,maxHealth:5000};
 const tower={id:'tower',type:'tower',owner:'b',x:17,z:0,health:1000,range:18};h.g.getAllBuildings=()=>[target,tower];
 h.issue('march',{x:0,z:4},{target});h.step();
 assert.equal(h.g.aiManager.isVisibleTo(h.owner,tower.x,tower.z),false,'the tower is out of sight');
 h.g.updateTowerAttack(1500);
 assert.equal(a.attackTarget,tower,'the hit gives the tower away');
 h.step(4500);   // longer than a moving attacker stays revealed, with no more volleys
 assert.equal(a.attackTarget,tower,'a tower cannot move: still the focus');assert.equal(b.attackTarget,tower);
});

test('a moving attacker out of sight is revealed by its hits only for a few seconds',()=>{
 const h=setup(),u=h.unit();h.owner.units.push(u);
 h.g.aiManager.isVisibleTo=()=>false;
 const shooter=h.rival(10);h.issue('march',{x:50,z:0});h.g.noteRetaliation(u,shooter);
 assert.equal(u.attackTarget,shooter,'the shot gives it away');
 h.step(3150);
 assert.equal(u.attackTarget,null,'without more shots it is lost again in the fog');
});

test('in a group spread wide, a soldier answering its attacker is not recalled by the far middle',()=>{
 const h=setup(),near=h.unit('warrior',0,0,1),far1=h.unit('warrior',-300,0),far2=h.unit('warrior',-300,3);h.owner.units.push(near,far1,far2);
 h.g.aiManager.isVisibleTo=()=>true;
 h.issue('march',{x:40,z:0});const archer=Object.assign(h.rival(18,0),{range:12,speed:0.01});
 h.g.noteRetaliation(near,archer);
 assert.equal(near.attackTarget,archer);
 assert.equal(far1.attackTarget,null,'a member 300 away is not pulled across the map');
 for(let i=0;i<40;i++){h.step(150,true);assert.equal(near.attackTarget,archer,'held at '+i*150+'ms');}
 assert.ok(far1.attackTarget!==archer&&far2.attackTarget!==archer,'nor does the far wing join from 300 away');
});

test('a soldier answering a retreating attacker is still leashed to where it took up the fight',()=>{
 const h=setup(),u=h.unit('warrior',0,0,1);h.owner.units.push(u);
 h.g.aiManager.isVisibleTo=()=>true;
 h.issue('march',{x:0,z:0});const raider=Object.assign(h.rival(10,0),{speed:0.01});h.g.noteRetaliation(u,raider);
 assert.equal(u.attackTarget,raider);
 raider.x=120;h.step(1200);   // it ran far beyond the chase radius from where the fight began
 assert.equal(u.attackTarget,null,'not lured across the map');
});

test('a retaliating soldier charges out of the formation and rejoins it once the threats are gone',()=>{
 const h=setup(),a=h.unit('warrior',0,0,2),b=h.unit('warrior',0,3,2),slow=h.unit('warrior',-3,0,1);h.owner.units.push(a,b,slow);
 h.g.aiManager.isVisibleTo=()=>true;
 h.issue('march',{x:150,z:0},{matchSpeed:'slowestUnit'});h.step(300);
 assert.ok(a.formationGroup,'marching in formation');assert.equal(a.marchSpeed,1,'at the slowest member\'s pace');
 const raider=Object.assign(h.rival(a.x+14,a.z+8),{speed:0.01});h.g.noteRetaliation(a,raider);
 assert.equal(a.attackTarget,raider);assert.equal(a.formationGroup,null,'out of the formation');assert.equal(a.marchSpeed,null,'at its own speed');
 const x0=a.x,z0=a.z;h.step(300,true);
 assert.ok(Math.hypot(a.x-x0,a.z-z0)>0.3*3*1.5,'it charges faster than the formation pace allows');
 raider.health=0;h.step(300,true);
 assert.equal(a.attackTarget,null);
 assert.ok(a.formationGroup,'back in the formation');assert.equal(a.marchSpeed,1,'back at the formation\'s pace');
});

// 1 Oct 2026: a priest kept a stand while its patient had moved less than 1 -- a soldier
// shuffling 0.7 in a fight left it 10.5 away, a hair outside its reach, healing no one.
test('a priest re-plans its stand when a shuffling patient drifts out of reach',()=>{
 const h=setup(),w=h.unit('warrior',0,0),p=h.unit('priest',-14,0,2);w.health=40;h.owner.units.push(w,p);
 h.g.aiManager.isVisibleTo=()=>true;
 h.issue('march',{x:0,z:0});
 for(let i=0;i<40;i++)h.step(150);
 const reach=h.g.healingRange(),standGap=()=>Math.hypot(p.targetX-w.x,p.targetZ-w.z);
 assert.equal(p._formationPatient,w,'the wounded soldier is its patient');
 assert.ok(standGap()<=reach-.2,'its stand reaches the patient: '+standGap().toFixed(2));
 const dx=w.x-p.targetX,dz=w.z-p.targetZ,d=Math.hypot(dx,dz)||1;w.x+=dx/d*.8;w.z+=dz/d*.8;   // shuffles away
 assert.ok(standGap()>reach-.2,'the old stand no longer reaches it');
 h.step(300);
 assert.ok(standGap()<=reach-.2,'re-planned to reach it again: '+standGap().toFixed(2));
});

// asp67, 4 Oct 2026 (b1050): a whole army stood in formation while one chariot, still on its
// way, crept toward it at the slowest member's pace. The pace is for marching in unison; a
// unit joining a formation that has stopped comes at its own speed.
test('a latecomer joins a formation that has stopped at its own top speed', () => {
    const h = setup();
    const a = h.unit('warrior', 98, 0, 1), b = h.unit('warrior', 98, 2, 1), rider = h.unit('warrior', 0, 0, 3);
    const priest = h.unit('priest', 97, 1, 1);
    h.owner.units.push(a, b, priest, rider);
    const grp = h.issue('guard', { x: 100, z: 0 });
    assert.equal(rider.marchSpeed, 1, 'the formation marches at its slowest');
    for (const u of [a, b, priest]) { const s = grp.slots.get(u); u.x = s.x; u.z = s.z; u.isMoving = false; u.targetX = s.x; u.targetZ = s.z; }
    h.step(150);
    // As in the match: a priest off healing, which slowed the whole group to 60% of its pace.
    priest._healingFormation = {};
    assert.equal(h.g.moveSpeedOf(rider, 50), 3, 'the army stands in its slots: the rider comes at full speed');
    const x0 = rider.x;
    for (let i = 0; i < 40; i++) { priest._healingFormation = {}; h.step(50); }
    assert.ok(rider.x - x0 > 4, 'and covers ground like it: ' + (rider.x - x0).toFixed(1));
    // Once it stands in its slot, the formation's pace is its pace again.
    const s = grp.slots.get(rider); rider.x = s.x; rider.z = s.z; rider.isMoving = false;
    priest._healingFormation = null;
    h.step(150);
    assert.equal(h.g.moveSpeedOf(rider, 50), 1);
});

// asp67, 4 Oct 2026 (b1052): workers on "hold" attacked rival workers nobody had touched,
// and went on doing it after their seat was eliminated. A worker fights only for itself.
test('a worker under an order never picks a fight, and answers only the one who hit it', () => {
    for (const mode of ['hold', 'guard']) {
        const h = setup();
        const w = h.unit('worker', 0, 0, 1);
        w.type = 'worker'; w.unitType = undefined; w.attack = 3;
        h.owner.units.push(w);
        const grp = h.issue(mode, { x: 0, z: 0 }, {});
        const s = grp.slots.get(w); w.x = s.x; w.z = s.z; w.isMoving = false;
        const passer = Object.assign(h.rival(w.x + 1.2, w.z), { type: 'worker', unitType: undefined });
        h.step(450);
        assert.equal(w.attackTarget, null, mode + ': an enemy worker beside it is left alone');
        const raider = h.rival(w.x + 1, w.z + 1);
        w._lastAttacker = raider; w._lastDamageTime = h.g.simNow();
        h.step(150);
        assert.equal(w.attackTarget, raider, mode + ': the one that hit it is answered');
        assert.notEqual(w.attackTarget, passer);
    }
});

// b1102 (asp67): an attack order passing a tower that has not shot it goes for the
// productive buildings, not the tower. A tower is still fought as the order's target.
test('an attack order passes a quiet tower for the Town Center beside its route (b1102)',()=>{
 const h=setup(),a=h.unit('warrior',0,0),b=h.unit('warrior',2,0);h.owner.units.push(a,b);
 h.g.aiManager.isVisibleTo=()=>true;
 // The tower stands 28 off, outside its range of 18 and nearer than the Town Center (33).
 const tower={id:'tower',type:'tower',owner:'b',x:20,z:20,health:1000,maxHealth:1000,range:18};
 const tc={id:'tc',type:'town_center',owner:'b',x:30,z:-15,health:1200,maxHealth:1200};
 h.g.getAllBuildings=()=>[tower,tc];
 h.issue('march',{x:80,z:0},{attack:true});h.step(150);
 assert.equal(a.attackTarget,tc,'the Town Center, not the nearer tower');assert.equal(b.attackTarget,tc);
 // With nothing else about, a quiet tower beside the route does not draw them either.
 tc.health=0;h.step(150);
 assert.notEqual(a.attackTarget,tower);assert.notEqual(b.attackTarget,tower);
 // Sent at the tower itself, they attack it.
 const h2=setup(),c=h2.unit('warrior',0,0);h2.owner.units.push(c);h2.g.aiManager.isVisibleTo=()=>true;
 const t2={id:'t2',type:'tower',owner:'b',x:20,z:20,health:1000,maxHealth:1000,range:18};h2.g.getAllBuildings=()=>[t2];
 h2.issue('march',{x:20,z:20},{attack:true,target:t2});h2.step(150);
 assert.equal(c.attackTarget,t2);
});

// asp67, 17 Oct 2026: "Priests do not stop when their healing target died thus charging
// into towers all the time." (b1103)
test('an idle priest stops when the patient it walks to dies, and does not walk under an enemy tower (b1103)',()=>{
 const h=setup(),p=h.unit('priest'),w=h.unit('warrior',20);w.health=50;
 h.owner.units.push(p,w);h.g.getOwner=()=>h.owner;h.g.recordBattleHealing=()=>{};
 h.g.updateHealing(50);assert.equal(p.isMoving,true,'walks to the wounded');
 w.health=0;h.g.updateHealing(50);assert.equal(p.isMoving,false,'and stops when it dies');
 const v=h.unit('warrior',22);v.health=50;h.owner.units.push(v);
 h.g.getAllBuildings=()=>[{type:'tower',owner:'b',x:32,z:0,health:1000,range:18}];
 h.g.updateHealing(50);assert.equal(p.isMoving,false,'the next wounded stands in the tower range: not walked to');
 v.x=12;h.g.updateHealing(50);assert.equal(p.isMoving,true,'out of the range again: walked to');
});

test('a formation priest does not follow a patient under a tower its group is not fighting (b1103)',()=>{
 const h=setup(),p=h.unit('priest',0,0),w=h.unit('warrior',15,0);w.health=50;h.owner.units.push(p,w);
 const tower={id:'tower',type:'tower',owner:'b',x:25,z:0,health:1000,maxHealth:1000,range:18};h.g.getAllBuildings=()=>[tower];
 const g=h.issue('march',{x:-100,z:0}),so=h.g._standingOrders,fallback={x:-1,z:-1};
 assert.equal(so.supportPosition(g,p,g.units,fallback),fallback,'its slot, not the patient under the tower');
 g.threats=[tower];
 assert.notEqual(so.supportPosition(g,p,g.units,fallback),fallback,'with the group fighting that tower it heals there');
});

// asp67, 23 Oct 2026 (b1110): "unit approaching formation --->  <--- Formation: neither
// the approaching unit nor the formation should slow down. Only when <--- moving formation
// <--- unit approaching formation: the formation needs to be slower than the approaching
// unit, to let the unit catch up."
test('a member coming to meet the formation slows nobody, and is not slowed (b1110)',()=>{
 const h=setup(),a=h.unit('warrior',0,0,1),fast=h.unit('warrior',0,2,1.5),joiner=h.unit('warrior',-130,0,1);
 h.owner.units.push(a,fast,joiner);
 h.issue('march',{x:-100,z:0});               // the body marches west; the joiner stands past its slot
 h.g.measureFormationLead();
 const along=u=>(u.x-u.targetX)*u.formationAxis.x+(u.z-u.targetZ)*u.formationAxis.z;
 assert.ok(along(joiner)>1,'the joiner is past its own slot: '+along(joiner).toFixed(1));
 assert.equal(h.g.moveSpeedOf(joiner,50),1,'it walks back at its own speed');
 // 0.02 behind the lead by its slot, it closes on the ramp (FORMATION_CATCH_UP): a hair over the pace.
 const fs_=h.g.moveSpeedOf(fast,50);
 assert.ok(fs_>=1&&fs_<1.02,'the body keeps the march pace (1), the fast one not released to 1.5: '+fs_);
 assert.equal(h.g.moveSpeedOf(a,50),1,'and is not slowed for it');
});

test('a member catching up from behind finds the body slower than itself, even one slower than the pace (b1110)',()=>{
 const h=setup(),a=h.unit('warrior',-40,0,1.8),b=h.unit('warrior',-40,2,1.8),late=h.unit('warrior',0,0,1);
 h.owner.units.push(a,b,late);
 h.issue('march',{x:-100,z:0});
 // It joined after the pace was set: the march runs at 1.8.
 for(const u of [a,b,late])u.marchSpeed=1.8;
 h.g.measureFormationLead();
 assert.equal(h.g.moveSpeedOf(late,50),1,'the one behind runs at its own speed');
 const body=h.g.moveSpeedOf(a,50);
 assert.ok(body<1,'the body is slower than the one catching up: '+body);
 assert.ok(Math.abs(body-0.6)<1e-9,'60% of the slower of pace and straggler: '+body);
});
