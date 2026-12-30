// EngineFx -- building effects and ambient particles.
//
// Presentation only. Damage effects are opt-in outside the showcase preview.
//   burning   a damaged building smokes (under 70 %), burns (under 45 %) and blazes
//             (under 20 %), with a local light on its walls and, when blazing, embers
//   rubble    ruins in every lighting style, fading out over three minutes of
//             match time (the environment clock, so it waits while the match is paused)
// Fire sites are fixed to the building mesh. Hearths and damage share the fire material.
// A viewer who asked for reduced motion gets steady flames and no embers.
(function () {
    const frac = v => v - Math.floor(v);
    const rnd = (seed, i) => frac(Math.sin(seed * 0.0007 + i * 12.9898) * 43758.5453);

    const EngineFx = {
        RUBBLE_SECONDS: 180,

        seedOf(id) {
            const s = String(id == null ? '' : id);
            let h = 2166136261;
            for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
            return (h >>> 0) % 100000;
        },

        tier(hpct) { return hpct < 0.2 ? 3 : hpct < 0.45 ? 2 : hpct < 0.7 ? 1 : 0; },

        // Rasterize the upward faces in model space once, across all shadow
        // batches. Retain the highest surface at each point, including ledges
        // outside the old centre ring. No geometry queries during animation.
        sampleRoof({positions:p, indices}, footprint) {
            if (!footprint.roof) {
                const step=Math.max(.10,footprint.ex/60,footprint.ez/60);
                const nx=Math.ceil(footprint.ex/step), nz=Math.ceil(footprint.ez/step);
                footprint.roof={step,nx,nz,heights:new Float32Array((2*nx+1)*(2*nz+1))};
            }
            const {step,nx,nz,heights}=footprint.roof, stride=2*nx+1;
            for (let i=0; i<indices.length; i+=3) {
                const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3;
                const x=p[a], z=p[a+2], ux=p[b]-x, uz=p[b+2]-z, vx=p[c]-x, vz=p[c+2]-z;
                const det=uz*vx-ux*vz;
                if (det <= 1e-7) continue;
                const left=Math.max(-nx,Math.ceil(Math.min(x,p[b],p[c])/step));
                const right=Math.min(nx,Math.floor(Math.max(x,p[b],p[c])/step));
                const back=Math.max(-nz,Math.ceil(Math.min(z,p[b+2],p[c+2])/step));
                const front=Math.min(nz,Math.floor(Math.max(z,p[b+2],p[c+2])/step));
                for(let j=back;j<=front;j++) for(let k=left;k<=right;k++){
                    const dx=k*step-x, dz=j*step-z;
                    const u=(dz*vx-dx*vz)/det, v=(dx*uz-dz*ux)/det;
                    if(u< -1e-6 || v< -1e-6 || u+v>1.000001)continue;
                    const slot=(j+nz)*stride+k+nx;
                    heights[slot]=Math.max(heights[slot],p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]));
                }
            }
        },

        // Measure the space around each flame base in eight directions,
        // allowing for the pitch of a tiled roof.
        // A taller wall on one side of a ledge can shelter a fire there.
        fireSites({step,nx,nz,heights}) {
            const stride=2*nx+1, sites=[];
            const at=(x,z)=>Math.abs(x)>nx||Math.abs(z)>nz?0:heights[(z+nz)*stride+x+nx];
            const axes=[[1,0],[0,1],[1,1],[1,-1]];
            let top=0;
            for(const h of heights)top=Math.max(top,h);
            for(let j=-nz;j<=nz;j+=2)for(let i=-nx;i<=nx;i+=2){
                const y=at(i,j);
                if(!y||y<top*.24)continue;
                let room=1.2;
                for(const [dx,dz] of axes){
                    const unit=step*(dx&&dz?Math.SQRT2:1);
                    for(let n=1;n*unit<room+unit*.5;n++){
                        const low=Math.min(at(i+n*dx,j+n*dz),at(i-n*dx,j-n*dz));
                        if(!low || y-low>.11+.86*n*unit){
                            room=Math.min(room,(n-.5)*unit);
                            break;
                        }
                    }
                }
                if(room<.13)continue;
                // Keep the side flames on the same roof or stair tread.
                // Choose the flattest direction, then anchor both independently.
                let side=null, slope=Infinity;
                for(const [dx,dz] of axes){
                    const n=Math.max(1,Math.round(Math.min(room*.44,.38)/(step*Math.hypot(dx,dz))));
                    const x=n*dx, z=n*dz, a=at(i-x,j-z), b=at(i+x,j+z);
                    const diff=Math.max(Math.abs(a-y),Math.abs(b-y));
                    if(a&&b&&diff<.26&&diff<slope){
                        slope=diff;
                        side={x:x*step,z:z*step,a,b};
                    }
                }
                sites.push({x:i*step,y,z:j*step,room,side});
            }
            return sites;
        },

        // Prefer broad surfaces, then height and separation. Once the first
        // fire occupies a narrow crown, look farther down the building.
        roofSpots(roof, world, seed) {
            const candidates=roof.sites || (roof.sites=EngineFx.fireSites(roof));
            const chosen=[];
            let high=0;
            for(const q of candidates)high=Math.max(high,q.y);
            for(let i=0;i<3;i++){
                let best=null, score=-Infinity;
                for(let j=0;j<candidates.length;j++){
                    const q=candidates[j];
                    let gap=Infinity;
                    for(const p of chosen)gap=Math.min(gap,Math.hypot(q.x-p.x,q.z-p.z,(q.y-p.y)*.65));
                    if(gap<1.3)continue;
                    // A tall comb can hide everything on its rear ledge.
                    // Favour a clear front edge, then spread around the sides.
                    const front=q.z/Math.max(1,Math.hypot(q.x,q.z));
                    const value=.79*q.y/high + .84*Math.min(1,q.room) + .17*Math.min(3,gap)
                        + .13*rnd(seed,j) + (i===0?.23:i===1?.12:0)*front;
                    if(value>score){best=q;score=value;}
                }
                if(!best)break;
                chosen.push(best);
            }
            return chosen.map(({x,y,z,room,side},i)=>({
                x:world[12]+x*world[0]+z*world[8],
                y:world[13]+y*world[5],
                z:world[14]+x*world[2]+z*world[10],
                room:room*world[5],
                side:side && {x:side.x*world[0]+side.z*world[8],z:side.x*world[2]+side.z*world[10],
                    a:world[13]+side.a*world[5],b:world[13]+side.b*world[5]},
                phase:rnd(seed,i+13)*10
            }));
        },

        // Where the fires of this building sit, in world units.
        // Stand-ins without geometry retain the old camera-facing estimate.
        spots(b, tier, eye = null) {
            const fb = b._fireBox, eb = b._engine;
            const n = tier >= 3 ? 3 : tier === 2 ? 2 : 1;
            const sites=eb?.fireSpots;
            if(sites) return n>=sites.length ? sites : sites.slice(0,n);
            const seed=EngineFx.seedOf([b.id,b.type,b.civilization,b.x,b.z].join('|'));
            if(eb && eb.roof && eb.world){
                eb.fireSpots=EngineFx.roofSpots(eb.roof,eb.world,seed);
                return n>=eb.fireSpots.length ? eb.fireSpots : eb.fireSpots.slice(0,n);
            }
            let fx = 0, fz = 0;
            if (eye) { const ex = eye[0] - b.x, ez = eye[2] - b.z, l = Math.hypot(ex, ez) || 1; fx = ex / l; fz = ez / l; }
            const out = [];
            for (let i = 0; i < n; i++) {
                // On the roof, not inside it: roofs here are cones and pitches, highest at
                // the centre and lower towards the eaves, and a fire drawn inside one is
                // hidden by it. So the farther out a spot, the lower it sits.
                const dx = (rnd(seed, 2 * i) - 0.5) * 0.7 + fx * 0.3, dz = (rnd(seed, 2 * i + 1) - 0.5) * 0.7 + fz * 0.3;
                const out1 = Math.min(1, Math.max(Math.abs(dx), Math.abs(dz)) * 2);
                out.push({
                    x: b.x + dx * fb.ex,
                    z: b.z + dz * fb.ez,
                    y: Math.max(1, fb.ey * (1 - 0.62 * out1)) + 0.25,
                    phase: rnd(seed, i + 13) * 10,
                });
            }
            return out;
        },

        // Smoke follows the same prevailing wind as the grass. Each puff
        // expands and fades independently on the simulation clock.
        smoke(ctx, x, y, z, t, phase, count, rise, width, opacity, shade) {
            // A fixed phase step keeps existing puffs on their paths as
            // damage increases. Hearths and distant fires keep even spacing.
            const step=count<=4?1/count:.618034;
            for(let i=0;i<count;i++){
                const age=frac(t*.23+i*step+phase), bend=Math.sin(phase*7+i*2.7+age*6);
                const drift=age*age*rise*.42;
                const size=width*(.43+age*1.41)*(1+.11*bend);
                const grey=shade+.12*age;
                fireSprite(ctx, SMOKE, x+.866*drift+.25*bend*age, y+rise*age, z+.5*drift-.16*bend*age,
                    size,grey,grey*.97,grey*.94,Math.sin(age*Math.PI)*opacity*Math.min(1,count-i));
            }
        },

        // Independent flow through a turbulent sheet, with a bright base
        // over the fuel. Keep the two texture coordinates small on mediump.
        plume(ctx,x,y,z,t,phase,size,width,alpha){
            const rate=.32+.14*frac(phase*3.1);
            const flow=frac(phase+t*rate), across=frac(phase*8.3+t*.041);
            fireSprite(ctx,FIRE,x,y+size*.36,z,size,flow,across,width,alpha);
        },

        // How many of them one picture holds, and how many fires that belong to a building (cardhouses.js, K.fire).
        HEARTHS: 8, BOWLS: 16,
        hearth(ctx, x, y, z, time, fade, still, size=1) {
            const t=still?0:time, phase=x*.17+z*.11;
            EngineFx.smoke(ctx,x,y+.34*size,z,t,phase,4,2.1*size,.69*size,.19*fade,.54);
            const h=.88+.091*Math.sin(phase+t*9)+.064*Math.sin(phase*7+t*13);
            fireSprite(ctx,GLOW,x,y+.26*size,z,1.17*size,1,.28,.036,.49*fade);
            EngineFx.plume(ctx,x,y+.14*size,z,t,phase,h*size,.75,fade);
        },

        fireScale(b) {
            return Math.max(.86,Math.min(1.34,(b._fireBox.ey||5)/5));
        },

        fireSize(scale,k,room,blaze) {
            return Math.min(scale*(1.16+.2*blaze)*(k===0?1:k===1?.79:.61),room*3.4);
        },

        // Project the whole potential blaze onto camera up, even before
        // ignition or when the effect budget is full. A bare crest can be
        // taller than the burning ledges. The anchor stays plot-relative.
        fireClearance(b,up,eye) {
            if(!b._fireBox) return 0;
            const spots=EngineFx.spots(b,3,eye), scale=EngineFx.fireScale(b);
            let top=(b._fireBox.ey||0)*up[5];
            for(let k=0;k<spots.length;k++){
                const {x,y,z,room=Infinity}=spots[k];
                const base=(x-b.x)*up[4]+y*up[5]+(z-b.z)*up[6];
                // Tallest plume at full swell, from its base to the quad edge.
                const peak=EngineFx.fireSize(scale,k,room,1)*(1.40+.21+.12)*(.36+.5);
                top=Math.max(top,base+peak);
            }
            return top+.38;
        },

        burning(b, hpct, time, still, ctx) {
            const tier=EngineFx.tier(hpct);
            if(!tier)return null;
            const {eye}=ctx, t=still?0:time;
            // Keep the fire anchored through hits. Only a higher damage
            // tier adds fuel, over 0.65 s of the same clock as the flames.
            // Replays, newly seen buildings and reduced motion start settled.
            const eb=b._engine;
            let level=tier;
            if(eb){
                const dt=time-eb.fireTime;
                if(!still && dt>=0 && dt<1 && tier>eb.fireLevel)
                    level=Math.min(tier,eb.fireLevel+dt/.65);
                eb.fireLevel=level;
                eb.fireTime=time;
            }
            const smoke=Math.min(1,level), fire=Math.max(0,Math.min(1,level-1)), blaze=Math.max(0,level-2);
            const spots=EngineFx.spots(b,tier,eye);
            const lights=tier>=2?new Float32Array(12):null;
            const scale=EngineFx.fireScale(b);
            for(let k=0;k<spots.length;k++){
                const {x,y,z,phase,room=Infinity,side}=spots[k], p=t+phase;
                const strength=k===2?blaze:fire;
                const peak=EngineFx.fireSize(scale,k,room,blaze);
                const big=peak*(.45+.55*strength);
                const width=Math.min(k===0?.65:.84,1.35*room/big);
                const density=k===0?smoke:strength;
                if(density>0) EngineFx.smoke(ctx,x,y+.12,z,t,phase,ctx.far?3:4+level,
                    (2.3+level*1.58)*scale,(.98+level*.3)*scale,(.41+.026*level)*density,.36-.063*level);
                if(!lights || !strength)continue;
                const pulse=1+.1*Math.sin(p*9)+.05*Math.sin(p*13);
                lights.set([x,y+.32,z,(1.42+.53*blaze)*pulse*strength],4*k);
                fireSprite(ctx,GLOW,x,y+.24*big,z,big*1.65,1,.21,.036,.28*pulse*strength);
                // One tall source and lower spreading pockets. Each has
                // its own fuel width, burn rate and height envelope.
                const h=big*(1.40+.21*Math.sin(p*5.2)+.12*Math.sin(p*9.3));
                EngineFx.plume(ctx,x,y,z,t,phase,h,width,.96*strength);
                if(!ctx.far && side!==null && room>.25){
                    const dx=side ? side.x : big*.23*Math.cos(phase*4.3);
                    const dz=side ? side.z : big*.23*Math.sin(phase*4.3);
                    for(const sign of [-1,1]){
                        const f=phase+sign*2.7;
                        const swell=.5+.5*Math.sin(t*(4+frac(f)*4)+f*13);
                        const base=side ? (sign<0?side.a:side.b) : y;
                        EngineFx.plume(ctx,x+sign*dx,base,z+sign*dz,
                            t,f,big*(.55+.58*swell),Math.min(.88,width*1.12),(.48+.4*swell)*strength);
                    }
                }
                if(blaze>0&&!still&&!ctx.far)for(let i=0;i<4;i++){
                    const a=frac(t*(.47+.042*i)+i*.25+phase), drift=a*a*1.21;
                    fireSprite(ctx,GLOW,x+drift+Math.sin(i*2.1+p*2)*a*.54,y+(.44+a*2.49)*big,
                        z+drift*.55+Math.cos(i+p)*a*.41,.115*scale,1,.57,.13,(1-a*a)*.97*blaze);
                }
            }
            return lights;
        },

        // Two light sets as one, the first set's lights first; the shader takes three.
        mergeLights(a, b) {
            const out = new Float32Array(12);
            let n = 0;
            for (const src of [a, b]) for (let i = 0; i < 3 && n < 3; i++) if (src[4 * i + 3] > 0) { out.set(src.subarray(4 * i, 4 * i + 4), 4 * n); n++; }
            return out;
        },

        // Soot and stones where a building fell; a wisp of smoke at first; gone in three minutes.
        rubble(r, t, { m3, bb, quad, ringBuf, boxBuf, tex, dl }) {
            const age = (t - r.born) / EngineFx.RUBBLE_SECONDS;
            if (age < 0 || age >= 1) return;
            const fade = age < 0.8 ? 1 : (1 - age) / 0.2;
            dl.blended.push({ buf: ringBuf, tex: tex.mote, tint: [0.05, 0.045, 0.04], alpha: 0.85 * fade,
                model: m3.multiply(m3.translation(r.x, 0.04, r.z), m3.scaling(r.r * 1.15, 1, r.r * 1.15)) });
            if (r.entries) {
                if (!r.fall) for (const entry of r.entries) {
                    if (fade < 1) dl.blended.push({ ...entry, alpha: fade });
                    else dl.opaque.push(entry);
                }
            } else for (let i = 0; i < 9; i++) {
                const a = rnd(r.seed, i) * Math.PI * 2, d = Math.sqrt(rnd(r.seed, i + 20)) * r.r * 0.85;
                const s = 0.3 + rnd(r.seed, i + 40) * 0.7, h = r.timber ? s * 0.24 : s * (0.35 + rnd(r.seed, i + 60) * 0.5);
                const model = m3.multiply(m3.multiply(m3.translation(r.x + Math.cos(a) * d, h / 2, r.z + Math.sin(a) * d),
                    m3.rotationY(rnd(r.seed, i + 80) * Math.PI)), r.timber ? m3.scaling(s * 2, h, h) : m3.scaling(s, h, s * 0.8));
                const shade = 0.36 + rnd(r.seed, i + 100) * 0.2;
                const entry = { buf: boxBuf, tex: r.timber ? tex.wood : tex.rock || tex.masonry, tint: [shade + 0.25, shade + 0.22, shade + 0.18], model };
                if (fade < 1) dl.blended.push({ ...entry, alpha: fade }); else dl.opaque.push(entry);
            }
            // Still smouldering for the first thirty-six seconds.
            if (age < 0.2 && quad && bb) {
                const wisp = (0.2 - age) / 0.2;
                for (let i = 0; i < 3; i++) {
                    const k = frac(t * 0.08 + i / 3), size = 0.9 + k * 1.8;
                    dl.blended.push({ buf: quad, tex: tex.mote, tint: [0.42, 0.41, 0.4], alpha: Math.sin(k * Math.PI) * 0.18 * wisp,
                        model: m3.multiply(m3.multiply(m3.translation(r.x + k * 1.2, 0.5 + k * 3.5, r.z), bb), m3.scaling(size, size, 1)) });
                }
            }
        },
    };
    // ---- particles (overhaul step A9, build 1206) -------------------------------------------
    // Dust, sparks, chips and trails. Until now every mote of dust was a draw of its own (a
    // burst was twenty-four) and there was nothing else. Now all the particles in a picture
    // are two draws: one list for what is laid over the scene (dust, smoke, chips) and one
    // for what is added to it as light (sparks, flame). Each is a square that faces the
    // camera, placed by the card from a list of eight numbers a particle: where it is, how
    // large, its colour and how much of it shows (GLCore.createInstances, stride 8). The
    // sprite is soft: about a third of the square's width shows, so sizes are generous.
    //
    // Presentation only. A particle is born from something the renderer was already told
    // (a hit, a shot, a death) or already draws (a marching unit), never from a new rule,
    // and its chance comes from Math.random, not from the game's random numbers.
    // Three textures share the particle shader. Building effects have their own
    // fixed budget so a burning town never displaces a unit's action effects.
    const SMOKE=0, FIRE=1, GLOW=2;
    const brushes=['smoke','fire','mote'];
    function fireSprite(ctx, kind, x,y,z,size,r,g,b,alpha) {
        const {batch,dl,quad,tex,bb,m3}=ctx;
        // A whole billboard follows its building. Sampling the height
        // separately at each corner skews a flame on the edge of a plot.
        y+=ctx.baseHeight || 0;
        if(batch){
            const data=batch.data[kind], i=batch.count[kind]*8;
            if(i>=data.length)return;
            data[i]=x;data[i+1]=y;data[i+2]=z;data[i+3]=size;
            data[i+4]=r;data[i+5]=g;data[i+6]=b;data[i+7]=alpha;
            batch.count[kind]++;
        }else{
            // WebGL 1 without ANGLE_instanced_arrays.
            dl.blended.push({buf:quad,tex:tex[brushes[kind]]||tex.mote,tint:[r,g,b],alpha,foundation:-2,additive:kind===GLOW,material:kind===FIRE?8:0,
                model:m3.multiply(m3.multiply(m3.translation(x,y,z),bb),m3.scaling(size,size,1))});
        }
    }

    EngineFx.FireSprites=class {
        constructor(){
            // 12 blazes of 3 spots each and the hearths. Each spot needs
            // 7 puffs, up to 3 plumes and 5 glow sprites at full detail.
            const fires=EngineFx.HEARTHS+EngineFx.BOWLS;
            this.data=[36*7+fires*4,36*3+fires,36*5+fires].map(n=>new Float32Array(n*8));
            this.count=[0,0,0];
            this.entries=[];
        }
        flush(gl,{dl,quad,tex}){
            for(let i=0;i<3;i++){
                if(!this.count[i])continue;
                const data=this.data[i].subarray(0,this.count[i]*8);
                let entry=this.entries[i];
                if(!entry){
                    const buf=GLCore.createInstances(gl,quad,data,8);
                    entry=this.entries[i]={buf,foundation:-2,additive:i===GLOW,material:i===FIRE?8:0,particles:true,model:window.M3D.identity()};
                }else GLCore.setInstances(gl,entry.buf,data);
                entry.tex=tex[brushes[i]]; // a terrain change can replace the texture set
                dl.blended.push(entry);
                this.count[i]=0;
            }
        }
        dispose(gl){
            for(const e of this.entries)if(e)GLCore.deleteMeshBuffers(gl,e.buf);
            this.entries=[];
            this.count.fill(0);
        }
    };

    const FIELDS = 16;   // x y z  vx vy vz  age life  size grow  r g b  alpha gravity kind
    class Particles {
        constructor(max = 1400) {
            this.max = max; this.n = 0;
            this.dropped = { dust:0, weather:0, event:0 };
            this.p = new Float32Array(max * FIELDS);
            this.lists = [new Float32Array(max * 8), new Float32Array(max * 8)];   // laid over, added
            this.counts = [0, 0];
            this.bufs = [null, null];
            // What is drawn this frame and not kept: the streak behind a shot (streak, below).
            this.passing = [];
        }
        // A streak for this frame: n squares along a line from (x, y, z) back by len, each
        // smaller and fainter than the one before. Not kept: whoever wants it next frame
        // asks again, so it follows a shot exactly and ends when the shot does.
        streak(x, y, z, dx, dy, dz, len, n, size, tint, alpha, additive) {
            for (let i = 0; i < n; i++) {
                const k = i / n, s = k * len;
                this.passing.push(x - dx * s, y - dy * s, z - dz * s, size * (1 - 0.6 * k), tint[0], tint[1], tint[2], alpha * (1 - k) * (1 - k), additive ? 1 : 0);
            }
        }
        // o: x y z, vx vy vz (units a second), life (seconds), size and grow (its size at the
        // end, as a factor), tint, alpha, gravity, additive, drag (how fast it slows: 0 none).
        emit(o) {
            // Leave room for short-lived event cues even in a dense march.
            const reserve = o.ambient ? Math.floor(this.max / 10) : 0;
            if (this.n >= this.max - reserve) {
                this.dropped[o.ambient || 'event']++;
                return false;
            }
            const j = this.n++ * FIELDS, p = this.p, t = o.tint || WHITE;
            p[j] = o.x; p[j + 1] = o.y; p[j + 2] = o.z;
            p[j + 3] = o.vx || 0; p[j + 4] = o.vy || 0; p[j + 5] = o.vz || 0;
            p[j + 6] = 0; p[j + 7] = o.life || 0.5;
            p[j + 8] = o.size || 0.3; p[j + 9] = o.grow == null ? 1 : o.grow;
            p[j + 10] = t[0]; p[j + 11] = t[1]; p[j + 12] = t[2];
            p[j + 13] = o.alpha == null ? 1 : o.alpha;
            p[j + 14] = o.gravity || 0;
            // kind: 0 laid over, 1 added as light; +2 when it slows in the air (smoke, dust that hangs).
            p[j + 15] = (o.additive ? 1 : 0) + (o.drag ? 2 : 0);
            return true;
        }
        clear() { this.n = 0; this.counts[0] = this.counts[1] = 0; this.passing.length = 0; }
        update(dt) {
            if (!(dt > 0)) return;
            const p = this.p;
            for (let i = this.n - 1; i >= 0; i--) {
                const j = i * FIELDS;
                p[j + 6] += dt;
                if (p[j + 6] >= p[j + 7]) {            // gone: the last one takes its place
                    const last = --this.n * FIELDS;
                    if (last !== j) p.copyWithin(j, last, last + FIELDS);
                    continue;
                }
                p[j + 4] -= p[j + 14] * dt;
                if (p[j + 15] >= 2) { const slow = Math.max(0, 1 - 2.4 * dt); p[j + 3] *= slow; p[j + 4] *= slow; p[j + 5] *= slow; }
                p[j] += p[j + 3] * dt; p[j + 1] += p[j + 4] * dt; p[j + 2] += p[j + 5] * dt;
                // What falls lands and lies: it does not sink through the ground.
                if (p[j + 1] < 0.08 && p[j + 14] > 0) { p[j + 1] = 0.08; p[j + 3] *= 0.4; p[j + 5] *= 0.4; p[j + 4] = 0; }
            }
        }
        // Writes the two lists: x y z size, r g b and what shows of it. A particle comes in
        // over the first tenth of its life and goes over the rest.
        fill() {
            const p = this.p, c = this.counts;
            c[0] = c[1] = 0;
            for (let i = 0; i < this.n; i++) {
                const j = i * FIELDS, k = p[j + 6] / p[j + 7], which = p[j + 15] % 2, out = this.lists[which], o = c[which]++ * 8;
                out[o] = p[j]; out[o + 1] = p[j + 1]; out[o + 2] = p[j + 2];
                out[o + 3] = p[j + 8] * (1 + (p[j + 9] - 1) * k);
                out[o + 4] = p[j + 10]; out[o + 5] = p[j + 11]; out[o + 6] = p[j + 12];
                out[o + 7] = p[j + 13] * (k < 0.1 ? k / 0.1 : (1 - k) / 0.9);
            }
            // ...and this frame's streaks, as far as the lists have room.
            const q = this.passing;
            for (let i = 0; i + 8 < q.length; i += 9) {
                const which = q[i + 8];
                if (c[which] >= this.max) continue;
                const out = this.lists[which], o = c[which]++ * 8;
                for (let f = 0; f < 8; f++) out[o + f] = q[i + f];
            }
            q.length = 0;
            return c;
        }
        // The draws for this frame. With instancing: at most two. Without it (an old WebGL 1
        // driver): one a particle, as dust always was.
        entries(r, quad, fm, bb) {
            if (!this.n && !this.passing.length) return NONE;
            const c = this.fill(), out = [], gl = r.gl, tex = r.tex.mote || r.tex.white;
            // What is laid over takes the hour's light; what glows (sparks, flames) does not.
            const light = r._flatLight || null;
            const instanced = typeof GLCore !== 'undefined' && typeof GLCore.instancingOf === 'function' && GLCore.instancingOf(gl);
            for (let which = 0; which < 2; which++) {
                if (!c[which]) continue;
                const data = this.lists[which].subarray(0, c[which] * 8);
                if (instanced) {
                    if (!this.bufs[which]) { this.bufs[which] = GLCore.createInstances(gl, quad, data, 8); this.ents = this.ents || []; this.ents[which] = { buf: this.bufs[which], tex, additive: which === 1, particles: true }; }
                    else GLCore.setInstances(gl, this.bufs[which], data);
                    const e = this.ents[which];
                    e.tex = tex; e.model = r._identity || (r._identity = window.M3D.identity());
                    e.tint = which === 0 && light ? light : null;
                    out.push(e);
                } else for (let i = 0; i < c[which]; i++) {
                    const o = i * 8, s = data[o + 3], l = which === 0 && light ? light : WHITE;
                    out.push({ buf: quad, tex, tint: [data[o + 4] * l[0], data[o + 5] * l[1], data[o + 6] * l[2]], alpha: data[o + 7], additive: which === 1,
                        model: fm.multiply(fm.multiply(fm.translation(data[o], data[o + 1], data[o + 2]), bb), fm.scaling(s, s, 1)) });
                }
            }
            return out;
        }
        dispose(gl) { for (let i = 0; i < 2; i++) if (this.bufs[i]) { GLCore.deleteMeshBuffers(gl, this.bufs[i]); this.bufs[i] = null; } }
    }
    const WHITE = [1, 1, 1], NONE = [];
    const rand = (a, b) => a + Math.random() * (b - a);
    EngineFx.Particles = Particles;

    // What a tier draws of the new effects: Low the dust bursts it always had, Balanced and
    // High the rest. A viewer who asked for less motion gets the bursts only.
    // Dust, chips and the streak behind an arrow are drawn unlit, as their own colour: right
    // at noon, a glow in the dark. This is what flat open ground gets of the light at this
    // hour against noon, as the display shows it (the shader's square root, then the hour's
    // grade), so that what hangs over the ground darkens and warms with the ground.
    // now, noon: EngineAtmosphere.lighting() of the two hours; up: how high the light stands.
    EngineFx.flatLight = (now, nowUp, noon, noonUp, out = [1, 1, 1]) => {
        for (let i = 0; i < 3; i++) {
            const a = now.fillHigh[i] + now.key[i] * Math.max(0, nowUp), b = noon.fillHigh[i] + noon.key[i] * Math.max(0, noonUp);
            out[i] = Math.min(1.1, Math.sqrt(Math.max(0, a) / Math.max(b, 1e-4)) * now.grade[i]);
        }
        return out;
    };
    EngineFx.level = (quality, still) => still ? 0 : quality === 'cinematic' ? 2 : quality === 'balanced' ? 1 : 0;

    // A burst of dust: what a death or a fallen building always raised, as soft motes now.
    EngineFx.burst = (P, x, y, z, count, tint) => {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, s = rand(1.5, 4.5);
            P.emit({ x, y, z, vx: Math.cos(a) * s, vy: rand(2.2, 4.8), vz: Math.sin(a) * s, life: rand(0.6, 0.95), size: rand(1.0, 1.6), grow: 1.6, tint, alpha: 0.9, gravity: 7 });
        }
    };

    EngineFx.timber = b => b.age === 'stone' || b.age === 'neolithic' || b.type === 'farm';

    // Events only identify the target. Find an exposed edge along a sightline
    // using the same cached local height samples as the fire.
    EngineFx.wallHit = (b, yaw) => {
        const { roof, world: m, bs } = b._engine || {};
        const a = yaw + rand(-0.74, 0.74), dx = Math.sin(a), dz = Math.cos(a);
        const y = Math.min(b._fireBox?.ey * 0.42 || 1.5, rand(1.1, 2.3));
        if (roof && m && bs && !b.underConstruction) {
            const { nx, nz, step, heights } = roof;
            const u = (m[0]*dx + m[2]*dz)/bs, v = (m[8]*dx + m[10]*dz)/bs;
            for (let d = Math.ceil(Math.hypot(nx,nz)); d >= 0; d--) {
                const x = Math.round(d*u), z = Math.round(d*v);
                if (Math.abs(x)>nx || Math.abs(z)>nz) continue;
                if (heights[(z+nz)*(2*nx+1)+x+nx]*bs < y) continue;
                const r = (d+1)*step*bs;
                return { x: b.x + dx*r, z: b.z + dz*r, y, dx, dz };
            }
        }
        const r = Math.max(0, Math.min(b._grassFootprint.ex,b._grassFootprint.ez)-1);
        return { x: b.x + dx*r, z: b.z + dz*r, y: Math.min(y,0.5), dx, dz };
    };
    // A hit: sparks off a unit; chips of stone and a spark or two off a wall.
    EngineFx.sparks = (P, x, y, z, wall, hit) => {
        if (hit) {
            P.emit({ x,y,z, life:0.16, size:1.75, grow:-1.3, alpha:0.88, additive:true, tint:[1,0.72,0.36] });
            for (let i=0; i<3; i++) {
                const speed=rand(1.1,3.8);
                P.emit({ x,y,z, vx:hit.dx*speed+rand(-0.8,0.8), vz:hit.dz*speed+rand(-0.8,0.8), vy:rand(0.3,1.3),
                    life:rand(0.44,0.8), size:rand(0.7,1.2), grow:1.8, drag:1.5, alpha:0.56,
                    tint:hit.timber ? [0.76,0.57,0.33] : [0.89,0.84,0.75] });
            }
        }
        const n = wall ? 3 : 6;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, s = rand(1.6, 4.2);
            P.emit({ x: x + Math.cos(a) * 0.3, y, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * s, vy: rand(1.5, 4.5), vz: Math.sin(a) * s, life: rand(0.3, 0.55), size: rand(0.42, 0.7), grow: 0.35,
                tint: [1, rand(0.5, 0.78), rand(0.12, 0.3)], alpha: 1, gravity: 9, additive: true });
        }
        if (wall) for (let i = 0; i < 5; i++) {
            const a = Math.random() * Math.PI * 2, s = rand(1.2, 3.2), g = rand(0.5, 0.72);
            P.emit({ x, y, z, vx: Math.cos(a) * s + (hit?.dx || 0)*2, vy: rand(1.2, 3.6), vz: Math.sin(a) * s + (hit?.dz || 0)*2, life: rand(0.45, 0.8), size: rand(0.4, 0.7), tint: hit?.timber ? [g, g * 0.64, g * 0.32] : [g, g * 0.97, g * 0.92], alpha: 1, gravity: 9 });
        }
    };

    // What a shot draws behind it in the air: a streak along the way it came (dx, dy, dz:
    // the way it flies), every frame of its flight. An arrow's is pale and three units
    // long; a fire arrow's glows; a sling stone's is short; a boulder's is dust. A fire
    // arrow and a boulder leave smoke and dust hanging as well, a puff every SMOKE_STEP
    // seconds (puff: whether one is due).
    EngineFx.SMOKE_STEP = 0.05;
    EngineFx.trail = (P, kind, x, y, z, dx, dy, dz, puff) => {
        if (kind === 'fire') {
            P.streak(x, y, z, dx, dy, dz, 2.8, 12, 0.55, [1, 0.5, 0.12], 0.75, true);
            if (puff) P.emit({ x, y: y + 0.05, z, vy: 0.5, life: 0.7, size: 0.26, grow: 2.2, tint: [0.4, 0.39, 0.38], alpha: 0.25, drag: 1 });
        } else if (kind === 'boulder') {
            P.streak(x, y, z, dx, dy, dz, 2.2, 6, 1.3, [0.62, 0.6, 0.56], 0.4, false);
            if (puff) P.emit({ x, y, z, life: 0.6, size: 0.5, grow: 1.7, tint: [0.62, 0.6, 0.56], alpha: 0.2, drag: 1 });
        } else if (kind === 'stone') {
            P.streak(x, y, z, dx, dy, dz, 1.2, 5, 0.45, [0.9, 0.9, 0.88], 0.5, false);
        } else {
            P.streak(x, y, z, dx, dy, dz, 2.3, 15, 0.36, [0.98, 0.96, 0.9], 0.6, false);
        }
    };

    // ---- what a unit raises and carries (overhaul step A9, build 1207) ------------------------
    // Read from what the unit is doing as it is drawn: walking, working, the hour. Nothing
    // is asked of the rules.
    //
    // Dust: a walker leaves a puff for every stretch of ground it covers, a rider for half
    // that stretch and a larger one, an engine larger still. So an army's dust is as large
    // as the army: a scout raises a wisp, sixty men a cloud. In the land's own colour:
    // earth, sand, powder snow.
    // (Paler than the ground it rises from, or it would not show against it.)
    EngineFx.GROUND_DUST = { summer: [[0.84, 0.77, 0.62], 0.62], desert: [[0.98, 0.92, 0.76], 0.70], winter: [[1, 1, 1], 0.65] };
    EngineFx.DUST_EVERY = { infantry: 1.6, ranged: 1.6, priest: 1.6, cavalry: 0.8, worker: 3.2, engine: 0.8 };
    // How large a puff is against what build 1207 raised: seen in a real match, an army's
    // dust stood over it as a pale cloud and hid the men (asp67: half the size, or a quarter).
    EngineFx.MARCH_DUST = 0.4;
    // o: moved (units this frame), tSec, level (1 Balanced, 2 High), theme,
    // world (the unit's matrix), far (drawn as its far model: too small for chips),
    // marching (how many units were on the move last frame).
    //
    // The more that march together, the fewer puffs each one leaves (one in 1 + marching / 12):
    // sixty men still raise far more than six, but not ten times the dust, which would hide them.
    EngineFx.unitMotion = (P, u, ue, o) => {
        const kind = ue.static ? 'engine' : ue.type;
        if (u.isMoving && o.moved > 0.001 && o.moved < 3) {
            // Balanced: half the puffs.
            const every = (EngineFx.DUST_EVERY[kind] || 1.6) * (o.level > 1 ? 1 : 2) * (1 + (o.marching || 0) / 12);
            ue.dustWalk = (ue.dustWalk || 0) + o.moved;
            // Under a horse it rises where a hind hoof has just come down.
            const horse = kind === 'cavalry' && !o.far && window.EngineUnits?.hindFall;
            let x = u.x, z = u.z, land = true;
            if (horse) {
                const fall = horse(ue, o.moved), m = o.world;
                land = !!fall;
                if (fall) { x = m[12] + fall[0]*m[0] + fall[1]*m[8]; z = m[14] + fall[0]*m[2] + fall[1]*m[10]; }
            }
            if (land && ue.dustWalk >= every) {
                ue.dustWalk = 0;
                const [tint, alpha] = EngineFx.GROUND_DUST[o.theme] || EngineFx.GROUND_DUST.summer;
                // Seen from close by one puff was a pale ball beside the foot (build 1488): five
                // small ones, low and brief, are dust.
                if (o.close) for (let i = 0; i < 5; i++) P.emit({ ambient:'dust', x: x + rand(-.16, .16), y: rand(.03, .1), z: z + rand(-.16, .16),
                    vx: rand(-.35, .35), vy: rand(.1, .45), vz: rand(-.35, .35), life: rand(.35, .8), size: rand(.14, .34), grow: .55, tint, alpha: alpha * rand(.22, .5), drag: 1.6 });
                else P.emit({ ambient:'dust', x: horse ? x : x + rand(-0.3, 0.3), y: horse ? .065 : .15,
                    z: horse ? z : z + rand(-0.3, 0.3), vx: rand(-0.3, 0.3), vy: rand(0.35, 0.8), vz: rand(-0.3, 0.3),
                    life: horse ? rand(.46,.79) : rand(1.0, 1.7), size: (kind === 'engine' ? 3.4 : horse ? (ue.gait > 1.5 ? 2.3 : 1.65) : kind === 'cavalry' ? 2.8 : 2.2) * EngineFx.MARCH_DUST, grow: 2.3 * EngineFx.MARCH_DUST, tint, alpha, drag: 1 });
            }
        }
        // Chips: with every blow of a worker's tool that lands (EngineUnits.WORK), what it
        // strikes gives something up.
        const reaps = window.EngineUnits?.reaps?.(u);
        if ((u.isHarvesting || u.isBuilding || reaps) && !o.far) {
            const swing = Math.floor((ue.work || 0) + 1 - window.EngineUnits.WORK.hit);
            if (ue.swing !== undefined && swing !== ue.swing) {
                const w = o.world, reach = 0.75;
                EngineFx.chips(P, reaps ? 'straw' : u.isBuilding ? 'saw' : (u.harvestTarget && u.harvestTarget.type) || 'food', w[8] * reach + w[12], 0.75, w[10] * reach + w[14]);
            }
            ue.swing = swing;
        } else ue.swing = undefined;
    };

    // What a blow of a tool throws up: wood chips at a tree, stone chips and a spark at a
    // quarry, a glint at a gold seam, a leaf or two at a bush or a field, sawdust where a
    // building goes up.
    EngineFx.chips = (P, kind, x, y, z) => {
        const fly = (n, tint, size, extra) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = rand(0.8, 2.4);
            P.emit(Object.assign({ x, y, z, vx: Math.cos(a) * s, vy: rand(1.4, 3.2), vz: Math.sin(a) * s, life: rand(0.4, 0.7), size, tint, alpha: 1, gravity: 9 }, extra)); } };
        if (kind === 'wood') fly(4, [0.80, 0.63, 0.40], 0.42);
        else if (kind === 'stone') { fly(4, [0.62, 0.62, 0.64], 0.42); fly(1, [1, 0.8, 0.4], 0.4, { additive: true, life: 0.25 }); }
        else if (kind === 'gold') { fly(3, [0.58, 0.55, 0.50], 0.4); fly(2, [1, 0.86, 0.32], 0.5, { additive: true, life: 0.35 }); }
        else if (kind === 'saw') { for (let i = 0; i < 3; i++) P.emit({ x: x + rand(-0.3, 0.3), y: y - 0.2, z: z + rand(-0.3, 0.3), vy: rand(0.2, 0.6), life: rand(0.6, 0.9), size: 0.9, grow: 1.9, tint: [0.82, 0.70, 0.50], alpha: 0.4, drag: 1 }); }
        else if (kind === 'straw') fly(3, [0.86, 0.72, 0.36], 0.34, { y: y - 0.25 });
        else fly(2, [0.42, 0.56, 0.26], 0.36);
    };

    // Biome atmospheric micro-particles (G2): subtle natural weather riding the existing
    // 2-draw instanced Particles pool (0 extra draw calls).
    // - Winter: small crisp drifting snowflakes
    // - Desert: faint low ground-skimming wind dust
    // - Summer: clear by day; sparse tiny low-grass firefly pinpoints at night (non-blooming)
    // It falls around the point looked at. A camera near the ground whose subject is far off
    // (one on a tripod, once he has walked away) would look through empty air at it: there
    // it falls in the picture itself, from the camera to REACH units out (build 1580).
    // share: how much of it, from 0 (seen from above, or a subject close by) to 1.
    const REACH = 60;
    EngineFx.weatherView = (cam, target, land) => {
        if (!cam || !cam.eye || !cam.dir || !cam.tanHalf || !target) return null;
        const [x, y, z] = cam.eye, high = y - (land ? land.at(x, z) : 0), flat = Math.hypot(cam.dir[0], cam.dir[2]);
        const part = v => Math.max(0, Math.min(1, v)), share = part(2 - high / 15) * part((Math.hypot(target.x - x, target.z - z) - 25) / 25);
        return share > 0 && flat > .1 ? { x, z, dx: cam.dir[0] / flat, dz: cam.dir[2] / flat, wide: cam.tanHalf * (cam.aspect || 1.6), share } : null;
    };
    EngineFx.ambientWeather = (P, target, halfH, dt, o) => {
        if (!P || !target || !(dt > 0) || !(o && o.level >= 1) || halfH > 95) return 0;
        const theme = o.theme || 'summer', night = o.night || 0;
        if (theme === 'summer' && night <= 0.35) return 0;
        const baseRate = theme === 'winter' ? 22 : theme === 'desert' ? 16 : 3.2;
        const rate = baseRate * (o.level > 1 ? 1 : 0.6);
        P._weatherAcc = (P._weatherAcc || 0) + dt * rate;
        const count = Math.min(8, Math.floor(P._weatherAcc));
        if (count < 1) return 0;
        P._weatherAcc -= count;
        const span = Math.max(20, Math.min(75, halfH * 1.45));
        let emitted = 0;
        for (let i = 0; i < count; i++) {
            let x = target.x + rand(-span, span), z = target.z + rand(-span, span);
            const b = o.before;
            if (b && Math.random() < b.share) {
                // Even over the ground in the picture, and a little upwind of it.
                const far = Math.sqrt(rand(36, REACH * REACH)), side = rand(-1, 1) * (far * b.wide + 2);
                x = b.x + b.dx * far - b.dz * side - 4; z = b.z + b.dz * far + b.dx * side - 2;
            }
            if (theme === 'winter') {
                // Fine crisp drifting snowflakes (mote sprite shows ~1/3 of quad width)
                if (P.emit({ ambient: 'weather', x, y: rand(9, 21), z, vx: rand(1.4, 2.8), vy: rand(-2.6, -1.4), vz: rand(0.5, 1.5),
                    life: rand(3.2, 5.2), size: rand(0.24, 0.36), grow: 0.95, tint: [0.95, 0.98, 1.0], alpha: 0.62 })) emitted++;
            } else if (theme === 'desert') {
                // Continuous wind-blown sand wisps skimming low across the dunes (no drag stall)
                if (P.emit({ ambient: 'weather', x: x - 10, y: rand(0.25, 1.9), z: z - 4, vx: rand(6.8, 11.5), vy: rand(0.06, 0.36), vz: rand(1.8, 3.8),
                    life: rand(1.8, 3.0), size: rand(0.60, 1.10), grow: 1.35, tint: [0.98, 0.91, 0.74], alpha: 0.30 })) emitted++;
            } else {
                // Summer night: small warm low-grass fireflies (non-additive so they stay crisp)
                if (P.emit({ ambient: 'weather', x, y: rand(0.35, 1.6), z, vx: rand(-0.4, 0.4), vy: rand(0.08, 0.28), vz: rand(-0.4, 0.4),
                    life: rand(2.2, 3.8), size: rand(0.22, 0.32), grow: 0.75, tint: [0.96, 0.85, 0.36], alpha: 0.68 * Math.min(1, (night - 0.3) * 1.5) })) emitted++;
            }
        }
        return emitted;
    };

    // ---- a building collapses (overhaul step A9; build 1208, done over in build 1210) -----------
    // A building that fell sank into the ground as one flat thing. Build 1208 threw its
    // parts outward whole, which looked like a kicked-over box of wooden blocks: a roof
    // slid off in one piece. Now the building comes down on itself. Its large parts are
    // cut into irregular chunks (a body is one solid block in the model, a roof one prism).
    // The walls give way first, from the top, and their chunks tip and fall inward; the
    // roof holds a moment longer, sags from the middle and drops onto them, breaking up
    // as it goes. What is left lies as a low heap inside the footprint and fades.
    // How it breaks follows from the building's id, so a replay breaks it the same way.
    EngineFx.BREAK_SECONDS = 2.7;
    EngineFx.BREAK_FADE = 0.7;           // the heap fades over this long at the end
    EngineFx.BREAK_MAX_PARTS = 220;      // a Wonder of more parts than this sinks as before
    EngineFx.BREAK_MAX_PIECES = 110;     // chunks a building, all its parts together
    EngineFx.BREAK_AT_ONCE = 4;          // buildings coming down at the same time; one more sinks as before
    EngineFx.CHUNK = { wall: 1.5, roof: 1.25 };   // a part longer than this is cut again

    // A mesh as loose triangles, eight numbers a corner (place, normal, texture place), moved
    // by a part's matrix into the building's own space.
    EngineFx.looseTriangles = (mesh, m) => {
        const P = mesh.positions, N = mesh.normals, U = mesh.uvs, I = mesh.indices, out = new Array(I.length * 8);
        // Normals go by the matrix's cofactors, so a part that was stretched keeps its faces' directions.
        const c0 = m[5] * m[10] - m[6] * m[9], c1 = m[6] * m[8] - m[4] * m[10], c2 = m[4] * m[9] - m[5] * m[8];
        const c3 = m[2] * m[9] - m[1] * m[10], c4 = m[0] * m[10] - m[2] * m[8], c5 = m[1] * m[8] - m[0] * m[9];
        const c6 = m[1] * m[6] - m[2] * m[5], c7 = m[2] * m[4] - m[0] * m[6], c8 = m[0] * m[5] - m[1] * m[4];
        for (let k = 0; k < I.length; k++) {
            const i = I[k] * 3, j = I[k] * 2, o = k * 8, x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], b = N[i + 1], c = N[i + 2];
            out[o] = m[0] * x + m[4] * y + m[8] * z + m[12]; out[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; out[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
            const nx = c0 * a + c3 * b + c6 * c, ny = c1 * a + c4 * b + c7 * c, nz = c2 * a + c5 * b + c8 * c, l = Math.hypot(nx, ny, nz) || 1;
            out[o + 3] = nx / l; out[o + 4] = ny / l; out[o + 5] = nz / l; out[o + 6] = U[j]; out[o + 7] = U[j + 1];
        }
        return out;
    };
    // Cut loose triangles in two along the plane n . p = d: [what lies before it, what lies
    // behind]. Each half is closed again where it was cut, so a chunk is a solid thing and
    // not a shell one can look into. (The closing face fans out from the middle of the cut,
    // which is right for the plain shapes buildings are made of.)
    EngineFx.cutTriangles = (tris, nx, ny, nz, d) => {
        const EPS = 1e-5, front = [], back = [], cutEdges = [], side = [0, 0, 0];
        const corner = o => [tris[o], tris[o + 1], tris[o + 2], tris[o + 3], tris[o + 4], tris[o + 5], tris[o + 6], tris[o + 7]];
        const fan = (to, poly) => { for (let k = 1; k + 1 < poly.length; k++) to.push(...poly[0], ...poly[k], ...poly[k + 1]); };
        for (let t = 0; t < tris.length; t += 24) {
            let before = 0, behind = 0;
            for (let k = 0; k < 3; k++) { const o = t + k * 8, s = tris[o] * nx + tris[o + 1] * ny + tris[o + 2] * nz - d; side[k] = s > EPS ? s : s < -EPS ? s : 0; if (side[k] > 0) before++; else if (side[k] < 0) behind++; }
            if (!behind) { for (let k = 0; k < 24; k++) front.push(tris[t + k]); continue; }
            if (!before) { for (let k = 0; k < 24; k++) back.push(tris[t + k]); continue; }
            const f = [], b = [], on = [];
            for (let k = 0; k < 3; k++) {
                const a = corner(t + k * 8), sa = side[k], sc = side[(k + 1) % 3];
                if (sa >= 0) f.push(a);
                if (sa <= 0) b.push(a);
                if (sa === 0) on.push(a);
                if (sa * sc < 0) {
                    const c = corner(t + ((k + 1) % 3) * 8), u = sa / (sa - sc), v = a.map((q, i) => q + (c[i] - q) * u);
                    f.push(v); b.push(v); on.push(v);
                }
            }
            fan(front, f); fan(back, b);
            if (on.length === 2) cutEdges.push(on[0], on[1]);
        }
        if (cutEdges.length >= 6 && front.length && back.length) {
            const mid = [0, 0, 0, 0, 0, 0, 0, 0];
            for (const v of cutEdges) for (let i = 0; i < 8; i++) mid[i] += v[i] / cutEdges.length;
            const length = Math.hypot(nx, ny, nz) || 1;
            const face = (to, sx, sy, sz) => {
                sx /= length; sy /= length; sz /= length;
                for (let k = 0; k < cutEdges.length; k += 2) {
                    let a = cutEdges[k], b = cutEdges[k + 1];
                    const ux = a[0] - mid[0], uy = a[1] - mid[1], uz = a[2] - mid[2], vx = b[0] - mid[0], vy = b[1] - mid[1], vz = b[2] - mid[2];
                    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx, facing = wx * sx + wy * sy + wz * sz;
                    if (Math.abs(facing) < 1e-9) continue;
                    if (facing < 0) { const s = a; a = b; b = s; }
                    for (const v of [mid, a, b]) to.push(v[0], v[1], v[2], sx, sy, sz, v[6], v[7]);
                }
            };
            face(front, -nx, -ny, -nz); face(back, nx, ny, nz);
        }
        return [front, back];
    };
    // Squared separation of box centres, in half-units. This inner loop
    // runs thousands of times when several intricate buildings fall together.
    const centreDistance2 = (a,b) => {
        const x = a[0]+a[3]-b[0]-b[3], y = a[1]+a[4]-b[1]-b[4], z = a[2]+a[5]-b[2]-b[5];
        return x*x + y*y + z*z;
    };
    const boundsOf = tris => {
        const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let o = 0; o < tris.length; o += 8) for (let k = 0; k < 3; k++) { const v = tris[o + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
        return b;
    };
    // Break loose triangles into chunks no longer than size, at most `most` of them: the
    // longest chunk is cut again across its length, a little off the middle and a little
    // askew, so no two chunks are alike and none is a brick.
    EngineFx.chunks = (tris, size, most, seed) => {
        const list = [{ tris, b: boundsOf(tris), depth: 0 }];
        let turn = 0;
        while (list.length < most) {
            let pick = -1, longest = size;
            for (let i = 0; i < list.length; i++) { const b = list[i].b, e = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]); if (e > longest && list[i].depth < 6) { longest = e; pick = i; } }
            if (pick < 0) break;
            const it = list[pick], b = it.b, ext = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
            const n = [0, 0, 0]; turn++;
            for (let k = 0; k < 3; k++) n[k] = k === axis ? 1 : (rnd(seed, turn * 7 + k) - 0.5) * 0.7;
            const l = Math.hypot(n[0], n[1], n[2]); n[0] /= l; n[1] /= l; n[2] /= l;
            const at = [0, 1, 2].map(k => (b[k] + b[k + 3]) / 2 + (k === axis ? (rnd(seed, turn * 7 + 4) - 0.5) * 0.3 * ext[k] : 0));
            const [f, k2] = EngineFx.cutTriangles(it.tris, n[0], n[1], n[2], n[0] * at[0] + n[1] * at[1] + n[2] * at[2]);
            if (!f.length || !k2.length) { it.depth = 99; continue; }      // the plane missed it: leave it whole
            list.splice(pick, 1, { tris: f, b: boundsOf(f), depth: it.depth + 1 }, { tris: k2, b: boundsOf(k2), depth: it.depth + 1 });
        }
        return list.map(it => it.tris);
    };
    // A building after its card is one mesh of many shapes (js/engine/cardhouses.js): tiles, stones,
    // beams, each with its own piece of the sheet, and most of them open at the back. It is not cut.
    // It comes apart where it was put together: shapes that lie in the same corner of it fall as one.
    EngineFx.CRUMBLE = { shape: 1.5, cell: 1.15, most: 92 };
    EngineFx.crumble = (tris, seed) => {
        const shapes = [], key = o => Math.round(tris[o] * 200) + ',' + Math.round(tris[o + 1] * 200) + ',' + Math.round(tris[o + 2] * 200);
        let now = null;
        for (let t = 0; t < tris.length; t += 24) {
            const keys = [key(t), key(t + 8), key(t + 16)], b = now ? now.b.slice() : [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
            for (let k = 0; k < 24; k += 8) for (let i = 0; i < 3; i++) { const v = tris[t + k + i]; if (v < b[i]) b[i] = v; if (v > b[i + 3]) b[i + 3] = v; }
            // The next triangle belongs to the same shape while it touches it and the shape stays small.
            if (!now || !keys.some(k => now.at.has(k)) || Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > EngineFx.CRUMBLE.shape) {
                now = { list: [], at: new Set(), b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }; shapes.push(now);
                for (let k = 0; k < 24; k += 8) for (let i = 0; i < 3; i++) { const v = tris[t + k + i]; now.b[i] = Math.min(now.b[i], v); now.b[i + 3] = Math.max(now.b[i + 3], v); }
            } else now.b = b;
            now.list.push(t); for (const k of keys) now.at.add(k);
        }
        for (let size = EngineFx.CRUMBLE.cell; ; size *= 1.15) {
            const cells = new Map(), off = [0, 1, 2].map(k => rnd(seed, k + 3));
            for (const s of shapes) { const at = [0, 1, 2].map(k => Math.floor((s.b[k] + s.b[k + 3]) / 2 / size + off[k])).join(','); if (!cells.has(at)) cells.set(at, []); cells.get(at).push(s); }
            if (cells.size > EngineFx.CRUMBLE.most) continue;
            return [...cells.values()].map(list => { const out = []; for (const s of list) for (const t of s.list) for (let k = 0; k < 24; k++) out.push(tris[t + k]); return out; });
        }
    };
    // The chunks of a building and how each will fall. parts: EngineBuildings.parts();
    // meshOf(kind, args): the part's mesh. A piece: its mesh in the building's own space,
    // the part it came from, where its middle is (c), and its fall.
    EngineFx.collapse = (parts, seed, meshOf) => {
        // The carpentry's trim (b1327: caps, boards, quoins) is left out: the pieces are
        // counted, and a building of it had none left to break its walls into.
        const solid = parts.filter(p => !p.blend && p.tex !== 'shadow' && !p.trim && p.kind !== 'cardGlass').map((p, i) => {
            const tris = EngineFx.looseTriangles(meshOf(p.kind, p.args), p.m), b = boundsOf(tris);
            return { p, i, tris, b, volume: Math.max(0.001, (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2])) };
        });
        if (!solid.length) return [];
        // How high the building stands, going by its large parts (a flagpole does not count).
        // What begins in its upper half is roof, or an upper floor, which comes down the same
        // way; what begins below is wall.
        const bySize = solid.slice().sort((a, b) => b.volume - a.volume);
        let height = 0;
        for (const s of bySize) if (s.volume >= bySize[0].volume * 0.08) height = Math.max(height, s.b[4]);
        const top = Math.max(0.5, height * 0.55);
        let reach = 0.5;
        for (const s of solid) reach = Math.max(reach, Math.abs(s.b[0]), Math.abs(s.b[3]), Math.abs(s.b[2]), Math.abs(s.b[5]));
        // Reserve cuts for broad roofs and terraces, even on ornamented wonders.
        // Small fittings travel with a nearby piece of the same material. Don't
        // cut a group of disjoint shapes (the cap would bridge the gap).
        if (bySize.length > 68) {
            const fittings = bySize.splice(52);
            for (const s of fittings) {
                let nearest, best = Infinity;
                for (const a of bySize) {
                    if (a.p.tex !== s.p.tex || !!a.p.team !== !!s.p.team) continue;
                    const d = centreDistance2(a.b, s.b);
                    if (d < best) { best = d; nearest = a; }
                }
                if ((!nearest || best > 16) && bySize.length < 82) bySize.push(s);
                else if (nearest) (nearest.fittings ||= []).push(s);
                else if (bySize.length < EngineFx.BREAK_MAX_PIECES) bySize.push(s);
            }
        }
        let spare = Math.max(0, EngineFx.BREAK_MAX_PIECES - bySize.length);
        const pieces = [];
        for (const s of bySize) {
            if (s.p.kind === 'cardHouse') { for (const tris of EngineFx.crumble(s.tris, seed)) pieces.push({ s, tris, high: boundsOf(tris)[1] >= height * 0.5 }); continue; }
            const high = s.b[1] >= height * 0.5;
            const made = EngineFx.chunks(s.tris, high ? EngineFx.CHUNK.roof : EngineFx.CHUNK.wall, 1 + Math.min(spare, high ? 12 : 16), seed + s.i * 31);
            spare -= made.length - 1;
            if (s.fittings) {
                const bounds = made.map(boundsOf);
                for (const detail of s.fittings) {
                    let nearest = 0, best = Infinity;
                    for (let j = 0; j < bounds.length; j++) {
                        const b = bounds[j], a = detail.b;
                        const d = centreDistance2(b, a);
                        if (d < best) { nearest = j; best = d; }
                    }
                    made[nearest] = made[nearest].concat(detail.tris);
                }
            }
            for (const tris of made) pieces.push({ s, tris, high });
        }
        return pieces.map(({ s, tris, high }, i) => {
            const n = tris.length / 8, positions = new Array(n * 3), normals = new Array(n * 3), uvs = new Array(n * 2), indices = new Array(n);
            let cx = 0, cy = 0, cz = 0;
            for (let k = 0; k < n; k++) {
                const o = k * 8;
                positions[k * 3] = tris[o]; positions[k * 3 + 1] = tris[o + 1]; positions[k * 3 + 2] = tris[o + 2];
                normals[k * 3] = tris[o + 3]; normals[k * 3 + 1] = tris[o + 4]; normals[k * 3 + 2] = tris[o + 5];
                uvs[k * 2] = tris[o + 6]; uvs[k * 2 + 1] = tris[o + 7]; indices[k] = k;
                cx += tris[o] / n; cy += tris[o + 1] / n; cz += tris[o + 2] / n;
            }
            const r = j => rnd(seed, i * 13 + j + 500), dist = Math.hypot(cx, cz), out = Math.min(1, dist / reach);
            // Which way is inward: toward the building's middle; for what stands in the middle, any way.
            const a = dist > 0.25 ? Math.atan2(-cz, -cx) : r(0) * Math.PI * 2, ix = Math.cos(a), iz = Math.sin(a);
            let delay, rest, go, side, tip, ax, az, yaw;
            if (high) {
                // The roof: held a moment, then down from the middle outward, each chunk turning its own
                // way. (Not held long: over a tall tower a roof that waits hangs in the air above a heap.)
                delay = 0.10 + r(1) * 0.16 + 0.12 * out;
                rest = 0.45 + r(2) * 0.50 + 0.45 * (1 - out);     // on top of the heap, not under it
                go = dist * r(3) * 0.25; side = (r(4) - 0.5) * 0.7;
                const t = r(5) * Math.PI * 2; ax = Math.cos(t); az = Math.sin(t);
                tip = (r(6) - 0.5) * 1.6; yaw = (r(7) - 0.5) * 1.0;
            } else {
                // A wall: its top goes first; every chunk tips inward (its top toward the middle) and falls there.
                delay = 0.04 + r(1) * 0.16 + 0.30 * (1 - Math.min(1, cy / top));
                rest = 0.12 + r(2) * 0.30 + 0.35 * (1 - out);
                go = dist * (0.25 + r(3) * 0.40); side = (r(4) - 0.5) * 0.6;
                ax = iz; az = -ix;
                tip = 1.0 + r(6) * 0.7; yaw = (r(7) - 0.5) * 0.8;
            }
            // A large chunk of wall would stand out of the heap like a tooth. It comes to rest
            // lower, the larger it is, most of it in the ground: what shows of it is rubble of the
            // size of the rest, and the heap stays low enough for the roof to lie on top of it.
            if (!high) {
                let reachOut = 0;
                for (let k = 0; k < n; k++) reachOut = Math.max(reachOut, Math.hypot(positions[k * 3] - cx, positions[k * 3 + 1] - cy, positions[k * 3 + 2] - cz));
                rest = Math.min(rest, 1.25 - reachOut);
            }
            rest = Math.min(cy, rest);
            const dur = Math.max(high ? 0.4 : 0.5, Math.sqrt(2 * (cy - rest) / 9)) * (1 + r(8) * 0.15);
            return { p: s.p, mesh: { positions, normals, uvs, indices }, high, c: [cx, cy, cz], delay, dur, rest,
                mx: ix * go - iz * side, mz: iz * go + ix * side, ax, az, tip, yaw };
        });
    };
    // Where a piece is t seconds after the building fell: a matrix in the building's own
    // space, written into out (sixteen numbers). It falls as things fall, faster and faster,
    // tips as it goes, lands and lies.
    EngineFx.collapseMatrix = (piece, t, out) => {
        const tt = Math.min(1, Math.max(0, (t - piece.delay) / piece.dur)), fall = tt * tt;
        const [cx, cy, cz] = piece.c, x = cx + piece.mx * tt, y = cy - (cy - piece.rest) * fall, z = cz + piece.mz * tt;
        // Turned about a level axis (ax, 0, az) by the tip, then about the upright by the yaw.
        const th = piece.tip * tt * Math.sqrt(tt), c = Math.cos(th), s = Math.sin(th), k = 1 - c, ax = piece.ax, az = piece.az;
        const r00 = c + ax * ax * k, r01 = -az * s, r02 = ax * az * k, r10 = az * s, r11 = c, r12 = -ax * s, r20 = ax * az * k, r21 = ax * s, r22 = c + az * az * k;
        const yw = piece.yaw * tt, yc = Math.cos(yw), ys = Math.sin(yw);
        // R = Ry(yaw) * Raxis(tip); rows of Ry: [yc 0 ys; 0 1 0; -ys 0 yc]
        const m00 = yc * r00 + ys * r20, m01 = yc * r01 + ys * r21, m02 = yc * r02 + ys * r22;
        const m20 = -ys * r00 + yc * r20, m21 = -ys * r01 + yc * r21, m22 = -ys * r02 + yc * r22;
        out[0] = m00; out[1] = r10; out[2] = m20; out[3] = 0;
        out[4] = m01; out[5] = r11; out[6] = m21; out[7] = 0;
        out[8] = m02; out[9] = r12; out[10] = m22; out[11] = 0;
        out[12] = x - (m00 * cx + m01 * cy + m02 * cz); out[13] = y - (r10 * cx + r11 * cy + r12 * cz); out[14] = z - (m20 * cx + m21 * cy + m22 * cz); out[15] = 1;
        return out;
    };
    // A tall arch or a ridge tile should neither pierce the sky nor hover over
    // the ruins. Use the actual turned vertices to seat the debris on the plot.
    EngineFx.SETTLED = 2;
    EngineFx.seatDebris = piece => {
        piece.dur = Math.min(piece.dur, EngineFx.SETTLED - piece.delay);
        const m = EngineFx.collapseMatrix(piece, EngineFx.SETTLED, piece.m);
        const p = piece.mesh.positions;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < p.length; i += 3) {
            const y = m[1]*p[i] + m[5]*p[i+1] + m[9]*p[i+2] + m[13];
            lo = Math.min(lo, y); hi = Math.max(hi, y);
        }
        const cap = (piece.high ? 1.28 : 0.82) + 0.32 * Math.abs(piece.yaw);
        piece.rest += Math.min(-lo - 0.025, cap - hi);
        return EngineFx.collapseMatrix(piece, EngineFx.SETTLED, m);
    };
    // How much of the heap shows: all of it, then fading at the end.
    EngineFx.breakFade = t => Math.max(0, Math.min(1, (EngineFx.BREAK_SECONDS - t) / EngineFx.BREAK_FADE));
    // First the walls release dust, then impacts spread it along the ground.
    // Sample the falling pieces once. Large buildings use the same particle budget.
    EngineFx.BREAK_DUST = [0.18, 0.78, 1.22];
    EngineFx.rubbleDust = (P, x, z, ex, ez, n, fall) => {
        for (let i = 0; i < n; i++) {
            let px = rand(-ex,ex), pz = rand(-ez,ez);
            if (fall) {
                const m = fall.world, p = fall.pieces[Math.floor((i+0.5)*fall.pieces.length/n)];
                const u = p.c[0] + (fall.dust ? p.mx : 0), v = p.c[2] + (fall.dust ? p.mz : 0);
                px = m[0]*u + m[8]*v;
                pz = m[2]*u + m[10]*v;
            }
            const a = Math.atan2(pz,px) + rand(-0.62,0.62);
            const speed = fall?.dust === 2 ? rand(0.4,1.5) : rand(2.2,5.6);
            P.emit({ x:x+px, y:rand(0.18,0.65), z:z+pz, vx:Math.cos(a)*speed, vy:rand(0.5,1.75), vz:Math.sin(a)*speed,
                life:rand(1.0,1.85), size:rand(1.45,2.4), grow:2.1, drag:1.3,
                tint:fall?.timber ? [0.76,0.63,0.43] : [0.80,0.76,0.68], alpha:0.54 });
        }
    };

    window.EngineFx = EngineFx;
})();
