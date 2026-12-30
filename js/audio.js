// Local synthesis plus a small offline bank of pre-rendered sounds.
// Own PRNG and wall clock: presentation must not consume simulation randomness/time.
class WarAudio {
    constructor(game) {
        this.game = game;
        this.enabled = false; // AudioContext needs a gesture before it may sound
        // Unmuted by default (b1023): sound starts with the first click or key press
        // unless the viewer muted it first. One-use handoff for our own scene/menu
        // navigation keeps a mute across it; a reload starts unmuted again.
        let handoff = null;
        try {
            handoff = sessionStorage.getItem('warAudioNavigation');
            sessionStorage.removeItem('warAudioNavigation');
        } catch (_) {}
        this.chosen = handoff === 'off';   // a mute (or unmute) the viewer chose themselves
        // Effects at .336 (b1023: 0.8 of b1011's .42, itself 30 % below .6); ambience
        // at half of b1011's .45.
        this.levels = {master: .45, ambience: .225, effects: .336, work: 1, movement: 1};
        try {
            const saved = JSON.parse(localStorage.getItem('warAudioLevelsV1'));
            // Moving any one slider saves all five, so an untouched effects or ambience
            // was stored at its old default. That value is read as "default", not as a
            // choice: the new default applies. A level set on purpose is kept.
            const oldDefault = {ambience: [.45], effects: [.6, .42]};
            for (const key of Object.keys(this.levels)) if (Number.isFinite(saved?.[key]) && !(oldDefault[key] || []).includes(saved[key]))
                this.levels[key] = Math.max(0, Math.min(1, saved[key]));
        } catch (_) {}
        this.seed = 0x574152;
        this.voices = new Set();
        this.cells = new Map();
        this.positions = new WeakMap();
        this.recent = [];
        this.notices = new Map(); this.eliminations = new WeakSet(); this.wonderStages = new WeakMap();
        this.diagnostics = {played:0, suppressed:{}};
        this.nextUpdate = 0;
        this.nextCrackle = 0;
        this.wasActive = false;
        this.onVisibility = () => {
            if (!this.ctx) return;
            if (document.hidden) { this.silence(); this.ctx.suspend().catch(() => {}); }
            else if (this.enabled) this.ctx.resume().catch(() => {});
        };
        document.addEventListener('visibilitychange', this.onVisibility);
        // Browsers may suspend audio across document navigation until a gesture.
        const gesture = () => {
            if(this.enabled && this.ctx?.state==='suspended') this.ctx.resume().catch(()=>{});
            else if(!this.enabled && !this.chosen) this.setEnabled(true, false).catch(()=>{});
        };
        document.addEventListener('pointerdown', gesture);
        document.addEventListener('keydown', gesture);
        if(handoff==='on') this.setEnabled(true, false).catch(()=>{});
    }

    preserveForNavigation() {
        // 'off' only for a mute the viewer chose: a page still waiting for its first
        // gesture hands on nothing, and the next page starts unmuted.
        try { sessionStorage.setItem('warAudioNavigation',this.enabled?'on':this.chosen?'off':''); } catch (_) {}
    }

    random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
    ramp(param, value, seconds = .18) {
        // Web Audio rejects NaN, Infinity and values outside a float32. Audio
        // must never let a malformed spatial value interrupt the simulation.
        if (!Number.isFinite(value) || Math.abs(value) > 3.402823466e38) {
            this.suppressed('invalidParameter'); value = 0;
        }
        if (!Number.isFinite(seconds) || seconds <= 0) seconds = .18;
        const now = this.ctx.currentTime;
        param.cancelScheduledValues(now);
        param.setTargetAtTime(value, now, seconds);
    }
    setLevel(key, value) {
        if (!Object.hasOwn(this.levels, key)) return;
        const n = Number(value);
        if (!Number.isFinite(n)) return;
        this.levels[key] = Math.max(0, Math.min(1, n));
        try { localStorage.setItem('warAudioLevelsV1', JSON.stringify(this.levels)); } catch (_) {}
        if (this.ctx) {
            this.ramp(this.ambience.gain, this.levels.ambience);
            this.ramp(this.effects.gain, this.levels.effects * 2);
            if (this.workBus) this.ramp(this.workBus.gain, this.levels.work);
            if (this.moveBus) this.ramp(this.moveBus.gain, this.levels.movement);
            this.ramp(this.master.gain, this.active() ? this.levels.master : 0);
        }
    }

    // `chosen`: the viewer's own switch. The default start on the first gesture is not
    // one, so it never overrides a mute the viewer set before it.
    // `onChange` (set by the page) hears every switch, the first click's unmute too: the
    // speaker and the Mute box showed "muted" while it played, until someone touched them.
    async setEnabled(value, chosen = true) {
        try { await this.switchTo(value, chosen); }
        finally { try { this.onChange?.(); } catch (_) {} }
    }
    async switchTo(value, chosen) {
        if (chosen) this.chosen = true;
        this.enabled = !!value;
        if (!this.enabled) { if (this.ctx) { this.silence(); await this.ctx.suspend(); } return; }
        try {
            if (!this.ctx) this.init();
            await this.ctx.resume();
            if (!this.enabled) await this.ctx.suspend();
            if (this.enabled && this.ctx.state !== 'running') throw Error('Audio unavailable');
        } catch (error) {
            this.enabled = false;
            if (this.ctx) this.silence();
            throw error;
        }
    }

