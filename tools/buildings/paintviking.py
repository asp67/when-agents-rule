# What the Vikings' cards show too small to be cut out, painted anew at the size it is needed: knotwork, the heads of dragons and
# eagles, ravens on banners and shields, an owl, turf, rune stones, lattices. (paint.py has what every people shares, paintgreek.py the tools.)
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from paint import _soft,_ramp,_own
from paintgreek import _mask,_blur,_roll,_relief,_gilt,_blue,_over,_cloth,_gild,_out,_groove,_curve,_seg,GOLD,SEAT
CARVED=[(58,24,8),(124,60,20),(186,104,36),(226,148,62),(250,198,116)]; RICH=[(80,40,8),(148,84,16),(208,136,34),(240,184,72),(255,226,142)]; DARKW=[(28,14,6),(52,28,12),(84,48,22),(118,72,36)]; STONE=[(58,52,46),(112,102,92),(160,148,134),(204,192,176),(236,226,210)]
# Strands that go over and under each other. strands: lists of points (x, y, z), z: which one lies above. r: half a strand's width.
# Back come how light each place is, and where there is a strand at all.
def _weave(w,h,strands,r,edge=1.7,pieces=10,twin=0.):
    y,x=np.mgrid[0:h,0:w]; x=x+.5; y=y+.5; best=np.full((h,w),-9.,np.float32); t=np.zeros((h,w),np.float32); m=np.zeros((h,w),bool)
    for s in strands:
        s=np.asarray(s,np.float32); n=len(s); cut=np.linspace(0,n-1,pieces+1).astype(int)
        for a,b in zip(cut,cut[1:]):
            q=s[max(0,a-4):b+5]; lo=q.min(0)-r-3; hi=q.max(0)+r+3; X0,X1,Y0,Y1=max(0,int(lo[0])),min(w,int(hi[0])+1),max(0,int(lo[1])),min(h,int(hi[1])+1)
            if X0>=X1 or Y0>=Y1: continue
            gx,gy=x[Y0:Y1,X0:X1,None],y[Y0:Y1,X0:X1,None]; d2=(gx-q[:,0])**2+(gy-q[:,1])**2; i=d2.argmin(-1); d=np.sqrt(d2.min(-1)); z=q[i,2]; j=np.clip(i,1,len(q)-2); tx,ty=q[j+1,0]-q[j-1,0],q[j+1,1]-q[j-1,1]; L=np.hypot(tx,ty)+1e-6; side=((gx[...,0]-q[i,0])*-ty+(gy[...,0]-q[i,1])*tx)/L/r
            on=(d<r+edge)&((i>0)|(a==0))&((i<len(q)-1)|(b==n-1)); inside=on&(d<r); score=np.where(on,z+inside*.30,-9); win=score>best[Y0:Y1,X0:X1]; nx,ny=-ty/L,tx/L; lit=.56+.30*np.sqrt(np.clip(1-side*side,0,1))+.20*side*(-(nx+ny)*.7)+.05*z
            if twin: lit=lit-.42*np.exp(-(side/twin)**2)
            lit=np.where(inside,lit-.28*np.clip((np.abs(side)-.72)/.28,0,1),.04); t[Y0:Y1,X0:X1]=np.where(win,lit,t[Y0:Y1,X0:X1]); m[Y0:Y1,X0:X1]|=win&on; best[Y0:Y1,X0:X1]=np.where(win,score,best[Y0:Y1,X0:X1])
    return t,m
