# What the cards of Yamato show too small to be cut out, or half covered, painted anew at the size it is needed: the gilt sun, screens of
# paper, lattices, doors with their fittings, cloths, ropes of straw, strips of bark, rice, the foxes' and the fishes' skin.
# (paint.py has what every people shares; the helpers are those of paintgreek.py.)
import numpy as np
from paint import _soft,_ramp,_own
from paintgreek import _mask,_blur,_roll,_relief,_gilt,_over,_cloth,_emblem,_out,GOLD,SEAT
WOOD=[(38,22,14),(74,44,28),(112,70,44),(150,100,66),(188,136,94)]; PAPER=[(176,112,48),(232,176,92),(250,222,164),(255,241,206),(255,250,232)]
def _grid(w,h): y,x=np.mgrid[0:h,0:w]; return (x+.5)/w,(y+.5)/h
def _grey(t): t=np.clip(t,0,1); return np.dstack([t,t,t]).astype(np.float32)
# Boards standing side by side, n of them, each of its own shade, a dark joint between two. As a value to colour.
def _boards(w,h,n,seed,base=.50):
    u,v=_grid(w,h); r=np.random.default_rng(seed); k=np.minimum((u*n).astype(int),n-1); q=(u*n)%1; e=np.minimum(q,1-q)*w/n; grain=np.asarray(np.repeat(_soft(3,seed,w,max(4,h//14)),h//max(4,h//14)+1,0)[:h],np.float32); return base+(r.random(n)-.5)[k]*.12+grain*.16+_soft(18,seed+1,w,h)*.08+.10*np.exp(-((e-2.4)/1.2)**2)-.40*np.exp(-(e/1.1)**2)
# The sun disc: a raised rim, a shallow bowl inside it.
def disc(*_,w=112):
    u,v=_grid(w,w); X=u*2-1; Y=v*2-1; r=np.hypot(X,Y); t=.62-.20*(X+Y)*.7+_soft(9,201,w,w)*.10+_soft(3,202,w,w)*.05+.26*np.exp(-(((X+.24)**2+(Y+.30)**2)/.07)); t=np.where(r>.80,.70-.26*(X+Y)*.7+.18*np.exp(-((r-.89)/.045)**2),t); t-=.46*np.exp(-((r-.79)/.026)**2)+.40*np.clip((r-.955)/.045,0,1); return _ramp(t,GOLD),np.ones((w,w),np.float32)
def ball(*_,w=72,h=56): u,v=_grid(w,h); t=.80-.46*v+.22*np.exp(-(((u-.42)/.13)**2+((v-.26)/.13)**2))+.14*np.exp(-((v-.92)/.08)**2)+_soft(8,203,w,h)*.10; return _ramp(t,GOLD),np.ones((h,w),np.float32)
# Screens of paper: cells of 30, a slender bar round each; whoever uses them takes as many cells as he needs.
def shoji(*_,nx=4,ny=5,s=30):
    w,h=nx*s,ny*s; u,v=_grid(w,h); x=(u*nx)%1; y=(v*ny)%1; e=np.minimum(np.minimum(x,1-x),np.minimum(y,1-y))*s; X,Y=np.floor(u*nx),np.floor(v*ny); own=np.sin(X*7.3+Y*4.1)*.05; t=.76+own+.16*np.exp(-(((x-.5)**2+(y-.55)**2)/.12))+_soft(7,205,w,h)*.07-.30*np.clip(1-(e-1.9)/2.6,0,1); c=_ramp(t,PAPER); m=np.clip(2.6-e,0,1)[...,None]; b=_ramp(.52+.18*(np.where(x<.5,x,1-x)*s<y*s)+_soft(4,206,w,h)*.12,[(92,46,16),(142,82,34),(188,122,58)]); return _own(c*(1-m)+b*m)
# A leaf of the house's sliding doors: upright bars before paper; a leaf of the academy's: a lattice of squares.
def koshi(*_,w=84,h=150):
    u,v=_grid(w,h); x=(u-.12)/.76; n=7; q=(x*n)%1; glow=_ramp(.60+.10*np.sin(v*7)+_soft(9,207,w,h)*.16+.14*np.exp(-((q-.5)/.3)**2),[(150,84,22),(214,142,46),(246,196,96),(255,226,150)]); bar=(np.abs(q-.5)>.27)|(x<.02)|(x>.98); bar|=(np.abs(v-.635)<.013)|(np.abs(v-.82)<.011)|(np.abs(v-.50)<.010)|(np.abs(v-.24)<.010)|(v<.03)|(v>.935); t=.40+_soft(3,208,w,h)*.12+_soft(16,209,w,h)*.10+.14*((q-.5>0)&(q<.86))-.10*(np.abs(v-.635)<.004); e=np.minimum(u,1-u)*w; t=np.where(e<9,.46+.12*np.exp(-((e-3)/1.4)**2)-.34*np.exp(-(e/1.)**2)-.16*np.exp(-((e-9)/1.2)**2)+_soft(4,210,w,h)*.12,t); m=_blur(bar.astype(np.float32),.6)[...,None]; return _own(glow*(1-m)+_ramp(t,WOOD)*m)
def grid(*_,w=66,h=138):
    u,v=_grid(w,h); x=(u-.10)/.80*3; y=(v-.03)/.80*6; a=x%1; b=y%1; hole=(np.abs(a-.5)<.31)&(np.abs(b-.5)<.32)&(x>0)&(x<3)&(y>0)&(y<6); glow=_ramp(.56+.24*(1-b)*(1-a)+_soft(6,211,w,h)*.20,[(140,74,16),(206,130,34),(240,182,72),(255,220,130)]); t=.38+_soft(3,212,w,h)*.12+_soft(14,213,w,h)*.12+.12*((np.abs(a-.5)>.31)&(a>.5)&(v<.83)); t-=.20*np.exp(-((v-.86)*h/1.2)**2)+.3*np.exp(-(np.minimum(u,1-u)*w/1.1)**2); m=_blur(hole.astype(np.float32),.6)[...,None]; return _own(_ramp(t,WOOD)*(1-m)+glow*m)
# Doors of boards, two leaves: gilt hinges and corners, a sun over the joint, half on either leaf, two tassels under it. The temple's are dark, the shrine's red.
def _doors(w,h,seat,seed):
    u,v=_grid(w,h); t=_boards(w,h,8,seed,.44)-.42*np.exp(-((u-.5)*w/1.4)**2)-.12*np.clip(.16-v,0,1)/.16; e=np.minimum(v,1-v)*h; t=np.where(e<9,t*.6+.22+.12*np.exp(-((e-2)/1.2)**2)-.26*np.exp(-((e-9)/1.1)**2),t)
    c=_grey(t*1.18+.10) if seat else _ramp(t,WOOD); a=np.full((h,w),SEAT if seat else 2/3,np.float32)
    def f(d,k):
        L=lambda *p,r=0:d.polygon([(x*k,y*k) for x,y in p],fill=255)
        for s in (0,1):
            X=lambda x:w-x if s else x
            for y in (h*.17,h*.80):
                L((X(1),y-3.6),(X(w*.24),y-3.6),(X(w*.30),y),(X(w*.24),y+3.6),(X(1),y+3.6)); d.rectangle([min(X(1),X(6))*k,(y-7)*k,max(X(1),X(6))*k,(y+7)*k],fill=255)
            for y,q in ((2,1),(h-2,-1)): L((X(w*.5-1.5),y),(X(w*.5-15),y),(X(w*.5-9),y+q*5),(X(w*.5-6),y+q*13),(X(w*.5-1.5),y+q*17))
            d.rounded_rectangle([(X(w*.5-11.4)-3.4)*k,(h*.655)*k,(X(w*.5-11.4)+3.4)*k,(h*.735)*k],radius=2*k,fill=255); d.ellipse([(X(w*.5-11.4)-3)*k,(h*.625)*k,(X(w*.5-11.4)+3)*k,(h*.665)*k],fill=255)
    m=_mask(w,h,f); c=c*(1-.45*np.clip(_roll(_blur(m,1.6),2,2)-m,0,1))[...,None]; c,a=_over(c,a,m,_gilt(m,.62,1.3,1.5,.08,seed),1.)
    r=w*.185; s,_=disc(w=int(2*r)); y0,x0=int(h*.46-r),int(w/2-r); n=len(s); U,V=_grid(n,n); q=np.clip((1-np.hypot(U*2-1,V*2-1))*n/2.4,0,1); big=np.zeros((h,w),np.float32); big[y0:y0+n,x0:x0+n]=q; pic=np.zeros((h,w,3),np.float32); pic[y0:y0+n,x0:x0+n]=s; c=c*(1-.5*np.clip(_roll(_blur(big,2.),3,2)-big,0,1))[...,None]; c,a=_over(c,a,big,pic,1.); c=c*(1-.30*np.exp(-((u-.5)*w/.9)**2)*(big>.5))[...,None]; return _out(c,a)
def gate3(*_): return _doors(124,150,False,221)
def gate4(*_): return _doors(108,142,True,225)
# The barracks' doors: red boards, hinges of black iron, two gilt rings.
def gates(*_,w=144,h=128):
    u,v=_grid(w,h); t=_boards(w,h,8,229,.46)-.42*np.exp(-((u-.5)*w/1.5)**2); e=np.minimum(v,1-v)*h; t=np.where(e<11,t*.6+.22+.12*np.exp(-((e-2)/1.2)**2)-.28*np.exp(-((e-11)/1.2)**2),t); c=_grey(t*1.18+.08); a=np.full((h,w),SEAT,np.float32)
    def f(d,k):
        for X in (lambda x:x,lambda x:w-x):
            for y in (h*.21,h*.80): d.rounded_rectangle([min(X(0),X(29))*k,(y-5)*k,max(X(0),X(29))*k,(y+5)*k],radius=3*k,fill=255); d.rectangle([min(X(0),X(5))*k,(y-8)*k,max(X(0),X(5))*k,(y+8)*k],fill=255)
    m=_mask(w,h,f); c=c*(1-.4*np.clip(_roll(_blur(m,1.6),2,2)-m,0,1))[...,None]; iron=_ramp(.42+_relief(m,1.3,1.2)+_soft(4,227,w,h)*.2,[(24,20,20),(58,52,52),(98,92,92),(168,162,160)]); c,a=_over(c,a,m,iron,2/3)
    for x in (w*.30,w*.70):
        r=np.hypot((u*w-x),(v*h-h*.60)); d=np.abs(r-13.5)/3.7; b=np.maximum(np.clip((1-d)*3,0,1),np.clip((5.6-np.hypot(u*w-x,(v*h-h*.475)*.9))*1.2,0,1)); g=_ramp(.56+.34*np.sqrt(np.clip(1-d*d,0,1))*(r>7)+.18*((r-13.5)*-((u*w-x)+(v*h-h*.60))/np.maximum(r,1)/4)*(d<1)+.24*(r>22)+.1*(np.hypot(u*w-x,v*h-h*.475)<3),GOLD); c=c*(1-.42*np.clip(_roll(_blur(b,1.6),3,2)-b,0,1))[...,None]; c,a=_over(c,a,b.astype(np.float32),g,1.)
    return _out(c,a)
# Cloths in the seat's colour. noren: one panel of the curtain in a door; swag: what hangs from two points; banner, pennon: with gilt borders, a fringe, a sun.
def noren(*_,w=66,h=76): c,u,v=_cloth(w,h,231,.74,1.5,.10); e=np.minimum(np.minimum(u,1-u)*w,(1-v)*h); c=c*(1-.20*np.exp(-((e-4.4)/.9)**2)+.07*(e<3.6)-.16*np.exp(-((v-.09)*h/1.1)**2)-.12*np.clip(1-e/1.6,0,1))[...,None]; return _out(c,np.full((h,w),SEAT,np.float32))
def swag(*_,w=150,h=66):
    u,v=_grid(w,h); q=4*u*(1-u); k=v/(.42+.58*q); t=.72+.15*np.sin(k*2*np.pi*2.4+.9)*np.clip(k*2.4,0,1)*(.35+.65*q**.4)+.06*np.sin(k*2*np.pi*5.3+u*3)*(.3+.7*q)+_soft(10,233,w,h)*.07-.22*np.exp(-(v*h/3.4)**2)+.10*np.exp(-((k-.96)/.035)**2)-.10*np.abs(u*2-1)**4; return _out(_grey(t),np.full((h,w),SEAT,np.float32))
def band(*_,w=108,h=80): c,u,v=_cloth(w,h,235,.72,3,.13); return _out(c,np.full((h,w),SEAT,np.float32))
def _fringe(d,k,n,line,h,w):
    for i in range(n): x=(i+.5)/n; y=line(x); d.rounded_rectangle([(i*w/n+.5)*k,(y-1)*k,((i+1)*w/n-.5)*k,(y+h)*k],radius=1.4*k,fill=255)
def _flag(w,h,seed,line,fr,r,y):
    c,u,v=_cloth(w,h,seed,.73,2.2,.09); a=np.full((h,w),SEAT,np.float32); e=8.; m=_mask(w,h,lambda d,k:[d.rectangle([0,0,e*k,line(0)*k],fill=255),d.rectangle([(w-e)*k,0,w*k,line(1)*k],fill=255),d.line([(x/20*w*k,(line(x/20)-1)*k) for x in range(21)],fill=255,width=int(4*k))]); c=c*(1-.34*np.clip(_roll(_blur(m,1.5),2,2)-m,0,1))[...,None]; c,a=_over(c,a,m,_gilt(m,.62,1.3,1.4,.08,seed),1.)
    f=_mask(w,h,lambda d,k:_fringe(d,k,13,line,fr,w)); below=np.array([[line((i+.5)/w)]*1 for i in range(w)],np.float32).T; yy=np.mgrid[0:h,0:w][0]+.5; z=np.clip((yy-below)/2,0,1); c=c*(1-z[...,None])+np.array([88,46,10],np.float32)/255*z[...,None]; a=np.where(z>.5,1.,a).astype(np.float32); c,a=_over(c,a,f,_gilt(f,.60,1.2,1.3,.10,seed+1),1.)
    n=int(2*r); s,_=disc(w=n); U,V=_grid(n,n); q=np.clip((1-np.hypot(U*2-1,V*2-1))*n/2.4,0,1); big=np.zeros((h,w),np.float32); pic=np.zeros((h,w,3),np.float32); i,j=int(y-r),int(w/2-r); big[i:i+n,j:j+n]=q; pic[i:i+n,j:j+n]=s; c=c*(1-.42*np.clip(_roll(_blur(big,2),3,2)-big,0,1))[...,None]; return _out(*_over(c,a,big,pic,1.))
def banner(*_,w=88,h=126): return _flag(w,h,241,lambda x:h*.87,h*.125,w*.335,h*.40)
def pennon(*_,w=92,h=130): return _flag(w,h,245,lambda x:h*(.68+.23*(1-abs(2*x-1))),h*.085,w*.27,h*.40)
# A tassel, laid round: its knot, and the threads under it.
def tassel(*_,w=72,h=64): u,v=_grid(w,h); q=(u*12)%1; t=np.where(v<.30,.62+.24*np.sin((u*5+v*4)*2*np.pi)*.7,.40+.42*np.sqrt(np.clip(1-(2*q-1)**2,0,1))+.10*np.sin(u*17)); t=t-.40*np.exp(-((v-.32)/.030)**2)-.22*np.clip(v-.86,0,1)/.14+_soft(4,247,w,h)*.10; return _ramp(t,GOLD),np.full((h,w),2/3,np.float32)
# The rope of rice straw, laid round twice twisted; the zigzags of white paper that hang from it.
def shime(*_,w=72,h=108): u,v=_grid(w,h); p=(u*2+v*3)%1; f=((u*2+v*3)*6+.35*np.sin(v*40))%1; t=.24+.62*np.sqrt(np.clip(1-(2*p-1)**2,0,1))-.13*np.exp(-(np.minimum(f,1-f)/.12)**2)-.20*p+_soft(3,249,w,h)*.12; return _own(_ramp(t,[(104,62,20),(170,114,42),(222,168,82),(248,212,132),(255,236,178)]))
ZIG=[.46,0,.94,.17,.70,.33,1,.50,.72,.66,.92,.80,.44,1,.03,.80,.32,.66,0,.50,.36,.33,.06,.15]
def shide(*_,w=44,h=78): u,v=_grid(w,h); z=np.abs(((v*3+.0)%1)-.5)*2; t=.80+.16*z*(1-u*.3)-.20*np.exp(-((v*3%1)/.10)**2)*(v>.1)+_soft(5,251,w,h)*.05-.10*u; return (*_own(_ramp(t,[(150,140,128),(214,206,194),(248,244,236),(255,253,248)])),ZIG)
# Strips of cypress bark, long, one over the next; what a round tile ends in.
def _bark(w,h,seed):
    u,v=_grid(w,h); g=np.asarray(np.repeat(_soft(2,seed,w,max(4,h//20)),h//max(4,h//20)+1,0)[:h],np.float32); e=np.minimum(u,1-u); t=.44+g*.30+_soft(12,seed+1,w,h)*.14+.20*np.exp(-((u-.36)/.22)**2)-.40*np.exp(-(e*w/2.0)**2)-.16*np.clip(.16-v,0,1)/.16+.10*v; t=np.where(v>.70,.26+g*.2+.10*np.exp(-((u-.4)/.3)**2)-.3*np.clip((v-.88)/.12,0,1),t); t=t+.42*np.exp(-((v-.685)/.022)**2); return _own(_ramp(t,[(30,24,22),(66,55,49),(104,90,80),(146,128,114),(196,178,160)]))
def bark0(*_): return _bark(38,104,261)
def bark1(*_): return _bark(38,104,265)
def bark2(*_): return _bark(38,104,269)
def capEnd(*_,w=56): u,v=_grid(w,w); X=u*2-1; Y=v*2-1; r=np.hypot(X,Y); t=.42-.14*(X+Y)+_soft(8,273,w,w)*.12+.36*np.exp(-((r-.80)/.07)**2)*(1-.4*(X+Y))-.26*np.exp(-((r-.66)/.05)**2)+.20*np.exp(-(r/.22)**2)-.14*np.exp(-((r-.30)/.06)**2)-.3*np.clip((r-.93)/.07,0,1); return _own(_ramp(t,[(34,30,30),(74,68,67),(112,104,101),(156,146,140),(206,194,184)]))
# The gilt leaf under a gable's point; a stone lantern's window; steel, and the wrapped hilt of a sword.
def gegyo(*_,w=72,h=74):
    L=[(.5,.02),(.93,.36),(.98,.50),(.84,.60),(.80,.72),(.62,.78),(.5,.98),(.38,.78),(.20,.72),(.16,.60),(.02,.50),(.07,.36)]; P=lambda d,k,q:d.polygon([((.5+(x-.5)*q)*w*k,(.46+(y-.46)*q)*h*k) for x,y in L],fill=255); m=_mask(w,h,lambda d,k:P(d,k,1)); inner=_mask(w,h,lambda d,k:P(d,k,.70)); u,v=_grid(w,h); X=(u-.5)*w; Y=(v-.44)*h; r=np.hypot(X,Y); f=12.5+2.6*np.cos(np.arctan2(Y,X)*6); star=np.clip(f-r,0,1); eye=np.clip(5.2-r,0,1)
    t=.66+_relief(m,1.8,.8)+.13*(m-inner)-.30*np.clip(_blur(m-inner,1.)*0+_relief(1-inner,1.4,.9),-.5,.5)*0-.16*inner+_relief(star.astype(np.float32),1.2,1.)+.16*star-.30*np.clip(star-1,0,1)-.34*np.exp(-((r-6.2)/.9)**2)+.10*eye+_soft(5,275,w,h)*.06-.30*np.clip(np.abs(_relief(inner,1.,1.)),0,1); return _ramp(t,GOLD),np.ones((h,w),np.float32),(m>.5,26)
def glow(*_,w=66,h=44): u,v=_grid(w,h); x=np.abs(np.abs(u-.5)-.225); y=np.abs(v-.5); q=np.maximum(x/.165,y/.36); m=np.clip((1-q)*9,0,1)[...,None]; p=_ramp(.95-.55*np.hypot((np.abs(u-.5)-.225)/.2,(v-.55)/.42)**1.5+_soft(6,277,w,h)*.08,[(196,110,16),(250,176,30),(255,214,66),(255,244,170)]); s=_ramp(.62+_soft(6,278,w,h)*.24-.34*np.exp(-((q-1.0)/.12)**2)-.12*v,[(66,48,36),(122,98,80),(176,152,130),(214,196,174)]); return _own(s*(1-m)+p*m)
def blade(*_,w=128,h=20): u,v=_grid(w,h); t=.66+.10*np.sin(u*9+1)-.34*np.exp(-((v-.36)/.07)**2)+.26*np.exp(-((v-.86)/.10)**2)-.30*np.clip(.10-v,0,1)/.1+_soft(6,281,w,h)*.07; return _own(_ramp(t,[(74,72,76),(142,140,144),(204,202,204),(250,250,250)]))
def hilt(*_,w=66,h=24): u,v=_grid(w,h); a=(u*5+v)%1; b=(u*5-v)%1; m=(np.minimum(a,1-a)<.17)|(np.minimum(b,1-b)<.17); c=np.where(m[...,None],_ramp(.62+_soft(3,283,w,h)*.2,[(96,54,20),(176,118,50),(230,182,104)]),np.array([64,36,24])/255); e=(u<.10)|(u>.90); c=np.where(e[...,None],_ramp(.7-.4*v+0*u,GOLD),c); return c.astype(np.float32),np.where(e,1.,2/3).astype(np.float32)
# A round target of straw, wound from the middle outwards, a ring and a middle in the seat's colour; white feathers on a red shaft.
def target(*_,w=112):
    u,v=_grid(w,w); X=u*2-1; Y=v*2-1; r=np.hypot(X,Y); a=np.arctan2(X,-Y)/(2*np.pi); n=7; k=np.floor(r*n); f=(r*n)%1; m=np.maximum(5,np.round((k+.6)*7.5)); q=(a*m+k*.37)%1; t=.46+.44*np.sqrt(np.clip(1-(2*f-1)**2,0,1))-.28*np.exp(-(np.minimum(q,1-q)/.07)**2)+_soft(3,285,w,w)*.12-(X+Y)*.05; c=_ramp(t,[(120,66,20),(190,126,50),(232,182,92),(250,218,146),(255,238,190)]); al=np.full((w,w),2/3,np.float32); b=np.clip(np.clip((r-.44)*w/3,0,1)*np.clip((.68-r)*w/3,0,1)+np.clip((.20-r)*w/3,0,1),0,1); return _out(*_over(c,al,b.astype(np.float32),_grey(t*.84+.06),SEAT))
def fletch(*_,w=30,h=46): u,v=_grid(w,h); s=np.abs(u-.5); b=(v*7+s*2.4)%1; t=.90-.26*np.exp(-(np.minimum(b,1-b)/.10)**2)*(s>.14)-.20*np.clip(s-.36,0,1)/.14; c=_ramp(t,[(120,100,84),(206,196,184),(252,250,246)]); a=np.full((h,w),2/3,np.float32); return _out(*_over(c,a,(s<.10).astype(np.float32),_grey(.74-.5*(u-.42)),SEAT))
# A jar with a pale glaze run down its shoulders, laid round.
def jar(*_,w=132,h=110):
    u,v=_grid(w,h); edge=.30+.022*np.sin(u*2*np.pi*3)+sum(l*np.sqrt(np.clip(1-((((u-c+.5)%1)-.5)/r)**2,0,1)) for c,r,l in ((.06,.056,.11),(.18,.040,.06),(.30,.060,.15),(.42,.040,.05),(.54,.056,.12),(.66,.040,.07),(.77,.054,.10),(.90,.048,.14))); d=edge-v; brown=_ramp(.52-.34*(v-.4)+_soft(9,291,w,h)*.18+_soft(3,292,w,h)*.07,[(48,24,12),(92,52,28),(134,82,48),(176,118,72)]); glaze=_ramp(.60+.22*np.exp(-((d-.03)/.03)**2)-.24*np.clip((d-.10)/.2,0,1)+_soft(8,293,w,h)*.18,[(150,92,42),(214,162,98),(246,214,158),(255,240,204)]); m=np.clip(d*h/1.6,0,1)*np.clip((v-.12)*h/1.6,0,1); c=brown*(1-.45*np.exp(-((d+.02)/.018)**2))[...,None]; c=c*(1-m[...,None])+glaze*m[...,None]; return _own(c*(1-.40*np.exp(-((v-.115)/.014)**2))[...,None])
# Water of the paddies; a clump of rice, green, and with its ears.
def water(*_,w=108,h=84): u,v=_grid(w,h); n=_soft(16,295,w,h)*1.2+_soft(7,296,w,h)*.5; q=np.sin((v*9+np.sin(u*2*np.pi)*.5+n*1.6)*2*np.pi); t=.52+.18*q+n*.12+.30*np.clip(q-.80,0,1)/.2; return _own(_ramp(t,[(52,112,146),(98,164,196),(150,206,226),(214,238,244),(250,254,255)]))
def _clump(w,h,seed,ears):
    r=np.random.default_rng(seed); u,v=_grid(w,h); t=np.zeros((h,w),np.float32); M=np.zeros((h,w),bool); gold=np.zeros((h,w),bool); n=13
    def blade(i,x1,top,k,wide,lum,ear):
        nonlocal t,M,gold; s=np.clip((.99-v)/(.99-top),0,1); cx=.5+(i-.5)*.20*(1-s)+(x1-.5)*s**k; half=wide*np.clip(1-s,0,1)**.55*(.55+.45*np.clip(s*4,0,1)); on=(v>top)&(np.abs(u-cx)<half); q=np.where(on,(u-cx)/np.maximum(half,1e-4),0); t=np.where(on,lum+.20*(q<0)-.18*(np.abs(q)>.72)-.20*(1-s)+.10*s,t); M|=on; gold&=~on
        if ear:
            d=np.hypot((u-(cx+.0))/.052,(v-(top+.16))/.17); e=d<1; t=np.where(e,.62+.30*np.sin(v*h*1.25+np.abs(u-cx)*w*1.0)-.24*np.clip((d-.7)/.3,0,1),t); M|=e; gold|=e
    for i in r.permutation(n): x=i/(n-1); blade(x,.5+(x-.5)*(1.02 if not ears else .92),.03+.30*abs(x-.5)*1.5*r.random()+.10*abs(2*x-1)**2,1.5+r.random()*.5,.062,.40+.30*r.random(),ears and i%2==0)
    c=_ramp(t,[(12,58,6),(44,122,14),(94,184,28),(152,222,54),(210,246,118)]); g=_ramp(t,[(150,104,0),(218,176,14),(248,222,48),(255,246,140)]); c=np.where(gold[...,None],g,c); bg=np.where(M[...,None],c,np.array([44,88,16])/255); return bg.astype(np.float32),np.full((h,w),2/3,np.float32),(_blur(M.astype(np.float32),1.6)>.34,18)
def rice(*_): return _clump(84,84,301,False)
def rice2(*_): return _clump(84,92,307,True)
# The foxes of the shrine: pale stone, laid along the body from its rump, its back at the top edge; the head from its crown to the nose; an ear.
STONE=[(96,72,52),(158,130,102),(212,188,156),(240,224,198),(253,245,228)]
# Dressed stone: blocks with a lit upper edge and chisel marks, dark joints between them. rows: for every course where its joints are, 0 to 1.
ROCK=[(70,48,32),(128,96,68),(172,136,102),(206,172,136),(240,218,188)]
def _dressed(w,h,rows,seed,base=.52,edge=1.):
    u,v=_grid(w,h); r=np.random.default_rng(seed); n=len(rows); t=np.zeros((h,w),np.float32); X=u*w; Y=v*h
    for i,xs in enumerate(rows):
        for a,b in zip(xs[:-1],xs[1:]):
            on=(v>=i/n)&(v<(i+1)/n)&(u>=a)&(u<b); l,q,o,m=X-a*w,b*w-X,Y-i*h/n,(i+1)*h/n-Y; c=np.maximum(0,3.2-np.hypot(np.minimum(np.minimum(l,q),3.2)-3.2,np.minimum(np.minimum(o,m),3.2)-3.2)); own=base+(r.random()-.5)*.13; t=np.where(on,own+edge*(.20*np.exp(-((o-3.4)/1.7)**2)+.08*np.exp(-((l-3.2)/1.6)**2)-.13*np.exp(-((m-3.4)/2.2)**2)-.08*np.exp(-((q-3.2)/1.8)**2)-.44*np.clip(1-c/2.,0,1)),t)
    t=t+_soft(11,seed+1,w,h)*.13+_soft(5,seed+2,w,h)*.11+_soft(2,seed+3,w,h)*.06
    for _ in range(int(w*h/260)):                                     # where the chisel went in: a short dark nick, its lower edge lit
        x,y,a,l=r.random()*w,r.random()*h,-.7+r.normal(0,.35),2.5+3.5*r.random(); p=(X-x)*np.cos(a)+(Y-y)*np.sin(a); q=-(X-x)*np.sin(a)+(Y-y)*np.cos(a); k=np.clip(1-np.abs(p)/l,0,1)**.5; t=t-.12*k*np.exp(-(q/.9)**2)+.09*k*np.exp(-((q-1.7)/.9)**2)
    return _own(_ramp(t,ROCK))
def cheek(*_): return _dressed(112,70,[[0,1]],361)
def foot0(*_): return _dressed(84,62,[[0,1]],362)
def foot1(*_): return _dressed(80,60,[[0,1]],363,.48)
def top(*_): return _dressed(150,96,[[-.2,1.2]],364,.60,0.)
def coping(*_): return _dressed(208,40,[[0,.23,.52,.75,1]],365,.58)
def slabs(*_): return _dressed(150,54,[[0,.46,1]],366)
def dressed(*_): return _dressed(156,150,[[0,.30,.68,1],[0,.44,.80,1],[0,.24,.62,1]],367)
# Fur cut into stone: locks that lap over each other like tiles, each with a lit edge and a dark cut round its tip. at: rows of (u, v, direction in radians, length, half width) from those that lie below to those on top; t: what they are cut into.
def _locks(t,at,seed,deep=.38):
    h,w=t.shape; r=np.random.default_rng(seed); y,x=np.mgrid[0:h,0:w].astype(np.float32); out=t.copy()
    for u,v,a,l,b in at:
        a+=r.normal(0,.10); l*=.88+.24*r.random(); X=x-u*w; Y=y-v*h; c,s=np.cos(a),np.sin(a); f=(X*c+Y*s)/l; q=(-X*s+Y*c)-b*.55*np.sin(f*2.6)*(1 if v<.5 else -1); wide=b*np.clip(1-f,0,1)**.62*np.clip(.62+f*1.5,0,1); on=(f>-.12)&(f<1)&(np.abs(q)<wide); e=np.abs(q)/np.maximum(wide,.1); lum=(r.random()-.5)*.09
        out=np.where(on,t+lum+.19*np.exp(-((q+wide*.30)/(b*.30))**2)*np.clip(f*2,0,1)-deep*np.clip((e-.46)/.54,0,1)**1.2*np.clip(f*1.8+.05,0,1)-.10*np.clip(.35-f,0,1),out)
    return out
def _rows(w,h,seed,du,dv,turn,l,b,span=(-.05,1.05),back=False):
    r=np.random.default_rng(seed); P=[]; n=int((span[1]-span[0])*w/du)+1
    for i in range(n):
        u=span[0]+i*du/w
        for k in range(int(h/dv)+2): v=(k+(i%2)*.5)*dv/h; P.append((u+r.normal(0,.08)*du/w,v+r.normal(0,.08)*dv/h,turn(u,v),l(u,v),b))
    return P[::-1] if back else P
def _stone(w,h,seed,base=.60,down=.24): u,v=_grid(w,h); return base-down*v**1.6+_soft(15,seed,w,h)*.12+_soft(3,seed+1,w,h)*.07
# The fox's body in profile, its back along the upper edge, its neck on the right: locks that fall back and down, longer ones on the breast; the cut that sets off its shoulder.
def fox(*_,w=204,h=104):
    t=_locks(_stone(w,h,311),_rows(w,h,321,23,19,lambda u,v:np.pi-.35-.75*v if v<.62 else np.pi*.62,lambda u,v:34+10*(v>.55)*(u>.4),9.5),322)
    line=lambda d,k:d.line([(x*w*k,y*h*k) for x,y in ((.70,.34),(.60,.46),(.545,.62),(.55,.80),(.60,.98))],fill=255,width=int(3.4*k),joint='curve'); m=_mask(w,h,line); return _own(_ramp(t-.34*m+.20*_roll(m,0,-3)*(1-m),STONE))
# Its thigh: a curl in the middle, as masons cut them, short locks behind it, a deep cut all round.
def foxleg(*_,w=112,h=92):
    u,v=_grid(w,h); t=_locks(_stone(w,h,331,.62,.18),_rows(w,h,332,20,17,lambda u,v:np.pi*.80-.5*v,lambda u,v:28,8.4),333); a=np.linspace(0,2.35*2*np.pi/1.6,60); R=.035+.030*a; pts=[(.52+np.cos(q+.6)*k*h/w,.44+np.sin(q+.6)*k) for q,k in zip(a,R)]
    X=(u-.52)*w/h; Y=v-.44; near=np.clip((.31-np.hypot(X,Y))*14,0,1); t=t*(1-near)+(_stone(w,h,331,.66,.18))*near; m=_mask(w,h,lambda d,k:d.line([(x*w*k,y*h*k) for x,y in pts],fill=255,width=int(2.8*k),joint='curve')); t=t-.36*m+.20*_roll(m,-2,-2)*(1-m)
    e=np.minimum(np.minimum(u,1-u)*w,(1-v)*h); return _own(_ramp(t-.30*np.exp(-(e/4.2)**2),STONE))
# Its tail from the root to the tip: long locks like flames, the tip paler; a paw and its four toes, at the right.
def foxtail(*_,w=176,h=76): u,v=_grid(w,h); return _own(_ramp(_locks(_stone(w,h,341,.56,.10)+.16*u**2,_rows(w,h,342,30,17,lambda u,v:.30*np.sin(v*3)-.12,lambda u,v:62,8.8,(-.3,.95),True),343,.50),STONE))
def foxpaw(*_,w=84,h=56):
    u,v=_grid(w,h); t=_stone(w,h,351,.66,.30); toe=np.minimum(np.abs(v-.0),np.minimum(np.abs(v-.30),np.abs(v-.60)))*h; cut=np.exp(-(toe/2.3)**2)*np.clip((u-.60)*7,0,1); nail=np.exp(-(((np.minimum(np.abs(v-.15),np.abs(v-.45)))*h/2.6)**2+((u-.95)*w/4)**2)); return _own(_ramp(t-.46*cut+.10*np.clip((u-.6)*6,0,1)*(1-cut)-.34*nail-.16*np.exp(-((u-.60)*w/3)**2),STONE))
def foxhead(*_,w=132,h=78):
    u,v=_grid(w,h); t=_locks(.72-.34*np.clip(v-.25,0,1)**1.3+_soft(12,313,w,h)*.10+_soft(3,314,w,h)*.08,[(x,y,np.pi-.25+1.1*(y-.5),l*1.25,6.2) for x,y,l in ((.06,.14,16),(.05,.46,17),(.06,.78,17),(.17,.02,16),(.17,.30,18),(.17,.62,19),(.17,.94,18),(.27,.14,15),(.27,.76,20),(.35,.92,18))],316,.46); line=lambda d,k:[d.line([(x*w*k,y*h*k) for x,y in l],fill=255,width=int(q*k),joint='curve') for l,q in L]
    L=[([(.47,.30),(.53,.27),(.60,.32),(.665,.43)],4.4),([(.47,.30),(.44,.33)],3.),([(.72,.78),(.80,.71),(.90,.66),(.97,.62)],2.8),([(.72,.78),(.66,.76)],2.2)]; m=_mask(w,h,line)
    L=[([(.24,.50),(.30,.66),(.27,.86)],2.4),([(.31,.56),(.36,.70),(.345,.84)],2.),([(.45,.16),(.54,.13),(.62,.20)],2.4)]; soft=_mask(w,h,line); c=_ramp(t+.16*np.exp(-(((u-.56)/.12)**2+((v-.52)/.10)**2)),STONE); c=c*(1-.34*soft)[...,None]; c=c*(1-m[...,None])+np.array([46,26,18],np.float32)/255*m[...,None]; n=np.clip((u-.925)*w/2,0,1)*np.clip((.60-v)*h/3,0,1); return _own(c*(1-n[...,None])+np.array([40,26,24],np.float32)/255*n[...,None])
def foxear(*_,w=36,h=48): u,v=_grid(w,h); q=np.abs(u-.5)/(.06+.40*v); m=np.clip((1-q)*6,0,1)*np.clip((v-.18)*8,0,1); c=_ramp(.80+_soft(5,315,w,h)*.1-.2*v,STONE); return _own(c*(1-m[...,None])+_ramp(.60-.45*(1-v)+.2*(1-q),[(110,58,44),(182,112,90),(224,166,140)])*m[...,None])
# The gilt fishes of the ridge: from the mouth to the tail, scales on the back, plates on the belly; the rays of a fin.
def shachi(*_,w=210,h=72):
    u,v=_grid(w,h); t=np.full((h,w),.5,np.float32); n,rows=7,20
    for r in range(rows,-1,-1):
        for c in range(-1,n+1): X=(u-(.27+r*.036))/.050; Y=(v-(c+.5+(r%2)*.5)/n*.80)/(.46/n); q=X*X+Y*Y; on=(q<1)&(X>-.5); t=np.where(on,.70+.22*np.clip(X,-.4,1)-.46*np.clip((q-.55)/.45,0,1)**1.4-.10*Y,t)
    b=v>.80; p=(u*24)%1; t=np.where(b,.78-.34*np.exp(-(np.minimum(p,1-p)/.10)**2)-.30*np.exp(-((v-.80)/.025)**2)-.2*(v-.8)/.2,t); head=u<.27; t=np.where(head,.74-.26*v+_soft(8,321,w,h)*.12,t); t-=.44*np.exp(-((u-.265-.03*np.cos(v*3.1))/.010)**2)
    m=_mask(w,h,lambda d,k:[d.line([(x*w*k,y*h*k) for x,y in l],fill=255,width=int(q*k),joint='curve') for l,q in [([(0,.52),(.05,.55),(.10,.60),(.135,.56)],3.4),([(.10,.20),(.14,.12),(.185,.17)],3.),([(.17,.70),(.21,.60),(.215,.42)],2.2),([(.03,.36),(.05,.32)],3.)]]); c=_ramp(t+_soft(4,322,w,h)*.05,GOLD); c=c*(1-m[...,None])+np.array([62,30,6],np.float32)/255*m[...,None]; e=np.hypot((u-.145)*w,(v-.315)*h); c=np.where((e<6.6)[...,None],np.array([255,244,206])/255,c); c=np.where((e>5.6)[...,None]&(e<7.6)[...,None],np.array([70,34,6])/255,c); c=np.where((np.hypot((u-.140)*w,(v-.33)*h)<3.2)[...,None],np.array([30,18,12])/255,c); return c.astype(np.float32),np.where(e<7.6,2/3,1.).astype(np.float32)
def fin(*_,w=56,h=44): u,v=_grid(w,h); q=(v*6)%1; t=.42+.44*np.sqrt(np.clip(1-(2*q-1)**2,0,1))*(.6+.4*u)+_soft(4,325,w,h)*.08-.2*np.clip(.15-u,0,1)/.15; return _ramp(t,GOLD),np.ones((h,w),np.float32)
# The academy's round window, its ring of wood; the dark behind a slit, plaster in the shade of a room.
def moon(*_,w=112):
    u,v=_grid(w,w); r=np.hypot(u*2-1,v*2-1); s,_=shoji(nx=4,ny=4,s=22); n=len(s); c=np.zeros((w,w,3),np.float32); o=(w-n)//2; c[o:o+n,o:o+n]=s*.97; a=np.arctan2(v-.5,u-.5); ring=_ramp(.50+.20*np.exp(-((r-.86)/.05)**2)+_soft(4,331,w,w)*.14-.4*np.exp(-((r-.775)/.025)**2)-.4*np.clip((r-.95)/.05,0,1)-.3*np.exp(-((((a*4/np.pi)%1)-.5)/.02)**2)*(r>.79),WOOD); return _own(np.where((r>.77)[...,None],ring,c))
def dark(*_,w=36,h=48): u,v=_grid(w,h); return _own(_ramp(.16+.22*v+_soft(6,333,w,h)*.16,[(14,8,6),(44,27,18),(84,54,36)]))
def nook(*_,w=96,h=100): u,v=_grid(w,h); e=np.minimum(u,1-u); return _own(_ramp(.52+_soft(20,335,w,h)*.12+_soft(4,336,w,h)*.07-.30*np.clip(1-v/.45,0,1)-.16*np.clip(1-e/.16,0,1)+.12*v,[(58,36,22),(118,84,56),(176,140,102),(222,192,150)]))
# A round shield of red boards with a rim of wood and a gilt boss.
def shield(*_,w=112):
    u,v=_grid(w,w); X=u*2-1; Y=v*2-1; r=np.hypot(X,Y); k=(X*3.4)%1; t=.66-.20*np.exp(-(np.minimum(k,1-k)/.05)**2)+_soft(5,341,w,w)*.10+_soft(14,342,w,w)*.06-(X+Y)*.07-.16*np.clip((r-.70)/.12,0,1); c=_grey(t); a=np.full((w,w),SEAT,np.float32)
    rim=np.clip((r-.80)*w/2.4,0,1).astype(np.float32); q=(np.arctan2(Y,X)*8/np.pi)%1; c,a=_over(c,a,rim,_ramp(.56+.30*(1-((r-.90)/.10)**2)-(X+Y)*.10-.25*np.exp(-(np.minimum(q,1-q)/.05)**2)+_soft(4,343,w,w)*.12,WOOD),2/3); n=int(w*.36); s_,_=disc(w=n); U,V=_grid(n,n); m=np.clip((1-np.hypot(U*2-1,V*2-1))*n/2.4,0,1); big=np.zeros((w,w),np.float32); pic=np.zeros((w,w,3),np.float32); o=(w-n)//2; big[o:o+n,o:o+n]=m; pic[o:o+n,o:o+n]=s_; c=c*(1-.45*np.clip(_roll(_blur(big,2),2,2)-big,0,1))[...,None]; return _out(*_over(c,a,big,pic,1.))
# The sun of the Neolithic: yellow dye on cloth.
def sol(*_,w=56): u,v=_grid(w,w); r=np.hypot(u*2-1,v*2-1); q=(np.sin(u*w*1.6)+np.sin(v*w*1.6))*.025; return _own(_ramp(.60+q+_soft(7,351,w,w)*.16-.22*np.clip((r-.80)/.2,0,1),[(150,96,24),(206,146,44),(240,192,84),(252,220,130)]))
# A wall of the Neolithic: reeds side by side, each round and of its own colour, a cord across them twice.
def reed(*_,w=112,h=96):
    u,v=_grid(w,h); n=16; r=np.random.default_rng(361); x=u*n; i=np.minimum(np.floor(x).astype(int),n-1); q=x-i; own=r.uniform(-.10,.10,n)[i]; joint=np.exp(-(((v*2.2+r.uniform(0,1,n)[i])%1-.5)/.028)**2)
    t=.60+own+.20*np.sin(np.pi*np.clip(q,0,1))-.34*np.exp(-(np.minimum(q,1-q)/.10)**2)-.16*joint+_soft(3,362,w,h)*.10+_soft(18,363,w,h)*.12; c=_ramp(t,[(84,50,20),(158,108,48),(208,160,84),(238,204,130)])
    for y in (.22,.76): m=np.clip(1.6-np.abs(v-y-.012*np.sin(x*np.pi))*h/2.0,0,1)[...,None]; c=c*(1-m)+_ramp(.58+.22*np.sin(x*2*np.pi)-.2*((v-y)>.012),[(96,62,28),(176,130,70),(226,190,122)])*m
    return _own(c)
# Black lacquered wood: the lintels of the gates, blocks on the ridges. Long fine grain, a worn edge of light along the top.
def black(*_,w=240,h=40):
    u,v=_grid(w,h); r=np.random.default_rng(371); g=np.zeros((h,w),np.float32)
    for k in range(9): y=r.uniform(0,1); g+=np.exp(-(((v-y-.05*np.sin(u*r.uniform(3,7)+r.uniform(0,6)))*h/r.uniform(.7,1.3))**2))*r.uniform(-.16,.12)
    t=.42+g+_soft(26,372,w,h)*.12+_soft(3,373,w,h)*.07+.24*np.exp(-((v-.07)/.05)**2)-.20*np.clip((v-.80)/.2,0,1); return _own(_ramp(t,[(14,12,14),(40,34,36),(74,64,64),(122,108,102),(168,152,140)]))