    init() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw Error('Web Audio unavailable');
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain(); this.master.gain.value = 0;
        // Peak control is a safety net, not a replacement for quiet source levels.
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -9; this.limiter.knee.value = 6;
        this.limiter.ratio.value = 12; this.limiter.attack.value = .003; this.limiter.release.value = .15;
        // 50% master volume now matches the previous 100% level.
        this.outputGain = this.ctx.createGain(); this.outputGain.gain.value = 8;
        this.master.connect(this.outputGain); this.outputGain.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);
        this.ambience = this.ctx.createGain(); this.effects = this.ctx.createGain();
        // Extra effects boost only; ambience retains its existing volume scale.
        this.ambience.gain.value = this.levels.ambience; this.effects.gain.value = this.levels.effects * 2;
        this.ambience.connect(this.master); this.effects.connect(this.master);
        // Work (chopping, harvesting, mining, building) and movement (footsteps, hooves)
        // each get a bus of their own, inside ambience and effects, so either can be
        // turned down alone (review #12).
        this.workBus = this.ctx.createGain(); this.workBus.gain.value = this.levels.work; this.workBus.connect(this.ambience);
        this.moveBus = this.ctx.createGain(); this.moveBus.gain.value = this.levels.movement; this.moveBus.connect(this.effects);
        // No synthesis on the click that unmutes (review #12). Making all 116 sounds here
        // froze the page for ~3.4 s. Each variant is now made the first time it is played
        // (or in idle time, see warm), from the PRNG state it would have started from in
        // the old eager order, so every sound is bit-identical to before.
        this.buffers = {};
        for (const kind of WarAudio.KINDS) this.buffers[kind] = this.lazyVariants(kind);
        this.seed = WAR_AUDIO_SEEDS.after;   // what play draws from, exactly as before
        this.noticeTurn = {};
        this.wind = null; this.fire = null;
        // The ambience loops a moment later, off the click (they fade in anyway).
        setTimeout(() => this.startAmbience(), 0);
    }
    startAmbience() {
        if (!this.ctx || this.wind) return;
        this.wind = this.loop('wind', 850);
        this.fire = this.loop('fire', 2300);
        this.warm();
    }

    decodeSample(encoded) {
        const pcm=atob(encoded);
        const buffer=this.ctx.createBuffer(1,pcm.length/2,24000);
        const out=buffer.getChannelData(0);
        for(let i=0;i<out.length;i++) {
            const word=pcm.charCodeAt(2*i) | (pcm.charCodeAt(2*i+1)<<8);
            out[i]=(word<<16>>16)/32768;
        }
        return buffer;
    }

    // Four turns per sound. The age call shares one buffer across all turns.
    lazyVariants(kind) {
        const made = [], variants = [];
        const structural=['timber','stone','frame','collapse','wonderLost'].includes(kind)||kind in WarAudio.SMALL;
        // Keep the original generators for standalone builds and seed audits.
        const samples=typeof WAR_AUDIO_SAMPLES!=='undefined' && WAR_AUDIO_SAMPLES[kind];
        const slot=i=>samples ? i%samples.length : i;
        for (let i = 0; i < 4; i++) Object.defineProperty(variants, i, { enumerable: true,
            get: () => {
                if(samples)return made[slot(i)] ??= this.decodeSample(samples[slot(i)]);
                return made[i] ??= structural ? this.makeStructure(kind,i) : kind in WarAudio.NATURE ? this.makeNature(kind,i) : this.seeded(WAR_AUDIO_SEEDS[kind][i], () => this.makeBuffer(kind));
            } });
        Object.defineProperty(variants, 'ready', { value: i => !!made[slot(i)] });
        return variants;
    }
    // Run fn from a given PRNG state and put the running state back afterwards, so
    // making a buffer late never changes what play draws next.
    seeded(seed, fn) {
        const saved = this.seed;
        this.seed = seed;
        try { return fn(); } finally { this.seed = saved; }
    }
    // Make the rest while the page is idle, announcements first: one buffer per slice,
    // so no single frame pays for more than one sound.
    warm() {
        const order = ['start','command','commandAction','built','research','trained','warning','elimination','chop','mine','wonderLost','victory','defeat','ageUp','underAttack'];
        const queue = [];
        for (const kind of order.concat(WarAudio.KINDS.filter(k => !order.includes(k)))) {
            if (!this.buffers[kind]) continue;
            for (let i = 0; i < 4; i++) queue.push([kind, i]);
        }
        if (typeof requestIdleCallback !== 'function') return;   // no idle time to use: first use makes them
        const idle = cb => requestIdleCallback(cb, { timeout: 1500 });
        const next = () => {
            if (!this.ctx || !this.enabled) return;   // muted: what is missing is made on first use
            const item = queue.shift();
            if (!item) return;
            const [kind, i] = item;
            // Warming is a courtesy: if a device refuses, the sound is made on first use.
            try { if (!this.buffers[kind].ready(i)) void this.buffers[kind][i]; } catch (e) { return; }
            idle(next);
        };
        idle(next);
    }

    // The PRNG state each buffer begins from, in the order the old eager init made them:
    // four variants of every kind, then the wind and fire loops, then what was left for
    // play. With these, any buffer can be made on its own, later, and come out
    // bit-identical (review #12). tests/audio-lazy.test.cjs regenerates this table and
    // fails if WAR_AUDIO_SEEDS no longer matches it.
    recordSeeds() {
        const table = {};
        this.seed = WarAudio.SEED0;
        for (const kind of WarAudio.SEEDED) {
            table[kind] = [];
            for (let i = 0; i < 4; i++) { table[kind].push(this.seed); this.makeBuffer(kind); }
        }
        table.wind = this.seed; this.makeBuffer('wind');
        table.fire = this.seed; this.makeBuffer('fire');
        table.after = this.seed;
        return table;
    }
    static get KINDS() { return [...WarAudio.SEEDED,'timber','frame',...Object.keys(WarAudio.SMALL),...WarAudio.CALLS]; }
    // The living background's single sounds; surf and crickets are loops (startNature).
    static get CALLS() { return ['sparrow','thrush','owl','gust']; }
    static get SEED0() { return 0x574152; }
    static get SEEDED() { return ['step','snow','gravel','hoof','hoofSnow','hoofGravel','bow','crossbow','impact','steel','stone','crackle','chop','harvest','mine','build','built','research','trained','collapse','wonderLost','heal','command','commandAction','start','elimination','victory','defeat','warning','ageUp','underAttack']; }

    // Physical foley synthesis for building impacts and collapses ("Heavy Beam & Crumbled Mortar"),
    // shaped through the same two-stage softTexture low-pass filter and sin^2 onset grammar as
    // chop, mine, impact and steel so structural events sit naturally inside the diorama soundstage.
    static get LANDING() { return .86; }
    // Bows and crossbows play 20 % lower (asp67, b1422). Structural hits and collapses are
    // synthesized natively at 1.0x so transients stay crisp without playback pitch-stretching.
    static pitchOf(kind) {
        return ['bow','crossbow'].includes(kind)?.8:1;
    }
    makeStructure(kind,variant) {
        const wood=kind==='timber', wonder=kind==='wonderLost', small=WarAudio.SMALL[kind];
        const fall=kind==='collapse'||kind==='frame'||wonder, heavy=fall&&kind!=='frame';
        const R=24000, TAU=2*Math.PI;
        const seconds=small?small.seconds:fall?(wonder?2.40:heavy?2.02:1.76):.22;
        const buffer=this.ctx.createBuffer(1,Math.round(seconds*R),R);
        const out=buffer.getChannelData(0);
        let seed=((0xB3079E47+variant*51347+kind.length*1129)>>>0)||1;
        const rnd=()=>{
            seed^=seed<<13; seed^=seed>>>17; seed^=seed<<5;
            return (seed>>>0)/4294967296;
        };
        const range=(a,b)=>a+(b-a)*rnd();
        const p=range(.93,1.06)*(wonder?.86:1);
        const onset=(j,attN)=>{
            if(j>=attN)return 1;
            const s=Math.sin((j/attN)*Math.PI*.5);
            return s*s;
        };

        // Broadband sculpted noise burst with soft sin^2 onset (unpitched earth mass, dust, rubble).
        function noiseBurst(at,amp,life,loHz,hiHz,attack=.003,hiEndHz=hiHz,rough=0) {
            if(!amp||at<0)return;
            const start=Math.floor(at*R), end=Math.min(out.length,start+Math.ceil(life*R*6));
            if(start>=out.length)return;
            const dec=Math.exp(-1/(life*R)), attN=Math.max(1,attack*R);
            const kl=1-Math.exp(-TAU*loHz/R), span=Math.max(1,end-start);
            let l1=0, l2=0, h1=0, h2=0, env=amp, mod=0, mod2=0;
            for(let i=start;i<end;i++){
                const u=(i-start)/span, hi=hiHz+(hiEndHz-hiHz)*u;
                const kh=1-Math.exp(-TAU*hi/R), n=rnd()*2-1;
                l1+=kh*(n-l1); l2+=kh*(l1-l2);
                h1+=kl*(l2-h1); h2+=kl*(l2-h1-h2);
                let y=(l2-h1)-h2*.5;
                if(rough>0){
                    mod+=.014*((rnd()*2-1)-mod);
                    mod2+=.0035*((rnd()*2-1)-mod2);
                    const m=Math.max(.08,1+rough*(mod*3.8+mod2*2.4));
                    y*=m*m;
                }
                out[i]+=y*env*onset(i-start,attN);
                env*=dec;
            }
        }
        // Heavily damped inharmonic modal cluster (rigid wood bar / dense stone, never low drum modes).
        function rigidBody(at,amp,freqs,gains,decays,attack=.0025) {
            if(!amp||at<0)return;
            const start=Math.floor(at*R);
            if(start>=out.length)return;
            const attN=Math.max(1,attack*R);
            for(let m=0;m<freqs.length;m++){
                const f=freqs[m];
                if(f>9000||f<210)continue;
                const life=decays[m], a0=amp*gains[m];
                const end=Math.min(out.length,start+Math.ceil(life*R*5.5));
                const w=TAU*f/R, loss=Math.exp(-1/(life*R)), ph=rnd()*TAU;
                let a=Math.sin(ph)*a0, b=Math.sin(ph-w)*a0/loss;
                const h=2*Math.cos(w)*loss, g=loss*loss;
                for(let j=start;j<end;j++){
                    const next=h*a-g*b; b=a; a=next;
                    out[j]+=next*onset(j-start,attN);
                }
            }
        }
        // Warm wood fiber fracture snap (band-limited with sin^2 onset so it never crackles like static).
        function fiberSnap(at,amp,bright=1) {
            if(!amp||at<0)return;
            const start=Math.floor(at*R), len=Math.min(out.length-start,Math.ceil(.018*R));
            if(len<=6||start<0)return;
            const hi=Math.min(4200,2400*bright);
            const kh=1-Math.exp(-TAU*hi/R), kl=1-Math.exp(-TAU*280/R);
            const dec=Math.exp(-1/(range(.0022,.0045)*R)), attN=Math.max(1,.0018*R);
            let lp=0, lp2=0, hp=0, env=amp;
            const sign=rnd()<.5?1:-1;
            for(let i=0;i<len;i++){
                const raw=(i<8?sign*(1-i*.11)*1.2:0)+(rnd()*2-1)*.75;
                lp+=kh*(raw-lp); lp2+=kh*(lp-lp2); hp+=kl*(lp2-hp);
                out[start+i]+=(lp2-hp)*env*onset(i,attN);
                env*=dec;
            }
        }
        function splinterBurst(at,amp,count,span,bright=1) {
            for(let i=0;i<count;i++){
                const u=rnd()**1.45;
                fiberSnap(at+u*span,amp*(.42+.68*rnd())*(1-.45*u),bright*range(.84,1.18));
            }
            noiseBurst(at,amp*.24,Math.max(.014,span*.48),320,2200*bright,.003,950);
        }
        function plankSlap(at,amp,pitch=1,big=false) {
            noiseBurst(at,amp*.78,big?.014:.008,big?180:280,2100,.0028,820);
            if(big)noiseBurst(at,amp*.90,.026,65,300,.0035,140);
            else noiseBurst(at,amp*.48,.015,130,480,.0025,210);
            const b=(big?275:355)*pitch*range(.92,1.08);
            rigidBody(at,amp*.62,
                [b,b*1.48,b*2.74,b*3.92,b*5.38],
                [.52,.64,.44,.24,.12],
                [.013,.010,.0070,.0048,.0032],.0028);
        }
        function timberStrain(at,amp,dur,pitch=1) {
            let t=at;
            const end=at+dur;
            while(t<end){
                const u=(t-at)/Math.max(.001,dur), env=Math.sin(u*Math.PI);
                const a=amp*(.35+.65*env)*range(.55,1.12);
                fiberSnap(t,a*.68,.72*pitch);
                const f=310*pitch*(.88+.24*u)*range(.92,1.08);
                rigidBody(t,a*.42,[f,f*1.62,f*2.84],[.58,.44,.22],[.010,.007,.0045],.0022);
                t+=range(.008,.021)*(1.22-.60*u);
            }
        }
        function stoneClick(at,amp,pitch=1,mass=.4) {
            noiseBurst(at,amp*.76,.011,280,1850,.0022,720);
            noiseBurst(at,amp*.42,.0045,950,3600,.0018,1500);
            if(mass>0)noiseBurst(at,amp*mass*1.05,.020+mass*.018,65,290,.003,135);
            const b=540*pitch*range(.91,1.10);
            rigidBody(at,amp*.56,
                [b,b*1.37,b*1.84,b*2.49,b*3.21,b*4.18],
                [.48,.58,.52,.36,.24,.14],
                [.0072,.0060,.0048,.0036,.0026,.0018],.0022);
        }
        function stoneGrind(at,amp,dur,pitch=1) {
            noiseBurst(at,amp*.58,dur*.46,240*pitch,1700*pitch,dur*.20,700,1.15);
            const n=Math.max(4,Math.floor(dur*30));
            for(let i=0;i<n;i++){
                const u=rnd();
                noiseBurst(at+u*dur,amp*.24*Math.sin(u*Math.PI)*range(.4,1),range(.0025,.0055),650,3000,.0015,1200);
            }
        }
        function bouncePiece(at,amp,isStone,pitch=1,dropDt=.11,bounces=4) {
            let t=at, a=amp, dt=dropDt;
            const restitution=isStone?range(.54,.65):range(.58,.69);
            for(let b=0;b<=bounces;b++){
                if(t>=out.length/R-.02||a<.02)break;
                const bp=pitch*(1+b*.045)*range(.96,1.04);
                if(isStone)stoneClick(t,a,bp,b===0?.55:.16);
                else plankSlap(t,a,bp,b===0&&amp>.45);
                t+=dt; dt*=restitution; a*=range(.48,.64);
            }
        }
        function gritShower(at,amp,dur,count,isStone,hiStart=3100) {
            noiseBurst(at,amp*.26,dur*.48,isStone?340:260,hiStart,Math.min(.045,dur*.18),isStone?780:640,.65);
            for(let i=0;i<count;i++){
                const u=rnd()**1.6, t=at+u*dur, a=amp*(1-u*.72)*range(.25,.88);
                if(isStone)stoneClick(t,a*.34,range(1.2,1.9),0);
                else fiberSnap(t,a*.42,range(.72,1.12));
            }
        }

        if(small){
            if(kind==='sling'){
                // A miniature engine lets go: the frame takes the strain, the arm swings
                // through a little air, claps on its stop, and the pins rattle once.
                timberStrain(.004,.24,.12,.98*p);
                noiseBurst(.10,.20,.055,170,780,.060,300,.35);
                plankSlap(.205*(2-p),.86,.86*p,true);
                noiseBurst(.207,.50,.030,62,250,.005,115);
                bouncePiece(.262,.20,false,1.22*p,.062,2);
                bouncePiece(.300,.10,false,1.55*p,.050,1);
            }else if(kind==='boulder'){
                // A pebble-sized boulder comes down: one dull knock, a crumble, two small bounces.
                noiseBurst(.002,1.20,.034,58,250,.0040,112);
                stoneClick(.002,.92,.70*p,.72);
                stoneClick(.017,.40,.98*p,.20);
                gritShower(.026,.26,.24,9,true,2300);
                bouncePiece(.098,.30,true,1.12*p,.082,2);
            }else{
                // A figure tips over in the grass: cloth and body, a tap of the wooden shield,
                // the grass closing. Nothing else: no voice, no blow.
                noiseBurst(.002,.85,.026,72,300,.0070,130);
                noiseBurst(.004,.40,.022,180,640,.0080,300);
                plankSlap(range(.060,.078),.20,.98*p);
                plankSlap(range(.118,.140),.085,1.12*p);
                noiseBurst(.050,.055,.050,320,1100,.025,600);
            }
        }else if(!fall){
            if(wood){
                // Compact, soft-edged timber wall strike matching chop/impact diorama warmth.
                noiseBurst(.002,1.25,.034,58,240,.0042,110);
                noiseBurst(.002,.72,.015,160,920,.0032,360);
                const b=255*p*range(.94,1.06);
                rigidBody(.002,.52,[b,b*1.46,b*2.32,b*3.48],[.58,.52,.30,.12],[.013,.010,.0065,.004],.0038);
                fiberSnap(.007,.24,.55*p);
            }else{
                // Compact, solid masonry strike matching mine/chop diorama warmth (no static tail).
                noiseBurst(.002,1.05,.028,65,280,.0032,125);
                stoneClick(.002,1.02,.90*p,.55);
                bouncePiece(range(.040,.058),.22,true,range(1.18,1.50)*p,range(.042,.058),2);
            }
        }else{
            // Three syncFall sections: 0..0.16s strain, 0.16..0.58s shift, 0.58s+ cave-in at LANDING (0.86s).
            if(heavy){
                noiseBurst(.006,.28,.062,62,280,.010,130,.55);
                stoneClick(.008,.36,.92*p,.38);
                stoneGrind(.018,.26,.13,.90*p);
            }else{
                timberStrain(.008,.36,.13,.88*p);
                splinterBurst(.038,.36,5,.045,.88*p);
            }
            if(heavy){
                stoneGrind(.18,.32,.30,.86*p);
                noiseBurst(.22,.22,.22,72,380,.05,170,.75);
                gritShower(.24,.24,.34,12,true,3000);
                bouncePiece(.30,.28,true,range(.95,1.28)*p,.088,3);
            }else{
                timberStrain(.18,.38,.19,.86*p);
                splinterBurst(.34,.42,6,.065,.88*p);
                plankSlap(.37,.32,.90*p,true);
                gritShower(.36,.18,.20,8,false,2500);
            }
            noiseBurst(.68,heavy?.34:.26,.20,64,heavy?420:350,.06,185,.8);
            if(heavy)stoneGrind(.70,.30,.16,.82*p);
            else splinterBurst(.75,.44,7,.095,.88*p);

            function caveIn(t0,gain,span) {
                noiseBurst(t0,gain*(heavy?1.65:1.25),heavy?.14:.105,56,heavy?280:310,.007,115,.68);
                noiseBurst(t0+.015,gain*(heavy?1.05:.84),span*.64,160,heavy?1150:1020,.016,340,.95);
                if(heavy){
                    for(let i=0;i<6;i++){
                        const t=t0+(i**1.35)*.032+range(0,.014);
                        stoneClick(t,gain*(1.25-i*.11),range(.76,1.18)*p,.72);
                    }
                    for(let i=0;i<6;i++){
                        const t=t0+.03+(rnd()**1.35)*span*.72;
                        bouncePiece(t,gain*range(.46,.84),true,range(.78,1.38)*p,range(.075,.16),4);
                    }
                    gritShower(t0+.02,gain*.68,span*1.45,26,true,3100);
                }else{
                    splinterBurst(t0,gain*1.18,12,.13,.88*p);
                    for(let i=0;i<5;i++){
                        const t=t0+(i**1.3)*.030+range(0,.014);
                        plankSlap(t,gain*(1.15-i*.13),range(.78,1.18)*p,true);
                    }
                    for(let i=0;i<5;i++){
                        const t=t0+.04+(rnd()**1.3)*span*.70;
                        bouncePiece(t,gain*range(.46,.82),false,range(.80,1.32)*p,range(.078,.155),3);
                    }
                    gritShower(t0+.03,gain*.46,span*1.32,16,false,2500);
                }
            }
            caveIn(WarAudio.LANDING,1,heavy?.56:.44);
            if(wonder){
                stoneGrind(WarAudio.LANDING+.20,.48,.18,.78*p);
                caveIn(WarAudio.LANDING+.36,.92,.62);
            }
            const settleAt=WarAudio.LANDING+(wonder?.98:.60);
            gritShower(settleAt-.06,heavy?.30:.20,wonder?.56:.38,heavy?16:10,heavy,2900);
            bouncePiece(settleAt+.04,.28,heavy,range(1.05,1.45)*p,range(.070,.105),4);
        }

        // Short dry outdoor courtyard early reflections matching the game's miniature distance.
        const dry=out.slice();
        for(const [ms,lvl,lp] of [[6.4,.08,.36],[14.8,.055,.28],[26.2,.032,.20]]){
            const off=Math.round(ms*R/1000); let prev=0;
            for(let i=off;i<out.length;i++){ prev+=lp*(dry[i-off]-prev); out[i]+=prev*lvl; }
        }
        // Pass through the exact same two-stage softTexture low-pass filter as chop, mine,
        // impact and steel (muffled + smooth), plus a gentle 48 Hz DC/sub high-pass.
        const cutoff=small?small.cutoff:fall?(heavy?.36:.30):wood?.25:.38;
        const khp=1-Math.exp(-TAU*48/R);
        let hp=0, muffled=0, smooth=0;
        for(let i=0;i<out.length;i++){
            hp+=khp*(out[i]-hp); const x=out[i]-hp;
            muffled+=cutoff*(x-muffled); smooth+=cutoff*(muffled-smooth);
            out[i]=smooth;
        }
        let peak=0; for(const x of out)peak=Math.max(peak,Math.abs(x));
        if(peak>1e-6){
            const drive=fall?1.42:1.18;
            for(let i=0;i<out.length;i++){
                out[i]=Math.tanh(out[i]*drive/peak)*Math.min(1,(out.length-1-i)/(.018*R))*onset(i,16);
            }
        }
        // Perceptual loudness matching across all four variants.
        const bass=1-Math.exp(-TAU*160/R), treble=1-Math.exp(-TAU*1800/R);
        let lo=0, mid=0, energy=0; peak=0;
        for(let i=0;i<out.length;i++){
            const v=out[i];
            lo+=bass*(v-lo); mid+=treble*(v-mid);
            energy+=(v*.42+(v-lo)*.62+(v-mid)*.36)**2;
            peak=Math.max(peak,Math.abs(v));
        }
        const target=small?small.target:fall?(wonder?.034:heavy?.028:.024):wood?.0072:.0082;
        const peakCap=small?small.peak:fall?(wonder?.35:heavy?.33:.31):wood?.135:.155;
        const gain=Math.min(target/(Math.sqrt(energy/R)||1),peakCap/(peak||1));
        for(let i=0;i<out.length;i++)out[i]*=gain;
        // Round off isolated sample spikes, keeping hits strictly below the anti-click slew ceiling.
        const limit=fall?.062:.034;
        for(let pass=0;pass<24;pass++){
            let worst=0;
            for(let i=1;i<out.length;i++){
                const delta=out[i]-out[i-1];
                if(Math.abs(delta)>limit){
                    worst=Math.max(worst,Math.abs(delta));
                    const half=(delta-Math.sign(delta)*limit)*.5;
                    out[i]-=half; out[i-1]+=half;
                }
            }
            if(worst<limit+.0003)break;
        }
        out[0]=0;
        if(fall){
            // Short fades at the two syncFall joins protect against residual filter tails.
            for(const cut of [.16,.58]){
                const n=Math.round(cut*R);
                for(let i=0;i<144&&n-1-i>=0;i++)out[n-1-i]*=i/144;
            }
        }
        return buffer;
    }

    // The small wooden and stone cues, made by makeStructure like every other blow. The filter
    // openings are the ones their neighbours have: sling as a falling wooden frame, boulder as
    // a falling stone house, the fallen as a knock on timber.
    static get SMALL() { return {
        sling:{seconds:.62,cutoff:.30,target:.0066,peak:.120},
        boulder:{seconds:.50,cutoff:.36,target:.0084,peak:.145},
        fallen:{seconds:.36,cutoff:.22,target:.0036,peak:.066}}; }

    // The two gentle low-pass stages of the everyday sounds, for a finished buffer.
    softTexture(data,cutoff) {
        let muffled=0,smooth=0;
        for(let i=0;i<data.length;i++){muffled+=cutoff*(data[i]-muffled);smooth+=cutoff*(muffled-smooth);data[i]=smooth;}
        return data;
    }
    // The living background. Every one of them goes through softTexture and begins and ends
    // on the same sin^2 slope as the rest of the diorama.
    static get NATURE() { return {
        surf:{seconds:24,cutoff:.30,loop:true},gust:{seconds:6,cutoff:.19},crickets:{seconds:12,cutoff:.50,loop:true},
        sparrow:{seconds:1.1,cutoff:.50},thrush:{seconds:1.8,cutoff:.50},owl:{seconds:2.4,cutoff:.32}}; }
    makeNature(kind,variant=0) {
        const rate=24000, TAU=2*Math.PI, spec=WarAudio.NATURE[kind];
        let seed=((0x51F15EED+variant*7919+kind.length*104729+kind.charCodeAt(0)*31)>>>0)||1;
        const rnd=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};
        const range=(a,b)=>a+(b-a)*rnd(), slope=u=>Math.sin(Math.max(0,Math.min(1,u))*Math.PI/2)**2;
        const buffer=this.ctx.createBuffer(1,Math.round(spec.seconds*rate),rate), data=buffer.getChannelData(0), n=data.length;
        // A note with a soft start and a soft end, sliding from one pitch to another.
        const note=(at,length,f0,f1,amp,trill=0)=>{
            const from=Math.round(at*rate), m=Math.round(length*rate);let phase=0;
            for(let i=0;i<m;i++){
                const j=spec.loop?(from+i)%n:from+i;if(j>=n)break;
                const u=i/m, wave=trill?Math.sin(TAU*trill*i/rate):0;
                phase+=TAU*(f0+(f1-f0)*u*u+wave*45)/rate;
                data[j]+=Math.sin(phase)*amp*slope(u/.30)*slope((1-u)/.45)*(trill?.7+.3*wave:1);
            }
        };
        // Slow values, given for a time in seconds, read back for a sample.
        const curve=at=>{
            const knots=[],now=[0,0];for(let i=0;i<=Math.ceil(n/64);i++)knots.push(at(i*64/rate));
            return i=>{const j=i>>6,u=(i&63)/64,a=knots[j],b=knots[j+1];now[0]=a[0]+(b[0]-a[0])*u;now[1]=a[1]+(b[1]-a[1])*u;return now;};
        };
        if(kind==='surf'){
            // A sea the size of a table: small waves run up, turn and draw back over the sand.
            const waves=[];for(let t=0;t<spec.seconds-3;t+=range(5.6,7.6))waves.push([t,range(.6,1)]);
            // The slopes are worked out sixty-four samples apart and joined by lines: nobody
            // hears the difference, and it takes a tenth of the time.
            const swell=curve(t=>{
                let run=.13,hiss=.03;
                for(const [at,size] of waves)for(const wrap of [0,spec.seconds]){
                    const u=t-at+wrap;if(u<0||u>9)continue;
                    run+=size*(u<2.2?slope(u/2.2)**1.6:Math.exp(-(u-2.2)/1.3))*.62;
                    hiss+=size*slope((u-1.9)/1.0)*Math.exp(-Math.max(0,u-2.9)/1.7)*.40;
                }
                return [run,hiss];
            });
            let low=0,deep=0,cut=0;
            for(let i=0;i<n;i++){
                const noise=rnd()*2-1,[run,hiss]=swell(i);
                low+=.085*(noise-low);deep+=.012*(low-deep);cut+=.20*(noise-cut);
                data[i]=(low-deep)*1.25*run+(noise-cut)*.34*hiss;
            }
        }else if(kind==='gust'){
            const top=range(330,560),blow=curve(t=>{
                const u=t*rate/n,e=slope(u/.45)*slope((1-u)/.55);
                return [1-Math.exp(-TAU*(130+top*e*(1+.12*Math.sin(u*19+variant)))/rate),e];
            });
            let a=0,b=0;
            for(let i=0;i<n;i++){
                const noise=rnd()*2-1,[k,e]=blow(i);
                a+=k*(noise-a);b+=k*.22*(a-b);data[i]=(a-b)*e;
            }
        }else if(kind==='crickets'){
            for(let c=0;c<3;c++){
                const f=range(3300,3900),step=spec.seconds/Math.round(spec.seconds*range(1.3,1.9)),off=rnd()*step,amp=range(.35,1);
                for(let k=0;k<Math.round(spec.seconds/step);k++)for(let q=0;q<3;q++)note(off+k*step+q*.036,.026,f,f*.985,amp*(.75+.12*q));
            }
        }else if(kind==='sparrow'){
            let t=.02;const f=range(2700,3300);for(let k=3+Math.floor(rnd()*3);k>0&&t<spec.seconds-.12;k--){const g=f*range(.88,1.12),l=range(.050,.085);note(t,l,g,g*range(.82,1.10),range(.6,1));t+=l+range(.045,.11);}
        }else if(kind==='thrush'){
            let t=.02;const f=range(1700,2100);for(let k=3+Math.floor(rnd()*2);k>0&&t<spec.seconds-.3;k--){const g=f*range(.84,1.20),l=range(.14,.26);note(t,l,g,g*range(.86,1.14),range(.6,1),rnd()<.35?range(18,26):0);t+=l+range(.07,.16);}
        }else for(const [at,length,amp] of [[.03,.36,.8],[.86,.15,.45],[1.08,.13,.42],[1.30,.62,1]])note(at,length,338,322,amp);
        this.softTexture(data,spec.cutoff);
        let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v));
        for(let i=0;i<n;i++)data[i]*=.35/(peak||1)*(spec.loop?1:Math.min(1,(n-1-i)/(.018*rate)));
        if(spec.loop&&kind==='surf'){const seam=2400;for(let i=0;i<seam;i++){const u=i/seam;data[n-seam+i]=data[n-seam+i]*(1-u)+data[i]*u;}buffer._loopStart=seam/rate;}
        return buffer;
    }

    // How the air takes the edge off a sound on its way: a shelf that only ever turns the
    // highs down, by nothing beside the camera and by up to 13 dB at the edge of hearing.
    static airShelf(near) { return -13*(1-Math.sqrt(Math.max(0,Math.min(1,near)))); }
    static get AIR_HZ() { return 1300; }

    // Only on a destruction. Keep the impact and each bouncing fragment intact.
    // The animation uses real seconds even during accelerated games and replays.
    // Heard seconds times `pitch`, the rate it is played at, are seconds in the buffer.
    syncFall(buffer,point,pitch) {
        const landing=this.game.renderer?.collapseLanding?.(point);
        if(!Number.isFinite(landing))return buffer;
        const rate=buffer.sampleRate, src=buffer.getChannelData(0);
        const shift=Math.round((Math.max(.66,Math.min(2,landing))-WarAudio.LANDING)*pitch*rate);
        if(!shift)return buffer;
        const result=this.ctx.createBuffer(1,src.length+shift,rate),out=result.getChannelData(0);
        const first=Math.round(.16*pitch*rate),second=Math.round(.58*pitch*rate);
        out.set(src.subarray(0,first));
        // For a short fall, the leading silence in the landing section
        // overlaps the end of the quiet strain. Fade that join too.
        out.set(src.subarray(first,second),first+Math.round(Math.max(0,shift)*.5));
        if(shift<0)for(let i=0;i<144;i++)out[second+shift-1-i]*=i/144;
        out.set(src.subarray(second),second+shift);
        return result;
    }

    timber(building) {
        // The resimulation worker has no renderer. Match EngineFx.timber there.
        return typeof EngineFx!=='undefined' && EngineFx.timber ? EngineFx.timber(building)
            : building.age==='stone'||building.age==='neolithic'||building.type==='farm';
    }

    makeBuffer(kind) {
        // Only the eager seed audit takes this path. These retired generators
        // consumed a pitch draw plus one draw per sample. Keep every other
        // sound's seed (including all horns) exactly where it was.
        const oldDuration={stone:.33,collapse:1.15,wonderLost:1.6}[kind];
        if(oldDuration){
            const variant=WAR_AUDIO_SEEDS[kind].indexOf(this.seed);
            for(let i=0;i<=Math.ceil(24000*oldDuration);i++)this.random();
            return this.makeStructure(kind,Math.max(0,variant));
        }
        if(kind==='timber'||kind==='frame')return this.makeStructure(kind,0);
        const rate = 24000;
        // Event fanfares share the horn timbre but have their own higher register
        // and rhythm. Routine completion calls retain their established phrasing.
        const fanfare={
            start:{notes:[392,587,392,587],beats:[1,1.25,1,1.25],duration:1.15},
            elimination:{notes:[440,392,330],beats:[.8,.8,1.5],duration:.9},
            victory:{notes:[494,494,494,784],beats:[1.4,.6,.6,1.4],duration:1.24},
            defeat:{notes:[440,392,330,294],beats:[1,.65,.85,1.8],duration:1.35},
            // A rising call for a new age; a low, urgent double blast when your own are hit.
            ageUp:{notes:[262,330,392,523],beats:[.7,.7,.7,1.6],duration:1.05},
            underAttack:{notes:[196,196,147],beats:[.55,.55,1.5],duration:.95}
        }[kind];
        const duration = fanfare?.duration ?? {wind:8,fire:8,step:.28,snow:.34,gravel:.32,hoof:.28,hoofSnow:.34,hoofGravel:.32,bow:.20,crossbow:.16,impact:.24,steel:.55,crackle:.55,chop:.38,harvest:.55,mine:.18,build:.42,built:.425,research:.55,trained:.35,heal:.8,command:.65,commandAction:.65,start:.825,elimination:.6,victory:1.35,defeat:1.125,warning:.55}[kind];
        const buffer = this.ctx.createBuffer(1, Math.ceil(duration * rate), rate);
        const data = buffer.getChannelData(0);
        const softTexture = ['step','snow','gravel','hoof','hoofSnow','hoofGravel','chop','harvest','mine','bow','impact','steel','build','built','research','trained','heal','command','commandAction','start','elimination','victory','defeat','warning','ageUp','underAttack'].includes(kind);
        let low = 0, slower = 0, muffled = 0, smooth = 0;
        const pitch = .9 + this.random() * .2;
        const notes = fanfare?.notes ?? {research:[262,392],built:[196,262],trained:[294],heal:[174,220],command:[196],start:[196,262,330],elimination:[262,196],victory:[196,247,294,392],defeat:[247,196,147],warning:[220,294]}[kind];
        const brass = ['built','research','trained','start','elimination','victory','defeat','warning','ageUp','underAttack'].includes(kind);
        // Reserve a short resonant tail inside the existing announcement length.
        const hornTail=brass?Math.min(.16,duration*.20):0;
        const hornEnd=duration-hornTail;
        const brassStep=brass?hornEnd/(notes.length+.5):0;
        // Reference-informed harmonic balance, not sampled audio: a dominant body
        // with progressively weaker overtones, rather than odd-only reed colouring.
        const hornSpectrum=[1,.40,.25,.19,.095,.060,.037,.024,.015,.010];
        const fanfareBeats=fanfare?.beats.reduce((sum,beat)=>sum+beat,0);
        const hornNotes=brass?notes.map((hz,n)=>({
            phase:0, air:0, airLow:0,
            start:(fanfare?hornEnd*fanfare.beats.slice(0,n).reduce((sum,beat)=>sum+beat,0)/fanfareBeats:n*brassStep)
                +(n?(this.random()-.5)*.004:0),
            length:fanfare?hornEnd*fanfare.beats[n]/fanfareBeats-.008:null,
            attack:.030+this.random()*.010,
            strength:.93+this.random()*.12,
            tuning:1+(this.random()-.5)*.004,
            // Smooth irregular breath motion instead of repeating keyboard vibrato.
            breath:Array.from({length:Math.ceil(duration*24)+3},()=>this.random()*2-1)
        })):null;
        // Independent wood snaps, with air between them, rather than one long
        // low-passed noise hit (which resembles a muffled snare drum).
        let snapAt=0;
        const snaps=kind==='crackle'?Array.from({length:3+Math.floor(this.random()*3)},()=>{
            const snap={at:snapAt,decay:.002+this.random()*.005,level:.12+this.random()*.2};
            snapAt+=.025+this.random()*.085;return snap;
        }):[];
        for (let i = 0; i < data.length; i++) {
            const t = i / rate, noise = this.random() * 2 - 1;
            low += .12 * (noise - low); slower += .014 * (noise - slower);
            const envelope = Math.min(1, t / .006) * Math.exp(-t * 26);
            const softEnvelope = Math.sin(Math.min(1,t/.045)*Math.PI/2)**2 * Math.exp(-t*14);
            let v = 0;
            if (kind === 'wind') v = slower * 2 + low * .15;
            else if (kind === 'fire') v = (noise-low)*.025 + low*.08;
            else if (kind === 'step' || kind === 'hoof')
                v = (low*.55 + slower*.22) * softEnvelope
                    + (noise-low)*.10*Math.sin(Math.PI*t/duration)**2*Math.exp(-t*9);
            else if (kind === 'snow' || kind === 'hoofSnow')
                v = (low*.85 + slower*.45) * softEnvelope
                    + low*.25*Math.sin(Math.PI*t/duration)**2;
            else if (kind === 'gravel' || kind === 'hoofGravel') {
                const grains=.35+.65*Math.sin(t*183+Math.sin(t*71)*2)**8;
                v=(low*.55+slower*.18)*softEnvelope
                    +(noise-low)*.30*grains*Math.sin(Math.min(1,t/.018)*Math.PI/2)**2*Math.exp(-t*18);
            }
            else if (kind === 'bow') v = (low * .65 + Math.sin(t * 2 * Math.PI * (220 * pitch - 70*t)) * .035) * softEnvelope;
            else if (kind === 'crossbow') {
                // A short latch click with a muted string/body snap.
                const latch=Math.sin(Math.min(1,t/.002)*Math.PI/2)**2;
                v=latch*((noise-low)*.20*Math.exp(-t*150)
                    +Math.sin(2*Math.PI*1850*pitch*t)*.11*Math.exp(-t*95)
                    +Math.sin(2*Math.PI*340*pitch*t)*.07*Math.exp(-t*42));
            }
            else if (kind === 'impact') v = (low * 1.1 + slower * .3 +
                Math.sin(t * 2 * Math.PI * 210 * pitch) * .075) * softEnvelope;
            else if (kind === 'steel') {
                // Inharmonic blade resonances ring beyond the initial contact.
                // A close pair adds the slight beating of two vibrating blades.
                const strike=Math.sin(Math.min(1,t/.0015)*Math.PI/2)**2;
                v=strike*(Math.sin(2*Math.PI*2576*pitch*t)*.11*Math.exp(-t*9)
                    +Math.sin(2*Math.PI*2628.8*pitch*t)*.055*Math.exp(-t*12)
                    +Math.sin(2*Math.PI*3956.8*pitch*t)*.085*Math.exp(-t*14)
                    +Math.sin(2*Math.PI*5744*pitch*t)*.055*Math.exp(-t*21)
                    +Math.sin(2*Math.PI*7792*pitch*t)*.025*Math.exp(-t*32)
                    +(noise-low)*.065*Math.exp(-t*180));
            }
            else if (kind === 'crackle') {
                for(const snap of snaps){
                    const age=t-snap.at;
                    if(age>=0&&age<snap.decay*6)
                        v+=(noise-low*.7)*snap.level*Math.min(1,age/.0008)*Math.exp(-age/snap.decay);
                }
            }
            else if (kind === 'chop') {
                // The former mining texture has the woody body of a small axe.
                const strike=Math.sin(Math.min(1,t/.0045)*Math.PI/2)**2;
                v=strike*((low*.8+noise*.10)*Math.exp(-t*95)
                    +Math.sin(t*2*Math.PI*1350*pitch)*.12*Math.exp(-t*65)
                    +Math.sin(t*2*Math.PI*540*pitch)*.065*Math.exp(-t*32));
            }
            else if (kind === 'mine') {
                // A miniature pick: light, dry and brief, without the axe's low body.
                const strike=Math.sin(Math.min(1,t/.0025)*Math.PI/2)**2;
                v=strike*((noise*.18+low*.25)*Math.exp(-t*180)
                    +Math.sin(t*2*Math.PI*2200*pitch)*.075*Math.exp(-t*125)
                    +Math.sin(t*2*Math.PI*890*pitch)*.025*Math.exp(-t*90));
            }
            else if (kind === 'build') v = (low*.7 + Math.sin(t*2*Math.PI*145*pitch)*.085)*softEnvelope;
            else if (kind==='command'||kind==='commandAction') {
                // One light clapper strike on a small service handbell. Closely
                // spaced shell modes shimmer while the upper partials fade away.
                const hz=(kind==='commandAction'?1628:1450)*1.25;
                const onset=Math.sin(Math.min(1,t/.004)*Math.PI/2)**2;
                v=onset*(Math.sin(2*Math.PI*hz*t)*.095*Math.exp(-t*6)
                    +Math.sin(2*Math.PI*hz*1.006*t)*.04*Math.exp(-t*8)
                    +Math.sin(2*Math.PI*hz*2.71*t)*.055*Math.exp(-t*15)
                    +Math.sin(2*Math.PI*hz*3.93*t)*.022*Math.exp(-t*24)
                    +(noise-low)*.012*Math.exp(-t*180));
            }
            else if (notes) {
                for(let n=0;n<notes.length;n++) {
                    const age=t-n*(brass?brassStep:.18);
                    if(brass) {
                        const note=hornNotes[n], played=t-note.start;
                        const length=note.length??(n===notes.length-1?hornEnd-note.start:brassStep-.006);
                        if(played<0||played>=length)continue;
                        const attack=Math.sin(Math.min(1,played/note.attack)*Math.PI/2)**2;
                        const release=Math.sin(Math.min(1,(length-played)/.045)*Math.PI/2)**2;
                        const cursor=played*24,index=Math.floor(cursor),fraction=cursor-index;
                        const blend=fraction*fraction*(3-2*fraction);
                        const breathMotion=note.breath[index]*(1-blend)+note.breath[index+1]*blend;
                        // The reference briefly struggles in a lower register before
                        // the lips lock onto the main note. Keep that gesture miniature.
                        const settling=-.18*Math.exp(-played/.017);
                        note.phase+=2*Math.PI*notes[n]*.96*(fanfare?1.25:1)*note.tuning
                            *(1+settling+breathMotion*.007)/rate;
                        const pressure=attack*release*note.strength*(1+breathMotion*.13);
                        let body=0;
                        for(let h=1;h<=hornSpectrum.length;h++) {
                            const colour=Math.exp(-(h-1)*(1-pressure)*.22);
                            body+=Math.sin(note.phase*h)*hornSpectrum[h-1]*colour;
                        }
                        const lipBreak=Math.sin(note.phase*2/3)*.22*Math.exp(-played/.028);
                        note.air+=.30*(noise-note.air);
                        note.airLow+=.055*(note.air-note.airLow);
                        const breath=(note.air-note.airLow)*(.012+.065*Math.exp(-played/.035));
                        v+=pressure*((body+lipBreak)*.14+breath);

                    }
                    else if(age>=0) v += Math.sin(2*Math.PI*notes[n]*age)*.09
                        * Math.sin(Math.min(1,age/.065)*Math.PI/2)**2 * Math.exp(-age*5);
                }
            }
            else if (kind === 'harvest') v = low*.48*Math.sin(Math.PI*t/duration)**2;
            // Two gentle low-pass stages remove hard noise edges from the everyday
            // sounds. No click/thump oscillator in footsteps, even mid-envelope.
            // Hooves keep the same gentle surface texture at their faster cadence.
            if(kind.startsWith('hoof'))v*=.8;
            if (softTexture) {
                const cutoff=['command','commandAction'].includes(kind)?.6:brass?.65:kind==='crossbow'?.45:kind==='steel'?.8:kind==='mine'?.5:kind==='chop'?.32:.19;
                muffled += cutoff*(v-muffled); smooth += cutoff*(muffled-smooth);
                v=brass?(v+smooth)*.5:smooth; // Half-strength muffling for horns.
            }
            // Fade sample tails; looping textures have a short seam crossfade below.
            data[i] = v * Math.min(1, (duration-t) / .018);
        }
        if(brass) {
            // Small diffuse reflections supply the trailing bloom of a horn blast.
            // Baked once into each buffer: no extra live voices or runtime reverb.
            const dry=data.slice();
            const delays=[.023,.031,.043,.059].map(seconds=>({
                samples:new Float32Array(Math.round(seconds*rate)),position:0,low:0
            }));
            for(let i=0;i<data.length;i++) {
                let room=0;
                for(const tap of delays) {
                    const echo=tap.samples[tap.position];
                    tap.low+=.35*(echo-tap.low);
                    const softened=(echo+tap.low)*.5;
                    tap.samples[tap.position]=dry[i]+softened*.58;
                    tap.position=(tap.position+1)%tap.samples.length;
                    room+=softened;
                }
                data[i]=(dry[i]*.88+room*.11)*Math.min(1,(data.length-1-i)/(.025*rate));
            }
        }
        if(['crossbow','steel','chop','harvest','mine','build','built','research','trained','heal','command','commandAction','start','elimination','victory','defeat','warning'].includes(kind)) {
            let sum=0, peak=0,jump=0,previous=0;for(const v of data){sum+=v*v;peak=Math.max(peak,Math.abs(v));jump=Math.max(jump,Math.abs(v-previous));previous=v;}
            const level=kind==='heal'?.028:.055;
            const boost=Math.min(4,level/(Math.sqrt(sum/data.length)||1),.45/(peak||1),(kind==='steel'?.10:.035)/(jump||1));
            // The sustained harvesting rustle carries much more average energy
            // than short work impacts. Balance it after normalization, including samples.
            for(let i=0;i<data.length;i++)data[i]*=boost*(kind==='harvest'?.25:1);
        }
        if (kind === 'wind' || kind === 'fire') {
            const seam = 2400;
            for (let i=0;i<seam;i++) {
                const blend=i/seam;
                data[data.length-seam+i] = data[data.length-seam+i]*(1-blend)+data[i]*blend;
            }
            // The loop wraps to the end of the blended intro, not its beginning.
            buffer._loopStart = seam / rate;
        }
        if(brass) {
            // Distant, progressively muffled answers to the horn. Bake them into
            // the same voice so mute, spatial audio and notification limits apply.
            // 20% shorter than build 888; compensating lip frequency above keeps
            // the horn's settled pitch unchanged while the phrase/echoes shorten.
            const echoed=this.ctx.createBuffer(1,data.length+Math.round(.48*rate),rate/1.2);
            const out=echoed.getChannelData(0);out.set(data);
            for(const [delay,level,cutoff] of [[.16,.25,.24],[.32,.12,.16],[.48,.055,.11]]) {
                const offset=Math.round(delay*rate);let filtered=0;
                for(let i=0;i<data.length;i++) {
                    filtered+=cutoff*(data[i]-filtered);
                    out[i+offset]+=(data[i]+filtered)*.5*level;
                }
            }
            for(let i=Math.max(0,out.length-Math.round(.02*rate));i<out.length;i++)
                out[i]*=(out.length-1-i)/(.02*rate);
            // Overlapping echoes must retain the same gentle peak/edge limits.
            let peak=0,jump=0;
            for(let i=0;i<out.length;i++) {
                peak=Math.max(peak,Math.abs(out[i]));
                if(i)jump=Math.max(jump,Math.abs(out[i]-out[i-1]));
            }
            const trim=Math.min(1,.45/(peak||1),.035/(jump||1));
            if(trim<1)for(let i=0;i<out.length;i++)out[i]*=trim;
            return this.grandHorn(echoed);
        }
        return buffer;
    }

    // Sound 03, A (Grand). Reflect the complete original phrase, including
    // its close echoes. Bake it once and preserve each variant's total energy.
    grandHorn(original) {
        const rate=original.sampleRate, dry=original.getChannelData(0);
        const result=this.ctx.createBuffer(1,dry.length+Math.round(.88*rate),rate);
        const out=result.getChannelData(0);
        out.set(dry);
        for(const [delay,gain,hz] of [[.147,.14,4100],[.264,.102,3000],[.403,.085,2150],
                [.556,.062,1570],[.706,.037,1250],[.875,.018,880]]) {
            const offset=Math.round(delay*rate), coefficient=1-Math.exp(-2*Math.PI*hz/rate);
            let low=0;
            for(let i=0;i<dry.length;i++) {
                low+=coefficient*(dry[i]-low);
                out[i+offset]+=low*gain;
            }
        }
        let before=0,after=0;
        for(let i=0;i<dry.length;i++)before+=dry[i]*dry[i];
        for(let i=0;i<out.length;i++)after+=out[i]*out[i];
        const scale=after ? Math.sqrt(before/after) : 1;
        for(let i=0;i<out.length;i++)out[i]*=scale;
        result._phraseDuration=original.duration;
        return result;
    }

    loop(kind, frequency) {
        const source=this.ctx.createBufferSource(), filter=this.ctx.createBiquadFilter();
        const gain=this.ctx.createGain(), pan=this.ctx.createStereoPanner();
        source.buffer=kind in WarAudio.NATURE?this.makeNature(kind):this.seeded(WAR_AUDIO_SEEDS[kind],()=>this.makeBuffer(kind));
        source.loop=true;source.loopStart=source.buffer._loopStart || 0;
        filter.type='lowpass';if(frequency)filter.frequency.value=frequency;gain.gain.value=0;
        // The background's own loops have been through their filters already.
        if(kind in WarAudio.NATURE)source.connect(gain);else{source.connect(filter);filter.connect(gain);}
        gain.connect(pan);pan.connect(this.ambience);source.start();
        return {source,filter,gain,pan};
    }

    // The analyzer's re-simulated replay sounds as the live match did (b1320). It sets
    // `replayPace` to a function giving the replay's speed while it plays, and 0 while it
    // is paused, jumping or too fast to listen to; the still analyzer stays silent. The
    // live game's own conditions (a started match, the game screen) do not hold there.
    replaySpeed() {
        return this.game.renderer?.replayMode ? (Number(this.replayPace?.()) || 0) : 0;
    }
    active() {
        if (!this.enabled || document.hidden) return false;
        if (this.game.renderer?.replayMode) return this.replaySpeed() > 0;
        return !!this.game.gameStarted && this.game.pauseState !== 'paused'
            && !!document.getElementById('gameScreen')?.classList.contains('active');
    }
    visible(entity) {
        if (!entity || entity.mesh?.visible === false || (entity.health != null && entity.health <= 0)) return false;
        if (entity.audioPreview && this.game._showcaseCivilization) return true;
        if (entity.nature) return true;   // a bird or a gust: nobody's, so it gives nothing away
        const fow=this.game.fogOfWar;
        // Spectators see every living entity. Players must have current vision;
        // explored land alone must not reveal new enemy activity through sound.
        return !!this.game.spectatorMode || !fow || fow.isPositionCurrentlyVisible(entity.x,entity.z);
    }
    spatial(entity) {
        const r=this.game.renderer, camera=r?.cameraTarget;
        const half=r?._halfH ?? 80, yaw=r?._yaw ?? 0;
        // A gust has no place: it is as loud wherever the camera goes, and only the height takes from it.
        if (entity?.nature==='gust'&&half>0) return {gain:Math.min(1,65/half),pan:entity.pan};
        if (![entity?.x,entity?.z,camera?.x,camera?.z,half,yaw].every(Number.isFinite) || half<=0)
            return {gain:0,pan:0,invalid:true};
        const dx=entity.x-camera.x,dz=entity.z-camera.z, sin=Math.sin(yaw),cos=Math.cos(yaw);
        // How far it lies toward the viewer. With a flat camera the middle of the picture is far
        // off, and a fight in the foreground was silent though it stood right before the viewer.
        const toward=dx*sin+dz*cos, front=entity.nature?0:WarAudio.foreground(r._pitch)*half;
        const distance=Math.hypot(dx*cos-dz*sin, toward>0?Math.max(0,toward-front):toward), radius=Math.min(150,Math.max(45,half*1.7));
        const gain=Math.max(0,1-distance/radius)**2 * Math.min(1,65/half);
        const pan=Math.max(-.85,Math.min(.85,(dx*Math.cos(r._yaw||0)-dz*Math.sin(r._yaw||0))/Math.max(25,half)));
        return Number.isFinite(gain)&&Number.isFinite(pan)?{gain,pan}:{gain:0,pan:0,invalid:true};
    }
    // The ground a flat camera shows before the middle of the picture, in half picture heights
    // (the lens is 20 degrees high): whatever stands on it is near. None of it counts at the
    // usual tilt and above, so nothing changes there; from 10 degrees down all of it does.
    static foreground(pitch) {
        if(!Number.isFinite(pitch))return 0;
        pitch=Math.max(pitch,.001);   // looking up at a subject on a hill (build 1580): as flat as it gets
        const lens=Math.PI/18, usual=Math.atan(.5), flat=Math.max(0,Math.min(1,(usual-pitch)/(usual-lens)));
        return flat*(Math.cos(pitch)-Math.sin(pitch)/Math.tan(pitch+lens))/Math.tan(lens);
    }
    // Simulated time per real time. A replay's speed is in the same unit.
    pace() { return this.replaySpeed() || (this.game.effectiveSimSpeed?.() ?? this.game.simSpeed ?? 1) || 1; }
    movementCadence() {
        const speed=this.pace();
        return speed>=4?2:speed>=2?1.5:speed>=1.5?1.25:1;
    }
    allow(kind,entity,now) {
        // Timber and masonry share the original per-cell hit and collapse budgets.
        const group=kind==='frame'?'collapse':kind==='timber'?'stone':kind;
        const cell=group+':'+Math.floor(entity.x/14)+':'+Math.floor(entity.z/14);
        // Chopping and mining every 0.5 s (b1038, one gap for both in b1039): the gap is per
        // kind per 14-unit cell, so twenty miners on one node used to share one click a second.
        const spacing=['step','snow','gravel'].includes(kind) ? .42/this.movementCadence() : kind.startsWith('hoof') ? .28/this.movementCadence()
            : kind==='chop' || kind==='mine' ? .5 : kind==='harvest' ? 1.6 : kind==='build' ? 1.25 : kind==='heal' ? 1.8 : ['built','research','trained','collapse','wonderLost','heal','command','commandAction','start','elimination','victory','defeat','warning'].includes(group) ? 1 : kind==='fallen' ? .9 : .11;
        if (now-(this.cells.get(cell) ?? -Infinity)<spacing) return false;
        this.recent=this.recent.filter(t=>now-t<1);
        // A building falling always gets through (asp67, b1464): a missing collapse is heard at
        // once, a missing arrow or hit among dozens is not. When the voices are full it takes the
        // place of the quietest ordinary sound, which fades out, so the bound still holds.
        const ordinary=[...this.voices].filter(v=>!v.notice);
        if(['collapse','wonderLost'].includes(group)){
            if(ordinary.length>=12)this.yieldVoice(ordinary);
        } else if(this.recent.length>=18 || ordinary.length>=12) return this.suppressed('worldBudget');
        this.cells.set(cell,now);this.recent.push(now);
        return true;
    }
    // The quietest playing sound that is not itself a fall fades out quickly and stops.
    yieldVoice(ordinary) {
        const victim=ordinary.filter(v=>!v.falling&&!v.yielding).sort((a,b)=>a.gain.gain.value-b.gain.gain.value)[0];
        if(!victim)return;
        victim.yielding=true;this.diagnostics.yielded=(this.diagnostics.yielded||0)+1;
        this.ramp(victim.gain.gain,0,.015);
        try{victim.source.stop(this.ctx.currentTime+.06);}catch(_){}
    }
    suppressed(reason) { this.diagnostics.suppressed[reason]=(this.diagnostics.suppressed[reason]||0)+1; return false; }
    // delay: seconds until it sounds, where the picture shows the blow a moment later.
    emit(kind,entity,volume=.35,delay=0) {
        if(!this.ctx || !this.active() || this.ctx.state!=='running') return this.suppressed('inactiveOrMuted');
        if(!this.visible(entity))return this.suppressed('visibility');
        if(!Number.isFinite(volume) || volume<0 || volume>3.402823466e38)return this.suppressed('invalidVolume');
        const moving=['step','snow','gravel','hoof','hoofSnow','hoofGravel'].includes(kind);
        if(moving){
            volume*=.375;
            // Habituation, for movement only: the ear stops hearing a march that goes on
            // and on, so steps grow quieter the more of them there have just been, down
            // to half, and recover within seconds of quiet (review #12).
            const now0=this.ctx.currentTime, since=now0-(this.habitAt??now0);
            this.habit=(this.habit||0)*Math.pow(.5,since/4)+1;this.habitAt=now0;
            volume*=Math.max(.5,1/(1+.035*Math.max(0,this.habit-3)));   // the first few steps at full level
        }
        const spatial=this.spatial(entity), now=this.ctx.currentTime;
        if(spatial.invalid)return this.suppressed('invalidPosition');
        if(spatial.gain<.015)return this.suppressed('distance');
        if(!this.allow(kind,entity,now))return this.suppressed('cooldownOrBudget');
        const choices=this.buffers[kind];if(!choices)return;
        const source=this.ctx.createBufferSource(),air=this.ctx.createBiquadFilter(),gain=this.ctx.createGain(),pan=this.ctx.createStereoPanner();
        const sample=choices[Math.floor(this.random()*choices.length)];
        const falling=kind==='frame'||kind==='collapse'||kind==='wonderLost';
        const base=WarAudio.pitchOf(kind);
        source.buffer=falling?this.syncFall(sample,entity,base):sample;
        const pitch=.96+this.random()*.08;
        source.playbackRate.value=falling?base:base*pitch; // never multiplied by game speed
        gain.gain.value=spatial.gain*volume;pan.pan.value=spatial.pan;
        air.type='highshelf';air.frequency.value=WarAudio.AIR_HZ;air.gain.value=WarAudio.airShelf(spatial.gain);
        source.connect(air);air.connect(gain);gain.connect(pan);
        pan.connect(['chop','harvest','mine','build'].includes(kind)?(this.workBus||this.ambience)
            :['crackle','heal',...WarAudio.CALLS].includes(kind)?this.ambience:moving?(this.moveBus||this.effects):this.effects);
        const voice={source,air,gain,pan,entity,volume,falling};this.voices.add(voice);
        source.onended=()=>{source.disconnect();air.disconnect();gain.disconnect();pan.disconnect();this.voices.delete(voice);};
        source.start(delay>0?now+delay:0);this.diagnostics.played++;return true;
    }
    combat(attacker,target) {
        if(!this.enabled || !target)return;
        // Campaign: your own are being hit. Damage only -- a sighting is not an attack --
        // and at most once in twenty seconds.
        if(!this.game.spectatorMode&&target.owner==='player'&&attacker&&attacker.owner!=='player'&&this.ctx){
            const t0=this.ctx.currentTime;
            if(t0-(this.underAttackAt??-Infinity)>20){this.underAttackAt=t0;this.notify('underAttack',true);}
        }
        // Death hits still sound, but retain the actual target's visibility.
        const hit={x:target.x,z:target.z,mesh:target.mesh};
        // These are the two infantry meshes carrying swords. Militia retain
        // clubs; mounted units use javelins/spears/lances and keep their impact.
        const sword=attacker&&(attacker.type==='warrior'||attacker.type==='champion');
        const kind=target.unitType?(sword?'steel':'impact'):WarAudio.throwsStones(attacker)?'boulder':(this.timber(target)?'timber':'stone');
        this.emit(kind,hit,kind==='steel'?.264:.28);
    }
    footstepKind(unit,theme) {
        const mounted=unit.unitType==='cavalry';
        // Through the desert's savanna (js/engine/savanna.js) one walks as through grass.
        const straw=theme==='desert'&&this.game?.renderer?._savanna;
        if(straw&&straw(unit.x,unit.z)>.3)return mounted?'hoof':'step';
        if(typeof TexGen!=='undefined' && TexGen.grassCoverSampler) {
            if(this._stepTheme!==theme || !this._stepCover) {
                this._stepTheme=theme;
                this._stepCover=TexGen.grassCoverSampler(theme,TexGen.TERRAIN_SEED,TexGen.TERRAIN_WORLD);
            }
            // Match the dry pebble patches used by the ground/clutter renderer.
            const {x,z}=unit;
            const patch=Math.max(0,Math.min(1,(.5+.28*Math.sin(x*.047+z*.023)+.22*Math.sin(z*.061-x*.019)-.3)/.4));
            if((1-this._stepCover(x,z))*patch>.4)return mounted?'hoofGravel':'gravel';
        }
        return theme==='winter'||theme==='desert'?(mounted?'hoofSnow':'snow'):(mounted?'hoof':'step');
    }
    projectile(from,kind,shooter) {
        if(kind==='arrow'||kind==='fireArrow')this.emit(shooter?.type==='crossbowman'?'crossbow':'bow',from,.21);
        // The arm claps on its stop as the stone leaves it (Game.TREB_RELEASE_MS into the
        // swing, in simulation time), a fifth of a second into the sound.
        else if(kind==='boulder')this.emit('sling',from,.28,Math.max(0,(typeof Game!=='undefined'&&Game.TREB_RELEASE_MS||380)/1000/this.pace()-.205));
    }
    static throwsStones(e) { return !!e&&(e.unitType==='siege'||e.type==='trebuchet'||e.type==='trebuchet_advanced'); }
    // A soldier or a worker falls: called by the renderer as the figure tips over, in a match
    // and in a replay alike, so the rules know nothing of it. The engines are not figures.
    unitLost(unit) {
        if(!this.enabled||!unit||unit.unitType==='siege')return;
        this.emit('fallen',{x:unit.x,z:unit.z,mesh:{visible:unit.mesh?.visible!==false}},.28,.2);
    }
    async audition(kind) {
        if (!this.game._showcaseCivilization || !['timber','frame','sling','boulder','fallen','sparrow','thrush','owl','gust','step','snow','gravel','hoof','hoofSnow','hoofGravel','bow','crossbow','impact','steel','stone','crackle','chop','harvest','mine','build','built','research','trained','collapse','wonderLost','heal','command','commandAction','start','elimination','victory','defeat','warning'].includes(kind)) return;
        if (!this.enabled) return;
        await this.setEnabled(true);
        this.update();
        if(['built','research','trained','wonderLost','command','commandAction','start','elimination','victory','defeat','warning'].includes(kind))return this.notify(kind);
        const camera = this.game.renderer.cameraTarget;
        this.emit(kind, {x:camera.x,z:camera.z,audioPreview:true},
            ['step','snow','gravel','hoof','hoofSnow','hoofGravel'].includes(kind)?.13:['chop','harvest','mine','build'].includes(kind)?.32:kind==='heal'?.18:['frame','collapse'].includes(kind)?.4:kind==='crackle'?.06:['bow','crossbow'].includes(kind)?.21:kind==='steel'?.264:['impact','stone','timber','sling','boulder','fallen'].includes(kind)?.28:{sparrow:.0288,thrush:.0288,owl:.044,gust:.042}[kind]??.20);
    }
    notify(kind, persist=false, caption=null, point=null) {
        if(!this.enabled||!this.ctx||this.ctx.state!=='running'||document.hidden||(this.game.renderer?.replayMode&&!this.replaySpeed())||(!persist&&!this.active()))return this.suppressed('inactiveNotice');
        const now=this.ctx.currentTime;
        if(now-(this.notices.get(kind)??-Infinity)<((kind==='command'||kind==='commandAction')?.18:1.5))return this.suppressed('noticeCooldown');
        const existing=[...this.voices].filter(v=>v.notice);
        if(existing.length>=2){
            const feedback=kind==='command'||kind==='commandAction';
            // A fresh click's acknowledgement should not be lost behind the
            // ringing tail of an earlier click or completion notification.
            const tail=existing.find(v=>now>=v.echoOnlyAt);
            if(tail) {
                tail.gain.gain.setTargetAtTime(0,now,.003);
                tail.source.stop(now+.015);
                this.voices.delete(tail);
            } else if(persist||feedback)existing[0].source.stop();else return this.suppressed('noticeBudget');
        }
        const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
        // The four variants in turn, so a repeated announcement is not the identical sound.
        const turn=this.noticeTurn[kind]=((this.noticeTurn[kind]??-1)+1)%4;
        const sample=this.buffers[kind][turn];
        const pitch=WarAudio.pitchOf(kind);
        source.buffer=kind==='wonderLost'?this.syncFall(sample,point,pitch):sample;
        source.playbackRate.value=pitch;
        gain.gain.value=(kind==='command'||kind==='commandAction')?.18:.4;
        // Undo the listening study's loudness boost, matching the old age cue's energy.
        if(kind==='ageUp' && typeof WAR_AUDIO_SAMPLES!=='undefined' && WAR_AUDIO_SAMPLES.ageUp)gain.gain.value*=.21758;
        source.connect(gain);gain.connect(this.effects);
        // A trailing Grand echo shouldn't block another completion or keep
        // the ambience turned down longer than the original call did.
        const echoOnlyAt=now+(source.buffer._phraseDuration??Infinity);
        const voice={source,gain,notice:true,persist,echoOnlyAt};this.voices.add(voice);this.notices.set(kind,now);
        this.duckUntil=now+(source.buffer._phraseDuration??source.buffer.duration/pitch)+.2;
        // Fake/test buffers may omit duration; the real AudioBuffer never does.
        if(!Number.isFinite(this.duckUntil))this.duckUntil=now+2;
        this.ramp(this.ambience.gain,this.levels.ambience*.4,.06);
        this.ramp(this.master.gain,this.levels.master,.04);
        source.onended=()=>{source.disconnect();gain.disconnect();this.voices.delete(voice);if(!this.active()&&![...this.voices].some(v=>v.notice))this.ramp(this.master.gain,0,.1);};
        source.start();this.diagnostics.played++;
        if(caption&&this.game.spectatorMode&&this.levels.master>0&&this.levels.effects>0)
            this.game.ui?.showSpectatorSoundCaption?.({kind,...caption});
        return true;
    }
    completed(kind, entity, owner, detail={}) {
        // The upgrade and the age observer report the same transition. Use
        // one notification key for both, including recorded replay events.
        if(kind==='research' && detail.kind==='age')kind='ageUp';
        owner=owner||(entity?this.game.getOwnerByBuilding?.(entity):null)||(entity?.owner==='player'?this.game.player:null);
        const caption={civilization:owner?.civilization||entity?.civilization,name:entity?.name,...detail,kind};
        if(!this.game.spectatorMode&&owner&&owner===this.game.player)return this.notify(kind);
        if(!entity)entity=(owner?.buildings||[]).filter(b=>!b.underConstruction&&this.visible(b)).sort((a,b)=>this.spatial(b).gain-this.spatial(a).gain)[0];
        // Spectators hear on-camera completions. Hidden enemy work never becomes
        // a global player notification.
        if(entity&&this.visible(entity)&&this.spatial(entity).gain>.015)return this.notify(kind,false,caption);
        return this.suppressed('offCameraCompletion');
    }
    buildingLost(building,visible=building.mesh?.visible!==false) {
        const point={x:building.x,z:building.z,mesh:{visible}};
        if(building.isWonder&&(this.game.spectatorMode||building.owner==='player'))this.notify('wonderLost',false,null,point);
        else this.emit(building.isWonder?'wonderLost':this.timber(building)?'frame':'collapse',point,.4);
    }
    matchStart() {
        this.eliminations=new WeakSet();this.wonderStages=new WeakMap();this.notices.clear();this.ages=new WeakMap();
        this.notify('start',false,{});
    }
    matchEvents() {
        if(this.game._showcaseCivilization)return;
        // A new age: a rising stinger, for the seats a spectator watches or your own.
        this.ages=this.ages||new WeakMap();
        for(const owner of this.game.spectatorMode?(this.game.aiManager?.aiPlayers||[]):[this.game.player]){
            if(!owner)continue;
            const was=this.ages.get(owner);this.ages.set(owner,owner.age);
            if(was!==undefined&&was!==owner.age&&!this.game.isPlayerEliminated?.(owner))
                this.notify('ageUp',false,{civilization:owner.civilization,age:owner.age});
        }
        for(const owner of this.game.aiManager?.aiPlayers||[]) {
            if(this.game.isPlayerEliminated(owner)&&!this.eliminations.has(owner)){this.eliminations.add(owner);this.notify('elimination',false,{civilization:owner.civilization});}
        }
        const owners=this.game.spectatorMode?(this.game.aiManager?.aiPlayers||[]):[this.game.player];
        for(const owner of owners)for(const b of owner?.buildings||[]){
            if(!b.isWonder||b.underConstruction||b.health<=0)continue;
            const remaining=(this.game.wonderRequired||600)-(this.game.spectatorMode?(owner._wonderHold||0):(this.game.wonderTimer||0))/1000/(this.game.wonderPace||1);
            const stage=remaining<=10?3:remaining<=30?2:remaining<=60?1:0;
            if(this.wonderStages.get(b)!==stage){this.wonderStages.set(b,stage);this.notify('warning',false,{civilization:owner.civilization,seconds:Math.max(0,Math.ceil(remaining))});}
        }
    }
    workerSound(unit) {
        // A replay's stage unit carries what its worker does, worked out by the replay's
        // own rules (js/resim-worker.js): the stage has no nodes or sites to point at.
        if(unit.workSound!==undefined)return unit.workSound;
        if(unit.type!=='worker' || unit.isMoving || unit.isAttacking || unit.carryingResource) return null;
        if(unit.isBuilding) {
            const site=unit.task==='building'?unit.buildTarget:unit.task==='repairing'?unit.repairTarget:null;
            if(site&&site.health>0&&(site.underConstruction||site.health<site.maxHealth))return 'build';
        }
        if(unit.task==='farm_work') {
            const farm=unit.farmRef;
            return farm && farm.health>0 && !farm.underConstruction && farm.foodAmount>=10
                && unit.harvestTimer>0 ? 'harvest' : null;
        }
        const node=unit.harvestTarget;
        if(unit.task!=='harvesting' || !unit.isHarvesting || !node || !(node.amount>0))return null;
        return {wood:'chop',food:'harvest',stone:'mine',gold:'mine'}[node.type] || null;
    }
    // The living background: surf where the camera is near the sea, birds by day, crickets
    // and now and then an owl by night, gusts in winter. Quiet, and none of it the wind's
    // equal. Returns how much of the wind is left: it steps back for them, so that the whole
    // is no louder than the wind alone was.
    nature(now,theme,zoom) {
        const night=Math.max(0,Math.min(1,this.game.renderer?._nightFactor||0)), winter=theme==='winter';
        const dark=Math.max(0,Math.min(1,(night-.45)/.4)), shore=this.shore(), sea=shore?this.spatial(shore).gain:0;
        if(sea>.02)this.startNature('surf');
        if(dark>0&&!winter)this.startNature('crickets');
        const crickets=winter||!this.crickets?0:dark;
        if(this.surf){this.ramp(this.surf.gain.gain,sea*.036*(1-.5*dark),.7);if(shore)this.ramp(this.surf.pan.pan,this.spatial(shore).pan*.6,.5);}
        if(this.crickets)this.ramp(this.crickets.gain.gain,crickets*.0062*zoom,1.2);
        if(this.natureLand!==theme){this.natureLand=theme;this.nextBird=now+3;this.nextOwl=now+6;this.nextGust=now+4;}
        // One at a time, somewhere round the camera; none is made up for after a pause.
        const due=(key,least,more)=>{
            if(!(now>=(this[key]??0)))return false;
            const late=now-(this[key]??0)>5;this[key]=now+least+this.random()*more;return !late;
        };
        if(winter){
            if(due('nextGust',3.8,3))this.emit('gust',{nature:'gust',pan:this.random()*.8-.4},.042);
        }else if(dark<.1){
            // Half as many as first tried, and a fifth quieter (asp67, 23 December 2026).
            if(due('nextBird',2,5.2))this.emit(this.random()<.35?'thrush':'sparrow',this.nearby(.35,.85),.0288);
        }else if(dark>.9&&theme==='summer'&&due('nextOwl',9,16))this.emit('owl',this.nearby(.4,.6),.044);
        return winter?.62:1-.28*Math.max(crickets,this.surf?sea:0);
    }
    // A place round the camera from which a sound arrives with a loudness between the two.
    nearby(least,most) {
        const r=this.game.renderer, half=r._halfH||80, angle=this.random()*2*Math.PI;
        const away=(1-Math.sqrt(least+(most-least)*this.random()))*Math.min(150,Math.max(45,half*1.7));
        return {nature:true,x:r.cameraTarget.x+Math.cos(angle)*away,z:r.cameraTarget.z+Math.sin(angle)*away};
    }
    // Where the sea begins, straight ahead of the side of the island the camera is nearest to.
    shore() {
        const at=this.game.renderer?.cameraTarget, land=this.game.terrain?.landLimit?.(at.x,at.z);
        if(!Number.isFinite(land))return null;
        const wide=Math.abs(at.x)>=Math.abs(at.z), out=Math.max(Math.abs(at.x),Math.abs(at.z),land);
        return wide?{nature:true,x:(Math.sign(at.x)||1)*out,z:at.z}:{nature:true,x:at.x,z:(Math.sign(at.z)||1)*out};
    }
    // The two loops are long: each is made once, in idle time, when it is first wanted.
    startNature(kind) {
        this.asked=this.asked||{};
        if(!this.ctx||this.asked[kind])return;
        this.asked[kind]=true;
        const make=()=>this.joinNature(kind);
        if(typeof requestIdleCallback==='function')requestIdleCallback(make,{timeout:1500});else make();
    }
    joinNature(kind) { this[kind]=this.loop(kind); }
    silence() {
        if(!this.ctx)return;
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setValueAtTime(0,this.ctx.currentTime);
        for(const voice of this.voices){try{voice.source.stop();}catch(_){} }
        this.cells.clear();this.recent=[];this.positions=new WeakMap();this.wasActive=false;
    }

    update() {
        if(!this.ctx || !this.enabled)return;
        if(!this.active()) {
            if(document.hidden||!this.enabled){if(this.wasActive)this.silence();return;}
            for(const v of [...this.voices])if(!v.notice||!v.persist)v.source.stop();
            for(const loop of [this.wind,this.fire,this.surf,this.crickets])if(loop)this.ramp(loop.gain.gain,0,.1);
            if(![...this.voices].some(v=>v.notice))this.ramp(this.master.gain,0,.1);
            this.wasActive=false;this.cells.clear();this.recent=[];this.positions=new WeakMap();return;
        }
        const now=this.ctx.currentTime;
        this.ramp(this.ambience.gain,this.levels.ambience*(now<(this.duckUntil||0)?.4:1),.2);
        if(!this.wasActive){this.wasActive=true;this.ramp(this.master.gain,this.levels.master,.25);this.nextUpdate=now;}
        if(now<this.nextUpdate)return;
        this.nextUpdate=now+.16/this.movementCadence(); // sample movement often enough for faster steps
        const r=this.game.renderer, theme=r._theme||'summer';
        const zoom=Math.min(1,100/(r._halfH||80));
        if(this.wind){
        this.ramp(this.wind.gain.gain,(theme==='winter'?.05:theme==='desert'?.04:.03)*zoom*this.nature(now,theme,zoom),.7);
        this.ramp(this.wind.filter.frequency,theme==='winter'?1250:theme==='desert'?750:950,.8);
        }
        // Reposition active effects when the director cuts; do not drag old battles
        // audibly into a new village. No delayed events or replay queues.
        for(const voice of this.voices){
            if(voice.notice)continue;
            const s=this.spatial(voice.entity);
            this.ramp(voice.gain.gain,this.visible(voice.entity)?s.gain*voice.volume:0,.06);
            this.ramp(voice.pan.pan,s.pan,.08);
            if(voice.air)this.ramp(voice.air.gain,WarAudio.airShelf(s.gain),.08);
        }
        let nearest=null,fireGain=0;
        for(const b of r.buildings||[]){
            if(b.underConstruction || !b._engine?.fire || !this.visible(b))continue;
            const [x,,z]=b._engine.fire, pos={x,z},s=this.spatial(pos);
            if(s.gain>fireGain){fireGain=s.gain;nearest=pos;}
        }
        if(this.fire)this.ramp(this.fire.gain.gain,fireGain*.08,.35);
        if(nearest){
            if(this.fire)this.ramp(this.fire.pan.pan,this.spatial(nearest).pan,.2);
            if(now>this.nextCrackle){this.emit('crackle',nearest,.06);this.nextCrackle=now+.4+this.random()*1.7;}
        }
        const groups=new Map(),workers=new Map();
        for(const u of r.units||[]){
            const old=this.positions.get(u);this.positions.set(u,{x:u.x,z:u.z});
            if(this.visible(u)) {
                const kind=this.workerSound(u),gain=this.spatial(u).gain;
                if(kind && gain>.025) {
                    const key=kind+':'+Math.floor(u.x/14)+':'+Math.floor(u.z/14);
                    if(!workers.has(key)||workers.get(key).gain<gain) workers.set(key,{unit:u,kind,gain});
                }
            }
            if(!old || !u.isMoving || !this.visible(u) || Math.hypot(u.x-old.x,u.z-old.z)<.08)continue;
            const s=this.spatial(u);if(s.gain<.025)continue;
            const key=Math.floor(u.x/14)+':'+Math.floor(u.z/14);
            if(!groups.has(key)||groups.get(key).gain<s.gain)groups.set(key,{unit:u,gain:s.gain});
        }
        for(const {unit} of [...groups.values()].sort((a,b)=>b.gain-a.gain).slice(0,4))
            this.emit(this.footstepKind(unit,theme),unit,.13);
        let played=0;
        const last=w=>this.cells.get(w.kind+':'+Math.floor(w.unit.x/14)+':'+Math.floor(w.unit.z/14))??-Infinity;
        for(const {unit,kind} of [...workers.values()].sort((a,b)=>(last(a)-last(b))||b.gain-a.gain)) {
            if(this.emit(kind,unit,.32)&&++played>=3)break;
        }
        for(const [key,time] of this.cells)if(now-time>3)this.cells.delete(key);
    }
}