def _ground(w,h,seed,ramp=DARKW,g=.42): y,x=np.mgrid[0:h,0:w]; return _ramp(g+_soft(3,seed,w,h)*.10+.10*np.sin(y*.9+_soft(18,seed+1,w,h)*6)+_soft(14,seed+2,w,h)*.14,ramp)
def _grain(w,h,seed,long=7): r=np.random.default_rng(seed); n=Image.fromarray((r.random((h,max(2,w//(3*long))))*255).astype(np.uint8)).resize((w,h),Image.BICUBIC); return np.asarray(n,np.float32)/255-.5
# A plait in a frame, four crossings long; its ends fit together. Of carved wood, or gilt.
def _braid(ramp,seed,w=128,h=60,alpha=2/3,frame=6.5):
    X=np.linspace(-w*.25,w*1.25,260); L=w/2; A=h/2-frame-7.4; ph=2*np.pi*X/L; S=[np.dstack([X,h/2+s*A*np.sin(ph),s*np.cos(ph)])[0] for s in (1,-1)]; t,m=_weave(w,h,S,5.6,pieces=24); c=_ground(w,h,seed)*.82
    y,x=np.mgrid[0:h,0:w]; b=np.stack([np.hypot(x+.5-(L/4+i*L/2),y+.5-h/2) for i in range(-1,5)]).min(0); t=np.where(b<4.4,.74-.05*b,t); m=m|(b<4.4); c=np.where(((b>=4.4)&(b<6)&~m)[...,None],c*.4,c)
    g=_grain(w,h,seed+7); c=np.where(m[...,None],_ramp(t+g*.10,ramp),c); e=np.minimum(y,h-1-y); rail=e<frame; lit=.62+.22*np.clip(1-np.abs(e-frame*.42)/(frame*.5),0,1)*np.where(y<h/2,1,.6)-.45*np.clip((e-frame+1.6)/1.6,0,1)-.35*np.clip(1-e/1.4,0,1)
    c=np.where(rail[...,None],_ramp(lit+g*.14,ramp),c); al=np.where(rail|m,alpha,2/3); return _out(c,al)
def braid(*_): return _braid(CARVED,11)
def braidG(*_): return _braid(RICH,21,alpha=1.)
# A plait round a shaft, without a frame: cream lines on a jar, in the seat's colour.
def urn(*_,w=168,h=112):
    y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; c=_ramp(.72-.34*np.clip((v-.72)/.28,0,1)**1.3-.12*np.clip((.2-v)/.2,0,1)+_soft(11,31,w,h)*.14+_soft(4,32,w,h)*.08+.10*np.sin(2*np.pi*(x+.5)/w+1),[(112,74,38),(178,130,78),(224,184,128),(248,220,172)]); a=np.full((h,w),2/3,np.float32)
    X=np.linspace(-w*.2,w*1.2,300); L=w/4; ph=2*np.pi*X/L; t,m=_weave(w,h,[np.dstack([X,h*.53+s*8.4*np.sin(ph),s*np.cos(ph)])[0] for s in (1,-1)],3.0,edge=1.1,pieces=30); k=m&(t>.1); k=k|(np.abs(y+.5-h*.53)>15)&(np.abs(y+.5-h*.53)<17.4); q=np.dstack([.52+.2*(t-.6)]*3); return _out(*_over(c,a,_blur(k.astype(np.float32),.5),q,SEAT))
# A knot of three loops (or five), laid flat; a round one with three corners in a ring; a ring with a cross plaited into it.
def _loops(w,h,n,r,ramp,seed,alpha=2/3,up=False,most=26,arch=0.):
    W,H=(h,w) if up else (w,h); T=np.linspace(0,2*np.pi,320); A=H/2-r-2.2; X=W/2+(W/2-r-2.2)*np.cos(T); Y=H/2+A*np.sin(n*T)*(1-.22*np.cos(T)**2)-arch*H*np.cos(T*1.)**2*0; z=np.cos(n*T)*np.sign(np.sin(T)+1e-9); S=np.dstack([Y,X,z])[0] if up else np.dstack([X,Y,z])[0]; t,m=_weave(w,h,[S],r,pieces=26); g=_grain(w,h,seed); return _ramp(t+g*.10,ramp),np.full((h,w),alpha,np.float32),(m,most)
def knot3(*_): return _loops(132,58,3,6.2,RICH,41,most=30)
def knot5(*_): return _loops(190,52,5,5.4,CARVED,43,most=34)
# Three corners, wide below: what fills the point of a gable. Its foot stands on a beam.
# Closed lines that cross: which one lies above, by turns along each of them.
def _turns(L):
    C=[]; n=[len(l) for l in L]
    for i,a in enumerate(L):
        for j,b in enumerate(L):
            if j<i: continue
            p,q=a,np.roll(a,-1,0); u,v=b,np.roll(b,-1,0); d=(q-p)[:,None]; e=(v-u)[None]; w=u[None]-p[:,None]; den=d[...,0]*e[...,1]-d[...,1]*e[...,0]; den=np.where(np.abs(den)<1e-9,1e-9,den); s=(w[...,0]*e[...,1]-w[...,1]*e[...,0])/den; t=(w[...,0]*d[...,1]-w[...,1]*d[...,0])/den
            for x,y in zip(*np.nonzero((s>=0)&(s<1)&(t>=0)&(t<1))):
                if i==j and (y<=x+1 or (x==0 and y==n[i]-1)): continue
                C.append(((i,x),(j,y)))
    at=[sorted([(p[1],k,e) for k,c in enumerate(C) for e,p in enumerate(c) if p[0]==i]) for i in range(len(L))]; sign={}
    for i,l in enumerate(at):
        s=1
        for m,(x,k,e) in enumerate(l):
            if (k,1-e) in sign: s=-sign[k,1-e]*(-1)**m; break
        for m,(x,k,e) in enumerate(l): sign[k,e]=s*(-1)**m
    out=[]
    for i,l in enumerate(at): X=[x for x,_,_ in l]; Z=[sign[k,e] for _,k,e in l]; T=np.arange(n[i]); out.append(np.dstack([L[i][:,0],L[i][:,1],np.interp(T,[X[-1]-n[i]]+X+[X[0]+n[i]],[Z[-1]]+Z+[Z[0]])])[0])
    return [np.concatenate([o,o[:2]]) for o in out]
# Three corners, wide below, a ring plaited through them: what fills the point of a gable. Its foot stands on a beam.
def triq(*_,w=172,h=116):
    T=np.linspace(0,2*np.pi,520,endpoint=False)+.013; r=6.2; X=np.sin(T)+2*np.sin(2*T); Y=2*np.cos(2*T)-np.cos(T); fit=lambda q,a,b:a+(q-q.min())/(q.max()-q.min())*(b-a); X=fit(X,r+3,w-r-3); Y=fit(Y,h-r-3,r+3); C=np.linspace(0,2*np.pi,420,endpoint=False)+.02
    t,m=_weave(w,h,_turns([np.dstack([X,Y])[0],np.dstack([w/2+np.sin(C)*w*.30,h*.44-np.cos(C)*h*.26])[0]]),r,pieces=40); return _ramp(t+_grain(w,h,51)*.10,RICH),np.full((h,w),2/3,np.float32),(m,40)
def wheel(*_,w=104):
    C=np.linspace(0,2*np.pi,200); c=w/2; S=[]
    for i in range(4): a=i*np.pi/4; q=np.linspace(-1,1,60); S.append(np.dstack([c+np.cos(a)*q*w*.36,c+np.sin(a)*q*w*.36,.9*np.sin(q*np.pi*1.5+i*1.57)])[0])
    t,m=_weave(w,w,S,4.6,pieces=6); y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); o=_ramp(.36+_soft(4,55,w,w)*.2,CARVED)*.8; o=np.where(m[...,None],_ramp(t,RICH),o); rim=r>.72; k=np.clip(1-((r-.86)/.13)**2,0,1); o=np.where(rim[...,None],_ramp(.46+.36*np.sqrt(k)+(-X-Y)*.12*(r-.86)*8-.3*np.clip((r-.955)/.045,0,1)-.35*np.exp(-((r-.725)/.02)**2),RICH),o); return _own(o)
# --- the heads. u runs from the snout over the skull down the neck, v from the back to the throat; both sides wear it ---
def _beast(ramp,bird,seed,alpha=2/3,w=320,h=100):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; t=.72-.34*v+_grain(w,h,seed)*.16+_soft(4,seed+1,w,h)*.05-.06*np.sin(v*30+_soft(30,seed+2,w,h)*5)
    def g(pts,r=2.,deep=.42):
        nonlocal t; t=_groove(t,w,h,pts,r*1.25,deep)
    if bird:
        g([(.0,.56),(.06,.60),(.12,.70),(.19,.86)],2.6,.62); g([(.135,.02),(.125,.25),(.145,.48),(.150,.66)],2.2,.5); g([(.085,.34),(.108,.30)],3.6,.6)
        # feathers down the neck, each lapping over the next
        n,rows=5,8; k=np.full((h,w),0.,np.float32); f=np.clip((u-.40)/.04,0,1)
        for q in range(rows,-1,-1):
            for c in range(-1,n+1): cu=.40+q*.072; cv=(c+.5+(q%2)*.5)/n; X=(u-cu)/.095; Y=(v-cv)/(.60/n); z=np.where(X>0,X*X+Y*Y,Y*Y*1.15); on=(z<1)&(X>-.45); k=np.where(on,.74+.16*np.clip(X,-.4,1)-.52*np.clip((z-.55)/.45,0,1)**1.5-.12*np.exp(-(Y/.12)**2),k)
        t=t*(1-f)+(k*(1.04-.34*v))*f
    else:
        g([(.030,.0),(.045,.30),(.030,.58)],2.2,.45); g([(.060,.40),(.080,.34),(.096,.42)],3.4,.66); g([(.10,.12),(.15,.06),(.20,.12)],2.0,.4); g([(.02,.66),(.10,.60),(.20,.62),(.30,.74)],2.2,.55)
        for i in range(5): X=.045+i*.036; T=np.clip(1-np.abs(u-X)/.013,0,1)-np.clip((.96-v)/.24,0,1)*0; on=(v>.80+.14*(np.abs(u-X)/.013))&(np.abs(u-X)<.013); t=np.where(on,1.12,t); t=np.where((np.abs(np.abs(u-X)-.016)<.005)&(v>.80),t-.35,t)
        # long curls down the neck, and what is carved between them
        for a,b,c in ((.47,.16,.0),(.50,.40,.06),(.53,.64,.12)): g([(a,b-.04),(a+.12,b+.10),(a+.24+c*.4,b+.04),(a+.36,b+.12),(.99,b+.05)],2.3,.44)
        for a,b,q in ((.52,.80,1),(.70,.84,-1),(.86,.82,1)): T=np.linspace(0,1,14); g([(a+np.cos(k*7*q)*.030*(1-k*.8),b+np.sin(k*7*q)*.115*(1-k*.8)) for k in T],1.8,.42)
        g([(.60,.02),(.68,.10),(.78,.02)],2.,.35); g([(.80,.02),(.88,.10),(.97,.02)],2.,.35)
    # the brow, the eye, the cheek
    ex=.225 if bird else .245; g([(ex-.060,.22),(ex-.02,.13),(ex+.035,.13),(ex+.075,.27)],3.0,.55); e=np.hypot((u-ex)/.032,(v-.37)/.115); t=np.where(e<1.45,t-.34*np.clip(1.45-e,0,.45)*2.2,t); eye=e<.92; pupil=np.hypot((u-ex+.004)/.0165,(v-.375)/.072)<1; glint=np.hypot((u-ex+.010)/.006,(v-.335)/.026)<1
    T=np.linspace(0,1,16); g([(.335+np.cos(1+k*7)*.040*(1-k*.85),.56+np.sin(1+k*7)*.18*(1-k*.85)) for k in T],2.2,.46); g([(.405,.04),(.425,.30),(.415,.62),(.385,.92)],2.4,.46)
    c=_ramp(t,ramp); c=np.where((t>1.1)[...,None],np.array([.98,.93,.80]),c); c=np.where(eye[...,None],np.array([1.,.90,.56])*(1.02-.18*e)[...,None],c); c=np.where(pupil[...,None],np.array([.08,.045,.03]),c); c=np.where(glint[...,None],1.,c); a=np.where(eye|pupil,2/3,alpha); return _out(c,a)
def dragon(*_): return _beast(CARVED,False,61)
def dragonG(*_): return _beast(RICH,False,65,.84)
def eagle(*_): return _beast(CARVED,True,69)
def horn(*_,w=96,h=40): y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; return _own(_ramp(.70-.36*v+_grain(w,h,71)*.22-.40*np.exp(-((v-.62)/.05)**2)-.3*np.exp(-((v-.30)/.045)**2)*((x+.5)/w>.2),CARVED))
def hornG(*_,w=96,h=40): c,a=horn(); return _own(np.clip(c*np.array([1.10,1.08,.74],np.float32)+.02,0,1))
# What is rolled up: a scroll of wood, seen on its face.
def _scroll(ramp,seed,w=76): y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); q=(r*1.9-np.arctan2(Y,X)/(2*np.pi)+.1)%1; e=np.minimum(q,1-q)*2; t=.20+.62*np.clip(e*1.8,0,1)**.8-.12*(X*.4+Y); t=np.where(r<.17,.84-.25*Y,t); t=np.where(r>.90,.34,t); return _own(_ramp(t+_soft(4,seed,w,w)*.06,ramp))
def curl(*_): return _scroll(CARVED,73)
def curlG(*_): return _scroll(RICH,75)
# --- birds ---
RAVEN=[(.0,.20),(.09,.10),(.17,.02),(.30,.0),(.40,.07),(.47,.20),(.62,.27),(.80,.42),(1.,.62),(.985,.70),(.90,.70),(.94,.80),(.80,.80),(.72,.75),(.60,.79),(.57,.80),(.60,.93),(.68,.96),(.52,.985),(.52,.80),(.46,.79),(.42,.79),(.40,.93),(.46,.965),(.28,.985),(.34,.93),(.36,.78),(.24,.66),(.17,.48),(.16,.30),(.08,.245)]
def _raven(d,k,x,y,w,h,flip=False,fill=255): d.polygon([((x+((1-a) if flip else a)*w)*k,(y+b*h)*k) for a,b in RAVEN],fill=fill)
def _ravenlines(d,k,x,y,w,h,flip=False):
    q=lambda a,b:((x+((1-a) if flip else a)*w)*k,(y+b*h)*k)
    for l in ([(.30,.42),(.42,.62),(.62,.70),(.78,.72)],[(.40,.34),(.54,.50),(.74,.60),(.94,.68)],[(.50,.32),(.66,.44),(.84,.54)],[(.02,.21),(.16,.21)]): d.line([q(*p) for p in l],fill=255,width=max(1,int(w*.028*k)),joint='curve')
    a,b=q(.265,.13); r=w*.026*k; d.ellipse([a-r,b-r,a+r,b+r],fill=255)
def _erne(d,k,x,y,s,lines=False):                               # an eagle that flies up, its wings spread; s: from tip to tip
    q=lambda a,b:((x+a*s)*k,(y+b*s)*k); W=max(1,int(s*(.022 if lines else .098)*k)); dot=lambda p,r:d.ellipse([p[0]-r,p[1]-r,p[0]+r,p[1]+r],fill=255)
    for e in (-1,1):
        for i,(a,b) in enumerate([(.47,-.36),(.50,-.22),(.46,-.09),(.38,.02),(.27,.09)]):
            f=q(e*.10,.0+.02*i); g=q(e*a,b); d.line([f,q(e*(a*.55+.03),b*.62-.03),g],fill=255,width=W,joint='curve')
            if not lines: dot(g,W*.36)
        if not lines: d.polygon([q(e*.02,-.10),q(e*.24,-.24),q(e*.38,-.30),q(e*.30,.0),q(e*.08,.14)],fill=255)
    if lines: d.line([q(0,.02),q(0,.24)],fill=255,width=W); return
    d.ellipse([*q(-.115,-.16),*q(.115,.24)],fill=255); d.ellipse([*q(-.075,-.27),*q(.085,-.09)],fill=255); d.polygon([q(-.06,-.235),q(-.17,-.165),q(-.05,-.14)],fill=255); d.polygon([q(-.07,.16),q(.07,.16),q(.16,.36),q(.05,.33),q(0,.39),q(-.05,.33),q(-.16,.36)],fill=255)
def _birdon(c,a,draw,lines,seed=5):
    h,w=a.shape; m=_mask(w,h,draw); l=_mask(w,h,lines); c=c*(1-.42*np.clip(_roll(_blur(m,1.8),3,2)-m,0,1))[...,None]; g=_gilt(m,.64,1.5,1.5,.10,seed)*(1-.50*l[...,None]); return _over(c,a,m,g,1.)
# --- cloths in the seat's colour ---
def _hem(w,h,y0,y1,e=5.,teeth=11,gap=.8):                       # gilt at its sides, and a fringe along a hem that falls from y0 at the sides to y1 in the middle
    y=lambda x:(y0+(y1-y0)*(1-abs(2*x-1)))*h
    def f(d,k):
        d.rectangle([0,0,e*k,y(0)*k],fill=255); d.rectangle([(w-e)*k,0,w*k,y(1)*k],fill=255); d.line([(0,(y(0)-e/2)*k),(w/2*k,(y(.5)-e/2)*k),(w*k,(y(1)-e/2)*k)],fill=255,width=int(e*k)); [d.rounded_rectangle([(i*w/teeth+gap)*k,(y((i+.5)/teeth)-1)*k,((i+1)*w/teeth-gap)*k,(y((i+.5)/teeth)+h*.115)*k],radius=2.2*k,fill=255) for i in range(teeth)]
    return f
def banner(*_,w=88,h=158):                                       # a raven, long and pointed
    c,u,v=_cloth(w,h,131,folds=1.6); a=np.full((h,w),SEAT,np.float32); c,a=_gild(c,a,_mask(w,h,_hem(w,h,.74,.885))); return _out(*_birdon(c,a,lambda d,k:_raven(d,k,w*.16,h*.30,w*.68,h*.27),lambda d,k:_ravenlines(d,k,w*.16,h*.30,w*.68,h*.27)))
def banner2(*_,w=108,h=150):                                     # an eagle, broad, with a long fringe
    c,u,v=_cloth(w,h,137,folds=2); a=np.full((h,w),SEAT,np.float32); c,a=_gild(c,a,_mask(w,h,_hem(w,h,.72,.86,4.,13,1.))); return _out(*_birdon(c,a,lambda d,k:_erne(d,k,w*.5,h*.40,w*.80),lambda d,k:_erne(d,k,w*.5,h*.40,w*.80,True)))
def _knotcloth(w,h,seed,metal,n,y0,y1,hem,rw=.27,r=3.2,edge=5.):
    c,u,v=_cloth(w,h,seed,folds=1.5); a=np.full((h,w),SEAT,np.float32); T=np.linspace(0,2*np.pi,320); Y=h*(y0+y1)/2+h*(y1-y0)/2*np.cos(T); X=w/2+w*rw*np.sin(n*T)*(1-.12*np.cos(T)**2); t,m=_weave(w,h,[np.dstack([X,Y,np.cos(n*T)*np.sign(np.sin(T)+1e-9)])[0]],r,edge=1.3,pieces=26); k=m&(t>.1)
    c=np.where((m&~k)[...,None],c*.55,c); al=1. if metal is GOLD else 2/3; c,a=_over(c,a,k.astype(np.float32),_ramp(t+.04,metal),al); h_=_mask(w,h,_hem(w,h,*hem,edge,9)); c=c*(1-.32*np.clip(_roll(_blur(h_,1.5),2,2)-h_,0,1))[...,None]; return _out(*_over(c,a,h_,_ramp(.62+_relief(h_,1.3,1.4),metal),al))
def banner3(*_): return _knotcloth(72,158,141,GOLD,3,.20,.70,(.76,.89))
SILVER=[(70,74,80),(126,134,142),(180,188,194),(218,224,226),(246,248,246)]
def banner4(*_): return _knotcloth(80,168,143,SILVER,5,.14,.72,(.80,.90),.22,2.9,3.2)
def pennon(*_,w=112,h=124):                                      # short, a raven, a pale fringe
    c,u,v=_cloth(w,h,147,folds=2); a=np.full((h,w),SEAT,np.float32); m=_mask(w,h,_hem(w,h,.62,.86,5.,12,.9)); c=c*(1-.30*np.clip(_roll(_blur(m,1.5),2,2)-m,0,1))[...,None]; c,a=_over(c,a,m,_ramp(.66+_relief(m,1.3,1.2),[(120,82,40),(196,150,88),(238,206,146),(255,240,200)]),2/3); return _out(*_birdon(c,a,lambda d,k:_raven(d,k,w*.15,h*.20,w*.70,h*.36,True),lambda d,k:_ravenlines(d,k,w*.15,h*.20,w*.70,h*.36,True)))
def scarf(*_,w=64,h=168):                                        # a long cloth, a knot woven into its end, tassels
    c,u,v=_cloth(w,h,151,folds=1.7,deep=.16); a=np.full((h,w),SEAT,np.float32); T=np.linspace(0,2*np.pi,240); t,m=_weave(w,h,[np.dstack([w/2+w*.38*np.cos(T),h*.74+h*.058*np.sin(3*T),np.cos(3*T)*np.sign(np.sin(T)+1e-9)])[0]],2.7,edge=1.,pieces=22); k=m&(t>.1); c=np.where((m&~k)[...,None],c*.6,c); c,a=_over(c,a,k.astype(np.float32),_ramp(t+.05,GOLD),1.)
    f=_mask(w,h,lambda d,q:[d.rectangle([0,h*.835*q,w*q,h*.86*q],fill=255)]+[d.rounded_rectangle([(i*w/6+1)*q,h*.862*q,((i+1)*w/6-1)*q,(h*.985-3*((i*5)%3))*q],radius=3*q,fill=255) for i in range(6)]); c,a=_gild(c,a,f); return _out(c,a)
def cloth(*_,w=66,h=120): c,u,v=_cloth(w,h,153,folds=1.6); a=np.full((h,w),SEAT,np.float32); m=_mask(w,h,lambda d,k:[d.rectangle([0,0,4*k,h*k],fill=255),d.rectangle([(w-4)*k,0,w*k,h*k],fill=255),d.rectangle([0,h*.90*k,w*k,h*.95*k],fill=255)]); return _out(*_gild(c,a,m))
def blue(*_,w=96,h=72): return np.clip(_blue(w,h,.70,45,.16),0,1),np.full((h,w),SEAT,np.float32)
# --- shields: boards in the seat's colour, a gilt rim and boss; quartered, with rope and wood before there was metal; gold with a raven ---
def _disc(w): y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; return X,Y,np.hypot(X,Y)
def _shield(w,quarter,seed,metal=True):
    X,Y,r=_disc(w); b=(X*4.2)%1; board=1-.30*np.exp(-(np.minimum(b,1-b)/.05)**2); g=(.60+_soft(4,seed,w,w)*.10+_soft(14,seed+1,w,w)*.12+(-X-Y)*.08)*board; c=np.dstack([g]*3); al=np.full((w,w),SEAT,np.float32); a=np.arctan2(X,-Y)
    if quarter: k=(((a/(np.pi/4)).astype(int)+(a<0))%2==0) if quarter==8 else (np.minimum(np.abs(X-Y),np.abs(X+Y))<.17); p=_ramp(.42+g*.60,[(120,78,40),(190,146,92),(234,204,152),(252,234,196)]); c=np.where(k[...,None],p,c); al=np.where(k,2/3,al)
    s=np.abs(((a/(np.pi/4))+.5)%1-.5)*r; c=c*(1-.34*np.exp(-(s/.035)**2)*(r>.3))[...,None]; ramp=GOLD if metal else CARVED; va=1. if metal else 2/3
    rim=r>.86; t=.62+(-X-Y)*.16-.40*np.exp(-((r-.865)/.02)**2)-.35*np.clip((r-.965)/.035,0,1); c=np.where(rim[...,None],_ramp(t,ramp),c); al=np.where(rim,va,al)
    for i in range(8): q=i*np.pi/4+np.pi/8; d=np.hypot(X-np.sin(q)*.70,Y+np.cos(q)*.70); c=np.where((d<.055)[...,None],_ramp(.80-(X+Y-np.sin(q)*.70+np.cos(q)*.70)*4,ramp),c); al=np.where(d<.055,va,al)
    R=r/.30; c=c*(1-.45*np.exp(-((r-.33)/.05)**2))[...,None]; dome=np.where(R>.72,.52+(-X-Y)*.5,.70+(-X-Y)*1.1+.35*np.exp(-((X+.07)**2+(Y+.08)**2)/.004)-.5*np.exp(-((R-.72)/.06)**2)); c=np.where((R<1)[...,None],_ramp(dome,ramp),c); al=np.where(R<1,va,al); return _out(c,al)
def shield(*_): return _shield(120,0,161)
def shield2(*_): return _shield(120,8,163)
def shield3(*_): return _shield(112,4,165,False)
def aegis(*_,w=132):
    X,Y,r=_disc(w); c=_ramp(.68+(-X-Y)*.15+_soft(5,167,w,w)*.08-.42*np.exp(-((r-.80)/.022)**2)-.3*np.clip((r-.95)/.05,0,1),GOLD); a=np.ones((w,w),np.float32)
    for i in range(8): q=i*np.pi/4; d=np.hypot(X-np.sin(q)*.89,Y+np.cos(q)*.89); c=np.where((d<.06)[...,None],_ramp(.86-(X+Y-np.sin(q)*.89+np.cos(q)*.89)*4,GOLD),np.where((d<.085)[...,None],c*.6,c))
    k=lambda d,s:_raven(d,s,w*.20,w*.27,w*.62,w*.47,True); m=_mask(w,w,k); l=_mask(w,w,lambda d,s:_ravenlines(d,s,w*.20,w*.27,w*.62,w*.47,True)); q=_ramp(.30+_relief(m,1.4,1.3)+.30*l,[(12,12,16),(40,42,50),(86,90,102),(150,154,166)]); c=c*(1-.4*np.clip(_roll(_blur(m,2),3,2)-m,0,1))[...,None]; return _out(*_over(c,a,m,q,2/3))
def medal(*_,w=140):                                             # the raven at the back of a house: gilt on iron, in a ring of wood
    X,Y,r=_disc(w); c=_ramp(.34+_soft(5,171,w,w)*.24+_soft(14,172,w,w)*.2,[(24,20,18),(52,46,44),(86,78,74),(120,112,106)]); a=np.full((w,w),2/3,np.float32); c,a=_birdon(c,a,lambda d,k:_raven(d,k,w*.23,w*.32,w*.54,w*.35),lambda d,k:_ravenlines(d,k,w*.23,w*.32,w*.54,w*.35)); t=.60+(-X-Y)*.16+_grain(w,w,173)*.24-.5*np.exp(-((r-.775)/.02)**2)-.35*np.clip((r-.955)/.045,0,1); c=np.where((r>.77)[...,None],_ramp(t,CARVED),c); a=np.where(r>.77,2/3,a)
    for i in range(8): q=i*np.pi/4; d=np.hypot(X-np.sin(q)*.875,Y+np.cos(q)*.875); c=np.where((d<.060)[...,None],_ramp(.86-(X+Y-np.sin(q)*.875+np.cos(q)*.875)*4,GOLD),np.where((d<.085)[...,None],c*.5,c)); a=np.where(d<.06,1.,a)
    return _out(c,a)
# An owl of carved wood that looks at who comes in. Its outline is walked round by cut.py.
def owl(*_,w=120,h=152):
    y,x=np.mgrid[0:h,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/h; M=_mask(w,h,lambda d,k:[d.ellipse([.10*w*k,.24*h*k,.90*w*k,.93*h*k],fill=255),d.ellipse([.10*w*k,.10*h*k,.90*w*k,.56*h*k],fill=255),d.polygon([(.12*w*k,.30*h*k),(.09*w*k,.02*h*k),(.42*w*k,.15*h*k),(.58*w*k,.15*h*k),(.91*w*k,.02*h*k),(.88*w*k,.30*h*k)],fill=255)]+[d.ellipse([(.5+s*.17-.10)*w*k,.90*h*k,(.5+s*.17+.10)*w*k,.99*h*k],fill=255) for s in (-1,1)])
    t=.54-.16*X-.18*np.abs(X)**3+_soft(5,181,w,h)*.08
    for q in range(5,-1,-1):
        for i in range(-3,4): cx=(i+(q%2)*.5)*.19; cy=.52+q*.068; A=(X-cx)/.115; B=(Y-cy)/.070; z=A*A+np.where(B>0,B*B,B*B*.3); on=(z<1)&(B>-1.2)&(np.abs(X)<.56); t=np.where(on,.74-.14*X-.50*np.clip((z-.5)/.5,0,1)**1.4-.16*np.exp(-(A/.14)**2),t)
    for s in (-1,1):                                               # wings
        for i in range(4): cx=s*(.66-.03*i); cy=.50+i*.105; A=(X-cx)/.17; B=(Y-cy)/.17; z=A*A+B*B; on=(z<1)&(s*X>.50); t=np.where(on,.66-.16*X*s*.4-.45*np.clip((z-.55)/.45,0,1)-.2*np.exp(-(A/.10)**2),t)
        r=np.hypot((X-s*.36)/.36,(Y-.315)/.142); t=np.where(r<1,.72-.10*r-.34*np.clip((r-.80)/.20,0,1)+.05*np.cos(np.arctan2(Y-.315,X-s*.36)*14)*(r>.5),t)
    c=_ramp(t,RICH)
    for s in (-1,1): r=np.hypot((X-s*.36)/.19,(Y-.315)/.076); c=np.where((r<1.12)[...,None],np.array([.24,.12,.03]),c); c=np.where((r<.92)[...,None],np.array([1.,.86,.40])*(1.05-.2*r)[...,None],c); c=np.where((r<.56)[...,None],np.array([.07,.04,.02]),c); c=np.where((np.hypot((X-s*.36+.05)/.05,(Y-.295)/.02)<1)[...,None],1.,c)
    b=(np.abs(X)<.11*(1-(Y-.345)/.115))&(Y>.345)&(Y<.46); c=np.where(b[...,None],_ramp(.92-X*2,RICH),c); L=_mask(w,h,lambda d,k:[d.line([(.12*w*k,.10*h*k),(.36*w*k,.21*h*k),(.5*w*k,.32*h*k),(.64*w*k,.21*h*k),(.88*w*k,.10*h*k)],fill=255,width=int(2.6*k),joint='curve')]); c=c*(1-.55*L[...,None]); return _out(c,np.full((h,w),2/3,np.float32))+((M>.5,34),)
# A horse's head carved of wood, for the stable of the Bronze Age.
HORSE=[(.30,.02),(.36,.10),(.42,.02),(.48,.12),(.62,.14),(.78,.26),(.90,.46),(.97,.72),(.99,.99),(.40,.99),(.42,.84),(.46,.70),(.38,.60),(.30,.66),(.20,.76),(.10,.78),(.03,.72),(.02,.62),(.10,.46),(.20,.28),(.26,.16)]
def horse(*_,w=120,h=132):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; M=_mask(w,h,lambda d,k:d.polygon([(a*w*k,b*h*k) for a,b in HORSE],fill=255)); t=.66+_relief(M,3.,1.4)+_grain(w,h,191)*.14-.10*v
    for p in ([(.48,.14),(.56,.30),(.62,.50),(.66,.98)],[(.62,.16),(.70,.36),(.76,.60),(.80,.98)],[(.76,.26),(.84,.48),(.90,.72),(.92,.98)],[(.03,.66),(.10,.67),(.15,.64)],[(.36,.58),(.44,.50),(.46,.38)],[(.24,.26),(.30,.24),(.35,.27)]): t=_groove(t,w,h,p,3.,.46)
    e=np.hypot((u-.30)/.035,(v-.315)/.030); t=np.where(e<1,.02,t); t=np.where(np.hypot((u-.075)/.020,(v-.60)/.020)<1,.05,t); return _ramp(t,RICH),np.full((h,w),2/3,np.float32),[round(q,3) for p in HORSE for q in p]
# --- turf: blades that hang down the slope, tufts that lap over each other; its lower edge is all tips ---
GREEN=[(34,36,6),(76,86,14),(130,140,24),(178,184,44),(222,220,96)]
def _turf(seed,w=176,h=120,lo=.0,hi=1.,pal=None,ground=(40,50,10)):
    S=3; r=np.random.default_rng(seed); im=Image.new('RGB',(w*S,h*S),ground); d=ImageDraw.Draw(im); pal=np.array(pal or GREEN,np.float32); tufts=[(r.uniform(0,w),r.uniform(-16,h*.80)) for _ in range(int(w*h/62))]; tufts.sort(key=lambda p:-p[1])
    for x,y in tufts:
        warm=r.uniform(-.10,.16); L=r.uniform(17,28); lum=r.uniform(-.10,.10)+(lo+(hi-lo)*np.clip(y/h,0,1))*.12
        for k in range(8):
            a=(k-3.5)/3.5*r.uniform(.55,.95)+r.uniform(-.12,.12); l=L*(1-.32*abs(k-3.5)/3.5)*r.uniform(.82,1.12); bx,by=np.sin(a)*l,np.cos(a)*l; m=(x+bx*.42,y+by*.52); e=(x+bx*1.12,y+by); wd=r.uniform(1.5,2.4); n=np.array([by,-bx])/max(l,1)*wd/2
            for q,(p0,p1,f0,f1) in enumerate((((x,y),m,1.,1.15),(m,e,1.15,0.))):
                t=np.clip([.26,.58][q]+lum+r.uniform(-.06,.10),0,1)*4; i=min(3,int(t)); col=pal[i]*(1-(t-i))+pal[i+1]*(t-i); col=np.clip(col*np.array([1+warm,1.,1-warm]),0,255).astype(int); P=[(p0[0]+n[0]*f0,p0[1]+n[1]*f0),(p1[0]+n[0]*f1,p1[1]+n[1]*f1),(p1[0]-n[0]*f1,p1[1]-n[1]*f1),(p0[0]-n[0]*f0,p0[1]-n[1]*f0)]
                for o in (-w,0,w):
                    if -30<x+o<w+30: d.polygon([((u+o)*S,v*S) for u,v in P],fill=tuple(int(z) for z in col))
    return np.asarray(im.resize((w,h),Image.LANCZOS),np.float32)/255
def turf0(*_): c=_turf(201); y=np.mgrid[0:c.shape[0],0:c.shape[1]][0]; return _own(c*(.87+.13*np.clip(y/20.,0,1))[...,None])
def turf1(*_): c=_turf(203); y=np.mgrid[0:c.shape[0],0:c.shape[1]][0]; return _own(c*np.array([1.06,1.02,.94],np.float32)*(.87+.13*np.clip(y/20.,0,1))[...,None])
# Straw in a heap: the same tufts, golden.
def hay(*_): return _own(_turf(207,w=72,h=54,pal=[(124,62,12),(194,110,28),(238,158,54),(253,200,98),(255,230,164)],ground=(136,74,18)))
def blade(*_,w=40,h=64): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; return _own(_ramp(.92-.62*v-.20*np.exp(-(u/.16)**2)+.12*(u<0)+_soft(5,205,w,h)*.10,GREEN))
def daisy(*_,w=40):
    X,Y,r=_disc(w); a=np.arctan2(X,-Y); t=.86-.30*np.exp(-((((a*7/(2*np.pi))%1)-.5)/.16)**2*0-0)-.40*np.exp(-(np.minimum((a*7/(2*np.pi))%1,1-(a*7/(2*np.pi))%1)/.09)**2); c=_ramp(t,[(96,116,40),(214,212,190),(252,250,240)]); return _own(np.where((r<.30)[...,None],_ramp(.75-(X+Y)*.8,[(150,86,6),(236,170,20),(255,226,90)]),c))
# --- stone with a knot cut into it, a band of it for an altar ---
def _cut(c,t,m,deep=.62): k=m&(t>.1); e=_blur(k.astype(np.float32),.8); return c*(1-deep*e[...,None]*.8)+.18*np.clip(_roll(e,-1,-1)-e,0,1)[...,None]
RUNE=[.5,.0,.64,.03,.77,.12,.88,.27,.95,.46,.99,.70,1.,1.,0.,1.,.01,.70,.05,.46,.12,.27,.23,.12,.36,.03]
def rune(*_,w=104,h=164):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; c=_ramp(.70+_soft(16,211,w,h)*.30+_soft(4,212,w,h)*.16-.22*np.clip((np.abs(u)-(.30+.62*np.sqrt(np.clip(v,0,1))))/.16,0,1)-.10*u,STONE); T=np.linspace(0,2*np.pi,360); Y=h*.52+h*.30*np.cos(T); X=w/2+w*.215*np.sin(4*T)*(1-.1*np.cos(T)); t,m=_weave(w,h,[np.dstack([X,Y,np.cos(4*T)*np.sign(np.sin(T)+1e-9)])[0]],4.0,edge=1.8,pieces=28); c=np.where((m&(t<=.1))[...,None],c*.40,c); c=np.where((m&(t>.1))[...,None],c*(.72+.42*t)[...,None],c)
    f=_mask(w,h,lambda d,k:[d.arc([w*.16*k,h*.09*k,w*.84*k,h*.62*k],180,360,fill=255,width=int(2.2*k)),d.line([(w*.16*k,h*.35*k),(w*.15*k,h*.88*k)],fill=255,width=int(2.2*k)),d.line([(w*.84*k,h*.35*k),(w*.85*k,h*.88*k)],fill=255,width=int(2.2*k))]); c=c*(1-.55*f[...,None]); g=np.clip((v-.86+.05*np.sin(u*9)+_soft(6,213,w,h)*.12)/.05,0,1)[...,None]; c=c*(1-g)+_ramp(.5+_soft(3,214,w,h)*.6,GREEN)*g; return _own(c*np.array([1.10,.99,.84],np.float32))+(RUNE,)
def frieze(*_,w=128,h=56):
    X=np.linspace(-w*.25,w*1.25,260); L=w/2; ph=2*np.pi*X/L; t,m=_weave(w,h,[np.dstack([X,h/2+s*(h/2-12)*np.sin(ph),s*np.cos(ph)])[0] for s in (1,-1)],4.4,pieces=24); y,x=np.mgrid[0:h,0:w]; c=_ramp(.42+_soft(5,221,w,h)*.18,STONE); c=np.where(m[...,None],_ramp(t*.92+_soft(4,222,w,h)*.12,STONE),c); e=np.minimum(y,h-1-y); return _own(np.where((e<5)[...,None],_ramp(.80-.5*np.clip(1-np.abs(e-4.4)/1.2,0,1)+_soft(4,223,w,h)*.12,STONE),c))
# A tile of burnt clay with a sign cut into it: one line that makes a loop into each corner.
def token(*_,w=100,h=104):
    y,x=np.mgrid[0:h,0:w]; e=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y))/9.; t=.60+_soft(14,281,w,h)*.20+_soft(3,282,w,h)*.12+.20*np.clip(1-e,0,1)*np.where((x*h/w+y)<h,1,-1.6); c=_ramp(t,[(112,44,20),(178,84,44),(222,126,74),(244,166,108)])
    T=np.linspace(0,2*np.pi,400,endpoint=False); X=np.cos(T)+.86*np.cos(3*T); Y=np.sin(T)-.86*np.sin(3*T); q=np.sqrt(.5); P=[(w/2+(a-b)*q*w*.205,h/2+(a+b)*q*h*.205) for a,b in zip(X,Y)]; m=_mask(w,h,lambda d,k:[d.line([(a*k,b*k) for a,b in P+P[:2]],fill=255,width=int(5.2*k),joint='curve')]); up=np.clip(_roll(m,2,2)-m,0,1); c=c*(1-.72*m[...,None]*np.array([.86,1.,1.05],np.float32)); return _own(np.clip(c+up[...,None]*np.array([.16,.12,.08],np.float32),0,1))
# --- iron with gilt studs, four to a length; a lattice with lit panes of horn behind it ---
def strap(*_,w=144,h=44):
    y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; t=.42+.30*np.exp(-((v-.10)/.06)**2)-.26*np.clip((v-.84)/.16,0,1)+_soft(9,231,w,h)*.20+_soft(3,232,w,h)*.10; c=_ramp(t,[(22,18,17),(52,46,44),(88,80,76),(150,142,134)]); a=np.full((h,w),2/3,np.float32); X=((x+.5)%(w/4)-w/8)/8.2; Y=((y+.5)-h/2)/8.2; r=np.hypot(X,Y); c=np.where((r<1.32)[...,None],c*.45,c); c=np.where((r<1)[...,None],_ramp(.62+.30*(-X-Y)*.7+.4*np.exp(-((X+.32)**2+(Y+.34)**2)/.07)-.2*r**3,GOLD),c); return _out(c,np.where(r<1,1.,a))
def lattice(*_,w=76,h=112):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; p,q=(u*2+v*2.6)%1,(u*2-v*2.6)%1; e=np.minimum(np.minimum(p,1-p),np.minimum(q,1-q)); c=_ramp(.52+_soft(9,241,w,h)*.5-.25*np.abs(u-.5),[(120,56,8),(206,120,16),(250,186,50),(255,228,130)]); bar=e<.115; c=np.where(bar[...,None],_ramp(.35+2.4*(.115-e),[(20,12,8),(44,28,18),(74,50,32)]),c); f=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y)); c=np.where((f<4)[...,None],_ramp(.3+.1*f,DARKW),c); return _own(c)
# --- birch bark, its leaf; a target with red rings; gilt and steel; a feather to write with ---
def bark(*_,w=72,h=120):
    r=np.random.default_rng(251); y,x=np.mgrid[0:h,0:w]; c=_ramp(.78-.46*np.abs((x+.5)/w*2-1)**2.2+_soft(6,252,w,h)*.16,[(104,84,64),(178,158,132),(226,212,188),(250,242,226)]); m=_mask(w,h,lambda d,k:[d.line([(a*k,b*k),((a+l)*k,(b+t)*k)],fill=255,width=int(g*k)) for a,b,l,t,g in ((r.uniform(-6,w),r.uniform(0,h),r.uniform(6,20),r.uniform(-1.5,1.5),r.uniform(.8,2.4)) for _ in range(34))]); return _own(c*(1-.70*m[...,None]))
