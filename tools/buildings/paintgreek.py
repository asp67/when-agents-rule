# What the Greeks' cards show too small to be cut out, painted anew at the size it is needed: the meander, fluted columns,
# jars with an olive branch, the gilt sun, laurel, a palmette, banners, targets. (paint.py has what every people shares.)
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
import paint
from paint import _soft,_ramp,_own
S=4; GOLD=[(92,50,8),(164,98,12),(222,150,24),(250,198,58),(255,236,150)]; CREAM=np.array([253,243,220],np.float32)/255; SEAT=1/3
# A mask: draw(d,k) draws in white, k times as large.
def _mask(w,h,draw): im=Image.new('L',(w*S,h*S)); draw(ImageDraw.Draw(im),S); return np.asarray(im.resize((w,h),Image.LANCZOS),np.float32)/255
def _blur(m,r): return np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)),np.float32)/255
def _roll(m,y,x): return np.roll(m,(y,x),(0,1))
# Light on what stands out from its ground: from the top left, by how the mask, softened, slopes.
def _relief(m,r=1.6,k=1.): e=_blur(m,r); return (_roll(e,-1,-1)-_roll(e,1,1))*k
def _gilt(m,base=.62,r=1.6,k=1.5,noise=.06,seed=3): h,w=m.shape; return _ramp(base+_relief(m,r,k)+_soft(5,seed,w,h)*noise,GOLD)
# Cloth or paint in the seat's colour: its light and shade only.
def _blue(w,h,g=.74,seed=9,rough=.10): t=g+_soft(14,seed,w,h)*rough+_soft(4,seed+1,w,h)*rough*.6; return np.dstack([t,t,t]).astype(np.float32)
def _over(c,a,m,col,alpha): M=m[...,None]; return c*(1-M)+col*M,np.where(m>.5,alpha,a).astype(np.float32)
# The key pattern itself: a baseline, and from it a hook in every unit. s: from line to line, t: how thick, y: its baseline.
def _hooks(d,k,n,s,t,y,x0=0):
    def L(a,b): d.rectangle([min(a[0],b[0])*k-t*k/2,min(a[1],b[1])*k-t*k/2,max(a[0],b[0])*k+t*k/2,max(a[1],b[1])*k+t*k/2],fill=255)
    for i in range(-1,n+1):
        X=x0+i*3*s+s*.75; P=lambda u,v:(X+u*s,y-v*s)
        for a,b in (((0,0),(3,0)),((0,0),(0,3)),((0,3),(2,3)),((2,3),(2,1)),((1,1),(2,1)),((1,1),(1,2))): L(P(*a),P(*b))
def key(*_,n=4,s=10,t=4.6):
    w,h=n*3*s,56; m=_mask(w,h,lambda d,k:_hooks(d,k,n,s,t,h/2+1.5*s)); c=_blue(w,h,.72,21,.07); y=np.mgrid[0:h,0:w][0]; c*=(1-.34*((y<4)|(y>=h-4))-.12*_roll(_blur(m,1),1,1))[...,None]; a=np.full((h,w),SEAT,np.float32)
    return _over(np.clip(c,0,1),a,m,CREAM*(1+_soft(6,23,w,h)*.07-.10*np.clip(_roll(m,-1,-1)*0+1-_blur(m,1.2),0,1))[...,None],2/3)
# ... and in the seat's colour on pale stone, a line under it.
def key2(*_,n=4,s=10,t=4.6):
    w,h=n*3*s,56; m=_mask(w,h,lambda d,k:(_hooks(d,k,n,s,t,h/2+1.5*s-3),d.rectangle([0,(h-6)*k,w*k,(h-2.6)*k],fill=255))); c=CREAM*(1+_soft(12,31,w,h)*.07+_soft(4,32,w,h)*.05)[...,None]; return _over(np.clip(c,0,1),np.full((h,w),2/3,np.float32),m,_blue(w,h,.60,33,.08),SEAT)
