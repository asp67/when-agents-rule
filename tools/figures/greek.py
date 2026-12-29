# The Greeks: cream cloth with blue borders, bronze, crests from brow to nape. Read by bake.py, whose tools it uses.
# Places are in the card's own pixels: x from the middle of the view, y from the ground.
MEANDER=strip('g.worker:B',-64,22,41,63); CREAMY=patch('g.worker:B',-40,40,118,150); NAVY=patch('g.warrior:B',-40,40,105,150); GILTMEANDER=strip('g.hoplite:F',-62,4,60,79); BRONZE=patch('g.crossbowman:B',-34,-12,222,250); LEATHER=patch('g.militia:B',-42,42,108,150)
def brighter(paint,k): return lambda pos,g,q,p:np.clip(paint(pos,g,q,p)*k,0,1)
def creamy(pos,g,q,p): return CREAMY(np.arctan2(pos[...,0],pos[...,2])*62,pos[...,1])
def cuffband(l,t): return take('g.warrior:R',-10+36*fold(l/36),122.5-19*t)
meander_sleeve=sleeveof(CREAMY,MEANDER)
def leatherband(l,t): return HIDE(l,t*24)*.92
def hoplite_sleeve(l,t): return np.where((t<.45)[...,None],NAVY(l,t*40),GILTMEANDER(l,(t-.45)/.55))
def plainsleeve(pos,g,q,p):
    w0,w1=g['hem']; l=q*165; c=CREAMY(l,p*90); c=np.where((p>w1-.10)[...,None],NAVY(l,p*60),c); on=p<w1-.035; return np.where(on[...,None],c,bareskin(pos,g,q,p)),cool(c)*on
WHITEHELM=domeof('g.warrior:B',2,253,55,59)
def attic(pos,g,q,p):                                             # the raised brow: a gable of gilt ribs in front, a low rim behind
    return ringof('g.champion',([0,20,35,50,62],[238,247,243,236,228],[288,277,268,256,246]),(12,58,[-30,-10,0,20,28,40,62],[238,240,238,226,222,214,203],[274,262,254,238,233,226,214]),side=1,front=48)(pos,g,q,p)
def apron_g(pos,g,q,p):
    a,f,s=turn_(pos); y=pos[...,1]; l=a*62; fr=take('g.engineer:F',s*62*np.sin(np.radians(np.minimum(f,60)))*.76,ip(y,[91,150],[99,141])); return mixof(step(f,58,63),fr,np.where((np.abs(f-132-(y-125)*.55)<9)[...,None],HIDE(l,y)*.85,CREAMY(l,y))),np.zeros_like(p)
def hemapron_g(pos,g,q,p):
    f,s,x=way(pos); y=pos[...,1]; c=hemin('g.worker:B',-66,24,42,82)(pos,g,q,p); lea=BROWN(s*f*1.22,y)*1.05; m=(f<60)*step(y,51,52.5); return mixof(m,c,lea*(1-.40*step(-np.abs(f-59),-2.5,-.5)-.25*step(-y,-55,-52))[...,None])
