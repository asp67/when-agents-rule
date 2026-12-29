# What the Persians' cards show too small to be cut out, painted anew at the size it is needed: friezes of lozenges and rosettes on
# lapis blue or on the seat's colour, glazed bricks, the domes' tiles, lotus capitals, carpets, banners, the bulls. (paint.py has what
# every people shares, paintgreek.py the brushes and the griffin.)
import numpy as np
from paint import _soft,_ramp,_own
from paintgreek import GRIF,tablet2
from paintgreek import _mask,_blur,_roll,_relief,_gilt,_blue,_over,_cloth,_gild,_out,_target,_groove,GOLD,CREAM,SEAT,griffin,curl,wing
LAPIS=[(16,16,46),(36,38,98),(60,66,148),(92,108,190),(168,184,232)]
_g=lambda w,h:(lambda y,x:((x+.5),(y+.5)))(*np.mgrid[0:h,0:w].astype(np.float32))
def _lapis(w,h,t=.52,seed=201): return _ramp(t+_soft(13,seed,w,h)*.22+_soft(4,seed+1,w,h)*.12,LAPIS)
# Courses of glazed brick: every one a tone of its own, light on its upper edge, dark in the joints. Mirrored at its sides they still fit.
def _bricks(w,h,rows,per,seed,joint=1.7,wear=.12):
    x,y=_g(w,h); r=np.random.default_rng(seed); H=h/rows; j=np.minimum((y//H).astype(int),rows-1); L=w/per; s=x+(j%2)*L/2; i=(s//L).astype(int); a=np.minimum(s%L,L-s%L); b=y%H; b2=H-b; tone=r.uniform(-.09,.09,(rows,per+2))[j,i]; e=np.minimum(a,np.minimum(b,b2))
    return .62+tone+_soft(9,seed+1,w,h)*wear+_soft(3,seed+2,w,h)*wear*.6+.16*np.clip(1-np.abs(b-joint-1.6)/2,0,1)-.13*np.clip(1-(b2-joint)/3.4,0,1)-.42*np.clip(1-e/joint,0,1)
_seat=lambda t:(np.clip(np.dstack([t,t,t]),0,1).astype(np.float32),np.full(t.shape,SEAT,np.float32))
def glaze(*_,w=128,h=78): return _seat(_bricks(w,h,3,2,211)*1.04)
# one course of glazed bricks that round off at their upper edge; gilt, plain, round like a rod
def edge(*_,w=264,h=32): x,y=_g(w,h); v=y/h; t=_bricks(w,h,1,4,215,1.8,.10); return _seat(t*1.0+.16*np.exp(-((v-.26)/.13)**2)-.20*np.clip(v-.55,0,1))
def gold(*_,w=72,h=28): x,y=_g(w,h); v=y/h; t=.44+.42*np.exp(-((v-.32)/.17)**2)-.20*np.clip(v-.6,0,1)*2.2+.10*np.exp(-((v-.93)/.05)**2)-.12*np.clip(.1-v,0,1)*8+_soft(7,217,w,h)*.10+_soft(3,218,w,h)*.04; return np.clip(_ramp(t,GOLD),0,1),np.ones((h,w),np.float32)
def glazeb(*_,w=128,h=78): return _own(_ramp(_bricks(w,h,3,2,221)*.92,LAPIS))
def redb(*_,w=128,h=104): return _own(_ramp(_bricks(w,h,4,2,231,1.9,.20),[(84,26,14),(140,58,40),(192,98,72),(224,138,106),(246,184,150)]))
def pave(*_,w=116,h=116): return _own(_ramp(_bricks(w,h,3,2,241,1.6,.16)+.10,[(110,66,28),(176,122,66),(226,174,110),(248,212,152),(255,236,190)]))
# A rosette: petals with round ends, a groove down each, a button in the middle. Its outline has as many bows as it has petals.
def _ros(w,n=12,seed=251,hub=.27,ground=(84,40,8)):
    x,y=_g(w,w); X=x/w*2-1; Y=y/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); q=((a*n/(2*np.pi)+.5)%1-.5)*2; c=np.cos(np.pi/n)
    R=1-.13*q*q*(np.abs(q)>0); half=np.clip(r*np.pi/n,1e-3,9); cap=np.clip((r-(1-np.pi/n*.95))/(np.pi/n*.95),0,1); wide=np.sqrt(np.clip(1-cap*cap,0,1))*.94; on=(np.abs(q)<wide)&(r<1); s=np.where(on,q/np.maximum(wide,.05),0)
    t=.42+.36*np.sqrt(np.clip(1-s*s,0,1))-.20*np.exp(-(q*half/.035)**2)*np.clip((r-hub)*6,0,1)+.13*(-X-Y)*.7-.10*s*np.sign(np.sin(a)+.2)+.10*np.clip((r-.55)*2,0,1)+_soft(5,seed,w,w)*.06
    m=np.clip(on*1.,0,1); g=np.array(ground,np.float32)/255; col=_ramp(t,GOLD)*m[...,None]+g*(1-m[...,None]); d=np.clip((hub-r)*w/3,0,1)[...,None]; ring=np.clip((hub+.05-r)*w/3,0,1)[...,None]; col=col*(1-.55*ring); u=r/hub
    dome=_ramp(.60+.30*(-X-Y)/hub*.6*np.clip(u,0,1)+.24*np.exp(-((X+hub*.3)**2+(Y+hub*.3)**2)/(hub*hub*.12))-.22*np.clip(u-.78,0,1)*4,GOLD); return np.clip(col*(1-d)+dome*d,0,1),np.maximum(m,ring[...,0])
SCALLOP=lambda n,k=2:[v for i in range(n*k) for a in [i*2*np.pi/(n*k)] for r in [.5 if i%k==0 else .468] for v in (round(.5+np.sin(a)*r,3),round(.5-np.cos(a)*r,3))]
def rosette(*_,w=116): c,m=_ros(w,12); return np.clip(c,0,1).astype(np.float32),np.ones((w,w),np.float32),SCALLOP(12)
# The great shield over the barracks' gate: two rims, spokes, a boss.
def boss(*_,w=136):
    x,y=_g(w,w); X=x/w*2-1; Y=y/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); q=((a*12/(2*np.pi)+.5)%1-.5)*2; L=-X-Y; t=.60+.15*L+_soft(7,261,w,w)*.10+_soft(3,262,w,w)*.05
    for R,s in ((.80,1),(.92,-1),(.30,1)): t-=.40*np.exp(-((r-R)/.018)**2)-.18*np.exp(-((r-R+.032)/.02)**2)*np.clip(.6+L,0,1.5)
    k=(r>.36)&(r<.76); t=np.where(k,t-.34*np.exp(-(q*r/.10)**2)+.14*np.exp(-((q*r-.17)/.09)**2),t); d=np.hypot(X+.07,Y+.08); t=np.where(r<.28,.66+.55*L*.6+.30*np.exp(-(d/.09)**2)-.25*np.clip((r-.2)*8,0,1),t); t=t-.35*np.clip((r-.965)*20,0,1); return np.clip(_ramp(t,GOLD),0,1),np.ones((w,w),np.float32)