# One square of it, for a plate on a post.
def keyplate(*_,w=84):
    def f(d,k):
        q=lambda a,b,c,e:d.rectangle([a*w*k,b*w*k,c*w*k,e*w*k],fill=255); t=.10
        for r in ((.17,.17,.83,.17+t),(.17,.17,.17+t,.83),(.17,.83-t,.83,.83),(.83-t,.36,.83,.83),(.37,.36,.83,.36+t),(.37,.37,.37+t,.65),(.37,.55,.65,.65)): q(*r)
    m=_mask(w,w,f); return _over(_blue(w,w,.72,25,.07),np.full((w,w),SEAT,np.float32),m,CREAM[None,None]*np.ones((w,w,1),np.float32),2/3)
# Fluted marble: four flutes, a sharp edge between each two. The same in the seat's colour.
def _flutes(w,h,n=4): y,x=np.mgrid[0:h,0:w]; p=((x+.5)/w*n)%1; e=np.minimum(p,1-p); return .22+.78*np.clip(e*3.9,0,1)**.8-.30*np.clip((p-.20)*1.9,0,1)*np.clip(e*4,0,1)+.10*np.exp(-((p-.17)/.06)**2)
def flute(*_,w=96,h=72): t=_flutes(w,h)+_soft(9,41,w,h)*.10+_soft(3,42,w,h)*.05; return _own(_ramp(t,[(112,72,38),(188,146,98),(232,204,162),(250,236,208),(255,250,236)]))
def flute2(*_,w=96,h=72): t=np.clip(.30+.56*_flutes(w,h)+_soft(9,43,w,h)*.07,0,1); return np.dstack([t,t,t]).astype(np.float32),np.full((h,w),SEAT,np.float32)
def blue(*_,w=96,h=72): return np.clip(_blue(w,h,.70,45,.16),0,1),np.full((h,w),SEAT,np.float32)
# The gilt sun: twelve petals round a disc, its outline a star.
STAR=[v for i in range(24) for a in [i*np.pi/12] for r in [.5 if i%2==0 else .375] for v in (round(.5+np.sin(a)*r,3),round(.5-np.cos(a)*r,3))]
def _sun(w,seed=51,ground=(96,52,8)):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); q=((a*12/(2*np.pi))+.5)%1-.5; half=.40*np.clip((r-.30)/.22,0,1)**.5*np.clip((1.0-r)/.42,0,1)**.55+.02; d=np.abs(q)/half
    petal=np.clip((1-d)*7,0,1)*(r<.99); lit=.50+.34*np.sqrt(np.clip(1-d*d,0,1))-.16*q/half*np.sign(np.cos(a)*1+.2)+.10*(1-r); t=np.where(petal>0,lit,0); g=np.array(ground,np.float32)/255; c=_ramp(t+_soft(5,seed,w,w)*.06,GOLD)*petal[...,None]+g*(1-petal[...,None])
    disc=np.clip((.33-r)*w/3,0,1); ring_=np.clip((.37-r)*w/3,0,1); c=c*(1-ring_[...,None]*.55); R=r/.33; dome=_ramp(.62+.30*(-X-Y)/.33*.55*np.clip(R,0,1)+.22*np.exp(-((X+.09)**2+(Y+.10)**2)/.012),GOLD); return c*(1-disc[...,None])+dome*disc[...,None],np.maximum(petal,ring_)
def sun(*_,w=112): c,m=_sun(w); return np.clip(c,0,1).astype(np.float32),np.ones((w,w),np.float32),STAR
# A round shield, all gilt, or in the seat's colour with a gilt rim and star.
def _shield(w,seat):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); q=((a*8/(2*np.pi))+.5)%1-.5; star=(np.abs(q)<.42*np.clip((.74-r)/.50,0,1))&(r>.16)|(r<=.22); m=_blur(star.astype(np.float32),.8); rim=np.clip((r-.84)*w/2.5,0,1)
    g=_ramp(.60+(-X-Y)*.16+_soft(6,61,w,w)*.06-.24*np.exp(-((r-.83)/.03)**2),GOLD); st=_ramp(.74+_relief(m,1.4,1.3)+.12*(q<0)-.10*(q>0),GOLD); al=np.ones((w,w),np.float32)
    if seat: b=np.clip(_blue(w,w,.66,63,.10)*(1+.22*(-X-Y)*.6)[...,None],0,1); c=b; al=np.where(rim>.5,1.,SEAT)
    else: c=g*.93
    M=m[...,None]; c=c*(1-.35*np.clip(_roll(_blur(m,1.4),2,2)-m,0,1))[...,None]; c=c*(1-M)+st*M; al=np.where(m>.5,1.,al); c=c*(1-rim[...,None])+_ramp(.66+(-X-Y)*.20-.35*np.clip((r-.96)*12,0,1),GOLD)*rim[...,None]; return np.clip(c,0,1).astype(np.float32),al.astype(np.float32)
