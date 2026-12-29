# What the Maya's cards show too small to be cut out, painted anew at the size it is needed: masks and sun faces, stepped frets,
# feathers and agaves, maize, the feathered serpent, cloths, the calendar stone. (paint.py has what every people shares.)
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
import paintgreek as G
from paint import _soft,_ramp,_own
from paintgreek import _mask,_blur,_roll,_over,_out,_blue,_seg,_groove,_cloth,_smooth,SEAT
GOLD=[(104,54,8),(178,106,18),(230,152,40),(250,192,82),(255,232,152)]; JADE=[(18,48,28),(44,100,58),(82,152,92),(128,192,128),(196,232,184)]; LEAF=[(6,36,20),(14,82,42),(32,128,64),(80,176,92),(168,224,142)]; SAND=[(116,64,22),(200,138,70),(246,198,126),(255,222,160),(255,242,202)]
CREAM=[(112,66,28),(192,136,80),(238,194,136),(252,222,172),(255,242,212)]; RED=[(74,18,10),(146,42,24),(198,70,40),(224,100,64),(244,152,112)]; STONE=[(70,56,44),(128,112,96),(170,154,136),(204,190,172),(236,226,210)]; TAN=[(96,60,34),(158,118,82),(198,160,120),(224,192,154),(246,224,192)]
_xy=lambda w,h:(lambda q:((q[1]+.5)/w,(q[0]+.5)/h))(np.mgrid[0:h,0:w])
# Light on a surface of the height H, from the top left; H is measured in halves of the picture's width.
def _lit(H,k=1.): h,w=H.shape; gy,gx=np.gradient(H); return (gx+gy)*w/2*k
def _win(v,a,b,s): return np.clip((v-a)/s+.5,0,1)*np.clip((b-v)/s+.5,0,1)
# --- stones ---
# One stone: its edges worn and lit, a few scratches of the brush. deep: how dark its joint is.
def _stone(w,h,ramp,seed,base=.60,deep=.5,edge=3.):
    y,x=np.mgrid[0:h,0:w]; e=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y)); hi=np.exp(-((np.minimum(x,y)-edge)/1.8)**2)*.22; t=base+_soft(9,seed,w,h)*.18+_soft(3,seed+1,w,h)*.10-deep*np.clip(1-e/edge,0,1)**1.4+hi-.10*np.clip(1-np.minimum(w-1-x,h-1-y)/(edge*2.5),0,1)
    r=np.random.default_rng(seed); m=_mask(w,h,lambda d,k:[d.arc([(a-s)*k,(b-s)*k,(a+s)*k,(b+s)*k],q,q+70,fill=255,width=int(1.1*k)) for a,b,s,q in zip(r.uniform(6,w-6,w*h//420),r.uniform(6,h-6,w*h//420),r.uniform(4,9,w*h//420),r.uniform(0,360,w*h//420))]); return t-.16*m+.12*np.clip(_roll(m,1,1)-m,0,1)
def gold0(*_): return _own(_ramp(_stone(72,44,GOLD,201),GOLD))
def gold1(*_): return _own(_ramp(_stone(60,52,GOLD,205),GOLD))
def gold(*_): return _own(_ramp(_stone(84,26,GOLD,209,.62,.4,2.4),GOLD))
# The hewn stones by courses: pale ones and the thinner ones of a rim, the seat's, red ones; more than one of each, so that no wall repeats itself.
def _hewn(w,h,seed,base=.62,deep=.52,edge=4.):
    r=np.random.default_rng(seed); t=_stone(w,h,None,seed,base,deep,edge)+_soft(16,seed+7,w,h)*.10; m=_mask(w,h,lambda d,k:[d.ellipse([(a-s)*k,(b-s*.7)*k,(a+s)*k,(b+s*.7)*k],fill=255) for a,b,s in zip(r.uniform(6,w-6,w*h//500),r.uniform(6,h-6,w*h//500),r.uniform(.7,1.7,w*h//500))]); return t-.20*m+.14*np.clip(_roll(m,1,1)-m,0,1)
def _set(kind,name,sizes,seed,**o):
    for i,(w,h) in enumerate(sizes): globals()[name+str(i)]=lambda *_,w=w,h=h,q=seed+i*9: kind(np.clip(_hewn(w,h,q,**o),0,1))
_pale=lambda t:_own(_ramp(t,SAND)); _red=lambda t:_own(_ramp(t,RED)); HEWN=[n+str(i) for n,k in (('bl',4),('rim',4),('green',4),('gslab',4),('red',4),('rslab',3)) for i in range(k)]
# A step of the stairs, three stones wide: its front, and what one treads on.
def stair(*_,w=150,h=26): return _own(_ramp(np.clip(np.hstack([_hewn(54,h,641,.84,.34,3.),_hewn(44,h,644,.80,.34,3.),_hewn(52,h,647,.84,.34,3.)]),0,1),SAND))
def tread(*_,w=150,h=30): return _own(_ramp(np.clip(np.hstack([_hewn(46,h,655,.80,.34,2.4),_hewn(56,h,658,.76,.34,2.4),_hewn(48,h,661,.80,.34,2.4)]),0,1),SAND))
# Slabs of a floor or a flat roof, two by two; the stones of the dome, five courses, one repeat of it.
def top(*_,w=104,h=104):
    y,x=np.mgrid[0:h,0:w]; j=np.minimum(np.abs((x%52)-51.5).clip(0,52),np.abs(((y+26*(x//52))%52)-51.5)); j=np.minimum(j,np.minimum((x%52),(y+26*(x//52))%52)); return _own(_ramp(.74+_soft(18,211,w,h)*.18+_soft(4,212,w,h)*.10-.34*np.clip(1-j/1.6,0,1)+.08*np.exp(-((j-3)/1.4)**2),CREAM))
def dome(*_,w=132,h=150):
    y,x=np.mgrid[0:h,0:w]; r=h//5; s=w/2; u=(x+(y//r%2)*s/2)%s; v=y%r; e=np.minimum(np.minimum(u,s-u),np.minimum(v,r-1-v)); return _own(_ramp(.62+_soft(15,215,w,h)*.20+_soft(4,216,w,h)*.12-.46*np.clip(1-e/2.2,0,1)+.12*np.exp(-((np.minimum(u,v)-3.4)/1.6)**2),CREAM))
# A room seen through its doorway by day: light on the floor, its back wall in the shade.
def cella(*_,w=88,h=112):
    x,y=_xy(w,h); e=np.abs(x-.5)*2; back=(e<.56)&(y>.10)&(y<.70); floor=(y>=.70)&(e<.56+(y-.70)/.30*.44); t=np.where(back,.30+.30*(y-.1)-.10*e,np.where(floor,.42+1.10*(y-.70),.16+.30*y-.05*e)); t=t+_soft(9,221,w,h)*.07+_soft(3,222,w,h)*.04; edge=np.where((np.abs(e-.56)<.03)&(y>.10)&(y<.70)|(np.abs(y-.70)<.012)&(e<.56)|(np.abs(y-.10)<.012)&(e<.56),.10,0); return _own(_ramp(t-edge,[(20,10,4),(62,34,16),(112,66,34),(176,118,68),(224,170,110)]))
def dark(*_,w=40,h=40): return _own(_ramp(.4+_soft(8,225,w,h)*.5,[(16,8,3),(34,18,8),(58,34,16)]))
def obsid(*_,w=64,h=64): t=.26+_soft(9,227,w,h)*.40; g=np.clip(_soft(5,228,w,h)*2.6-.62,0,1); return _own(_ramp(t+g*.9,[(10,10,12),(34,34,38),(72,74,80),(180,186,194),(246,250,252)]))
# --- faces ---
# A face hewn in relief: broad nose, full lips, heavy lids. eyes: open or closed; mouth: how far it stands open; square: how square its outline is.
def _face(w,h,ramp,seed,eyes=True,mouth=.05,square=0.,base=.56,smile=.05):
    x,y=_xy(w,h); X=x*2-1; Y=y*2-1; p=2+square*5; r=(np.abs(X)**p+np.abs(Y)**p)**(1/p); H=.62*np.sqrt(np.clip(1-np.clip(r,0,1)**3,0,1)); g=lambda a,b,sx,sy:np.exp(-((X-a)/sx)**2-((Y-b)/sy)**2); ball=lambda a,b,rx,ry:np.sqrt(np.clip(1-((X-a)/rx)**2-((Y-b)/ry)**2,0,1))
    line=np.zeros((h,w),np.float32); pale=np.zeros((h,w),np.float32); A=np.abs(X)
    brow=np.exp(-((Y+.43-.17*((A-.36)/.34)**2)/.070)**2)*_win(A,.05,.70,.10); H+=.11*brow
    ey=-.13; H+=-.10*np.exp(-((A-.37)/.30)**2-((Y-ey)/.17)**2)+.12*np.sqrt(np.clip(1-((A-.37)/.235)**2-((Y-ey)/.125)**2,0,1)); d=np.sqrt(((A-.37)/.235)**2+((Y-ey)/.125)**2); line=np.maximum(line,.75*np.exp(-((d-1.02)/.13)**2))
    if eyes:
        q=np.sqrt(((A-.37)/.17)**2+((Y-ey-.012)/.068)**2); pale=np.maximum(pale,(q<1)*.8); line=np.maximum(line,.95*np.exp(-((q-1.02)/.15)**2)); pu=np.hypot((A-.37)/.060,(Y-ey-.012)/.058); line=np.where(pu<1,1,line); pale=np.where(pu<1,0,pale); pale=np.where(np.hypot((X-np.sign(X)*.37+.022)/.020,(Y-ey+.012)/.020)<1,1.2,pale)
    else: line=np.maximum(line,.95*np.exp(-((Y-ey-.035+.10*((A-.37)/.23)**2)/.022)**2)*_win(A,.15,.59,.04))
    H+=.10*np.exp(-((A-.52)/.20)**2-((Y-.20)/.17)**2); nw=.060+.055*np.clip((Y+.40)/.60,0,1); H+=.24*np.exp(-(X/nw)**2)*_win(Y,-.44,.24,.14)*(.55+.45*np.clip((Y+.44)/.6,0,1)); H+=.13*np.sqrt(np.clip(1-((A-.125)/.105)**2-((Y-.195)/.085)**2,0,1)); line=np.maximum(line,.70*np.exp(-((A-.10)/.045)**2-((Y-.275)/.026)**2)); line=np.maximum(line,.20*np.exp(-((A-.24-.55*(Y-.24))/.030)**2)*_win(Y,.22,.46,.12))
    my=.55-smile*(X/.33)**2; d=np.sqrt((X/.40)**2+((Y-my)/(.150+mouth))**2); H+=.15*np.exp(-((d-.74)/.27)**2); line=np.maximum(line,.30*np.exp(-((d-1.12)/.12)**2)*np.clip((.44-A)/.12,0,1)); o=np.clip((1-np.sqrt((X/.29)**2+((Y-my)/max(mouth,.022))**2))*6,0,1); line=np.maximum(line,o*1.0); H+=.07*g(0,.86,.20,.09)
    t=base+np.clip(_lit(_blur(np.clip(H,0,1.4)/1.4,1.0)*1.4,.24),-.34,.36)+_soft(7,seed,w,h)*.10+_soft(3,seed+1,w,h)*.05-.42*np.clip((r-.90)/.10,0,1); t=t+(.96-t)*np.clip(pale,0,1)*.62; t=t*(1-np.clip(line,0,1)*.90); return t,r
def mask(*_): return _own(_ramp(_face(116,132,JADE,301,False,.075,.22,.55,.03)[0],JADE))
def sun(*_): c=_ramp(_face(116,116,GOLD,305,True,.026,0.)[0],GOLD); return np.clip(c,0,1).astype(np.float32),np.ones(c.shape[:2],np.float32)
def sunq(*_): c=_ramp(_face(108,112,GOLD,309,True,.030,.75)[0],GOLD); return np.clip(c,0,1).astype(np.float32),np.ones(c.shape[:2],np.float32)
def sunc(*_): return _own(_ramp(_face(92,92,GOLD,313,False,.022,0.,.70)[0],[(112,58,8),(190,118,24),(238,170,54),(252,204,98),(255,236,164)]))
def facet(*_): return _own(_ramp(_face(100,112,TAN,317,False,.022,.30,.62,.02)[0],[(104,58,14),(178,118,44),(224,170,82),(248,208,124),(255,236,176)]))
# A petal, a ray with a slot in it, a plain ray.
def petal(*_,w=44,h=72): x,y=_xy(w,h); u=x*2-1; t=.64+.22*np.sqrt(np.clip(1-u*u,0,1))-.20*u-.62*np.exp(-(u/.10)**2)*_win(y,.25,.92,.1)-.30*np.clip((np.abs(u)-.82)/.18,0,1)+_soft(5,321,w,h)*.12-.25*np.clip((y-.80)/.2,0,1); return _own(_ramp(t,GOLD))
def ray(*_,w=48,h=48): m=_mask(w,h,lambda d,k:d.rounded_rectangle([w*.36*k,h*.20*k,w*.64*k,h*.62*k],radius=3*k,fill=255)); t=_stone(w,h,GOLD,325,.66,.5,3.2)-.50*m+.20*np.clip(_roll(m,2,2)-m,0,1); return _own(_ramp(t,GOLD))
# The calendar stone: a gilt disc, a ring of day signs; its face is laid on.
def disc(*_,w=172):
    x,y=_xy(w,w); X=x*2-1; Y=y*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); n=16; q=((a*n/(2*np.pi))%1)-.5; k=np.floor((a*n/(2*np.pi))%n).astype(int); H=.5-.10*np.exp(-((r-.83)/.022)**2)*3-.10*np.exp(-((r-.50)/.022)**2)*3; cell=np.clip((.405-np.abs(q))/.05,0,1)*np.clip((r-.555)/.025,0,1)*np.clip((.785-r)/.025,0,1); H=H+.16*cell; R=(r-.67)/.095; Q=q/.30; g=np.zeros_like(r)
    for i in range(4): f=[np.exp(-((np.hypot(Q,R)-.62)/.16)**2)+np.exp(-(Q/.14)**2-(R/.18)**2),np.exp(-((np.abs(Q)-.45)/.13)**2)*(np.abs(R)<.8)+np.exp(-((R-.1)/.14)**2)*(np.abs(Q)<.6),np.exp(-((np.maximum(np.abs(Q),np.abs(R))-.62)/.13)**2)+np.exp(-((R)/.12)**2)*(np.abs(Q)<.55),np.exp(-((R+.45)/.13)**2)*(np.abs(Q)<.7)+np.exp(-((R-.45)/.13)**2)*(np.abs(Q)<.7)+np.exp(-(Q/.13)**2)*(np.abs(R)<.5)][i]; g=np.where(k%4==i,f,g)
    H=H-.13*np.clip(g,0,1)*cell+.05*np.sqrt(np.clip(1-((r-.92)/.08)**2,0,1)); t=.60+np.clip(_lit(_blur(H,.7),.15),-.36,.34)-.34*np.exp(-((r-.825)/.018)**2)-.34*np.exp(-((r-.525)/.018)**2)-.40*(np.clip((np.abs(q)-.40)/.05,0,1)*(r>.55)*(r<.79))-.26*np.clip((r-.97)*33,0,1)+_soft(6,331,w,w)*.10+_soft(3,332,w,w)*.05; return np.clip(_ramp(t,GOLD),0,1).astype(np.float32),np.ones((w,w),np.float32)
# Carved in stone: a round-topped slab with a crowned head, and a sun for the face of a boulder.
STELE=[.03,1,.03,.40,.08,.22,.20,.09,.36,.02,.5,0,.64,.02,.80,.09,.92,.22,.97,.40,.97,1]
def _crown(t,X,Y,cx,cy,rx,ry,n,a0,a1,r0=1.06,r1=1.38):
    r=np.hypot((X-cx)/rx,(Y-cy)/ry); a=np.arctan2((X-cx)/rx,-(Y-cy)/ry); q=((a*n/(2*np.pi))+.5)%1-.5; on=np.clip((.40-np.abs(q))/.07,0,1)*np.clip((r-r0)/.05,0,1)*np.clip((r1-r)/.05,0,1)*(a>a0)*(a<a1); return on
def stela(*_,w=108,h=160):
    x,y=_xy(w,h); H=np.full((h,w),.5,np.float32); f,r=_face(64,70,STONE,341,False,.02,.30,.62,.02); on=_crown(None,x*w,y*h,54,84,32,35,18,-4,4,1.08,1.36)+_crown(None,x*w,y*h,54,84,32,35,14,-1.25,1.25,1.44,1.84); t=.60+_soft(16,342,w,h)*.24+_soft(4,343,w,h)*.14; m=_blur(np.clip(on,0,1).astype(np.float32),.8); t=t+np.clip(_lit(m*.12,.22),-.26,.26)+.05*m; i,j=49,22; o=r<.96; t[i:i+70,j:j+64]=np.where(o,f,t[i:i+70,j:j+64]); rim=np.hypot((x*w-54)/32,(y*h-84)/35); t-=.30*np.exp(-((rim-1.02)/.05)**2); t-=.34*np.exp(-((y*h-134)/1.4)**2)+.24*np.exp(-((x*w-40)/1.2)**2)*(y*h>134)
    c=_ramp(t,STONE); return (*_own(c),STELE)
def sunstone(*_,w=124):
    x,y=_xy(w,w); X=x*2-1; Y=y*2-1; r=np.hypot(X,Y); on=_crown(None,X,Y,0,0,1,1,12,-4,4,.62,.94); m=_blur(np.clip(on,0,1).astype(np.float32),.8); t=.56+_soft(14,351,w,w)*.18+_soft(4,352,w,w)*.10+np.clip(_lit(m*.12,.24),-.28,.28)+.10*m; f,q=_face(68,68,TAN,353,False,.022,0.,.62,.03); o=q<.97; s=t[28:96,28:96]; t[28:96,28:96]=np.where(o,f,s); t-=.30*np.exp(-((r-.565)/.03)**2); t-=.0*r; e=np.clip((r-.93)/.07,0,1); t=t*(1-e)+.50*e; return _own(_ramp(t,TAN))
# --- frets ---
# Paths on a grid: P in units of the picture; t: how thick.
def _paths(w,h,L,t): return _mask(w,h,lambda d,k:[d.rectangle([(min(a[0],b[0])-t/2)*k,(min(a[1],b[1])-t/2)*k,(max(a[0],b[0])+t/2)*k,(max(a[1],b[1])+t/2)*k],fill=255) for p in L for a,b in zip(p,p[1:])])
# Raised work in the seat's colour: light on what stands out, its ground in the shade.
def _raise(w,h,m,seed,hi=.80,lo=.46): s=_soft(9,seed,w,h)*.14+_soft(3,seed+1,w,h)*.08; e=_blur(m,1.1); t=lo+(hi-lo)*m+np.clip((_roll(e,-1,-1)-_roll(e,1,1))*.62,-.22,.22)+s-.16*np.clip(_roll(_blur(m,1.6),3,3)-m,0,1); return np.clip(t,0,1)
_grey=lambda t:np.dstack([t,t,t]).astype(np.float32)
_seat=lambda t:(np.clip(_grey(t),0,1),np.full(t.shape,SEAT,np.float32))
def gfret(*_,n=4,u=46,h=48):
    w=n*u; L=[]
    for i in range(n):
        X=lambda v:(i+(v if i%2==0 else 1-v))*u; Y=lambda v:v*h; L.append([(X(a),Y(b)) for a,b in ((.12,.88),(.12,.16),(.86,.16),(.86,.86),(.42,.86),(.42,.50),(.62,.50))])
    m=_paths(w,h,L,7.2); y=np.mgrid[0:h,0:w][0]; t=_raise(w,h,m,361); return _seat(t-.22*((y<2)|(y>h-3)))
def gfoot(*_,w=112,h=54):
    X=lambda v:v*w; Y=lambda v:v*h; L=[[(X(.06),Y(.12)),(X(.94),Y(.12)),(X(.94),Y(.88)),(X(.06),Y(.88)),(X(.06),Y(.12))]]+[[(X(.5+s*.035),Y(.88)),(X(.5+s*.035),Y(.44)),(X(.5+s*.27),Y(.44)),(X(.5+s*.27),Y(.66)),(X(.5+s*.17),Y(.66))] for s in (-1,1)]; m=_paths(w,h,L,8.4); j=_mask(w,h,lambda d,k:d.line([(w/2*k,0),(w/2*k,h*k)],fill=255,width=int(1.4*k))); return _seat(_raise(w,h,m,365,.80,.40)-.26*j)
def _ringplate(w,h,b,col,seat,seed,hook=False):
    o=1.5; m=_paths(w,h,[[(b/2+o,b/2+o),(w-b/2-o,b/2+o),(w-b/2-o,h-b/2-o),(b/2+o,h-b/2-o),(b/2+o,b/2+o)]]+([[(w*.5,h*.56),(w*.5,h-b/2)]] if hook else []),b); c=_ramp(_stone(w,h,CREAM,seed,.62,.2,3),CREAM); a=np.full((h,w),2/3,np.float32); t=_raise(w,h,m,seed+3,.76,.4); e=_mask(w,h,lambda d,k:d.rectangle([b*k,b*k,(w-b)*k,(h-b)*k],outline=255,width=int(1.6*k))); t=t-.34*e; c=c*(1-.55*np.clip(_roll(_blur(m,1.6),3,3)-m,0,1))[...,None]; return _over(c,a,m,_grey(t) if seat else _ramp(t*.92,col),SEAT if seat else 2/3)
def gring(*_): return _out(*_ringplate(66,60,15,None,True,371))
def rring(*_): return _out(*_ringplate(74,64,15,[(58,12,6),(112,28,16),(162,46,28),(190,70,46),(216,112,82)],False,375,True))
def gring2(*_): # a gilt square with a boss
    w,h=64,60; m=_paths(w,h,[[(7,7),(w-7,7),(w-7,h-7),(7,h-7),(7,7)]],13)+_mask(w,h,lambda d,k:d.rounded_rectangle([23*k,21*k,41*k,39*k],radius=2*k,fill=255)); return _own(_ramp(_raise(w,h,np.clip(m,0,1),379,.70,.14),GOLD))
def gslot(*_,w=110,h=40): m=_mask(w,h,lambda d,k:[d.rectangle([10*k,16*k,(w-10)*k,21*k],fill=255),d.rectangle([(w-15)*k,16*k,(w-10)*k,29*k],fill=255),d.rectangle([0,28*k,(w*.62)*k,30*k],fill=140)]); t=_stone(w,h,GOLD,383,.66,.46,3); return _own(_ramp(t-.62*m+.25*np.clip(_roll(m,2,2)-m,0,1),GOLD))
# The town center's band: the seat's stones above, red ones below, their steps set into each other.
def meander(*_,n=4,u=52,h=54):
    w=n*u; P=['GGGGGGGG','GRRRRGGG','RRGGRRRR','RRGGRRRR']; y,x=np.mgrid[0:h,0:w]; i=np.minimum(y*4//h,3); j=(x*8//u)%8; g=np.array([[c=='G' for c in r] for r in P])[i,j].astype(np.float32); g=np.asarray(Image.fromarray((g*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)),np.float32)/255; e=_blur(g,1.2); d=np.abs(g-_blur(g,1.6)); lit=np.clip((_roll(e,-1,-1)-_roll(e,1,1))*.7,-.3,.3); s=_soft(9,391,w,h)*.16+_soft(3,392,w,h)*.09; J=_mask(w,h,lambda dr,k:[dr.line([(a*k,b*k),(a*k,c*k)],fill=255,width=int(1.3*k)) for q in range(n) for a,b,c in ((q*u+u*.75,0,h*.25),(q*u+u*.20,h*.62,h),(q*u+u*.90,h*.5,h))]); edge=.24*((y<2)|(y>h-3)); green=_grey(np.clip(.70+lit+s-d*.55-.24*J-edge,0,1)); red=_ramp(np.clip(.56-lit+s-d*.6-.26*J-edge,0,1),RED); M=g[...,None]; return np.clip(red*(1-M)+green*M,0,1).astype(np.float32),np.where(g>.5,SEAT,2/3).astype(np.float32)
# The stepped fret as it is woven and painted: a line that climbs by steps and rolls in. In the seat's colour on pale plaster, and pale on the seat's.
def _xical(w,h,n,x0,y0,y1,t):
    u=w/n; s=(y1-y0); L=[]
    for i in range(-1,n+1): X=lambda v:x0+(i+v)*u; Y=lambda v:y1-v*s; L.append([(X(a),Y(b)) for a,b in ((0,0),(.16,0),(.16,.34),(.32,.34),(.32,.67),(.48,.67),(.48,1),(.94,1),(.94,.36),(.70,.36),(.70,.62))]); L.append([(X(0),Y(0)),(X(1),Y(0))])
    return _paths(w,h,L,t)
def xical(*_,w=216,h=58): m=_xical(w,h,4,0,9,h-9,7.4); x,y=_xy(w,h); c=_ramp(.70+_soft(14,401,w,h)*.20+_soft(4,402,w,h)*.10,CREAM); a=np.full((h,w),2/3,np.float32); return _out(*_over(c,a,m,_blue(w,h,.68,403,.10),SEAT))
def xical2(*_,w=216,h=58): m=_xical(w,h,4,0,9,h-9,7.4); c=_blue(w,h,.70,405,.10); a=np.full((h,w),SEAT,np.float32); y=np.mgrid[0:h,0:w][0]; c=c*(1-.24*((y<3)|(y>h-4)))[...,None]; return _out(*_over(c,a,m,_ramp(.74+_soft(5,406,w,h)*.16,CREAM),2/3))
# --- cloths ---
def _fringe_(c,a,y0,n,ramp,seed): h,w=a.shape; x,y=_xy(w,h); q=np.abs(((x*n)%1)-.5)*2; t=.66+.22*np.sqrt(np.clip(1-q*q,0,1))-.50*np.clip((q-.72)/.28,0,1)-.30*np.clip((y0+.02-y)/.02,0,1)*0+_soft(4,seed,w,h)*.12; m=(y>y0).astype(np.float32); return _over(c,a,m,_ramp(t,ramp),2/3)
STEP=[(.18,.00),(.18,.34),(.34,.34),(.34,.67),(.50,.67),(.50,1)]
def banner(*_,w=108,h=92):       # over the barracks' way in: a pale battlement on the seat's colour
    c,u,v=_cloth(w,h,411,.72,1.6,.10); a=np.full((h,w),SEAT,np.float32); m=_paths(w,h,[[(a*w,b*h) for a,b in ((.09,.62),(.23,.62),(.23,.27),(.41,.27),(.41,.50),(.59,.50),(.59,.27),(.77,.27),(.77,.62),(.91,.62))]],h*.105); c,a=_over(c,a,m,_ramp(.72+.5*(c.mean(-1)-.7)+_soft(4,412,w,h)*.12,CREAM),2/3); b=_mask(w,h,lambda d,k:[d.line([((i+.5)*w/11*k,h*.86*k),((i+.5)*w/11*k,h*k)],fill=255,width=int(1.6*k)) for i in range(11)]); return _out(c*(1-.42*b)[...,None],a)
def skin(*_,w=92,h=100):         # beside the way into the first tent: a pale hide with a stepped line, its hem rolled
    x,y=_xy(w,h); c=_ramp(.72+_soft(16,415,w,h)*.24+_soft(4,416,w,h)*.12-.30*np.exp(-((y-.87)/.016)**2)+.10*np.exp(-((y-.93)/.03)**2),CREAM); a=np.full((h,w),2/3,np.float32); X=lambda v:v*w; Y=lambda v:v*h; L=[[(X(.02),Y(.14)),(X(.30),Y(.14)),(X(.30),Y(.32)),(X(.56),Y(.32)),(X(.56),Y(.50)),(X(.84),Y(.50)),(X(.84),Y(.76)),(X(.46),Y(.76)),(X(.46),Y(.60)),(X(.63),Y(.60))]]; return _out(*_over(c,a,_paths(w,h,L,13.),_blue(w,h,.66,417,.12),SEAT))
def fringed(*_,w=104,h=76):      # the seat's colour, a golden step in it, a golden fringe
    c,u,v=_cloth(w,h,421,.70,2,.08); a=np.full((h,w),SEAT,np.float32); G2=[(150,84,14),(214,144,34),(246,190,66),(255,226,134)]; q=np.abs(u-.5)*2; st=np.where(q<.24,.52,np.where(q<.46,.38,np.where(q<.66,.24,.10))); m=((np.abs(v-st)<.055)|((np.abs(np.abs(q)-.24)<.035)&(v>.36)&(v<.56))|((np.abs(q-.46)<.035)&(v>.22)&(v<.42))|((np.abs(q-.66)<.035)&(v>.08)&(v<.28)))&(q<.88); c,a=_over(c,a,_blur(m.astype(np.float32),.6),_ramp(.62+_soft(4,422,w,h)*.2,G2),2/3); return _out(*_fringe_(c,a,.74,13,G2,423))
def tricolour(*_,w=40,h=92):     # small and long: the seat's colour, gold, green, gold
    c,u,v=_cloth(w,h,425,.70,1.2,.08); a=np.full((h,w),SEAT,np.float32); G2=[(150,84,14),(214,144,34),(246,190,66),(255,226,134)]; c,a=_over(c,a,((v>.34)&(v<.48)).astype(np.float32),_ramp(.6+_soft(4,426,w,h)*.2,G2),2/3); c,a=_over(c,a,((v>=.48)&(v<.74)).astype(np.float32),_ramp(.44+_soft(4,427,w,h)*.2,LEAF),2/3); return _out(*_fringe_(c,a,.74,5,G2,428))
# An agave in its pot of leaves, as the banners show it: M the leaves, painted one over the other.
def _agave(c,a,w,h,cx,cy,s):
    x,y=np.mgrid[0:h,0:w][::-1]; L=[(0,1.,.17),(-.42,.92,.15),(.42,.92,.15),(-.86,.74,.13),(.86,.74,.13),(-.20,.62,.12),(.20,.62,.12)]
    for g,l,b in L: e=(cx+np.sin(g)*l*s,cy-np.cos(g)*l*s); u,d=_seg(x+.5,y+.5,(cx,cy),e); half=b*s*np.sin(np.pi*np.clip(u,0,1)**.75)**.7; on=(u>0)&(u<1)&(np.abs(d)<half+.6); q=np.where(on,d/np.maximum(half,.4),0); t=.52+.20*np.sqrt(np.clip(1-q*q,0,1))-.16*q-.26*np.exp(-(q/.16)**2)-.34*np.clip((np.abs(q)-.7)/.3,0,1); c,a=_over(c,a,_blur(on.astype(np.float32),.5),_ramp(t,LEAF),2/3)
    return c,a
def standard(*_,w=72,h=156):     # pale, an agave on it, steps in the seat's colour, a golden fringe
    c0,u,v=_cloth(w,h,431,.80,1.5,.06); c=_ramp(.80+(c0.mean(-1)-.8)*.9+_soft(5,432,w,h)*.06,CREAM); a=np.full((h,w),2/3,np.float32); c,a=_agave(c,a,w,h,w*.5,h*.50,h*.27); m=_mask(w,h,lambda d,k:d.rounded_rectangle([w*.40*k,h*.485*k,w*.60*k,h*.525*k],radius=2*k,fill=255)); c,a=_over(c,a,m,_ramp(np.full((h,w),.5),[(110,50,20),(196,110,50)]),2/3)
    q=(u*3)%1; s=np.where(np.abs(q-.5)<.17,.66,np.where(np.abs(q-.5)<.34,.70,.74)); c,a=_over(c,a,((v>s)&(v<.82)).astype(np.float32),_blue(w,h,.68,433,.10),SEAT); c,a=_over(c,a,(v<.045).astype(np.float32),_blue(w,h,.60,434,.10),SEAT); return _out(*_fringe_(c,a,.82,8,[(150,84,14),(214,144,34),(246,190,66),(255,226,134)],435))
def pennant(*_,w=200,h=52):      # along the staff at the left: the seat's colour, a golden hem that widens to the tip
    x,y=_xy(w,h); g=.70+.16*np.sin(x*9.5+y*3.4)+.08*np.sin(x*19+y*7)+_soft(8,441,w,h)*.08; c=_grey(g); a=np.full((h,w),SEAT,np.float32); m=np.clip((y-(.80-.75*np.clip((x-.62)/.38,0,1)**1.3))*14,0,1); t=.58+(g-.7)*1.1+.20*np.exp(-((y-.88)/.08)**2); c,a=_over(c,a,m,_ramp(t,GOLD),2/3); return _out(c,a)
def shield(*_,w=92,h=120):
    x,y=_xy(w,h); X=x*2-1; Y=y*2-1; r=np.hypot(X,Y); t=.70+(-X-Y)*.10+_soft(7,445,w,h)*.12-.30*np.exp(-((r-.84)/.04)**2)+.10*np.exp(-((r-.93)/.05)**2); c=_grey(t); a=np.full((h,w),SEAT,np.float32); P=lambda a,b:((.5+a*.5)*w,(.5+b*.5)*h); q=.20; l=.58; L=[[P(-q,-l),P(q,-l),P(q,-q),P(l,-q),P(l,q),P(q,q),P(q,l),P(-q,l),P(-q,q),P(-l,q),P(-l,-q),P(-q,-q),P(-q,-l)]]; m=_paths(w,h,L,7.4); c=c*(1-.3*np.clip(_roll(_blur(m,1.2),2,2)-m,0,1))[...,None]; return _out(*_over(c,a,m,_ramp(.72+(-X-Y)*.10+_soft(5,446,w,h)*.14,CREAM),2/3))
def target(*_): return G._target(128,True)
def target2(*_): return G._target(120,False)
# --- leaves ---
# One feather: a stem, barbs from it; the root at the bottom. An agave's leaf: long grooves. A leaf of maize; its cob; its tassel.
def plume(*_,w=52,h=132): x,y=_xy(w,h); u=x*2-1; b=np.sin((y*13-np.abs(u)*3.2)*2*np.pi); t=.52+.16*np.sqrt(np.clip(1-u*u,0,1))-.13*u+.075*b*np.clip(np.abs(u)*3,0,1)-.36*np.exp(-(u/.085)**2)*np.clip(y*2.4,0,1)+.18*np.exp(-((u+.15)/.06)**2)*np.clip(y*2.4,0,1)-.30*np.clip((np.abs(u)-.80)/.2,0,1)+.10*(1-y)-.22*np.clip((y-.82)/.18,0,1)+_soft(6,451,w,h)*.10; return _own(_ramp(t,LEAF))
def agave(*_,w=52,h=132): x,y=_xy(w,h); u=x*2-1; t=.50+.18*np.sqrt(np.clip(1-u*u,0,1))-.16*u-.34*np.exp(-((u-.10)/.09)**2)*_win(y,.10,.98,.1)+.20*np.exp(-((u+.12)/.10)**2)-.26*np.clip((np.abs(u)-.80)/.2,0,1)+_soft(9,455,w,h)*.12+.05*np.sin(u*26); c=_ramp(t,LEAF); k=np.clip(1-y/.16,0,1)[...,None]*.5; return _own(c*(1-k)+np.array([.62,.72,.24])*k)
def mleaf(*_,w=40,h=120): x,y=_xy(w,h); u=x*2-1; t=.52+.20*np.sqrt(np.clip(1-u*u,0,1))-.16*u+.055*np.sin(u*30)-.30*np.exp(-(u/.10)**2)+.16*np.exp(-((u+.18)/.09)**2)-.20*np.clip((np.abs(u)-.8)/.2,0,1)-.26*np.clip((y-.74)/.26,0,1)+_soft(7,461,w,h)*.12; return _own(_ramp(t,[(10,52,4),(34,108,14),(78,164,28),(128,204,48),(190,236,104)]))
def cob(*_,w=64,h=72): x,y=_xy(w,h); q=(x*7)%1; v=(y*10+(np.floor(x*7)%2)*.5)%1; r=np.hypot((q-.5)/.5,(v-.5)/.5); return _own(_ramp(.34+.50*np.sqrt(np.clip(1-r*r*.8,0,1))-.14*(q-.5)-.14*(v-.5)-.20*np.clip((y-.8)/.2,0,1),[(140,74,0),(222,142,0),(255,196,10),(255,222,54),(255,244,150)]))
def tassel(*_,w=32,h=80): x,y=_xy(w,h); u=x*2-1; return _own(_ramp(.52+.24*np.sqrt(np.clip(1-u*u,0,1))-.16*u-.24*np.exp(-(u/.14)**2)+.14*(1-y)+_soft(4,465,w,h)*.16-.24*np.clip((y-.7)/.3,0,1),[(140,86,0),(220,150,4),(255,198,20),(255,222,64),(255,244,150)]))
# --- the feathered serpent ---
# Its feathers, each lapping over the next; above and below fit together.
def plumage(*_,w=120,h=168):
    y,x=np.mgrid[0:h,0:w]; t=np.full((h,w),.10,np.float32); gold=np.zeros((h,w),np.float32); rows,n=4,3; rnd=np.random.default_rng(493); S=rnd.uniform(-.10,.12,(rows,n+2))
    for r in range(rows+1,-2,-1):
        for c in range(-1,n+1):
            cx=(c+.5+(r%2)*.5)*w/n; y0=(r-.62)*h/rows; L=1.66*h/rows; v=(y+.5-y0)/L; half=w/n*.60*np.sin(np.pi*np.clip(v*.88+.12,0,1))**.58; on=(v>0)&(v<1)&(np.abs(x+.5-cx)<half); q=np.where(on,(x+.5-cx)/np.maximum(half,.5),0); s=.58+S[r%rows,(c+(r%2))%(n+1)]+.24*np.sqrt(np.clip(1-q*q,0,1))-.15*q-.42*np.exp(-(q/.07)**2)*(v<.88)+.16*np.exp(-((q+.20)/.08)**2)*(v<.80)-.50*np.clip((np.abs(q)-.80)/.20,0,1)+.05*np.sin((v*11-np.abs(q)*2.6)*2*np.pi)-.34*np.clip(1-v*2.4,0,1); t=np.where(on,s,t); edge=(np.abs(cx-w/2)>w*.30); gold=np.where(on,np.clip((np.where(cx<w/2,-q,q)-.30)/.12,0,1)*edge*np.clip((v-.30)*5,0,1),gold)
    c=_grey(np.clip(t,0,1)); return _out(*_over(c,np.full((h,w),SEAT,np.float32),np.clip(gold,0,1)*.95,_ramp(t-.04,[(90,58,4),(176,124,14),(230,180,44),(252,222,110)]),2/3))
def scroll(*_,w=132,h=66):        # the serpent's foot: a golden scroll beside the stair, the seat's stone with a sunk square without
    c,a=_hide(w,h,495,[[(88,0),(88,h)],[(88,20),(w,20)]],.62); c,a=_lay(c,a,_paths(w,h,[[(108,34),(108,54),(w-3,54)]],7)*0,GOLD,496); x,y=np.mgrid[0:h,0:w][1],np.mgrid[0:h,0:w][0]; q=np.maximum(np.abs(x-109),np.abs(y-42)); c=c*(1-.5*np.exp(-((q-11)/1.6)**2)-.16*(q<10))[...,None]
    return _out(*_lay(c,a,_rope(w,h,[(80,58),(10,58),(10,10),(72,10),(72,42),(38,42),(38,29)],13.5),GOLD,497,.70))
# --- pots, tablets, wood ---
def _jar(body,band,sq,seed,w=168,h=112):
    x,y=_xy(w,h); t=.62+.05*np.sin(2*np.pi*x*2+.6)+_soft(11,seed,w,h)*.14+_soft(4,seed+1,w,h)*.07-.30*np.clip((y-.76)/.24,0,1); c=_ramp(t,body); m=((y>.30)&(y<.66)).astype(np.float32); c=c*(1-m[...,None])+_ramp(t+.04,band)*m[...,None]; q=(x*8)%1; k=((np.abs(q-.5)<.26)&(np.where((x*8).astype(int)%2==0,y<.46,y>.50))&(m>0)).astype(np.float32); c=c*(1-_blur(k,.5)[...,None])+_ramp(t-.06,sq)*_blur(k,.5)[...,None]; e=np.exp(-((y-.30)/.012)**2)+np.exp(-((y-.66)/.012)**2)+np.exp(-((y-.12)/.014)**2); return _own(c*(1-.45*np.clip(e,0,1))[...,None])
ORANGE=[(96,30,6),(158,62,18),(206,98,36),(230,132,62),(248,184,120)]
def pot(*_): return _jar(ORANGE,[(140,80,10),(204,136,24),(242,184,52),(252,214,102)],[(40,64,30),(78,108,54),(118,150,82),(160,188,120)],501)
def pot2(*_): return _jar(CREAM,CREAM,RED,505)
def tablet(*_,w=100,h=104): # burnt clay, day signs pressed into it
    x,y=_xy(w,h); H=np.zeros((h,w),np.float32); L=[]; r=np.random.default_rng(7)
    def f(d,k):
        for i in range(2):
            for j in range(2):
                X,Y=(11+i*41)*k,(12+j*42)*k; s=36*k; W=int(3*k); d.rounded_rectangle([X,Y,X+s,Y+s],radius=7*k,outline=255,width=W); q=(i*2+j)%4
                if q==0: d.ellipse([X+s*.28,Y+s*.24,X+s*.72,Y+s*.62],outline=255,width=W); d.line([(X+s*.2,Y+s*.78),(X+s*.8,Y+s*.78)],fill=255,width=W)
                elif q==1: d.line([(X+s*.22,Y+s*.34),(X+s*.62,Y+s*.34),(X+s*.62,Y+s*.68),(X+s*.34,Y+s*.68),(X+s*.34,Y+s*.52)],fill=255,width=W)
                elif q==2: d.line([(X+s*.5,Y+s*.14),(X+s*.5,Y+s*.86)],fill=255,width=W); [d.ellipse([X+s*a-2.4*k,Y+s*b-2.4*k,X+s*a+2.4*k,Y+s*b+2.4*k],fill=255) for a in (.27,.73) for b in (.32,.66)]
                else: [d.line([(X+s*.22,Y+s*b),(X+s*.78,Y+s*b)],fill=255,width=W) for b in (.30,.50,.70)]
    m=_mask(w,h,f); e=np.minimum(np.minimum(x*w,w-x*w),np.minimum(y*h,h-y*h)); t=.60+_soft(12,511,w,h)*.16+_soft(3,512,w,h)*.08-.40*np.clip(1-e/4,0,1)-.52*m+.30*np.clip(_roll(m,2,2)-m,0,1); return _own(_ramp(t,[(92,38,18),(160,78,42),(208,116,68),(232,150,100),(250,198,154)]))
def _wood(w,h,seed): x,y=_xy(w,h); return .52+.16*np.sin((x*w*.9+_soft(20,seed,w,h)*16)*1.1)*.5+_soft(3,seed+1,w,h)*.10+np.asarray(Image.fromarray((np.random.default_rng(seed).random((max(2,h//24),w))*255).astype(np.uint8)).resize((w,h),Image.BICUBIC),np.float32)/255*.24-.12
WOOD=[(48,24,8),(104,60,26),(156,98,50),(200,138,80),(236,184,124)]
def _shingles(w,h,seed,n=6): x,y=_xy(w,h); q=np.minimum((x*n)%1,1-(x*n)%1)*w/n; i=np.floor(x*n); r=np.random.default_rng(seed).uniform(-.09,.09,n+1)[i.astype(int)]; return _wood(w,h,seed)+r-.44*np.clip(1-q/1.7,0,1)+.10*np.exp(-((q-2.8)/1.2)**2)-.40*np.clip(.16-y,0,1)/.16-.34*np.clip((y-.94)/.06,0,1)+.12*np.exp(-((y-.88)/.03)**2)
def shingle(*_,w=156,h=52): return _own(_ramp(_shingles(w,h,521),[(48,20,4),(118,62,20),(178,106,42),(214,146,70),(244,196,124)]))
def shingle2(*_,w=78,h=52): return _seat(np.clip(.34+.62*_shingles(w,h,525,3),0,1))
def redwood(*_,w=150,h=30): x,y=_xy(w,h); g=_wood(h,w,529).T; e=np.minimum(y,1-y)*h; return _seat(np.clip(.36+.60*g-.30*np.clip(1-e/2,0,1)+.10*np.exp(-((y-.16)/.07)**2),0,1))
def jade(*_,w=44,h=44): return _own(_ramp(_stone(w,h,JADE,533,.56,.5,5)+.18*np.exp(-((np.mgrid[0:h,0:w][1]-13)/5.)**2-((np.mgrid[0:h,0:w][0]-12)/4.)**2),JADE))
# Plaster under a pale wash; a feather on an arrow's end.
def plaster(*_,w=132,h=96): r=np.random.default_rng(541); m=_mask(w,h,lambda d,k:[d.arc([(a-s)*k,(b-s)*k,(a+s)*k,(b+s)*k],q,q+60,fill=255,width=int(1.1*k)) for a,b,s,q in zip(r.uniform(4,w-4,34),r.uniform(4,h-4,34),r.uniform(5,14,34),r.uniform(0,360,34))]); return _own(_ramp(.69+_soft(22,542,w,h)*.22+_soft(6,543,w,h)*.10+_soft(3,544,w,h)*.05-.13*m+.10*np.clip(_roll(m,1,1)-m,0,1),CREAM))
def fletch(*_,w=16,h=36): x,y=_xy(w,h); u=x*2-1; return _seat(np.clip(.70-.30*np.exp(-(u/.18)**2)+.08*np.sin((y*7-np.abs(u)*1.4)*2*np.pi)-.12*u,0,1))
# A wall of clay, smoothed by hand.
def daub(*_,w=128,h=80): x,y=_xy(w,h); return _own(_ramp(.55+.05*np.sin(2*np.pi*(x*2+.1))+_soft(20,551,w,h)*.18+_soft(5,552,w,h)*.12+_soft(2,553,w,h)*.05-.16*np.clip((y-.8)/.2,0,1),[(86,38,16),(148,76,38),(194,112,62),(220,148,92),(240,186,132)]))
_set(_pale,'bl',[(84,60),(78,60),(70,60),(60,60)],601); _set(_pale,'rim',[(96,30),(84,30),(76,30),(68,30)],651,base=.68,deep=.48,edge=3.)
_set(lambda t:_seat(.14+.80*t),'green',[(60,56),(66,56),(54,56),(72,56)],701,base=.62,deep=.46); _set(lambda t:_seat(.20+.80*t),'gslab',[(80,28),(72,28),(86,28),(64,28)],751,base=.66,deep=.44,edge=3.)
_set(_red,'red',[(84,52),(74,52),(66,52),(78,52)],801,base=.56,deep=.46); _set(_red,'rslab',[(100,30),(88,30),(76,30)],851,base=.62,deep=.42,edge=3.)
def strawtop(*_,w=132,h=64):
    x,y=_xy(w,h); n=22; r=np.random.default_rng(561); L=r.uniform(-.10,.16,n); S=r.uniform(-.12,.12,n); i=(x*n).astype(int)%n; u=((x*n)%1)*2-1; t=.62+S[i]+.20*np.sqrt(np.clip(1-u*u,0,1))-.14*u-.62*np.clip((y-.30-L[i])/.70,0,1)-.34*np.clip((np.abs(u)-.72)/.28,0,1)+.14*np.exp(-((y-.05)/.05)**2); return _own(_ramp(t+_soft(3,562,w,h)*.10,[(52,26,6),(134,80,22),(206,142,54),(244,196,104),(255,232,166)]))
# Golden relief on pale stone: a stepped hook as it ends a terrace, and the box an agave grows in.
def _goldon(w,h,L,t,ground,seed): m=_paths(w,h,L,t); g=ground*(1-.42*np.clip(_roll(_blur(m,2.),2,2)-m,0,1)-.30*np.clip(_blur(m,1.6)-m,0,1)*2)[...,None]; return _own(g*(1-m[...,None])+_ramp(_raise(w,h,m,seed,.68,.2),GOLD)*m[...,None])
def ghook(*_,w=84,h=74): return _goldon(w,h,[[(78,9),(9,9),(9,64),(46,64),(46,36),(28,36)]],15,_ramp(np.clip(_hewn(w,h,671,.56,.1),0,1),SAND),673)
def gblock(*_,w=96,h=46): m=_paths(w,h,[[(w-14,34),(w-14,14),(18,14),(18,33),(58,33),(58,25)]],4.2); t=_stone(w,h,GOLD,677,.64,.5,4); return _own(_ramp(t-.60*m+.28*np.clip(_roll(m,2,2)-m,0,1),GOLD))
# --- the feathered serpent's head as it is hewn: its side from the back of the skull (left) to the snout, 64 by 60 of its own units; the snout's and the chin's fronts; its throat ---
def _lay(c,a,m,ramp,seed,hi=.68,alpha=2/3): k=np.clip(_blur(m,2.4)-m,0,1)*2.; c=c*(1-.70*np.clip(k,0,1))[...,None]; h,w=m.shape; e=_blur(m,4.); return _over(c,a,m,_ramp(np.clip(_raise(w,h,m,seed,hi,.2)-.46*np.clip(.74-e,0,1)+np.clip((_roll(e,-2,-2)-_roll(e,2,2))*.55,-.2,.2),0,1),ramp),alpha)
def _rope(w,h,pts,t): return _mask(w,h,lambda d,k:[d.line([(x*k,y*k) for x,y in pts],fill=255,width=int(t*k),joint='curve')]+[d.ellipse([(x-t/2)*k,(y-t/2)*k,(x+t/2)*k,(y+t/2)*k],fill=255) for x,y in pts])
def _hide(w,h,seed,L,base=.64): x,y=_xy(w,h); g=base-.14*y+_soft(12,seed,w,h)*.13+_soft(4,seed+1,w,h)*.08; m=_mask(w,h,lambda d,k:[d.line([(p*k,q*k) for p,q in l],fill=255,width=int(2.2*k),joint='curve') for l in L]); return _grey(np.clip(g-.40*m+.24*np.clip(_roll(m,2,1)-m,0,1),0,1)),np.full((h,w),SEAT,np.float32)
# Scales cut into it, a round edge each, those before lying over those behind; q: how wide one is; turn: which way they point (0 down, 1 to the left).
def _scales(w,h,q,turn=0,seed=731):
    y,x=np.mgrid[0:h,0:w].astype(np.float32); X,Y=(x,y) if not turn else (y,w-x); r=np.random.default_rng(seed); own=r.normal(0,.06,(99,99)); t=np.zeros((h,w),np.float32); done=np.zeros((h,w),bool); row=q*.62
    for i in range(int((w if turn else h)/row)+3,-2,-1):
        cx=(np.floor(X/q-(i%2)*.5)+.5+(i%2)*.5)*q; d=np.hypot(X-cx,(Y-(i-1)*row)*.92)/(q*.5); on=(d<1.06)&(Y>=(i-1)*row-1)&~done; j=(np.floor(cx/q)).astype(int)%99
        t=np.where(on,own[i%99][j]+.16*np.exp(-((d-.70)/.16)**2)-.50*np.clip((d-.80)/.24,0,1)-.10*np.clip(.5-d,0,1),t); done|=on
    return t
def snake(*_,w=176,h=165):
    X=lambda u:(u+30)/64*w; Y=lambda v:(60-v)/60*h; P=lambda l:[(X(u),Y(v)) for u,v in l]
    c,a=_hide(w,h,701,[P(l) for l in ([(16,60),(16,38)],[(16,45),(8,41),(-4,41)])]); x,y=_xy(w,h); k=np.clip((.66-x)*16,0,1); c=np.clip(c+(_scales(w,h,21,1)*k)[...,None],0,1); c=np.clip(c-(.30*np.exp(-((x-.72-.05*np.sin(y*9))/.012)**2)+.24*np.exp(-((x-.88-.03*np.sin(y*11))/.010)**2))[...,None]*(y<.44)[...,None],0,1)
    c,a=_lay(c,a,_rope(w,h,P([(36,36),(12,37),(-6,33),(-12,27),(-12,14),(-6,9.4),(36,10)]),6.4*2.7),GOLD,703,.70)
    c,a=_lay(c,a,_rope(w,h,P([(8,56),(-12,56),(-20,50),(-22,40),(-22,30)]),9.5*2.7),GOLD,705,.70); c,a=_lay(c,a,_rope(w,h,P([(-12,48),(-12,41)]),5.*2.7),GOLD,707,.70)
    return _out(c,a)
# The top of its skull, the snout above: plates down the middle, scales at both sides.
def crown(*_,w=112,h=150):
    x,y=_xy(w,h); X=np.abs(x*2-1); c,a=_hide(w,h,741,[[(w*(.5-s*.17),0),(w*(.5-s*.15),h*.30),(w*(.5-s*.20),h*.62),(w*(.5-s*.13),h)] for s in (-1,1)]+[[(w*(.5-s*.5),h*.20),(w*(.5-s*.16),h*.30)] for s in (-1,1)],.62); k=np.clip((X-.42)*9,0,1)*np.clip((y-.26)*12,0,1); t=_scales(w,h,20,0,743)*k; row=np.abs((y*7)%1-.5)*2; t=t-.44*np.clip((row-.80)/.2,0,1)*(1-np.clip((X-.30)*12,0,1))+.16*np.exp(-((row-.66)/.12)**2)*(X<.3); return _out(np.clip(c+t[...,None],0,1),a)
def _nostrils(c,w,h,y0,s): y,x=np.mgrid[0:h,0:w]+.5; r=np.hypot(np.abs(x-w/2)-s,y-y0); c=c*(1-.9*np.clip(7.4-r,0,1))[...,None]; return np.clip(c+(.22*np.clip(1-np.abs(r-10)/2.6,0,1))[...,None],0,1)
def muzzle(*_,w=104,h=58): c,a=_hide(w,h,711,[[(w/2,0),(w/2,38)],[(4,34),(30,30),(w/2,36),(w-30,30),(w-4,34)]],.72); c=_nostrils(c,w,h,17,25); return _out(*_lay(c,a,_rope(w,h,[(-6,48),(w+6,48)],15),GOLD,713,.70))
def chin(*_,w=104,h=38): c,a=_hide(w,h,715,[[(w/2,18),(w/2,h)]],.66); return _out(*_lay(c,a,_rope(w,h,[(-6,8),(w+6,8)],14),GOLD,717,.70))
def throat(*_,w=56,h=48): x,y=_xy(w,h); X=np.abs(x*2-1); Q=np.abs(y*2-1); e=np.maximum(X,Q); return _own(_ramp(.14+.55*np.clip((e-.45)/.55,0,1)+_soft(6,719,w,h)*.12,[(26,6,4),(110,22,16),(198,62,46),(236,120,98)]))
def tongue(*_,w=60,h=40): x,y=_xy(w,h); return _own(_ramp(.62+.10*np.sin(y*9)-.34*np.exp(-((x-.5)/.05)**2)+_soft(6,721,w,h)*.14-.2*np.clip((np.abs(x-.5)-.40)/.1,0,1),[(90,14,10),(176,44,34),(228,92,76),(248,150,130)]))
def snakeye(*_,w=44): y,x=np.mgrid[0:w,0:w]+.5; r=np.hypot(x-w/2,y-w/2)/(w/2); c=_ramp(np.where(r<.78,.92-.25*r,.55+.5*(1-r)),CREAM); c=c*(1-.92*np.clip((.42-r)*9,0,1))[...,None]*(1-.55*np.exp(-((r-.82)/.07)**2))[...,None]; g=np.hypot(x-w*.43,y-w*.40)<w*.055; c=np.where(g[...,None],1,c); return _own(c.astype(np.float32))
# What the cards paint for paper and the game's sun bleaches: a little deeper.
def _deep(n,k): return lambda made,*_:(np.clip(made[n][0],0,1)**k,made[n][1])
straw,thatch0,thatch1=[_deep(n,1.35) for n in ('straw','thatch0','thatch1')]