// Optional sound is a presentation boundary: a device/API failure mutes audio,
// records one diagnostic and must not stop Game.gameLoop or the renderer.
for (const method of ['emit','notify','update','startAmbience','joinNature']) {
    const operation=WarAudio.prototype[method];
    WarAudio.prototype[method]=function(...args) {
        try { return operation.apply(this,args); }
        catch(error) {
            this.enabled=false;
            this.diagnostics.lastError={operation:method,name:error?.name||'Error',message:String(error?.message||error).slice(0,300)};
            this.suppressed('audioFailure');
            try { this.silence(); } catch (_) {}
            try { this.ctx?.suspend().catch(()=>{}); } catch (_) {}
            console.warn('WAR audio muted after an error; the match continues.',error);
            return false;
        }
    };
}

// Generated by WarAudio.recordSeeds() -- see there. Do not edit by hand.
const WAR_AUDIO_SEEDS = Object.freeze({
    step: [5718354, 3229122452, 3812758310, 3748006024],
    snow: [3663274042, 520559836, 3577770702, 455480976],
    gravel: [574042274, 3622733209, 3239438372, 3303723827],
    hoof: [1605805302, 1911479000, 3993962250, 650632716],
    hoofSnow: [2645755998, 3738634912, 679298866, 2219432596],
    hoofGravel: [557667654, 3756857837, 3899836520, 1855565479],
    bow: [1077469658, 3666208817, 3862965660, 3041987339],
    crossbow: [2030220462, 4112960309, 3520253456, 4157880623],
    impact: [320288706, 3876355769, 3037692228, 2888952403],
    steel: [1517545494, 29289352, 1088429642, 3841515740],
    stone: [1934493630, 888720757, 2939635456, 2881423695],
    crackle: [295286930, 3774222303, 1269309449, 1255690738],
    chop: [2752844030, 1120887525, 3120993568, 1403870623],
    harvest: [4129706386, 1846922596, 265523078, 3192770680],
    mine: [1459223738, 607547569, 3594837180, 3720153035],
    build: [2993345550, 2024138869, 2569297968, 407884079],
    built: [18677922, 2331546510, 3984619962, 1082810150],
    research: [1513304018, 4211539163, 1935039608, 323042233],
    trained: [2402999022, 2538611790, 2645900718, 641869582],
    collapse: [3905871982, 3246506053, 475694064, 2466123359],
    wonderLost: [1444127170, 2907192377, 2957755972, 1615450835],
    heal: [1718417430, 1996186493, 420726200, 1134876855],
    command: [2276715946, 2634674545, 2980439500, 2262116523],
    commandAction: [1810748222, 3137499381, 3046738560, 1151202511],
    start: [483136530, 2646400734, 1700561130, 3153151542],
    elimination: [660650690, 2442942311, 993380928, 3251981981],
    victory: [3694880526, 1571983026, 2539107222, 323688890],
    defeat: [2297185566, 1773953429, 4032523744, 1481331439],
    warning: [193079538, 632301691, 764992664, 2503252569],
    ageUp: [1157769742, 927817042, 3216884182, 2016705434],
    underAttack: [616165022, 1763665416, 1305559362, 3954148044],
    wind: 4161167654,
    fire: 4023993421,
    after: 1710636872,
});