def aspis(*_): return _shield(120,False)
def shield2(*_): return _shield(104,True)
# Targets of straw, wound from the middle outwards; a ring in the seat's colour, and in the last age a red middle.
def _target(w,red):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y)/(2*np.pi); n=6; k=np.floor(r*n); f=(r*n)%1; m=np.maximum(5,np.round((k+.6)*7.5)); u=(a*m+k*.37)%1; t=.44+.46*np.sqrt(np.clip(1-(2*f-1)**2,0,1))-.30*np.exp(-(np.minimum(u,1-u)/.07)**2)+_soft(3,71,w,w)*.12+(-X-Y)*.05; c=_ramp(t,[(120,66,20),(190,126,50),(232,182,92),(250,218,146),(255,238,190)]); al=np.full((w,w),2/3,np.float32)
    b=np.clip((r-.50)*w/3,0,1)*np.clip((.72-r)*w/3,0,1); g=np.clip(t*.86+.02,0,1); c=c*(1-b[...,None])+np.dstack([g,g,g])*b[...,None]; al=np.where(b>.5,SEAT,al)
    if red: d=np.clip((.25-r)*w/3,0,1)[...,None]; c=c*(1-d)+_ramp(t,[(110,20,8),(190,44,18),(226,74,32),(240,120,70)])*d
    return np.clip(c,0,1).astype(np.float32),al.astype(np.float32)
def target(*_): return _target(128,True)
def target2(*_): return _target(120,False)
# An olive branch: a stem, leaves by pairs, two olives. x, y, w: its middle and its width; up: how far it rises.
def _branch(d,o,k,x,y,w,up=0.,flip=1,n=4,leaf=.34,fat=.075):
    q=lambda t:(x+flip*(t-.5)*w,y-up*w*(t-.5)-w*.10*np.sin(t*np.pi)); d.line([(a*k,b*k) for a,b in (q(i/12) for i in range(13))],fill=255,width=max(1,int(w*.026*k)))
    for i in range(n):
        for s in (-1,1):
            t=.08+.80*i/(n-1)*(1 if s>0 else .92)+.04*(s<0); p=q(t); a=np.arctan2(-up*flip,flip)+(-s*flip)*(.80-.12*i/n); L=w*leaf*(.85+.3*((i*7+s)%3)/2); e=(np.cos(a)*L,np.sin(a)*L); m=(-e[1]*fat/leaf*.9,e[0]*fat/leaf*.9); P=[(p[0]+e[0]*v+m[0]*b,p[1]+e[1]*v+m[1]*b) for v,b in ((0,0),(.25,.75),(.5,1),(.78,.62),(1,0),(.78,-.62),(.5,-1),(.25,-.75))]; d.polygon([(a*k,b*k) for a,b in P],fill=255)
    a=q(1.0); L=w*leaf; d.polygon([(u*k,v*k) for u,v in ((a[0],a[1]),(a[0]+flip*L*.5,a[1]-up*L*.5-L*.22),(a[0]+flip*L,a[1]-up*L),(a[0]+flip*L*.5,a[1]-up*L*.5+L*.22))],fill=255)
    for t,b in o: p=q(t); r=w*.055; d.ellipse([(p[0]-r)*k,(p[1]+b*w-r*1.2)*k,(p[0]+r)*k,(p[1]+b*w+r*1.2)*k],fill=255)