def robe_g(pos,g,q,p):                                            # the cloak across his chest and round his back
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); X=x*.86; X=np.where(X<-44,-44-(X+44)*step(-y,-78,-66)*-1,X); fr=take('g.priest:F',X,np.where(np.abs(x+4)<34,np.minimum(y,124),np.minimum(y,134))); bk=take('g.priest:B',np.where(x<0,-x*.92,-x*1.08),np.minimum(y,138)); return offpaper(mixof(step(f,84,96),fr,bk),9)
def bowlaurel(pos,g,q,p): return domeof('g.champion:L',13,236,52,50,side=True,lim=.86)(pos,g,q,p)
def eyelash(pos,g,q,p): return onpole('g.priest:F',-85,1.2,[241,307],[190,247])(pos,g,q,p)
AUBURN=[.60,.27,.10]
OWN2.update({**BEARDED,'mop.brown':mopof('g.worker:B',236,66,58,isbrown),'mop.white':mopof('g.priest:B',218,34,52,iswhite,.95,10),'mop.auburn':tinted(mopof('g.worker:B',236,66,58,isbrown),AUBURN),
 'hair.brown':hairof('g.worker:B',74,168,212,ok=isbrown),'hair.auburn':hairof('g.militia:B',80,170,203),'hair.umber':hairof('g.champion:B',62,177,199),'hair.black':hairof('g.hoplite:B',64,190,221,x0=-10),'hair.white':hairof('g.priest:B',60,146,196,.95),
 'curl.brown':lock('g.worker:L',5,238,17),'curl.auburn':lock('g.militia:L',14,214,13),'curl.white':lock('g.priest:L',34,184,14),
 'beard.brown':beardof('g.worker:F',46,178,150,22,x0=-2,lip=[(0,.26),(.08,.16),(.16,0),(.24,0),(.36,.17),(.48,.28),(.58,.31),(.70,.28),(.80,.14),(.88,.04),(.94,.14),(1,.24)]),'beard.auburn':beardof('g.archer:F',42,180,155,20,lip=[(0,.30),(.09,.30),(.18,.24),(.28,.18),(.40,.16),(.50,.04),(.60,.14),(.72,.18),(.82,.24),(.90,.27),(1,.28)]),'beard.umber':beardof('g.champion:F',32,186,160,14,x0=-2,lip=[(0,.40),(.05,.30),(.14,.04),(.24,.10),(.36,.10),(.44,0),(.62,0),(.70,.12),(.80,.26),(.88,.36),(.94,.32),(1,.10)]),'beard.black':beardof('g.hoplite:F',31,196,166,12,k=.95,lip=[(0,.34),(.04,.24),(.12,0),(.88,0),(.96,.18),(1,.26)]),'beard.white':beardof('g.priest:F',44,168,133.5,16,x0=2,lip=[(0,0),(.26,0),(.36,.14),(.50,.19),(.64,.14),(.74,0),(1,0)]),
 'band.meander':ringof('g.worker',([0,30,60],[265,261,243],[290,286,268]),(15,62,[-45,0,40,78],[264,243,218,198],[291,269,244,217]),side=-1,up=False),
 'band.rivets':ringof('g.warrior',([0,30,55],[275,271,258],[291,287,274]),(33,57,[-24,0,40,88],[276,267,248,227],[292,284,265,241]),side=1),
 'band.corinth':ringof('g.hoplite',([0,30,50],[256,253,241],[269,266,254]),(10,56,[-40,0,18,34,62],[256,250,242,236,218],[269,263,253,245,227])),'band.attic':attic,
 'cheek.greek':cheekof('g.hoplite',[187,198,206,214,222,235],[-26,-24,-22,-20,-8,0],[-8,4,14,16,17,19]),
 'bowl.bronze':WHITEHELM,'bowl.laurel':bowlaurel,'crest.long':crestof('g.crossbowman:L',0,226,53,86,-41,95),'crest.stripe':crestof('g.crossbowman:L',0,226,53,86,-41,95,core=lambda l,t:take('g.champion:L',26+12*fold(l/12),300+22*fold(t/22))),'crest.cream':crestof('g.phalanx:L',12,232,60,90,-33,86,0.),
 'cap.cream':capof('g.militia:B',198,212,32,296,74,side=-1),'cap.meander':capof('g.archer:B',200,222,28,295,62,side=1,brim=ringof('g.archer',([0,30,55],[252,247,232],[276,271,257]),(0,62,[-62,-30,0,30,62],[248,241,232,219,206],[276,268,257,243,225]),side=-1,up=False)),
 'cap.blue':capof('g.engineer:B',188,205,22,270,52,brim=lambda pos,g,q,p:NAVY(q*300,p*16+20)*(1-.5*step(np.abs(p-.5),.36,.5))[...,None]),'cap.engineer':capof('g.engineer:B',188,205,22,270,52,brim=ringof('g.engineer',([0,30,45],[235,231,218],[256,252,241]),(25,50,[-22,0,30,72],[240,231,215,191],[259,250,235,209]),up=False)),
 'tunic.meander':collared(creamy,137,25,7.5,lambda l,t:MEANDER(l,t)),'tunic.plain':creamy,'tunic.strap':strapped(creamy),'vest.greek':onfront(allround(LEATHER),'g.militia:F',0,.92,(91,142),(103,139),27,(80,144)),'vest.leather':strapped(allround(LEATHER)),
 'plate.muscle':brighter(frontof('g.champion:F',-2,40,113,156,side=-1),1.28),'plate.scales':brighter(frontof('g.phalanx:F',2,44,111,147,side=-1),1.28),'apron.greek':apron_g,
 'belt.blue':frontof('g.militia:B',0,60,73,89,(75.5,91)),'belt.gold':frontof('g.champion:F',-10,38,91,107,(75.5,91),-1),'belt.plates':frontof('g.phalanx:F',-3,52,87,109,(75.5,91),-1),
 'hem.meander':hemin('g.worker:B',-66,24,42,82),'hem.plain':creamy,'hem.hoplite':hemin('g.hoplite:F',-64,6,58,97),'hem.leather':hemin('g.crossbowman:B',-58,16,37,92),'hem.elite':hemin('g.elite_archer:F',-41,41,46,100),'hem.apron.greek':hemapron_g,
 'skirt.white':pleats('g.warrior:F',[-46,-20,4.5],24,51,90),'skirt.pteruges':pleats('g.champion:F',[-45,-23,3.5],23,51,93),
 'arm.meander':meander_sleeve,'arm.armband':limb(bareskin,[(.27,.47,cuffband,0.)]),'arm.hoplite':limb(bareskin,[(-.02,.42,hoplite_sleeve,None),(.54,.62,lambda l,t:gilt(t,l),0.)]),'arm.strap':limb(plainsleeve,[(.42,.62,leatherband,0.)]),'arm.leather':limb(bareskin,[(-.02,.50,leatherband,0.),(.50,.56,lambda l,t:gilt(t,l),0.)]),'arm.skin':bareskin,
 'robe.greek':robe_g,'leaf.olive':leaf([.44,.47,.17]),'owl':eyelash,'capital':onpole('g.priest:F',-86,1.2,[221,242],[166,189]),
 'saddle.meander':saddleof('g.scout_cavalry',[31,72],[79,101],[101,146])})
GH=strip('g.hoplite:F',-62,4,61,79)
def cape_gold(u,vv):                                              # the hoplite's hangs across; this is its cloth, and the border of his skirt
    b=(1-vv)*122; c=NAVY(u*190,vv*122+20*u); t=(26-b)/17; e=np.minimum(u,1-u)*165; m=((t>0)&(t<1))[...,None]; c=np.where(m,GH(u*165,t),c); c=np.where(((e<5)|(b<4))[...,None],gilt(np.clip(np.minimum(e/5,1),0,1),vv*122+u*165),c); return c,cool(c)
CAPES.update({'cape.meander':capeof('g.champion',150,40,78,.235,sag=11),'cape.hoplite':cape_gold,'cape.branches':capeof('g.elite_archer',172,34,53,.27,cx=1,half=1,sag=8)})
