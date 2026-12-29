# The Yamato: dark cloth and black lacquer, red lacing, gilt chrysanthemums, waves and clouds, straw and rope.
# Read by bake.py, whose tools it uses. Places are in the card's own pixels: x from the middle of the view, y from the ground.
CLEAR=('hat.','cord','topknot','tassel','flap.','crest.','mum','disc.','sode.')
def lacquer(c): h,s,v=hsv(c); return step(-np.abs(h-4),-15,-10.5)*step(s,.62,.72)*step(v,.18,.28)
def bluish(c): h,s,v=hsv(c); return step(h,185,205)*step(-h,-320,-300)*step(s,.10,.17)*step(v,.08,.13)
SEATS=lambda c:np.maximum(lacquer(c),bluish(c))
def med(m,k=3): return np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(k)),np.float32)/255
def plain(paint,m,seat=None): return lambda l,t:paint(l,t)*m
def evenly(paint,seat=0.): return lambda pos,g,q,p:(paint(rounds(pos,64),pos[...,1]),np.full_like(p,seat))
KIMONO=patch('y.worker:B',-42,42,116,150); BLACKY=patch('y.samurai:B',-22,22,137,163); WOVEN=patch('y.warrior:B',-52,52,232,266); BLUEY=patch('y.archer:F',-42,-22,132,152); LAMR=patch('y.warrior:F',-37,-12,94,134); LAMG=patch('y.champion:F',-50,-17,106,138); LAMH=patch('y.heavy_cavalry:L',10,42,112,143)
QUILTY=patch('y.crossbowman:B',6,46,108,160); LEATHERY=patch('y.engineer:F',-38,38,120,136); HAIRY=patch('y.worker:B',-20,20,266,304); ROPEY=strip('y.militia:B',-52,52,76.5,91); REDY=patch('y.elite_archer:B',10,38,100,114)
def scaley(l,y): return scale(l,y,15,11.)*np.array([1.26,1.13,.90])
def dyedred(v): return np.array([.74,.28,.24])*v
def redcord(l,t): return dyedred(twist(l,t).mean(-1,keepdims=True)*1.55)
def rimof(view,xs,lo,hi):                                         # a border that is bent on the card: how high its lower and upper edge are at these x
    x0,x1=xs[0],xs[-1]
    def f_(l,t): x=x0+(x1-x0)*fold(l/(x1-x0)); a,b=ip(x,xs,lo),ip(x,xs,hi); return take(view,x,b-(b-a)*np.clip(t,0,1))
    return f_
def tile(view,A,B,D): A,B,D=[np.array(v,np.float32) for v in(A,B,D)]; return lambda pos,g,q,p:take(view,A[0]+q*(B-A)[0]+p*(D-A)[0],A[1]+q*(B-A)[1]+p*(D-A)[1])          # a flat piece that lies askew on the card: three of its corners
def seal(base,view,x,y,r,at,R,of=165,down=92):                    # a gilt flower on a sleeve: at (q, p), R wide there
    def f_(pos,g,q,p):
        c=base(pos,g,q,p); c,m=c if isinstance(c,tuple) else (c,np.zeros_like(p)); dx=(q-at[0])*of/R; dy=(p-at[1])*down/R; d=np.hypot(dx,dy); w=take(view,x+np.clip(dx,-1,1)*r,y-np.clip(dy,-1,1)*r); on=step(-d,-1.02,-.94); return mixof(on,c*(1-.4*step(-d,-1.25,-1.))[...,None],w),m*(1-on)
    return f_
def ribbed(paint,n,wide,rib,turn=0.,seat=0.):                     # ribs from the rim up to the crown
    def f_(pos,g,q,p):
        a=np.arctan2(pos[...,0],pos[...,2]+3); r=np.hypot(pos[...,0],pos[...,2]+3); k=a/(2*np.pi)*n+turn; d=np.abs(k-np.round(k))/n*2*np.pi*r; m=step(-d,-wide,-wide+.9); c=paint(q*400,p*84); l=pos[...,1]*1.2
        return mixof(m,c*(1-.45*step(-d,-wide-3.4,-wide))[...,None],rib(l,np.clip(.5+.5*d/wide,0,1))),m*seat
    return f_