# A jar's side, all the way round: glazed, a branch in front and one behind.
def _jar(ramp,seed,w=168,h=112):
    y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; t=.80-.34*np.clip((v-.70)/.30,0,1)**1.4-.20*np.clip((.22-v)/.10,0,1)*np.clip((v-.02)*20,0,1)+_soft(11,seed,w,h)*.12+_soft(4,seed+1,w,h)*.07; c=_ramp(t,ramp); m=_mask(w,h,lambda d,k:[_branch(d,((.34,.15),(.60,.16)),k,w*u,h*.57,w*.27,.42) for u in (.25,.75)]); hi=np.clip(_relief(m,1.0,1.1),-.3,.4); g=_ramp(.50+hi+_soft(3,seed+2,w,h)*.2,[(26,30,10),(66,78,28),(112,124,48),(160,168,84)]); c=c*(1-.18*np.clip(_roll(_blur(m,1.2),1,1)-m,0,1))[...,None]; return _own(c*(1-m[...,None])+g*m[...,None])
def clay(*_): return _jar([(88,48,12),(156,102,38),(212,158,78),(238,194,118),(250,224,164)],81)
# The tablet of paint.py in pale clay.
def tablet2(*_): c,*r=paint.tablet(); return (np.clip(c*np.array([1.13,1.70,2.05],np.float32),0,1),*r)
def pot(*_): return _jar([(84,30,4),(150,64,10),(204,102,20),(232,138,40),(248,178,84)],85)
def leaf(*_,w=30,h=56):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; t=.46+.20*(u<0)-.34*np.exp(-(u/.10)**2)+.16*(1-v)+_soft(5,91,w,h)*.16; return _own(_ramp(t,[(44,58,20),(92,112,44),(140,158,78),(186,198,122)]))
# The Bronze Age's pediment: pale plaster, a branch in the seat's colour to either side of where the sun is.
def pedb(*_,w=236,h=80): c=CREAM*(.985+_soft(16,95,w,h)*.12+_soft(4,96,w,h)*.06)[...,None]; m=_mask(w,h,lambda d,k:[_branch(d,(),k,w*.5+s*w*.235,h*.64,w*.27,.10*-1,s,n=5,leaf=.30) for s in (-1,1)]); return _over(np.clip(c,0,1).astype(np.float32),np.full((h,w),2/3,np.float32),m,_blue(w,h,.55,97,.10),SEAT)
# The gold of whole figures, deeper than that of rails and hems: they stand in the sun.
GRIF=[(92,44,6),(160,88,10),(216,140,22),(244,186,50),(255,226,130)]
# Half a wreath of gilt laurel, its foot at the bottom left; and a palmette. Their outlines are walked round by cut.py.
def sprig(*_,w=88,h=88):
    y,x=np.mgrid[0:h,0:w]; x=(x+.5)/w; y=(y+.5)/h; t=np.full((h,w),.0,np.float32); M=np.zeros((h,w),bool); E=_curve([(.03,.93),(.46,.94),(.96,.62),(.50,.17)],200)
    def leaf(a,g,L,r,lum):
        nonlocal t,M; b=(a[0]+np.cos(g)*L,a[1]+np.sin(g)*L); u,d=_seg(x,y,a,b); c=np.clip(u,0,1); half=r*np.sin(np.pi*c**.80)**.75; on=(u>0)&(u<1)&(np.abs(d)<half); q=np.where(on,d/np.maximum(half,1e-4),0)
        t=np.where(on,lum+.24*np.sqrt(np.clip(1-q*q,0,1))+.15*q*np.sign(np.cos(g)+.01)-.50*np.clip((np.abs(q)-.66)/.34,0,1)-.30*np.exp(-(q/.13)**2)+.10*c,t); M|=on
    d=np.stack([np.hypot(x-a,y-b) for a,b in E]).min(0); on=d<.026; t=np.where(on,.62-.35*d/.026,t); M|=on
    for i in range(6):
        k=int(18+i*31); a=E[k]; n=E[min(199,k+4)]; g=np.arctan2(n[1]-a[1],n[0]-a[0])
        for s,o in ((1,.60),(-1,.72)): leaf(a,g+s*o,.255-.012*i,.062,.50)
    leaf(E[190],np.arctan2(*(E[199]-E[190])[::-1]),.22,.060,.56); return _ramp(t+_soft(4,97,w,h)*.05,GRIF),np.ones((h,w),np.float32),(M,40)