def leaf(*_,w=44,h=56): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; t=.56+.16*(u<0)-.34*np.exp(-(u/.07)**2)+.12*(1-v)+_soft(5,255,w,h)*.14-.14*np.exp(-((((v+np.abs(u)*.35)*4.5)%1-.5)/.10)**2); return _own(_ramp(t,[(52,64,10),(110,126,22),(168,180,40),(214,218,92)]))
def _target(w,red,own=()):
    X,Y,r=_disc(w); a=np.arctan2(X,-Y)/(2*np.pi); n=6; k=np.floor(r*n); f=(r*n)%1; m=np.maximum(5,np.round((k+.6)*7.5)); u=(a*m+k*.37)%1; t=.46+.44*np.sqrt(np.clip(1-(2*f-1)**2,0,1))-.30*np.exp(-(np.minimum(u,1-u)/.07)**2)+_soft(3,261,w,w)*.12+(-X-Y)*.05; c=_ramp(t,[(120,64,16),(190,118,38),(232,172,72),(248,206,116),(253,226,156)])
    for lo,hi in red: d=np.clip((r-lo)*w/3,0,1)*np.clip((hi-r)*w/3,0,1); c=c*(1-d[...,None])+_ramp(t,[(104,24,8),(178,60,22),(214,96,44),(238,146,88)])*d[...,None]
    a=np.full((w,w),2/3,np.float32)
    for lo,hi in own: d=np.clip((r-lo)*w/3,0,1)*np.clip((hi-r)*w/3,0,1); c,a=_over(c,a,d,np.dstack([.34+.42*t]*3),SEAT)
    return _out(c,a)