def shield2(*_,w=112):
    x,y=_g(w,w); X=x/w*2-1; Y=y/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); L=-X-Y; c=_blue(w,w,.68,263,.10)*(1+.13*L-.20*np.exp(-(((a*8/(2*np.pi))%1-.5)*r/.03)**2)*(r>.4))[...,None]; al=np.full((w,w),SEAT,np.float32); s,m=_ros(int(w*.50),10); M=np.zeros((w,w),np.float32); p=np.zeros((w,w,3),np.float32); o=(w-len(s))//2; M[o:o+len(s),o:o+len(s)]=m; p[o:o+len(s),o:o+len(s)]=s; c=c*(1-.4*np.clip(_roll(_blur(M,1.6),2,2)-M,0,1))[...,None]; c,al=_over(c,al,M,p,1.)
    rim=np.clip((r-.82)*w/3,0,1); c,al=_over(c,al,rim,_ramp(.62+.20*L-.40*np.clip((r-.95)*14,0,1)-.35*np.exp(-((r-.84)/.02)**2),GOLD),1.); return _out(c,al)
# --- friezes: four units to a picture, laid side by side and never mirrored ---
def _place(c,a,s,m,x,y): h,w=a.shape; k=len(s); M=np.zeros((h,w),np.float32); p=np.zeros((h,w,3),np.float32); i,j=int(round(y-k/2)),int(round(x-k/2)); u0,u1=max(0,-i),min(k,h-i); v0,v1=max(0,-j),min(k,w-j); M[i+u0:i+u1,j+v0:j+v1]=m[u0:u1,v0:v1]; p[i+u0:i+u1,j+v0:j+v1]=s[u0:u1,v0:v1]; c=c*(1-.45*np.clip(_roll(_blur(M,1.3),2,1)-M,0,1))[...,None]; return _over(c,a,M,p,1.)
def _edge(c,h): y=np.mgrid[0:h,0:c.shape[1]][0]; return c*(1-.45*np.clip(1-np.minimum(y,h-1-y)/2.2,0,1)+.10*np.clip(1-np.abs(y-4)/2,0,1))[...,None]
def _joints(c,w,n): x=np.mgrid[0:c.shape[0],0:w][1]+.5; d=np.abs((x/w*n+.5)%1-.5)*w/n; return c*(1-.30*np.clip(1-d/1.4,0,1))[...,None]
# a lozenge at (x,y), rx by ry: its distance from the middle, 1 at its edge
_loz=lambda w,h,x,y,rx,ry:(lambda X,Y:np.abs(X-x)/rx+np.abs(Y-y)/ry)(*_g(w,h))
def _gem(c,a,x,y,rx,ry,seed=5):                                                        # solid gilt, four facets to its point
    h,w=a.shape; X,Y=_g(w,h); X-=x; Y-=y; d=np.abs(X)/rx+np.abs(Y)/ry; m=np.clip((1-d)*ry*.8,0,1); f=np.where(Y<0,np.where(X<0,.86,.64),np.where(X<0,.60,.34)); f=np.where(d<.16,.92,f); return _over(c*(1-.40*np.clip(_roll(_blur(m,1.2),2,1)-m,0,1))[...,None],a,m,_ramp(f+_soft(4,seed,w,h)*.08+.14*np.clip(d-.75,0,1)*np.sign(-Y-X)*3,GOLD),1.)
def _frame(c,a,x,y,rx,ry,inner,alpha,k=.60):                                            # a gilt frame, something in it
    h,w=a.shape; X,Y=_g(w,h); d=np.abs(X-x)/rx+np.abs(Y-y)/ry; m=np.clip((1-d)*ry*.8,0,1); i=np.clip((k-d)*ry*.8,0,1); b=(d-k)/(1-k); up=np.where((Y-y)+(X-x)*.5<0,1,-1); g=_ramp(.60+.22*np.sqrt(np.clip(1-(2*b-1)**2,0,1))+.16*up*(1-2*b),GOLD); c,a=_over(c*(1-.40*np.clip(_roll(_blur(m,1.2),2,1)-m,0,1))[...,None],a,m,g,1.); f=np.where(Y<y,np.where(X<x,1.12,.98),np.where(X<x,.92,.74))[...,None]; return _over(c,a,i,np.clip(inner*f,0,1),alpha)