def palm(*_,w=104,h=96):
    c0=(w/2,h*.80); L=[(0,.74,.135),(.42,.66,.115),(-.42,.66,.115),(.86,.56,.10),(-.86,.56,.10)]; t=np.zeros((h,w),np.float32); M=np.zeros((h,w),np.float32); y,x=np.mgrid[0:h,0:w]
    for a,l,b in L[::-1]: X=(x+.5-c0[0]); Y=(c0[1]-y-.5); u=(X*np.sin(a)+Y*np.cos(a))/(l*h); v=(X*np.cos(a)-Y*np.sin(a))/(b*h); half=np.clip(.36+.75*u,0,1)*np.sqrt(np.clip(1-np.clip((u-.72)/.28,0,1)**2,0,1)); on=(u>.05)&(u<1)&(np.abs(v)<half); s=np.where(on,v/np.maximum(half,.01),0); t=np.where(on,.44+.36*np.sqrt(np.clip(1-s*s,0,1))-.22*s+.06*u-.30*np.clip((np.abs(s)-.80)/.20,0,1),t); M=np.maximum(M,on)
    for s in (-1,1): X=(x+.5-w/2)*s-w*.335; Y=(y+.5)-h*.70; r=np.hypot(X,Y)/(w*.135); q=(r*1.5-np.arctan2(Y,X)/(2*np.pi))%1; on=r<1; t=np.where(on,.38+.46*np.clip(np.minimum(q,1-q)*3.2,0,1)-.08*(X+Y)/(w*.135),t); M=np.maximum(M,on)
    b=(np.abs(x+.5-w/2)<w*.36)&(y>h*.80)&(y<h*.985); t=np.where(b,.62-.30*((y-h*.80)/(h*.18)-.3),t); M=np.maximum(M,b); return _ramp(t+_soft(5,99,w,h)*.05,GRIF),np.ones((h,w),np.float32),(M>.5,34)
# The griffins. A line on them is dark in its groove and light beside it.
def _seg(x,y,a,b): dx,dy=b[0]-a[0],b[1]-a[1]; L=np.hypot(dx,dy); u=((x-a[0])*dx+(y-a[1])*dy)/L/L; return u,((x-a[0])*-dy+(y-a[1])*dx)/L
def _curve(p,n=40): t=np.linspace(0,1,n)[:,None]; p=[np.array(q,float) for q in p]; return ((1-t)**3*p[0]+3*(1-t)**2*t*p[1]+3*(1-t)*t*t*p[2]+t**3*p[3])
def _smooth(p): p=np.array([p[0],*p,p[-1]],float); u=np.linspace(0,1,8,endpoint=False)[:,None]; return np.vstack([.5*(2*b+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(3*b-a-3*c+d)*u**3) for a,b,c,d in zip(p,p[1:],p[2:],p[3:])]+[p[-1:]])
def _groove(t,w,h,pts,r=1.5,deep=.42):
    m=_mask(w,h,lambda d,k:d.line([(a*w*k,b*h*k) for a,b in _smooth(pts)],fill=255,width=max(1,int(r*k)),joint='curve')); e=_blur(m,.7); return t-deep*e+deep*.42*np.clip(_roll(e,2,1)-e,0,1)
