# The Persians: purple wool with gilt rosettes and diamonds, felt caps and fluted crowns, scales, black curls.
# Read by bake.py, whose tools it uses. Places are in the card's own pixels: x from the middle of the view, y from the ground.
def purple(c): h,s,v=hsv(c); return step(-np.abs(h+32),-26,-18)*step(s,.16,.26)
SEATS=purple
PURPLE=patch('p.warrior:B',-72,-32,88,142); _felt=patch('p.worker:B',-34,34,254,300); FELT=lambda l,t:_felt(l,t)*.6+np.array([.40,.25,.36])*.4; DIAMOND=strip('p.worker:B',-70,48,47,76); ZIGZAG=strip('p.militia:B',-66,66,40,60); ROSES=strip('p.priest:B',-2,31,20,60); CREAMP=patch('p.priest:B',-60,60,64,94); SCALE=patch('p.heavy_cavalry:L',-56,-6,76,118); LEATHERP=patch('p.engineer:F',-20,20,60,96); IRON=patch('p.cavalry:B',-17,-4,222,244)
def scales(k,bright=1.): return lambda l,y:np.clip(SCALE(l*k,y*k)*bright,0,1)
def ribbed(cloth,n,dark=.45,wide=.16): return lambda pos,g,q,p:cloth(q*400,p*84)*(1-dark*step(-np.abs(np.mod(q*n,1)-.5),-wide,-.02))[...,None]*(.9+.18*np.sin(np.mod(q*n+.5,1)*np.pi))[...,None]
def cone(pos,g,q,p): f=np.mod(q*14,1); return np.where((np.abs(f-.5)<.17)[...,None],gilt((f-.33)/.34,p*90),FELT(q*400,p*84)*(1-.4*step(-np.abs(np.abs(f-.5)-.18),-.05,0))[...,None])
def iron(pos,g,q,p): f=np.mod(q*8,1); return np.where((np.abs(f-.5)<.09)[...,None],gilt((f-.41)/.18,p*90),IRON(q*400,p*84)*(1.15-.55*step(-np.abs(np.abs(f-.5)-.10),-.06,0))[...,None])
def flutes(n,gold=True):
    def f_(pos,g,q,p): f=np.mod(q*n,1); r=gilt(f,p*84) if gold else CREAMP(q*400,p*84)*(.58+.52*np.sin(np.pi*f)**.7)[...,None]; return r*(1-.35*step(p,.80,1.))[...,None]
    return f_
def lid(n,gold=True):
    def f_(pos,g,q,p): x,y=q*2-1,p*2-1; r=np.hypot(x,y); a=np.arctan2(y,x)/2/np.pi+.5; f=np.mod(a*n,1); ring=gilt(f,r*60) if gold else CREAMP(a*300,r*60)*(.62+.45*np.sin(np.pi*f))[...,None]; return mixof(step(-r,-.76,-.70),ring,PURPLE(x*40,y*40)*.55)
    return f_
def scarfp(paint,t0,t1):
    def f_(pos,g,q,p): l=q*430; c=PURPLE(l,p*62); t=(p-t0)/(t1-t0); c=np.where(((t>0)&(t<1))[...,None],paint(l,t),c); return c,purple(c)
    return f_
def robe_p(pos,g,q,p):                                            # cream, with a broad panel down the front and roses round the foot
    x,y=pos[...,0],pos[...,1]; l=rounds(pos,76); Y=ip(y,[26,168],[18,178]); c=CREAMP(l,y)*(1-.16*np.sin(l/9)**6)[...,None]; t=(60-Y)/40; c=np.where((t>0)[...,None],ROSES(l,t),c); fr=take('p.priest:F',np.clip(x,-49,49),np.minimum(Y,146)); return mixof(step(-np.abs(x),-49.5,-47.5)*(pos[...,2]>0),c,fr)
