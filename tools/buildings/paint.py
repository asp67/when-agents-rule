# What the cards show too small to be cut out, painted in their colours at the size it is needed: rope, wattle, clay
# with writing pressed into it, a pot's bands, a sundial's face, a rolled sheet, a legionary's shield.
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
def _soft(n,seed,w,h): r=np.random.default_rng(seed); im=Image.fromarray((r.random((max(2,h//n),max(2,w//n)))*255).astype(np.uint8)).resize((w,h),Image.BICUBIC); return np.asarray(im,np.float32)/255-.5
def _ramp(t,cols): t=np.clip(t,0,1)*(len(cols)-1); i=np.minimum(t.astype(int),len(cols)-2); f=(t-i)[...,None]; c=np.array(cols,np.float32)/255; return c[i]*(1-f)+c[i+1]*f
def _own(c): return np.clip(c,0,1).astype(np.float32),np.full(c.shape[:2],2/3,np.float32)
# Three turns of a cord of two strands. Left and right fit together: it is laid round without a seam.
def rope(*_,w=132,h=78,turns=3,twist=7):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h*turns; k=v%1; b=(k-.5)*2; q=(u*twist+b*.42+np.floor(v)*.37)%1; round_=np.sqrt(np.clip(1-b*b,0,1)); strand=np.sqrt(np.clip(1-(2*q-1)**2,0,1))
    light=round_*.62+strand*.38-.16*b+_soft(3,5,w,h)*.10; light=np.where(round_<.40,light*.40,light); light*=.40+.60*np.clip(strand*1.9,0,1)
    return _own(_ramp(light,[(46,22,7),(106,58,18),(174,108,40),(222,164,78),(246,204,122)]))
# Wattle: withies woven before and behind upright rods, no two alike. Fits together on every side.
def wattle(*_,w=168,h=160,rods=2,rows=8):
    r=np.random.default_rng(5); y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; k=np.full((h,w),.02,np.float32); z=np.full((h,w),-9.,np.float32); warm=np.zeros((h,w),np.float32)
    def lay(d,t,depth,hue,grain): on=(np.abs(d)<1)&(depth>z); b=np.sqrt(np.clip(1-d*d,0,1)); l=t*(.20+.80*b)-.13*d+grain; k[on]=l[on]; z[on]=depth[on]; warm[on]=hue
    for i in range(rods): d=(((u-(i+.5)/rods+.5)%1)-.5)*w/6.6; lay(d,.66,np.zeros((h,w)),.3,_soft(4,40+i,w,h)*.12+np.sin(v*np.pi*2*3+i)*.02)
    for i in range(rows):
        s=1 if i%2 else -1; a,f,t,g=r.uniform(.35,.9),r.uniform(0,6.28),r.uniform(.66,.98),r.uniform(.80,1.0); m=(i+.5)/rows+np.sin(2*np.pi*u+f)*.007*a; d=((v-m+.5)%1-.5)*rows*2/ g/.98; wave=s*np.sin(np.pi*rods*u); lay(d,t*(.80+.20*np.clip(wave,-1,1)),wave,r.uniform(0,1),_soft(3,60+i,w,h)*.10+_soft(11,80+i,w,h)*.12)
    c=_ramp(k,[(26,12,4),(86,44,16),(150,86,38),(203,133,68),(240,184,112)]); return _own(c*(1+np.dstack([warm*.05-.02,warm*0,-warm*.10+.04])))
# A tablet of clay, its edges worn round, rows of wedges pressed into it.
def tablet(*_,w=112,h=122):
    S=4; r=np.random.default_rng(11); y,x=np.mgrid[0:h,0:w]; e=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y))/9.; lit=np.clip(1-e,0,1)*np.where((x+y*w/h)<w,1,-1); c=np.array([214,121,72],np.float32)/255*(1+.10*lit+_soft(14,3,w,h)*.13+_soft(3,4,w,h)*.07)[...,None]
    dark=Image.new('L',(w*S,h*S)); hi=Image.new('L',(w*S,h*S)); D,H=ImageDraw.Draw(dark),ImageDraw.Draw(hi)
    def wedge(d,x,y,a,l,t,o): u=(np.cos(a),np.sin(a)); n=(-u[1],u[0]); P=[(x+n[0]*t,y+n[1]*t),(x+u[0]*l,y+u[1]*l),(x-n[0]*t,y-n[1]*t),(x-u[0]*t*.5,y-u[1]*t*.5)]; d.polygon([((a+o)*S,(b+o)*S) for a,b in P],fill=255)
    for i in range(7):
        Y=15+i*15.2; X=13.
        H.line([(9*S,(Y+8.6)*S),((w-9)*S,(Y+8.6)*S)],fill=90,width=S)
        while X<w-15:
            for a,dx,dy,l in [[(1.57,0,-4,10)],[(0,0,-2.6,9),(0,0,2.8,9)],[(1.57,0,-4,10),(1.57,4.6,-4,10)],[(.5,0,-3,6),(-.5,0,3,6)],[(0,-1,0,9),(1.57,5,-4,10)]][r.integers(5)]: wedge(D,X+dx,Y+dy,a,l,2.5,0); wedge(H,X+dx,Y+dy,a,l,2.5,1.1)
            X+=r.uniform(10.5,14.5)
    f=lambda im:np.asarray(im.resize((w,h),Image.LANCZOS),np.float32)[...,None]/255; c=c*(1-.0*f(hi)); c=c+(np.array([.97,.70,.50])-c)*f(hi)*.55; c=c+(np.array([.40,.16,.07])-c)*f(dark)*.88; return _own(c)
# A pot's side: burnt clay, bands scratched into it and filled with white. Fits together left and right.
def clay(*_,w=120,h=120):
    S=4; y,x=np.mgrid[0:h,0:w]; c=np.array([190,104,62],np.float32)/255*(1+.09*np.sin(np.pi*2*x/w+.6)+_soft(5,8,w,h)*.10-.16*np.clip((y/h-.72)*3,0,1))[...,None]; L=Image.new('L',(w*S,h*S)); d=ImageDraw.Draw(L)
    for t in (.26,.31,.60,.65): d.line([(0,t*h*S),(w*S,t*h*S)],fill=255,width=int(1.9*S))
    n=6
    for i in range(n): a=w*S/n; d.line([(i*a,.55*h*S),((i+.5)*a,.36*h*S),((i+1)*a,.55*h*S)],fill=255,width=int(2.6*S)); d.ellipse([((i+.5)*a-7,.51*h*S-7),((i+.5)*a+7,.51*h*S+7)],fill=255)
    m=np.asarray(L.resize((w,h),Image.LANCZOS),np.float32)[...,None]/255; g=np.roll(m,1,0); c=c*(1-.35*np.clip(g-m,0,1)); return _own(c+(np.array([.93,.80,.62])-c)*m*.80)
# A legionary's shield, in the colour of his seat: its rim, boss, wings and bolts are gilt.
def scutum(*_,w=92,h=134):
    S=4; y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w*2-1; g=.80-.16*u*u-.10*u+_soft(4,2,w,h)*.07; c=np.dstack([g,g,g]); G=Image.new('L',(w*S,h*S)); d=ImageDraw.Draw(G); W,H=w*S,h*S; X=lambda a:W/2+a*W/2; Y=lambda b:H/2+b*H/2
    d.rounded_rectangle([1,1,W-2,H-2],radius=34,outline=255,width=int(4.6*S)); d.rectangle([X(-.05),Y(-.86),X(.05),Y(.86)],fill=255)
    for s in (-1,1):
        for t in (-1,1):
            d.line([(X(s*.12),Y(t*.22)),(X(s*.42),Y(t*.46)),(X(s*.30),Y(t*.50)),(X(s*.62),Y(t*.78))],fill=255,width=int(3*S))
        for k in range(4): d.line([(X(s*.24),Y((k-1.5)*.05)),(X(s*(.78-.07*abs(k-1.5))),Y((k-1.5)*.15))],fill=255,width=int(2.7*S))
    d.ellipse([X(-.30),Y(-.20),X(.30),Y(.20)],fill=255); m=np.asarray(G.resize((w,h),Image.LANCZOS),np.float32)/255; e=np.asarray(G.resize((w,h),Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.5)),np.float32)/255; r=np.hypot(u,((y+.5)/h*2-1)*1.46)
    gold=_ramp(.56+.9*(np.roll(e,(2,2),(0,1))-np.roll(e,(-2,-2),(0,1)))*-1+np.where(r<.31,.34-r*.9+(-u-((y+.5)/h*2-1))*.35,0),[(120,66,8),(196,122,14),(244,180,36),(255,226,120)]); c=c*(1-.45*np.clip(np.roll(e,(2,1),(0,1))-m,0,1))[...,None]; M=m[...,None]; return np.clip(c*(1-M)+gold*M,0,1).astype(np.float32),(np.where(m>.5,1.,1/3)).astype(np.float32)
# A sundial's face, a circle in its square: hours scratched into pale stone, its rim worn.
def dial(*_,w=140):
    S=4; W=w*S; y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); c=np.array([254,221,162],np.float32)/255*(1+_soft(6,21,w,w)*.10+_soft(3,22,w,w)*.05+.05*np.clip(1-abs(r-.90)/.06,0,1)*np.where(X+Y<0,1,-1.4)-.06*np.clip((r-.95)/.05,0,1))[...,None]*np.dstack([np.ones((w,w)),1-.05*np.clip((r-.84)/.1,0,1),1-.12*np.clip((r-.84)/.1,0,1)])
    L=Image.new('L',(W,W)); d=ImageDraw.Draw(L); q=lambda a,k:(W/2+np.sin(a)*k*W/2,W/2-np.cos(a)*k*W/2)
    for k,t in ((.83,2.6),(.30,1.8)): d.ellipse([W/2-k*W/2,W/2-k*W/2,W/2+k*W/2,W/2+k*W/2],outline=255,width=int(t*S))
    for i in range(24): a=i*np.pi/12; d.line([q(a,.32 if i%2==0 else .60),q(a,.82)],fill=255,width=int((2.4 if i%6==0 else 1.6)*S))
    m=np.asarray(L.resize((w,w),Image.LANCZOS),np.float32)[...,None]/255; h=np.roll(m,(1,1),(0,1)); c=c+(1-c)*np.clip(h-m,0,1)*.45; return _own(c+(np.array([.63,.38,.13])-c)*m*.86)
# The end of a rolled sheet, and the sheet.
def rollend(*_,w=76):
    y,x=np.mgrid[0:w,0:w]; X=(x+.5)/w*2-1; Y=(y+.5)/w*2-1; r=np.hypot(X,Y); a=np.arctan2(Y,X)/(2*np.pi); q=(r*3.1-a)%1; t=np.clip(np.minimum(q,1-q)*5.4,0,1)**.8; t=np.where(r<.13,0,t); t=np.where(r>.86,1-np.clip((r-.95)*9,0,.5),t); return _own(_ramp(t*.95+_soft(6,31,w,w)*.10,[(98,52,16),(196,134,60),(240,204,134),(254,232,178)]))
def paper(*_,w=110,h=70):
    y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; t=.86-.62*np.clip(v-.30,0,1)**1.3-.25*np.clip(.16-v,0,1)+_soft(9,33,w,h)*.07-.30*np.clip(1-np.minimum(u,1-u)*22,0,1); return _own(_ramp(t,[(168,108,44),(214,160,86),(246,212,142),(255,236,184)]))
# Marble, dark bronze, and a head hewn of marble with a gilt laurel in its hair, all the way round: its face is in the middle.
def marble(*_,w=96,h=72):
    n=_soft(18,51,w,h)*1.1+_soft(7,52,w,h)*.5; y,x=np.mgrid[0:h,0:w]; q=np.abs(np.sin(x*.05+y*.09+n*5.5)); return _own(_ramp(.80-.30*np.clip(1-q*7,0,1)+_soft(4,53,w,h)*.12+.10*np.clip(1-y/9,0,1)-.22*np.clip((y-h+8)/8,0,1),[(120,112,104),(176,166,152),(224,214,196),(250,243,228)]))
def bronze(*_,w=64,h=48):
    y,x=np.mgrid[0:h,0:w]; v=(y+.5)/h; return _own(_ramp(.34+.42*np.exp(-((v-.26)/.13)**2)-.20*v+_soft(3,61,w,h)*.20+_soft(12,62,w,h)*.20,[(34,20,10),(92,56,24),(158,102,44),(222,164,84)]))
def bust(*_,w=144,h=112):
    S=4; y,x=np.mgrid[0:h,0:w]; u=(x+.5)/w; v=(y+.5)/h; c=np.array([238,229,211],np.float32)/255*(1+_soft(6,71,w,h)*.08-.20*np.clip((v-.84)/.16,0,1))[...,None]
    r=np.random.default_rng(7); H=Image.new('L',(w*S,h*S)); D=ImageDraw.Draw(H); A=Image.new('L',(w*S,h*S)); a=ImageDraw.Draw(A); G=Image.new('L',(w*S,h*S)); g=ImageDraw.Draw(G); hair=(v<.37+.03*np.sin(u*60))|((np.abs(u-.5)>.165)&(v<.80)); 
    for i in range(150): X,Y=r.uniform(0,w),r.uniform(0,.82*h); q=r.uniform(3.4,5.6); D.arc([(X-q)*S,(Y-q)*S,(X+q)*S,(Y+q)*S],r.uniform(0,360),r.uniform(400,620),fill=255,width=int(1.5*S))
    P=lambda k,t:((.5+k)*w*S,t*h*S)
    for s in (-1,1):
        a.line([P(s*.034,.475),P(s*.085,.45),P(s*.125,.485)],fill=235,width=int(2.4*S)); a.ellipse([*P(s*.078-.030,.525),*P(s*.078+.030,.585)],outline=235,width=int(1.6*S)); a.ellipse([*P(s*.078-.010,.54),*P(s*.078+.010,.575)],fill=235); a.line([P(s*.022,.49),P(s*.026,.67),P(s*.004,.69)],fill=130,width=int(1.6*S))
    a.line([P(-.055,.775),P(-.02,.79),P(0,.785),P(.02,.79),P(.055,.775)],fill=235,width=int(2.2*S)); a.line([P(-.03,.83),P(.03,.83)],fill=90,width=int(1.8*S))
    for i in range(24):
        X=(i+.5)*w/24; t=.30+.012*(i%2)
        for q in (-1,1): g.ellipse([(X-3.4)*S,(t*h+q*3.2-2.2)*S,(X+3.4)*S,(t*h+q*3.2+2.2)*S],fill=255)
    f=lambda im:np.asarray(im.resize((w,h),Image.LANCZOS),np.float32)[...,None]/255; c=np.where(hair[...,None],c*(.86-.42*f(H)+.20*np.roll(f(H),(-1,-1),(0,1))),c*(1-.62*f(A))); m=f(G); e=np.roll(m,(2,1),(0,1)); c=c*(1-.4*np.clip(e-m,0,1)); return _own(c*(1-m)+np.array([.96,.72,.16])*m*(.80+.35*np.clip(m-np.roll(m,(1,1),(0,1)),0,1)))
# An iron fitting on a beam's end: a hammered plate, its edge bevelled, four rivets with the light on them.
def stud(*_,w=96,h=84):
    y,x=np.mgrid[0:h,0:w]; e=np.minimum(np.minimum(x,w-1-x),np.minimum(y,h-1-y)); lit=np.clip(1-e/6.,0,1)*np.where((x*h+y*w)<w*h,1,-1.1); t=.40+.16*lit+_soft(9,81,w,h)*.24+_soft(4,82,w,h)*.14-.10*(y/h-.5)
    for X in (.21,.79):
        for Y in (.24,.76): dx,dy=(x-X*w)/9.5,(y-Y*h)/9.5; r=np.hypot(dx,dy); t=np.where(r<1.5,t-.24*np.clip(1.5-r,0,.5)*2*(.5+.5*np.clip(dx+dy,-1,1)),t); t=np.where(r<1,.50+.30*(-dx-dy)*.7*np.sqrt(np.clip(1-r*r*.55,0,1))+.42*np.exp(-((dx+.34)**2+(dy+.36)**2)/.06)-.18*r**3,t)
    return _own(_ramp(t,[(24,18,15),(62,52,46),(112,100,90),(172,160,146),(236,228,214)]))
# Coals with the fire still in them.
def coal(*_,w=64,h=48):
    n=_soft(8,91,w,h)+_soft(4,92,w,h)*.5; g=np.clip(1-np.abs(n)*7,0,1)**1.5; c=_ramp(.30+n*.6,[(18,13,12),(48,38,34),(92,80,72)]); return _own(c*(1-g[...,None])+np.array([.98,.42,.08])*g[...,None])
# What one sees through an arch by day: a passage in the shade, light on its foot, a smaller arch at its back leading on. (A flat
# dark brown behind each arch was a row of black holes; asp67, 29 December 2026.)
def vault(made,np_,look,card,w=104,h=120):
    c=made['course'][0]; ch,cw=c.shape[:2]; y,x=np.mgrid[0:h,0:w]; row=y//15; o=c[np.clip(((y%15)*ch/15).astype(int),0,ch-1),(x*1.9+row*37).astype(int)%cw]; t=(y+.5)/h; e=(x+.5)/w*2-1
    lum=o.mean(-1,keepdims=True); o=lum+(o-lum)*.72; shade=(.24+.50*t**1.25)*(1-.38*np.abs(e)**3); hw,sp,rise=.50,.56,.19
    top=sp-rise*np.sqrt(np.clip(1-(e/hw)**2,0,1)); d=np.where(t>sp,np.abs(e)-hw,np.where(np.abs(e)<hw,(top-t)*1.9,9)); near=np.hypot(e/hw,np.clip(sp-t,0,1)/rise); ring_=(t<=sp)&(near>1)&(near<1.22)|(t>sp)&(np.abs(e)>hw)&(np.abs(e)<hw*1.2); inside=(t<=sp)&(near<=1)|(t>sp)&(np.abs(e)<=hw)
    out=o*shade[...,None]; out=np.where(ring_[...,None],np.array([.93,.72,.48])*(shade*.98)[...,None]*(1+_soft(4,3,w,h)*.12)[...,None],out); q=np.clip((t-.36)/.64,0,1)[...,None]; out=np.where(inside[...,None],np.array([.055,.032,.018])*(1-q)+np.array([.27,.17,.095])*q,out)
    im=Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8)); return _own(np.asarray(im,np.float32)/255)
# Boards inside a stable, darker the farther in: its back wall, and its sides (left: the back, right: the door).
def stall(made,np_,look,card,w=120,h=100,side=False):
    c=made['planks'][0]; ph,pw=c.shape[:2]; y,x=np.mgrid[0:h,0:w]; k=x//pw; u=x%pw; u=np.where(k%2==1,pw-1-u,u); o=c[(y*ph/h).astype(int),u]; t=(y+.5)/h; e=(x+.5)/w
    return _own(o*((.34+.62*e**1.6)*(.82+.23*t) if side else (.32+.36*t)*(1-.30*np.abs(2*e-1)**2))[...,None])
def stallside(*a): return stall(*a,w=90,side=True)
