# What the Egyptians' cards show too small to be cut out, painted anew at the size it is needed: the winged sun, papyrus and
# lotus on linen, the capitals and shafts of their columns, glazed stripes under a cornice, jars, the date palm.
# (paint.py and paintgreek.py have what every people shares.) Blue is the seat's colour, turquoise their own.
import numpy as np
from paint import _soft,_ramp,_own
from paintgreek import _mask,_blur,_roll,_relief,_gilt,_blue,_over,_out,_gild,_seg,_curve,_groove,GOLD,GRIF,SEAT,S
TEAL=[(6,60,62),(16,104,100),(34,146,136),(84,190,174),(176,234,218)]; LINEN=[(146,98,48),(202,154,92),(238,204,146),(251,229,184),(255,243,212)]; SAND=[(116,66,22),(178,118,48),(224,168,86),(246,204,130),(255,230,176)]; LEAF=[(22,48,10),(52,96,22),(98,146,36),(150,186,62),(206,222,120)]; CLAY=[(92,50,14),(158,102,40),(212,158,78),(238,192,114),(250,224,164)]
def _teal(w,h,seed,g=.52,rough=.16): return _ramp(g+_soft(13,seed,w,h)*rough+_soft(4,seed+1,w,h)*rough*.6,TEAL)
# A leaf or petal from its foot (x,y): g: the way it points (0 up, clockwise), l long, r half its width; round: a petal with a broad round end, else a pointed leaf. Its outline.
def _leaf(x,y,g,l,r,round_=0,bend=0.,n=16):
    P=[]; u,v=(np.sin(g),-np.cos(g)),(np.cos(g),np.sin(g))
    for s in (1,-1):
        for i in range(n+1):
            t=i/n if s>0 else 1-i/n; q=np.sin(np.pi*np.clip(t,0,1)**(1.15 if not round_ else 1))**.8 if not round_ else (.16+.84*t**1.25)*np.sqrt(max(0,1-max(0,(t-.80)/.20)**2.4)); k=bend*l*t*t
            P.append((x+u[0]*l*t+v[0]*(s*r*q+k),y+u[1]*l*t+v[1]*(s*r*q+k)))
    return P
def _poly(w,h,P): return _mask(w,h,lambda d,k:d.polygon([(a*k,b*k) for a,b in P],fill=255))
# One of them laid on: col: 'teal', 'blue' (the seat's), 'gold' or a ramp; lit from the top left, a paler edge.
def _lay(c,a,P,col,g=.56,seed=5,rib=None):
    h,w=a.shape; m=_poly(w,h,P); e=_relief(m,1.3,.9); t=g+e+_soft(5,seed,w,h)*.12
    if rib: t=t-.20*_mask(w,h,lambda d,k:d.line([(rib[0]*k,rib[1]*k),(rib[2]*k,rib[3]*k)],fill=255,width=max(1,int(1.1*k))))
    if isinstance(col,str) and col=='blue': q=np.clip(t*.62+.26,0,1); return _over(c,a,m,np.dstack([q,q,q]),SEAT)
    return _over(c,a,m,_ramp(t,TEAL if isinstance(col,str) and col=='teal' else GOLD if isinstance(col,str) else col),1. if isinstance(col,str) and col=='gold' else 2/3)
def _linen(w,h,seed,folds=1.5,deep=.07): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; t=.76+_soft(12,seed,w,h)*.14+_soft(3,seed+1,w,h)*.07+deep*np.sin(u*2*np.pi*folds+v*1.2+seed)*(.4+.6*v)-.16*np.clip(.07-v,0,1)/.07; return _ramp(t,LINEN),np.full((h,w),2/3,np.float32)
# The papyrus in flower: five petals of a fan on a stem. The lotus: pointed leaves out of one point. The reed: slim leaves on a stem.
def papyrus(c,a,x,y,s,cols=('teal',)*5,stem='teal'):
    c,a=_lay(c,a,[(x-.10*s,y),(x+.10*s,y),(x+.055*s,y+.62*s),(x-.055*s,y+.62*s)],stem,.5)
    for i,g in enumerate((-1.12,1.12,-.56,.56,0)): c,a=_lay(c,a,_leaf(x,y+.05*s,g,.60*s,.20*s,1),cols[i],.56,31+i)
    return _lay(c,a,_leaf(x,y+.10*s,0,.24*s,.13*s,1),'gold',.5)
