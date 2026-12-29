# The Maya: cotton with stepped borders, red sashes, jade, long feathers, the pelt of the jaguar.
# Read by bake.py, whose tools it uses. Places are in the card's own pixels: x from the middle of the view, y from the ground.
CLEAR=('plume.','plug.','jag','snout','fang','pelt.hood','feathers','jade','plaque.')
SKIN=(.97,.86,.74)
def leafy(c): h,s,v=hsv(c); return step(-np.abs(h-148),-46,-30)*step(s,.22,.36)
SEATS=leafy
def med(m,k=3): return np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(k)),np.float32)/255
def turned(c):                                                    # red and green change places: what is widest on him shows whose he is
    h,s,v=hsv(c); r=med(step(-np.abs(h-4),-19,-13)*step(s,.50,.62)); g=leafy(c); return mixof(med(np.maximum(r,g)),c,np.stack([c[...,1]*1.3,c[...,0]*(1.05-.2*g),c.min(-1)*(1.05-.4*g)],-1)),r
AFTER={'round.temple':turned}
def rimof(view,xs,lo,hi):                                         # a border that is bent on the card: how high its lower and upper edge are at these x
    x0,x1=xs[0],xs[-1]
    def f_(l,t): x=x0+(x1-x0)*fold(l/(x1-x0)); a,b=ip(x,xs,lo),ip(x,xs,hi); return take(view,x,b-(b-a)*np.clip(t,0,1))
    return f_
def tile(view,cx,hw,y0,y1): return lambda pos,g,q,p:take(view,cx+(2*q-1)*hw,y1-(y1-y0)*p)          # a flat thing as it is on the card
def wrapped(view,xs,lo,hi):                                       # what lies round his shoulders, from the neck to its edge
    def f_(pos,g,q,p):
        l=(1-np.abs(q*2-1))*np.pi*85; w0,w=xs[0],xs[-1]; x=(w0+(w-w0)*fold(l/(w-w0)))*np.sign(q-.5+1e-6); t=np.clip(p/.86,0,1); a,b=ip(np.abs(x),np.abs(xs),lo),ip(np.abs(x),np.abs(xs),hi); c=offpaper(take(view,x,b-(b-a)*t))*(1-.45*step(p,.86,.95))[...,None]*(.80+.25*step(p,0,.25))[...,None]; return c,med(leafy(c))
    return f_
COTTON=patch('m.worker:B',-38,38,114,149); KNIT=patch('m.archer:B',20,44,114,142); QUILTM=patch('m.militia:B',-46,46,120,152); MAIZE=patch('m.warrior:B',-50,50,51,74); UMBER=patch('m.jaguar_warrior:F',-50,8,121,136); GREEN=patch('m.engineer:B',-34,34,262,291); PELT=patch('m.jaguar_warrior:B',-70,70,66,142); PLATES=patch('m.elite_archer:F',-40,40,107,135); RINDM=patch('m.crossbowman:B',30,56,108,122)
STEPS=rimof('m.worker:L',[12,30,55],[124.5,126,123],[140,148,143]); CUFFG=strip('m.elite_archer:F',-74,-48,107,125); CUFFL=rimof('m.plumed_archer:F',[56,70,84],[82,81,86],[96,97,100]); MASON=rimof('m.engineer:L',[-14,0,20,33],[117,120,118,112],[136,143,141,134]); SUNS=rimof('m.priest:L',[-2,20,40,54],[97,101,99,92],[124,128,126,118])
def LEATHERM(l,t): return HIDE(l,t*42)*np.array([.86,.74,.68])*(.72+.40*np.sin(np.pi*np.clip(t,0,1)))[...,None]
def quill(rgb):                                                   # one feather, its midrib and its barbs
    def f_(pos,g,q,p): c=take('m.priest:B',1.5+(2*q-1)*19,206+86*p); L=c.max(-1,keepdims=True); return (np.clip(L/.42,0,1.7)*np.array(rgb),0.) if rgb else (c*1.15,1.)
    return f_
def twofaced(front,back,k,fig,f_y,b_y,lim=58):                    # a garment both of whose sides the card shows
    def f_(pos,g,q,p): x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); X=np.clip(x*k,-lim,lim); c=offpaper(mixof(step(f,80,98),take(front,X,ip(y,fig,f_y)),take(back,-X,ip(y,fig,b_y)))); return c,med(leafy(c))
    return f_
def robe_m(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); Y=ip(y,[25,168],[32,172]); X=np.abs(x)
    fr=take('m.priest:F',np.where(X<41,x,np.sign(x)*np.clip(X,43,70)),np.where(X<41,np.where(Y>82,82-48*fold((Y-82)/48),Y),np.minimum(Y,132))); bk=take('m.priest:B',-x,np.minimum(Y,130)); c=offpaper(mixof(step(f,60,72),fr,bk),7); return c,med(leafy(c))