# Beak, face, neck, breast and body, laid out flat: from the beak's tip at the left to the rump, from the back (above) to the belly; both sides wear it.
def griffin(*_,w=264,h=84):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; t=.70-.30*v+_soft(9,111,w,h)*.10+_soft(3,112,w,h)*.05
    # feathers down the neck, each lapping over the next; they end on the breast
    n,rows=6,9; f=np.clip((u-.265)/.03,0,1)*np.clip((.62+.05*np.sin(v*9)-u)/.07,0,1); k=np.full((h,w),0.,np.float32)
    for r in range(rows,-1,-1):
        for c in range(-1,n+1):
            cu=.262+r*.040; cv=(c+.5+(r%2)*.5)/n; X=(u-cu)/.062; Y=(v-cv)/(.60/n); q=np.where(X>0,X*X+Y*Y,Y*Y*1.15); on=(q<1)&(X>-.45); k=np.where(on,.68+.20*np.clip(X,-.4,1)-.52*np.clip((q-.55)/.45,0,1)**1.5-.12*np.exp(-(Y/.12)**2),k)
    t=t*(1-f)+(k*(1.06-.30*v))*f
    def g(pts,r=1.6,deep=.42):
        nonlocal t; t=_groove(t,w,h,pts,r*1.45,deep*1.12)
    # the beak, its corner and nostril; the brow and the eye under it; the cheek
    g([(0,.60),(.05,.60),(.10,.645),(.150,.70)],2.2,.62); g([(.104,.0),(.098,.22),(.112,.44),(.104,.60)],1.8,.5); g([(.060,.33),(.078,.31)],3.2,.6)
    g([(.128,.25),(.155,.195),(.198,.20),(.228,.29)],1.9,.50); e=np.hypot((u-.170)/.036,(v-.43)/.125); t=np.where(e<1.25,t-.30*np.clip(1.25-e,0,.5)*2,t); t=np.where(e<.86,.86-.2*e,t); t=np.where(np.hypot((u-.165)/.019,(v-.435)/.074)<1,.0,t); t=np.where(np.hypot((u-.159)/.006,(v-.395)/.022)<1,1,t)
    g([(.246,.10),(.262,.34),(.258,.62),(.232,.84),(.19,.95)],2.2,.5)
    # breast, shoulder, ribs, flank
    g([(.585,.98),(.625,.80),(.640,.60)],1.8,.34); g([(.655,.22),(.690,.42),(.690,.70),(.660,.92)],2.0,.42)
    for i in range(4): g([(.735+i*.040,.36+i*.015),(.752+i*.040,.55),(.744+i*.040,.76)],1.4,.24)
    g([(.905,.18),(.885,.45),(.900,.78)],2.0,.38); return _own(_ramp(t,GRIF))
# What is rolled up: the haunch and the paws.
def curl(*_,w=72):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); q=(r*2.35-np.arctan2(Y,X)/(2*np.pi)+.1)%1; e=np.minimum(q,1-q)*2; t=.18+.62*np.clip(e*1.7,0,1)**.8-.14*(X*.4+Y); t=np.where(r<.17,.80-.25*Y,t); t=np.where(r>.90,.30,t); return _own(_ramp(t+_soft(4,113,w,w)*.05,GRIF))
# A griffin's wing, its bow to the left: long feathers, short ones over their roots, over both the strong front edge.
def wing(*_,w=132,h=132):
    y,x=np.mgrid[0:h,0:w]; x=(x+.5)/w; y=(y+.5)/h; t=np.full((h,w),.05,np.float32); M=np.zeros((h,w),bool); E=_curve([(.13,.90),(.10,.52),(.20,.20),(.90,.06)],160); at=lambda s:E[int(round(s*159))]
    def feather(a,b,r,lum):
        nonlocal t,M; u,d=_seg(x,y,a,b); L=np.hypot(b[0]-a[0],b[1]-a[1]); d=d+.10*L*np.sin(np.clip(u,0,1)*np.pi); half=r*np.clip(.62+.7*u,0,1)*np.sqrt(np.clip(1-np.clip((u-.80)/.20,0,1)**2,0,1)); on=(u>-.05)&(u<1)&(np.abs(d)<half); q=np.where(on,d/np.maximum(half,1e-4),0)
        t=np.where(on,lum+.26*np.sqrt(np.clip(1-q*q,0,1))+.16*q-.46*np.clip((np.abs(q)-.72)/.28,0,1)-.16*np.exp(-(q/.10)**2)+.06*u,t); M|=on
    T=[(.985,.135),(.985,.275),(.955,.415),(.895,.55),(.81,.675),(.70,.79),(.565,.895),(.42,.965)]; n=len(T)
    for i in range(n-1,-1,-1): feather(at(.95-.86*i/(n-1)),T[i],.088,.44)
    for i in range(6,-1,-1): a=at(.90-.80*i/6); b=np.array(T[int(round(i*(n-1)/6))]); feather(a,a+(b-a)*(.50 if i else .42),.074,.54)
    D=np.stack([np.hypot(x-a,y-b) for a,b in E]); k=D.argmin(0); d=D.min(0); r=.072*(1-.42*k/159); on=d<r; side=((x-E[k,0])*.45+(y-E[k,1])*.75)/r; t=np.where(on,.66+.30*np.sqrt(np.clip(1-(d/r)**2,0,1))-.24*side-.42*np.clip((d/r-.74)/.26,0,1),t); M|=on
    return _ramp(t+_soft(4,101,w,h)*.05,GRIF),np.ones((h,w),np.float32),(M,24)