def target(*_): return _target(128,((-1,.17),),((.50,.67),))
def target2(*_): return _target(120,((-1,.17),(.33,.50),(.67,.84)))
def gold(*_,w=48,h=40): y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; return _out(_ramp(.60+.34*np.exp(-((v-.26)/.16)**2)-.36*np.clip(v-.55,0,1)+_soft(5,265,w,h)*.10,GOLD),np.ones((h,w),np.float32))
def ball(*_,w=56): X,Y,r=_disc(w); return _out(_ramp(.62+(-X-Y)*.24+.40*np.exp(-((X+.30)**2+(Y+.36)**2)/.05)-.30*np.clip(r-.6,0,1),GOLD),np.ones((w,w),np.float32))
def steel(*_,w=40,h=96): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; t=.56+.22*(u<0)-.10*(u>0)+_soft(4,267,w,h)*.12+.30*np.exp(-(u/.07)**2)-.2*np.clip((np.abs(u)-.8)/.2,0,1); return _out(_ramp(t,SILVER),np.full((h,w),.84,np.float32))
QUILL=[.50,.0,.72,.10,.86,.28,.88,.48,.76,.66,.60,.78,.54,1.,.47,1.,.45,.78,.28,.62,.18,.42,.24,.18]
def quill(*_,w=48,h=120): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; t=.84-.16*u-.30*np.exp(-(u/.09)**2)-.20*np.exp(-((((v*13+np.abs(u)*2.4)%1)-.5)/.12)**2)*(v<.76); return _own(_ramp(t,[(120,90,60),(204,184,150),(246,236,214),(255,252,242)]))+(QUILL,)
def fletch(*_,w=36,h=48): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; t=.72+.14*(u<0)-.34*np.exp(-((((v*7+np.abs(u)*1.6)%1)-.5)/.16)**2)-.10*v; c=np.dstack([np.clip(t,0,1)]*3); q=np.abs(u)<.09; return _out(np.where(q[...,None],np.array([.93,.84,.66]),c),np.where(q,2/3,SEAT)+np.zeros((h,w),np.float32))
# The dial of a sundial, engraved in gilt bronze.
def dial(*_,w=92):
    X,Y,r=_disc(w); a=np.arctan2(X,-Y); h=np.abs(((a*12/(2*np.pi)+.5)%1)-.5); t=.66-(X+Y)*.10-.34*((h<.05)&(r>.42)&(r<.80))-.30*np.exp(-((r-.84)/.025)**2)-.30*np.exp(-((r-.38)/.025)**2)+.10*np.exp(-((r-.93)/.04)**2)+_soft(5,271,w,w)*.10; return _out(_ramp(t,GOLD),np.full((w,w),1.,np.float32))