def hemapron_p(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; back=hemin('p.engineer:B',-40,74,42,84)(pos,g,q,p); return mixof(step(-np.abs(x),-58,-56)*(pos[...,2]>0),back,take('p.engineer:F',x*1.05,ip(y,[43.5,80],[42,98])))
def hemscales(pos,g,q,p): y=pos[...,1]; c=scales(.62)(rounds(pos,70),y); return np.where((y<49)[...,None],gilt((y-43)/6,rounds(pos,70)),c)
BR=lambda paint,k:(lambda pos,g,q,p:np.clip(paint(pos,g,q,p)*k,0,1))
OWN2.update({**BEARDED,'cap.felt':lambda pos,g,q,p:FELT(q*400,p*84),'cap.ribbed':ribbed(FELT,14),'cone.stripe':cone,'dome.iron':iron,'polos.gold':flutes(26),'polos.cream':flutes(24,False),'lid.gold':lid(26),'lid.cream':lid(24,False),
 'band.rosette':bandround(strip('p.crossbowman:B',0,24.5,229,262),490),'band.diamond':bandround(strip('p.archer:B',0,23.5,211,243),470),'band.griffin':bandround(strip('p.elite_archer:B',-40,40,243,277),480),'band.palmette':bandround(strip('p.priest:B',-36,36,237,268),432),
 'cheek.persian':cheekof('p.elite_archer',[209,214,222,232,245,259],[-12,-13,-13,-9,-2,0],[4,20,34,37,38,39]),'guard.scale':lambda pos,g,q,p:np.where((p>.88)[...,None],gilt((p-.88)/.12,q*190),scales(.62)(q*190,p*52)),
 'hair.black':hairof('p.priest:B',70,180,236,1.),'curl.black':lock('p.priest:B',4,190,13),'mop.black':mopof('p.worker:B',168,44,70,isdark,1.),'beard.black':beardof('p.priest:F',46,190,150,14),
 'tunic.persian':allround(PURPLE),'tunic.sling':strapped(allround(PURPLE),paint=LEATHERP),'vest.persian':BR(frontof('p.militia:B',0,46,104,160),1.12),'vest.lamellar':BR(frontof('p.crossbowman:B',-4,37,112,160,side=-1),1.12),'scale.bronze':BR(frontof('p.warrior:F',-2,36,106,150),1.1),'scale.persian':BR(frontof('p.champion:F',-2,46,126,163),1.2),
 'apron.persian':onfront(allround(PURPLE),'p.engineer:F',0,.98,(91,150),(121,166),53,(80,152)),'robe.persian':robe_p,
 'hem.diamond':hemin('p.worker:B',-70,48,43,82),'hem.flaps':hemin('p.militia:B',-66,66,39,88),'hem.lamellar':hemin('p.crossbowman:B',-70,-4,38,84),'hem.champion':hemin('p.champion:F',-66,-8,41,100),'hem.lames':hemin('p.elite_archer:F',-46,40,43,100),'hem.scales':hemscales,'hem.apron.persian':hemapron_p,
 'arm.persian':sleeveof(PURPLE,DIAMOND),'arm.scales':limb(bareskin,[(-.02,.40,lambda l,t:scales(.62)(l,t*42),0.),(.40,.47,lambda l,t:gilt(t,l),0.)]),'arm.magus':widesleeve(CREAMP,ROSES),
 'scarf.diamond':scarfp(DIAMOND,.52,.90),'scarf.palmette':scarfp(ROSES,.40,.92),'lotus':lambda pos,g,q,p:offpaper(take('p.priest:L',-78+(pos[...,0]+91)*.88,ip(pos[...,1],[236,304],[246,302])),7),
 'saddle.diamond':saddleof('p.scout_cavalry',[42,86],[62,78],[78,122]),'saddle.rosette':saddleof('p.cavalry',[42,84],[62,76],[76,112]),'saddle.barded':saddleof('p.heavy_cavalry',[40,92],[62,78],[78,118]),
 'bardneck':lambda pos,g,q,p:scales(.75)(q*130,p*104),'bardbreast':lambda pos,g,q,p:np.where((np.minimum(p,1-p)<.09)[...,None],gilt(np.minimum(p,1-p)/.09,q*130),scales(.75)(q*130,p*60))})
CAPE_ROSE=('p.warrior:B',2,122,27,27); LION=('p.champion:B',5,118,52,40); GRIFFIN=('p.elite_archer:B',60,98,32,41)
CAPES.update({'cape.diamond':capewith(PURPLE,(strip('p.warrior:B',-88,88,47,82),27)),'cape.griffin':capewith(PURPLE,(strip('p.champion:B',-85,85,44,80),23),marks=((*LION,0,44,.52,False),('p.champion:B',72,112,17,21,50,74,.7,False),('p.champion:B',72,112,17,21,-50,74,.7,False))),
 'cape.fringe':capewith(PURPLE,(strip('p.elite_archer:B',-85,85,30,59),22),marks=((*GRIFFIN,46,60,.60,False),(*GRIFFIN,-46,60,.60,True),('p.elite_archer:B',15,94,17,17,0,38,.62,False))),'cape.rosette':capewith(PURPLE,(strip('p.cavalry:B',0,22.5,127,161),34))})
AFTER['round.rosette']=roundboss(.41,True)