# Banners in the seat's colour. banner: a sun, a strip of the key, a gilt hem cut to two points; banner2: gilt at its sides, a fringe below; cloth: plain, a broad key and tassels.
def _cloth(w,h,seed,g=.72,folds=2.4,deep=.10): y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; c=_blue(w,h,g,seed,.08); return c*(1+deep*np.sin(u*2*np.pi*folds+v*1.3+seed)*(.35+.65*v)+.05*np.sin(u*2*np.pi*folds*2.3+v*2)-.14*np.clip(.06-v,0,1)/.06)[...,None],u,v
def _strip(c,a,y0,y1,n,x0=0):
    h,w=a.shape; s=(w-2*x0)/n/3; t=s*.46; band=_mask(w,h,lambda d,k:d.rectangle([x0*k,y0*k,(w-x0)*k,y1*k],fill=255)); lum=c.mean(-1,keepdims=True); c,a=_over(c,a,band,CREAM*(.80+.28*lum),2/3)
    def f(d,k): _hooks(d,k,n,s,t,(y0+y1)/2+1.5*s,x0); d.rectangle([0,0,x0*k,h*k],fill=0); d.rectangle([(w-x0)*k,0,w*k,h*k],fill=0)
    return _over(c,a,_mask(w,h,f),lum*.82*np.ones((1,1,3)),SEAT)
def _emblem(c,a,x,y,r): h,w=a.shape; s,m=_sun(int(2*r)); q=np.zeros((h,w),np.float32); p=np.zeros((h,w,3),np.float32); i,j=int(y-r),int(x-r); q[i:i+len(s),j:j+len(s)]=_blur(m,.6); p[i:i+len(s),j:j+len(s)]=s; c=c*(1-.38*np.clip(_roll(_blur(q,2),3,2)-q,0,1))[...,None]; return _over(c,a,q,p,1.)
def _gild(c,a,m,seed=5): c=c*(1-.32*np.clip(_roll(_blur(m,1.5),2,2)-m,0,1))[...,None]; return _over(c,a,m,_gilt(m,.60,1.3,1.4,.08,seed),1.)
def _out(c,a): return np.clip(c,0,1).astype(np.float32),a.astype(np.float32)
def banner(*_,w=72,h=164):
    c,u,v=_cloth(w,h,111); a=np.full((h,w),SEAT,np.float32); c,a=_strip(c,a,h*.665,h*.775,4); c,a=_emblem(c,a,w/2,h*.36,w*.40); e=8.5; m=_mask(w,h,lambda d,k:[d.line([(0,(h*.86)*k),(0,(h-e*.6)*k),(w/2*k,(h*.835+e*.5)*k),((w)*k,(h-e*.6)*k),(w*k,(h*.86)*k)],fill=255,width=int(e*k),joint='curve')]); return _out(*_gild(c,a,m))
def banner2(*_,w=96,h=118):
    c,u,v=_cloth(w,h,117,folds=2); a=np.full((h,w),SEAT,np.float32); c,a=_emblem(c,a,w/2,h*.42,w*.335); e=5.5; y=lambda x:(.74+.20*(1-abs(2*x-1)))*h
    def f(d,k): d.rectangle([0,0,e*k,y(0)*k],fill=255); d.rectangle([(w-e)*k,0,w*k,y(1)*k],fill=255); d.line([(0,(y(0)-e/2)*k),(w/2*k,(y(.5)-e/2)*k),(w*k,(y(1)-e/2)*k)],fill=255,width=int(e*k)); [d.rounded_rectangle([(i*w/13+.8)*k,(y((i+.5)/13)-1)*k,((i+1)*w/13-.8)*k,(y((i+.5)/13)+h*.075)*k],radius=2.4*k,fill=255) for i in range(13)]
    return _out(*_gild(c,a,_mask(w,h,f)))