# Forged iron, dark, for lamps.
def iron(*_,w=64,h=40): y,x=np.mgrid[0:h,0:w]; return _own(_ramp(.44+.34*np.exp(-(((x+.5)/w-.32)/.16)**2)-.22*(y/h)+_soft(4,281,w,h)*.30,[(24,24,27),(58,58,63),(104,103,108),(168,166,168)]))
# A shaggy pelt, cream; clods of earth, each lit from above.
def fleece(*_): return _own(_turf(311,w=60,h=46,pal=[(172,122,72),(214,170,114),(236,200,148),(247,222,176),(254,238,204)],ground=(190,144,92)))
def clod(*_,w=96,h=64):
    r=np.random.default_rng(317); P=r.random((20,2))*(w,h); y,x=np.mgrid[0:h,0:w].astype(np.float32); x=x+_soft(9,318,w,h)*5; y=y+_soft(9,319,w,h)*5; D=np.stack([np.hypot(np.minimum(np.abs(x-a),w-np.abs(x-a)),np.minimum(np.abs(y-b),h-np.abs(y-b))) for a,b in P]); o=np.argsort(D,0); d0=np.take_along_axis(D,o[:1],0)[0]; d1=np.take_along_axis(D,o[1:2],0)[0]; q=P[o[0]]; dy=(y-q[...,1]+h/2)%h-h/2; dx=(x-q[...,0]+w/2)%w-w/2
    t=.54-dy*.030-dx*.014+(np.sin(o[0]*2.7)*.09)+_soft(14,320,w,h)*.30-.13*np.exp(-((d1-d0)/2.4)**2); return _own(_ramp(t,[(48,26,16),(104,60,38),(146,88,56),(184,122,80),(216,158,112)]))
