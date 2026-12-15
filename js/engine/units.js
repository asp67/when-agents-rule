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
            piece.bone=bone;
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
    const BOW_REST=.88;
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
        part(q,'box',[.012,reach*2,.012],'leather',{...base,z:(base.z||0)-curve});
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
    function pole(q,length,elite=false) {
        part(q,'cylinder',[.022,.027,length,6],'wood',{y:length/2-.12});
        strip(q,'iron',[[0,0,.025,.025],[.064,0,.065,.028],[.217,0,.004,.004]],{y:length-.128},true);
        band(q,length-.15,.032,.066);
        if(elite) strip(q,'cloth',[[0,0,.016,.083],[.245,.04,.008,.006]],
            {y:length-.23,rx:HPI,team:true});
    }
    function sidearm(q,o) {
        if(o.unit==='berserker') return axe(q,'iron',true);
        if(o.unit==='hoplite'||o.unit==='phalanx') return pole(q,o.unit==='phalanx'?1.42:1.14);
        part(q,'cylinder',[.035,.035,.23,6],'leather',{});
        const curved=o.unit==='samurai', short=o.unit==='legionary', mac=o.unit==='jaguar_warrior';
        const length=short?.65:.82;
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

    const cape = (p,y=1.25,z=-.22,s=1) => {
        // Flared cloth mantle; folds carry a silhouette from the rear view too.
        part(p,'frustum',[.64*s,.09*s,.40*s,.065*s,.72*s],'cloth',
            {y:y-.72*s,z:z-.13*s,rx:.12,team:true});
        // Mark the broad fabric panel; the narrow edge folds stay plain cloth.
        p[p.length-1].capePaint={y:y-.34*s,width:.60*s};
        for(const side of [-1,1]) part(p,'cylinder',[.025*s,.045*s,.68*s,6],'cloth',
            {x:side*.19*s,y:y-.35*s,z:z-.09*s,rz:side*-.14,rx:.12,team:true});
    };
    // Pads sit where they always did; asp67 had them made 0.8 of their old size (b1018; 0.7 was too small).
    const PAD = .8;
    const shoulders = (p,tex='iron',y=1.23,s=1) => {
        for(const side of [-1,1]) oval(p,tex,side*.33*s,y,0,.16*s*PAD,.115*s*PAD,.20*s*PAD,
            {bone:side<0?'armL':'armR'});
    };
    const humanoid = (p,opts={}) => {
        shadow(p,.72);
        for(const side of [-1,1]) {
            const bone=side<0?'legL':'legR';
            part(p,'cylinder',[.10,.115,.55,10],'leather',{x:side*.13,y:.37,bone});
            part(p,'shoe',[.23,.20,.38],'leather',{x:side*.13,z:.055,bone});
            const arm=side<0?'armL':'armR';
            part(p,'cylinder',[.10,.085,.42,10],opts.sleeves||'leather',
                {x:side*.34,y:1.0,rz:side*.10,bone:arm});
            oval(p,'skin',side*.37,.77,.045,.09,.11,.095,{bone:arm});
        }
        part(p,'cylinder',[.258,.29,.65,12],'cloth',{y:.98,sz:.78,team:true});
        part(p,'cylinder',[.259,.267,.075,12],'leather',{y:.88,sz:.8});
        part(p,'box',[.08,.065,.045],'gold',{y:.88,z:.22});
        face(p,0,1.49,0,1,opts);
        part(p,'cylinder',[.264,.268,.044,12],'leather',{y:1.273,sz:.776});
        for(const side of [-1,1])part(p,'cylinder',[.101,.099,.085,10],'leather',{x:side*.36,y:.87,bone:side<0?'armL':'armR'});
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
            if (label==='tail' || label==='mane') {
                // Leave the roots embedded. Only the back edge of each
                // six-sided mane ring flexes independently of the neck.
                const {positions}=window.EngineMesh.horsePart(index);
                piece.vertexBones=[];
                for (let i=0;i<positions.length;i+=3) {
                    const y=positions[i+1], j=i/3%6;
                    piece.vertexBones.push(label==='tail' ?
                        (y>1.20 ? '' : y>.65 ? 'tail' : 'tailTip') :
                        (j>=4 && y<1.88 && y>1.32 ? 'mane' : 'head'));
                }
            }
        });
        for(const side of [-1,1]){
            const handBone=cart?'':'rider';
            const path=cart ?
                [[side*.107,1.432,1.036],[side*.238,1.333,.692],[side*.30,1.26,.42],
                 [side*.35,1.23,-.33],[side*.25,1.19,-1.03],[-.20,1.10,AXLE_Z+.27]] :
                [[side*.107,1.432,1.036],[side*.238,1.333,.692],[side*.22,1.345,.438],[side*.16,1.384,.279],[-.29,1.40,.25]];
            for(let k=1;k<path.length;k++) {
                // Both ends of the crossing segment stay attached as the
                // bridle and the hand move independently.
                riderLimb(p,null,'hairBlack',path[k-1],path[k],.009,.009,k<3?'head':handBone);
                if(k===3) {
                    const link=p[p.length-1], mesh=window.EngineMesh.cylinder(...link.args);
                    link.vertexBones=[];
                    for(let i=1;i<mesh.positions.length;i+=3) link.vertexBones.push(mesh.positions[i]<0?'head':handBone);
                }
            }
        }
        if (cart) return;
        part(p,'box',[.42,.065,.51],'cloth',{y:1.248,z:-.038,team:true});
        if(tier>=3){
          oval(p,'iron',0,1.765,1.047,.082,.14,.026,{rx:-.52,bone:'head'});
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
            headgear(p, o.civ, o.civ === 'maya' ? 'worker' : 'civil', 0, 1.49, 0);   // the Maya's workers wear green (b1068)
            held(p,'axe','armR',[.37,.77,.045],q=>axe(q,o.age),.84,-.24);
            return p;
        },
        infantry: (o = {}) => {
            const tier=o.tier||2, p=[];
            humanoid(p,o);
            headgear(p,o.civ,tier===1?'civil':'military',0,1.49,0);
            if(o.unit==='engineer') {
                // The engineer (b1110): a team-colour tabard under a leather apron, a
                // mallet in hand and a timber beam slung across the back -- a builder
                // who marches with the army, not a soldier.
                shoulders(p,'leather');
                part(p,'frustum',[.30,.04,.25,.04,.53],'cloth',{y:.67,z:.22,team:true});
                part(p,'frustum',[.25,.03,.21,.03,.40],'leather',{y:.60,z:.24});
                held(p,'mallet','armR',[.37,.77,.045],q=>{
                    part(q,'cylinder',[.028,.028,.60,6],'wood',{y:.20});
                    part(q,'box',[.14,.152,.27],'wood',{y:.45});
                    for(const z of [-.123,.123]) part(q,'box',[.15,.16,.04],'iron',{y:.45,z});
                    band(q,.36,.038,.045);
                },.70,-.24);
                part(p,'box',[.07,.95,.07],'wood',{y:1.08,z:-.21,rz:.6});
            } else if(tier===1) {
                shoulders(p,'leather');
                held(p,'club','armR',[.37,.77,.045],q=>club(q,o.age),.70,-.24);
            } else {
                shoulders(p);
                // Polished breastplate behind a team-colour tabard.
                oval(p,'iron',0,1.15,0,.27,.19,.235);
                part(p,'frustum',[.30,.04,.25,.04,.53],'cloth',{y:.67,z:.22,team:true});
                badge(p,o.badge,1.12,0,.08,.61,.58);
                cape(p);
                // Convex shield: rim, painted face and raised boss follow the left arm.
                const shieldX=-.43, shieldY=.99;
                if(o.civ==='roman') {
                    // The scutum (b1070): a tall curved rectangle in the owner's colour,
                    // gold-edged, a gold boss, and the gold wings above and below it.
                    const L={bone:'armL'};
                    part(p,'box',[.30,.92,.05],'gold',{x:shieldX,y:.93,z:.20,...L});                 // the edge
                    part(p,'box',[.26,.86,.05],'cloth',{x:shieldX,y:.93,z:.225,team:true,...L});     // the face
                    for(const side of [-1,1]) {   // the curve: side panels swept back
                        part(p,'box',[.13,.92,.05],'gold',{x:shieldX+side*.19,y:.93,z:.17,ry:side*.5,...L});
                        part(p,'box',[.11,.86,.05],'cloth',{x:shieldX+side*.185,y:.93,z:.19,ry:side*.5,team:true,...L});
                    }
                    oval(p,'gold',shieldX,.93,.27,.075,.075,.045,L);                                  // the boss
                    for(const dy of [-1,1]) for(const side of [-1,1])   // the wings
                        part(p,'box',[.025,.24,.02],'gold',{x:shieldX+side*.05,y:.93+dy*.22,z:.255,rz:side*dy*.55,...L});
                } else {
                    const round=o.unit==='hoplite'||o.unit==='phalanx'||o.civ==='viking';
                    const w=round?.334:.29, h=round?.334:.37;
                    oval(p,'iron',shieldX,shieldY,.19,w,h,.085,{bone:'armL'});
                    oval(p,'cloth',shieldX,shieldY,.23,w*.88,h*.88,.072,{bone:'armL',team:true});
                    oval(p,'iron',shieldX,shieldY,.29,.075,.075,.045,{bone:'armL'});
                    for(const [x,y] of [[-1,0],[1,0],[0,1],[0,-1]]) {
                        part(p,'cylinder',[.018,.024,.026,4],'gold',{bone:'armL',rx:HPI,
                            x:shieldX+w*x*.68,y:shieldY+h*y*.68,z:.28});
                        detail(p);
                    }
                }
                const name=o.unit==='berserker'?'axe':o.unit==='hoplite'||o.unit==='phalanx'?'spear':o.unit==='jaguar_warrior'?'club':'sword';
                const wide=name!=='spear';
                held(p,name,'armR',[.37,.77,.045],q=>sidearm(q,o),wide?.84:.42,wide?-.24:null);
                if(tier>=3) {
                    part(p,'cylinder',[.245,.25,.035,12],'gold',{y:1.28,sz:.80});
                    for(const side of [-1,1]) oval(p,'iron',side*.13,.38,.07,.105,.19,.09,{bone:side<0?'legL':'legR'});
                }
            }
            return p;
        },
        ranged: (o = {}) => {
            const tier = o.tier || 1;
            const p = [];
            humanoid(p, { ...o, sleeves: 'leather' });
            shoulders(p,'leather');
            if (tier >= 2) headgear(p, o.civ, 'military', 0, 1.47, 0);
            else if (o.civ) headgear(p, o.civ, 'civil', 0, 1.49, 0);
            else part(p, 'sphere', [1, 8, 6], 'leather', { y: 1.53, sx: 0.18, sy: 0.11, sz: 0.18 }); // generic cap
            const throwing=o.unit==='axe_thrower'||o.unit==='slinger';
            if (throwing) {
                if(o.unit==='axe_thrower') held(p,'axe','armR',[.37,.77,.045],q=>axe(q,'neolithic'),.52);
                else held(p,'sling','armR',[.37,.77,.045],q=>{
                    for(const side of [-1,1]) riderLimb(q,null,'leather',[0,0,0],[0,-.35,side*.075],.014,.014);
                    part(q,'sphere',[1,6,4],'leather',{y:-.35,sx:.054,sy:.049,sz:.096});
                });
            } else {
                const cross=tier===2 && o.unit!=='plumed_archer';
                // Keep the entire prop and its palm on a shared wrist pivot.
                const side=cross?'R':'L', grip=[cross?.37:-.37,.77,.045];
                const palm=p.find(piece=>piece.bone==='arm'+side && piece.tex==='skin' && piece.kind==='sphere');
                palm.bone='wrist'+side;
                if(cross) held(p,'crossbow',palm.bone,grip,q=>{
                    part(q,'box',[.08,.085,.65],'wood',{y:.045,z:.16});
                    part(q,'box',[.039,.021,.43],'iron',{y:.096,z:.24});
                    stave(q,false,true);
                },-.22);
                else held(p,'bow',palm.bone,grip,q=>stave(q,tier>=3||o.unit==='plumed_archer'),BOW_REST);
                part(p,'cylinder',[.082,.066,.46,6],'bark',{x:.10,y:1.12,z:-.28,rz:-.5});
                for(const j of [-1,0,1]){
                    part(p,'box',[.026,.22,.022],'wood',{x:.25+.042*j,y:1.39-.025*j*j,z:-.28,rz:-.5-j*.13});
                    detail(p);
                    part(p,'box',[.038,.082,.046],'cloth',{x:.282+.051*j,y:1.45-.025*j*j,z:-.28,rz:-.5-j*.13,team:true});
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
            headgear(p,o.civ,'priest',0,1.49,0);
            held(p,'staff','armR',[.37,.77,.045],q=>{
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
                    const suffix=side<0?'L':'R', shoulder=[side*.18,1.24,z];
                    const elbow=[side*.24,1.10,z+.06];
                    const hand=side<0?[-.20,1.10,z+.27]:[.22,1.07,z+.14];
                    riderLimb(p,'upperArm'+suffix,'leather',shoulder,elbow,.070,.064);
                    oval(p,'leather',...elbow,.066,.067,.066);
                    riderLimb(p,'forearm'+suffix,'skin',elbow,hand,.061,.052);
                    oval(p,'skin',...hand,.065,.075,.067);
                }
                held(p,'chariot-spear',null,[.22,1.07,z+.14],q=>pole(q,1.35));
                return p;
            }
            const tier = o.tier || 2;
            const p = [];
            horse(p, tier, o.coat || 0);
            // A seated pelvis meets the saddle. Thighs wrap outward and forward
            // to the knees; calves hang outside the horse, with boots facing +Z.
            const torso=p.length;
            part(p, 'cylinder', [0.19, 0.22, 0.46, 12], 'cloth', { y: 1.47, team: true });
            badge(p, o.badge, 1.52, 0, 0.07, 0.48, 0.45); // rider chest — torso r≈0.18 here
            for(let i=torso;i<p.length;i++) p[i].bone='rider';
            for(const side of [-1,1]) {
                const suffix=side<0?'L':'R',hip=[side*.14,1.32,-.08];
                const knee=[side*.37,1.10,.22],ankle=[side*.38,.81,.14];
                riderLimb(p,'thigh'+suffix,'leather',hip,knee,.105,.095);
                oval(p,'leather',...knee,.10,.10,.10);
                riderLimb(p,'calf'+suffix,'leather',knee,ankle,.085,.072);
                part(p,'shoe',[.20,.15,.32],'leather',{x:side*.38,y:.725,z:.22});
                if(tier>=3) oval(p,'iron',side*.37,1.11,.285,.080,.090,.040);
            }
            const upper=p.length;
            face(p,0,1.85,0,.8,o);
            if(tier>=2) {
                oval(p,'iron',0,1.59,0,.20,.12,.18);
                cape(p,1.68,-.16,.7);
            }
            headgear(p, o.civ, tier === 1 ? 'civil' : 'military', 0, 1.88, 0, 0.8);
            for(let i=upper;i<p.length;i++) p[i].bone='rider';
            for(const side of [-1,1]) {
                const suffix=side<0?'L':'R',bone=side<0?'rider':'armR';
                const shoulder=[side*.25,1.66,0],elbow=[side*.34,1.46,.06];
                const hand=side<0?[-.29,1.40,.25]:[.35,1.31,.14];
                riderLimb(p,'upperArm'+suffix,'leather',shoulder,elbow,.092,.083,bone);
                oval(p,'leather',...elbow,.085,.085,.085,{bone});
                riderLimb(p,'forearm'+suffix,tier>=3?'leather':'skin',elbow,hand,.078,.068,bone);
                oval(p,'skin',...hand,.082,.090,.085,{bone});
                oval(p,tier>=2?'iron':'leather',...shoulder,.125*PAD,.10*PAD,.15*PAD,{bone});
            }
            held(p,tier===1?'javelin':tier===2?'spear':'lance','armR',[.35,1.31,.14],q=>{
                pole(q,tier===1?1.1:tier===2?1.3:1.45,tier>=3);
            });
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
        slinger: 1, hoplite: 2, phalanx: 3, samurai: 3, archer_ship: 1,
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
    EngineUnits.parrotPose = (lift, t, phase = 0) => {
        const m3 = M(), smooth = v => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
        const k = smooth(lift);
        // Wings stay fully open & flapping down into the final ~0.34 landing approach,
        // while the body flares gently upright (0.55 -> 0) before the wings fold at touchdown.
        const wingK = smooth(lift / 0.34), pitchK = smooth(lift / 0.55);
        const [sx, sy, sz] = EngineUnits.PARROT_SEAT, [fx, fy, fz] = EngineUnits.PARROT_FLIGHT;
        const u = t * 11.2 + phase;
        const beat = Math.sin(u) + 0.22 * Math.sin(2 * u);
        const tipLag = Math.sin(u - 0.55) + 0.20 * Math.sin(2 * (u - 0.55));
        const bob = (-Math.cos(u) * 0.075 * wingK + Math.sin(t * 2.1 + phase) * 0.08 * k);
        const bank = Math.sin(t * 1.4 + phase) * 0.08 * k;
        const grow = 1 + 0.275 * k;
        const cx = sx + (fx - sx) * k, cy = sy + (fy - sy) * k + bob, cz = sz + (fz - sz) * k;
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
        const parts=b ? b(o) : [];
        // The metal of its age (build 1213, asp67): a unit of the ages before iron wears
        // and carries bronze wherever its model says metal, a unit of the Iron Age iron.
        // The shapes are the same; the colour of the metal tells the two apart from any
        // height. Left out, the metal is iron, as it always was.
        if (o.metal === 'bronze') for (const p of parts) if (p.tex === 'iron' && p.attachment !== 'club') p.tex = 'bronze';
        if (type === 'infantry' && (o.unit === 'scout' || o.unit === 'spotter')) parrot(parts);   // 'spotter' until b1077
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
    // The badge printed into the fabric: its picture is projected onto both sides of the
    // actual torso surface. No overlay, depth offset, floating cap or additional
    // transparency pass.
    const paintBadge = (mesh,list) => {
        let offset=0;
        for(const part of list){
            const {y,width}=part.badgePaint;
            const count=(part.mesh || window.EngineMesh[part.kind](...part.args)).positions.length/3;
            for(let i=offset;i<offset+count;i++){
                mesh.uvs[i*2]=.5+mesh.positions[i*3]/width;
                mesh.uvs[i*2+1]=.5+(y-mesh.positions[i*3+1])/width;
            }
            offset+=count;
        }
    };

    // The same batches with the bones in the vertices (overhaul step A4). A unit was a
    // draw per material AND bone, sixteen to twenty of them and up to thirty-six on
    // horseback, so that an arm could swing; here every vertex carries the number of the
    // bone it hangs on, the shader moves it, and a unit is a draw per material: nine or
    // ten. Bone 0 is "none"; the names of the others come back in order. \`caster\` is
    // every solid part in one mesh, for the shadow pass, which has no materials.
    EngineUnits.MAX_BONES = 16;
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
                    bones.fill(boneOf(p.bone),offset,offset+n);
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
        if(names.length>EngineUnits.MAX_BONES) throw new Error('A unit model has '+names.length+' bones; the shader holds '+EngineUnits.MAX_BONES);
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

    // Per-type render metadata: health-bar height above the ground.
    EngineUnits.META = {
        worker: { barY: 2.15 }, infantry: { barY: 2.15 }, ranged: { barY: 2.15 },
        priest: { barY: 2.15 }, cavalry: { barY: 2.45 }
    };

    // Distance in world units. At the line cavalry's speed of 6 this gives
    // 2.5 cycles a second. Each diagonal pair has one support interval.
    const CYCLE = 2.4, CONTACT = .28;
    EngineUnits.TROT = Object.freeze({ cycle: CYCLE, contact: CONTACT });
    const horseLegs = [
        { id:'FL', pair:0, root:.44, kneeY:.461, kneeZ:.483, ankle:.496, bend:.212 },
        { id:'BR', pair:0, root:-.44, kneeY:.443, kneeZ:-.6095, ankle:-.524, bend:-.113 },
        { id:'FR', pair:1, root:.44, kneeY:.461, kneeZ:.483, ankle:.496, bend:.212 },
        { id:'BL', pair:1, root:-.44, kneeY:.443, kneeZ:-.6095, ankle:-.524, bend:-.113 }
    ];
    // Each six-sided leg is a continuous strip. The ring below the joint
    // follows the shin, and the final ring moves with the planted hoof.
    const footName = pair => pair ? 'footB' : 'footA';
    function bindLeg(p, label) {
        const match = /^(foreleg|hindleg|hoofF|hoofB)(L|R)$/.exec(label);
        if (!match) return;
        const id = (match[1]==='foreleg'||match[1]==='hoofF' ? 'F' : 'B') + match[2];
        const leg = horseLegs.find(l => l.id===id);
        const foot = footName(leg.pair);
        if (label.startsWith('hoof')) { p.bone=foot; return; }
        const points=window.EngineMesh.horsePart(p.args[0]).positions;
        p.vertexBones=[];
        for (let i=1;i<points.length;i+=3) {
            const y=points[i];
            p.vertexBones.push(y < .11 ? foot : y < leg.kneeY-.001 ? 'shin'+id : p.bone);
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

    // A shorter vertical throw at high playback rates keeps the seat
    // quiet. The leg solver still plants every hoof at its original phase.
    const trotLift = (beat,weight,fast) => weight*(.006-(.024-.016*fast)*Math.cos(beat-2*Math.PI*CONTACT));
    function trot(m3, mats, cycles, cart, weight, fast) {
        const phase=cycles-Math.floor(cycles);
        const bob=cart ? 0 : trotLift(phase*4*Math.PI,weight,fast);
        for (let pair=0;pair<2;pair++) {
            const p=(phase+pair*.5)%1;
            let dz, lift=0, flex=0;
            if (p<=CONTACT) {
                // In support the hoof travels backwards at exactly ground speed.
                dz=CYCLE*(CONTACT*.5-p);
            } else {
                const f=(p-CONTACT)/(1-CONTACT);
                const smooth=f*f*(3-2*f);
                // Match ground velocity at both ends without an abrupt reversal.
                dz=CYCLE*(CONTACT*(smooth-.5)-(1-CONTACT)*f*(1-f)*(1-2*f)**5);
                const arc=Math.sin(Math.PI*f);
                lift=.176*arc*arc;
                flex=arc*arc*(1.22-.44*f);
            }
            dz*=weight;
            flex*=weight;
            const dy=lift*weight-bob;
            mats[footName(pair)]=m3.translation(0,dy,dz);
            for (let j=pair*2;j<pair*2+2;j++) {
                const leg=horseLegs[j], hip=HORSE_HIP_Y, ankleY=.082;
                const endY=ankleY+dy, endZ=leg.ankle+dz;
                const t=(hip-leg.kneeY)/(hip-ankleY);
                const bend=leg.kneeZ-leg.root-(leg.ankle-leg.root)*t+leg.bend*flex;
                const slope=(endZ-leg.root)/(hip-endY);
                const offset=bend/Math.sqrt(1+slope*slope);
                const ky=hip+(endY-hip)*t+offset*slope;
                const kz=leg.root+(endZ-leg.root)*t+offset;
                mats['leg'+leg.id]=segmentPose(m3,hip,leg.root,leg.kneeY,leg.kneeZ,
                    hip,leg.root,ky,kz);
                mats['shin'+leg.id]=segmentPose(m3,leg.kneeY,leg.kneeZ,ankleY,leg.ankle,
                    ky,kz,endY,endZ);
            }
        }
        return bob;
    }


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
    // The arm angle through one melee cycle: recover from the last blow, wind up slowly,
    // strike fast.
    EngineUnits.swingAngle = (p) => {
        p = ((p % 1) + 1) % 1;
        if (p < 0.12) return 0.2 + (-0.35 - 0.2) * (p / 0.12);
        if (p < 0.82) { const k = (p - 0.12) / 0.7; return -0.35 - 1.1 * k * k; }
        return -1.45 + (0.2 + 1.45) * ((p - 0.82) / 0.18);
    };
    // opts.m3: the matrix makers to use. The renderer passes its frame's scratch row
    // (M3D.scratch), since it copies a pose into the unit's bones at once; anyone who
    // keeps a pose leaves it out and gets matrices of its own.
    EngineUnits.pose = (type, anim, t, phase = 0, opts = {}) => {
        const m3 = opts.m3 || M();
        const P = PIVOTS[type] || {};
        const mats = {};
        let bob = 0;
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
            const cycles=gait(2*Math.PI/CYCLE,5*Math.PI)/(2*Math.PI);
            const step=2*Math.PI*cycles, beat=2*step;
            const fast=Math.max(0,Math.min(1,((opts.ride?.speed || 0)-6)/6));
            if (opts.far) {
                // At map scale the merged silhouette has no animated vertices.
                return {mats,bob:cart?0:trotLift(beat,w,fast)};
            }
            if (cart) {
                const distance=opts.stride ?? t*6;
                mats.wheels=m3.rotateAround(m3.rotationX(distance/WHEEL_RADIUS),0,WHEEL_RADIUS,AXLE_Z);
            }
            if (w>0) bob=trot(m3,mats,cycles,cart,w,fast);
            const turn=opts.ride?.turn || 0;
            const idle=walk || opts.still ? 0 : t*.9+phase;
            const bow=anim==='idle' ? Math.max(0,Math.sin(idle))*.04*(1-w) : 0;
            const nod=.024*Math.sin(beat+.4)*w+bow;
            swing('head', m3.rotationX(nod));
            if (turn) mats.head=m3.multiply(m3.rotateAround(m3.rotationY(turn*.10),0,.98,.50),mats.head);
            if (!opts.still) {
                // Flex just the free edge. A solid strip rotating away from
                // the coat would leave daylight between mane and crest.
                const flutter=.034*w*Math.sin(beat-.55)+.008*(1-w)*Math.sin(idle*2);
                mats.mane=m3.multiply(mats.head,m3.translation(flutter,0,-.02*w));
            } else mats.mane=mats.head;
            if (!cart && !opts.still) {
                // Torso pivots at the seat. The legs and saddle stay with the
                // horse, and the right shoulder inherits the body lean.
                // Follow one full stride through the hips, absorbing the
                // second impact instead of throwing the head forward twice.
                const pitch=w*(.105+(.032-.019*fast)*Math.sin(step-.58));
                const roll=(.032-.019*fast)*w*Math.sin(step-.15)-.18*turn;
                mats.rider=m3.rotateAround(m3.multiply(m3.rotationZ(roll),m3.rotationX(pitch)),0,1.28,-.04);
                mats.armR=mats.rider;
            }
            if (!opts.still) {
                // The dock lifts with speed. The lower switch follows with a
                // phase lag, and swings outwards through a bend.
                const swish=(1-w)*.16*Math.sin(idle*3)*Math.max(0,Math.sin(idle));
                const sweep=w*.145*Math.sin(step-.8)-.22*turn+swish;
                const lift=w*(.21+.068*Math.sin(beat-1.08));
                mats.tail=m3.rotateAround(m3.multiply(m3.rotationZ(sweep),m3.rotationX(lift)),0,1.244,-.73);
                const tip=w*.18*Math.sin(step-1.72)+swish*.65;
                const trail=w*(.08+.11*Math.sin(beat-2.1));
                mats.tailTip=m3.multiply(mats.tail,m3.rotateAround(m3.multiply(m3.rotationZ(tip),m3.rotationX(trail)),0,.745,-.93));
            }
            if (anim === 'attack') {
                const thrust = strike != null ? (strike < 0.8 ? strike / 0.8 * 0.2 : 0.2 + (strike - 0.8) / 0.2 * 0.6)
                    : Math.max(0, Math.sin(t * 7.5 + phase)) * 0.5;
                swing('armR', m3.rotationX(-0.3 - thrust));
                if (mats.rider) mats.armR=m3.multiply(mats.rider,mats.armR);
            }
        } else if (anim === 'walk' || (anim==='idle' && opts.stepWeight>.005)) {
            const w=opts.stepWeight ?? 1;
            const beat=gait(2.2,6.5);
            const s = Math.sin(beat)*w;
            swing('legL', m3.rotationX(s * 0.55)); swing('legR', m3.rotationX(-s * 0.55));
            // Hands trail the feet slightly. Keep the standing arm sway
            // continuous as a worker comes to rest.
            const arm=Math.sin(beat-.18)*.35*w - Math.sin(t*1.6+phase)*.06*(1-w);
            swing('armL', m3.rotationX(-arm)); swing('armR', m3.rotationX(arm));
            // Ground the lower sole throughout the stride instead of lifting both feet.
            const angle=Math.abs(s*.55);
            const soleY=.68+(-.02-.68)*Math.cos(angle)-(.055+.19*.8)*Math.sin(angle);
            bob=-.02-soleY;
        } else if (anim === 'harvest') {
            // overhead chop, weapon rides the same bone
            const s = Math.sin(t * 5.5 + phase);
            swing('armR', m3.rotationX(-0.55 - s * 0.75));
            swing('armL', m3.rotationX(-0.1 - s * 0.15));
        } else if (anim === 'attack') {
            // the slash lands with the damage: slow wind-up, fast down-stroke, recovery
            if (strike != null) {
                swing('armR', m3.rotationX(EngineUnits.swingAngle(strike)));
                swing('armL', m3.rotationX(-0.25));   // the guard hand stays up
            } else {
                const s = Math.sin(t * 7.5 + phase);
                swing('armR', m3.rotationX(-0.35 - Math.max(0, s) * 1.05));
                swing('armL', m3.rotationX(Math.min(0, s) * 0.2));
            }
        } else if (anim === 'shoot') {
            // bow arm (left) held out at the target; the right draws back through the
            // cycle and snaps forward on release, which is when the arrow flies
            const p = strike != null ? strike : ((t * 0.9 + phase) % 1);
            const turn=opts.crossbow ? -.56 : .69;
            const draw=p<.1?1-p*10:(p-.1)/.9;
            const reach=-1.38;
            const elbow=-1.37-.185*draw;
            const arm=(side,yaw,pitch)=>swing(side,m3.multiply(m3.rotationY(yaw),m3.rotationX(pitch)));
            // Undo the shoulder's turn at the palm. Only the wrist that
            // carries the prop needs a separate transform during this pose.
            const wrist=(side,x,pitch,rest)=>{
                const correction=m3.multiply(m3.rotationX(-pitch),
                    m3.multiply(m3.rotationY(-turn),m3.rotationX(-rest)));
                return m3.multiply(mats[side],m3.rotateAround(correction,x,.77,.045));
            };
            if(opts.crossbow) {
                arm('armL',.86,reach);
                arm('armR',turn,elbow);
                mats.wristR=wrist('armR',.37,elbow,-.22);
            } else {
                arm('armL',turn,reach);
                arm('armR',-1.11-.13*draw,elbow);
                mats.wristL=wrist('armL',-.37,reach,BOW_REST);
            }
        } else if (anim === 'channel') {
            // a priest's heal: both hands raised toward the patient, a slow sway
            const s = Math.sin(t * 2 + phase);
            swing('armL', m3.rotationX(-1.05 + s * 0.08));
            swing('armR', m3.rotationX(-1.05 - s * 0.08));
        } else { // idle: barely-there arm sway
            const s = Math.sin(t * 1.6 + phase);
            swing('armL', m3.rotationX(s * 0.06));
            swing('armR', m3.rotationX(-s * 0.06));
        }
        if(type==='ranged' && anim!=='shoot') {
            mats.wristL=mats.armL;
            mats.wristR=mats.armR;
        }
        return { mats, bob };
    };

    EngineUnits.TYPES = Object.keys(builders);

    window.EngineUnits = EngineUnits;
})();