def cloth(*_,w=66,h=136): c,u,v=_cloth(w,h,123,folds=1.6,deep=.13); a=np.full((h,w),SEAT,np.float32); c,a=_strip(c,a,h*.70,h*.855,3,3); m=_mask(w,h,lambda d,k:[d.rounded_rectangle([((i+.5)*w/6-3.4)*k,h*.915*k,((i+.5)*w/6+3.4)*k,h*k],radius=3*k,fill=255) for i in range(6)]); return _out(*_gild(c,a,m))
# A cloth gathered under a gilt button, wider below; linen woven with the key, fringed.
def drape(*_,w=84,h=156):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; v=(y+.5)/h; k=u/(.34+.62*np.clip(v*1.15,0,1)**.8); c=_blue(w,h,.70,131,.06)*(1+.26*np.cos(k*8.5)*(1-.45*v)-.22*np.clip(np.abs(k)-.75,0,1)*3)[...,None]; a=np.full((h,w),SEAT,np.float32); lum=c.mean(-1,keepdims=True); z=v-.055*np.abs(np.cos(k*4.2)); b=np.clip(1-np.abs(z-.70)/.075,0,1); b=np.clip(b*9,0,1); c,a=_over(c,a,b.astype(np.float32),CREAM*(.62+.52*lum),2/3)
    q=np.zeros((h,w),bool); s=(k*2.1+.02)%1; r=(z-.638)/.124; q|=(np.abs(r-.10)<.085)|((np.abs(s-.12)<.09)&(r>0)&(r<1))|((np.abs(r-.88)<.085)&(s<.70))|((np.abs(s-.66)<.09)&(r>.40)&(r<.95))|((np.abs(r-.46)<.085)&(s>.34)&(s<.74)); q&=b>.6; return _out(*_over(c,a,_blur(q.astype(np.float32),.6),lum*.80*np.ones((1,1,3)),SEAT))
def weft(*_,w=108,h=104):
    y,x=np.mgrid[0:h,0:w]; t=.70+.10*np.sin(x*np.pi/1.5)*np.sin(y*np.pi/1.5)+_soft(8,141,w,h)*.16-.10*np.clip(.08-y/h,0,1)*12; c=_ramp(t,[(120,84,44),(196,158,104),(232,204,156),(252,236,202)]); a=np.full((h,w),2/3,np.float32); y0,y1=h*.46,h*.74; band=_mask(w,h,lambda d,k:d.rectangle([0,y0*k,w*k,y1*k],fill=255)); g=np.clip(.52+.20*(t-.7)/.3,0,1); c,a=_over(c,a,band,np.dstack([g,g,g]),SEAT); s=8.6; n=int(w/s/3)+1; m=_mask(w,h,lambda d,k:_hooks(d,k,n,s,4.2,(y0+y1)/2+1.5*s)); c,a=_over(c,a,m,_ramp(t+.12,[(120,84,44),(196,158,104),(232,204,156),(255,244,216)]),2/3); f=(y>h*.87)&(((x*17/w)%1)>.74); c=np.where(f[...,None],c*.42,c); return _out(c,a)
# Slabs of white marble, a joint round each.
def mslab(*_,w=108,h=84): n=_soft(24,151,w,h)*1.1+_soft(8,152,w,h)*.4; y,x=np.mgrid[0:h,0:w]; q=np.abs(np.sin(x*.04+y*.06+n*4.5)); e=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y)); return _own(_ramp(.90-.16*np.clip(1-q*8,0,1)+_soft(5,153,w,h)*.07-.42*np.clip(1-e/1.6,0,1)+.06*np.clip(1-np.abs(e-3)/2,0,1),[(120,104,90),(186,172,156),(234,226,212),(253,248,238)]))
# Plaster in the shade: the back of a niche, the walls behind a row of columns.
def nook(*_,w=96,h=108): y,x=np.mgrid[0:h,0:w]; e=np.minimum(x,w-1-x)/w; return _own(_ramp(.60+_soft(20,161,w,h)*.12+_soft(4,162,w,h)*.07-.26*np.clip(1-y/(h*.42),0,1)-.16*np.clip(1-e/.16,0,1)+.10*y/h,[(74,52,38),(132,104,82),(180,152,126),(214,192,166)]))