def lotus(c,a,x,y,s,cols=('teal','blue')):
    for i,(g,l,r) in enumerate(((-1.18,.80,.150),(1.18,.80,.150),(-.74,.80,.155),(.74,.80,.155),(-.36,.82,.150),(.36,.82,.150),(0,.92,.165))): q=_leaf(x,y,g,l*s,r*s,0,-.10*np.sign(g)); c,a=_lay(c,a,q,cols[(i//2)%2],.56,41+i,(x,y,x+np.sin(g)*l*s*.6,y-np.cos(g)*l*s*.6))
    return c,a
def reed(c,a,x,y,s,col='teal'):
    c,a=_lay(c,a,[(x-.05*s,y),(x+.05*s,y),(x+.07*s,y+.44*s),(x-.07*s,y+.44*s)],col,.5); c,a=_lay(c,a,_leaf(x,y+.12*s,0,.14*s,.14*s,1),'gold',.5)
    for i,(g,l) in enumerate(((-1.20,.52),(1.20,.52),(-.80,.62),(.80,.62),(-.40,.72),(.40,.72),(0,.86))): c,a=_lay(c,a,_leaf(x,y,g,l*s,.105*s,0,-.12*np.sign(g)),col,.56,51+i)
    return c,a
# A hem of gold with a fringe under it, or in another colour; from y to the lower edge.
def _hem(c,a,y,n,col='gold',inset=.8):
    h,w=a.shape; m=_mask(w,h,lambda d,k:[d.rectangle([0,y*k,w*k,(y+(h-y)*.34)*k],fill=255)]+[d.rounded_rectangle([(i*w/n+inset)*k,(y+(h-y)*.42)*k,((i+1)*w/n-inset)*k,(h-.6)*k],radius=2*k,fill=255) for i in range(n)]); c=c*(1-.42*np.clip((np.mgrid[0:h,0:w][0]>y)*1.-m,0,1))[...,None]
    if col=='gold': return _gild(c,a,m)
    t=.60+_relief(m,1.1,1.0)+_soft(3,77,w,h)*.2; return _over(c,a,m,np.dstack([t,t,t]) if col=='blue' else _ramp(t,LINEN),SEAT if col=='blue' else 2/3)
# Banners: the town's (a fan of turquoise), the barracks' (blue and turquoise, a blue fringe), the temple's (a reed under a blue head).
def ban0(*_,w=76,h=156): c,a=_linen(w,h,201); c,a=papyrus(c,a,w/2,h*.50,w*.66); return _out(*_hem(c,a,h*.865,9))
def ban1(*_,w=84,h=152): c,a=_linen(w,h,205); c,a=papyrus(c,a,w/2,h*.50,w*.74,('blue','blue','teal','teal','blue')); return _out(*_hem(c,a,h*.79,11,'blue'))
def ban2(*_,w=76,h=162):
    c,a=_linen(w,h,209,1.2,.05); q=_mask(w,h,lambda d,k:[d.rectangle([0,h*.10*k,4*k,h*.87*k],fill=255),d.rectangle([(w-4)*k,h*.10*k,w*k,h*.87*k],fill=255),d.rectangle([0,h*.135*k,w*k,h*.185*k],fill=255),d.rectangle([0,h*.835*k,w*k,h*.865*k],fill=255)]); c,a=_over(c,a,q,_teal(w,h,211),2/3); b=_mask(w,h,lambda d,k:d.rectangle([0,0,w*k,h*.135*k],fill=255)); c,a=_over(c,a,b,_blue(w,h,.62,213),SEAT); c,a=reed(c,a,w/2,h*.56,w*.52); return _out(*_hem(c,a,h*.875,8))
# Wide cloths: the lotus over the stable's stalls and on the farm's rails, three fans, a narrow one with a lotus for the academy's sides, a striped one.
def lin0(*_,w=176,h=72): c,a=_linen(w,h,221,3,.08); c,a=lotus(c,a,w/2,h*.80,h*.76); q=_mask(w,h,lambda d,k:[d.rectangle([x*w*k,0,(x*w+4)*k,h*.86*k],fill=255) for x in (.05,.93)]); c,a=_over(c,a,q,_teal(w,h,223),2/3); return _out(*_hem(c,a,h*.86,30,'linen',.5))
def lin1(*_,w=84,h=156): c,a=_linen(w,h,225,1.4,.05); c,a=reed(c,a,w/2,h*.66,w*.62,'blue'); return _out(*_hem(c,a,h*.875,8))
def lin2(*_,w=104,h=76): c,a=_linen(w,h,227,1.6,.06); c,a=lotus(c,a,w/2,h*.70,h*.60); return _out(*_hem(c,a,h*.84,18,'linen',.5))
def lin3(*_,w=184,h=72):
    c,a=_linen(w,h,229,3.4,.07)
    for i in (0,1,2): c,a=papyrus(c,a,w*(i+.5)/3,h*.46,h*.52)
    return _out(*_hem(c,a,h*.80,22))
def lin4(*_,w=72,h=132):
    c,a=_linen(w,h,231,1.6,.10); b=_mask(w,h,lambda d,k:[d.rectangle([0,h*t*k,w*k,h*(t+.035)*k],fill=255) for t in (.74,.80,.86)]); return _out(*_over(c,a,b,_blue(w,h,.62,233),SEAT))
def linen(*_,w=120,h=112): return _out(*_linen(w,h,235,1,.03))
# The great papyrus of the archers' roof, on the same linen.
def fan(*_,w=216,h=150):
    c,a=_linen(w,h,235,1,.03); x,y=w/2,h*.90
    for i,(g,l,r) in enumerate(((-1.06,.98,.15),(1.06,.98,.15),(-.56,.84,.15),(.56,.84,.15),(0,.86,.17))): c,a=_lay(c,a,_leaf(x,y,g,l*h*.84,r*h*.84,1),('blue','blue','teal','teal','blue')[i],.56,61+i,(x,y,x+np.sin(g)*l*h*.62,y-np.cos(g)*l*h*.62))
    return _out(*_lay(c,a,[(x-11,h*.985),(x+11,h*.985),(x+7,y-8),(x-7,y-8)],'teal',.5))
# The winged sun: long feathers under a strong edge, short ones over their roots, all gilt or the short ones of turquoise. Its disc is laid on by itself.
def _wings(w,h,glaze):
    t=np.full((h,w),.0,np.float32); M=np.zeros((h,w),bool); G=np.zeros((h,w),bool); y,x=np.mgrid[0:h,0:w]; y=(y+.5)/h
    for s in (-1,1):
        X=(((x+.5)/w)*2-1)*s; E=_curve([(.10,.40),(.34,.02),(.62,.20),(.985,.10)],160); at=lambda q:E[int(round(np.clip(q,0,1)*159))]
        def feather(a,b,r,lum,g=False):
            nonlocal t,M,G; u,d=_seg(X*2.45,y,(a[0]*2.45,a[1]),(b[0]*2.45,b[1])); half=r*np.clip(.70+.5*u,0,1)*np.sqrt(np.clip(1-np.clip((u-.84)/.16,0,1)**2,0,1)); on=(u>-.05)&(u<1)&(np.abs(d)<half)&(X>.02); q=np.where(on,d/np.maximum(half,1e-4),0)
            t=np.where(on,lum+.24*np.sqrt(np.clip(1-q*q,0,1))-.17*q*s-.48*np.clip((np.abs(q)-.74)/.26,0,1)-.14*np.exp(-(q/.10)**2),t); M|=on; G=np.where(on,g,G)
        T=[(.985,.20),(.955,.36),(.89,.52),(.80,.66),(.69,.78),(.565,.87),(.435,.93),(.31,.955),(.20,.94)]; n=len(T)
        for i in range(n-1,-1,-1): feather(at(.93-.90*i/(n-1)),T[i],.082,.42)
        for i in range(6,-1,-1): p=at(.84-.80*i/6); b=np.array(T[min(n-1,int(round(i*(n-1)/6)))]); feather(p,p+(b-p)*.56,.090,.50,glaze)
        D=np.stack([np.hypot((X-p)*2.45,y-q) for p,q in E]); k=D.argmin(0); d=D.min(0); r=.085*(1-.30*k/159); on=(d<r)&(X>.0); t=np.where(on,.64+.30*np.sqrt(np.clip(1-(d/r)**2,0,1))-.20*(y-E[k,1])/r-.40*np.clip((d/r-.76)/.24,0,1),t); M|=on; G&=~on
    for i in (-1,1,0): u=((x+.5)/w-.5-i*.030)*w/h; on=(np.abs(u)<.065)&(y>.72)&(y<.99-.05*abs(i)); t=np.where(on,.50+.28*np.sqrt(np.clip(1-(u/.065)**2,0,1))-.3*np.clip((y-.94)/.05,0,1),t); M|=on; G&=~on
    c=_ramp(t+_soft(5,97,w,h)*.05,GOLD); return np.where(G[...,None],_ramp(t*.86+.02,TEAL),c).astype(np.float32),np.where(G,2/3,1).astype(np.float32),(M|((np.hypot((x+.5-w/2)/h,y-.46))<.30),56)
def wings(*_,w=264,h=108): return _wings(w,h,False)
def wings2(*_,w=264,h=108): return _wings(w,h,True)
def disc(*_,w=80):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); t=.60-.20*(X+Y)*.7*np.clip(r*1.4,0,1)+.30*np.exp(-((X+.30)**2+(Y+.34)**2)/.05)-.46*np.exp(-((r-.79)/.035)**2); t=np.where(r>.82,.70-.18*(X+Y)-.4*np.clip((r-.95)*16,0,1),t); return _ramp(t+_soft(6,99,w,w)*.06,GOLD),np.ones((w,w),np.float32)
# The capitals, two leaves wide and laid round: leaves of turquoise between gilt ones, the papyrus of the archers' columns, one in the seat's colour. Their rim is gilt, its own shape.
def _capital(col,w=80,h=72,seed=71,ground=GOLD,tip=.10):
    c=_ramp(.50+_soft(6,seed,w,h)*.12-.22*np.mgrid[0:h,0:w][0]/h,ground); a=np.full((h,w),1. if ground is GOLD else 2/3,np.float32)
    for x in (0,w/2,w): c,a=_lay(c,a,_leaf(x,h*1.02,0,h*.84,w*.115),'gold' if ground is GOLD else SAND,.74,seed)
    for x in (w*.25,w*.75):
        P=_leaf(x,h*1.04,0,h*(1.04-tip),w*.215); m=_blur(_poly(w,h,P),.5); c,a=_over(c,a,m,_ramp(np.full((h,w),.86,np.float32),GOLD),1.); c,a=_lay(c,a,_leaf(x,h*1.04,0,h*(1.04-tip)-6,w*.170),col,.55,seed+2,(x,h,x,h*.34))
    return _out(c,a)
def cap(*_): return _capital('teal')
def cap2(*_): return _capital([(24,62,24),(52,104,48),(92,146,76),(150,186,110),(214,226,164)],seed=75)
def cap3(*_): return _capital('blue',seed=79)
# A smooth column with soft flutes, and one like a bundle of papyrus stalks; both fit together at the sides.
def shaft(*_,w=96,h=80,n=5,ramp=LINEN): y,x=np.mgrid[0:h,0:w]; p=((x+.5)/w*n)%1; return _own(_ramp(.74-.24*np.exp(-(np.minimum(p,1-p)/.09)**2)+.08*np.cos((p-.38)*2*np.pi)+_soft(9,241,w,h)*.12+_soft(3,242,w,h)*.06,ramp))
def shaft2(*_): return shaft(ramp=[(112,60,16),(170,108,42),(214,154,74),(234,184,104),(246,212,148)])
def bundle(*_,w=96,h=80,n=4): y,x=np.mgrid[0:h,0:w]; p=((x+.5)/w*n)%1; b=np.sqrt(np.clip(1-(2*p-1)**2,0,1)); return _own(_ramp(.14+.62*b-.14*(p-.5)+_soft(8,245,w,h)*.12+_soft(3,246,w,h)*.07,[(14,40,34),(34,92,74),(70,140,108),(126,186,146),(196,226,190)]))
# Glazed stripes under a cornice, blue and turquoise, no two alike.
def cav(*_,w=150,h=56):
    r=np.random.default_rng(17); x0=0.; c=np.zeros((h,w,3),np.float32); a=np.full((h,w),2/3,np.float32); T=_teal(w,h,251,.46); B=_blue(w,h,.60,253,.18); y,x=np.mgrid[0:h,0:w]; i=0
    while x0<w-1:
        b=r.uniform(7.5,12); b=w-x0 if w-x0-b<7 else b; m=((x+.5>=x0)&(x+.5<x0+b)); u=(x+.5-x0)/b; l=(.80+.34*np.sqrt(np.clip(1-(2*u-1)**2,0,1))-.62*np.clip(1-np.minimum(u,1-u)*b/1.3,0,1))*r.uniform(.84,1.1); blue=i%2==0; c=np.where(m[...,None],(B if blue else T)*l[...,None],c); a=np.where(m,SEAT if blue else 2/3,a); x0+=b; i+=1
    return _out(c*(1-.42*np.clip(1-y/h*4.5,0,1)[...,None]),a)
# The runner on the steps, one tread long: turquoise, gilt and dark along its sides.
def runner(*_,w=108,h=52):
    c=_teal(w,h,261,.52,.20); a=np.full((h,w),2/3,np.float32); u=(np.mgrid[0:h,0:w][1]+.5)/w; e=np.minimum(u,1-u); d=((e>.045)&(e<.075))|((e>.155)&(e<.185)); c=np.where((e<.045)[...,None],c*.8,c); c=np.where(d[...,None],np.array([14,44,66],np.float32)/255,c); g=((e>=.075)&(e<=.155)); c=np.where(g[...,None],_ramp(.62+_soft(4,263,w,h)*.25,GOLD),c); return _out(c,np.where(g,1.,a))
# Jars, all the way round: a zigzag of turquoise edged with gold, plain clay, lozenges in the seat's colour. The bowl of the temple's fires.
def _side(w,h,seed,ramp=CLAY): y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; return _ramp(.78-.36*np.clip((v-.68)/.32,0,1)**1.3-.20*np.clip((.20-v)/.10,0,1)*np.clip((v-.02)*20,0,1)+_soft(11,seed,w,h)*.12+_soft(4,seed+1,w,h)*.07+.03*np.sin(v*70),ramp),np.full((h,w),2/3,np.float32)
def _zig(d,k,w,h,n,lo,hi,base): d.polygon([(p*k,q*k) for i in range(n) for p,q in ((i*w/n,h*lo),((i+.5)*w/n,h*hi))]+[(w*k,h*lo*k),(w*k,h*base*k),(0,h*base*k)],fill=255)
def jar(*_,w=168,h=112):
    c,a=_side(w,h,271); n=7; Z=lambda o:_mask(w,h,lambda d,k:_zig(d,k,w,h,n,.50+o,.31+o,.66)); g=Z(0); c,a=_over(c,a,g,_ramp(.66+_relief(g,1.2,.9),GOLD),1.); m=Z(.055)*(np.mgrid[0:h,0:w][0]<h*.625); c,a=_over(c,a,m,_teal(w,h,273),2/3); r=_mask(w,h,lambda d,k:d.rectangle([0,h*.17*k,w*k,h*.225*k],fill=255)); return _out(*_over(c,a,r,_teal(w,h,275),2/3))
def jar1(*_,w=120,h=96): return _out(*_side(w,h,277))
def jar2(*_,w=168,h=112):
    c,a=_side(w,h,281); n=8
    for i in range(n): x=(i+.5)*w/n; c,a=_lay(c,a,[(x,h*.36),(x+w/n*.42,h*.44),(x+w/n*.42,h*.58),(x,h*.68),(x-w/n*.42,h*.58),(x-w/n*.42,h*.44)],'blue',.50,283+i)
    return _out(c,a)
def bowl(*_,w=128,h=56):
    c=_blue(w,h,.46,291,.16)*(1.10-.34*np.mgrid[0:h,0:w][0]/h)[...,None]; a=np.full((h,w),SEAT,np.float32); n=8; m=_mask(w,h,lambda d,k:d.line([(p*k,q*k) for i in range(n+1) for p,q in ((i*w/n,h*.72),((i+.5)*w/n,h*.30))],fill=255,width=int(3.4*k),joint='curve')); return _out(*_gild(c,a,m))
# A round shield in the seat's colour, a gilt rim and boss.
def shield(*_,w=104):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); c=_blue(w,w,.60,295,.12)*(1-.14*(X+Y)-.22*np.exp(-((r-.42)/.06)**2)+.12*np.cos(r*30))[...,None]; a=np.full((w,w),SEAT,np.float32); g=_ramp(.62-.20*(X+Y)*np.where(r<.4,1.6,1)+.25*np.exp(-((X+.10)**2+(Y+.12)**2)/.012)+_soft(6,297,w,w)*.06-.4*np.clip((r-.96)*14,0,1),GOLD); return _out(*_over(c,a,((r<.27)|(r>.84)).astype(np.float32),g,1.))
# A flower of blue and turquoise that stands on the band of a wall (the Bronze Age's town center); its outline goes round it.
def relief(*_,w=60,h=132):
    c=np.dstack([np.full((h,w),v,np.float32) for v in (.30,.20,.10)]); a=np.full((h,w),2/3,np.float32); x=w/2; c,a=_lay(c,a,[(x-3.4,h*.34),(x+3.4,h*.34),(x+4.4,h),(x-4.4,h)],'teal',.52)
    for i,(g,l) in enumerate(((-.98,.33),(.98,.33),(-.52,.35),(.52,.35),(0,.36))): c,a=_lay(c,a,_leaf(x,h*.385,g,h*l,h*.058,0,-.08*np.sign(g)),('blue','blue','teal','teal','blue')[i],.56,301+i)
    c,a=_lay(c,a,[(x-8,h*.37),(x+8,h*.37),(x+4.6,h*.45),(x-4.6,h*.45)],'gold',.6); m=np.abs(c-np.array([.30,.20,.10],np.float32)).max(-1)>.05; return *_out(c,a),(m,30)
# The date palm: a frond of leaflets, the trunk's rings, the fruit.
def frond(*_,w=176,h=84):
    c=np.dstack([np.full((h,w),v,np.float32) for v in (.10,.22,.04)]); a=np.full((h,w),2/3,np.float32); M=np.zeros((h,w),np.float32); q=lambda t:(w*(.02+.90*t),h*(.62-.34*np.sin(t*np.pi*.80)+.10*t)); n=13
    for i in range(n-1,-1,-1):
        for s in (-1,1):
            t=.10+.84*i/(n-1); p=q(t); l=h*(.30+.36*np.sin(np.pi*(.16+.80*t)))*(1.05 if s>0 else .92); g=np.pi/2+s*(1.02-.62*t)+.18*t; P=_leaf(p[0],p[1],g,l,h*.075,0,.10*s); c,a=_lay(c,a,P,LEAF,.52+.16*(s<0)-.05*(i%2),311+i,(p[0],p[1],p[0]+np.sin(g)*l*.7,p[1]-np.cos(g)*l*.7)); M=np.maximum(M,_poly(w,h,P))
    P=_leaf(*q(.96),np.pi/2+.2,h*.24,h*.07); c,a=_lay(c,a,P,LEAF,.60); M=np.maximum(M,_poly(w,h,P)); m=_mask(w,h,lambda d,k:d.line([(x*k,y*k) for x,y in (q(i/20) for i in range(21))],fill=255,width=int(3.2*k),joint='curve')); c,a=_over(c,a,m,_ramp(.74+_soft(4,319,w,h)*.2,LEAF),2/3); return *_out(c,a),(np.maximum(M,m)>.4,46)
def trunk(*_,w=96,h=64):
    y,x=np.mgrid[0:h,0:w]; v=((y+.5)/h*2+.05*np.sin((x+.5)/w*4*np.pi))%1; u=((x+.5)/w*5+np.floor((y+.5)/h*2)*.5)%1; t=.40+.40*np.clip(v*1.6,0,1)-.52*np.clip((v-.86)/.14,0,1)-.18*np.exp(-(np.minimum(u,1-u)/.06)**2)+_soft(5,321,w,h)*.22; return _own(_ramp(t,[(48,26,8),(98,62,22),(150,102,42),(196,148,72),(226,188,112)]))
def dates(*_,w=72,h=72):
    c=_ramp(np.full((h,w),.12,np.float32),GRIF); a=np.full((h,w),2/3,np.float32)
    for i in range(5):
        for j in range(5): x=(i+.5+(j%2)*.5)*w/5-4; y=(j+.55)*h/5; P=[(x+np.cos(b)*w*.095,y+np.sin(b)*h*.135) for b in np.linspace(0,2*np.pi,14)[:-1]]; c,a=_lay(c,a,P,GRIF,.62+.06*((i*3+j)%3),331+i*5+j)
    return _out(c,a)
# Plaited reeds: the mat over the Bronze Age's roof.
def reeds(*_,w=112,h=96): y,x=np.mgrid[0:h,0:w]; p=((x+.5)/w*12)%1; row=np.floor((y+.5)/h*4); s=((y+.5)/h*4)%1; t=.30+.50*np.sqrt(np.clip(1-(2*p-1)**2,0,1))+_soft(5,341,w,h)*.24-.34*np.exp(-(np.minimum(s,1-s)/.07)**2)+.05*np.cos(row*2.4+np.floor((x+.5)/w*12)); return _own(_ramp(t,[(94,56,14),(156,104,34),(208,154,66),(238,196,108),(252,226,160)]))
# Sandstone in the shade: behind columns, in a court.
def shade(*_,w=96,h=108): y,x=np.mgrid[0:h,0:w]; return _own(_ramp(.44+_soft(20,351,w,h)*.12+_soft(4,352,w,h)*.08-.22*np.clip(1-y/(h*.40),0,1)-.24*np.clip(1-np.abs((y%36)-18)/1.4,0,1)*0-.20*((y%36)<1.5),SAND))
# A glazed tile of the stable's roof in the seat's colour, no two alike, its lower end turned to the light; the blanket over its rail.
def tile(i):
    def f(*_,w=44,h=34):
        y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; r=np.random.default_rng(400+i); t=(.60+r.uniform(-.07,.07))+.16*np.exp(-((u-.34)/.13)**2)-.20*np.clip(.20-v,0,1)/.20-.34*np.clip(1-np.minimum(u,1-u)*9,0,1)+_soft(8,410+i,w,h)*.16+_soft(3,430+i,w,h)*.10; t=np.where(v>.70,t*.74+.10*np.exp(-((v-.74)/.03)**2)*2,t); return _out(np.dstack([t,t,t]),np.full((h,w),SEAT,np.float32))
    return f
def blanket(*_,w=80,h=76):
    c=_blue(w,h,.60,441,.14); a=np.full((h,w),SEAT,np.float32); m=_mask(w,h,lambda d,k:d.line([(5*k,0),(5*k,h*.72*k),(18*k,(h-5)*k),((w-18)*k,(h-5)*k),((w-5)*k,h*.72*k),((w-5)*k,0)],fill=255,width=int(8*k),joint='curve')); c,a=_gild(c,a,m); return *_out(c,a),[0,0,1,0,1,.75,.80,1,.20,1,0,.75]
# The school's stone: a rough slab, the rising sun cut into it.
def stele(*_,w=116,h=162):
    y,x=np.mgrid[0:h,0:w]; t=.60-.16*(y/h)-.10*(x/w)+_soft(26,451,w,h)*.24+_soft(9,452,w,h)*.18+_soft(3,453,w,h)*.12; t=_groove(t,w,h,[(.20,.60),(.5,.605),(.80,.60)],3.4); t=_groove(t,w,h,[(.34,.585),(.36,.50),(.43,.445),(.5,.43),(.57,.445),(.64,.50),(.66,.585)],3.2)
    for g in (-1.12,-.58,0,.58,1.12): r=lambda q:(.5+np.sin(g)*q*h/w,.585-np.cos(g)*q); t=_groove(t,w,h,[r(.205),r(.26),r(.325)],3.4)
    return *_own(_ramp(t,[(66,56,42),(116,100,78),(160,142,114),(198,180,150),(228,214,186)])),[.02,1,.04,.62,.08,.36,.2,.15,.36,.06,.55,.02,.72,.07,.84,.2,.93,.42,.96,.7,.96,1]
# Paving: four large slabs of sandstone, their edges worn round.
def pave(*_,w=144,h=144):
    y,x=np.mgrid[0:h,0:w]; t=np.full((h,w),.70,np.float32); m=np.zeros((h,w),bool)
    for i,(a,b,c,d) in enumerate(((0,0,.56,.47),(.56,0,1,.47),(0,.47,.42,1),(.42,.47,1,1))):
        X=((x+.5)/w-a)/(c-a); Y=((y+.5)/h-b)/(d-b); on=(X>=0)&(X<1)&(Y>=0)&(Y<1); e=np.minimum(np.minimum(X,1-X)*(c-a)*w,np.minimum(Y,1-Y)*(d-b)*h); q=.68+(.05,-.03,.0,.04)[i]-.46*np.exp(-(e/1.5)**2)+.13*np.exp(-((e-3.6)/1.5)**2)*np.where(np.minimum(X*(c-a)*w,Y*(d-b)*h)<=e+.5,1,-.5); t=np.where(on,q,t); m|=on
    return _own(_ramp(t+_soft(15,461,w,h)*.10+_soft(4,462,w,h)*.10,SAND))
# The first cloth, of the Neolithic: coarse flax with one stripe of red ochre, frayed below.
def weft(*_,w=76,h=112):
    c,a=_linen(w,h,471,1.3,.09); y,x=np.mgrid[0:h,0:w]; c=c*(.90+.07*np.sin(x*2.1)*np.sin(y*2.1)+_soft(3,473,w,h)*.16)[...,None]; m=_mask(w,h,lambda d,k:d.rectangle([0,h*.60*k,w*k,h*.76*k],fill=255)); c,a=_over(c,a,m,_ramp(.5+_soft(5,475,w,h)*.24,[(92,30,14),(150,54,26),(188,82,42),(216,120,72),(236,166,120)]),2/3); r=np.random.default_rng(477); L=[(0,0),(1,0)]+[(1-i/12+(.02 if i%2 else 0),float(r.uniform(.93,1) if i%2 else r.uniform(.965,1))) for i in range(13)]; return *_out(c,a),[round(v,4) for p in L for v in p]
# The gilt point of a pyramid: one smooth plate, its edges beaten bright, a fine joint a third of the way up.
def point(*_,w=112,h=96):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; e=np.minimum(u-(1-v)*.5,1-(1-v)*.5-u)*w*.86; t=.66-.10*v+.07*(u-.5)+_soft(13,481,w,h)*.10+_soft(4,483,w,h)*.04+.24*np.exp(-((e-2.4)/1.8)**2)-.20*np.exp(-((e-6.4)/1.5)**2)-.22*np.exp(-((y-h*.62)/1.0)**2)+.14*np.exp(-((y-h*.62-2.4)/1.2)**2)-.16*np.clip((v-.95)*12,0,1); return _ramp(t,GOLD),np.ones((h,w),np.float32)