def straw_y(pos,g,q,p):                                           # plaited, course upon course; the half without the feather, mirrored
    R_=np.array([[1,.01],[.95,.14],[.80,.36],[.58,.60],[.34,.81],[.13,.95],[0,1]]); s=np.concatenate([[0],np.cumsum(np.hypot(np.diff(R_[:,0])*76,np.diff(R_[:,1])*101)+.01)]); f=np.interp(p,s/s[-1],R_[:,1]); a=np.radians(58*fold(q*360/58)); return offpaper(take('y.militia:B',f*103*np.sin(a),291-f*(56+37*np.cos(a))))*1.04
def black_y(pos,g,q,p): return WOVEN(q*430,p*120)*(1.12-.30*step(p,.90,1))[...,None]
def guard_y(pos,g,q,p):                                           # laced lames from the rim of the helmet to the shoulders
    l=(q-.5)*314; x=(-1+2*fold(l/104+.5))*52; return take('y.samurai:B',x*(1.05+.42*p),ip(p,[0,1],[251,197]))
def rimband(pos,g,q,p): m=(np.abs(p-.52)<.27); return np.where(m[...,None],gilt((p-.25)/.54,q*480),BLACKY(q*480,p*30))*(1-.45*step(-np.abs(np.abs(p-.52)-.29),-.05,-.01))[...,None]
def cordband(pos,g,q,p): m=np.abs(p-.52)<.33; return np.where(m[...,None],redcord(q*460,np.clip((p-.19)/.66,.03,.97)),WOVEN(q*430,p*30)*.7),m*1.
def under(pos,g,q,p): return WOVEN(q*300,p*52)*(.70+.35*p)[...,None]
def trunk_y(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); c=mixof(step(f,80,96),take('y.samurai:F',np.clip(x*.98,-54,54),ip(y,[91,160],[113,167])),take('y.samurai:B',np.clip(-x*.92,-50,50),ip(y,[91,160],[113,168]))); return c,med(SEATS(c))
def robe_y(pos,g,q,p):                                            # cream, two black edges, and down the middle a panel in his colour
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); Y=ip(y,[25,168],[27,172]); X=np.abs(x)
    fr=take('y.priest:F',np.where(X<30,x*1.05,np.sign(x)*np.minimum(X*1.02,70)),np.where(X<22,np.minimum(Y,135),np.minimum(Y,150))); bk=take('y.priest:B',np.clip(-x*.98,-68,68),np.minimum(Y,158)); l=rounds(pos,70); side=LINEN(l,y)*(.90+.12*np.sin(l*.21))[...,None]; fr=mixof(step(X-ip(Y,[27,150],[63,37]),-.7,.7),fr,side); bk=mixof(step(X-ip(Y,[27,158],[66,47]),-.7,.7),bk,side); c=offpaper(mixof(step(f,78,90),fr,bk),7); return c,med(SEATS(c))
