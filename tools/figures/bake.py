# The cards' own painting, laid on the figures' sheet (units/roman.webp).
#
#   node tools/figures/export.cjs <work folder>
#   python tools/figures/bake.py <folder with the cards> <work folder> [part k n | chart,chart]
#
# The cards themselves are not in the repository. Every chart of the sheet is filled from the four
# views of its unit's card: what no view shows is laid by hand (OWN) or filled from what lies next
# to it, and where two parts meet a dark line is worked out from the shapes. "part k n" paints
# every n-th chart, so that several can run at once; "join n" puts them together.
import json,os,sys,numpy as np
from PIL import Image,ImageDraw,ImageFilter
D=sys.argv[2].rstrip('/\\')+'/'; C=sys.argv[1].rstrip('/\\')+'/'; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; ARGS=sys.argv[3:]
GY=490.5; U=3                                                    # the card three times as fine: soft, not blocky
J0=json.load(open(D+'fig.json')); A=J0['atlas']; W,H=A['W'],A['H']; R=A['rects']
def card(n): return Image.open(C+n+'.png').convert('RGB')
def fine(im): return np.asarray(im.resize((im.width*U,im.height*U),Image.BICUBIC).filter(ImageFilter.UnsharpMask(2.2,70,0)),np.float32)/255
leg=card('Romans/ROM-05_legionary'); cha=card('Romans/ROM-04_champion'); hop=card('Greeks/GRE-05_hoplite')
def hsv(a):
    mx=a.max(-1); mn=a.min(-1); d=mx-mn+1e-6; r,g,b=a[...,0],a[...,1],a[...,2]
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    return (h+180)%360-180,d/(mx+1e-6),mx
fold=lambda x:np.where((x%2)>1,2-(x%2),x%2)
def step(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def pull(c,w):                                                    # fill what no view shows from its surroundings
    if min(w.shape)<=1: return c/np.maximum(w,1e-6)[...,None]*(w>0)[...,None],w
    h,k=w.shape; H2,K2=(h+1)//2,(k+1)//2; p=np.pad(c*1.0,((0,H2*2-h),(0,K2*2-k),(0,0)),'edge'); q=np.pad(w,((0,H2*2-h),(0,K2*2-k)),'edge')
    s=q.reshape(H2,2,K2,2).sum((1,3)); pc=(p).reshape(H2,2,K2,2,-1).sum((1,3)); k2=np.minimum(1,1/np.maximum(s,1e-6)); lo,_=pull(pc*k2[...,None],s*k2)
    up=np.asarray([np.asarray(Image.fromarray(lo[...,i].astype(np.float32)).resize((K2*2,H2*2),Image.BILINEAR)) for i in range(lo.shape[-1])]).transpose(1,2,0)[:h,:k]
    return c+up*(1-w)[...,None],np.ones_like(w)
# ---- two faces: the two that were chosen, over the legionary's own chin
def face(src,cx,shift,scale,cheeks,hide):
    im=card(src); S=420; out=Image.new('RGB',(S,S)); f=lambda i,cx,dy,k:i.transform((S*U,S*U),Image.AFFINE,(1/(U*k),0,cx-S/2/k,0,1/(U*k),GY-(330-0)/k+dy),Image.BICUBIC)
    # canvas: x from -210, y from 330 at the top
    o=np.asarray(f(im,cx,0,scale),np.float32)/255
    yy,xx=np.mgrid[0:S*U,0:S*U]; X=xx/U-S/2; Y=330-yy/U
    # source row for a height Y: y_src=(Y-206)/scale+206-shift
    gy=((206-Y)/scale+GY-206+shift); gx=X/scale+cx; a=fine(im); o=a[np.clip((gy*U),0,a.shape[0]-1).astype(int),np.clip((gx*U),0,a.shape[1]-1).astype(int)]
    l=fine(leg); lo=l[np.clip(((GY-Y)*U),0,l.shape[0]-1).astype(int),np.clip(((X+262)*U),0,l.shape[1]-1).astype(int)]
    ok=np.ones((S*U,S*U),bool); P=Image.new('L',(S*U,S*U),0); ImageDraw.Draw(P).polygon([((x+S/2)*U,(330-y)*U) for x,y in cheeks],fill=255); ok&=np.asarray(P)>0
    P=Image.new('L',(S*U,S*U),0); ImageDraw.Draw(P).polygon([((x+S/2)*U,(330-y)*U) for x,y in hide],fill=255); ok&=np.asarray(P)==0
    chin=(np.abs(X)<34-np.clip(178-Y,0,20)*1.2)&(Y<181)&(Y>169.5)&(np.abs(X)>-1)
    h,s,v=hsv(o); hl,sl,vl=hsv(lo); wood=ok&(np.abs(h-27)<9)&(s>.45)&(v>.7); wl=chin&(np.abs(hl-27)<12); lo2=lo*(np.median(o[wood],0)/np.median(lo[wl],0))*.93
    m=np.zeros((S*U,S*U),np.float32); c=np.zeros((S*U,S*U,3),np.float32); c[ok]=o[ok]; m[ok]=1
    bl=lambda q,r:np.asarray(Image.fromarray((np.clip(q,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)),np.float32)/255
    edge=ok&((np.abs(X)>37)|(Y<186)&(np.abs(X)>31))&~wood; c[edge]=0; m[edge]=0; ok=ok&~edge
    f2,_=pull(c,m); b=np.asarray(Image.fromarray((np.clip(f2,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)),np.float32)/255
    e=np.asarray(Image.fromarray((ok*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)),np.float32)/255; e=np.clip((e-.5)*2,0,1)[...,None]; grain=(lo2-np.asarray(Image.fromarray((np.clip(lo2,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)),np.float32)/255)*(np.asarray(Image.fromarray((wl*255).astype(np.uint8)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(4)),np.float32)[...,None]/255)
    return np.clip((f2*e+(b+grain*1.1)*(1-e))*(1-.38*step(-Y,-175,-164))[...,None],0,1)
H_=face('Egyptians/EGY-12_priest',243.6,-33,1.0,[(-41,247),(-20,252),(20,252),(41,247),(42,215),(40,196),(33,184),(20,178),(-20,178),(-33,184),(-41,196),(-43,215)],[(-22,185),(20,185),(24,176),(24,160),(-24,160)])
W_=face('Egyptians/EGY-04_champion',242,-27,.97,[(-41,242),(-26,247),(-8,246.5),(-7,244),(7,244),(8,246.5),(26,247),(41,242),(43,215),(42,198),(36,184),(28,174),(12,173.5),(-14,173.5),(-28,174),(-36,184),(-43,198),(-43,215)],[(-22,175.5),(22,175.5),(22,160),(-22,160)])
def sister(a,look,brow,flat,wide):                               # the same face in another mood: where the pupils are, inner brows up, a flatter and a narrower smile
    yy,xx=np.mgrid[0:a.shape[0],0:a.shape[1]].astype(np.float32); X=xx/U-210; Y=330-yy/U
    def at(b,x,y):
        fx=np.clip((x+210)*U,0,b.shape[1]-2); fy=np.clip((330-y)*U,0,b.shape[0]-2); x0=fx.astype(int); y0=fy.astype(int); u=(fx-x0)[...,None]; w=(fy-y0)[...,None]
        return (b[y0,x0]*(1-u)+b[y0,x0+1]*u)*(1-w)+(b[y0+1,x0]*(1-u)+b[y0+1,x0+1]*u)*w
    o=a
    for m,px,s,d in ((-19.4,-11.6,1,look[0]),(21.4,13.4,-1,look[1])):          # the outer half of an eye mirrored is an eye without its pupil; then the pupil, elsewhere
        k=step(-((X-m)**2/14.6**2+(Y-220.7)**2/13.4**2),-1.10,-.96)*step((X-m)*s,-.6,.6)*step(-Y,-233.5,-232.5); o=o*(1-k[...,None])+at(a,2*m-X,Y)*k[...,None]
        k=step(-((X-px-d)**2/5.9**2+(Y-220.4)**2/8.9**2),-1.10,-.88)[...,None]; o=o*(1-k)+at(a,X-d,Y)*k
    r=np.abs(X-1); lift=brow*(1-step(r,8,34))*step(Y,231,237)*step(-Y,-253,-247); o=at(o,X,Y-lift)
    q=step(Y,179,187)*step(-Y,-np.where(r<13,199,204),-np.where(r<13,195,199))*step(-r,-52,-27); return at(o,X+(X-1)*(1/wide-1)*q,Y+(8*((X-1)/26)**2*flat-3*flat)*q)
# Two more calm faces, so that an army on the march does not have one stare and one smile between them.
A_=sister(H_,(-4.5,4.5),3.2,.35,.88); B_=sister(H_,(-6,2.5),2.4,.75,.78)
# each card: how many of its pixels make one of the figure's, its ground, and the middle of its four views
CARDS={'legionary':(1.0,490.5,(259.7,543.3,834.,1132.)),'militia':(.99,477,(248,537,843,1144)),'warrior':(1.075,483,(244,535,827,1132)),'champion':(1.03,490,(243,533,821,1132)),
 'archer':(.985,485.5,(244,533,834,1144)),'crossbowman':(.945,478,(241,533,834,1144)),'elite_archer':(1.05,496,(239,538,821,1138)),'engineer':(.91,476,(257,554,828,1130)),'equites':(.66,462,(242.5,543,839,1143))}
FILES={'legionary':'ROM-05_legionary','militia':'ROM-02_militia','warrior':'ROM-03_warrior','champion':'ROM-04_champion','archer':'ROM-06_archer','crossbowman':'ROM-07_crossbowman','elite_archer':'ROM-08_elite_archer','engineer':'ROM-12_engineer','equites':'ROM-11_equites'}
V={'legionary:G':(fine(hop),259.7,GY,1.),'H':(H_,210.,330.,1.),'A':(A_,210.,330.,1.),'B2':(B_,210.,330.,1.),'W':(W_,210.,330.,1.)}; CUR='legionary'; _f={}
def view_(v):
    if v in V: return V[v]
    c,w=v.split(':') if ':' in v else (CUR,v)
    if c+':'+w not in V:
        if c not in _f: _f[c]=fine(card('Romans/'+FILES[c]))
        k,g,cx=CARDS[c]; V[c+':'+w]=(_f[c],cx['FLRB'.index(w)],g,k)
    return V[c+':'+w]
def take(v,x,y):
    a,cx,gy,k=view_(v); x,y=np.broadcast_arrays(np.asarray(x,np.float32),np.asarray(y,np.float32)); fx=(cx+x*k)*U-.5; fy=(gy-y*k)*U-.5; x0=np.clip(np.floor(fx).astype(int),0,a.shape[1]-2); y0=np.clip(np.floor(fy).astype(int),0,a.shape[0]-2); u=np.clip(fx-x0,0,1)[...,None]; w=np.clip(fy-y0,0,1)[...,None]
    return (a[y0,x0]*(1-u)+a[y0,x0+1]*u)*(1-w)+(a[y0+1,x0]*(1-u)+a[y0+1,x0+1]*u)*w
# ---- what is card and what is paper, and what of the picture belongs to the sword, the strap and the clasp
paper=np.asarray(leg,np.float32)/255; h,s,v=hsv(paper); fg=~((v>.93)&(s<.09)); 
m=Image.new('L',leg.size,0); d=ImageDraw.Draw(m)
def poly(cx,pts): d.polygon([(cx+x,GY-y) for x,y in pts],fill=255)
poly(259.7,[(-108,88),(-92,97),(-80,98),(-66,94),(-62,62),(-82,56),(-96,20),(-112,-6),(-122,10)])           # sword, front
poly(834,[(6,82),(12,90),(32,95),(48,88),(76,8),(68,2),(40,24),(6,62)]); poly(834,[(68,176),(110,176),(110,0),(47,0),(47,10),(33,30),(33,46),(68,50)])
poly(543.3,[(-120,0),(-120,95),(-92,105),(-92,112),(-68,112),(-68,177),(-5,177),(-5,0)])                             # sword, right
poly(259.7,[(-8,133),(32,133),(32,104),(20,110)]); d.ellipse([259.7-42-17,GY-158-17,259.7-42+17,GY-158+17],fill=255); poly(259.7,[(-14,104),(17,104),(17,81),(-14,81)])
poly(834,[(34,170),(46,170),(60,146),(52,134),(38,140)])
bad=np.asarray(m)>0; fgi=Image.fromarray(((fg&~bad)*255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)); fg=np.asarray(fgi)>0
AX={'F':(lambda P:(P[...,0],P[...,2])),'B':(lambda P:(-P[...,0],-P[...,2])),'R':(lambda P:(P[...,2],-P[...,0])),'L':(lambda P:(-P[...,2],P[...,0]))}
DIR={'F':(0,0,1),'B':(0,0,-1),'R':(-1,0,0),'L':(1,0,0)}
def tri(buf,pts,vals,put):
    x0,y0=np.floor(pts.min(0)).astype(int); x1,y1=np.ceil(pts.max(0)).astype(int); x0=max(x0,0); y0=max(y0,0); x1=min(x1,buf.shape[1]-1); y1=min(y1,buf.shape[0]-1)
    if x1<x0 or y1<y0: return
    a,b,c=pts; den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
    if abs(den)<1e-9: return
    X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); l0=((b[1]-c[1])*(X-c[0])+(c[0]-b[0])*(Y-c[1]))/den; l1=((c[1]-a[1])*(X-c[0])+(a[0]-c[0])*(Y-c[1]))/den; l2=1-l0-l1; k=(l0>=put)&(l1>=put)&(l2>=put)
    if k.any(): return (Y[k]-.5).astype(int),(X[k]-.5).astype(int),np.stack([l0[k],l1[k],l2[k]],-1)@vals
J=J0['units'][0]; Z={}
for n in 'FBRL':                                                   # what hides what, seen from each side
    z=np.full((360,300),-1e9,np.float32); o=np.full((360,300),-1,np.int16)
    for i,g in enumerate(J['parts']):
        if g['noocc']: continue
        P=np.asarray(g['P']); sx,dep=AX[n](P); q=np.stack([sx+150,350-P[:,1]],-1)
        for t in g['I']:
            r=tri(z,q[t],dep[t],-1e-4)
            if r is None: continue
            y,x,dv=r; k=dv>z[y,x]; z[y[k],x[k]]=dv[k]; o[y[k],x[k]]=i
    Z[n]=(z,o)
gates={'card':lambda h,s,v:1-step(v,.84,.92)*step(-s,-.22,-.12),'foot':lambda h,s,v:step(h,10,16)*step(-h,-60,-50)*step(v,.06,.12),'none':lambda h,s,v:np.ones_like(h),'red':lambda h,s,v:step(-np.abs(h-3),-17,-11)*step(s,.45,.6)*step(v,.18,.3),'gold':lambda h,s,v:step(-np.abs(h-40),-15,-10)*step(s,.3,.42)*step(v,.35,.5),'steel':lambda h,s,v:step(-s,-.32,-.22)*step(v,.18,.32)*(1-step(-np.abs(h-46),-16,-10)*step(s,.12,.2)),
 'plate':lambda h,s,v:np.maximum(step(-s,-.42,-.32),step(-np.abs(h-41),-10,-6)*step(v,.45,.6))*step(v,.12,.2),'skirt':lambda h,s,v:np.maximum(step(-np.abs(h-3),-22,-14),step(-np.abs(h-41),-13,-8)*step(v,.5,.62)),'shield':lambda h,s,v:np.ones_like(h)}
# ---- where the views leave holes at the sides: the same picture, laid round by hand from the clean back and side views
def around(pos): a=np.arctan2(pos[...,0],pos[...,2]); s=np.where(a<0,-1.,1.); return np.degrees(np.minimum(np.abs(a),np.pi-np.abs(a))),s,np.degrees(np.abs(a))
def skirt(pos,g,q,p):
    k=np.floor(q*16+.5); f=q*16+.5-k-.5; mid=np.array([0.,25.,-26.,0,-26.,25.])[(k.astype(int))%6]; y=np.clip(pos[...,1],44.5,82); return take('legionary:B',mid+f*24.5,y-1.2*(mid==0)*step(-y,-60,-46))
def plate(pos,g,q,p):
    f,s,_=around(pos); y=pos[...,1]; y=np.where(y>124.3,y-20.3,y); y=np.where(y>124.3,y-20.3,y); y=np.minimum(y,124); x=60*np.sin(np.radians(np.minimum(f,60))); x=np.where(y>117.5,30+x*.4,x); back=take('legionary:B',s*x,y-.3); side=take('legionary:L',1+29*(90-f)/35,y+1.8-.8*step(y,100,110)); m=step(f,54,58)[...,None]; return back*(1-m)+side*m
def bowl(pos,g,q,p):
    f,s,_=around(pos); x=np.where(f<58,52*np.sin(np.radians(f)),44.1-(f-58)*.75); t=np.clip((p-.10)/.84,0,1); top=277-x*x*.0085; return take('legionary:B',s*x,top+(240-top)*t)*1.04
def scarf(pos,g,q,p):
    f,s,a=around(pos); x=65*(f/90)**1.02; yt=np.interp(x,[0,30,50,65],[168,172,174,167]); yb=np.interp(x,[0,12,25,38,50,65],[121.5,122,125.5,131.5,139.5,149]); t=np.clip((p-.10)/.80,0,1); return take('legionary:B',s*x,yt+(yb-yt)*t)
def arm(pos,g,q,p):
    w0,w1=g['hem']; a=2*np.pi*q; y=np.interp(p,[w1,w1+.05,.93,1],[119,116,81,79]); lo=np.interp(y,[79,85,95,105,118],[74,69,66,66,70]); hi=np.interp(y,[79,85,95,105,118],[88,93,96,95,88]); out=take('legionary:B',(lo+hi)/2+(hi-lo)/2*np.sin(a),y); hp=out/np.maximum(out.mean((0,1)),.01)
    cream=np.array([.86,.73,.56])*(.82+.18*hp.mean(-1,keepdims=True))*(1-.30*step(p,w0-.10,w0-.01)[...,None])*(1-.35*step(-p,-.42*w0/.5,-.30*w0/.5)[...,None]); steel=take('legionary:B',30*np.sin(a*2),253+7*np.cos(a*2)+(p-.15)*30)*1.05
    edge=.60*w0; m=(p<edge)[...,None]; up=np.where(m,steel*(1-.45*step(p,edge-.035,edge)[...,None]),cream); stripe=np.array([.90,.80,.67]); red=take('legionary:B',40*np.sin(a*2)*.8,160+(p-w0)*60)
    k=(w1-w0); up=np.where((p>w0-.022)[...,None],stripe,up); up=np.where((p>w0)[...,None],red,up); return np.where((p>w1)[...,None],out*(1-.45*step(-p,-w1-.06,-w1)[...,None]),up)
# clean steel from the back of his helmet: only the scratches, the light on it is laid on afterwards
_q=leg.crop((1132-26,int(GY)-270,1132+26,int(GY)-244)); _q=_q.resize((_q.width*U,_q.height*U),Image.BICUBIC); _p=np.asarray(_q,np.float32)/255; _l=np.asarray(_q.filter(ImageFilter.GaussianBlur(14)),np.float32)/255; DET=np.clip(_p/_l,.72,1.4).mean(-1)
def steel(X,Y,k=1.0):
    fo=lambda x,n:np.abs((x*U)%(2*n)-n)*(n-1)/n
    a=fo(X,DET.shape[1]); b=fo(Y,DET.shape[0]); x=np.clip(a.astype(int),0,DET.shape[1]-2); y=np.clip(b.astype(int),0,DET.shape[0]-2); u=a-x; v=b-y
    d=(DET[y,x]*(1-u)+DET[y,x+1]*u)*(1-v)+(DET[y+1,x]*(1-u)+DET[y+1,x+1]*u)*v; return (1+(d-1)*k)[...,None]*np.array([.55,.505,.50],np.float32)
def studs(c,X,Y,at):                                              # gilt nails, taken from the boss of the shield, with their shade
    for x,y,r_ in at:
        dx,dy=X-x,Y-y; d=np.hypot(dx,dy); c=c*(1-.55*step(-np.hypot(dx,dy+.8),-r_-2.2,-r_+.2))[...,None]; b=take('legionary:F',88+9.5*dx/r_,95+14*dy/r_)*1.02; c=np.where((d<r_)[...,None],b,c)
    return c
def bowl(pos,g,q,p):
    d=60*np.arccos(np.clip((pos[...,1]-228)/60,-1,1)); a=np.arctan2(pos[...,0],pos[...,2]); y=(pos[...,1]-228)/60; lit=.94+.36*step(y,.15,.95)
    return steel(d*np.sin(a),d*np.cos(a)+7)*lit[...,None]
def band(pos,g,q,p):
    a=np.arctan2(pos[...,0],pos[...,2]); return steel(62*a+5,pos[...,1]-.27*pos[...,2])*1.10
def cheek(pos,g,q,p):
    X=(q-.5)*58; Y=pos[...,1]; c=steel(X+11,Y+3)*(.86+.22*step(Y,185,225))[...,None]; return studs(c,X,Y,[(-1,206,5.2),(-9,187.5,4.4)])
def guard(pos,g,q,p):
    a=np.degrees(np.arctan2(pos[...,0],-pos[...,2])); arc=np.abs(a)*D2R*70; f=np.interp(p,[.45,.85],[34.2,38.2]); x=f-np.abs(arc%(2*f)-f); return take('legionary:B',np.sign(a)*x,218-37*p+.001*x*x)
D2R=np.pi/180
def crest(pos,g,q,p):
    c=take('legionary:F',0*q,0*p+300); v=np.abs(p-.5)*2; k=11 if False else 1; s=(q-.5)*2
    A=[(-61,255,-98,268),(-51,267,-91,289),(-37,278,-71,310),(-19,287,-39,326),(0,291,0,332),(19,287,39,326),(37,278,71,310),(51,267,91,289),(61,255,98,268)]; S_=[0,.10,.22,.36,.5,.64,.78,.90,1]; Q=np.clip(q,.02,.98); bx,by,tx,ty=[np.interp(Q,S_,[a[i] for a in A]) for i in range(4)]
    h=.05+.87*np.clip((1-v)/.62,0,1); c=take('legionary:F',bx+(tx-bx)*h-2.5,by+(ty-by)*h-.5)
    rng=np.random.default_rng(5); n=rng.random((64,230)); n2=np.asarray(Image.fromarray((n*255).astype(np.uint8)).resize((q.shape[1],q.shape[0]),Image.BICUBIC),np.float32)/255   # the tips of the bristles, seen from above
    top=step(-v,-.36,-.22); tip=np.array([.80,.17,.13])*(.74+.40*n2)[...,None]; return c*(1-top)[...,None]+tip*top[...,None]
# ---- the others: each piece from the clean places of its own card. g: the way from the middle of a view to its edge.
def way(pos,cx=0): a=np.arctan2(pos[...,0]-cx,pos[...,2]); f=np.degrees(np.abs(a)); g=np.minimum(f,180-f)/90; return f,np.where(a<0,-1.,1.),.6*np.sin(g*np.pi/2)+.4*g
def both(f,a,b): m=step(f,82,98)[...,None]; return a*(1-m)+b*m
ip=np.interp
fold=lambda x:np.where((x%2)>1,2-(x%2),x%2)
def vest(pos,g,q,p):
    f,s,x=way(pos); y=ip(pos[...,1],[91,168],[103,160]); return both(f,take('militia:F',s*x*50+1,ip(pos[...,1],[91,120,158],[103,122,143])),take('militia:B',-s*x*52,y))
def vestA(pos,g,q,p):
    f,s,x=way(pos); u=x*43; e=29+7*fold((u-29)/14); y=ip(pos[...,1],[91,158],[113,147]); m=step(s*u,16,27)[...,None]
    front=take('archer:F',np.where(u>29,s*e,s*u),y)*(1-m)+take('archer:F',-np.maximum(e*(u>29),np.clip(u,24,29)),np.minimum(y,132))*m
    return both(f,front,take('archer:B',-(14+x*36),ip(pos[...,1],[91,168],[104,160])))
def vestX(pos,g,q,p):
    f,s,x=way(pos); return take('crossbowman:B',-x*40-2,ip(pos[...,1],[91,168],[111,162]))
def belt(pos,g,q,p):
    f,s,x=way(pos); return take('militia:B',s*x*66,ip(pos[...,1],[75.5,91],[78,100.5]))
def hem(pos,g,q,p):
    f,s,x=way(pos); return take('militia:B',s*x*70,ip(pos[...,1],[43.5,76],[46,72]))
def hemA(pos,g,q,p):
    f,s,x=way(pos); y=ip(pos[...,1],[43.5,76],[42,66]); return both(f,take('archer:F',s*x*54,y),take('archer:B',s*x*58,y))
def hemX(pos,g,q,p):
    f,s,x=way(pos); return take('crossbowman:B',-x*70+4,ip(pos[...,1],[43.5,78],[42,79]))
def plateB(pos,g,q,p):
    f,s,x=way(pos); return take('warrior:F',-x*42,ip(pos[...,1],[82,98,158],[79,90,130]))
def plateL(pos,g,q,p):
    f,s,x=way(pos); return take('champion:F',-(21+x*27),ip(pos[...,1],[82,158],[93,152]))
def plateE(pos,g,q,p):
    f,s,x=way(pos); return take('elite_archer:F',-26*fold(x*1.7),ip(pos[...,1],[82,158],[89,146]))
def skirtB(pos,g,q,p):
    k=np.floor(q*16+.5); f=q*16-k; mid=np.array([-5.,14.,-25.,-5.,14.,-43.,-25.])[k.astype(int)%7]; return take('warrior:F',mid+f*17.5,ip(pos[...,1],[53.8,86],[45,77]))
def shirt(pos,g,q,p): return take('warrior:B',-30+60*fold(q*7),62+20*fold(p*1.3+.3))*(1-.35*step(-p,-.45,-.1))[...,None]
def leather(q,p,a=6,b=1): return take('militia:B',-34+68*fold(q*a),112+34*fold(p*b))
def sleeve(kind):
    def f_(pos,g,q,p):
        w0,w1=g['hem']; a=2*np.pi*q; OWNCUR=take; wood=arm(pos,g,q,p); red=take('warrior:B',40*np.sin(a*2)*.8,60+(p-w0)*70); cream=np.array([.90,.79,.62])*(.80+.2*take('militia:B',-60+118*fold(q*3),50+18*fold(p*3)).mean(-1,keepdims=True)/.65)
        out=wood; up=p<w1; lo=(p>w1)[...,None]; shade=(1-.45*step(-p,-w1-.06,-w1))[...,None]
        if kind=='red':
            br=take('warrior:F',-38+36*fold(q*4),84+4*np.sin(q*9)+14*(p/w0))*(1-.5*step(p,.60*w0,.68*w0)[...,None]); u=np.where((p<.68*w0)[...,None],br,red); gilt=(np.abs(p-.64*w0)<.028)[...,None]; u=np.where(gilt,np.array([.93,.66,.20])*(1-(np.abs(p-.64*w0)/.028)**2*.45)[...,None],u)
        elif kind=='elite': u=red
        else:
            u=cream*(1-.35*step(-p,-.22*w0,-.10*w0)[...,None]); k=(p-(w0-.115))/.075; pat=take('archer:F',2+46*fold(q*6),ip(k,[0,1],[61,50])); hh,ss,vv=hsv(pat); r_=(step(-np.abs(hh-4),-14,-8)*step(ss,.45,.6)*(k>0)*(k<1))[...,None]; u=u*(1-r_)+pat*r_; u=np.where((p>w0+.01)[...,None],cream*1.04,u)
        out=np.where(up[...,None],u,wood)
        if kind in('bracer','elite'):
            t=(p-(w1+.02))/.155; b=leather(q,p,4,9); rim=(1-.45*step(np.abs(t-.5),.36,.40)*step(-np.abs(t-.5),-.5,-.46))[...,None]; ed=(1-.5*step(np.abs(t-.5),.44,.5))[...,None]; out=np.where(((t>0)&(t<1))[...,None],b*rim*ed*1.05,out)
            k=(t-1)/.22; out=out*(1-.4*((k>0)*np.clip(1-k,0,1)))[...,None]
        return out
    return f_
def bowlB(pos,g,q,p):
    d=60*np.arccos(np.clip((pos[...,1]-228)/60,-1,1)); a=np.arctan2(pos[...,0],pos[...,2]); X=d*np.sin(a); Z_=d*np.cos(a); y=(pos[...,1]-228)/60; c=take('warrior:R',-52+36*fold(Z_/36+.4),236+34*fold(X/34+.2))*np.array([.98,.86,.66])*(.74+.30*step(y,.1,.95))[...,None]
    seam=np.minimum(np.abs(X),np.abs(Z_-6)); return c*(1-.55*step(-seam,-2.2,-.9))[...,None]
def bandof(card_,F,R,half):
    def f_(pos,g,q,p):
        a=np.degrees(np.arctan2(pos[...,0],pos[...,2])); s=np.abs(a); o=(.5-p)*2*half; x=a*.98; fr=take(card_+':F',x,ip(np.abs(x),*F)+o); z=ip(s,[34,112],[46,-52]); sd=take(card_+':R',z,R[0]+R[1]*z+o); m=step(s,37,41)[...,None]; return fr*(1-m)+sd*m
    return f_
def cheekof(card_,ys,xf,xb):
    def f_(pos,g,q,p): y=ip(pos[...,1],[181,229],[ys[0]+4,ys[-1]-4]); a=ip(y,ys,xf)+5; b=ip(y,ys,xb)-5; return take(card_+':L',a+(b-a)*q,y)
    return f_
def guardB(pos,g,q,p):
    a=np.degrees(np.arctan2(pos[...,0],-pos[...,2])); arc=np.abs(a)*D2R*70; f=np.interp(p,[.45,.85],[31,37]); x=f-np.abs(arc%(2*f)-f); return take('champion:B',np.sign(a)*x,217-32*p+.001*x*x)
def hair(pos,g,q,p):
    x=pos[...,0]; back=take('militia:B',np.clip(x,-68,68)*.98,ip(pos[...,1],[157,238],[167,226])); return back*.62
def cap(pos,g,q,p):
    f,s,x=way(pos); X=x*72; yb=209+(X/75)**2*27; yt=226+(X/75)**2*22; e0,e1=g['hem']; t=np.clip((p-e0*.5)/(e1-e0*.5),0,1); u=np.clip((p-e1)/(1-e1),0,1); Xc=X*np.sqrt(np.clip(1-u**1.7,0,1)); ytc=226+(Xc/75)**2*22; return np.where((p<e1)[...,None],take('archer:B',X,yb+(yt-yb)*t),take('archer:B',Xc,ytc+(296-ytc)*u))
def legs(front,cxf,back,cxb,hf=25,yk=1.0):
    def f_(pos,g,q,p): f,s,x=way(pos,-41); y=pos[...,1]*yk; return both(f,take(front+':F',cxf+s*x*hf,np.clip(y,2,60)),take(back+':B',cxb-s*x*np.interp(y,[20,30],[27,21]),np.clip(y,2,42)))
    return f_
def eagle(pos,g,q,p):
    t=ip(p,[0,1],[.02,.98]); s=np.abs(q-.5)*2; yy=157+(16-157)*t; c=ip(t,[0,.4,1],[79,90.4,93]); l=54+t*8; X=c-(c-l)*s; out=take('champion:F',X,yy); r=c+(s*(q>.5))*16; m=(step(q,.49,.51)*step(yy,112,116)*step(-yy,-140,-136)*step(-s,-.40,-.32)); return out*(1-m[...,None])+take('champion:F',c+s*16,yy)*m[...,None]
OWN=dict(vest=vest,belt=belt,hem=hem,shirt=shirt,hair=hair,cap=cap,boot=legs('militia',-41,'militia',42),greave=legs('champion',-38,'warrior',34,22),**{'vest.archer':vestA,'vest.cross':vestX,'hem.archer':hemA,'hem.cross':hemX,'plate.br':plateB,'plate.lion':plateL,'plate.belt':plateE,'skirt.br':skirtB,
 'arm.red':sleeve('red'),'arm.cream':sleeve('cream'),'arm.bracer':sleeve('bracer'),'arm.elite':sleeve('elite'),'bowl.br':bowlB,'band.br':bandof('warrior',([0,28,45],[252,249,242]),(233,.335),5),'band.gilt':bandof('champion',([0,22,40],[256,254,247]),(236,.50),7),'band.laurel':bandof('elite_archer',([0,28,42],[258,257,249]),(249,.36),11),
 'cheek.br':cheekof('warrior',[170,195,205,220],[-35,-37,-24,-13],[-6,0,4]+[4]),'cheek.gilt':cheekof('champion',[181,205,215,229],[-41,-44,-34,-22],[-10,-3,-1,0]),'guard.br':guardB,'shield.eagle':eagle},
 skirt=skirt,plate=plate,bowl=bowl,scarf=scarf,arm=arm,band=band,cheek=cheek,guard=guard,crest=crest)
# the bare cheek: the face's own wood where it leaves the face, the side of the head from there on, darker under the hair
def skin(pos,g,q,p):
    x,y,z=pos[...,0],pos[...,1],pos[...,2]; a=np.degrees(np.arctan2(np.abs(x),z)); y=np.clip(y,171,240)
    f=take('H',np.sign(x)*np.interp(a,[62,80],[40,30]),np.clip(y,186,206)); l=take('archer:L',np.interp(a,[60,90],[-36,-22]),np.clip(y,186,200)); m=step(a,70,95)[...,None]
    c=f*(1-m)+l*(np.median(f,(0,1))/np.median(l,(0,1)))*m; return c*(1-.38*step(-pos[...,1],-175,-164))[...,None]
OWN['skin']=skin
# the pony and the rider's scales. Positions come in the figure's pixels; the card draws them 1.12 times smaller.
H_S=1.12
def fillin(c,ok): ok=ok.astype(np.float32); f,_=pull(c*ok[...,None],ok); return f
def coat(pos,g,q,p):
    x,y,z=-pos[...,2]/H_S,pos[...,1]/H_S,pos[...,2]/H_S
    back=take('equites:L',np.where(x>74,np.minimum(x,86),74+12*fold((74-x)/12)),np.where(y>164,164-(y-164)*.6,np.clip(y,84,164)))
    fore=take('equites:L',np.where(x<-64,np.clip(x,-92,-64),-64-26*fold((x+64)/26)),86+16*fold((np.clip(y,60,260)-86)/16)); m=step(z,38,64)[...,None]; c=back*(1-m)+fore*m*np.median(back,(0,1))/np.median(fore,(0,1))
    c=c*.55+np.median(c,(0,1))*.45*(c.mean(-1,keepdims=True)/np.median(c.mean(-1)))**.3
    if g['name']=='trunk':
        s=x+10+(95-y)*.42; k=(step(s,-9.5,-8)*step(-s,-9.5,-8)*step(-y,-104,-98))[...,None]; yy=np.clip(y,75,95); c=c*(1-k)+take('equites:L',s-10-(95-yy)*.42,yy)*k
    return c*(1-.30*step(-y,-92,-70)*(g['name']=='trunk'))[...,None]
def hoofs(zc,rows,high):      # the legs are longer than the card's and bent; rows: heights here and on the card
    def f_(pos,g,q,p):
        y=ip(pos[...,1]/H_S,rows,high); a=(q*2-1)*np.pi; hz=ip(y,[0,18,20,24,36,45,60,80,100],[21,19,21,20,17,15.5,16,18,20]); hw=ip(y,[0,18,20,24,36,45,60,80,100],[19,17,19,18,15.5,14.5,15,16,16]); y=np.clip(y,1.5,92)
        side=take('equites:L',-zc-np.cos(a)*hz,y); f=take('equites:F',30+np.sin(a)*hw,np.clip(y,1.5,78)); r=take('equites:B',31-np.sin(a)*hw,np.clip(y,1.5,78)); m=step(np.abs(np.cos(a)),.45,.80)[...,None]
        return side*(1-m)+np.where((np.cos(a)>0)[...,None],f,r)*m
    return f_
def hairs(x0,k):
    def f_(pos,g,q,p):
        x,y=-pos[...,2]/H_S,pos[...,1]/H_S; c=take('equites:L',x,y); h,s,v=hsv(c); c=fillin(c,(v<.52)&(s<.62)); return c*.78
    return f_
def saddle(pos,g,q,p):
    x,y=-pos[...,2]/H_S,pos[...,1]/H_S; edge=x<-43
    xs=np.where(edge,17-x,np.where(x<44,14+28*fold((44-x)/28),x)); ys=np.where(y>157,157-(y-157)*.8,y); ys=np.where(edge,np.clip(ys,115,121),np.maximum(ys,115)); c=take('equites:L',np.minimum(xs,68),ys)
    fr=take('equites:L',np.where(x<-7,np.clip(-14-x,-7,60),np.minimum(x,67.5)),np.clip(y,94,112)); return np.where((y<113)[...,None],fr,c)
def strap(pos,g,q,p):
    return take('equites:L',-105+q*53+.515*(p-.5)*14,111+q*32-.857*(p-.5)*14)
def scale(u,y,wd=13.5,rh=9.5):
    r=np.floor(-y/rh); t=-y/rh-r; col=lambda r:(u/wd+.5*(r%2)); arc=lambda e:np.sqrt(np.maximum(0,1-(e*2)**2))*.62; e0=(col(r-1))%1-.5; up=t<arc(e0); r=np.where(up,r-1,r); t=np.where(up,t+1,t); k=col(r); i=np.floor(k); e=k%1-.5
    low=1+arc(e)-t; tone=.90+.16*((np.sin(i*12.9898+r*78.233)*43758.5453)%1); s=(.52+.48*step(t,.0,.75))*(1-.55*step(-low,-.17,-.03))*(1-.35*step(np.abs(e),.40,.5))*tone; hi=step(-np.abs(e+.12),-.22,-.05)*step(t,.45,.95)*.10
    return np.stack([.735*s+hi,.70*s+hi,.645*s+hi],-1)
def plateS(pos,g,q,p):
    a=np.arctan2(pos[...,0],pos[...,2]); return scale(a*60.16,pos[...,1]+2)
def hemS(pos,g,q,p):
    a=np.arctan2(pos[...,0],pos[...,2]); y=pos[...,1]; c=scale(a*62.31,y+2); low=take('archer:F',-50+100*fold(a*66/50),ip(y,[43,55],[43.5,57])); gold=take('legionary:F',36+5.6*np.clip((57.5-y)/3,0,1),22+140*fold(a*66/145))*1.05
    m=step(-y,-55.5,-54.8)[...,None]; b=(step(-y,-58.4,-57.8)*step(y,54.8,55.5))[...,None]; return (c*(1-m)+low*m)*(1-b)+gold*b
def knee(pos,g,q,p): return take('legionary:B',88+8*fold(q*4),84+20*p)
OWN.update({'trunk':coat,'neck':coat,'legF':hoofs(70,[0,21,36,128],[0,20,35,106]),'legB':hoofs(-71,[0,21,35,140],[0,20,35,118]),'mane':hairs(0,0),'tail':hairs(0,0),'saddle':saddle,'strap':strap,'plate.scale':plateS,'hem.scale':hemS,'knee':knee})

# ---- where two parts meet the painter drew a dark line: every point asks what stands close above it
def cloud(g):
    P=np.asarray(g['P'],np.float32); o=[np.zeros((0,3),np.float32)]
    for t in g['I']:
        a,b,c=P[t]; n=int(np.ceil(max(np.linalg.norm(b-a),np.linalg.norm(c-a),np.linalg.norm(c-b))/2.2)); i,j=np.meshgrid(np.arange(n),np.arange(n)); k=i+j<n; u=(i[k]+.33)/n; v=(j[k]+.33)/n; o.append(a+u[:,None]*(b-a)+v[:,None]*(c-a)); 
    o=np.concatenate(o); q=np.unique((o/2.2).round().astype(int),axis=0,return_index=True)[1]; return o[q]
CL=None
FACES=('calm','calm2','calm3','fight'); HEAD={'head',*FACES}; SEES={'head':HEAD,**{f:HEAD for f in FACES},'body':{'body','head'},'armR':{'body'},'footR':{'body'},'shield':{'shield'},'horse':{'horse','body'},'poll':{'poll','horse'},'tail':{'horse'}}
def close(g,pos,nor,hit):
    L=[c for m,ch,b,c in CL if b in SEES.get(g['bone'],()) and ch!=g['chart'] and not (g['bone'] in FACES and b in FACES) and m not in('under','inside','guardin','nose') and not (g['name']=='shield' and m=='planks')]
    o=np.zeros(hit.shape,np.float32)
    if not L: return o
    h2=hit[::2,::2]; P=pos[::2,::2][h2]; N=nor[::2,::2][h2]; N=N/(np.linalg.norm(N,axis=-1,keepdims=True)+1e-6); P=P+N*.3; Q=np.concatenate(L).astype(np.float32); Q=Q[((Q>P.min(0)-11)&(Q<P.max(0)+11)).all(1)]; out=np.zeros(len(P),np.float32)
    if len(Q):
        q2=(Q*Q).sum(1)
        for a in range(0,len(P),4000):
            p=P[a:a+4000].astype(np.float32); n=N[a:a+4000].astype(np.float32); d2=np.maximum((p*p).sum(1)[:,None]+q2-2*p@Q.T,.01); up=np.maximum(n@Q.T-(p*n).sum(1)[:,None],0); out[a:a+4000]=np.where(d2<121,up/np.sqrt(d2)*4.8/(d2+3),0).sum(1)
    m=np.zeros(h2.shape,np.float32); m[h2]=np.clip(out/np.pi*1.25,0,1); f,_=pull(m[...,None]*h2[...,None],h2.astype(np.float32)); m=np.asarray(Image.fromarray(f[...,0].astype(np.float32)).resize((hit.shape[1],hit.shape[0]),Image.BILINEAR)); o=np.where(hit,m,0).astype(np.float32); return o
sheet=np.zeros((H,W,4),np.float32); have=np.zeros((H,W),np.float32)
PART=(int(ARGS[1]),int(ARGS[2])) if ARGS[:1]==['part'] else None; JOIN=int(ARGS[1]) if ARGS[:1]==['join'] else 0; ONLY=set(ARGS[0].split(',')) if ARGS and not PART and not JOIN else None; done=set(); seen=[]
if ONLY: old=np.asarray(Image.open(D+'atlas.png'),np.float32)/255; sheet[:]=old; have[:]=1
for k in range(JOIN):
    z=np.load(D+f'part{k}.npz'); q=z['have']>0; sheet[q]=z['sheet'][q].astype(np.float32)/65535; have=np.maximum(have,z['have'])
for unit,g in [(u,g) for u in J0['units'] for g in u['parts'] if not JOIN]:
    n=g['chart']; CUR=unit['card']
    if g['copy'] or n in done or (ONLY and n not in ONLY): continue
    done.add(n); seen.append(n)
    if PART and len(seen)%PART[1]!=PART[0]: continue
    if J is not unit: J=unit; CL=None
    if CL is None: CL=[(q['name'],q['chart'],q['bone'],cloud(q)) for q in J['parts']]
    X,Y,w,h=R[n]; T=np.asarray(g['T'])*[w,h]; P=np.asarray(g['P']); N=np.asarray(g['N']); c=np.zeros((h,w,3),np.float32); a=np.zeros((h,w),np.float32)
    pos=np.zeros((h,w,3),np.float32); nor=np.zeros((h,w,3),np.float32); hit=np.zeros((h,w),bool); src=np.zeros((h,w,2),np.float32); vw=np.zeros((h,w),np.int8); E=bool(g['X'])
    names=sorted({x[0] for x in g['X']}) if E else []; X2=np.asarray([x[1:] for x in g['X']],np.float32) if E else None
    for t in g['I']:
        vals=np.concatenate([P[t],N[t]]+([X2[t]] if E else []),1); r=tri(hit,T[t],vals,-.02)
        if r is None: continue
        y,x,q=r; pos[y,x]=q[:,:3]; nor[y,x]=q[:,3:6]; hit[y,x]=True
        if E: src[y,x]=q[:,6:8]; vw[y,x]=names.index(g['X'][t[0]][0]) if len({g['X'][k][0] for k in t})==1 else names.index(g['X'][t[1]][0])
    pos[...,1]+=g['down']; pos[...,2]+=g['back']
    G=gates[g['gate']]
    if n in OWN: a[:]=hit; c[:]=.5
    elif E:
        for k,m in enumerate(names):
            q=hit&(vw==k); 
            if not q.any(): continue
            col=take(m,src[q][:,0],src[q][:,1]); c[q]=col; a[q]=G(*hsv(col))
    else:
        nor/=np.linalg.norm(nor,axis=-1,keepdims=True)+1e-6; tot=np.zeros((h,w),np.float32); best=np.zeros((h,w,3),np.float32)
        for side,low in ((1,1.),(-1,.06)):                         # its own side first, the other one where that is hidden
            for m in 'FBRL':
                M=np.array([side,1,1]); p=pos*M; nn=nor*M; dt=nn@np.array(DIR[m],np.float32); sx,dep=AX[m](p); z,o=Z[m]; me=[k for k,q in enumerate(J['parts']) if q['chart']==n]
                off=(2 if m=='F' and g['bone']=='head' else 0); vis=np.ones((h,w),np.float32); px=np.round(sx+150).astype(int); py=np.round(350-p[...,1]).astype(int)
                for ex,ey in ((0,0),(2,0),(-2,0),(0,2),(0,-2)): xx=np.clip(px+ex,0,299); yy=np.clip(py+ey,0,359); vis*=np.where(o[yy,xx]==-1,.35,np.where(np.isin(o[yy,xx],me)&(dep>z[yy,xx]-9),1,0))
                cx=view_('legionary:'+m)[1]+off; ix=np.clip(np.round(cx+sx).astype(int),0,1679); iy=np.clip(np.round(GY-p[...,1]).astype(int),0,623); ok=fg[iy,ix]
                col=take(m,sx+off,p[...,1]); wt=np.clip(dt,0,1)**5*vis*ok*G(*hsv(col))*hit*low; wt[dt<.12]=0; best+=col*wt[...,None]; tot+=wt
        a=np.clip(tot/.02,0,1); c=best/np.maximum(tot,1e-6)[...,None]
    a=np.where(a<.4,0,a)
    if n=='skirt':                                                 # sixteen strips, all alike: a hidden one is its neighbour
        for k in (1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,8):
            q=(np.arange(w)+round(k*w/16))%w; ok=(a<.5)&(a[:,q]>=.5); c[ok]=c[:,q][ok]; a[ok]=1
    if n=='arm':
        hh,s_,v_=hsv(c); y=((np.arange(h)+.5)/h)[:,None]; rd=step(-np.abs(hh-2),-18,-11)*step(s_,.4,.55); w0,w1=g['hem']; wd=step(-np.abs(hh-27),-15,-10)*step(s_,.35,.5)*step(v_,.4,.55)
        a=a*np.where(y<w0,(rd<.2)*(s_<.5),np.where(y<w1,rd>.6,wd)); a=np.where(a<.4,0,a)
    if n in ('bowl','plate','skirt','foot','scarf','arm','band'):
        k=np.exp(-(np.arange(-w//2,w//2+1)/(w*.10))**2); wr=np.concatenate([a,a,a],1); cr=np.concatenate([c,c,c],1)
        q=np.stack([np.convolve(r,k,'same') for r in wr])[:,w:2*w]; m3=np.stack([np.stack([np.convolve(cr[y,:,z]*wr[y],k,'same') for z in range(3)],-1) for y in range(h)])[:,w:2*w]
        rw=np.clip(q/.6,0,1); rc=m3/np.maximum(q,1e-6)[...,None]; c=c*a[...,None]+rc*((1-a)*rw)[...,None]; aa=a+(1-a)*rw; c=c/np.maximum(aa,1e-6)[...,None]; a=aa
    c,_=pull(c*a[...,None],a)
    if n in OWN: c=OWN[n](pos,g,*np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h))
    if n=='gold': q,p=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h); c=take('F',36+5.6*(1-np.cos(2*np.pi*p))/2,22+140*q); av=np.median(c,1,keepdims=True); c=av+np.clip(c-av,-.10,.06)*.5; w_=1-np.abs(2*np.abs(p-.06)%2-1) if False else np.abs(((p-.04+.5)%1)-.5)*2; k_=np.interp(w_,[0,.10,.26,.40,.54,1],[1.16,1.08,.88,.58,.36,.28])[...,None]; c=c/np.maximum(np.median(c,(0,1)),.01)*np.array([.97,.62,.155])*k_*np.array([1.,1.,1.])+np.array([.0,.75,1.0])*np.clip(k_-1,0,1)
    if n=='boss': q,p=np.meshgrid((np.arange(w)+.5)/w*2-1,(np.arange(h)+.5)/h*2-1); r=np.maximum(1,np.hypot(q,p)/.96); c=take('F',88+10*q/r,95-15*p/r)
    if n=='planks': q,p=np.meshgrid((np.arange(w)+.5)/w*2-1,(np.arange(h)+.5)/h); c=take('B',-84.5-12.5*q,66-44*np.abs(2*p-1)); c*=1.25
    hh,s,v=hsv(c); own=np.full((h,w),.5,np.float32); shine=np.zeros((h,w),np.float32)
    if g['shine']: shine=np.maximum(step(-np.abs(hh-41),-13,-7)*step(v,.45,.65),step(-s,-.35,-.25))*g['shine']
    if g['seat']=='seat': red=np.ones((h,w),np.float32)
    elif g['seat']=='auto':
        red=step(-np.abs(hh-2),-19,-11)*step(s,.5,.66)
        if n in('arm.red','arm.elite'): y=((np.arange(h)+.5)/h)[:,None]; red=((y>=g['hem'][0]*(.68 if n=='arm.red' else 0))&(y<g['hem'][1]))*np.ones((h,w),np.float32)
        if n=='arm': y=((np.arange(h)+.5)/h)[:,None]; red=((y>=g['hem'][0])&(y<g['hem'][1]))*np.ones((h,w),np.float32)
        if n=='skirt': red=np.maximum(red,step(-v,-.42,-.30))
        red=np.asarray(Image.fromarray((red*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255
    else: red=np.zeros((h,w),np.float32)
    if n=='vest.cross' or n=='hem.cross': red[:]=0
    if n in('club','nail','stock'): c=c*np.array([.80,.74,.68],np.float32)
    if n in ('cap','feather','shirt'): tn=1/np.percentile(c[...,0][hit],88)
    tone={'cap':0,'feather':0,'shirt':0,'crest':1/.86,'crestend':1/.95,'scarf':1/.66,'skirt':1/.68,'shield':1/.72,'arm':1/.74,'arm.red':1/.74,'arm.elite':1/.74,'vest.archer':1/.62,'saddle':1/.70,'shield.eagle':1/.72}.get(n,1) or tn*1.02; t=np.clip(c[...,0]*tone,0,1); t=np.clip(t-.16*(1-t)*t*4*.6,0,1); white=np.clip((c[...,1]-.36)*.8,0,.12)
    c=np.clip(c,0,1)**.84                                          # the game's own light deepens colours; the card's are meant as they are
    col=c*(1-red)[...,None]+(t+white)[...,None]*red[...,None]
    if n not in ('gold','boss','steel','wood','inside','planks','nose','skin','ear',*(f+'.bare' for f in FACES),'knee') and not n.startswith('band'): ao=close(g,pos-np.array([0,g['down'],g['back']],np.float32),nor,hit); fl,_=pull(ao[...,None]*hit[...,None],hit.astype(np.float32)); ao=np.clip(fl[...,0],0,1); f_=.42 if n in FACES else .80; col=col*np.stack([1-ao*f_*.88,1-ao*f_*.96,1-ao*f_],-1)*(1-red[...,None])+col*(1-ao*f_*.9)[...,None]*red[...,None]
    sheet[Y:Y+h,X:X+w,:3]=np.clip(col,0,1); sheet[Y:Y+h,X:X+w,3]=(.5+.5*shine)*(1-red); have[Y:Y+h,X:X+w]=1
# ---- the cape: the champion's cloth, plain, with a gilt hem
for kind in ('cape','cape.line','cape.laurel'):
  if JOIN or (ONLY and kind not in ONLY) or (PART and PART[0]!=0): continue
  X,Y,w,h=R[kind]; f=fine(cha); u,vv=np.meshgrid(np.linspace(0,1,w),np.linspace(0,1,h)); cx=1132.5
  def tk(x,y): return f[np.clip((GY-y)*U,0,f.shape[0]-1).astype(int),np.clip((cx+x)*U,0,f.shape[1]-1).astype(int)]
  cl=tk(-50+u*106,np.where(vv<.25,104-vv*20,99-(vv-.25)*58)); t=np.clip(cl[...,0]/.74,0,1)*(.62+.38*step(vv,.02,.30)); red=np.ones((h,w),np.float32); fold=lambda x:np.where((x%2)>1,2-(x%2),x%2)
  e=np.minimum(np.minimum(u,1-u)*165,1e9); b=(1-vv)*122; col=np.repeat(t[...,None],3,-1); al=np.zeros((h,w),np.float32)
  hem=b<8; side=(e<5.5)&~hem; g1=tk(-20+55*fold(u*3),28-b*1.0); g2=tk(-20+55*fold(vv*2.2),19+e*1.6); col=np.where(hem[...,None],np.clip(g1,0,1)**.84,np.where(side[...,None],np.clip(g2,0,1)**.84,col)); al=np.where(hem|side,.75,0)
  if kind=='cape.line':
    ln=(b>10)&(b<18); cr=take('warrior:B',-30+60*fold(u*2.5),43.5+(b-10)*.9); col=np.where(ln[...,None],np.clip(cr,0,1)**.84,np.repeat((t*(1-.25*step(-np.abs(b-14),-6,-4)))[...,None],3,-1)); al=np.where(ln,.5,0)
  if kind=='cape.laurel':
    y=148-vv*128; hw=74+np.clip(133-y,0,200)*.24; x=4+(u*2-1)*hw*.985; y=np.minimum(y,131); inner=np.abs(u*2-1)<.66; y2=np.where(inner&(y>92),92-(y-92)*.8,y); c_=take('champion:B',x,y2+(1-np.minimum(1,np.abs(x)/60))*0); hh,ss,vv_=hsv(c_); gd=step(hh,14,22)*step(vv_,.42,.6); gd=np.asarray(Image.fromarray((gd*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255
    rd=np.clip(c_[...,0]/.80,0,1)*(.70+.30*step(vv,.02,.30)); col=np.clip(c_,0,1)**.84*gd[...,None]+rd[...,None]*(1-gd)[...,None]; al=gd*.75
  sheet[Y:Y+h,X:X+w,:3]=np.clip(col,0,1); sheet[Y:Y+h,X:X+w,3]=al; have[Y:Y+h,X:X+w]=1
if PART: np.savez(D+f'part{PART[0]}.npz',sheet=(np.clip(sheet,0,1)*65535).astype(np.uint16),have=have); sys.exit()
# the gaps between: the nearest colour, so nothing foreign creeps in when seen small
for _ in range(6):
    for ax,s in ((0,1),(0,-1),(1,1),(1,-1)): q=np.roll(have,s,ax); r=np.roll(sheet,s,ax); k=(have==0)&(q>0); sheet[k]=r[k]; have[k]=1
im=Image.fromarray((np.clip(sheet,0,1)*255+.5).astype(np.uint8),'RGBA'); im.save(D+'atlas.png'); im.convert('RGB').save(D+'atlas_rgb.png'); Image.fromarray((sheet[...,3]*255).astype(np.uint8)).save(D+'atlas_a.png')
W_=HERE+'../../units/'
# The cards are painted for paper, with harder shadows and lights than anything on the map has: softened by a third.
o=np.asarray(im).copy(); c=o[...,:3].astype(np.float32)/255; o[...,:3]=np.round((c*.65+np.sqrt(c)*.72*.35)*255); o[...,3]=np.round((1+2*(o[...,3].astype(np.float32)/255))*85); Image.fromarray(o).save(W_+'roman.webp',quality=90,exact=True,method=6)
print('sheet',os.path.getsize(W_+'roman.webp')//1024,'KB')
