// EngineUnits — procedural unit compositions + the cosmetic pose system.
// Same part contract as EngineBuildings ({kind, args, tex, m, blend, key}) with
// two extra fields: `team` (multiply the texture by the player color at draw
// time — the team-color mask) and `bone` (named limb). pose() returns per-bone
// matrices that swing limbs around their pivots for walk/harvest/attack cycles;
// parts without a bone stay rigid. Units are small on screen — silhouette,
// palette and team color do the work, so parts stay chunky and few.
(function () {
    const EngineUnits = {};
    const M = () => window.M3D;

    const part = (arr, kind, args, tex, t = {}) => {
        const m3 = M();
        let m = m3.translation(t.x || 0, t.y || 0, t.z || 0);
        if (t.ry) m = m3.multiply(m, m3.rotationY(t.ry));
        if (t.rx) m = m3.multiply(m, m3.rotationX(t.rx));
        if (t.rz) m = m3.multiply(m, m3.rotationZ(t.rz));
        if (t.sx || t.sy || t.sz) m = m3.multiply(m, m3.scaling(t.sx || 1, t.sy || 1, t.sz || 1));
        arr.push({
            kind, args, tex, m, blend: !!t.blend, team: !!t.team,
            accent: t.accent || null, // 'fill' | 'rim' — tinted per SEAT (team badge), not per civ
            bone: t.bone || null, key: kind + ':' + args.join(',')
        });
    };
    const shadow = (arr, r) => part(arr, 'disc', [r, 14], 'shadow', { y: 0.05, blend: true });

    // Team badge: the per-seat ownership MARK (color + shape) on chests and
    // flags, front AND back — each shape is a short prism pushed through the
    // host along Z, so its two caps read as the filled shape from either side;
    // a slightly wider, slightly recessed copy behind it is the contrast rim.
    // The renderer tints 'fill'/'rim' parts per SEAT (getTeamBadge), never per
    // civ — this is what tells two same-civ players apart at unit scale.
    //
    // Prism orientation: a box's length is already along Z, so `rz` alone spins
    // its cap in the view plane. A cylinder's axis is +Y, so polygonal caps
    // (triangle/star) go through rz(π/2)·[rx spin]·ry(π/2): part() applies
    // Rz first (tips +Y onto X, cap into the YZ plane), rx then ROLLS the cap
    // in its own plane, ry(π/2) finally lays the axis along Z. With vertex 0 at
    // angle 0, a 3-segment cap lands point-up with no roll at all.
    const HPI = Math.PI / 2;
    // The height of a man's knee: his leg is two bones, for the run.
    const KNEE = .365, ANKLE = .10, ELBOW = 1.0;
    const badgeParts = (shape, o) => {
        const p = [];
        const y = o.y || 0, z = o.z || 0;
        const emit = (accent, R, L) => {
            switch (shape) {
                case 'square':
                    part(p, 'box', [R * 1.7, R * 1.7, L], 'white', { y, z, accent });
                    break;
                case 'diamond':
                    part(p, 'box', [R * 1.8, R * 1.8, L], 'white', { y, z, rz: Math.PI / 4, accent });
                    break;
                case 'triangle':
                    part(p, 'cylinder', [R * 1.4, R * 1.4, L, 3], 'white', { y, z, ry: HPI, rz: HPI, accent });
                    break;
                case 'star': // two thin diamonds crossed — reads as a 4-point sparkle
                    part(p, 'cylinder', [R * 1.6, R * 1.6, L, 4], 'white', { y, z, ry: HPI, rz: HPI, sz: 0.32, accent });
                    part(p, 'cylinder', [R * 1.6, R * 1.6, L, 4], 'white', { y, z, ry: HPI, rx: HPI, rz: HPI, sz: 0.32, accent });
                    break;
                case 'cross': // two bars at ±45°
                    part(p, 'box', [R * 0.9, R * 2.5, L], 'white', { y, z, rz: Math.PI / 4, accent });
                    part(p, 'box', [R * 0.9, R * 2.5, L], 'white', { y, z, rz: -Math.PI / 4, accent });
                    break;
                default: // circle
                    part(p, 'cylinder', [R, R, L, 12], 'white', { y, z, rx: HPI, accent });
            }
        };
        emit('rim', o.r * 1.35, o.lenRim);
        emit('fill', o.r, o.lenFill);
        return p;
    };
    // Shared with the building renderer: flag badges use the exact same shapes.
    EngineUnits.badgeParts = badgeParts;
    const badge = (p, shape, y, z, r, lenFill, lenRim) => {
        if(!shape)return;
        // Paint the existing torso/tabard rather than pushing a prism through it.
        const host=[...p].reverse().find(e=>e.tex==='cloth'&&e.team&&!e.bone
            &&Math.abs(e.m[12])<.01&&Math.abs(e.m[14]-z)<.3);
        if(host)host.badgePaint={y,width:r*4};
    };

    const oval = (p, tex, x, y, z, sx, sy, sz, extra = {}) =>
        part(p,'sphere',Math.max(sx,sy,sz)<.11?[1,8,5]:[1,12,8],tex,{x,y,z,sx,sy,sz,...extra});

    // Joined rider limbs: author endpoints, then orient a tapered cylinder along
    // them. The same joint coordinates serve both adjacent segments and their cap.
    const riderLimb = (p,name,tex,a,b,ra,rb,bone=null) => {
        const d=b.map((v,i)=>v-a[i]),length=Math.hypot(...d);
        part(p,'cylinder',[rb,ra,length,name ? 10 : 4],tex,{
            x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2,
            ry:Math.atan2(d[0],d[2]),rx:Math.atan2(Math.hypot(d[0],d[2]),d[1]),bone
        });
        if (name) Object.assign(p[p.length-1],{riderLimb:name,jointStart:a,jointEnd:b});
    };

    // Stable cosmetic variants: the same recorded handle keeps its appearance
    // through redraws, age upgrades and replay, without touching simulation RNG.
    EngineUnits.appearanceVariant = (civ,identity='') => {
        let hash=0;
        for(const char of String(identity)) hash=(hash*31+char.charCodeAt(0))>>>0;
        return hash%(civ==='greek'?3:civ==='yamato'||civ==='viking'?2:1);
    };
    const hairMaterial = o => o.civ==='greek' ? ['hairBlack','hairBrown','hairBlond'][(o.variant||0)%3]
        : o.civ==='yamato' ? ['hairBrown','hairWhite'][(o.variant||0)%2]
        : o.civ==='viking' ? ['hairBlond','hairBrown'][(o.variant||0)%2] : 'hairBlack';

    // Clean-shaven faces carry their smile in the skin texture. Beards use stylized
    // cultural silhouettes, not ceremonial regalia or a historical uniform.
    const face = (p,x,y,z,s=1,o={}) => {
        const hair=hairMaterial(o);
        oval(p,['roman','maya'].includes(o.civ)?'cleanFace':'skin',x,y,z,.225*s,.235*s,.20*s);
        oval(p,'skin',x,y-.005*s,z+.196*s,.042*s,.048*s,.045*s);
        for(const side of [-1,1]) {
            oval(p,'hairBlack',x+side*.079*s,y+.038*s,z+.185*s,.018*s,.024*s,.014*s);
            part(p,'box',[.067*s,.022*s,.02*s],hair,
                {x:x+side*.078*s,y:y+.081*s,z:z+.182*s,rz:side*-.055});
        }

        if(o.civ==='roman'||o.civ==='maya')return;
        if(o.civ==='egyptian'){
            oval(p,hair,x,y-.17*s,z+.15*s,.078*s,.10*s,.081*s);
            return;
        }
        if(o.civ==='yamato'){
            for(const side of [-1,1]) oval(p,hair,x+side*.046*s,y-.062*s,z+.191*s,.057*s,.019*s,.023*s,{rz:side*-.37});
            oval(p,hair,x,y-.177*s,z+.15*s,.073*s,.118*s,.074*s);return;
        }
        const rich=o.civ==='persian';
        oval(p,hair,x,y-.154*s,z+.118*s,(rich?.192:.176)*s,(rich?.159:.141)*s,.131*s);
        for(const side of [-1,1]){
          oval(p,hair,x+side*.151*s,y-.094*s,z+.103*s,.053*s,.098*s,.072*s,{rz:-side*.4});
          oval(p,hair,x+side*.057*s,y-.064*s,z+.192*s,.079*s,.034*s,.036*s,{rz:-side*.23});
        }
    };
    // Each weapon is authored around its grip, then moved/tilted as ONE rigid
    // assembly before the arm pose. The bottom of a shaft cannot drift off the palm.
    const held = (p,name,bone,grip,build,pitch=.42,outward=null) => {
        const pieces=[];build(pieces);
        const m=M(), out=outward!=null ? outward : (name==='bow'?.175:grip[0]<0?.12:-.12);
        const frame=m.multiply(m.translation(...grip),m.multiply(m.rotationX(pitch),m.rotationZ(out)));
        for(const piece of pieces) {
            piece.m=m.multiply(frame,piece.m);
            piece.bone=piece.arrow?'arrow':bone;
            piece.attachment=name;piece.grip=grip;piece.gripFrame=frame;
            p.push(piece);
        }
    };

    // Palm-local cosmetic shapes. The compact rig keeps the outline and loses
    // inlays, bindings and fine edges once they would occupy less than a pixel.
    const strip=(p,tex,rows,t={},diamond=false,compact=null)=>{
        part(p,'propStrip',[rows,diamond],tex,t);
        if(compact) p[p.length-1].compactStrip=compact;
    };
    const detail=p=>{p[p.length-1].closeDetail=true;};
    const band=(p,y,r,h,tex='leather')=>{
        part(p,'cylinder',[r,r,h,6],tex,{y});
        detail(p);
    };
    // A sickle: a short handle, and a blade that bends forward and back towards the reaper.
    function sickle(q,age) {
        const tex=!age||age==='stone'||age==='neolithic' ? 'rock' : age==='bronze' ? 'bronze' : 'iron';
        part(q,'cylinder',[.028,.024,.20,6],'wood',{y:.01});
        const C=[[.10,0],[.17,-.035],[.25,-.02],[.31,.05],[.32,.13],[.28,.20]];
        for (let i=1;i<C.length;i++) { const [y0,z0]=C[i-1],[y1,z1]=C[i],l=Math.hypot(y1-y0,z1-z0);
            part(q,'box',[.016,l+.012,i===C.length-1 ? .028 : .046],tex,{y:(y0+y1)/2,z:(z0+z1)/2,rx:Math.atan2(z1-z0,y1-y0)}); }
    }
    function axe(q,age,heavy=false) {
        const rough=age==='stone', early=rough||age==='neolithic';
        const y=heavy?.45:.40;
        part(q,'cylinder',[.033,.026,y+.22,6],early?'bark':'wood',{y:y/2-.055});
        if(rough) {
            part(q,'sphere',[1,6,4],'rock',{y,z:.044,sx:.102,sy:.119,sz:.139,rx:.24});
        } else {
            const head=early ? [[-.078,0,.026,.045],[-.008,0,.066,.081],[.105,.008,.047,.12],[.196,.021,.015,.106]]
                : [[-.075,0,.046,.054],[.055,0,.044,.058],[.146,.017,.031,.087],[.218,.031,.009,.14]];
            strip(q,early?'rock':age==='bronze'?'bronze':'iron',head,
                {y,rx:HPI,sy:heavy?1.18:1,sz:heavy?1.13:1},early,[head[0],head[1],head[3]]);
        }
        if(early) {
            for(const sign of [-1,1]){
                part(q,'box',[.025,.23,.033],'leather',{x:sign*(rough?.079:.052),y,z:.021,rx:sign*.36});
                detail(q);
            }
        }
        band(q,y-(early?.106:.067),.042,.045);
        if(!early) band(q,-.134,.034,.048);
    }
    // Militia club across the four ages: crude bark bludgeon in Stone, flint-spiked
    // cross-lashed club in Neolithic, cast bronze inlay in Bronze, and an extended
    // forged iron spike in Iron (mirroring how villager axes track the owner's era).
    function club(q,age) {
        const a=age||'stone', rough=a==='stone', neo=a==='neolithic', early=rough||neo, iron=a==='iron';
        // Beefy war-club haft (+20% cross-section width) tapering from palm grip to heavy head.
        const body=rough
            ? [[-.112,0,.040,.040],[.16,-.006,.047,.044],[.38,.016,.091,.086],[.50,.034,.098,.091],[.568,.038,.053,.050]]
            : neo
                ? [[-.112,0,.038,.038],[.17,-.004,.046,.043],[.35,.006,.079,.077],[.45,-.012,.094,.106],[.545,.004,.079,.082],[.585,.006,.048,.050]]
                : [[-.115,0,.037,.037],[.18,0,.043,.043],[.36,.006,.074,.074],[.46,.008,.086,.086],[.545,.008,.074,.074],[.582,.008,.043,.043]];
        strip(q,early?'bark':'wood',body,{},true,[body[0],body[2],body[body.length-2],body[body.length-1]]);
        if(rough) {
            band(q,.27,.070,.054,'leather');
            return;
        }
        const headY=.455;
        if(neo) {
            // Compact flint point (0.5x visible extrusion past the +0.094 club head).
            const spike=[[-.010,0,.046,.064],[.090,0,.045,.064],[.140,0,.028,.040],[.184,0,.006,.007]];
            strip(q,'rock',spike,{y:headY,rx:HPI},true,[spike[0],spike[1],spike[3]]);
            band(q,.365,.089,.030,'leather');
            band(q,.535,.084,.028,'leather');
            for(const side of [-1,1]) {
                part(q,'box',[.024,.190,.028],'leather',{x:side*.082,y:headY,z:.002,rx:.62});
                detail(q);
                part(q,'box',[.024,.190,.028],'leather',{x:side*.082,y:headY,z:.002,rx:-.62});
                detail(q);
            }
            return;
        }
        // Bronze & Iron inlays: 0.5x visible extrusion past the +0.094 head (+44% longer on Iron).
        const tex=iron?'iron':'bronze', reach=iron?.228:.187, mid=iron?.166:.144, backZ=iron?-.098:-.086;
        const spike=[[backZ,0,.030,.038],[.088,0,.044,.058],[mid,0,.027,.037],[reach,0,.005,.006]];
        strip(q,tex,spike,{y:headY,rx:HPI},true,[spike[0],spike[1],spike[3]]);
        band(q,.370,.083,.030,tex);
        band(q,.530,.080,.028,tex);
        band(q,-.108,.043,.046,iron?'iron':'leather');
    }
    const BOW_REST=.88, SPEAR_REST=.42, HAND_GRIP=[.37,.77,.045];
    function stave(q,elite,horizontal=false) {
        const reach=horizontal?.39:elite?.72:.64, curve=horizontal?.134:elite?.234:.205;
        const path=elite ? [[0,0,.033],[.28,.02,.031],[.59,.34,.026],[.87,1.08,.018],[1,1,.012]]
            : [[0,0,.032],[.36,.10,.029],[.72,.46,.022],[1,1,.012]];
        const rows=path.slice(1).reverse().map(([h,d,r])=>[-h*reach,-d*curve,r,r])
            .concat(path.map(([h,d,r])=>[h*reach,-d*curve,r,r]));
        const center=path.length-1;
        const base=horizontal?{y:.052,z:.39,rz:HPI}:{};
        strip(q,horizontal?'iron':'wood',rows,base,false,
            [rows[0],rows[center-2],rows[center],rows[center+2],rows[rows.length-1]]);
        // The chord meets the terminating stations on every LOD.
        if (!horizontal) {
            // A longbow's string is two halves that meet at the nock, where a hand can draw it,
            // and an arrow lies on it. The pose hides the arrow while there is none.
            for (const s of [-1,1]) { part(q,'box',[.012,reach,.012],'leather',{y:s*reach/2,z:-curve}); const k=q[q.length-1], ys=window.EngineMesh.box(.012,reach,.012).positions; k.vertexBones=[]; for(let i=1;i<ys.length;i+=3)k.vertexBones.push(ys[i]*s<0?'nock':'wristL'); }
            const n=q.length; part(q,'cylinder',[.011,.011,.60,5],'wood',{rx:HPI,z:-curve+.30}); strip(q,'iron',[[0,0,.022,.010],[.085,0,.003,.003]],{rx:HPI,z:-curve+.59},true);
            for (const a of [0,1,2]) part(q,'box',[.004,.050,.105],'cloth',{z:-curve+.075,x:Math.sin(a*2.094)*.022,y:Math.cos(a*2.094)*.022,rz:-a*2.094,team:true});
            for (let i=n;i<q.length;i++) q[i].arrow=true;
        } else part(q,'box',[.012,reach*2,.012],'leather',{...base,z:(base.z||0)-curve});
        if(!horizontal) {
            band(q,0,.047,.224);
            for(const side of [-1,1]) {
                band(q,side*.124,.043,.028,elite?'gold':'leather');
                if(elite) {
                    part(q,'box',[.031,.076,.031],'gold',{y:side*reach*.958,z:-curve*1.03,rx:side*.19});
                    detail(q);
                }
            }
        }
    }
    // A spear is held by its shaft (build 1481): `reach` in front of the palm, `butt`
    // behind it, shod with a spike. Until then the shaft began in the fist.
    function pole(q,reach,butt,elite=false) {
        part(q,'cylinder',[.022,.028,reach+butt,6],'wood',{y:(reach-butt)/2});
        strip(q,'iron',[[0,0,.025,.025],[.064,0,.065,.028],[.217,0,.004,.004]],{y:reach-.008},true);
        strip(q,'iron',[[-.13,0,.004,.004],[-.02,0,.034,.034],[.05,0,.031,.031]],{y:-butt},true);
        band(q,reach-.03,.032,.066);
        band(q,0,.033,.24);
        if(elite) strip(q,'cloth',[[0,0,.016,.083],[.245,.04,.008,.006]],
            {y:reach-.11,rx:HPI,team:true});
    }
    // The legionary's pilum (build 1515): a stout shaft up to a wooden block, then a long bare
    // shank of thin metal with a small head. He carries it upright (SPEARMEN), so the point
    // stands above his helmet: leaning forward it hid behind him, seen from the front.
    function pilum(q) {
        part(q,'cylinder',[.030,.035,1.10,6],'wood',{y:.05});
        strip(q,'iron',[[-.12,0,.004,.004],[-.02,0,.034,.034],[.05,0,.031,.031]],{y:-.48},true);
        part(q,'frustum',[.115,.115,.066,.066,.20],'wood',{y:.555});
        band(q,.575,.062,.036); band(q,.75,.046,.032);
        part(q,'cylinder',[.021,.026,.62,6],'iron',{y:1.05});
        strip(q,'iron',[[0,0,.058,.058],[.20,0,.004,.004]],{y:1.34},true);
        band(q,0,.033,.24);
    }
    const SPEARS={hoplite:[1.02,.52],phalanx:[1.30,.60],javelin:[.98,.34],spear:[1.18,.38],lance:[1.33,.42],chariot:[1.20,.36]};
    // The palm that carries a long shaft turns with the shaft, on a wrist of its own.
    const onWrist=(p,grip,bone='foreR')=>{
        const palm=p.find(q=>q.bone===bone && q.tex==='skin' && grip.every((v,i)=>Math.abs(v-q.m[12+i])<1e-6));
        return palm.bone='wristR';
    };
    function sidearm(q,o) {
        if(o.unit==='berserker') return axe(q,'iron',true);
        if(o.unit==='legionary') return pilum(q);
        if(o.unit==='hoplite'||o.unit==='phalanx') return pole(q,...SPEARS[o.unit]);
        part(q,'cylinder',[.035,.035,.23,6],'leather',{});
        const curved=o.unit==='samurai', mac=o.unit==='jaguar_warrior';
        const length=.82;
        if(!mac) {
            // Oriented 90° around the long axis so the sharp cutting edge leads the +Z swing.
            part(q,'box',[.081,.051,curved?.165:.247],'gold',{y:.119});
            const rows=[[.135,0,.025,.07],[.28,0,.023,.069],[length-.14,curved?-.04:0,.019,.048],[length,curved?-.087:0,.004,.004]];
            strip(q,'iron',rows,{},true,[rows[0],rows[2],rows[3]]);
            band(q,-.124,.049,.048,'gold');
        } else {
            strip(q,'bark',[[.10,0,.025,.037],[.23,0,.032,.084],[.72,0,.035,.094],[.78,0,.025,.065]]);
            for(const side of [-1,1])for(let i=0;i<4;i++) {
                part(q,'box',[.037,.102,.045],'iron',{z:side*(.097+i*.003),y:.29+i*.113});
                detail(q);
            }
        }
    }

    // Each people its own shield (build 1482), painted in the owner's colour as before. Rome
    // keeps its scutum, further down.
    const disc=(p,tex,x,y,z,rx,ry,d,t={})=>part(p,'cylinder',[1,1,d,18],tex,{x,y,z,rx:HPI,sx:rx,sz:ry,...t});
    const ownShield = (p,civ) => {
        const x=-.43,y=.99,L={bone:'wristL'},T={team:true,...L};
        if (civ==='egyptian') {                         // the hide shield: round above, square below
            const w=.255,h=.40; part(p,'box',[w*2+.05,h*1.42,.05],'leather',{x,y:y-.18,z:.19,...L}); disc(p,'leather',x,y+.10,.19,w+.025,.285,.05,L);
            part(p,'box',[w*2,h*1.36,.05],'cloth',{x,y:y-.172,z:.212,...T}); disc(p,'cloth',x,y+.10,.212,w,.26,.05,T);
            part(p,'box',[w*2,.055,.02],'bronze',{x,y:y-.05,z:.243,...L}); part(p,'box',[w*2,.055,.02],'bronze',{x,y:y-.27,z:.243,...L}); oval(p,'bronze',x,y+.16,.24,.085,.085,.035,L);
        } else if (civ==='persian') {                          // the shield of the guard: an oval with two bites out of it
            for (const s of [-1,1]) { oval(p,'bronze',x,y+s*.215,.185,.275,.255,.060,L); oval(p,'cloth',x,y+s*.215,.215,.238,.218,.060,T); }
            part(p,'box',[.27,.24,.05],'bronze',{x,y,z:.19,...L}); part(p,'box',[.20,.26,.055],'cloth',{x,y,z:.222,...T});
            part(p,'box',[.045,.74,.02],'bronze',{x,y,z:.262,...L}); oval(p,'bronze',x,y,.262,.080,.105,.050,L);
        } else if (civ==='viking') {                           // painted quarters, an iron boss, a hide edge
            disc(p,'leather',x,y,.185,.365,.365,.055,L);
            for (let i=0;i<4;i++) part(p,'wedge',[.335,.075,i*HPI,(i+1)*HPI],i%2?'cloth':'white',{x,y,z:.200,rz:.35,...(i%2?T:L)});
            oval(p,'iron',x,y,.262,.095,.095,.070,L);
        } else if (civ==='yamato') {                           // a board of planks with the owner's band
            for (const s of [-1,0,1]) part(p,'box',[.168,.80-Math.abs(s)*.05,.045],'wood',{x:x+s*.172,y:y-.05,z:.195-Math.abs(s)*.022,ry:s*.22,...L});
            part(p,'box',[.50,.30,.03],'cloth',{x,y:y+.02,z:.232,...T}); disc(p,'bronze',x,y+.02,.25,.095,.095,.02,L);
            for (const s of [-1,1]) part(p,'box',[.53,.045,.035],'iron',{x,y:y-.05+s*.31,z:.225,...L});
        } else if (civ==='maya') {                             // a small round shield fringed with feathers
            const F=['featherGreen','featherBlue','featherGreen','featherYellow','featherGreen','featherBlue','featherGreen'];
            F.forEach((tex,i)=>{const a=(i-3)*.30; part(p,'propStrip',[[[-.27,0,.012,.010],[-.17,0,.042,.012],[0,0,.032,.012]],false],tex,{x:x+Math.sin(a)*.24,y:y+.03-Math.cos(a)*.24,z:.195,rz:a,...L});});
            disc(p,'bronze',x,y+.05,.20,.300,.300,.05,L); oval(p,'cloth',x,y+.05,.215,.255,.255,.070,T);
            disc(p,'bronze',x,y+.05,.272,.135,.135,.02,L); oval(p,'featherGreen',x,y+.05,.275,.080,.080,.035,L);
        } else {                                               // the aspis: a broad bronze rim, a sun on the face
            disc(p,'bronze',x,y,.185,.385,.385,.05,L); oval(p,'cloth',x,y,.20,.325,.325,.085,T);
            for (let i=0;i<8;i++) { part(p,'propStrip',[[[.085,0,.030,.012],[.225,0,.004,.010]],false],'bronze',{x,y,z:.268,rz:i*Math.PI/4,rx:.10,...L}); }
            oval(p,'bronze',x,y,.275,.072,.072,.030,L);
        }
    };
    // Egypt's khopesh: straight from the guard, then a sickle that cuts with its outer edge.
    const khopesh = q => {
        part(q,'cylinder',[.032,.036,.26,6],'leather',{y:.02}); part(q,'box',[.07,.045,.11],'bronze',{y:.15}); band(q,-.12,.046,.05,'bronze');
        strip(q,'iron',[[.15,0,.022,.036],[.33,-.012,.021,.036],[.42,.034,.020,.048],[.52,.105,.018,.060],[.62,.140,.016,.062],[.72,.120,.013,.050],[.79,.050,.006,.018]],{},true);
    };
    // The samurai (build 1482): both hands on a long blade, plates at shoulder and hip, the
    // owner's banner on his back.
    const katana = q => {
        part(q,'cylinder',[.028,.030,.40,6],'hairBlack',{y:-.06}); band(q,-.25,.036,.035,'bronze'); part(q,'cylinder',[.082,.082,.022,10],'bronze',{y:.155});
        strip(q,'iron',[[.165,0,.016,.040],[.45,-.012,.015,.038],[.78,-.045,.013,.034],[1.02,-.088,.010,.028],[1.12,-.118,.003,.004]],{},true);
    };
    const plates = p => {
        for (const s of [-1,1]) for (let i=0;i<3;i++) {
            const L={bone:s<0?'armL':'armR'}; part(p,'box',[.050,.105,.30],'cloth',{x:s*(.435+i*.026),y:1.235-i*.095,rz:s*(.42-.05*i),team:true,...L}); part(p,'box',[.056,.024,.31],'iron',{x:s*(.452+i*.026),y:1.186-i*.095,rz:s*(.42-.05*i),...L});
        }
        for (let i=0;i<10;i++) { const a=(i-4.5)*.628; for (const k of [0,1]) part(p,'box',[.17,.105,.032],k?'iron':'cloth',{x:Math.sin(a)*(.285+k*.022),y:.655-k*.10,z:Math.cos(a)*(.235+k*.020),ry:a,team:!k}); }
        for (let i=0;i<3;i++) part(p,'box',[.42-.03*i,.020,.05],'bronze',{y:1.20-i*.11,z:.200+.004*i});
        part(p,'cylinder',[.015,.017,1.22,5],'bark',{x:.0,y:1.56,z:-.29}); part(p,'cylinder',[.011,.011,.29,5],'bark',{x:.13,y:2.16,z:-.29,rz:HPI});
        part(p,'box',[.26,.54,.016],'cloth',{x:.142,y:1.875,z:-.29,team:true}); disc(p,'white',.142,1.96,-.29,.080,.080,.024);
    };
    // The jaguar's own head over the warrior's brow; his fan of feathers stands behind it as before.
    const jaguarHead = p => {
        const S='hairBlond', y=1.49;
        part(p,'dome',[1,14],S,{y:y+.075,z:-.01,sx:.275,sy:.255,sz:.265}); oval(p,S,0,y+.235,.205,.115,.070,.135); oval(p,'white',0,y+.200,.275,.098,.050,.082); oval(p,'hairBlack',0,y+.255,.335,.045,.030,.022);
        for (const s of [-1,1]) {
            oval(p,S,s*.165,y+.315,-.015,.066,.070,.034); oval(p,'hairBlack',s*.165,y+.310,.012,.036,.040,.016);
            oval(p,'featherGreen',s*.088,y+.285,.215,.030,.024,.016); part(p,'cylinder',[.014,.002,.075,4],'white',{x:s*.072,y:y+.150,z:.305});
            oval(p,S,s*.225,y-.055,-.02,.060,.17,.14);
            for (const [a,b,c] of [[.150,.235,.125],[.215,.165,.060],[.225,.150,-.080],[.105,.300,-.130],[.175,.225,-.150],[.255,.055,.020],[.262,-.02,-.05],[.255,-.12,.03],[.245,-.16,-.10],[.09,.155,-.245]]) oval(p,'hairBlack',s*a,y+b,c,.034,.030,.030);
        }
        oval(p,'hairBlack',0,y+.335,.02,.028,.018,.040); oval(p,'hairBlack',0,y+.30,-.20,.034,.030,.028);
        part(p,'cylinder',[.262,.266,.040,12],'bronze',{y:y+.085,z:-.005});
    };
    const headgear = (p,civ,kind,x,y,z,s=1) => {
        const S=v=>v*s, military=kind==='military';
        y+=S(.075); // brow clears the eyes; the shell still overlaps the skull
        const dome=(tex,team=false)=>part(p,'dome',[1,16],tex,
            {x,y:y+S(.045),z,sx:S(.253),sy:S(.24),sz:S(.235),team});
        if(military && civ!=='egyptian' && civ!=='maya') {   // the Maya fight under feathers, not iron (b1060)
            dome('iron');
            oval(p,'iron',x,y-S(.085),z-S(.17),S(.20),S(.16),S(.075));
            part(p,'cylinder',[S(.252),S(.255),S(.055),16],'iron',{x,y:y+S(.044),z});
            // Rounded cheek guards frame the exposed face instead of hiding it.
            for(const side of [-1,1]) oval(p,'iron',x+side*S(.214),y-S(.08),z+S(.035),S(.048),S(.14),S(.16));
        }
        if(civ==='greek') {
            if(military) {
                // A curved sagittal plume, broad in profile like the reference.
                part(p,'dome',[1,16],'cloth',{x,y:y+S(.179),z:z-S(.025),sx:S(.047),sy:S(.24),sz:S(.33),team:true});
                part(p,'box',[S(.065),S(.04),S(.33)],'gold',{x,y:y+S(.179),z});
            } else part(p,'cylinder',[S(.222),S(.228),S(.045),12],kind==='priest'?'foliage':'cloth',
                {x,y:y+S(.085),z,team:kind!=='priest'});
        } else if(civ==='egyptian') {
            dome('cloth',true);
            for(const side of [-1,1]) oval(p,'cloth',x+side*S(.213),y-S(.07),z-S(.055),S(.067),S(.20),S(.16),{team:true});
            part(p,'cylinder',[S(.232),S(.235),S(.04),12],'gold',{x,y:y+S(.05),z});
            if(kind==='priest') part(p,'cylinder',[S(.105),S(.17),S(.19),12],'gold',{x,y:y+S(.29),z});
        } else if(civ==='yamato') {
            if(military) {
                part(p,'cylinder',[S(.235),S(.31),S(.12),12],'iron',{x,y:y-S(.04),z:z-S(.035)});
                for(const side of [-1,1]) part(p,'cylinder',[S(.014),S(.035),S(.20),8],'gold',
                    {x:x+side*S(.07),y:y+S(.21),z:z+S(.21),rz:side*-.55});
            } else if(kind==='priest') part(p,'cylinder',[S(.065),S(.15),S(.29),10],'bark',{x,y:y+S(.18),z});
            // Brim at head centre + .11: just above the .085-high eyebrows.
            else part(p,'cylinder',[S(.025),S(.37),S(.18),16],'thatch',{x,y:y+S(.125),z});
        } else if(civ==='maya') {
            // Feathers (b1060, coloured b1068 by asp67): a worker wears one bright green
            // plume, a single-plumed soldier one red, and the many-plumed -- soldiers of
            // rank and the priest -- a fan of red, green, yellow and blue.
            part(p,'cylinder',[S(.232),S(.236),S(.05),12],military?'gold':'cloth',{x,y:y+S(.05),z,team:!military});
            const fan=military||kind==='priest';
            const plumes=fan?[-.45,-.15,.15,.45]:[0];
            const colours=fan?['feather','featherGreen','featherYellow','featherBlue']:[kind==='worker'?'featherGreen':'feather'];
            plumes.forEach((a,i)=>part(p,'box',[S(.05),S(fan?.42:.28),S(.025)],colours[i],
                {x:x+Math.sin(a)*S(.16),y:y+S(.26),z:z-S(.12),rz:-a}));
        } else if(civ==='viking') {
            // A plain iron cap with a nose guard -- no horns (b1059); a wool cap otherwise.
            if(military) part(p,'box',[S(.05),S(.17),S(.04)],'iron',{x,y:y-S(.07),z:z+S(.24)});
            else if(kind==='priest') dome('cloth',true);
            else part(p,'dome',[1,12],'leather',{x,y:y+S(.06),z,sx:S(.24),sy:S(.17),sz:S(.23)});
        } else if(civ==='roman') {
            // The galea's transverse crest for soldiers; a laurel band otherwise (b1058).
            if(military) {
                part(p,'dome',[1,16],'cloth',{x,y:y+S(.24),z,sx:S(.33),sy:S(.18),sz:S(.05),team:true});
                part(p,'box',[S(.36),S(.035),S(.06)],'gold',{x,y:y+S(.24),z});
            } else if(kind==='priest') dome('cloth',true);
            else part(p,'cylinder',[S(.232),S(.236),S(.04),12],'foliage',{x,y:y+S(.06),z});
        } else if(civ==='persian') {
            // Unarmored heads need a lower cap; the military cap rests on its helmet.
            const lift=military?.24:.16;
            part(p,'cylinder',[S(.09),S(.23),S(.25),12],'cloth',{x,y:y+S(lift),z,team:true});
            oval(p,'cloth',x,y+S(lift+.13),z,S(.10),S(.06),S(.10),{team:true});
        } else if(!military) {
            if(kind==='priest') dome('cloth',true);
            else part(p,'cylinder',[S(.025),S(.35),S(.17),12],'thatch',{x,y:y+S(.20),z});
        }
    };

    // A cape is one piece of cloth (EngineMesh.capeSheet) that the shader bends: how, the
    // unit carries in the slot behind its bones (EngineUnits.capeMotion).
    const cape = (p,y=1.25,z=-.22,s=1) => {
        const q={y:y+.035*s,z:z-.045*s,length:(s<.8?1.02:.80)*s};
        part(p,'capeSheet',[.50*s,.76*s,q.length],'cloth',{y:q.y,z:q.z,team:true});
        Object.assign(p[p.length-1],{cloth:q,capePaint:{y:y-.40*s,width:.62*s}});
        // the roll of cloth at the collar and a clasp on either side
        for (const side of [-1,1]) {
            part(p,'cylinder',[.040*s,.034*s,.27*s,6],'cloth',{x:side*.135*s,y:y+.045*s,z:z+.035*s,rz:side*(HPI-.16),ry:side*.42,team:true});
            const rx=s<.8 ? .187 : .266*s, rz=s<.8 ? .187 : .207*s, x=side*rx*.66, front=rz*Math.sqrt(1-.66*.66);
            oval(p,'bronze',x,y+(s<.8 ? -.02 : .005),front,.042*s,.042*s,.024*s,{ry:Math.atan2(x/(rx*rx),front/(rz*rz))});
        }
    };
    // Pads sit where they always did; asp67 had them made 0.8 of their old size (b1018; 0.7 was too small).
    const PAD = .8;
    const shoulders = (p,tex='iron',y=1.23,s=1) => {
        for(const side of [-1,1]) oval(p,tex,side*.33*s,y,0,.16*s*PAD,.115*s*PAD,.20*s*PAD,
            {bone:side<0?'armL':'armR'});
    };
    const onHead = (p,build) => { const n=p.length; build(); for (let i=n;i<p.length;i++) if (!p[i].bone) p[i].bone='head'; };
    const humanoid = (p,opts={}) => {
        shadow(p,.72);
        for(const side of [-1,1]) {
            const bone=side<0?'legL':'legR';
            const shin=side<0?'shinL':'shinR';
            // A ball at the hip, inside the tunic, and one at the knee: they cover the cut ends of
            // thigh and shin however far the leg swings. From low down one saw into them.
            oval(p,'leather',side*.13,.68,0,.106,.106,.106,{bone});
            part(p,'cylinder',[.10,.102,.325,10],'leather',{x:side*.13,y:.5175,bone});
            oval(p,'leather',side*.13,KNEE,0,.1085,.1085,.1085,{bone:shin});
            part(p,'cylinder',[.102,.115,.27,10],'leather',{x:side*.13,y:.23,bone:shin});
            part(p,'shoe',[.23,.20,.38],'leather',{x:side*.13,z:.055,bone:side<0?'footL':'footR'});
            const arm=side<0?'armL':'armR';
            // Upper arm, elbow and forearm: as long and as thick as the one straight arm was.
            const fore=side<0?'foreL':'foreR', sleeve=opts.sleeves||'leather';
            part(p,'cylinder',[.10,.0925,.215,10],sleeve,{x:side*.3298,y:1.1020,rz:side*.10,bone:arm});
            oval(p,sleeve,side*.34,ELBOW,0,.0965,.0965,.0965,{bone:fore});
            part(p,'cylinder',[.0925,.085,.21,10],sleeve,{x:side*.3505,y:.8955,rz:side*.10,bone:fore});
            oval(p,'skin',side*.37,.77,.045,.09,.11,.095,{bone:fore});
        }
        part(p,'cylinder',[.258,.29,.65,12],'cloth',{y:.98,sz:.78,team:true});
        part(p,'cylinder',[.259,.267,.075,12],'leather',{y:.88,sz:.8});
        part(p,'box',[.08,.065,.045],'gold',{y:.88,z:.22});
        onHead(p,()=>face(p,0,1.49,0,1,opts));
        part(p,'cylinder',[.264,.268,.044,12],'leather',{y:1.273,sz:.776});
        for(const side of [-1,1])part(p,'cylinder',[.101,.099,.085,10],'leather',{x:side*.36,y:.87,bone:side<0?'foreL':'foreR'});
        badge(p,opts.badge,1.08,0,.087,.57,.54);
    };

    // The neck, head and bridle share a pivot. Legs mirror each other across +Z.
    const HORSE_HIP_Y=.94, HORSE_HALF_STANCE=.174;
    // Horse coats (b1072), from the beards' palette: the tan the horses all wore, bay,
    // black, grey and chestnut. Picked per unit like hair (EngineUnits.coatVariant):
    // the same handle keeps its horse through redraws, age-ups and replays.
    const HORSE_COATS = ['leather', 'hairBrown', 'hairBlack', 'hairWhite', 'hairBlond'];
    EngineUnits.coatVariant = (identity='') => {
        let hash=7;
        for(const char of String(identity)) hash=(hash*131+char.charCodeAt(0))>>>0;
        return hash%HORSE_COATS.length;
    };
    const AXLE_Z=-1.85, WHEEL_RADIUS=.35;
    // Where a rider and a charioteer hold their spears. The rider's fist is out from the
    // knee, so that the butt passes the thigh and the saddlecloth.
    const RIDER_GRIP=[.42,1.31,.14], CART_GRIP=[.24,1.07,AXLE_Z+.14];
    const RIDER_ARMS={ L:{ shoulder:[-.25,1.66,0], elbow:[-.34,1.46,.06], hand:[-.29,1.40,.25] },
        R:{ shoulder:[.25,1.66,0], elbow:[.34,1.46,.06], hand:RIDER_GRIP } };
    const CART_ARMS={ L:{ shoulder:[-.18,1.24,AXLE_Z], elbow:[-.24,1.10,AXLE_Z+.06], hand:[-.20,1.10,AXLE_Z+.27] },
        R:{ shoulder:[.18,1.24,AXLE_Z], elbow:[.24,1.10,AXLE_Z+.06], hand:CART_GRIP } };
    const FOOT_ARMS={ L:{ shoulder:[-.34,1.22,0], elbow:[-.34,ELBOW,0], hand:[-.37,.77,.045] },
        R:{ shoulder:[.34,1.22,0], elbow:[.34,ELBOW,0], hand:[.37,.77,.045] } };
    const horse=(p,tier,coatIndex=0,cart=false)=>{
        const coat=HORSE_COATS[coatIndex]||'leather';
        const materials={coat, mane:coat==='hairBlack'||coat==='hairWhite'?'hairBrown':'hairBlack',
            harness:'hairBlack', brassTrim:'iron', blanket:'white', nose:'hairBrown', hairWhite:'white'};
        shadow(p,1.05);
        window.EngineMesh.mountParts().forEach(({label,mat,bone},index)=>{
            if (cart && /^(saddle|trim)/.test(label)) return;
            part(p,'horsePart',[index],materials[mat]||mat,{bone,team:mat==='cloth'});
            p[p.length-1].horse=label;
            const piece=p[p.length-1];
            bindLeg(piece,label);
            // The head turns on the neck.
            if (piece.bone==='head' && label!=='neck' && label!=='mane') piece.bone='poll';
            if (label==='neck') { const {positions}=window.EngineMesh.horsePart(index); piece.vertexBones=[]; for (let i=1;i<positions.length;i+=3) piece.vertexBones.push(positions[i]>1.75 ? 'poll' : 'head'); }
            if (label==='tail' || label==='mane') {
                // Leave the roots embedded. Only the back edge of each
                // six-sided mane ring flexes independently of the neck.
                const {positions}=window.EngineMesh.horsePart(index);
                piece.vertexBones=[];
                for (let i=0;i<positions.length;i+=3) {
                    const y=positions[i+1], j=i/3%6;
                    piece.vertexBones.push(label==='tail' ?
                        (y>1.20 ? '' : y>.65 ? 'tail' : 'tailTip') :
                        (y>1.80 ? 'poll' : j>=4 && y>1.32 ? 'mane' : 'head'));
                }
            }
        });
        for(const side of [-1,1]){
            const handBone=cart?'':'wristL';
            const path=cart ?
                [[side*.107,1.466,1.013],[side*.238,1.333,.692],[side*.30,1.26,.42],
                 [side*.35,1.23,-.33],[side*.25,1.19,-1.03],[-.20,1.10,AXLE_Z+.27]] :
                side<0 ? [[-.107,1.466,1.013],[-.20,1.40,.64],[-.28,1.395,.27]] :
                    [[.107,1.466,1.013],[.200,1.45,.66],[.197,1.50,.54],[.160,1.59,.45],[0,1.675,.39],[-.125,1.53,.38],[-.28,1.395,.27]];
            const ends=cart ? ['poll','head','head','','',''] : side<0 ? ['poll','head',handBone] : ['poll','head','head','head','head','head',handBone];
            for(let k=1;k<path.length;k++) {
                // Each end of a link goes with what it is tied to: bit, neck or fist. The far rein lies on the neck and crosses the mane.
                const from=ends[k-1], to=ends[k];
                riderLimb(p,null,'hairBlack',path[k-1],path[k],.009,.009,to);
                if (from===to) continue;
                const link=p[p.length-1], mesh=window.EngineMesh.cylinder(...link.args);
                link.vertexBones=[];
                for(let i=1;i<mesh.positions.length;i+=3) link.vertexBones.push(mesh.positions[i]<0 ? from : to);
            }
        }
        if (cart) return;
        part(p,'box',[.42,.065,.51],'cloth',{y:1.248,z:-.038,team:true});
        if(tier>=3){
          oval(p,'iron',0,1.765,1.047,.082,.14,.026,{rx:-.52,bone:'poll'});
          oval(p,'iron',0,1.02,.755,.244,.193,.055);
        }
    };
    // How much war a unit wears: 1 = levy/light, 2 = the line trooper,
    // 3 = elite. Derived from the specific unit id (see TIER below) so
    // militia / warrior / champion stop sharing one body.
    const builders = {
        worker: (o = {}) => {
            const p = [];
            humanoid(p, o);
            shoulders(p,'leather');   // caps the sleeve, whose top read as a flat disc
            onHead(p,()=>headgear(p, o.civ, o.civ === 'maya' ? 'worker' : 'civil', 0, 1.49, 0));   // the Maya's workers wear green (b1068)
            // The axe is a bone of its own, for in the field he puts it away and takes the sickle (build 1540).
            onWrist(p,[.37,.77,.045]);
            held(p,'axe','tool',[.37,.77,.045],q=>axe(q,o.age),.84,-.24);
            held(p,'sickle','sickle',[.37,.77,.045],q=>sickle(q,o.age),0,0);
            held(p,'sheaf','sheaf',[-.37,.77,.045],q=>{
                part(q,'cylinder',[.040,.030,.26,7],'thatch',{y:-.02}); part(q,'cylinder',[.085,.040,.20,7],'thatch',{y:.20});
            },0,0);
            return p;
        },
        infantry: (o = {}) => {
            const tier=o.tier||2, p=[];
            humanoid(p,o);
            onHead(p,()=>headgear(p,o.civ,tier===1?'civil':'military',0,1.49,0));
            if(o.unit==='jaguar_warrior') onHead(p,()=>jaguarHead(p));
            if(o.unit==='engineer') {
                // The engineer (b1110): a team-colour tabard under a leather apron, a
                // mallet in hand and a timber beam slung across the back -- a builder
                // who marches with the army, not a soldier.
                shoulders(p,'leather');
                part(p,'frustum',[.30,.04,.25,.04,.53],'cloth',{y:.67,z:.22,team:true});
                part(p,'frustum',[.25,.03,.21,.03,.40],'leather',{y:.60,z:.24});
                held(p,'mallet',onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>{
                    part(q,'cylinder',[.028,.028,.60,6],'wood',{y:.20});
                    part(q,'box',[.14,.152,.27],'wood',{y:.45});
                    for(const z of [-.123,.123]) part(q,'box',[.15,.16,.04],'iron',{y:.45,z});
                    band(q,.36,.038,.045);
                },.70,-.24);
                part(p,'box',[.07,.95,.07],'wood',{y:1.08,z:-.21,rz:.6});
            } else if(tier===1) {
                shoulders(p,'leather');
                held(p,'club',onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>club(q,o.age),.70,-.24);
            } else {
                shoulders(p);
                // Polished breastplate behind a team-colour tabard.
                oval(p,'iron',0,1.15,0,.27,.19,.235);
                part(p,'frustum',[.30,.04,.25,.04,.53],'cloth',{y:.67,z:.22,team:true});
                badge(p,o.badge,1.12,0,.08,.61,.58);
                const samurai=o.unit==='samurai';
                if(samurai) plates(p); else cape(p);
                // Convex shield: rim, painted face and raised boss follow the left arm.
                const shieldX=-.43, shieldY=.99;
                if(samurai) ;                                  // no hand free for one
                else if(o.civ==='roman') {
                    // The scutum (b1070): a tall curved rectangle in the owner's colour,
                    // gold-edged, a gold boss, and the gold wings above and below it.
                    const L={bone:'wristL'};
                    part(p,'box',[.30,.92,.05],'gold',{x:shieldX,y:.99,z:.20,...L});                 // the edge
                    part(p,'box',[.26,.86,.05],'cloth',{x:shieldX,y:.99,z:.225,team:true,...L});     // the face
                    for(const side of [-1,1]) {   // the curve: side panels swept back
                        part(p,'box',[.13,.92,.05],'gold',{x:shieldX+side*.19,y:.99,z:.17,ry:side*.5,...L});
                        part(p,'box',[.11,.86,.05],'cloth',{x:shieldX+side*.185,y:.99,z:.19,ry:side*.5,team:true,...L});
                    }
                    oval(p,'gold',shieldX,.99,.27,.075,.075,.045,L);                                  // the boss
                    for(const dy of [-1,1]) for(const side of [-1,1])   // the wings
                        part(p,'box',[.025,.24,.02],'gold',{x:shieldX+side*.05,y:.99+dy*.22,z:.255,rz:side*dy*.55,...L});
                } else ownShield(p,o.civ);
                const name=o.unit==='berserker'?'axe':EngineUnits.SPEARMEN[o.unit]?'spear':o.unit==='jaguar_warrior'?'club':'sword';
                const wide=name!=='spear';
                held(p,name,onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>samurai?katana(q):o.civ==='egyptian'&&name==='sword'?khopesh(q):sidearm(q,o),
                    wide?.84:EngineUnits.SPEARMEN[o.unit],samurai?0:wide?-.24:null);
                if(tier>=3) {
                    part(p,'cylinder',[.245,.25,.035,12],'gold',{y:1.28,sz:.80});
                    for(const side of [-1,1]) oval(p,'iron',side*.13,.33,.07,.105,.16,.09,{bone:side<0?'shinL':'shinR'});
                }
            }
            return p;
        },
        ranged: (o = {}) => {
            const tier = o.tier || 1;
            const p = [];
            humanoid(p, { ...o, sleeves: 'leather' });
            shoulders(p,'leather');
            if (tier >= 2) onHead(p,()=>headgear(p, o.civ, 'military', 0, 1.47, 0));
            else if (o.civ) onHead(p,()=>headgear(p, o.civ, 'civil', 0, 1.49, 0));
            else part(p, 'sphere', [1, 8, 6], 'leather', { y: 1.53, sx: 0.18, sy: 0.11, sz: 0.18 }); // generic cap
            const throwing=o.unit==='axe_thrower'||o.unit==='slinger';
            if (throwing) {
                if(o.unit==='axe_thrower') held(p,'axe',onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>axe(q,'neolithic'),.52);
                else held(p,'sling',onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>{
                    for(const side of [-1,1]) riderLimb(q,null,'leather',[0,0,0],[0,-.35,side*.075],.014,.014);
                    part(q,'sphere',[1,6,4],'leather',{y:-.35,sx:.054,sy:.049,sz:.096});
                });
            } else {
                const cross=tier===2 && o.unit!=='plumed_archer';
                // Keep the entire prop and its palm on a shared wrist pivot.
                const side=cross?'R':'L', grip=[cross?.37:-.37,.77,.045];
                const palm=p.find(piece=>piece.bone==='fore'+side && piece.tex==='skin' && piece.kind==='sphere');
                palm.bone='wrist'+side;
                if(cross) held(p,'crossbow',palm.bone,grip,q=>{
                    part(q,'box',[.08,.085,.65],'wood',{y:.045,z:.16});
                    part(q,'box',[.039,.021,.43],'iron',{y:.096,z:.24});
                    stave(q,false,true);
                },-.22);
                else held(p,'bow',palm.bone,grip,q=>stave(q,tier>=3||o.unit==='plumed_archer'),BOW_REST);
                const back=tier>=3?-.385:-.28;   // over the cape, not through it
                part(p,'cylinder',[.082,.066,.46,6],'bark',{x:.10,y:1.12,z:back,rz:-.5});
                for(const j of [-1,0,1]){
                    part(p,'box',[.026,.22,.022],'wood',{x:.25+.042*j,y:1.39-.025*j*j,z:back,rz:-.5-j*.13});
                    detail(p);
                    part(p,'box',[.038,.082,.046],'cloth',{x:.282+.051*j,y:1.45-.025*j*j,z:back,rz:-.5-j*.13,team:true});
                    detail(p);
                }
            }
            if (tier >= 3) cape(p);
            return p;
        },
        priest: (o = {}) => {
            const p=[];
            humanoid(p,{...o,sleeves:'cloth'});
            shoulders(p,'cloth');   // in the robe's cloth, like the sleeves
            part(p,'cylinder',[.235,.37,.83,14],'cloth',{y:.51,sz:.85});
            part(p,'frustum',[.18,.035,.15,.035,.85],'cloth',{y:.12,z:.27,team:true});
            cape(p,1.25,-.23,1.12);
            onHead(p,()=>headgear(p,o.civ,'priest',0,1.49,0));
            held(p,'staff',onWrist(p,[.37,.77,.045]),[.37,.77,.045],q=>{
                part(q,'cylinder',[.035,.035,1.42,10],'wood',{y:.07});
                strip(q,'gold',[[.73,0,.041,.041],[.82,0,.117,.086],[.96,0,.019,.016]],{},true);
                band(q,.713,.053,.058,'gold');
                band(q,-.61,.045,.062);
            });
            return p;
        },
        cavalry: (o = {}) => {
            if (o.unit === 'horse_carriage') {
                // Leave room for the hocks and tail at full extension. The
                // shafts run outside the barrel up to a padded breast strap.
                const p = [], z=AXLE_Z, y=WHEEL_RADIUS;
                horse(p, 1, o.coat || 0, true);
                part(p,'disc',[.72,12],'shadow',{y:.05,z,blend:true});
                part(p,'cylinder',[.044,.044,.98,8],'bark',{y,z,rz:Math.PI/2});
                part(p,'box',[.64,.15,.65],'wood',{y:.48,z});
                part(p,'box',[.62,.39,.07],'wood',{y:.71,z:z+.30});
                part(p,'box',[.72,.05,.10],'bark',{y:.92,z:z+.30});
                part(p,'box',[.63,.085,.12],'leather',{y:.99,z:.52});
                for(const side of [-1,1]) {
                    const x=.43*side,bone='wheels';
                    part(p,'box',[.06,.36,.62],'wood',{x:side*.30,y:.71,z});
                    part(p,'box',[.075,.055,.65],'cloth',{x:side*.30,y:.875,z,team:true});
                    riderLimb(p,null,'bark',[side*.31,.73,z+.23],[side*.37,.98,.48],.031,.035);
                    riderLimb(p,null,'leather',[side*.37,.98,.48],[side*.20,1.25,.25],.045,.045);
                    riderLimb(p,null,'leather',[side*.37,.98,.48],[side*.18,.95,.69],.048,.045);
                    part(p,'box',[.10,.087,.10],'iron',{x:side*.365,y:.98,z:.48});
                    for(let i=0;i<16;i++) {
                        const rx=i*Math.PI/8;
                        part(p,'box',[.084,.055,.132],'bark',{x,y:y+.3225*Math.cos(rx),z:z+.3225*Math.sin(rx),rx,bone});
                    }
                    for(let i=0;i<3;i++) part(p,'box',[.045,.60,.038],'wood',{x,y,z,rx:i*Math.PI/3,bone});
                    part(p,'cylinder',[.074,.074,.142,10],'wood',{x,y,z,rz:Math.PI/2,bone});
                    part(p,'cylinder',[.046,.046,.025,8],'iron',{x:side*.505,y,z,rz:Math.PI/2,bone});
                    part(p,'cylinder',[.072,.066,.36,7],'leather',{x:side*.085,y:.71,z});
                }
                part(p, 'cylinder', [0.14, 0.17, 0.44, 6], 'cloth', { y: 1.06, z, team: true });        // rider
                badge(p, o.badge, 1.10, z, 0.06, 0.41, 0.38);                                              // rider chest badge
                face(p,0,1.41,z,.75,o);
                headgear(p, o.civ, 'military', 0, 1.44, z, 0.75);                                          // helmet
                for(const side of [-1,1]) {
                    const suffix=side<0?'L':'R', { shoulder, elbow, hand }=CART_ARMS[suffix], arm='arm'+suffix, fore='fore'+suffix;
                    riderLimb(p,'upperArm'+suffix,'leather',shoulder,elbow,.070,.064,arm);
                    oval(p,'leather',...elbow,.066,.067,.066,{bone:fore});
                    riderLimb(p,'forearm'+suffix,'skin',elbow,hand,.061,.052,fore);
                    oval(p,'skin',...hand,.065,.075,.067,{bone:fore});
                    oval(p,'iron',...shoulder,.105*PAD,.085*PAD,.125*PAD,{bone:arm});
                }
                held(p,'chariot-spear',onWrist(p,CART_GRIP),CART_GRIP,q=>pole(q,...SPEARS.chariot));
                return p;
            }
            const tier = o.tier || 2;
            const p = [];
            horse(p, tier, o.coat || 0);
            // A seated pelvis meets the saddle. Thighs wrap outward and forward
            // to the knees; calves hang outside the horse, with boots facing +Z.
            const torso=p.length;
            part(p, 'cylinder', [0.185, 0.195, 0.44, 12], 'cloth', { y: 1.48, team: true });
            badge(p, o.badge, 1.52, 0, 0.07, 0.48, 0.45); // rider chest — torso r≈0.18 here
            part(p,'sphere',[1,16,12],'cloth',{y:1.28,z:-.04,sx:.196,sy:.196,sz:.196,team:true});
            for(let i=torso;i<p.length;i++) p[i].bone='rider';
            for(const side of [-1,1]) {
                const suffix=side<0?'L':'R',hip=[side*.12,1.345,-.05];
                const knee=[side*.37,1.10,.22],ankle=[side*.38,.81,.14];
                oval(p,'leather',...hip,.092,.092,.092);
                riderLimb(p,'thigh'+suffix,'leather',hip,knee,.092,.095);
                oval(p,'leather',...knee,.10,.10,.10);
                riderLimb(p,'calf'+suffix,'leather',knee,ankle,.085,.072);
                part(p,'shoe',[.20,.15,.32],'leather',{x:side*.38,y:.725,z:.22});
                if(tier>=3) oval(p,'iron',side*.37,1.11,.285,.080,.090,.040);
            }
            const upper=p.length;
            face(p,0,1.85,0,.8,o);
            const trunk=p.length;
            if(tier>=2) {
                oval(p,'iron',0,1.59,0,.183,.11,.165);
                cape(p,1.68,-.16,.7);
            }
            const headgearAt=p.length;
            headgear(p, o.civ, tier === 1 ? 'civil' : 'military', 0, 1.88, 0, 0.8);
            for(let i=upper;i<p.length;i++) p[i].bone=p[i].cloth || (tier>=2 && i>=trunk && i<headgearAt) ? 'rider' : 'riderHead';
            for(const side of [-1,1]) {
                const suffix=side<0?'L':'R',bone='arm'+suffix,fore='fore'+suffix;
                const { shoulder, elbow, hand }=RIDER_ARMS[suffix];
                riderLimb(p,'upperArm'+suffix,'leather',shoulder,elbow,.092,.083,bone);
                oval(p,'leather',...elbow,.085,.085,.085,{bone:fore});
                riderLimb(p,'forearm'+suffix,tier>=3?'leather':'skin',elbow,hand,.078,.068,fore);
                oval(p,'skin',...hand,.082,.090,.085,{bone:fore});
                oval(p,tier>=2?'iron':'leather',...shoulder,.125*PAD,.10*PAD,.15*PAD,{bone});
            }
            const weapon=tier===1?'javelin':tier===2?'spear':'lance';
            held(p,weapon,onWrist(p,RIDER_GRIP),RIDER_GRIP,q=>pole(q,...SPEARS[weapon],tier>=3));
            return p;
        }
    };

    // Specific unit id → visual tier. Unlisted ids fall back per category
    // (ranged reads as the plain archer, everything else as the line trooper).
    // Uniques dress by their station: hoplite a trooper, phalanx/samurai elite.
    const TIER = {
        militia: 1, warrior: 2, champion: 3,
        archer: 1, crossbowman: 2, elite_archer: 3,
        scout_cavalry: 1, cavalry: 2, heavy_cavalry: 3,
        slinger: 1, hoplite: 2, phalanx: 3, samurai: 3,
        legionary: 3, equites: 2, berserker: 3, axe_thrower: 1, engineer: 1,
        scout: 1, spotter: 1, jaguar_warrior: 3, plumed_archer: 2   // spotter: its id until b1077, in older transcripts
    };

    // Limb pivots per type (unit-local space, before facing/world transforms).
    const HUMAN_PIVOTS = {
        legL: [-0.13, 0.68, 0], legR: [0.13, 0.68, 0],
        armL: [-0.34, 1.22, 0], armR: [0.34, 1.22, 0]
    };
    const PIVOTS = {
        worker: HUMAN_PIVOTS, infantry: HUMAN_PIVOTS, ranged: HUMAN_PIVOTS, priest: HUMAN_PIVOTS,
        cavalry: {
            legFL: [-HORSE_HALF_STANCE, HORSE_HIP_Y, 0.44], legFR: [HORSE_HALF_STANCE, HORSE_HIP_Y, 0.44],
            legBL: [-HORSE_HALF_STANCE, HORSE_HIP_Y, -0.44], legBR: [HORSE_HALF_STANCE, HORSE_HIP_Y, -0.44],
            armL: [-0.25, 1.66, 0], armR: [0.25, 1.66, 0],
            head: [0, 0.98, 0.5] // neck root — the walk nod swings the whole neck
        }
    };

    // opts.civ ('greek' | 'egyptian' | 'yamato' | 'persian') picks the cultural
    // headgear/accents; opts.unit (specific id like 'champion') picks the tier
    // dressing. Omit both for the generic look (engine-test).
    // The Maya's spotter carries a Scarlet Macaw on its left shoulder (asp67's idea,
    // b1060): perched sleekly behind the shoulder crest (clear of the arm), then
    // pitching smoothly into level flight with articulated 4-band wings, lagging blue
    // primary wingtips, and a 7-feather tail that spreads into a steering rudder.
    const PARROT_Z = -0.055; // seated slightly back so tail & folded wings clear the shoulder pad and arm
    EngineUnits.PARROT_SEAT = [-.36, 1.44, -.02 + PARROT_Z];
    const PARROT_HEAD_ROOT = [-.36, 1.560, .025 + PARROT_Z];
    const PARROT_TAIL_ROOT = [-.36, 1.325, -.085 + PARROT_Z];
    const PARROT_WING_ROOT_L = [-.432, 1.495, -.005 + PARROT_Z], PARROT_WING_ROOT_R = [-.288, 1.495, -.005 + PARROT_Z];
    const PARROT_TIP_ROOT_L  = [-.440, 1.345, -.068 + PARROT_Z], PARROT_TIP_ROOT_R  = [-.280, 1.345, -.068 + PARROT_Z];
    const parrot = p => {
        const cx = EngineUnits.PARROT_SEAT[0], z0 = PARROT_Z, bone = 'parrot';
        // 1. Sculpted 7-station avian torso + cobalt lower-back rump + neck ruff
        const torso = [
            [1.312, -.092 + z0, .032, .036], [1.355, -.056 + z0, .058, .064],
            [1.410, -.008 + z0, .074, .088], [1.468,  .012 + z0, .073, .084],
            [1.518,  .016 + z0, .062, .068], [1.556,  .024 + z0, .048, .052],
            [1.580,  .030 + z0, .039, .042]
        ];
        strip(p, 'feather', torso, { x: cx, bone }, true, [torso[0], torso[2], torso[4], torso[6]]);
        oval(p, 'feather', cx, 1.560, .025 + z0, .042, .030, .044, { bone }); detail(p);
        const rump = [
            [1.305, -.102 + z0, .034, .018], [1.362, -.098 + z0, .050, .022],
            [1.425, -.076 + z0, .050, .020], [1.472, -.052 + z0, .034, .014]
        ];
        strip(p, 'featherBlue', rump, { x: cx, bone }, false, [rump[0], rump[2], rump[3]]);
        // Feathered crimson thighs + dark legs + zygodactyl toes gripping the shoulder pad
        for (const side of [-1, 1]) {
            const lx = cx + side * .033;
            oval(p, 'feather', lx, 1.358, -.014 + z0, .024, .032, .026, { bone }); detail(p);
            part(p, 'cylinder', [.010, .009, .052, 5], 'hairBlack', { x: lx, y: 1.328, z: -.006 + z0, rx: .22, bone }); detail(p);
            for (const spread of [-.26, .26]) {
                part(p, 'box', [.009, .010, .032], 'hairBlack', { x: lx + spread * .026, y: 1.306, z: .015 + z0, ry: spread, bone }); detail(p);
            }
            part(p, 'box', [.010, .010, .024], 'hairBlack', { x: lx, y: 1.306, z: -.016 + z0, bone }); detail(p);
        }
        // 2. Smooth round head with painted cheeks & lateral black dot eyes + compact hooked beak
        const hb = 'parrotHead';
        part(p, 'sphere', [1, 12, 8], 'parrotHead', { x: cx, y: 1.606, z: .036 + z0, sx: .048, sy: .047, sz: .053, bone: hb });
        const upperBeak = [
            [1.608, .079 + z0, .015, .012], [1.605, .101 + z0, .012, .011],
            [1.591, .112 + z0, .007, .008], [1.575, .108 + z0, .0025, .003]
        ];
        strip(p, 'white', upperBeak, { x: cx, bone: hb }, true, [upperBeak[0], upperBeak[2], upperBeak[3]]);
        const lowerBeak = [
            [1.591, .077 + z0, .011, .008], [1.585, .093 + z0, .007, .006], [1.583, .100 + z0, .003, .003]
        ];
        strip(p, 'hairBlack', lowerBeak, { x: cx, bone: hb }, true); detail(p);
        // 3. Articulated 2-segment layered wings (red -> yellow -> green -> fanned cobalt primaries)
        for (const [side, wb, tb] of [[-1, 'parrotWing', 'parrotTipL'], [1, 'parrotWingR', 'parrotTipR']]) {
            const wx = cx + side * .073;
            const coverts = [
                [1.516,  .000 + z0, .016, .056], [1.462, -.022 + z0, .022, .076],
                [1.404, -.048 + z0, .019, .074], [1.364, -.066 + z0, .014, .062]
            ];
            strip(p, 'feather', coverts, { x: wx, bone: wb }, false, [coverts[0], coverts[1], coverts[3]]);
            const yellowBar = [
                [1.428, -.038 + z0, .014, .064], [1.372, -.062 + z0, .016, .072], [1.326, -.082 + z0, .013, .062]
            ];
            strip(p, 'featherYellow', yellowBar, { x: wx + side * .006, bone: wb }, false, [yellowBar[0], yellowBar[2]]);
            const greenBar = [
                [1.360, -.068 + z0, .012, .058], [1.314, -.088 + z0, .013, .060], [1.280, -.104 + z0, .010, .048]
            ];
            strip(p, 'featherGreen', greenBar, { x: wx + side * .008, bone: wb }, false); detail(p);
            const secondaries = [
                [1.385, -.088 + z0, .009, .032], [1.318, -.118 + z0, .009, .034], [1.258, -.142 + z0, .005, .018]
            ];
            strip(p, 'featherBlue', secondaries, { x: wx + side * .001, bone: wb }, false); detail(p);
            const leadPrimary = [
                [1.352, -.066 + z0, .012, .042], [1.258, -.102 + z0, .011, .038],
                [1.162, -.136 + z0, .008, .024], [1.088, -.160 + z0, .003, .008]
            ];
            strip(p, 'featherBlue', leadPrimary, { x: wx + side * .004, bone: tb }, false, [leadPrimary[0], leadPrimary[2], leadPrimary[3]]);
            const midPrimary = [
                [1.348, -.084 + z0, .010, .028], [1.245, -.128 + z0, .009, .026], [1.148, -.168 + z0, .005, .012]
            ];
            strip(p, 'featherBlue', midPrimary, { x: wx + side * .001, bone: tb }, false); detail(p);
            const innerPrimary = [
                [1.346, -.102 + z0, .009, .024], [1.262, -.144 + z0, .008, .022], [1.192, -.178 + z0, .004, .010]
            ];
            strip(p, 'featherBlue', innerPrimary, { x: wx - side * .002, bone: tb }, false); detail(p);
        }
        // 4. Seamless 7-feather graduated tail: sleek pointy when perched, fans wide in flight
        const mainTail = [
            [1.335, -.082 + z0, .022, .012], [1.175, -.156 + z0, .019, .010],
            [0.985, -.242 + z0, .011, .007], [0.895, -.284 + z0, .004, .004]
        ];
        strip(p, 'feather', mainTail, { x: cx, bone: 'parrotTail' }, false, [mainTail[0], mainTail[2], mainTail[3]]);
        for (const [side, mb] of [[-1, 'parrotTailMidL'], [1, 'parrotTailMidR']]) {
            const innerMid = [
                [1.334, -.084 + z0, .018, .010], [1.180, -.155 + z0, .017, .009],
                [1.010, -.233 + z0, .009, .006], [0.950, -.260 + z0, .004, .004]
            ];
            strip(p, 'feather', innerMid, { x: cx + side * .005, bone: mb }, false, [innerMid[0], innerMid[2], innerMid[3]]);
        }
        for (const [side, tb] of [[-1, 'parrotTailL'], [1, 'parrotTailR']]) {
            const midTail = [
                [1.333, -.086 + z0, .015, .009], [1.185, -.154 + z0, .014, .008], [1.015, -.232 + z0, .005, .004]
            ];
            strip(p, 'feather', midTail, { x: cx + side * .009, bone: tb }, false); detail(p);
            const sideTail = [
                [1.330, -.089 + z0, .015, .009], [1.205, -.148 + z0, .014, .008], [1.075, -.208 + z0, .005, .004]
            ];
            strip(p, 'featherBlue', sideTail, { x: cx + side * .014, bone: tb }, false, [sideTail[0], sideTail[2]]);
        }
    };
    // Where the parrot is: `lift` 0 on the shoulder, 1 in full flight, eased between by
    // the renderer. In flight it keeps pace beside the spotter, 1.1 out on its left and
    // about 4.6 up, pitching into level flight with asymmetric power wingbeats, flexing
    // blue wingtips, and a spread rudder tail; at rest it glances curiously on the shoulder.
    EngineUnits.PARROT_FLIGHT = [-1.1, 4.6, 0.2];
    // on: another shoulder than the one it was made for: { seat, side }, 1 for his other side (EngineFigures.perch).
    EngineUnits.parrotPose = (lift, t, phase = 0, on = null) => {
        const m3 = M(), smooth = v => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
        const k = smooth(lift);
        // Wings stay fully open & flapping down into the final ~0.34 landing approach,
        // while the body flares gently upright (0.55 -> 0) before the wings fold at touchdown.
        const wingK = smooth(lift / 0.34), pitchK = smooth(lift / 0.55);
        const [sx, sy, sz] = EngineUnits.PARROT_SEAT, [fx, fy, fz] = EngineUnits.PARROT_FLIGHT, [hx, hy, hz] = on ? on.seat : [sx, sy, sz], out = on && on.side > 0 ? -fx : fx;
        const u = t * 11.2 + phase;
        const beat = Math.sin(u) + 0.22 * Math.sin(2 * u);
        const tipLag = Math.sin(u - 0.55) + 0.20 * Math.sin(2 * (u - 0.55));
        const bob = (-Math.cos(u) * 0.075 * wingK + Math.sin(t * 2.1 + phase) * 0.08 * k);
        const bank = Math.sin(t * 1.4 + phase) * 0.08 * k;
        const grow = 1 + 0.275 * k;
        const cx = hx + (out - hx) * k, cy = hy + (fy - hy) * k + bob, cz = hz + (fz - hz) * k;
        const pitch = 1.14 * pitchK + beat * 0.045 * wingK;
        const unbanked = m3.multiply(m3.translation(cx, cy, cz),
            m3.multiply(m3.rotationX(pitch), m3.multiply(m3.scaling(grow, grow, grow), m3.translation(-sx, -sy, -sz))));
        const body = m3.multiply(m3.rotateAround(m3.rotationZ(bank), cx, cy, cz), unbanked);

        // Perched curious head glances; levels forward smoothly with body pitch when airborne
        const gw = Math.sin(t * 0.95 + phase);
        const glance = (1 - wingK) * (Math.abs(gw) > 0.45 ? Math.sign(gw) * (Math.abs(gw) - 0.45) * 0.65 : 0);
        const headPitch = -0.92 * pitchK + (1 - wingK) * Math.sin(t * 1.9 + phase) * 0.05;
        const head = m3.multiply(body, m3.rotateAround(
            m3.multiply(m3.rotationY(glance), m3.multiply(m3.rotationZ(glance * 0.28), m3.rotationX(headPitch))),
            ...PARROT_HEAD_ROOT));

        // Tail stays fanned for aerodynamic braking during descent, then tucks sleek at touchdown
        const SPINE = 1.14, toSpine = m3.rotationX(SPINE), fromSpine = m3.rotationX(-SPINE);
        const inSpine = R => m3.multiply(fromSpine, m3.multiply(R, toSpine));
        const tailPitch = -0.06 * pitchK - beat * 0.08 * wingK, tailSteer = bank * 1.45 * k;
        const tail = m3.multiply(body, m3.rotateAround(
            m3.multiply(m3.rotationZ(tailSteer), m3.rotationX(tailPitch)), ...PARROT_TAIL_ROOT));
        const fan = 0.34 * wingK, midFan = 0.17 * wingK;
        const tailMidL = m3.multiply(tail, m3.rotateAround(inSpine(m3.rotationY( midFan)), ...PARROT_TAIL_ROOT));
        const tailMidR = m3.multiply(tail, m3.rotateAround(inSpine(m3.rotationY(-midFan)), ...PARROT_TAIL_ROOT));
        const tailL    = m3.multiply(tail, m3.rotateAround(inSpine(m3.rotationY( fan)),    ...PARROT_TAIL_ROOT));
        const tailR    = m3.multiply(tail, m3.rotateAround(inSpine(m3.rotationY(-fan)),    ...PARROT_TAIL_ROOT));

        // Spine-aligned wing unfold & beat: stays wide open & flapping through descent, folds at touchdown
        const xf = (m, pt) => [
            m[0] * pt[0] + m[4] * pt[1] + m[8] * pt[2] + m[12],
            m[1] * pt[0] + m[5] * pt[1] + m[9] * pt[2] + m[13],
            m[2] * pt[0] + m[6] * pt[1] + m[10] * pt[2] + m[14]
        ];
        const wingPair = (side, root, tipRoot) => {
            const flap = (0.06 + beat * 0.50) * wingK;
            const wRot = inSpine(m3.multiply(m3.rotationZ(side * flap),
                m3.multiply(m3.rotationY(-side * 1.28 * wingK), m3.rotationZ(-side * 1.50 * wingK))));
            const wLocal = m3.rotateAround(wRot, ...root);
            const wing = m3.multiply(body, wLocal);
            const tipFlex = (tipLag * 0.38 - 0.06) * wingK;
            const sTip = xf(wLocal, tipRoot);
            const tip = m3.multiply(body, m3.multiply(m3.rotateAround(inSpine(m3.rotationZ(side * tipFlex)), ...sTip), wLocal));
            return [wing, tip];
        };
        const [wingL, tipL] = wingPair(-1, PARROT_WING_ROOT_L, PARROT_TIP_ROOT_L);
        const [wingR, tipR] = wingPair( 1, PARROT_WING_ROOT_R, PARROT_TIP_ROOT_R);
        return {
            parrot: body, parrotHead: head,
            parrotTail: tail, parrotTailMidL: tailMidL, parrotTailMidR: tailMidR, parrotTailL: tailL, parrotTailR: tailR,
            parrotWing: wingL, parrotWingR: wingR, parrotTipL: tipL, parrotTipR: tipR
        };
    };
    EngineUnits.parts = (type, opts) => {
        const o = { ...opts };
        if (o.tier == null) o.tier = TIER[o.unit] || (type === 'ranged' ? 1 : 2);
        const b = builders[type];
        // Drawn after its card (build 1530): of the old model only the blob under the feet stays.
        const figure = window.EngineFigures?.of(o.civ, o.unit, o.age);
        if (figure) { const made = EngineFigures.parts(figure, b(o)[0]); if (EngineFigures.perch(figure)) parrot(made); return made; }
        const parts=b ? b(o) : [];
        // The metal of its age (build 1213, asp67): a unit of the ages before iron wears
        // and carries bronze wherever its model says metal, a unit of the Iron Age iron.
        // The shapes are the same; the colour of the metal tells the two apart from any
        // height. Left out, the metal is iron, as it always was.
        if (o.metal === 'bronze') for (const p of parts) if (p.tex === 'iron' && p.attachment !== 'club') p.tex = 'bronze';
        if (type === 'infantry' && (o.unit === 'scout' || o.unit === 'spotter')) parrot(parts);   // 'spotter' until b1077
        // What hangs on no limb leans with the trunk when a man runs.
        if(type!=='cavalry')for(const p of parts)if(!p.bone&&!p.blend&&!p.vertexBones)p.bone='body';
        if(o.badge)for(const p of parts)if(p.capePaint)p.badgePaint=p.capePaint;
        return parts;
    };

    // Use the authored proportions and poses at all distances. At playing
    // zoom a face is about five pixels across. Keep the head, clothing,
    // insignia and outlines, and spend fewer triangles on rounded surfaces.
    EngineUnits.distanceParts = (parts, far=false) => {
        const out=[];
        for (const p of parts) {
            if (p.closeDetail) continue;
            if (p.figure) { out.push(EngineFigures.coarser(p, far)); continue; }
            const a=p.args;
            let args;
            if (p.compactStrip) args=[p.compactStrip,a[1]];
            else if (p.kind==='horsePart') {
                if (/^(glint|nostril|stud)/.test(p.horse)) continue;
                if (far && /^(eye|bridle|noseband|trim|forelock)/.test(p.horse)) continue;
            } else if (p.kind==='sphere') {
                const radius=a[0]*Math.max(Math.hypot(p.m[0],p.m[1],p.m[2]),
                    Math.hypot(p.m[4],p.m[5],p.m[6]),Math.hypot(p.m[8],p.m[9],p.m[10]));
                if (radius<(far ? .071 : .032) && !p.team && !p.attachment) continue;
                args=radius<.12 ? [a[0],far?4:5,3] : [a[0],far?6:8,far?4:5];
            } else if (p.kind==='cylinder' && !p.vertexBones && !p.badgePaint && !p.accent) {
                // Rein links above have per-vertex bindings and stay intact.
                const n=far ? 5 : Math.max(a[0],a[1])<.13 ? 6 : 8;
                if (a[3]>n) args=[a[0],a[1],a[2],n];
            } else if (p.kind==='dome') args=[a[0],far?6:8,far?2:3];
            else if (p.kind==='shoe') args=[...a,far?4:6,4];
            else if (p.wheelRim) args=[a[0],a[1],a[2],12];
            out.push(args ? {...p,args,key:p.kind+':'+args.join(',')} : p);
        }
        return out;
    };

    // Material/ownership/bone are all part of the batch key. Team and badge
    // colours stay per instance; cached geometry can be shared across seats.
    EngineUnits.batches = parts => {
        const groups=new Map();
        for(const p of parts) {
            const key=JSON.stringify([p.tex,p.team,p.accent,p.bone,p.blend,!!p.badgePaint]);
            if(!groups.has(key)) groups.set(key,{...p,parts:[]});
            groups.get(key).parts.push(p);
        }
        return [...groups.values()].map(group=>{
            const mesh=window.EngineMesh.mergeParts(group.parts);
            if(group.badgePaint) paintBadge(mesh,group.parts);
            return {...group,mesh};
        });
    };
    // Printed straight through the body, the picture would read mirrored from behind. The
    // badges are the same either way round, a model's logo is not: triangles that look
    // backward get the picture turned round, and where they meet one that looks forward, a
    // corner of their own.
    const readableFromBehind = mesh => {
        const N=mesh.normals, I=mesh.indices, U=mesh.uvs, n=N.length/3, turned=new Map(), front=new Uint8Array(n), back=new Uint8Array(n);
        const behind=t=>N[I[t]*3+2]+N[I[t+1]*3+2]+N[I[t+2]*3+2]<0;
        const way=[];
        for(let t=0;t<I.length;t+=3){const b=behind(t);way.push(b);for(let k=t;k<t+3;k++)(b?back:front)[I[k]]=1;}
        for(let i=0;i<n;i++)if(back[i]){if(front[i])turned.set(i,n+turned.size);else U[i*2]=1-U[i*2];}
        if(!turned.size)return;
        for(let t=0;t<I.length;t+=3)if(way[t/3])for(let k=t;k<t+3;k++)if(turned.has(I[k]))I[k]=turned.get(I[k]);
        for(const [key,size] of [['positions',3],['normals',3],['uvs',2],['bones',1]]){
            if(!mesh[key])continue;
            const all=new Float32Array((n+turned.size)*size);all.set(mesh[key]);
            for(const [from,to] of turned)for(let c=0;c<size;c++)all[to*size+c]=mesh[key][from*size+c];
            if(key==='uvs')for(const to of turned.values())all[to*2]=1-all[to*2];
            mesh[key]=all;
        }
    };
    // The badge printed into the fabric: its picture is projected onto both sides of the
    // actual torso surface. No overlay, depth offset, floating cap or additional
    // transparency pass.
    const paintBadge = (mesh,list) => {
        let offset=0;
        for(const part of list){
            const {x=0,y,width}=part.badgePaint;
            const count=(part.mesh || window.EngineMesh[part.kind](...part.args)).positions.length/3;
            for(let i=offset;i<offset+count;i++){
                mesh.uvs[i*2]=.5+(mesh.positions[i*3]-x)/width;
                mesh.uvs[i*2+1]=.5+(y-mesh.positions[i*3+1])/width;
            }
            offset+=count;
        }
        readableFromBehind(mesh);
    };

    // The same batches with the bones in the vertices (overhaul step A4). A unit was a
    // draw per material AND bone, sixteen to twenty of them and up to thirty-six on
    // horseback, so that an arm could swing; here every vertex carries the number of the
    // bone it hangs on, the shader moves it, and a unit is a draw per material: nine or
    // ten. Bone 0 is "none"; the names of the others come back in order. \`caster\` is
    // every solid part in one mesh, for the shadow pass, which has no materials.
    EngineUnits.MAX_BONES = 26;
    // A bone goes to the shader as the three rows of its matrix that say anything (the fourth
    // is always 0 0 0 1): 28 slots take 84 of the 128 vectors every card is sure to have,
    // where whole matrices would take 112 (build 1502, for the elbows). Slot 0 is no bone; a
    // bone the pose does not name stands still; how the cape hangs is eight numbers as they are.
    const BONE_FLOATS = EngineUnits.BONE_FLOATS = 12;
    EngineUnits.packBones = (out, names, mats) => {
        for (let k=-1;k<names.length;k++) {
            const name=k<0 ? null : names[k], m=name ? mats[name] : null, at=(k+1)*BONE_FLOATS;
            if (m && name==='cape') { for (let i=0;i<8;i++) out[at+i]=m[i]; continue; }
            for (let r=0;r<3;r++) for (let c=0;c<4;c++) out[at+r*4+c]=m ? m[c*4+r] : r===c ? 1 : 0;
        }
        return out;
    };
    EngineUnits.skinned = (parts, rig=[]) => {
        // A reduced model must use the full rig's indices even if removing
        // details changed the order in which the materials first occur.
        const names=rig.slice();
        const boneOf=name=>{ if(!name)return 0; let i=names.indexOf(name); if(i<0){names.push(name);i=names.length-1;} return i+1; };
        // Build each primitive once. The colour and shadow batches use
        // identical geometry, including the exact ring counts for rigging.
        const items=parts.map(p=>({...p,mesh:window.EngineMesh[p.kind](...p.args)}));
        const withBones=(mesh,list)=>{
            const bones=new Float32Array(mesh.positions.length/3);
            let offset=0;
            for(const p of list) {
                if (p.vertexBones) {
                    for (const name of p.vertexBones) bones[offset++]=boneOf(name);
                } else {
                    const n=p.mesh.positions.length/3;
                    const own=boneOf(p.bone);
                    bones.fill(own,offset,offset+n);
                    // Cloth: the fraction says how far down it a corner lies, .48 at the hem.
                    if (p.cloth) for (let i=0;i<n;i++) bones[offset+i]=own+.48*p.mesh.hang[i];
                    offset+=n;
                }
            }
            mesh.bones=bones;
            return mesh;
        };
        const groups=new Map();
        for(const p of items) {
            const key=JSON.stringify([p.tex,p.team,p.accent,p.blend,!!p.badgePaint]);
            if(!groups.has(key)) groups.set(key,{...p,bone:null,parts:[]});
            groups.get(key).parts.push(p);
        }
        const batches=[...groups.values()].map(group=>{
            const mesh=withBones(window.EngineMesh.mergeMeshes(group.parts),group.parts);
            if(group.badgePaint) paintBadge(mesh,group.parts);
            return {...group,mesh};
        });
        const solid=items.filter(p=>!p.blend);
        const caster=solid.length?withBones(window.EngineMesh.mergeMeshes(solid),solid):null;
        // How a cape hangs is no bone. It goes into the slot behind the last one a unit can
        // have, where the shader looks for it (a reduced model is handed its rig with that).
        if(!names.includes('cape')) {
            if(names.length>EngineUnits.MAX_BONES) throw new Error('A unit model has '+names.length+' bones; the shader holds '+EngineUnits.MAX_BONES);
            if(parts.some(p=>p.cloth)) { while(names.length<EngineUnits.MAX_BONES) names.push(null); names.push('cape'); }
        }
        return {batches,bones:names,caster};
    };

    // Small belt lantern on the worker's right hip (-X), opposite the axe.
    // Shared geometry stays separate so lower quality and remembered units omit it.
    EngineUnits.WORKER_LANTERN_POSITION = [-.38,.80,-.13];
    EngineUnits.workerLantern = () => {
        const p=[],[x,y,z]=EngineUnits.WORKER_LANTERN_POSITION;
        // Wax ends below the flame; both fit inside the lid at y + .0875.
        part(p,'cylinder',[.027,.030,.065,8],'white',{x,y:y-.055,z});
        part(p,'cylinder',[0,.023,.072,7],'white',{x,y:y+.015,z,blend:true});
        for(const dy of[-.10,.10])part(p,'cylinder',[.095,.095,.025,8],'iron',{x,y:y+dy,z});
        for(const dx of[-.07,.07])for(const dz of[-.07,.07])part(p,'box',[.018,.20,.018],'iron',{x:x+dx,y,z:z+dz});
        part(p,'box',[.11,.018,.02],'iron',{x:x+.035,y:y+.19,z});
        for(const dx of[-.02,.08])part(p,'box',[.018,.08,.02],'iron',{x:x+dx,y:y+.155,z});
        return p;
    };

    // Capes (build 1482). Where each is gathered at the shoulders, and how long it is: the
    // same numbers the model was cut with (cape(), above).
    EngineUnits.CAPES = {
        infantry: { y:1.285, z:-.265, length:.80 }, ranged: { y:1.285, z:-.265, length:.80 },
        priest: { y:1.2892, z:-.2804, length:.896 }, cavalry: { y:1.7045, z:-.1915, length:.714 }
    };
    const CAPE_AT_REST = { tilt:.10, curl:.12, side:0, flutter:0, phase:0 };
    // How the cloth hangs now. Three springs: it lags behind what the shoulders do, streams
    // when they hurry, swings through when they stop, and never quite stands still in the wind.
    // o: speed (units a second), turn (radians a second), bounce (how fast the shoulders
    // rise), t (seconds), held (a quiver lies on it: it moves less). dt 0: it hangs as it is.
    EngineUnits.capeMotion = (ue,o,dt) => {
        const c=ue.cape||(ue.cape={ ...CAPE_AT_REST, vTilt:0, vCurl:0, vSide:0, phase:ue.phase||0 });
        if (!(dt>0)) return c;
        const k=o.held?.38:1, hurry=o.speed/(o.speed+5.2), wind=(.6+.4*Math.sin(o.t*.83+(ue.phase||0)))*(1-hurry);
        const tilt=(.08+.82*hurry+.10*wind)*k, curl=(.10+.62*hurry+.26*wind-.030*(o.bounce||0))*k;
        const side=Math.max(-.5,Math.min(.5,-(o.turn||0)*.11))+.05*wind;
        for (let left=Math.min(dt,.1);left>1e-5;left-=1/120) {      // short steps: a slow frame must not make it jump
            const h=Math.min(left,1/120);
            c.vTilt+=((tilt-c.tilt)*70-c.vTilt*8.5)*h; c.tilt+=c.vTilt*h;
            c.vCurl+=((curl-c.curl)*46-c.vCurl*5.4)*h; c.curl+=c.vCurl*h;
            c.vSide+=((side-c.side)*40-c.vSide*6)*h; c.side+=c.vSide*h;
        }
        c.phase+=dt*(1.7+9.5*hurry);
        c.flutter=(.016+.062*hurry+.020*wind)*k;
        return c;
    };
    // The same for the shader (drape in atmosphere.js), as one matrix behind the bones.
    EngineUnits.capeMatrix = (type,c) => {
        const q=EngineUnits.CAPES[type];
        if (!q) return null;
        const h=c||CAPE_AT_REST, m=(c && c.matrix) || new Float32Array(16);
        if (c) c.matrix=m;
        m[0]=q.y; m[1]=q.z; m[2]=q.length; m[3]=h.side;
        m[4]=Math.max(.02,h.tilt); m[5]=Math.max(-.9,h.curl); m[6]=h.flutter; m[7]=h.phase%(2*Math.PI);
        return m;
    };

    // Per-type render metadata: health-bar height above the ground.
    EngineUnits.META = {
        worker: { barY: 2.15 }, infantry: { barY: 2.15 }, ranged: { barY: 2.15 },
        priest: { barY: 2.15 }, cavalry: { barY: 2.45 }
    };

    const horseLegs = [
        { id:'FL', root:.44, kneeY:.461, kneeZ:.483 },
        { id:'BR', root:-.44, kneeY:.443, kneeZ:-.6095 },
        { id:'FR', root:.44, kneeY:.461, kneeZ:.483 },
        { id:'BL', root:-.44, kneeY:.443, kneeZ:-.6095 }
    ];
    // Each six-sided leg is a continuous strip. The ring below the joint
    // follows the shin, and the final ring moves with the planted hoof.
    function bindLeg(p, label) {
        const match = /^(foreleg|hindleg|hoofF|hoofB)(L|R)$/.exec(label);
        if (!match) return;
        const id = (match[1]==='foreleg'||match[1]==='hoofF' ? 'F' : 'B') + match[2];
        const leg = horseLegs.find(l => l.id===id);
        const foot = 'foot'+id;                   // each hoof has a beat of its own
        if (label.startsWith('hoof')) { p.bone=foot; return; }
        const points=window.EngineMesh.horsePart(p.args[0]).positions;
        p.vertexBones=[];
        for (let i=1;i<points.length;i+=3) {
            const y=points[i];
            p.vertexBones.push(y < .16 ? foot : y < leg.kneeY-.001 ? 'shin'+id : p.bone);
        }
    }

    // Map a rest segment onto two solved points in the horse's sagittal
    // plane. Write directly into a scratch matrix and preserve lateral width.
    function segmentPose(m3, y, z, endY, endZ, Y, Z, tipY, tipZ) {
        const a=endY-y, b=endZ-z, u=tipY-Y, v=tipZ-Z, d=a*a+b*b;
        const c=(a*u+b*v)/d, s=(a*v-b*u)/d;
        const m=m3.translation(0,Y-c*y+s*z,Z-s*y-c*z);
        m[5]=m[10]=c; m[6]=s; m[9]=-s;
        return m;
    }

    // The height a galloping horse rocks about.
    const ROCK_Y = EngineUnits.ROCK_Y = .90;

    // Renderer-only history. Ease out of the last stride on a halt. A
    // discontinuity (seek or teleport) must not create a spurious bank.
    EngineUnits.rideMotion = (ue, walking, delta, dt, reset, travel=0) => {
        let ride=ue.ride;
        if (!ride || reset) return ue.ride={weight:walking?1:0, turn:0};
        if (!(dt>0)) return ride;
        // Measure displayed travel rather than a speed setting. Replays
        // and live matches can advance different distances per frame.
        // Smooth before clamping. Several display frames can share one
        // simulation tick, followed by the whole tick's travel at once.
        const speed = walking ? travel/dt : 0;
        ride.speed = speed + ((ride.speed ?? 0)-speed)*Math.exp(-dt*8);
        ride.weight=walking ? Math.min(1,ride.weight+dt*9) : Math.max(0,ride.weight-dt*6);
        const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
        const target=walking && Math.abs(angle)<1 ? Math.max(-1,Math.min(1,angle/(dt*2.8))) : 0;
        ride.turn+=(target-ride.turn)*(1-Math.exp(-dt*9));
        return ride;
    };

    // Cosmetic animation: returns { mats, bob } — mats maps bone name → matrix
    // (rotation about that limb's pivot), bob is a world-Y offset for the body.
    // t is seconds; phase de-synchronizes crowds.
    // Strike-synced (review #12): `opts.strike` is where the unit is in its attack cycle,
    // 0..1, read from the rules' own attack timer -- the blow lands at 1, when the rules
    // deal the damage, not on a clock of its own. `opts.stride` is the distance walked,
    // so feet keep pace with the ground instead of skating at a fixed tempo.
    // A sling whirls beside the head and lets go with the damage: the arm's angle, and the
    // pouch's from hanging straight down (build 1481; it stood out stiff before).
    EngineUnits.slingAngles = (p) => {
        p = ((p % 1) + 1) % 1;
        const ease = k => k * k * (3 - 2 * k);
        if (p < 0.20) { const k = ease(p / 0.20); return [-1.15 + 0.95 * k, -2.2 * (1 - k)]; }
        if (p < 0.40) { const k = ease((p - 0.20) / 0.20); return [-0.20 - 2.10 * k, 0]; }
        if (p < 0.88) { const k = (p - 0.40) / 0.48; return [-2.30, -4 * Math.PI * k * k]; }
        const k = (p - 0.88) / 0.12;
        return [-2.30 + 1.15 * k, -4 * Math.PI - 2.2 * k];
    };
    // Who carries a spear on foot, and how far forward it leans while he is not fighting.
    EngineUnits.SPEARMEN = Object.freeze({ hoplite: SPEAR_REST, phalanx: SPEAR_REST, legionary: .06 });
    // opts.m3: the matrix makers to use. The renderer passes its frame's scratch row
    // (M3D.scratch), since it copies a pose into the unit's bones at once; anyone who
    // keeps a pose leaves it out and gets matrices of its own.
    EngineUnits.pose = (type, anim, t, phase = 0, opts = {}) => {
        const m3 = opts.m3 || M();
        if (opts.figure) { opts.anim = anim; return EngineFigures.pose(opts.figure, m3, t, phase, opts, EngineUnits.capeMatrix(type, opts.cape)); }
        const P = PIVOTS[type] || {};
        const mats = {};
        let bob = 0, pitch = 0;      // pitch: how far a galloping horse rocks, about ROCK_Y
        const swing = (bone, R) => {
            const pv = P[bone];
            if (pv) mats[bone] = m3.rotateAround(R, pv[0], pv[1], pv[2]);
        };
        const strike = opts.strike != null ? opts.strike : null;
        const gait = (perUnit, perSecond) => (opts.stride != null ? opts.stride * perUnit : t * perSecond) + phase;
        if (type === 'cavalry') {
            const walk=anim==='walk', cart=opts.cart;
            const mix=opts.ride?.weight ?? (walk ? 1 : 0);
            const w=mix*mix*(3-2*mix);
            // How it goes: 0 a walk, 1 a trot, 2 a canter, 3 a gallop, and everything between them.
            const pace=opts.going ?? opts.ride?.speed ?? 6, g=opts.gait ?? 1+2*(opts.charge||0);
            const G=horseStride(g,pace), at=opts.horsePhase ?? gait(2*Math.PI/G.cycle,5*Math.PI)/(2*Math.PI);
            const { W, T }=G, L=G.C+G.L, step=2*Math.PI*at, beat=2*step;
            if (opts.far) return {mats,bob:cart?0:w*horseLift(G,step)[0]};
            if (cart) {
                const distance=opts.stride ?? t*6;
                mats.wheels=m3.rotateAround(m3.rotationX(distance/WHEEL_RADIUS),0,WHEEL_RADIUS,AXLE_Z);
            }
            const c=(opts.charge || 0)*w;
            if (w>0) ({ bob, pitch }=horseGait(m3,mats,at,G,cart,w));
            const turn=opts.ride?.turn || 0;
            const idle=walk || opts.still ? 0 : t*.9+phase;
            const bow=anim==='idle' ? Math.max(0,Math.sin(idle))*.04*(1-w) : 0;
            // Walking, a horse carries its neck low and nods with every step of its fore feet.
            // Trotting it holds the head up and still. At a gallop the neck reaches out and the nose
            // goes forward, once a stride.
            const nod=bow+w*(W*(.20+.050*Math.sin(beat+1.2))+T*(.07+.012*Math.sin(beat+.4))+G.C*(.19+.055*Math.sin(step-2.4))+G.L*(.36+.065*Math.sin(step-2.4)));
            const nose=-w*(W*(.06+.020*Math.sin(beat+.8))+T*.02+G.C*(.10+.025*Math.sin(step-2.8))+G.L*(.27+.035*Math.sin(step-2.8)));
            swing('head', m3.rotationX(nod));
            if (turn) mats.head=m3.multiply(m3.rotateAround(m3.rotationY(turn*.10),0,.98,.50),mats.head);
            mats.poll=m3.multiply(mats.head,m3.rotateAround(m3.rotationX(nose),0,1.80,.76));
            if (!opts.still) {
                const flutter=w*(W*.010*Math.sin(beat-.55)+T*.030*Math.sin(beat-.55)+L*.046*Math.sin(beat-.55))+.008*(1-w)*Math.sin(idle*2);
                mats.mane=m3.multiply(mats.head,m3.translation(flutter,0,-.02*w));
            } else mats.mane=mats.head;
            // The rider: rocked from the hips at a walk, upright and quiet at a trot; at a canter he
            // leans in, at a gallop he is out of the saddle and low over the neck, his head up. His
            // back gives with every stride, and so do his arms.
            const quiet=opts.still ? 0 : 1, lift=w*(G.C*.35+G.L);
            const sit=cart ? w*(.05+.02*quiet*Math.sin(beat-.6)+.07*L) : quiet*(w*(W*(.02+.020*Math.sin(beat-.6))+T*(.10+.022*Math.sin(beat-.58))+G.C*(.45+.090*Math.sin(step-1.6))+G.L*(.75+.080*Math.sin(step-1.6)))+.08*c);
            const roll=cart ? 0 : quiet*(w*(W*.030*Math.sin(step-.3)+T*.014*Math.sin(step-.15))-.18*turn);
            const seat=cart ? m3.translation(0,0,0) : m3.multiply(m3.translation(0,.045*lift+.012*quiet*w*T*Math.sin(beat-.58),.03*lift),m3.rotateAround(m3.multiply(m3.rotationZ(roll),m3.rotationX(sit)),0,1.28,-.04));
            mats.rider=seat;
            mats.riderHead=m3.multiply(seat,m3.rotateAround(m3.rotationX(-.72*sit),0,1.69,0));
            if (!opts.still) {
                const swish=(1-w)*.16*Math.sin(idle*3)*Math.max(0,Math.sin(idle));
                const sweep=w*(W*.10+T*.09+L*.04)*Math.sin(step-.8)-.22*turn+swish;
                // Before a chariot the tail stays low: streaming, it would reach through the rail.
                const raise=w*(W*(.05+.02*Math.sin(beat-1))+T*(.22+.040*Math.sin(beat-1.08))+L*(cart?.4:1)*(.60+.060*Math.sin(step-1.0)));
                mats.tail=m3.rotateAround(m3.multiply(m3.rotationZ(sweep),m3.rotationX(raise)),0,1.244,-.73);
                const tip=w*(W*.13+T*.12+L*.05)*Math.sin(step-1.72)+swish*.65;
                const trail=w*(W*.04*Math.sin(beat-2)+T*(.08+.07*Math.sin(beat-2.1))+L*(.12+.11*Math.sin(step-2.0)));
                mats.tailTip=m3.multiply(mats.tail,m3.rotateAround(m3.multiply(m3.rotationZ(tip),m3.rotationX(trail)),0,.745,-.93));
            }
            const J=cart ? CART_ARMS : RIDER_ARMS, G0=cart ? CART_GRIP : RIDER_GRIP, k=cart ? .75 : 1;
            const pull=(nod-.2*w)*.35;                           // the reins go out with the horse's head
            // The left hand has the reins, before the withers; it goes forward up the neck as he leans.
            const reins=cart ? J.L.hand : [-.25-.05*sit,1.41+.03*sit,.27+.26*sit+pull];
            reachFor(m3,mats,'L',reins,[-.25,-1,-.35],seat,J.L);
            // The ends of the reins go where the hand goes, without turning with it.
            if (!cart) { const h=pointOf(mats.foreL,J.L.hand); mats.wristL=m3.translation(h[0]-J.L.hand[0],h[1]-J.L.hand[1],h[2]-J.L.hand[2]); }
            let hand=[G0[0]+.085*k,G0[1]+.10*sit+.014*quiet*w*Math.sin(beat-1.1),G0[2]+.42*sit], lean=SPEAR_REST+.30*sit, out=[.12,-.6,-1];
            const to=(a,q)=>{ hand=hand.map((v,i)=>v+(a[i]-v)*q); };
            const shoulder=J.R.shoulder;
            if (anim === 'attack') {
                // Drawn back beside the ribs, driven home from the shoulder, the shaft level.
                const p=(((strike != null ? strike : t*1.2+phase)%1)+1)%1, B=blowOf(p);
                to([shoulder[0]+.06*k,shoulder[1]-.24*k-.05*sit,shoulder[2]-.10*k+.30*sit],1);
                to([shoulder[0]+.04*k,shoulder[1]-.12*k-.10*sit,shoulder[2]+.40*k+.34*sit],B.hit+(1-B.hit)*.35*(1-B.wind));
                lean=cart ? 1.50 : 1.60;
            } else if (c>.001) {
                // Down come the lances: under the arm and level, whatever the rider's back does.
                to([shoulder[0]+.075*k,shoulder[1]-.165*k-.10*sit,shoulder[2]+.10*k+.32*sit],c);
                lean+=(1.54-lean)*c;
            }
            reachFor(m3,mats,'R',hand,out,seat,J.R);
            // Carried upright, the butt points out past the leg; the lowered lance points out past the neck.
            gripOf(m3,mats,'R',null,0,J.R,m3.multiply(m3.rotationZ(anim==='attack' ? 0 : .20*(1-c)),m3.rotationX(lean-SPEAR_REST)));
            if (opts.cape && !cart) opts={...opts,lean:sit};
        } else if (anim === 'walk' || (anim==='idle' && opts.stepWeight>.005)) {
            const w=opts.stepWeight ?? 1;
            const beat=opts.beat ?? gait(2.2,6.5), k=(opts.charge||0)*w, g=opts.gait ?? 2*(opts.charge||0);
            bob=onFoot(m3, mats, P, beat, Math.sin(beat)*w, g, k, w, opts, type, t, phase);
        } else if (anim === 'harvest') {
            // One hand on the haft: up beside the head with the elbow back, a breath, and down with
            // the shoulder behind it. The other arm swings against it, as it does when he walks.
            const up=EngineUnits.workLift(opts.work ?? t/EngineUnits.WORK.pace+phase/(2*Math.PI));
            const yaw=-.16+.38*up, bow=.24-.29*up;                // the right shoulder goes back, then through
            const base=mats.body=m3.rotateAround(m3.multiply(m3.rotationY(yaw),m3.rotationX(bow)),0,.70,0);
            // Shoulder and elbow fold in one plane, close in and straight ahead: there the blow has its force.
            bendArm(m3,mats,'R',-.62-.80*up,.12+1.83*up**.8,base,-yaw);
            gripOf(m3,mats,'R',null,0,null,m3.multiply(m3.rotationX(1.72-1.80*up),m3.rotationX(type==='worker' ? -.84 : -.70)));
            bendArm(m3,mats,'L',.34-.62*up,.50+.45*up,base);
            headUp(m3,mats,base,bow,yaw);
        } else if (anim === 'farm') {
            // Bent over the crop: the sickle goes out to the right, over the ears, and comes through low
            // to the left, where the other hand has hold of the straw.
            const [cut,over]=EngineUnits.reap(opts.work ?? t/EngineUnits.WORK.pace+phase/(2*Math.PI)), S=(a,b)=>a+(b-a)*cut;
            const yaw=S(.26,-.24), bow=.70+.06*cut-.06*over, base=mats.body=m3.rotateAround(m3.multiply(m3.rotationY(yaw),m3.rotationX(bow)),0,.70,0);
            reachFor(m3,mats,'R',[S(.62,.12),.72+.12*over,S(.42,.62)],[1,-.2,-.6],base);
            reachFor(m3,mats,'L',[S(-.34,-.40),S(.74,.84),S(.60,.52)],[-1,-.2,-.6],base);
            const flat=m3.multiply(m3.rotationZ(-Math.PI/2),m3.rotationX(Math.PI/2));       // laid down, its handle forward, open to the left
            gripOf(m3,mats,'R',null,0,null,m3.multiply(m3.rotationY(S(.85,-.70)),flat)); mats.sickle=mats.wristR; mats.tool=m3.scaling(0,0,0);
            gripOf(m3,mats,'L',null,.35-.25*cut); mats.sheaf=mats.wristL;
            headUp(m3,mats,base,bow*.7,yaw);
        } else if (anim === 'attack') {
            // the blow lands with the damage: a slow wind-up from the hips, the elbow folding, and a
            // fast stroke in which the shoulder goes first and the forearm whips after it
            const p=(((strike != null ? strike : t*1.2+phase)%1)+1)%1, { wind, hit }=blowOf(p);
            const by=(guard,wound,struck)=>guard+(wound-guard)*wind+(struck-guard)*hit;
            const yaw=by(.05,.34,-.34), lean=by(.03,-.05,.20);
            const base=mats.body=m3.rotateAround(m3.multiply(m3.rotationY(yaw),m3.rotationX(lean)),0,.70,0);
            if (opts.spear) {
                bendArm(m3,mats,'R',by(.25,.80,-1.20),by(1.20,1.50,.12),base,-yaw);
                gripOf(m3,mats,'R',null,1.55-opts.spear);
            } else if (opts.sling) {
                const [arm,pouch]=EngineUnits.slingAngles(p);
                bendArm(m3,mats,'R',arm*.92,.18+.40*(1-hit),base,-yaw);
                gripOf(m3,mats,'R',null,arm+pouch);
            } else {
                bendArm(m3,mats,'R',by(-.30,-1.75,-.90),by(1.05,1.70,.10),base,-yaw);
                gripOf(m3,mats,'R',base,by(-.20,-.75,.80));
            }
            // The guard hand stays up.
            if (opts.shield) { bendArm(m3,mats,'L',by(.05,-.25,.15),by(1.45,1.55,1.40),base); shieldOf(m3,mats,base,by(0,-.06,-.12)); }
            else bendArm(m3,mats,'L',by(-.15,-.65,.45),by(.85,.90,.75),base);
            headUp(m3,mats,base,lean,yaw);
        } else if (anim === 'shoot') {
            // The bow is drawn with the back: the trunk turns side on, the bow arm pushes out at the
            // target and the other elbow travels back, high and in line with the arrow, until the hand
            // is beside the cheek. The wrist does nothing. Loosed, it goes over the shoulder for the next.
            const p = strike != null ? strike : 0;
            const S=(a,b)=>{const k=Math.max(0,Math.min(1,(p-a)/(b-a)));return k*k*(3-2*k);};
            const pull=strike==null ? 1 : p<.02 ? 1-p*50 : S(.52,.84);
            if (!opts.crossbow) {
                const fetch=strike==null ? 0 : S(.09,.25)*(1-S(.30,.46)), full=strike==null ? 1 : p<.40 ? 1-S(.06,.26) : S(.50,.84), side=.30+.80*full;
                const base=mats.body=m3.rotateAround(m3.rotationY(side),0,.70,0), long=opts.longbow, curve=long?.234:.205;
                reachFor(m3,mats,'L',[.22*full,1.20+.088*full,.40+.15*full],[-.4,-1,0],base);
                gripOf(m3,mats,'L',null,-BOW_REST);
                const F=m3.multiply(m3.translation(-.37,.77,.045),m3.multiply(m3.rotationX(BOW_REST),m3.rotationZ(.175)));
                const nock=pointOf(F,[0,0,-curve]), rest=pointOf(mats.wristL,nock), G=pointOf(mats.wristL,pointOf(F,[0,.03,0]));
                const on=p>.46||p<.02||strike==null, cheek=[.24,1.33,-.06], N=on ? rest.map((v,i)=>v+(cheek[i]-v)*pull) : rest;
                const quiver=turned(base,[.24,1.50,-.24]);
                // Past the ear to the quiver, and round the shoulder back to the string: never through the neck.
                const away=S(.06,.22), back=S(.30,.46), round=Math.sin(Math.PI*back);
                const H=p<.30 ? cheek.map((v,i)=>v+(quiver[i]-v)*away) : quiver.map((v,i)=>v+(rest[i]-v)*back+[.20,.04,.06][i]*round);
                reachFor(m3,mats,'R',on ? N : H,[.47+.13*fetch,.76+.14*fetch,-.45+.65*fetch],base);
                mats.nock=m3.multiply(m3.translation(N[0]-rest[0],N[1]-rest[1],N[2]-rest[2]),mats.wristL);
                const aim=d=>[Math.atan2(d[0],d[2]),-Math.asin(d[1]/Math.hypot(...d))], [y1,p1]=aim([G[0]-N[0],G[1]-N[1],G[2]-N[2]]), [y0,p0]=aim([F[8],F[9],F[10]]);
                mats.arrow=on&&(p>.46||strike==null) ? m3.multiply(m3.translation(...N),m3.multiply(m3.multiply(m3.rotationY(y1),m3.rotationX(p1)),m3.multiply(m3.multiply(m3.rotationX(-p0),m3.rotationY(-y0)),m3.translation(-nock[0],-nock[1],-nock[2])))) : m3.scaling(0,0,0);
                headUp(m3,mats,base,0,side);
            } else {
                // The stock at the shoulder, the left hand under it. Between two bolts the bow goes
                // down and the right hand spans the string.
                const load=strike==null ? 0 : S(.08,.22)*(1-S(.62,.80)), haul=strike==null ? 0 : S(.30,.56)*load, kick=p<.06&&strike!=null ? 1-p/.06 : 0;
                const side=.55-.35*load, dip=.95*load, base=mats.body=m3.rotateAround(m3.multiply(m3.rotationY(side),m3.rotationX(.14*load)),0,.70,0);
                const at=[.17-.05*load,1.25-.26*load,.15+.10*load-.04*kick];
                reachFor(m3,mats,'R',at,[.35,-1,-.4],base);
                gripOf(m3,mats,'R',null,.22+dip);
                const along=d=>[at[0],at[1]+.04*Math.cos(dip)-d*Math.sin(dip),at[2]+.04*Math.sin(dip)+d*Math.cos(dip)], fore=along(.24);
                reachFor(m3,mats,'L',[fore[0]-.02,fore[1]-.03,fore[2]],[-.25,-1,0],base);
                if (haul>0||load>.5) { const g=along(.27-.25*haul), q=Math.min(1,load*1.4); reachFor(m3,mats,'R',at.map((v,i)=>v+(g[i]-v)*q),[.35,-.5,-1],base); }
                headUp(m3,mats,base,.10*load,side);
            }
        } else if (anim === 'channel') {
            // a priest's heal: both hands raised toward the patient, a slow sway
            const s = Math.sin(t * 2 + phase);
            bendArm(m3,mats,'L',-.78+s*.08,.85+s*.10,null,.12);
            bendArm(m3,mats,'R',-.78-s*.08,.85-s*.10,null,-.12);
            // The staff stands upright in the raised hand, clear of the face.
            gripOf(m3,mats,'R',null,.16-SPEAR_REST);
        } else { // idle: barely-there arm sway
            const s = Math.sin(t * 1.6 + phase);
            const pole=opts.spear || type==='priest', cross=opts.crossbow;
            // Nobody at rest stands with straight arms.
            if (opts.shield) { bendArm(m3,mats,'L',.12+s*.03,1.42+s*.03); shieldOf(m3,mats,null,0); }
            else { bendArm(m3,mats,'L',.05+s*.05,.24+s*.04); if (type==='ranged' && !cross) gripOf(m3,mats,'L',null,s*.03); }
            bendArm(m3,mats,'R',(pole ? .02 : .12)-s*.05,(pole ? .85 : cross ? 1.0 : .50)-s*.04);
            gripOf(m3,mats,'R',null,(cross ? .10 : 0)-s*.03);
        }
        if(opts.twohand && type==='infantry') twoHands(m3, mats, P, anim, strike, t, phase, opts);
        if (type!=='cavalry') for (const k of ['L','R']) if (!mats['shin'+k] && mats['leg'+k]) mats['shin'+k]=mats['leg'+k];
        if (type!=='cavalry') for (const k of ['L','R']) if (!mats['foot'+k] && mats['shin'+k]) mats['foot'+k]=mats['shin'+k];
        for (const k of ['L','R']) if (mats['arm'+k]) { mats['fore'+k]=mats['fore'+k] || mats['arm'+k]; mats['wrist'+k]=mats['wrist'+k] || mats['fore'+k]; }
        if (type==='worker') { mats.tool=mats.tool || mats.wristR; for (const k of ['sickle','sheaf']) mats[k]=mats[k] || m3.scaling(0,0,0); }     // what he has not in hand
        if(type==='ranged' && anim!=='shoot') { mats.nock=mats.wristL; mats.arrow=m3.scaling(0,0,0); }
        if (type!=='cavalry' && mats.body && !mats.head) mats.head=mats.body;
        const hanging=EngineUnits.capeMatrix(type, opts.cape);
        if (hanging) { if (opts.lean) hanging[4]=Math.max(.02,hanging[4]-.55*Math.max(0,opts.lean-.16)); mats.cape=hanging; }
        return { mats, bob, pitch };
    };

    // ---- arms with an elbow ----------------------------------------------------------------
    const pointOf=(m,q)=>[0,1,2].map(i=>m[i]*q[0]+m[4+i]*q[1]+m[8+i]*q[2]+m[12+i]);
    const turned=(m,q)=>m ? pointOf(m,q) : q, turnedBy=(m,q)=>m ? [0,1,2].map(i=>m[i]*q[0]+m[4+i]*q[1]+m[8+i]*q[2]) : q;
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const unit=a=>{ const l=Math.hypot(...a)||1; return [a[0]/l,a[1]/l,a[2]/l]; };
    // How far a blow is wound up and how far it has gone home, by the rules' own attack clock.
    const blowOf=p=>{ const e=v=>v*v*(3-2*v);
        if (p<.16) return { wind:0, hit:1-e(p/.16) };
        if (p<.80) return { wind:p<.34 ? 0 : e((p-.34)/.46), hit:0 };
        const v=(p-.80)/.20; return { wind:1-e(Math.min(1,v*1.25)), hit:v*v }; };
    // The arm by its two angles: the shoulder's, and how far the elbow is folded.
    function bendArm(m3, mats, side, shoulder, fold, base=null, yaw=0) {
        const J=FOOT_ARMS[side], a=m3.rotateAround(m3.multiply(m3.rotationY(yaw),m3.rotationX(shoulder)),...J.shoulder);
        const arm=mats['arm'+side]=base ? m3.multiply(base,a) : a;
        mats['fore'+side]=m3.multiply(arm,m3.rotateAround(m3.rotationX(-Math.max(0,fold)),...J.elbow));
    }
    // The arm by where its hand is to be (in the unit's space), the elbow to the side of `hint`.
    // `give`: how far the shoulder itself comes forward to a hand that is out of reach.
    function reachFor(m3, mats, side, hand, hint, base=null, J=FOOT_ARMS[side], give=0) {
        const S0=turned(base,J.shoulder), u0=J.elbow.map((v,i)=>v-J.shoulder[i]), f0=J.hand.map((v,i)=>v-J.elbow[i]);
        const a=Math.hypot(...u0), b=Math.hypot(...f0), all=hand.map((v,i)=>v-S0[i]), dir=unit(all);
        const come=Math.max(0,Math.min(give,Math.hypot(...all)-(a+b)*.996)), S=S0.map((v,i)=>v+dir[i]*come), to=hand.map((v,i)=>v-S[i]);
        const D=Math.max(Math.abs(a-b)+.06,Math.min((a+b)*.996,Math.hypot(...to))), ca=(a*a+D*D-b*b)/(2*a*D), sa=Math.sqrt(Math.max(0,1-ca*ca));
        const q=dot(hint,dir), h=unit(hint.map((v,i)=>v-dir[i]*q)), E=S.map((v,i)=>v+a*(dir[i]*ca+h[i]*sa));
        const u1=E.map((v,i)=>v-S[i]), f1=S.map((v,i)=>v+dir[i]*D-E[i]), n1=unit(cross3(u1,f1));
        const n0=[-1,0,0];                                    // the hinge lies across the body: pads and sleeves do not twist
        const turn=(from,nFrom,towards,nTo,pivot,at)=>{ // carries one frame into the other, `pivot` to `at`
            const x0=unit(from), y0=unit(nFrom.map((v,i)=>v-x0[i]*dot(nFrom,x0))), z0=cross3(x0,y0), x1=unit(towards), y1=nTo, z1=cross3(x1,y1), m=m3.translation(0,0,0);
            for (let c=0;c<3;c++) for (let r=0;r<3;r++) m[c*4+r]=x1[r]*x0[c]+y1[r]*y0[c]+z1[r]*z0[c];
            for (let r=0;r<3;r++) m[12+r]=at[r]-(m[r]*pivot[0]+m[4+r]*pivot[1]+m[8+r]*pivot[2]);
            return m; };
        mats['arm'+side]=turn(u0,n0,u1,n1,J.shoulder,S);
        mats['fore'+side]=turn(f0,n0,f1,n1,J.elbow,E);
    }
    // What the hand holds keeps an angle of its own: `lean` further forward than it was made,
    // from the upright (or with `base`, from the trunk).
    function gripOf(m3, mats, side, base, lean, J=null, turn=null) {
        const at=(J||FOOT_ARMS[side]).hand, h=pointOf(mats['fore'+side],at);
        let R=turn || m3.rotationX(lean);
        if (base) { R=m3.multiply(base,R); R[12]=R[13]=R[14]=0; }
        mats['wrist'+side]=m3.multiply(m3.translation(...h),m3.multiply(R,m3.translation(-at[0],-at[1],-at[2])));
    }
    // The fist holds the shield by its middle, behind the boss, and keeps it upright before him.
    const SHIELD=[-.43,.99,.19];
    function shieldOf(m3, mats, base, tilt) {
        const h=pointOf(mats.foreL,FOOT_ARMS.L.hand), off=turnedBy(base,[-.02,0,.10]);
        const R=base ? m3.multiply(base,m3.rotationX(tilt)) : m3.rotationX(tilt); R[12]=R[13]=R[14]=0;
        mats.wristL=m3.multiply(m3.translation(h[0]+off[0],h[1]+off[1],h[2]+off[2]),m3.multiply(R,m3.translation(-SHIELD[0],-SHIELD[1],-SHIELD[2])));
    }
    // However the trunk leans and turns, the face looks ahead.
    function headUp(m3, mats, base, lean, yaw) {
        mats.head=m3.multiply(base,m3.rotateAround(m3.multiply(m3.rotationX(-lean),m3.rotationY(-yaw)),0,1.30,0));
    }

    // Both hands at the hilt: before the belly at rest, over the head for the blow. The sword
    // says where the hands are and the arms go there; the shoulders come forward for it.
    function twoHands(m3, mats, P, anim, strike, t, phase, o) {
        const p=strike==null?null:((strike%1)+1)%1, body=mats.body||m3.translation(0,0,0), run=anim==='attack' ? 0 : o.charge || 0;
        let up=0, hit=0;                              // over the head, and the blow
        if (anim==='attack' && p!=null) {
            const w=p<.14?0:p<.82?(p-.14)/.68:1-(p-.82)/.18;
            up=w*w*(3-2*w); hit=p>=.82?(p-.82)/.18:p<.14?1-p/.14:0;
        }
        const lean=.62-.74*up+1.00*hit-.75*run;      // how far the blade leans from the upright
        const y=1.10+.012*Math.sin(t*1.6+phase)+.40*up+.02*hit+.30*run, z=.34-.07*up+.02*hit-.02*run, x=.06*up;
        for (const [side,down] of [['R',0],['L',.17]])
            reachFor(m3,mats,side,turned(body,[x,y-down*Math.cos(lean),z-down*Math.sin(lean)]),turnedBy(body,[side==='R'?.34:-.34,-1+.55*up,-.15]),body,undefined,.075);
        mats.wristR=m3.multiply(body,m3.multiply(m3.translation(x,y,z),m3.multiply(m3.rotationX(lean-.84),m3.translation(-HAND_GRIP[0],-HAND_GRIP[1],-HAND_GRIP[2]))));
    }
    // On foot, too, the ground covered in a second as seen decides: a walk, a jog, a run. All
    // three have the same two beats. The walk lands on the heel, rolls over a flat foot and
    // pushes off with the toes, the knee folding as the leg passes; a run has a lean and a
    // moment in the air. The trunk travels on a smooth, shallow wave, highest as a
    // foot pushes off, lowest before the next one lands, and hip and knee were fitted to it:
    // the sole comes to the ground and stays on it by itself. Before (build 1482), the trunk
    // sat on whichever foot was lower and dropped by a hand's breadth in one frame at every step.
    // Work. A worker is at a tree or a rock for two seconds of the rules' time, which is one second
    // at 1x and half of one at 2x. A swing that ran by the clock on the wall was cut off wherever it
    // happened to be, mostly with the axe in the air (asp67, 28 December 2026). So as many whole
    // blows as fit are laid into that time, about one in half a second (pace), and each lands at hit.
    EngineUnits.WORK = { trip:2000, pace:.5, hit:.58 };
    EngineUnits.blows = rate => Math.max(1,Math.round(EngineUnits.WORK.trip/(rate||2000)/EngineUnits.WORK.pace));
    // How high the tool is: up at once, a breath, down on it, a little rebound, and there it rests.
    EngineUnits.workLift = q => { q=((q%1)+1)%1; const v=q/.40, h=EngineUnits.WORK.hit;
        return q<.40 ? v*v*(3-2*v) : q<.46 ? 1 : q<h ? 1-((q-.46)/(h-.46))**2 : .09*Math.sin(Math.PI*Math.min(1,(q-h)/.18)); };
    // Reaping, on the same clock: how far through its cut the sickle is (0 out to the right, 1 home on
    // the left), and how high it is carried on its way back over the ears. In the middle of the cut at hit.
    EngineUnits.reap = q => { q=((q%1)+1)%1; const e=v=>v*v*(3-2*v);
        return [q<.40 ? 1-e(q/.40) : q<.46 ? 0 : q<.70 ? e((q-.46)/.24) : 1, q<.40 ? Math.sin(Math.PI*q/.40) : 0]; };
    // Whether a worker is reaping his field just now. The rules count the time (harvestTimer) but raise
    // no flag for it, as they do at a tree, so farmhands had always stood there with idle hands (asp67,
    // 29 December 2026). A replay's units know no field; there the sound they work to tells it.
    EngineUnits.reaps = u => u.type==='worker' && !u.isMoving && !u.isHarvesting && !u.isBuilding && !u.isAttacking && !u.carryingResource && (u.workSound!==undefined
        ? u.workSound==='harvest' : u.task==='farm_work' && u.harvestTimer>0 && u.farmRef?.health>0 && !u.farmRef.underConstruction && u.farmRef.foodAmount>=10);
    EngineUnits.FOOT_AT = { up:[7.4,10.4], slack:.35, change:4 };
    EngineUnits.footStride = (g,v) => {
        const run=Math.max(2.8,Math.min(5.4,1.4+.267*v)), c=Math.min(1,g);
        return 2.856+(run-2.856)*c;
    };
    // o: as for a horse, and most (the fastest gait it has), hurry (its soldiers charge: it jogs along).
    EngineUnits.footGo = (ue,o) => {
        const Q=EngineUnits.FOOT_AT;
        if (groundSpeed(ue,o)) {
            ue.gaitWant=EngineUnits.pickGait(ue.going,ue.gaitWant,Q.up,Q.slack);
            easeGait(ue,Math.min(o.most ?? 2,Math.max(ue.gaitWant,o.charge>.05 ? 2 : o.hurry ? 1 : 0)),o.dt*Q.change);
        }
        ue.beat=(ue.beat ?? ue.phase ?? 0)+o.moved*2*Math.PI/(ue.figure ? EngineFigures.stride(ue.going||0) : EngineUnits.footStride(ue.gait||0,ue.going||0));
    };
    // [rise, its beat, height] [hip: rest, swing, second swing] [knee: rest, fold, its beat, when it carries]
    const JOG=[.026,-2.294,.010, .150,.580,.120, .050,1.550,.087,.308], RUN=[.030,-1.459,.010, .144,.850,.120, .050,1.750,.263,.500];
    // The same jog (g 1) and run (g 2) for one who shows no legs (figures.js): where the ankle is at that
    // beat, before the hip and over the ground, how far the sole is tipped, and how high the body.
    EngineUnits.footPath = (ph,g) => {
        const e=Math.max(0,g-1), n=i => JOG[i]+(RUN[i]-JOG[i])*e, thigh=.68-KNEE, shin=KNEE-ANKLE;
        const hip=-(n(3)+n(4)*Math.sin(ph)+n(5)*Math.sin(2*ph)), tip=hip+n(6)+n(7)*Math.max(0,Math.cos(ph+n(8)))+n(9)*Math.max(0,Math.cos(ph-2.2))**2;
        const rise=n(0)*(1+Math.cos(2*ph+n(1)));
        return [-thigh*Math.sin(hip)-shin*Math.sin(tip), Math.max(0,.68-ANKLE-thigh*Math.cos(hip)-shin*Math.cos(tip)+n(2)+rise-n(0)), tip, rise];
    };
    // The walk: a mean, then cosine and sine of one stride, of two to the stride, and so on.
    const WALK={ hip:[.127,-.028,.403,.045,.089,.003,.027], knee:[.394,.336,-.015,.222,-.039,.056,.016],
        sole:[.102,.187,-.191,.087,-.128,-.024,-.040,-.028,-.034], rise:[-.011,0,0,.006,.007] };
    const wave=(q,ph)=>{ let v=q[0]; for (let i=1;i<q.length;i+=2) { const n=(i+1)/2*ph; v+=q[i]*Math.cos(n)+q[i+1]*Math.sin(n); } return v; };
    // g: 0 a walk, 1 a jog, 2 a run. k: how much of an attack it is, weapons up.
    function onFoot(m3, mats, P, beat, s, g, k, w, o, type, t, phase) {
        const c=Math.min(1,g)*w, e=Math.max(0,g-1), sin=Math.sin(beat), mix=(a,b,q=c)=>a+(b-a)*q, N=JOG.map((v,i)=>mix(v,RUN[i],e));
        const robe=type==='priest', lean=mix(c*(robe ? .035 : .07+.10*e),.25,k), turn=mix(c*.10,.16,k)*sin;
        const body=m3.rotateAround(m3.multiply(m3.rotationX(lean),m3.rotationY(turn)),0,.70,0);
        const bob=robe ? w*mix(.010,.022)*(1+Math.cos(2*beat+mix(0,N[1]))) : mix(w*wave(WALK.rise,beat),N[2]+N[0]*Math.cos(2*beat+N[1]));
        if (o.far) return bob;                 // at map scale the model has no limbs
        // A robe reaches to the ground: what goes on beneath it nobody sees. Only the toes look
        // out, one foot and then the other, when it is farthest forward.
        if (robe) for (const [side,ph] of [['L',beat+Math.PI],['R',beat]]) {
            const pv=P['leg'+side], hip=-w*(mix(-.015,-.045)+.205*Math.sin(ph)), knee=Math.max(0,-hip)*.5, a=hip+knee;
            const sole=.68-(.68-KNEE)*Math.cos(hip)-(KNEE+.02)*Math.cos(a)-Math.max(-.12*Math.sin(a),.207*Math.sin(a));
            mats['leg'+side]=m3.multiply(m3.translation(0,.030*w*Math.max(0,Math.cos(ph))-.02-sole-bob,0),m3.rotateAround(m3.rotationX(hip),pv[0],pv[1],pv[2]));
            mats['shin'+side]=m3.multiply(mats['leg'+side],m3.rotateAround(m3.rotationX(knee),pv[0],KNEE,0));
        } else
        for (const [side,ph] of [['L',beat+Math.PI],['R',beat]]) {
            const pv=P['leg'+side], step=w*wave(WALK.hip,ph), bend=w*wave(WALK.knee,ph), hip=mix(-step,-(N[3]+N[4]*Math.sin(ph)+N[5]*Math.sin(2*ph)));
            const knee=mix(bend,N[6]+N[7]*Math.max(0,Math.cos(ph+N[8]))+N[9]*Math.max(0,Math.cos(ph-2.2))**2);
            mats['leg'+side]=m3.rotateAround(m3.rotationX(hip),pv[0],pv[1],pv[2]);
            mats['shin'+side]=m3.multiply(mats['leg'+side],m3.rotateAround(m3.rotationX(knee),pv[0],KNEE,0));
            mats['foot'+side]=m3.multiply(mats['shin'+side],m3.rotateAround(m3.rotationX(mix(w*wave(WALK.sole,ph)-bend+step,0)),pv[0],ANKLE,0));
        }
        // The arms go with the step. What they carry they hold: a shield, a weapon, a staff.
        const pole=o.spear || robe, armed=type==='infantry', arms=Math.sin(beat-.18)*w;
        const rest=Math.sin(t*1.6+phase)*.06*(1-w);
        const swingR=-rest+arms*mix(.35,pole ? .22 : armed ? .40 : .62), swingL=-rest+arms*mix(.35,o.shield ? .25 : armed ? .55 : .62);
        // Elbows: hardly bent at a walk, at a right angle when he runs, more as the arm comes
        // forward. The hand with a pole or a shield keeps it before him.
        const cross=o.crossbow, fwdR=.5-.5*arms, fwdL=.5+.5*arms;
        const foldR=mix(pole ? .85 : cross ? 1.0 : .34+.30*fwdR, pole ? 1.05 : 1.15+.45*fwdR), foldL=mix(.20+.34*fwdL,1.15+.45*fwdL);
        const back=.12+.26*c;
        if (o.spear) bendArm(m3,mats,'R',mix(back-.1+swingR*.5,.62+.12*sin,k),mix(foldR,1.42,k),body);
        else bendArm(m3,mats,'R',mix(back+swingR*(pole ? .5 : 1),-1.95+.10*Math.sin(beat+.6),k),mix(foldR,.70+.14*Math.sin(beat+.2),k),body);
        gripOf(m3,mats,'R',null,pole ? mix(swingR*.2,1.40+.18*k-(o.spear||SPEAR_REST),k) : mix(swingR*.55-.42*c+(cross ? .10 : 0),-.10+.10*Math.sin(beat)-(o.club?.70:.84),k));
        if (o.shield) { bendArm(m3,mats,'L',mix(.12-swingL*.35,-.12-.12*sin,k),mix(1.42+.08*c,1.60,k),body); shieldOf(m3,mats,body,mix(0,-.10,k)); }
        else { bendArm(m3,mats,'L',mix(back-swingL,.10-.80*sin,k),mix(foldL,1.30-.30*sin,k),body); if (type==='ranged' && !cross) gripOf(m3,mats,'L',null,-swingL*.5-.30*c); }
        headUp(m3,mats,body,lean*.75,turn);
        mats.body=body;
        return bob;
    }
    // How a horse goes: it walks, trots, canters and gallops, by the ground it covers in a
    // second as seen (at double speed it covers twice as much, and goes accordingly). One
    // stride is one clock for all of them; a gait is when in it each hoof comes down, how long
    // it stays, and the way the hoof takes through the air. Walk: four even beats, two or three
    // hooves on the ground. Trot: diagonal pairs. Canter: hind, diagonal pair, fore, a leap.
    // Gallop: hind, hind, fore, fore, and a leap with all four legs gathered under the belly.
    // swing: [when, along (0 where it left the ground, 1 where it comes down), height, how far
    // the hoof is folded back at the fetlock], after pictures of horses in motion.
    const GAITS = [
        { start:{ BL:0, FL:.25, BR:.50, FR:.75 }, off:[.45,.60], down:.012,
          swing:[[[0,0,0,.45],[.18,.07,.055,.95],[.42,.42,.085,1.05],[.68,.86,.060,.30],[.88,1.03,.022,-.08],[1,1,0,0]],
                 [[0,0,0,.50],[.18,.06,.045,.80],[.45,.45,.070,.65],[.72,.90,.040,.12],[.90,1.03,.014,-.06],[1,1,0,0]]] },
        { start:{ BL:0, FL:.50, BR:.50, FR:1.0 }, off:[.60,.70], down:.020,
          swing:[[[0,0,0,.60],[.15,-.02,.115,1.45],[.36,.27,.225,1.75],[.58,.74,.220,.85],[.80,1.10,.115,.05],[1,1,0,0]],
                 [[0,0,0,.70],[.16,-.10,.105,1.20],[.40,.30,.165,1.15],[.66,.82,.110,.35],[.86,1.05,.045,-.05],[1,1,0,0]]] },
        { start:{ BL:0, BR:.27, FL:.30, FR:.52 }, off:[.65,.80], down:.040,
          swing:[[[0,0,0,.65],[.15,-.03,.130,1.55],[.36,.24,.270,1.90],[.58,.70,.270,1.05],[.80,1.12,.145,.10],[1,1,0,0]],
                 [[0,0,0,.80],[.16,-.16,.130,1.35],[.38,.16,.165,1.35],[.64,.78,.115,.55],[.85,1.08,.050,0],[1,1,0,0]]] },
        { start:{ BL:0, BR:.15, FL:.40, FR:.57 }, off:[.75,.95], down:.062,
          swing:[[[0,0,0,.75],[.13,-.10,.165,1.70],[.30,.10,.330,2.15],[.50,.48,.370,1.85],[.70,1.00,.300,.70],[.87,1.24,.140,.05],[1,1,0,0]],
                 [[0,0,0,.95],[.14,-.30,.170,1.50],[.32,-.16,.245,1.75],[.54,.36,.215,1.40],[.76,.98,.125,.50],[.90,1.12,.050,.05],[1,1,0,0]]] }
    ];
    const clamp=(v,a,b)=>v<a?a:v>b?b:v;
    // The ground one stride covers, by gait and speed. A horse that goes faster reaches
    // farther; it steps only a little oftener: one stride a second at a walk, a good two at a
    // full gallop.
    const STRIDE=[ v=>clamp(1.15+.42*v,1.25,2.5), v=>clamp(1.7+.30*v,2.5,4.6), v=>clamp(2.2+.32*v,3.8,7.4), v=>clamp(2+.30*v,4.6,10) ];
    // The part of a stride a hoof stays down.
    const DOWN=[ L=>clamp(1.15/L,.54,.64), L=>clamp(1.0/L,.22,.42), L=>clamp(1.0/L,.18,.30), L=>clamp(.95/L,.10,.21) ];
    const REACH=.94;                       // how far a leg follows the ground, from landing to leaving
    // One line through the points of a swing, without a corner: at both ends it goes on as the ground does.
    const along=(keys,f,k,slope)=>{
        let i=0; while (i<keys.length-2 && f>keys[i+1][0]) i++;
        const a=keys[i],b=keys[i+1],h=b[0]-a[0],u=(f-a[0])/h;
        const m=j=>j===0||j===keys.length-1 ? slope : (keys[j+1][k]-keys[j-1][k])/(keys[j+1][0]-keys[j-1][0]);
        const u2=u*u,u3=u2*u;
        return a[k]*(2*u3-3*u2+1)+m(i)*h*(u3-2*u2+u)+b[k]*(3*u2-2*u3)+m(i+1)*h*(u3-u2);
    };
    const horseStride = EngineUnits.horseStride = (g,v) => {
        const i=clamp(Math.floor(g),0,2), f=clamp(g-i,0,1), a=GAITS[i], b=GAITS[i+1], mix=(x,y)=>x+(y-x)*f;
        const la=STRIDE[i](v), lb=STRIDE[i+1](v), start={};
        for (const k in a.start) start[k]=mix(a.start[k],b.start[k]);
        const part=n=>Math.max(0,1-Math.abs(g-n));
        return { g, a, b, f, start, cycle:mix(la,lb), contact:mix(DOWN[i](la),DOWN[i+1](lb)), off:[mix(a.off[0],b.off[0]),mix(a.off[1],b.off[1])],
            down:mix(a.down,b.down), W:part(0), T:part(1), C:part(2), L:part(3) };
    };
    // Which gait: by the ground covered, and on the attack a gallop. A horse on its own canters at
    // normal speed and gallops at double. The gaits change at other speeds going up than coming down, so that a horse on the edge
    // does not flicker between two.
    EngineUnits.GAIT_AT = { up:[3.5,7.6,17], slack:.35, change:3.2 };
    EngineUnits.pickGait = (own,was,up,slack) => {
        let n=0;
        up.forEach((limit,i)=>{ if (own>limit+(was==null?0:was>i?-slack:slack)) n=i+1; });
        return n;
    };
    // The ground a unit covers in a second, as seen (ue.going). Between two turns the match stands
    // still in the middle of a stride, and the gait with it: only a frame that moves tells a speed,
    // and a short wait before it (a frame without a step) counts with it. A unit that stands has
    // none, and sets off at a walk. False: nothing has moved on.
    const groundSpeed = (ue,o) => {
        if (!(o.dt>0)) return false;
        if (!o.moving) { ue.going=(ue.going || 0)*Math.exp(-o.dt*5); ue.waited=0; return true; }
        if (!(o.moved>0)) { ue.waited=(ue.waited || 0)+o.dt; return false; }
        const dt=o.dt+(ue.waited<.1 ? ue.waited : 0), v=o.moved/dt;
        ue.waited=0;
        ue.going=ue.going==null ? v : ue.going+(v-ue.going)*(1-Math.exp(-dt*7));
        return true;
    };
    const easeGait = (ue,want,step) => { ue.gait=ue.gait==null ? want : ue.gait+clamp(want-ue.gait,-step,step); };
    // o: moved (units this frame), dt (seconds), moving (under way, or standing), charge.
    EngineUnits.horseGo = (ue,o) => {
        const Q=EngineUnits.GAIT_AT;
        if (groundSpeed(ue,o)) {
            ue.gaitWant=EngineUnits.pickGait(ue.going,ue.gaitWant,Q.up,Q.slack);
            easeGait(ue,Math.max(ue.gaitWant,o.charge>.3 ? 3 : 0),o.dt*Q.change);
        }
        ue.horsePhase=(ue.horsePhase ?? (ue.phase||0)/(2*Math.PI))+o.moved/(ue.figure ? EngineFigures.cycle(ue.going||0) : horseStride(ue.gait||0,ue.going||0).cycle);
    };
    // Did a hind hoof come down in this frame's stretch of ground? Then where, from the horse's
    // middle: [side, back]. The dust rises there, where the hoof stands and not where the body is.
    EngineUnits.hindFall = (ue,moved) => {
        const G=horseStride(ue.gait||0,ue.going||0), was=ue.horsePhase-moved/(ue.figure ? EngineFigures.cycle(ue.going||0) : G.cycle);
        for (const [id,side] of [['BL',-.174],['BR',.174]]) {
            const at=ue.horsePhase-G.start[id];
            if (Math.floor(at)!==Math.floor(was-G.start[id]))
                return [side, joints.B.toe+Math.min(G.cycle*G.contact,REACH)*joints.B.front-(at-Math.floor(at))*G.cycle];
        }
        return null;
    };
    // Rise and rock of the trunk: twice a stride at a walk and a trot, once at a canter and a
    // gallop, when the fore legs carry the head goes down.
    const horseLift = (G,step) => [
        -G.down+G.W*.007*Math.cos(2*step-.6)-G.T*.018*Math.cos(2*step-2*Math.PI*G.contact)+G.C*.026*Math.cos(step-5.2)+G.L*.030*Math.cos(step-5.35),
        G.C*.034*Math.sin(step-1.55)+G.L*.046*Math.sin(step-1.75) ];
    // The joints as the model has them: the leg's root, knee or hock, fetlock, toe.
    const FETLOCK_Y=.155;
    const joints = { F:{ fz:.4635, toe:.637, front:.52, sign:1 }, B:{ fz:-.5745, toe:-.389, front:.44, sign:-1 } };
    // B: another horse's measures (the ponies of js/engine/figures.js), in this one's units.
    const HORSE={ hip:HORSE_HIP_Y, rock:ROCK_Y, fetlock:FETLOCK_Y, legs:horseLegs, joints, fold:1, high:1 };
    EngineUnits.horseLift=horseLift; EngineUnits.horseGait=horseGait;
    function horseGait(m3, mats, at, G, cart, w, B=HORSE) {
        const wrap=v=>v-Math.floor(v), hip=B.hip, ROCK_Y=B.rock, FETLOCK_Y=B.fetlock;
        const [rise,rock]=cart ? [0,0] : horseLift(G,2*Math.PI*at), bob=rise*w, pitch=rock*w, cos=Math.cos(pitch), sin=Math.sin(pitch);
        const back=Math.min(G.cycle*G.contact,REACH), slope=-(1-G.contact)/G.contact;   // the ground's own speed, in swings
        for (const leg of B.legs) {
            const e=leg.id[0]==='F' ? 0 : 1, J=B.joints[leg.id[0]], p=wrap(at-G.start[leg.id]);
            // Where the toe is, and how far the hoof is folded back.
            let u, high=0, fold=0, carry;
            if (p<=G.contact) {
                const q=p/G.contact, r=clamp((q-.70)/.30,0,1);
                u=1-q; fold=G.off[e]*r*r*(3-2*r); carry=1;
            } else {
                const f=(p-G.contact)/(1-G.contact), get=(n,s)=>{ const x=along(G.a.swing[e],f,n,s), y=along(G.b.swing[e],f,n,s); return x+(y-x)*G.f; };
                u=get(1,slope*.45); high=Math.max(0,get(2,0)); fold=get(3,0);
                const near=Math.max(0,1-f/.22,1-(1-f)/.22); carry=near*near*(3-2*near);
            }
            fold*=w*B.fold; high*=B.high;
            const z=J.toe+(back*(u-1+J.front))*w, y=high*w-bob-ROCK_Y;
            const toeY=ROCK_Y+y*cos+z*sin, toeZ=-y*sin+z*cos;                // the ground, seen from the rocking horse
            const turn=fold-pitch, tc=Math.cos(turn), ts=Math.sin(turn), dz=J.fz-J.toe;
            const endY=toeY+FETLOCK_Y*tc-dz*ts, endZ=toeZ+FETLOCK_Y*ts+dz*tc;
            mats['foot'+leg.id]=m3.multiply(m3.translation(0,toeY,toeZ),m3.multiply(m3.rotationX(turn),m3.translation(0,0,-J.toe)));
            // The bones keep their length. A leg that carries is all but straight: what is left
            // over the shoulder blade and the croup take up, inside the body.
            const upper=Math.hypot(hip-leg.kneeY,leg.root-leg.kneeZ), lower=Math.hypot(leg.kneeY-FETLOCK_Y,leg.kneeZ-J.fz), all=upper+lower;
            let ry=hip, rz=leg.root, dy=ry-endY, dx=rz-endZ, d=Math.hypot(dy,dx);
            const most=all*.997, least=e ? all*.955 : all*.990;
            const give=d>most ? most-d : d<least ? (least-d)*carry*w : 0;
            const shift=clamp(give,-.13,.10); ry+=dy/d*shift; rz+=dx/d*shift; d+=shift;
            const long=Math.max(1,d/most), a=upper*long, b=lower*long;
            const h=(a*a-b*b+d*d)/(2*d), out=Math.sqrt(Math.max(0,a*a-h*h))*J.sign, ny=-(ry-endY)/d, nz=(endZ-rz)/d;
            const ky=ry+ny*h+nz*out, kz=rz+nz*h-ny*out;
            mats['leg'+leg.id]=segmentPose(m3,hip,leg.root,leg.kneeY,leg.kneeZ,ry,rz,ky,kz);
            mats['shin'+leg.id]=segmentPose(m3,leg.kneeY,leg.kneeZ,FETLOCK_Y,J.fz,ky,kz,endY,endZ);
        }
        return { bob, pitch };
    }

    EngineUnits.TYPES = Object.keys(builders);

    window.EngineUnits = EngineUnits;
})();