def aprony(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; back=hemin('y.engineer:B',32,63,39,74)(pos,g,q,p); c=mixof(step(-np.abs(x),-58,-56)*(pos[...,2]>0),back,take('y.engineer:F',x*.86,ip(y,[43.5,80],[38,80]))); return c,med(SEATS(c))
def tassel_y(pos,g,q,p): v=.58+.50*np.abs(np.sin(2*np.pi*q*8+.6*np.sin(p*9)))*(.55+.45*mottle(q,p,23,4,7)); knot=step(-np.abs(p-.27),-.06,-.03); return dyedred((v*(1-.45*knot)*(.80+.25*p))[...,None])*1.25,np.ones_like(p)
def paleh(pos,g,q,p):
    l=rounds(pos,70); y=pos[...,1]; c=scaley(l,y); b=(y>46)&(y<57); return np.where(b[...,None],redcord(l,(57-y)/11),c)*(1-.4*step(-np.abs(np.abs(y-51.5)-5.5),-1.6,-.3))[...,None],b*1.
def wavesad(card_,xs,yf,yt): return lambda pos,g,q,p:offpaper(saddleof(card_,xs,yf,yt)(pos,g,q,p))
def darkcape(f):                                                  # of a black cape the cloth is his, not what is sewn on it
    def f_(u,vv): c=offpaper(f(u,vv)[0],9); h,s,v=hsv(c); return c,med(np.maximum(step(-v,-.44,-.33),SEATS(c)))
    return f_
def sewn(f):                                                      # all is his but the gold
    def f_(u,vv): c=offpaper(f(u,vv)[0],9); h,s,v=hsv(c); return c,1-med(step(-np.abs(h-36),-26,-18)*step(s,.28,.40)*step(v,.42,.52))
    return f_
BLACKARM=sleeveof(BLACKY,lambda l,t:gilt(t,l),.40,.085); CUFFED=limb(sleeveof(BLACKY,BLACKY),[(.33,.42,redcord,1.),(.42,.50,lambda l,t:LINEN(l,t*16),0.)])
def leathern(l,t): return LEATHERY(l,t*16)*(.80+.32*np.sin(np.pi*np.clip(t,0,1)))[...,None]
def laces(l,t): c=leathern(l,t); d=np.minimum(np.abs(((l/12)%1-.5)*12-(t-.5)*13),np.abs(((l/12)%1-.5)*12+(t-.5)*13)); m=step(-d,-1.7,-.9)*(np.abs(t-.5)<.36); return mixof(m,c,redcord(l,.5*np.ones_like(t)))
MUM_=('y.engineer:B',0,147,16.5)
OWN2.update({'hair.black':lambda pos,g,q,p:HAIRY(q*300,p*70)*(1.02-.16*p)[...,None],'curl.black':lambda pos,g,q,p:HAIRY(q*26+20,p*17),'mop.black':lambda pos,g,q,p:HAIRY(q*430,p*84)*(.86+.2*np.sin(np.pi*np.clip(p,0,1)))[...,None],'beard.black':lambda pos,g,q,p:HAIRY(p*46-20,q*90)*.80,
 'hair.grey':greyhair,'curl.grey':greyhair,'beard.grey':lambda pos,g,q,p:greyhair(pos,g,p*.62,q*.8)*1.34,
 'topknot':lambda pos,g,q,p:offpaper(take('y.worker:B',2+(2*q-1)*31,285-(2*p-1)*23)),'cord.red':lambda pos,g,q,p:(redcord(q*92,p),np.ones_like(p)),'hat.rim':lambda pos,g,q,p:(redcord(q*92,p),np.ones_like(p)),'cord.knot':lambda pos,g,q,p:(redcord(q*30+p*14,p),np.ones_like(p)),
 'band.cloth':bandround(lambda l,t:LINEN(l,t*24+3)*(.66+.42*np.sin(np.pi*np.clip(t,.03,.97))*(.88+.14*np.sin(t*14+.9*np.sin(l*.05))))[...,None],440),'band.black':lambda pos,g,q,p:WOVEN(q*430,p*20)*(.62+.5*np.sin(np.pi*np.clip(p,0,1)))[...,None],'cap.black':lambda pos,g,q,p:HAIRY(q*400,p*84)*1.05,
 'feather.red':lambda pos,g,q,p:take('y.militia:B',-17-33*p+(2*q-1)*9*(.3+.7*np.sin(np.pi*np.clip(p*.9+.05,0,1))),262+34*p**1.3+(2*q-1)*8),
 'hat.straw':straw_y,'hat.black':black_y,'bowl.kabuto':ribbed(BLACKY,8,2.3,lambda l,t:gilt(t,l),.5),'band.kabuto':rimband,'guard.laced':guard_y,'bowl.black':ribbed(WOVEN,4,4.2,lambda l,t:redcord(l,t),0.,1.),'band.cord':cordband,'guard.black':under,
 'flap.laced':tile('y.samurai:L',(-10,285),(30,285),(-10,242)),'flap.blossom':tile('y.champion:F',(-86,266),(-59,259),(-97,238)),'sode.laced':lambda pos,g,q,p:take('y.samurai:L',34+(2*q-1)*(30+7*p),186-51*np.clip(p*1.12,0,1)-9*(1-np.abs(2*q-1)**2)*0-6*(2*q-1)*0),
 'belt.rope':bandround(ROPEY,430),'belt.cord':bandround(lambda l,t:redcord(l,t),430),
 'kimono.wave':onfront(allround(KIMONO),'y.worker:F',4,.92,(92,158),(108,149),33,(88,170)),'kimono.plain':strapped(allround(KIMONO),paint=TAN),'hem.wave':hemin('y.worker:B',-60,60,42,84),'hem.plain':lambda pos,g,q,p:KIMONO(rounds(pos,70),pos[...,1])*(1-.30*step(-np.abs(pos[...,1]-54),-1.8,-.6))[...,None],'arm.kimono':sleeveof(KIMONO,lambda l,t:LINEN(l,t*22),.37,.13),
 'vest.yamato':frontof('y.militia:B',1,52,97,152),'hem.vest':hemin('y.militia:B',-64,64,39,75),'vest.blue':onfront(allround(BLUEY),'y.archer:F',0,.95,(91,158),(103,151),46,(80,170)),'hem.blue':hemin('y.archer:B',26,60,50,89),'arm.laced':limb(sleeveof(lambda l,t:LINEN(l,t),lambda l,t:LINEN(l,t*20)),[(.30,.53,laces,None)]),
 'lamellar.red':allround(LAMR),'hem.lamellar':hemin('y.warrior:F',-20,24,43,80),'arm.black':BLACKARM,'lamellar.gold':allround(LAMG),'hem.gold':hemin('y.champion:F',-22,30,44,86),'lamellar.black':trunk_y,'hem.laced':hemin('y.samurai:B',-28,30,45,88),
 'vest.quilt':frontof('y.crossbowman:B',4,42,106,162,side=1),'hem.quilt':hemin('y.crossbowman:B',26,64,43,79),'arm.quilt':limb(sleeveof(BLACKY,BLACKY),[(-.02,.23,lambda l,t:QUILTY(l,t*30),0.),(.37,.54,leathern,0.)]),
 'arm.brocade':limb(sleeveof(BLACKY,BLACKY),[(.14,.19,lambda l,t:gilt(t,l),0.),(.24,.29,lambda l,t:gilt(t,l),0.),(.41,.50,lambda l,t:gilt(t,l),0.)]),
 'scale.pale':evenly(scaley),'hem.pale':paleh,'arm.pale':limb(bareskin,[(-.02,.33,lambda l,t:scaley(l,t*32),0.),(.33,.42,redcord,1.),(.42,.52,leathern,0.)]),'arm.gold':limb(bareskin,[(-.02,.42,lambda l,t:LAMH(l,t*40),0.),(.42,.52,lambda l,t:gilt(t,l),0.)]),
 'apron.yamato':onfront(allround(BLACKY),'y.engineer:F',0,.94,(84,164),(88,152),45,(80,170)),'hem.apron.yamato':aprony,'arm.mum':seal(CUFFED,*MUM_,(.25,.17),11),'pockets':lambda pos,g,q,p:take('y.engineer:F',(2*q-1)*44,101-46*p),
 'robe.yamato':robe_y,'arm.sleeve':seal(widesleeve(LINEN,lambda l,t:BLACKY(l,t*14),.10),'y.priest:B',-9,111,22,(.25,.33),13,200,100),
 'saddle.mum':wavesad('y.scout_cavalry',[34,78],[57,75],[75,110]),'saddle.waves':wavesad('y.cavalry',[39,83],[54,72],[72,112]),'saddle.gold':wavesad('y.heavy_cavalry',[41,93],[51,70],[70,108]),'tassel':tassel_y,'staff':lambda pos,g,q,p:take('y.priest:F',-93+6*np.sin(2*np.pi*q),32+76*fold(p*2.4))})
CAPES.update({'cape.sun':darkcape(capeof('y.warrior',156,41,54,.28,4)),'cape.crane':darkcape(capeof('y.champion',160,38,64,.38,3)),'cape.mum':sewn(capeof('y.heavy_cavalry',188,109,44,.42,-3)),
 'cape.pines':capewith(REDY,(rimof('y.elite_archer:B',[-58,-20,20,50,76],[38,36,36,38,43],[60,74,60,76,66]),25),None,[('y.elite_archer:B',64,130,29,18,46,62,.8,False),('y.elite_archer:B',64,130,29,18,-46,62,.8,True)],trim=6)})
def blade_y(pos,g,q,p):                                           # clean steel with a temper line along either edge. Cut from the card it brought brown wood along with its tip
    d=np.minimum(np.abs(q-.25),np.abs(q-.75)); w=.085+.014*np.sin(p*46)+.009*np.sin(p*111+1.7); mist=step(-d,-w-.03,-w+.02); v=.60+.10*mottle(q,p,3,31,5)+.17*mist; v=v+.22*step(-d,-.034,-.012)-.10*step(d,.225,.25)
    return np.stack([v*.95,v*.985,v*1.05],-1)*(1-.45*step(-p,-.06,-.01))[...,None]
OWN2.update({'blade':blade_y})
