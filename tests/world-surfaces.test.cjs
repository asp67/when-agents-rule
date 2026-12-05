const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function textures(){
 const scope={window:{},Math,document:{createElement:()=>{const c={};c.getContext=()=>({
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>c.pixels=img.data
 });return c;}}};vm.createContext(scope);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/rng.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/math.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/island.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/engine/texgen.js'),'utf8'),scope);
 return scope.window.TexGen;
}
test('all world themes remain opaque, deterministic and continuous with offshore water',()=>{
 const T=textures(),size=128;
 for(const theme of ['summer','winter','desert']){
  const map=T.terrain(theme,12345,size,1000,417).pixels;
  assert.deepEqual(map,T.terrain(theme,12345,size,1000,417).pixels);
  const sea=T.openWaterGrain(),base=T.TERRAIN_PALETTES[theme].waterDeep;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=(y*size+x)*4;assert.equal(map[i+3],255,'terrain alpha cannot erase colour on canvas upload');
   if(x===0||y===0||x===size-1||y===size-1){
    const g=sea((x/size-.5)*1000/400,(y/size-.5)*1000/400);
    for(let c=0;c<3;c++)assert.equal(map[i+c],Math.round(base[c]+g*(c===2?.9:1)),'offshore phase');
   }
  }
 }
});
test('new stone and ore textures remain visibly distinct and reproducible',()=>{
 const T=textures();
 for(const theme of ['summer','winter','desert']){
  // b1335: stone and gold nodes have a rock of their own, the gold in veins (TexGen.nodeRock).
  const stone=T.nodeRock(theme,78,false,64).pixels,ore=T.nodeRock(theme,88,true,64).pixels;
  const gold=px=>{let n=0;for(let i=0;i<px.length;i+=4)if(px[i]>px[i+2]+90&&px[i+1]>px[i+2]+50)n++;return n;};
  assert.ok(gold(ore)>40,'gold resource must retain readable gold veins: '+gold(ore));
  assert.ok(gold(ore)<ore.length/4*0.25,'veins, not a gold rock');
  assert.equal(gold(stone),0,'no gold in stone');
  assert.deepEqual(ore,T.nodeRock(theme,88,true,64).pixels);
  assert.deepEqual(stone,T.nodeRock(theme,78,false,64).pixels);
 }
});