def poncho_hem(pos,g,q,p): l=rounds(pos,70); y=pos[...,1]; c=np.where((y<63)[...,None],take('m.scout:B',-60+120*fold(l/120+.5),ip(y,[43.5,63],[45,63])),COTTON(l,y)); return c
def apron_hem(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; back=hemin('m.engineer:B',-68,68,42,88)(pos,g,q,p); c=mixof(step(-np.abs(x),-58,-56)*(pos[...,2]>0),back,take('m.engineer:F',x*.98,ip(y,[43.5,80],[43,84]))); return c,med(leafy(c))
def plates_j(pos,g,q,p): l=q*13; f=l-np.floor(l); e=step(np.minimum(f,1-f),.02,.09); return take('m.jaguar_warrior:B',4+40*(f-.5),186-29*np.clip(p*1.15,0,1))*(.25+.85*e)[...,None]*np.array([1.1,1.18,1.06]),0.
def muzzle(pos,g,q,p): x,y=pos[...,0],pos[...,1]; return offpaper(take('m.jaguar_warrior:F',np.where(np.abs(x)<14,np.sign(x)*14,x)*1.22,ip(y,[262,306],[275,306])))
def ivory(pos,g,q,p): return np.array([.95,.86,.68])*(.72+.34*np.abs(np.sin(2*np.pi*q)))[...,None]
def weave_m(pos,g,q,p): return patch('m.militia:B',24,52,244,272)(q*400,p*84)
def turban(pos,g,q,p): c=GREEN(q*400,p*84+34*q); return c*(.80+.28*np.abs(np.sin(np.pi*(p*2.4+q*2))))[...,None],1.
def beam_m(pos,g,q,p): return take('m.engineer:B',-51+27*fold(p*6),150+58*((q*4)%1))
def rope_m(pos,g,q,p): return take('m.engineer:B',54+17*p,158+44*fold(q*4))
def mallet(pos,g,q,p): return take('m.engineer:L',-96+28*fold(p*2),47+30*((q*4)%1))
def glass(pos,g,q,p): m=mottle(q,p,5,23,7); return np.array([.15,.14,.17])*(.55+1.5*m**3+.35*np.abs(np.cos(2*np.pi*q)))[...,None]
def paddle_m(pos,g,q,p): return WOODY(q*46,p*96)*np.array([.70,.52,.44])
def beadsof(pos,g,q,p): return take('m.priest:F',42+9*(2*fold(q*10)-1),150+8*np.cos(2*np.pi*p))
def staff_m(pos,g,q,p): return take('m.priest:L',-84+7*np.sin(2*np.pi*q),16+92*fold(p*1.8))
def capes(f): return lambda u,vv:turned(offpaper(f(u,vv)[0],9))
def pelted(l,t): return PELT(l,t*60)
def plain(paint,m): return lambda l,t:paint(l,t)*m
OWN2.update({'hair.dark':hairof('m.scout:B',66,168,206,1.05),'curl.dark':lock('m.worker:L',82,184,12),'mop.dark':mopof('m.scout:B',168,36,62,isbrown,1.05),'cap.weave':weave_m,
 'band.step':bandround(rimof('m.worker:B',[-60,-40,0,40,60],[216,210,206.5,210,216],[255,246,241,246,255]),440),'band.reed':bandround(rimof('m.militia:B',[-60,-40,0,40,60],[211,204,200.5,204,211],[242,230,223,230,242]),440),'band.temple':bandround(rimof('m.warrior:B',[-54,-40,0,40,54],[208,204,201,204,208],[241,235,229,235,241]),440),
 'band.maize':bandround(rimof('m.scout:B',[-58,-40,0,40,58],[216,211,207.5,211,216],[246,240,235,240,246]),440),'band.field':bandround(rimof('m.archer:B',[22,40,58],[216,218,222],[252,255,262]),440),'band.gold':bandround(strip('m.elite_archer:B',28,60,227,249),440),'band.sun':bandround(rimof('m.plumed_archer:L',[-20,10,40],[237,223,202],[254,243,223]),440),
 'plume.green':quill(None),'plume.red':quill((.84,.24,.17)),'plume.gold':quill((.95,.64,.16)),'feather.red':quill((.84,.24,.17)),
 'tunic.maya':onfront(allround(COTTON),'m.worker:F',0,1.,(112,168),(111,151),36,(110,172)),'vest.maya':onfront(allround(QUILTM),'m.militia:F',0,1.,(95,166),(104,149),43,(92,170)),'quilt.gold':allround(MAIZE),'vest.umber':allround(plain(UMBER,1.1)),'tunic.poncho':twofaced('m.scout:F','m.scout:B',.95,[91,168],[107,151],[114,160]),
 'tunic.reed':strapped(collared(allround(KNIT),154,10,4,lambda l,t:take('m.archer:B',-40+20*fold(l/20),102-14*t))),'vest.hide':frontof('m.crossbowman:B',27,29,100,150,side=1),'plate.maya':allround(PLATES),'tunic.leaf':allround(GREEN),'apron.maya':onfront(allround(COTTON),'m.engineer:F',0,1.,(84,164),(92,164),50,(80,166)),'robe.maya':robe_m,
 'hem.step':hemin('m.worker:B',-66,66,41.5,82),'hem.quilt':hemin('m.warrior:B',-60,60,41,78),'hem.mask':hemin('m.champion:F',-63,-27,52,86),'hem.poncho':poncho_hem,'hem.jade':hemin('m.jaguar_warrior:F',-64,6,51,93),'hem.reed':hemin('m.archer:B',-58,58,45,84),'hem.hide':hemin('m.crossbowman:B',-66,66,42,78),'hem.fret':hemin('m.elite_archer:F',27,60,47,92),'hem.plumed':hemin('m.plumed_archer:B',-58,58,41,64),'hem.apron.maya':apron_hem,
 'sash.red':bandround(strip('m.worker:B',-54,54,84.5,103),430),'sash.green':bandround(lambda l,t:strip('m.worker:B',-54,54,84.5,103)(l,t)[...,[1,0,2]]*.75,430),'belt.hide':bandround(strip('m.crossbowman:B',28,64,84,104),430),'belt.plates':bandround(strip('m.elite_archer:F',-38,38,103,117),430),'belt.maya':bandround(strip('m.plumed_archer:F',-54,-28,82,101),430),'belt.apron':bandround(strip('m.engineer:F',-44,44,45,60),430),
 'flap.temple':tile('m.warrior:F',0,23,42,85),'flap.mask':tile('m.champion:F',0,21,31,69),'flap.sign':tile('m.archer:F',3,21,50,90),'flap.fret':tile('m.elite_archer:F',3,24,45,96),'flap.leaf':tile('m.plumed_archer:F',0,22,38,72),
 'plaque.mask':tile('m.champion:F',1,23,240,284),'plaque.fret':tile('m.crossbowman:F',0,30,256,280),'plaque.sign':tile('m.priest:F',-2,22,253,300),'plaque.jade':tile('m.champion:F',0,18,70,106),'plaque.belt':tile('m.plumed_archer:F',.5,26,72,109),'satchel':tile('m.scout:F',-50,23,62,110),
 'cape.steps':wrapped('m.warrior:B',[0,40,70],[97,102,114],[156,156,151]),'cape.band':wrapped('m.champion:B',[0,40,60],[120,127,135],[146,154,161]),'feathers':wrapped('m.plumed_archer:B',[4,40,62],[63,68,76],[152,152,145]),
 'collar.jade':plates_j,'jade':beadsof,'pelt.hood':lambda pos,g,q,p:mopof('m.jaguar_warrior:B',204,108,78,lambda c:np.ones(c.shape[:2],bool),1.,bend=0)(pos,g,q,p),'snout':muzzle,'fang':ivory,
 'arm.step':sleeveof(COTTON,STEPS),'arm.wrist':limb(bareskin,[(.34,.48,LEATHERM,0.)]),'arm.armlet':limb(bareskin,[(-.02,.24,plain(UMBER,1.),0.),(.22,.44,rimof('m.champion:B',[-40,-20,0,20,40],[127,123,121,123,127],[151,146,144,146,151]),None)]),'arm.poncho':limb(bareskin,[(-.02,.28,lambda l,t:COTTON(l,t*46),0.),(.20,.28,lambda l,t:STEPS(l,t*.55+.10),0.)]),'arm.pelt':limb(bareskin,[(-.02,.40,pelted,0.)]),
 'arm.lace':limb(bareskin,[(-.02,.18,lambda l,t:KNIT(l,t*30),0.),(.32,.52,LEATHERM,0.)]),'arm.hide':limb(bareskin,[(-.02,.27,lambda l,t:COTTON(l,t*46),0.),(.34,.53,LEATHERM,0.)]),'arm.goldcuff':limb(bareskin,[(-.02,.26,plain(lambda l,t:PLATES(l,t*40),1.),0.),(.36,.54,CUFFG,0.)]),'arm.greencuff':limb(bareskin,[(-.02,.30,lambda l,t:GREEN(l,t*50),1.),(.36,.54,CUFFL,None)]),
 'arm.mason':sleeveof(COTTON,MASON),'arm.sun':widesleeve(COTTON,SUNS,.30),'bow.carved':lambda pos,g,q,p:WOODY(q*22,p*290)*np.array([.60,.46,.40])*(1-.45*step(np.sin(p*150),.55,.8)*step(-np.abs(q-.5),-.2,-.1))[...,None],
 'cap.turban':turban,'cap.fold':bandround(rimof('m.engineer:F',[-44,-22,0,22,44],[246,254,258,254,246],[272,279,282,279,272]),430),'beam':beam_m,'binding':rope_m,'hammerhead':mallet,'pockets':lambda pos,g,q,p:take('m.engineer:F',(2*q-1)*44,101-43*p),'gourd':lambda pos,g,q,p:take('m.scout:F',44+17*np.sin(2*np.pi*q),59+50*p),
 'obsidian':glass,'axehead':lambda pos,g,q,p:glass(pos,g,q*3,p)*1.25,'paddle':paddle_m,'staff':staff_m})
CAPES.update({'cape.temple':capes(capeof('m.champion',126,35,80,.36)),'cape.stairs':capes(capeof('m.elite_archer',150,33,56,.40,half=1)),'cape.jaguar':lambda u,vv:(lambda c:(c,c[...,0]*0))(capeof('m.jaguar_warrior',150,52,78,.20)(u,vv)[0])})