# lapis, lozenges framed in gilt with the seat's colour in them
def frieze(*_,h=56,u=68): w=4*u; c=_joints(_edge(_lapis(w,h),h),w,4); a=np.full((h,w),2/3,np.float32); s=_blue(w,h,.74,203,.08); return _out(*(lambda q:q)(_all(c,a,lambda c,a,i:_frame(c,a,(i+.5)*u,h/2,u*.42,h*.40,s,SEAT))))
def _all(c,a,f,n=4):
    for i in range(n): c,a=f(c,a,i)
    return c,a
# lapis, lozenges of gold, a grain of gold between each two
def frieze2(*_,h=56,u=60):
    w=4*u; c=_joints(_edge(_lapis(w,h,.46,205),h),w,2); a=np.full((h,w),2/3,np.float32)
    for i in range(4): c,a=_gem(c,a,(i+.5)*u,h/2,u*.30,h*.33)
    for i in range(5): c,a=_gem(c,a,i*u,h/2,5,6)
    return _out(c,a)
# the seat's colour, rosettes
def frieze3(*_,h=56,u=64): w=4*u; c=_joints(_edge(_blue(w,h,.66,207,.12),h),w,4); a=np.full((h,w),SEAT,np.float32); s,m=_ros(int(h*.76),8,hub=.30); return _out(*_all(c,a,lambda c,a,i:_place(c,a,s,m,(i+.5)*u,h/2)))
# blue lozenges side by side, gold and pale stone in the corners between them
def frieze4(*_,h=56,u=58):
    w=4*u; x,y=_g(w,h); X=(x/u)%1; Y=y/h; t=.66-.26*np.abs(2*Y-1)+_soft(6,209,w,h)*.12; c=_ramp(np.where(Y<.5,t+.06,t-.02),[(116,62,18),(190,120,44),(232,172,84),(252,216,144)]); a=np.full((h,w),2/3,np.float32); d=np.abs(X-.5)/.5+np.abs(Y-.5)/.5
    m=np.clip((.97-d)*22,0,1); i=np.clip((.84-d)*22,0,1); c,a=_over(c,a,m,_ramp(.44+.12*(Y<.5)+_soft(5,210,w,h)*.1,[(20,18,40),(60,56,100),(120,120,170)]),2/3); f=.52+np.where(Y<.5,np.where(X<.5,.16,.04),np.where(X<.5,-.02,-.16)); c,a=_over(c,a,i,_ramp(f+_soft(7,212,w,h)*.18,LAPIS),2/3); return _out(_edge(c,h),a)
# the seat's colour, lozenges of gold
def frieze5(*_,h=56,u=60): w=4*u; c=_joints(_edge(_blue(w,h,.62,213,.12),h),w,4); a=np.full((h,w),SEAT,np.float32); return _out(*_all(c,a,lambda c,a,i:_gem(c,a,(i+.5)*u,h/2,u*.30,h*.32)))
# the seat's colour, rosettes and framed blue lozenges by turns
def frieze6(*_,h=56,u=52):
    w=4*u; c=_joints(_edge(_blue(w,h,.66,215,.12),h),w,4); a=np.full((h,w),SEAT,np.float32); s,m=_ros(int(h*.74),10); b=_lapis(w,h,.56)
    for i in range(4): c,a=_place(c,a,s,m,(i+.5)*u,h/2) if i%2==0 else _frame(c,a,(i+.5)*u,h/2,u*.27,h*.27,b,2/3,.52)
    return _out(c,a)
# lapis, rosettes (round a tower); indigo, rosettes and lozenges by turns (the temples)
def frieze7(*_,h=56,u=104): w=4*u; c=_joints(_edge(_lapis(w,h),h),w,4); a=np.full((h,w),2/3,np.float32); s,m=_ros(int(h*.86),12); return _out(*_all(c,a,lambda c,a,i:_place(c,a,s,m,(i+.5)*u,h/2)))
def frieze8(*_,h=56,u=54):
    w=4*u; c=_joints(_edge(_ramp(.46+_soft(11,219,w,h)*.24+_soft(4,220,w,h)*.12,[(18,12,40),(50,38,86),(84,68,128),(120,104,166),(180,166,216)]),h),w,4); a=np.full((h,w),2/3,np.float32); s,m=_ros(int(h*.72),10)
    for i in range(4): c,a=_place(c,a,s,m,(i+.5)*u,h/2) if i%2==0 else _gem(c,a,(i+.5)*u,h/2,u*.21,h*.25)
    return _out(c,a)
def frieze9(*_,h=56,u=46): w=4*u; c=_joints(_edge(_ramp(.46+_soft(11,223,w,h)*.24+_soft(4,224,w,h)*.12,[(18,12,40),(50,38,86),(84,68,128),(120,104,166),(180,166,216)]),h),w,2); a=np.full((h,w),2/3,np.float32); return _out(*_all(c,a,lambda c,a,i:_gem(c,a,(i+.5)*u,h/2,u*.27,h*.27)))
# A tall panel of the academy: two lozenges in the seat's colour, one of gold between them.
def panel2(*_,w=60,h=196):
    c=_blue(w,h,.46,225,.14); a=np.full((h,w),SEAT,np.float32)
    for y in (h*.25,h*.75): X,Y=_g(w,h); d=np.abs(X-w/2)/(w*.42)+np.abs(Y-y)/(h*.20); m=np.clip((1-d)*16,0,1); f=np.where(Y<y,np.where(X<w/2,1.18,1.0),np.where(X<w/2,.92,.72)); f=np.where(d<.10,1.5,f); c,a=_over(c*(1-.4*np.clip(_roll(_blur(m,1.6),2,2)-m,0,1))[...,None],a,m,np.clip(_blue(w,h,.76,226,.08)*f[...,None],0,1),SEAT)
    return _out(*_gem(c,a,w/2,h/2,w*.30,h*.085))
# Round a pointed door: small lozenges, wide apart. Its foot is at the left.
def border(*_,h=40,u=56):
    w=4*u; c=_edge(_lapis(w,h,.54,217),h); a=np.full((h,w),2/3,np.float32); s=_blue(w,h,.80,218,.06); return _out(*_all(c,a,lambda c,a,i:_frame(c,a,(i+.5)*u,h/2,u*(.30 if i%2 else .24),h*.33,s,SEAT,.48)))
# Wool of the first ages: cream lozenges with hooks, two dashed lines.
def kilim(*_,h=60,u=48):
    w=4*u; x,y=_g(w,h); weave=.05*np.sin(y*np.pi/1.5)*np.sin(x*np.pi/1.5); c=_blue(w,h,.66,221,.12)*(1+weave)[...,None]; a=np.full((h,w),SEAT,np.float32)
    def f(d,k):
        L=lambda *P,t=3.4:d.line([(p*k,q*k) for p,q in P],fill=255,width=int(t*k),joint='curve')
        for i in range(0,4,2):
            X=(i+.5)*u; Y=h/2; r=17
            for q,t in ((r,4.2),(6.4,4.4)): L((X-q*1.12,Y),(X,Y-q),(X+q*1.12,Y),(X,Y+q),(X-q*1.12,Y),(X,Y-q),t=t)
            for sx in (-1,1):
                for sy in (-1,1): L((X+sx*13,Y+sy*13),(X+sx*17,Y+sy*9.4),t=2.6)
        for i in (1,3):
            X=(i+.5)*u; Y=h/2; L((X-7,Y),(X,Y-7),(X+7,Y),(X,Y+7),(X-7,Y),(X,Y-7),t=3.2)
            for q in (-1,1): L((X-5,Y+q*15),(X,Y+q*10.4),(X+5,Y+q*15),t=2.8); L((X+q*14,Y-5),(X+q*10.4,Y),(X+q*14,Y+5),t=2.8)
        for Y in (6.4,h-6.4):
            for j in range(w//8): d.rounded_rectangle([(j*8+.9)*k,(Y-1.4)*k,(j*8+7)*k,(Y+1.4)*k],radius=k,fill=255)
    return _out(*_over(_edge(c,h),a,_mask(w,h,f),np.array([250,214,160],np.float32)/255*(1+weave*2+_soft(3,222,w,h)*.2)[...,None],2/3))
# --- domes ---
# Glazed tiles in a net of joints (dome), in courses (dome2), and without any (dome3). Top of the picture: the top of the dome.
def _domed(w,h,rows,cols,shift,seed):
    x,y=_g(w,h); r=np.random.default_rng(seed); v=y/h; e=np.linspace(0,1,rows+1)**.86; t=np.zeros((h,w),np.float32); j=np.clip(np.searchsorted(e,v.ravel())-1,0,rows-1).reshape(h,w); b=(v-e[j])*h; b2=(e[j+1]-v)*h; L=w/cols; s=x+(j%2)*L/2*shift; i=(s//L).astype(int); a=np.minimum(s%L,L-s%L); d=np.minimum(a,np.minimum(b,b2))
    t=.66+r.uniform(-.06,.06,(rows,cols+2))[j,i]+_soft(9,seed+1,w,h)*.14+_soft(3,seed+2,w,h)*.05+.17*np.exp(-((v-.36)/.16)**2)-.16*v**3; t+=.16*np.clip(1-np.abs(b-3)/2,0,1)+.10*np.clip(1-np.abs(s%L-3)/2,0,1)-.10*np.clip(1-b2/4,0,1); return t-.40*np.clip(1-d/1.7,0,1)
def dome(*_,w=108,h=132): return _seat(_domed(w,h,5,2,0,271))
def dome2(*_,w=108,h=132): return _seat(_domed(w,h,7,2,1,275))
def dome3(*_,w=84,h=132): x,y=_g(w,h); u=x/w*2-1; v=y/h; return _seat(.68-.20*u**4+.18*np.exp(-((v-.34)/.13)**2-((u+.25)/.55)**2)-.14*v**3+_soft(14,281,w,h)*.16+_soft(4,282,w,h)*.07)
# The shaft of a column in the seat's colour: fluted, or smooth.
def flutep(*_,w=120,h=132): x,y=_g(w,h); u=(x/w*4)%1; t=.60+.24*np.cos((u-.30)*2*np.pi)-.30*np.exp(-((u-.97)/.07)**2)-.30*np.exp(-((u+.03)/.07)**2)+_soft(12,287,w,h)*.12+_soft(4,288,w,h)*.07-.10*np.clip(y/h-.8,0,1)*3; return _seat(t)
def glazed(*_,w=84,h=96): x,y=_g(w,h); return _seat(.66+_soft(13,289,w,h)*.20+_soft(5,290,w,h)*.12-.12*np.clip(y/h-.8,0,1)*3-.14*np.clip(.1-y/h,0,1)*8)
# The gilt leaves round a dome's foot.
def petals(*_,w=224,h=72):
    x,y=_g(w,h); u=w/4; X=(x/u)%1*2-1; Y=1-y/h; top=.96; half=np.where(Y<.42,.86+.10*np.sin(Y/.42*np.pi/2),np.sqrt(np.clip((top-Y)/(top-.42),0,1))*.96); on=(np.abs(X)<half)&(Y<top); q=np.abs(X)/np.maximum(half,.02); c=_blue(w,h,.50,285,.10); a=np.full((h,w),SEAT,np.float32)
    ang=np.arctan2(X*.8,Y+.10); f=np.abs(((ang*7/np.pi+.5)%1)-.5)*2; t=np.where(q>.74,.74-.5*np.clip(q-.9,0,1)*4,.56+.22*(1-f)-.20*np.exp(-(q-.72)**2/.002)); t-=.35*np.exp(-((np.hypot(X*.7,Y-.02)-.20)/.05)**2); return _out(*_over(c*(1-.4*np.clip(1-y/9,0,0))[...,None],a,_blur(on*1.,.6),_ramp(t+_soft(4,286,w,h)*.07+.10*(Y-.4),GOLD),1.))
# --- capitals: four leaves to a picture ---
def _leaves(field,alpha,w=208,h=92):
    x,y=_g(w,h); u=w/4; X=(x/u)%1*2-1; Y=1-y/h; top=.90-.16*X*X; rib=np.abs(np.abs(X)-1)/(.16+.05*Y); r2=np.abs(np.abs(X)-.36*Y)/(.075); c=field*(1+.26*np.clip(1-np.abs(np.abs(X)-.16*Y)/.12,0,1)-.30*np.clip(np.abs(X)-.55,0,1)+.18*(Y-.5))[...,None]; a=np.full((h,w),alpha,np.float32)
    g=np.maximum(np.clip((1-rib)*3,0,1),np.clip((1-r2)*3,0,1)*(Y<top)*(Y>.08)); lit=.52+.32*np.sqrt(np.clip(1-np.minimum(rib,r2)**2,0,1)); arch=np.clip(1-np.abs(Y-top)/.075,0,1); g=np.maximum(g,np.clip(arch*3,0,1)); lit=np.where(arch>.05,.56+.34*arch+.1*(Y>top),lit); over=Y>top+.05; g=np.where(over,1,g); lit=np.where(over,.36+.10*np.cos(X*np.pi),lit); foot=Y<.05; g=np.where(foot,1,g); lit=np.where(foot,.5,lit)
    c=c*(1-.38*np.clip(_roll(_blur(g,1.5),1,2)-g,0,1))[...,None]; return _out(*_over(c,a,_blur(g,.5),_ramp(lit+_soft(4,291,w,h)*.08,GOLD),1.))
def lotus(*_): return _leaves(_ramp(.52+_soft(8,292,208,92)*.20,[(20,26,60),(44,62,122),(84,112,178),(140,168,216)]),2/3)
def lotus2(*_): return _leaves(_blue(208,92,.66,293,.12),SEAT)
# Of bronze: a sheaf of gilt stalks, their heads curled.
def fan(*_,w=176,h=92):
    x,y=_g(w,h); u=w/4; X=(x/u)%1*2-1; Y=1-y/h; q=X*1.0; s=np.sqrt(np.clip(1-(X/.90)**2,0,1)); t=.34+.46*s-.10*X; hx,hy=X/.92,(Y-.78)/.20; r=np.hypot(hx,hy); k=(r*1.6-np.arctan2(hy,hx)/(2*np.pi))%1; t=np.where(r<1,.40+.44*np.clip(np.minimum(k,1-k)*3.4,0,1)-.12*(hx-hy),t); t=np.where(np.abs(X)>.93,.10,t); t=np.where((Y>.80)&(r>=1),.16,t); t-=.25*np.clip(1-np.abs(Y-.55)/.05,0,1)*(r>=1); return np.clip(_ramp(t+_soft(4,295,w,h)*.08,GOLD),0,1),np.ones((h,w),np.float32)
# A lotus bud: a row of pointed leaves that open, another behind it, the closed heart over them.
BUD=[(56,24,4),(136,74,8),(208,134,18),(248,186,46),(255,226,116)]
def bud(*_,w=192,h=120):
    x,y=_g(w,h); u=w/4; Y=1-y/h; t=.16+.10*Y+_soft(5,297,w,h)*.08
    for sh,b,H,k in ((0,.34,.66,.10),(.5,.06,.74,.04),(0,-.14,.66,0)):
        X=((x/u+sh)%1)*2-1; v=(Y-b)/H; half=np.where(v<.46,.80+.18*np.sin(np.clip(v,0,1)/.46*np.pi/2),.98*np.sqrt(np.clip(1-((np.clip(v,0,1)-.46)/.54)**1.7,0,1))); on=(np.abs(X)<half)&(v<1)&(v>-.4); q=np.where(on,X/np.maximum(half,.03),0); e=np.minimum((half-np.abs(X))*u*.5,(1-v)*H*h); f=.36+k+.32*np.sqrt(np.clip(1-q*q,0,1))-.12*q+.14*np.clip(v-.5,0,1)-.20*np.exp(-(q/.07)**2)*np.clip(1-v,0,1)
        t=np.where(on,f-.62*np.clip(1-e/2.2,0,1),t)
    return np.clip(_ramp(t+_soft(4,298,w,h)*.05,BUD),0,1),np.ones((h,w),np.float32)
# One leaf of such a bud, turned outwards. Its foot is at the bottom, its point at the top; the corners outside it are not used.
def petal(*_,w=44,h=56):
    x,y=_g(w,h); v=1-y/h; X=x/w*2-1; half=np.clip(np.where(v<.5,.46+.54*(v/.5),2*(1-v)),.02,1); q=np.clip(X/half,-1,1); e=np.minimum((half-np.abs(X))*w*.5,99); t=.38+.30*np.sqrt(np.clip(1-q*q,0,1))-.12*q+.20*np.clip(v-.3,0,1)-.10*np.exp(-(q/.09)**2)*np.clip(1-v,0,1)-.42*np.clip(1-e/2.6,0,1)
    return np.clip(_ramp(t+_soft(4,301,w,h)*.06,BUD),0,1),np.ones((h,w),np.float32)
# The great bowl: fluted leaves of dark gold, their lips turned out and bright.
def bowl(*_,w=192,h=104):
    x,y=_g(w,h); u=w/4; X=(x/u)%1*2-1; Y=1-y/h; lip=.93-.16*X*X; s=np.sqrt(np.clip(1-(X/.93)**2,0,1)); t=.14+.40*s-.10*X+.10*Y+.16*np.exp(-((np.abs(X+.18)-.30)/.13)**2)*np.clip(Y*1.4,0,1); d=(Y-lip)/.085; t=np.where(np.abs(d)<1,.52+.40*np.sqrt(np.clip(1-d*d,0,1))-.08*X,t); t=np.where((d<-1)&(d>-2.4),t-.20*(1-(-d-1)/1.4),t); t=np.where(d>=1,.10,t); t=np.where((np.abs(X)>.93)&(d<1),.03,t); return np.clip(_ramp(t+_soft(5,299,w,h)*.10,[(52,24,4),(118,64,8),(188,116,16),(240,176,44),(255,226,128)]),0,1),np.ones((h,w),np.float32)
# --- cloth ---
def _wool(w,h,seed,g=.70): x,y=_g(w,h); return _blue(w,h,g,seed,.10)*(1+.06*np.sin(y*np.pi/1.4)*np.sin(x*np.pi/1.4)+.03*np.sin(y*np.pi*.9))[...,None]
def carpet(*_,w=112,h=52): c=_wool(w,h,301); a=np.full((h,w),SEAT,np.float32); return _out(*_gild(c,a,_mask(w,h,lambda d,k:[d.rectangle([x*w*k,0,(x+.105)*w*k,h*k],fill=255) for x in (.075,.82)])))
def rug(*_,w=104,h=120):
    c=_wool(w,h,303); a=np.full((h,w),SEAT,np.float32); m=_mask(w,h,lambda d,k:[d.rectangle([b*k,b*k,(w-b)*k,(h-b)*k],outline=255,width=int(t*k)) for b,t in ((5,2.6),(13,1.8))]+[d.line([((w/2-r)*k,h/2*k),(w/2*k,(h/2-r)*k),((w/2+r)*k,h/2*k),(w/2*k,(h/2+r)*k),((w/2-r)*k,h/2*k),(w/2*k,(h/2-r)*k)],fill=255,width=int(3*k)) for r in (20,9)]); return _out(*_over(c,a,m,np.array([240,196,150],np.float32)/255*(1+_soft(3,304,w,h)*.3)[...,None],2/3))
def _fringe(d,k,w,y,h,n): [d.rounded_rectangle([(i*w/n+.7)*k,y*k,((i+1)*w/n-.7)*k,h*k],radius=2*k,fill=255) for i in range(n)]
def banner(*_,w=88,h=136):
    c,u,v=_cloth(w,h,311,.70,2.0); a=np.full((h,w),SEAT,np.float32); s,m=_ros(int(w*.62),12); c,a=_place(c,a,s,m,w/2,h*.42); e=5.6
    def f(d,k): d.rectangle([0,0,e*k,h*.90*k],fill=255); d.rectangle([(w-e)*k,0,w*k,h*.90*k],fill=255); d.rectangle([0,(h*.855)*k,w*k,(h*.90)*k],fill=255); _fringe(d,k,w,h*.905,h,13)
    return _out(*_gild(c,a,_mask(w,h,f)))
def banner3(*_,w=88,h=128):
    c,u,v=_cloth(w,h,315,.68,1.6,.07); x,y=_g(w,h); c=c*(1+.07*np.sin(y*np.pi/1.4)*np.sin(x*np.pi/1.4))[...,None]; a=np.full((h,w),SEAT,np.float32)
    def f(d,k):
        d.rectangle([0,0,5*k,h*.88*k],fill=255); d.rectangle([(w-5)*k,0,w*k,h*.88*k],fill=255); d.rectangle([0,(h*.85)*k,w*k,(h*.885)*k],fill=255); X,Y=w/2,h*.43; n=5
        for r in (25,9):
            m=n if r>9 else 2
            for sx in (-1,1):
                for sy in (-1,1):
                    for i in range(m+1): t=i/m; p=(X+sx*r*(1-t),Y+sy*r*t*1.06); q=3.3 if r>9 else 2.6; d.rectangle([(p[0]-q)*k,(p[1]-q*.62)*k,(p[0]+q)*k,(p[1]+q*.62)*k],fill=255)
        _fringe(d,k,w,h*.89,h,14)
    return _out(*_over(c*(1-.3*0),a,_mask(w,h,f),np.array([248,206,128],np.float32)/255*(1+_soft(3,316,w,h)*.24+.10*(np.sin(x*np.pi/1.5)))[...,None],2/3))
# Pale linen, a zigzag woven into it in the seat's colour, yellow tassels.
def weft(*_,w=96,h=124):
    x,y=_g(w,h); t=.70+.10*np.sin(x*np.pi/1.5)*np.sin(y*np.pi/1.5)+_soft(8,321,w,h)*.16; c=_ramp(t,[(120,84,44),(196,158,104),(232,204,156),(252,236,202)]); a=np.full((h,w),2/3,np.float32); y0,y1=h*.36,h*.66; band=_mask(w,h,lambda d,k:d.rectangle([0,y0*k,w*k,y1*k],fill=255)); g=np.clip(.62+.24*(t-.7)/.3,0,1); c,a=_over(c,a,band,np.dstack([g,g,g]),SEAT)
    def f(d,k):
        n=3; u=w/n; Y=(y0+y1)/2; r=(y1-y0)*.30
        for s in (-1,1): d.line([((i*u/2)*k,(Y+s*(r if i%2 else -r))*k) for i in range(2*n+1)],fill=255,width=int(3.6*k),joint='curve')
        for q in (y0+2.6,y1-2.6): d.line([(0,q*k),(w*k,q*k)],fill=255,width=int(1.6*k))
    c,a=_over(c,a,_mask(w,h,f),_ramp(t+.10,[(120,84,44),(196,158,104),(232,204,156),(255,244,216)]),2/3); m=_mask(w,h,lambda d,k:_fringe(d,k,w,h*.87,h,11)); c=c*(1-.5*(y>h*.87))[...,None]; return _out(*_over(c,a,m,_ramp(.62+_soft(3,322,w,h)*.5-.2*((x*11/w)%1-.5),[(150,84,14),(216,146,30),(250,204,84)]),2/3))
def tcloth(*_,w=96,h=72): c,u,v=_cloth(w,h,325,.72,1.5); a=np.full((h,w),SEAT,np.float32); return _out(*_gild(c,a,_mask(w,h,lambda d,k:[d.rectangle([x*k,0,(x+2.4)*k,h*.74*k],fill=255) for x in (6,w-8.4)]+[d.rectangle([0,h*.74*k,w*k,h*.80*k],fill=255),_fringe(d,k,w,h*.80,h,15)])))
# --- jars, quivers, flowers, targets ---
def terra(*_,w=120,h=96): x,y=_g(w,h); v=y/h; t=.62-.26*np.clip((v-.62)/.38,0,1)**1.4+.10*np.exp(-((v-.30)/.12)**2)+.035*np.sin(v*np.pi*2*9)+_soft(11,331,w,h)*.14+_soft(4,332,w,h)*.08-.20*np.exp(-((v-.13)/.022)**2)-.16*np.exp(-((v-.46)/.018)**2); return _own(_ramp(t,[(96,38,14),(158,78,36),(206,118,64),(236,162,104),(252,206,160)]))
def jarp(*_,w=184,h=112):
    x,y=_g(w,h); v=y/h; t=.72-.30*np.clip((v-.72)/.28,0,1)**1.4-.12*np.clip((.2-v)/.1,0,1)+_soft(11,335,w,h)*.14+_soft(4,336,w,h)*.08; c=_ramp(t,[(110,58,18),(178,110,46),(222,162,86),(244,198,124),(252,226,168)]); a=np.full((h,w),2/3,np.float32); u=w/8; S=_blue(w,h,.70,337,.08); L=_lapis(w,h,.56)
    for i in range(8): c,a=_frame(c,a,(i+.5)*u,h*.55,u*.40,h*.15,L if i%2 else S,2/3 if i%2 else SEAT,.70)
    return _out(c*(1-.30*np.exp(-((v-.36)/.016)**2)-.30*np.exp(-((v-.75)/.016)**2)-.30*np.exp(-((v-.17)/.02)**2))[...,None],a)
def quiver(*_,w=96,h=112):
    x,y=_g(w,h); v=y/h; c=_blue(w,h,.68,341,.14); a=np.full((h,w),SEAT,np.float32); R=_ramp(.5+_soft(4,342,w,h)*.2,[(130,52,8),(214,110,24),(244,170,60)])
    for i in range(2): c,a=_frame(c,a,(i+.5)*w/2,h*.50,w*.155,h*.25,R,2/3,.62)
    return _out(*_gild(c,a,_mask(w,h,lambda d,k:[d.rectangle([0,p*h*k,w*k,q*h*k],fill=255) for p,q in ((.04,.13),(.86,.96))])))
def bloom(*_,w=60):
    x,y=_g(w,w); X=x/w*2-1; Y=y/w*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y); q=((a*6/(2*np.pi)+.5)%1-.5)*2; on=(r<.98*(1-.16*q*q)); t=np.where(on,.98-.20*q*q-.22*np.exp(-(q/.12)**2)*(r>.3)+.06*(-X-Y),.42)-.18*np.clip(.42-r,0,1)*2; al=np.full((w,w),SEAT,np.float32); c=np.dstack([t,t,t]); return _out(*_over(c,al,np.clip((.24-r)*w/3,0,1),_ramp(.7-.5*(X+Y),[(150,80,10),(232,170,40),(255,228,120)]),2/3))
def target(*_): c,a=_target(128,True); m=(a<.5)[...,None]; l=c.mean(-1); return _out(np.where(m,_ramp(l*.86-.02,LAPIS),c),np.full(a.shape,2/3))
# Bright steel, a ridge along it: what the sabres are made of.
def steel(*_,w=64,h=28): x,y=_g(w,h); v=y/h; t=np.where(v<.5,.92-.10*v,.60+.25*(v-.5))+_soft(6,351,w,h)*.10; return _own(_ramp(t,[(110,92,78),(178,162,144),(230,218,198),(255,250,236)]))
def blue(*_,w=96,h=72): return _seat(_blue(w,h,.70,45,.16)[...,0])
# A lozenge by itself: a gilt frame, the seat's colour in it. An arrow's feather. The seat's colour in a tile over a roof's ridge.
def gem(*_,w=96): c=np.zeros((w,w,3),np.float32)+np.array(GOLD[1],np.float32)/255; return _out(*_frame(c,np.ones((w,w),np.float32),w/2,w/2,w*.55,w*.55,_blue(w,w,.76,361,.10),SEAT,.62))
def fletch(*_,w=26,h=34): x,y=_g(w,h); u=np.abs(x/w*2-1); return _seat(.98-.26*np.exp(-(u/.16)**2)-.12*(np.sin((y+u*9)*1.25)>.55)-.10*u+_soft(4,363,w,h)*.1)
# The bull that lies on a column, in profile: its muzzle at the left, curls down its neck, ribs, a haunch. Both sides wear it.
def bull(*_,w=264,h=84):
    x,y=_g(w,h); u=x/w; v=y/h; t=.70-.30*v+_soft(9,371,w,h)*.10+_soft(3,372,w,h)*.05; k=np.full((h,w),0.,np.float32); f=np.clip((u-.225)/.02,0,1)*np.clip((.47+.04*np.sin(v*7)-u)/.05,0,1)
    n,rows=5,8
    for r in range(rows):                                                               # curls, row by row, each a small snail
        for c in range(n+1): cu=.235+r*.032; cv=(c+(r%2)*.5)/n; X=(u-cu)/.020; Y=(v-cv)/(.53/n); q=np.hypot(X,Y); on=q<1; s=(q*1.25-np.arctan2(Y,X)/(2*np.pi))%1; k=np.where(on,.34+.52*np.clip(np.minimum(s,1-s)*3.2,0,1)-.10*Y,k)
    t=t*(1-f)+np.where(k>0,k*(1.10-.34*v),.20)*f
    def g(pts,r=1.6,deep=.42):
        nonlocal t; t=_groove(t,w,h,pts,r*1.45,deep*1.12)
    g([(0,.66),(.030,.64),(.062,.70),(.078,.78)],2.2,.6); g([(.070,.05),(.060,.35),(.074,.62)],1.6,.32); t=np.where(np.hypot((u-.022)/.012,(v-.40)/.060)<1,.06,t)
    g([(.108,.26),(.132,.20),(.162,.25)],1.8,.5); e=np.hypot((u-.136)/.026,(v-.40)/.105); t=np.where(e<1.25,t-.30*np.clip(1.25-e,0,.5)*2,t); t=np.where(e<.86,.86-.2*e,t); t=np.where(np.hypot((u-.133)/.014,(v-.405)/.066)<1,.0,t); t=np.where(np.hypot((u-.129)/.005,(v-.37)/.02)<1,1,t)
    g([(.205,.06),(.216,.36),(.206,.70),(.176,.95)],2.2,.5); g([(.515,.20),(.545,.42),(.545,.70),(.520,.94)],2.0,.42)
    for i in range(5): g([(.600+i*.046,.34+i*.012),(.618+i*.046,.55),(.610+i*.046,.78)],1.4,.24)
    g([(.875,.16),(.850,.45),(.868,.80)],2.0,.38); return _own(_ramp(t,GRIF))
def leaf(*_,w=44,h=72): x,y=_g(w,h); u=np.abs(x/w*2-1); q=np.exp(-(u/.10)**2); return _own(_ramp(.60-.22*u-.22*q+.16*np.exp(-((u-.42)/.22)**2)-.16*(y/h)+_soft(5,381,w,h)*.1,[(20,58,10),(52,112,22),(104,172,42),(164,216,84),(214,244,140)]))
def gemb(*_,w=60,h=72): c=np.zeros((h,w,3),np.float32)+np.array(GOLD[1],np.float32)/255; return _out(*_frame(c,np.ones((h,w),np.float32),w/2,h/2,w*.55,h*.55,_lapis(w,h,.62,365),2/3,.72))
def indigo(*_,w=80,h=56): return _own(_edge(_ramp(.46+_soft(11,367,w,h)*.24+_soft(4,368,w,h)*.12,[(18,12,40),(50,38,86),(84,68,128),(120,104,166),(180,166,216)]),h))
# Boards painted in the seat's colour: what the Bronze Age laid on its roofs.
def splank(*_,w=132,h=96):
    x,y=_g(w,h); n=4; b=y%(h/n); r=np.random.default_rng(391); tone=r.uniform(-.07,.07,n)[np.minimum((y//(h/n)).astype(int),n-1)]; grain=_soft(14,392,w*4,h)[:,::4]*.16+_soft(3,393,w*8,h)[:,::8]*.18; return _seat(.66+tone+grain+.14*np.clip(1-np.abs(b-3)/2,0,1)-.46*np.clip(1-np.minimum(b,h/n-b)/1.7,0,1))
