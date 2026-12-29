# The cards' own painting, laid on the figures' sheets (units/<people>.webp).
#
#   node tools/figures/export.cjs <work folder>
#   python tools/figures/bake.py <folder with the cards> <work folder> <people> [part k n | chart,chart]
#
# The Romans' and the Egyptians' painters are in here, those of the others in <people>.py beside it.
#
# The cards themselves are not in the repository. Every chart of the sheet is filled from the four
# views of its unit's card: what no view shows is laid by hand (OWN) or filled from what lies next
# to it, and where two parts meet a dark line is worked out from the shapes. "part k n" paints
# every n-th chart, so that several can run at once; "join n" puts them together.
import json,os,sys,numpy as np
from PIL import Image,ImageDraw,ImageFilter
D=sys.argv[2].rstrip('/\\')+'/'; C=sys.argv[1].rstrip('/\\')+'/'; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; PEOPLE=sys.argv[3]; ARGS=sys.argv[4:]
GY=490.5; U=3                                                    # the card three times as fine: soft, not blocky
J0=json.load(open(D+PEOPLE+'.json')); A=J0['atlas']; W,H=A['W'],A['H']; R=A['rects']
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
A_=sister(H_,(-4.5,4.5),3.2,.35,.88); B_=sister(H_,(-6,6),2.4,.75,.78)
# each card: how many of its pixels make one of the figure's, its ground, and the middle of its four views
CARDS={'legionary':(1.0,490.5,(259.7,543.3,834.,1132.)),'militia':(.99,477,(248,537,843,1144)),'warrior':(1.075,483,(244,535,827,1132)),'champion':(1.03,490,(243,533,821,1132)),
 'archer':(.985,485.5,(244,533,834,1144)),'crossbowman':(.945,478,(241,533,834,1144)),'elite_archer':(1.05,496,(239,538,821,1138)),'equites':(.66,462,(242.5,543,839,1143))}
FILES={'legionary':'ROM-05_legionary','militia':'ROM-02_militia','warrior':'ROM-03_warrior','champion':'ROM-04_champion','archer':'ROM-06_archer','crossbowman':'ROM-07_crossbowman','elite_archer':'ROM-08_elite_archer','engineer':'ROM-12_engineer','equites':'ROM-11_equites'}
# From here on every card in its own pixels, as output of a ruler laid on it: x from the middle of a view, y from the ground.
for n_,f_,g_,c_ in (('worker','ROM-01_worker',490,(219.5,520,844.5,1142)),('engineer','ROM-12_engineer',480,(254.5,537.5,841.5,1127.5)),('priest','ROM-13_priest',489,(234.5,518.5,811.5,1125.5)),('scout_cavalry','ROM-09_scout_cavalry',462,(238.5,541.5,840.5,1141.5)),('heavy_cavalry','ROM-10_heavy_cavalry',470,(244,537,835,1144.5)),
 ('e.worker','EGY-01_worker',490,(213,513,837,1143.5)),('e.militia','EGY-02_militia',482,(213.5,519.5,845.5,1139.5)),('e.warrior','EGY-03_warrior',487,(220.5,519,829,1135.5)),('e.champion','EGY-04_champion',491,(229.5,524.5,820,1132)),('e.crossbowman','EGY-06_crossbowman',480,(234,511.5,823,1128.5)),('e.elite_archer','EGY-07_elite_archer',500,(234,523.5,815,1123)),
 ('e.slinger','EGY-08_slinger',494,(222.5,518.5,830.5,1139)),('e.scout_cavalry','EGY-09_scout_cavalry',467,(246.5,528,823,1130.5)),('e.horse_carriage','EGY-10_horse_carriage',473,(241.5,503,829.5,1134.5)),('e.engineer','EGY-11_engineer',493,(235,517,838.5,1135)),('e.priest','EGY-12_priest',493,(231,528,828,1134))): CARDS[n_]=(1.,g_,c_); FILES[n_]=f_
# The ponies are drawn as the equites' is, so that his measures fit them all; only their heads, and the chariot's legs, stand elsewhere. How far, along and up:
for n_,to in (('scout_cavalry',dict(eq=(1,0),head=(-1,1))),('heavy_cavalry',dict(eq=(-3,0),head=(-17,-3))),('e.scout_cavalry',dict(eq=(-2,0),head=(-11,7))),('e.horse_carriage',dict(eq=(-40,0),head=(-32,19),front=(-40.3,0),hind=(-68.4,0)))):
    for w_,(dx,dy) in to.items(): k_,g_,c_=CARDS[n_]; CARDS[n_+'.'+w_]=(.66,g_-4-dy,(c_[0]+(5 if 'carr' in n_ else 0),c_[1]+6.5+dx,c_[2]-6.5-dx,c_[3]+(6 if 'carr' in n_ else 0))); FILES[n_+'.'+w_]=FILES[n_]
V={'legionary:G':(fine(hop),259.7,GY,1.),'H':(H_,210.,330.,1.),'A':(A_,210.,330.,1.),'B2':(B_,210.,330.,1.),'W':(W_,210.,330.,1.)}; CUR='legionary'; _f={}
def view_(v):
    if v in V: return V[v]
    c,w=v.split(':') if ':' in v else (CUR,v)
    if c+':'+w not in V:
        f=FILES[c]
        if f not in _f: _f[f]=fine(card({'R':'Romans/','E':'Egyptians/','G':'Greeks/','P':'Persians/','V':'Vikings/','M':'Maya/','Y':'Yamato/'}[f[0]]+f))
        k,g,cx=CARDS[c]; V[c+':'+w]=(_f[f],cx['FLRB'.index(w)],g,k)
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
for n in 'FBRL' if PEOPLE=='roman' else '':                        # what hides what, seen from each side: for the pieces the legionary's own views fill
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
    return both(f,front,take('archer:B',-(14+x*32),ip(pos[...,1],[91,168],[104,160])))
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
LEGION={'legionary','warrior','champion','militia','archer','crossbowman','elite_archer','equites'}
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
H_S=J0['H']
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

# ---- the workers, engineers, priests and riders, and the Egyptians. Places on their cards are in the card's own pixels.
def cool(c): h,s,v=hsv(c); return np.maximum(step(h,150,160),step(-h,100,112))*step(s,.26,.38)*step(v,.10,.18)
def ruddy(c): h,s,v=hsv(c); return step(-np.abs(h-2),-19,-11)*step(s,.5,.66)
def patch(view,x0,x1,y0,y1): return lambda l,t:take(view,x0+(x1-x0)*fold(l/(x1-x0)),y0+(y1-y0)*fold(t/(y1-y0)))          # a clean piece of cloth or metal, laid on as often as it takes
def gilt(w,l): return take('legionary:F',37.3+3.4*(1-np.cos(2*np.pi*np.clip(w,0,1)))/2,22+140*fold(l/140))*np.array([1.06,.92,.62])*(.62+.55*np.sin(np.pi*np.clip(w,.04,.96)))[...,None]
redcloth=patch('warrior:B',-30,30,62,82); LINEN=lambda l,t:take('e.worker:B',-58+116*fold(l/116),69+6*fold(t/40)); PLEATS=patch('e.warrior:B',-70,70,50,79); CREAM=patch('priest:B',-60,40,72,108); BLUE=patch('e.militia:B',-25,45,196,205); TAN=patch('e.militia:B',-25,45,214,222); HIDE=patch('militia:B',-34,34,112,146); BROWN=patch('e.engineer:F',-48,-36,63,100); WOODY=patch('legionary:B',84,95,82,114)
def turn_(pos): a=np.arctan2(pos[...,0],pos[...,2]); return a,np.degrees(np.abs(a)),np.where(a<0,-1.,1.)
def mixof(m,a,b): return a*(1-m[...,None])+b*m[...,None]
def mop(pos,g,q,p):
    f,s,x=way(pos); X=x*58*np.sqrt(np.clip(1-p**2.2,0,1)); c=take('worker:B',s*X*.95-2,250+45*p); h,s_,v=hsv(c); return fillin(c,(v<.62)&~((h>50)&(h<170)&(s_>.22)))*.62
def headband(pos,g,q,p):
    a,f,s=turn_(pos); o=(p-.5)*23; dx=62*np.sin(np.radians(np.minimum(f,60))); fr=take('worker:F',25+s*dx,273-.0038*dx*dx+o); x=ip(f,[30,175],[-34,86]); sd=take('worker:L',x,ip(x,[-30,0,40,80,90],[277.5,270,250,226,220])+o); return mixof(step(f,36,48),fr,sd)
def headcloth(pos,g,q,p):
    a,f,s=turn_(pos); x=ip(f,[20,175],[-18,92]); c=take('e.slinger:L',x,ip(x,[-22,0,40,80,95],[299,296,289,274,266])+(p-.5)*23); return c,np.ones_like(q)
def browgilt(pos,g,q,p):
    return gilt(p,q*440)*(1-.30*step(-np.abs(np.abs(p-.5)-.30),-.06,-.01))[...,None]
def browinlay(pos,g,q,p):
    a,f,s=turn_(pos); x=-50+100*fold(a*72/100+.5); return take('e.priest:B',x,276+.0046*x*x+(p-.5)*33)
def capLinen(view,y0,y1,wd):
    def f_(pos,g,q,p):
        f,s,x=way(pos); X=x*wd*np.sqrt(np.clip(1-p**2,0,1)); c=take(view,s*X,y0+(y1-y0)*p); h,s_,v=hsv(c); bad=np.asarray(Image.fromarray((((v<.60)|(s_>.52))*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)),np.float32)>0; return fillin(c,~bad)      # what is not linen there is his hair, or the feather
    return f_
# the striped headcloths: across beside the face, down the back
def bars(k,l,dark=1.,light=None):
    i=np.floor(k); e=k-i; blue=(i%2==1); c=np.where(blue[...,None],BLUE(l,e*13.4)*dark,TAN(l,e*10.5) if light is None else light(l,e)); red=blue*1.; d=np.minimum(e,1-e); return c*(1-.42*step(-d,-.11,-.02))[...,None],red
def teals(l,e): return BLUE(l+20,e*13.4)*1.9
def nemes_(kind):
    dark={'teal':1.,'stripe':1.,'gold':.80,'blue':.78}[kind]
    def f_(pos,g,q,p):
        y=pos[...,1]; b=np.degrees(np.arctan2(pos[...,0],-pos[...,2]-4)); B=np.abs(b); side,rs=bars((y-172)/11.5+(.35 if kind=='teal' else .15),b*1.2,dark)
        if kind=='teal': c,red=side,rs; seam=-9.
        else:
            back,rb=bars(b/9.5+.5+(1 if kind!='gold' else 0),y,dark,teals if kind=='blue' else None)
            if kind=='blue': rb=np.ones_like(rb)
            m=(B<53)*1.; c=mixof(m,side,back); red=rs*(1-m)+rb*m; seam=53.
        c=c*(1-.55*step(-np.abs(B-seam),-2.6,-.4))[...,None]; low=step(p,.905,.925); c=mixof(low,c,gilt((p-.92)/.08,b*1.3)); return c*(1-.5*step(-np.abs(p-.912),-.012,-.002))[...,None],red*(1-low)
    return f_
def crown_(kind):
    def f_(pos,g,q,p):
        dark={'teal':1.,'stripe':1.,'gold':.80,'blue':.78}[kind]; c,red=bars((pos[...,1]-.3*pos[...,2])/12.5 if kind=='teal' else pos[...,0]/12.5+1.5,pos[...,2]+p*30,dark,teals if kind=='blue' else None); return c*(.80+.28*step(pos[...,1],240,285))[...,None],np.ones_like(red) if kind=='blue' else red
    return f_
def veil(pos,g,q,p):
    b=np.degrees(np.arctan2(pos[...,0],-pos[...,2]-4)); B=np.abs(b); y=pos[...,1]; back=take('e.priest:B',b*.92,ip(y,[166,232],[181,256])); side=take('e.priest:L',ip(B,[60,118],[44,-12]),ip(y,[178,238],[207,268])); return mixof(step(B,62,80),back,side)
def hood(pos,g,q,p):
    x,y,z=pos[...,0],pos[...,1],pos[...,2]; h0,h1=g['hem']; b=np.arctan2(x,-(z+22)); Y=ip(y,[150,285],[199,302]); c=take('priest:B',(-52+104*fold(b*66/104+.5))*ip(Y,[262,302],[1,.42]),Y)
    l=np.arctan2(x,y-219)*68; t=(p-h0)/(h1-h0); band=((t>0)&(t<1)); r=redcloth(l,t*20); c=np.where(band[...,None],r*(1-.35*step(np.abs(t-.5),.36,.5))[...,None],c); c=np.where((t<=0)[...,None],CREAM(l,p*40)*.62,c); return c*(1-.35*step(-t,-1.35,-1.)*(t>1))[...,None],band*1.
# collars of coloured stones between gilt rims
def stones(k,t,l):
    e=k-np.floor(k); i=np.floor(k)%3; gold=e>.66; d=np.minimum(np.minimum(e,np.abs(e-.66)),1-e); c=BLUE(l,e*13)*np.choose(i.astype(int),[1.25,.95,1.55])[...,None]; c=np.where(gold[...,None],gilt((e-.66)/.34,t*30+l),c); return c*(1-.5*step(-d,-.055,-.01))[...,None],(~gold)*1.
def collar_(rows,n):
    def f_(pos,g,q,p):
        a=q*2*np.pi; l=a*70; c=gilt(p*9%1,l); red=np.zeros_like(p)
        for i,(t0,t1) in enumerate(rows):
            t=(p-t0)/(t1-t0); s,r=stones(q*n+i*.33,t,l); m=(t>0)&(t<1); s=s*(1-.45*step(np.abs(t-.5),.38,.5))[...,None]; c=np.where(m[...,None],s,c); red=np.where(m,r,red)
            for e in(t0,t1): c=c*(1-.45*step(-np.abs(p-e),-.022,-.004))[...,None]
        return c*(1-.35*step(-p,-.10,0))[...,None],red
    return f_
# ---- trunks and hems
def wrapof(card_,cx,wf,wb,yf,yb,fig=(91,168)):
    def f_(pos,g,q,p): f,s,x=way(pos); y=pos[...,1]; return both(f,take(card_+':F',cx+s*x*wf,ip(y,fig,yf)),take(card_+':B',-s*x*wb,ip(y,fig,yb)))
    return f_
def shirt(pos,g,q,p):                                            # the opening at his throat is linen here, not wood: between a short trunk and a big head wood looks like a beard
    c=wrapof('worker',25,44,52,(118,166),(115,163))(pos,g,q,p); h,s,v=hsv(c); m=step(-np.abs(h-31),-13,-8)*step(s,.44,.54)*(pos[...,2]>0)*step(pos[...,1],108,114); x,y=np.abs(pos[...,0]),pos[...,1]; m=(m>0)|((h>25)&(s<.5)&(v>.55)); m=np.asarray(Image.fromarray((m*255*(pos[...,2]>0)*(x<46)).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.2)),np.float32)/255
    l=np.arctan2(pos[...,0],pos[...,2])*62; v_=(y-128)*.62-x; c=mixof(m,c,redcloth(l,y)); return mixof(step(v_,-.8,.8)*(pos[...,2]>0),c,LINEN(l,y)*.96)*(1-.45*step(-np.abs(v_),-3.4,-.6)*(pos[...,2]>0)*(y>126))[...,None]
def linen(pos,g,q,p): return LINEN(np.arctan2(pos[...,0],pos[...,2])*62,pos[...,1]),np.zeros_like(p)
# On a card the chin and the beard lie on the chest, and the figure has both of its own: what of them got into
# the chest's painting is a second chin under the first (asp67, 29 December 2026: "two heads / beards"). Cloth there.
def throat(c,pos,cloth,chin,beard):                              # chin, beard: down to where they come in the painting
    h,s,v=hsv(c); y=pos[...,1]; f,_,_=way(pos); wood=(np.abs(h-29)<14)&(s>.48)&(v>.42)&(y>chin); hair=(s<.42)&(v<.62)&((h<70)|(v<.25))&(f<20)&(y>beard)
    m=np.asarray(Image.fromarray(((wood|hair)*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(2)),np.float32)/255
    return mixof(m,c,cloth)
def vestS(pos,g,q,p):                                            # leather up to the neck
    c=wrapof('e.militia',22,42,48,(113,163),(112,152))(pos,g,q,p); f,s,_=way(pos); y=pos[...,1]; l=np.arctan2(pos[...,0],pos[...,2])*62; plain=HIDE(l,y); plain=plain*(np.median(c[(y>100)&(y<116)],0)/np.median(plain[(y>100)&(y<116)],0))
    return throat(mixof(step(y,VS[0],VS[1]),c,plain),pos,plain,999,VS[2])*(1-.45*step(-np.abs(f*1.08),-1.6,-.5)*(y>VS[0]))[...,None]
VS=(127,133,116)
def tunicS(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); c=wrapof('e.slinger',18,50,52,(130,194),(130,190))(pos,g,q,p); return throat(c,pos,LINEN(np.arctan2(x,pos[...,2])*62+16,y),146,128)
def hemof(card_,x0,x1,y0,y1,fig=(43.5,80)):
    def f_(pos,g,q,p): l=np.arctan2(pos[...,0],pos[...,2])*70; w=x1-x0; return take(card_+':B',x0+w*fold(l/w+.5),ip(pos[...,1],fig,(y0,y1)))
    return f_
def hemlinen(pos,g,q,p):
    l=np.arctan2(pos[...,0],pos[...,2])*70; c=take('e.engineer:B',18+56*fold(l/56),ip(pos[...,1],[43.5,80],[35,74])); return c,np.zeros_like(p)
def hemkilt(pos,g,q,p):
    l=np.arctan2(pos[...,0],pos[...,2])*70; return PLEATS(l,pos[...,1]-46)*1.02,np.zeros_like(p)
def hemscout(pos,g,q,p):
    y=pos[...,1]; l=np.arctan2(pos[...,0],pos[...,2])*70; c=LINEN(l,y)*1.05; r=np.maximum((np.abs(y-49.5)<1.9),(np.abs(y-55.5)<1.3)); return np.where(r[...,None],redcloth(l,y)*1.1,c),r*1.
def apron(pos,g,q,p):
    f,s,x=way(pos); y=pos[...,1]; fr=take('engineer:F',4+s*x*44,ip(y,[86,160],[82,143])); m=step(f,58,66); return mixof(m,fr,HIDE(f*s*1.1,y)*.95),np.zeros_like(p)
def hemapron(pos,g,q,p):
    f,s,x=way(pos); y=pos[...,1]; l=s*f*1.22; r=redcloth(l,y)*(1-.3*step(-y,-50,-44))[...,None]; st=np.abs(y-51)<2.6; r=np.where(st[...,None],CREAM(l,y)*1.02,r); lea=BROWN(l,y*1.0)*1.05; lea=lea*(1-.40*step(-np.abs(f-56),-2.5,-.5)-.25*step(-y,-47,-44.5))[...,None]; m=(f<57)*1.
    return mixof(m,r,lea),(1-m)*(~st)
def aprone(pos,g,q,p):
    f,s,x=way(pos); y=pos[...,1]; c=take('e.militia:F',22+s*(8+x*32),ip(y,[91,150],[113,150])); c=mixof(step(f,86,94),c,take('e.militia:B',-s*(6+x*42),ip(y,[91,150],[112,150]))); return c*1.05,np.zeros_like(p)
def gscale(pos,g,q,p):
    a=np.arctan2(pos[...,0],pos[...,2]); s=scale(a*62.0,pos[...,1]+3,16.2,12.)[...,0]/.735; return np.stack([.97*s+.02,.60*s**1.15,.14*s**1.5],-1),np.zeros_like(p)
def robeT(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); yc=24+(y-21)*1.03; fr=take('priest:F',17+np.where(x>0,x*.74,x),np.maximum(yc,30.5))
    h_,s_,v_=hsv(fr); bad=(step(-np.abs(h_-27),-7,-4)*step(s_,.50,.58)*step(v_,.55,.62)*(yc>62)*(yc<148)); fr=np.where((bad>.5)[...,None],CREAM(x,y)*.92,fr)
    return mixof(step(f,40,52),fr,take('priest:B',20-np.abs(-x*1.02-20),np.maximum(yc+2,33)))
def robeL(pos,g,q,p):
    l=np.arctan2(pos[...,0],pos[...,2])*70; return take('e.priest:B',-41+82*fold(l/82+.5),ip(pos[...,1],[21,48,60,120,170],[29,60,66,118,134]))
def quilt(pos,g,q,p):
    a=np.arctan2(pos[...,0],pos[...,2]); l=a*60; return take('e.crossbowman:B',-6+61*fold(l/61+.2),ip(pos[...,1],[91,168],[118,172])),np.zeros_like(p)
def furcollar(pos,g,q,p):
    f,s,x=way(pos); return take('heavy_cavalry:B',s*x*43,ip(np.clip((p-.06)/.80,0,1),[0,.2,1],[197,190,164]))*1.03,np.zeros_like(p)
def rolls(pos,g,q,p):
    f,s,x=way(pos); return take('priest:B',s*x*66,ip(np.clip((p-.06)/.84,0,1),[0,1],[206,150]))*1.02
def mantle(pos,g,q,p):
    f,s,x=way(pos); X=s*x*82; lo=121+.0052*X*X; t=np.clip((p-.06)/.86,0,1); return take('e.warrior:B',X,184+(lo-184)*t)*1.02
# ---- arms
def cab(pos,g,q,p):                                            # the sun of its back, once behind and once on either side
    y=pos[...,1]/H_S; l=(q-.5)*520; c=patch('e.horse_carriage:B',-40,-27,74,82.5)(l*.66,y*.66)
    for m_ in(-131,0,131): dx=(l-m_)*.66; c=mixof(step(-np.abs(dx),-41,-39.5),c,take('e.horse_carriage:B',dx,ip(y,[99,212],[74,128.5])))
    return c
def domegilt(pos,g,q,p): f,s,x=way(pos); return take('e.horse_carriage:B',s*x*24*np.sqrt(np.clip(1-p**2,0,1)),244.5+13*p)
def bareskin(pos,g,q,p): a=2*np.pi*q; y=81+26*fold(p*2.05+.98); lo=ip(y,[79,85,95,105,118],[74,69,66,66,70]); hi=ip(y,[79,85,95,105,118],[88,93,96,95,88]); return tanned(take('legionary:B',(lo+hi)/2+(hi-lo)/2*np.sin(a),y))
def sleeve2(kind):
    def f_(pos,g,q,p):
        w0,w1=g['hem']; l=q*165; wood=bareskin(pos,g,q,p); red=np.zeros_like(p); cloth=LINEN(l,p*90)*(1-.10*np.sin(q*2*np.pi*2)**2)[...,None]; ln=lambda x,w:(1-.45*step(-np.abs(p-x),-w,-w*.2))[...,None]
        def bandat(c,red,a,b,mid='gem'):
            t=(p-a)/(b-a); m=(t>0)&(t<1); g_=gilt(np.where(t<.3,t/.3,np.where(t>.7,(t-.7)/.3,.5)),l); core=(t>.28)&(t<.72)
            if mid=='gem': s_,r_=stones(q*13,t,l)
            elif mid=='seat': s_,r_=BLUE(l,t*13)*1.2,np.ones_like(p)
            elif mid=='hide': s_,r_=HIDE(l,t*20)*.9,np.zeros_like(p)
            else: s_,r_=g_,np.zeros_like(p)
            u=np.where(core[...,None],s_,g_); u=u*(1-.4*step(-np.abs(t-.28),-.05,-.01)*(mid!='gold')-.4*step(-np.abs(t-.72),-.05,-.01)*(mid!='gold'))[...,None]
            c=np.where(m[...,None],u,c)*ln(a,.022)*(1-.35*step(-(p-b),-.10,0)*(p>=b))[...,None]; return c,np.where(m&core,r_,red)
        if kind in('linen','cuff','gilt','scout','nile'):
            c=np.where((p<w1)[...,None],cloth,wood*(1-.45*step(-p,-w1-.06,-w1))[...,None]); c=np.where(((p>w0-.075)&(p<w1))[...,None],cloth*1.05*ln(w0-.075,.018),c)
            if kind=='nile': c,red=bandat(c,red,w1-.02,w1+.22,'hide')
            if kind=='cuff': c,red=bandat(c,red,w0-.10,w1+.03)
            if kind=='gilt': c,red=bandat(c,red,w0-.11,w1+.12)
            if kind=='scout':
                for x_ in(w0-.13,w0-.055): m=np.abs(p-x_)<.017; c=np.where(m[...,None],redcloth(l,p*90)*1.1,c); red=np.where(m,1.,red)
        elif kind=='band': c,red=bandat(wood,red,.30,.56,'hide')
        elif kind=='bare': c,red=bandat(wood,red,.24,.40,'seat'); c,red=bandat(c,red,w1+.02,w1+.12,'gold')
        else:                                                      # the wide sleeves of the priests: w0 where the border begins, w1 where the hand comes out
            t=(p-w0)/(w1-w0); fo=.90+.13*np.sin(q*2*np.pi*7+p*9); c=(LINEN if kind=='robe' else CREAM)(l,p*110)*fo[...,None]
            if kind=='robe': c,red=bandat(c,red,w0+.02,w1-.055)
            else: m=(p>w0+.10)&(p<w1-.05); c=np.where(m[...,None],redcloth(l,p*90)*(.80+.25*np.sin(q*2*np.pi*6)[...,None]**2),c); red=np.where(m,1.,red); m2=(p>w1-.09)&(p<w1-.045); c=np.where(m2[...,None],gilt((p-w1+.09)/.045,l),c)*ln(w0+.10,.02); red=np.where(m2,0.,red)
            c=np.where((p>w1-.045)[...,None],c*.40,c); red=np.where(p>w1-.045,red*0,red); c=np.where((p>w1)[...,None],wood*(1-.55*step(-p,-w1-.09,-w1))[...,None],c)
        return c,red
    return f_
def lowered(y,by): return y+by*step(-y,-204,-197)                 # where to look on the card for a mouth that sits lower
def mouthlow(view,by=8): return lambda pos,g,q,p:take(view,pos[...,0]/J0['paint'],lowered(206+(pos[...,1]-206)/J0['paint'],by))        # under a moustache
def faceof(view,lo,by=0,hi=999): # an old man's: the same face, its brows gone white
    def f_(pos,g,q,p):
        x,y=pos[...,0]/J0['paint'],206+(pos[...,1]-206)/J0['paint']; c=take(view,x,lowered(y,by)); v=c.max(-1); r=np.abs(x); lo_,hi_=(lo,hi) if view!='W' else (np.clip(221.5+.27*(r-6),221.5,230),np.clip(236+.33*(r-6),236,246)); m=step(-v,-.56,-.40)*step(y,lo_,lo_+2.5)*step(-y,-hi_,2.5-hi_)*step(-np.abs(x),-45,-42); m=np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)),np.float32)/255; return mixof(m,c,np.stack([.88*np.ones_like(v),.87*np.ones_like(v),.87*np.ones_like(v)],-1)*(.78+.55*np.clip(v,0,.45))[...,None])
    return f_
# ---- ponies in other coats
def coatof(card_,spot,calm):      # calm: how much of the coat's grain is smoothed away
    def f_(pos,g,q,p):
        x,y,z=-pos[...,2]/H_S,pos[...,1]/H_S,pos[...,2]/H_S; x0,x1,y0,y1=spot; c=take(card_,x0+(x1-x0)*fold(x/(x1-x0)),y0+(y1-y0)*fold(y/(y1-y0))); m=np.median(c,(0,1)); c=c*(1-calm)+m*calm; tr=g['name']=='trunk'
        return c*(1-.30*step(-y,-92,-70)*tr+.05*step(y,130,165)*tr)[...,None]
    return f_
def hoofsof(card_,front,rows,high,zc):
    base=hoofs(zc,rows,high)
    def f_(pos,g,q,p):
        y=ip(pos[...,1]/H_S,rows,high); a=(q*2-1)*np.pi; hz=ip(y,[0,18,20,24,36,45,60,80,100],[20,18,19,18,16,14.5,15,17,19]); hw=ip(y,[0,18,20,24,36,45,60,80,100],[18,16,17,16,14.5,13.5,14,15,15]); y=np.clip(y,1.5,68 if card_ in('heavy_cavalry','e.scout_cavalry') else 84)      # above that hangs their saddlecloth's fringe
        side=take(card_+front+':L',-zc-np.cos(a)*hz,y); e=card_+('.eq' if front!='.front' and front!='.hind' else front); f=take(e+':F',29+np.sin(a)*hw,np.clip(y,1.5,70)); r=take(e+':B',30-np.sin(a)*hw,np.clip(y,1.5,70)); m=step(np.abs(np.cos(a)),.45,.80)[...,None]
        return side*(1-m)+np.where((np.cos(a)>0)[...,None],f,r)*m
    return f_
def hairsof(card_,light,k=1.):
    def f_(pos,g,q,p):
        x,y=-pos[...,2]/H_S,pos[...,1]/H_S; c=take(card_+('.head' if g['name']=='mane' else '.eq')+':L',x,y); h,s,v=hsv(c); ok=(v>.60)&(s<.47) if light else (v<.42); return fillin(c,ok)*(np.array([1.06,.98,.82]) if light else 1.)
    return f_
def saddleof(card_,xs,yf,yt):
    def f_(pos,g,q,p):
        x,y=-pos[...,2]/H_S,pos[...,1]/H_S; x=np.where(x<8.5,17-x,x); X=ip(x,[8.5,67],xs); Y=np.where(y<112,ip(y,[94,112],yf),ip(y,[112,171],yt)); return take(card_+':L',X,Y)
    return f_
def strapof(card_,a,b,h):
    d=np.array(b,np.float32)-np.array(a,np.float32); n=np.array([-d[1],d[0]])/np.hypot(*d)
    return lambda pos,g,q,p:take(card_+':L',a[0]+d[0]*q-n[0]*(p-.5)*2*h,a[1]+d[1]*q-n[1]*(p-.5)*2*h)
def lames(pos,g,q,p):
    V=g['hem']; c=steel(q*110,p*100)*1.02; e=np.minimum(np.abs(q-.045),99); l=q*110
    for i in(1,3,5,7): t=(p-V[i]+.075)/.07; m=(t>0)&(t<1); c=np.where(m[...,None],gilt(t,l),c)*(1-.45*step(-np.abs(t),-.35,-.05))[...,None]
    m=q<.085; c=np.where(m[...,None],gilt(q/.085,p*100),c)*(1-.45*step(-np.abs(q-.09),-.012,-.002))[...,None]
    for i in(1,3,5,7):
        for x_ in(.32,.60,.86): d=np.hypot((q-x_)*150,(p-V[i]+.15)*104); c=np.where((d<4.2)[...,None],take('legionary:F',88+9.5*np.clip((q-x_)*150/4.2,-1,1),95-14*np.clip((p-V[i]+.15)*104/4.2,-1,1)),c)
    return c
def chamfron(pos,g,q,p):                                          # out to its gilt rim and no farther: behind it is the eye of the horse on the card
    y=ip(p,[0,.25,.352,.42,.5,1],[163.6,152,146,142.3,139,117.5]); return take('heavy_cavalry:F',q*ip(y,[117,122,128,134,138,141,143.5,146,150,155,160,163.6],[8.9,9.2,9.9,10.6,11.4,13.4,19,22.6,20.4,15.6,8.2,3.2]),y)
def breastplate(pos,g,q,p):
    x=ip(q,[0,1],[-76,-33]); return take('heavy_cavalry:L',x,ip(q,[0,1],[94,126])*(1-p)+ip(q,[0,.6,1],[51,74,98])*p)
# ---- the tools of the earlier ages, which no card shows
def mottle(q,p,kx,ky,seed):                                       # soft spots that go on round the seam
    r=np.random.default_rng(seed).random((ky+1,kx)); x=(q%1)*kx; y=np.clip(p,0,1)*ky; i=x.astype(int)%kx; j=np.minimum(y.astype(int),ky-1); u=x-np.floor(x); v=y-j; u=u*u*(3-2*u); v=v*v*(3-2*v); k=(i+1)%kx
    return (r[j,i]*(1-u)+r[j,k]*u)*(1-v)+(r[j+1,i]*(1-u)+r[j+1,k]*u)*v
def rock(pos,g,q,p):
    v=.60+.20*mottle(q,p,7,5,3)+.12*mottle(q,p,19,13,4)+.07*mottle(q,p,47,31,5); pit=step(-mottle(q,p,27,18,6),-.17,-.08)
    return (v*(1-.34*pit)*(.80+.24*np.sin(np.pi*np.clip(p,0,1))))[...,None]*np.array([.94,.90,.83])
def flakes(nx,ny,seed,edge):                                      # knapped: hollow after hollow, light along their rims, and lighter to the edge
    def f_(pos,g,q,p):
        r=np.random.default_rng(seed); P=np.stack([(np.arange(nx*ny)%nx+r.random(nx*ny))/nx,(np.arange(nx*ny)//nx+r.random(nx*ny))/ny],-1); w=r.random(nx*ny); dx=np.abs(q[...,None]-P[:,0]); dx=np.minimum(dx,1-dx)*nx; dy=(p[...,None]-P[:,1])*ny; d=np.sqrt(dx*dx+dy*dy); o=np.argsort(d,-1)[...,:2]; d1=np.take_along_axis(d,o[...,:1],-1)[...,0]; d2=np.take_along_axis(d,o[...,1:],-1)[...,0]
        v=.23+.13*w[o[...,0]]+.10*d1+.26*step(-(d2-d1),-.16,-.02)+(.26*step(p,.72,1.) if edge else .16*step(p,.55,1.)); return v[...,None]*np.array([.98,1.0,1.06])
    return f_
def lash(pos,g,q,p): return np.array([.50,.31,.17])*(.62+.55*np.sin(np.pi*p)*(.75+.25*np.sin(q*70+p*5)))[...,None]
def cudgel(pos,g,q,p):
    v=.80+.22*mottle(q,p,17,3,8)+.16*mottle(q,p,43,6,9); knot=np.zeros_like(p)
    for a,b in((.12,.62),(.47,.80),(.80,.55),(.30,.34)): d=np.hypot((q-a)*4.2,(p-b)*7.2); knot=np.maximum(knot,step(-d,-.30,-.16)*(.55+.45*np.cos(d*52)))
    return np.array([.53,.36,.21])*(v*(1-.42*knot))[...,None]
def wax(pos,g,q,p): return np.array([.95,.90,.76])*(.86+.16*p+.05*mottle(q,p,9,4,21))[...,None]
def straw(pos,g,q,p):                                             # stalks up to the hand's height, ears above it
    a=.72+.30*mottle(q,p,46,3,31)+.16*mottle(q,p,97,4,32); e=step(p,.50,.60); r=.62+.46*np.abs(np.sin(q*2*np.pi*9+3.1*np.floor(p*17)))*(.55+.45*np.abs(np.sin(p*17*np.pi))); v=a*(1-e)+r*e; band=step(-np.abs(p-.40),-.045,-.03)
    return np.minimum(np.stack([1.12*v,(.88-.07*e)*v,(.42-.10*e)*v],-1)*(1-.35*band)[...,None],1)
def greyhair(pos,g,q,p): return np.array([.66,.645,.63])*(.74+.34*np.abs(np.sin(q*2*np.pi*11+1.9*np.sin(p*9)))*(.6+.4*mottle(q,p,14,3,41))+.12*mottle(q,p,60,3,42))[...,None]
def sole(pos,g,q,p): return np.array([.30,.19,.125])*(.78+.26*mottle(q,p,17,3,51)+.14*mottle(q,p,70,3,52))[...,None]*(1-.45*step(-np.abs(p-.17),-.05,-.02))[...,None]
def bronze(pos,g,q,p): return np.array([1.0,.68,.30])*(.62+.34*np.abs(np.sin(q*2*np.pi+.5))+.10*mottle(q,p,11,4,61)-.10*step(-np.abs(p-.5),-.5,-.44))[...,None]
# ---- the clothes of the earlier ages: hides, coarse cloth, rope (asp67, 29 December 2026)
def fur(q,p,rows,seed):                                           # tuft over tuft, lighter where one begins, strands down each
    s=.5*mottle(q,p,120,9*rows//2,seed)+.3*mottle(q,p,61,5*rows//2,seed+1); k=p*rows+.55*mottle(q,p,26,3*rows,seed+2); i=np.floor(k); e=k-i; t=np.abs(((q*24+.5*(i%2))%1)-.5)*2; return (.60+.42*s+.17*(1-e)-.24*step(e+.35*t,.80,1.12)+.10*mottle(q,p,9,4,seed+3))*1.06
def hidebrown(v,k=1.): return np.array([.56,.385,.25])*(v*k)[...,None]
def seams(a,y,at):                                                # hides sewn together: a dark line, and light stitches across it
    d=np.full(a.shape,9.); 
    for a0,w in at: d=np.minimum(d,np.abs(((a-a0+180)%360)-180-w*np.sin(y*.11))*1.08)
    return 1-.50*step(-d,-2.2,-.6),step(-d,-4.6,-3.4)*(np.abs((y/7.5)%1-.5)<.17)
def pelt(pos,g,q,p):
    a=np.degrees(np.arctan2(pos[...,0],pos[...,2])); y=pos[...,1]; v=fur(q,p,6,71); d,st=seams(a,y,((66,3.),(-58,4.),(152,3.),(-150,2.))); c=np.array([.72,.30,.26])*(v*d)[...,None]; return c*(1-st)[...,None]+np.array([.86,.76,.58])*st[...,None],1.-st
def collarfur(pos,g,q,p): return np.array([.70,.52,.35])*fur(q,p,4,61)[...,None],np.zeros_like(p)
def hemfur(pos,g,q,p): v=fur(q,p,3,81); return hidebrown(v,.96),np.zeros_like(p)
def armfur(pos,g,q,p):
    w0,w1=g['hem']; wood=bareskin(pos,g,q,p); e=w0-.02+.05*np.abs(((q*11)%1)-.5)*2; m=step(-(p-e),-.012,.012); c=mixof(m,wood*(1-.45*step(-(p-e),-.11,0))[...,None],hidebrown(fur(q,p*1.4,4,91)))
    b=step(-np.abs(p-w1-.075),-.034,-.028); return mixof(b,c,twist(q*150,(p-w1-.041)/.068,.62)),np.zeros_like(p)
def twist(l,t,k=.72):                                             # a rope: strands wound round each other
    s=np.abs(np.sin(np.pi*(l/7.4+t*1.15))); return np.array([.80,.655,.43])*((.52+.56*s**.7)*(.55+.62*np.sin(np.pi*np.clip(t,.02,.98)))*k/.72)[...,None]
def rope(pos,g,q,p): t=(p*2)%1; return twist(q*400+(p>.5)*3.1,t)*(1-.5*step(-np.abs(p-.5),-.05,-.01))[...,None]
def cord(pos,g,q,p): return twist(q*145,p,.80)
def cloth_(l,y,seed,q,p): return (.80+.10*np.sin(l*1.6)*np.sin(y*1.6)+.07*np.sin(y*1.6+1.4*np.sin(l*.21))+.13*(mottle(q,p,13,40,seed)-.5)+.07*(mottle(q,p,50,6,seed+1)-.5))      # coarse: one sees the threads, and that they are uneven
OAT=np.array([.86,.755,.58])
def weave(pos,g,q,p):
    l=np.arctan2(pos[...,0],pos[...,2])*62; y=pos[...,1]; v=cloth_(l,y,101,q,p)*(1+.06*np.sin(l*.55)); c=np.array([.74,.28,.24])*v[...,None]; neck=step(y,157.5,158.5); front=(pos[...,2]>0)*(y>128); slit=np.abs(l)*front+99*(1-front); c=c*(1-.5*step(-slit,-2.4,-.6))[...,None]
    lace=front*(np.abs(np.abs(l)-((y/6.5)%1)*6)<1.1); m=np.maximum(neck,lace*1.); return mixof(m,c,OAT*(v*1.04)[...,None])*(1-.35*step(-np.abs(y-157),-2.2,-.5))[...,None],1-m
def hemweave(pos,g,q,p):
    l=np.arctan2(pos[...,0],pos[...,2])*70; y=pos[...,1]; v=cloth_(l,y,111,q,p)*(1+.07*np.sin(l*.5)); r=(np.abs(y-54)<3.1)*1.; return mixof(r,OAT*v[...,None],np.array([.74,.28,.24])*v[...,None])*(1-.28*step(-np.abs(np.abs(y-54)-3.1),-1.4,-.3))[...,None],r
def armweave(pos,g,q,p):
    w0,w1=g['hem']; l=q*165; v=cloth_(l,p*90,121,q,p); wood=bareskin(pos,g,q,p); s=np.abs(p-w1+.075)<.028; c=np.where(s[...,None],np.array([.74,.28,.24])*v[...,None],OAT*v[...,None])*(1-.4*step(p,w1-.03,w1))[...,None]; return np.where((p<w1)[...,None],c,wood*(1-.45*step(-p,-w1-.06,-w1))[...,None]),s*1.
def banddyed(pos,g,q,p): v=cloth_(q*430,p*34,131,q,p); return np.array([.74,.28,.24])*(v*(.62+.42*np.sin(np.pi*np.clip(p,.06,.94)))*(.86+.18*np.sin(2*np.pi*(q*17+p*.55))))[...,None],np.ones_like(p)
def clay(pos,g,q,p): return np.array([.66,.40,.265])*(.70+.26*mottle(q,p,11,5,141)+.10*mottle(q,p,40,20,142)+.10*np.sin(p*46))[...,None]
OWN2={'pelt':pelt,'scarf.pelt':collarfur,'hem.fur':hemfur,'arm.fur':armfur,'girdle':rope,'cord':cord,'weave':weave,'hem.weave':hemweave,'arm.weave':armweave,'band.dyed':banddyed,'clay':clay,
 'bronze':bronze,'sole':sole,'greyhair':greyhair,'wax':wax,'straw':straw,'rock':rock,'flint':flakes(16,5,11,True),'flintpoint':flakes(8,6,12,False),'lash':lash,'club.plain':cudgel,
 'cab':cab,'dome.gilt':domegilt,'mop':mop,'headband':headband,'headcloth':headcloth,'brow.gilt':browgilt,'brow.inlay':browinlay,'cap.linen':capLinen('e.worker:B',258,306,50),'cap.plain':capLinen('e.worker:B',258,306,50),      # the same cap without the shadow of the gilt disc
 'veil.top':capLinen('e.priest:B',303,331,50),**{'nemes.'+k:nemes_(k) for k in('teal','blue','gold','stripe')},**{'crown.'+k:crown_(k) for k in('teal','blue','gold','stripe')},'veil':veil,'hood':hood,
 'collar':collar_([(.17,.84)],40),'collar.broad':collar_([(.12,.42),(.53,.88)],44),'vest.worker':shirt,'hem.worker':hemof('worker',-70,30,44,88),'tunic':linen,'tunic.scout':linen,'hem.tri':hemof('e.worker',-50,72,40,78),'hem.scout':hemscout,'hem.linen':hemlinen,'hem.kilt':hemkilt,
 'vest.stud':vestS,'hem.stud':hemof('e.militia',-66,70,43,86),'scale.gold':gscale,'tunic.sash':tunicS,'hem.slinger':hemof('e.slinger',-16,58,41,74),'vest.quilt':quilt,'hem.quilt':hemof('e.crossbowman',-68,66,42,92),'apron':apron,'hem.apron':hemapron,'apron.egypt':aprone,
 'robe.toga':robeT,'robe.lotus':robeL,'scarf.toga':rolls,'scarf.linen':mantle,'scarf.fur':furcollar,**{'arm.'+k:sleeve2(k) for k in('linen','nile','cuff','gilt','scout','band','bare','robe','toga')},'calm.old':faceof('H',231),'calm2.old':faceof('A',231),'calm3.old':faceof('B2',231),'fight.old':faceof('W',231),
 'saddle.scout':saddleof('scout_cavalry.eq',[12,75],[91,117],[120,172]),'saddle.heavy':saddleof('heavy_cavalry.eq',[27,88],[74,92],[94,148]),'saddle.sun':saddleof('e.scout_cavalry.eq',[17,91],[72,89],[90,180]),'strap.inlay':strapof('e.scout_cavalry',(-72,80),(-26,107),8.5),'bardneck':lames,'bardface':chamfron,'bardbreast':breastplate}
for n_,c_,spot,light in (('palomino','scout_cavalry',(76,90,112,160),True),('night','heavy_cavalry',(-82,-54,46,72),False),('sand','e.scout_cavalry',(-78,-54,50,90),True),('white','e.horse_carriage',(-85,-68,28,60),True)):
    w_=n_=='white'; OWN2.update({'trunk.'+n_:coatof(c_+('' if w_ else '.eq')+':L',spot,.5),'neck.'+n_:coatof(c_+('' if w_ else '.eq')+':L',spot,.5),'mane.'+n_:hairsof(c_,light),'tail.'+n_:hairsof(c_,light),'legF.'+n_:hoofsof(c_,'.front' if w_ else '.eq',[0,21,36,128],[0,20,35,96],70),'legB.'+n_:hoofsof(c_,'.hind' if w_ else '.eq',[0,21,35,140],[0,20,35,96],-71)})
# ---- for the later peoples, whose painters stand in <people>.py: pieces of a card laid on by what is measured there
def cards_(letter,code,**rows):                                   # their cards: number, ground, the middle of the front and of the back view
    for n,(i,g,f,b) in rows.items(): CARDS[letter+'.'+n]=(1.,g,(f,525.,832.,b)); FILES[letter+'.'+n]='%s-%02d_%s'%(code,i,n)
cards_('g','GRE',worker=(1,492,249,1134),militia=(2,480,253,1132.5),warrior=(3,484,249,1134.5),champion=(4,494,246.5,1136.5),hoplite=(5,503,254,1134),phalanx=(6,491,246,1136.5),archer=(7,486,238,1139),crossbowman=(8,485,237.5,1128.5),elite_archer=(9,500,249,1137),scout_cavalry=(10,470,248,1129.5),engineer=(11,463,248,1146),priest=(12,457,255,1132))
cards_('p','PER',worker=(1,490,244,1132.5),militia=(2,488,246,1132.5),warrior=(3,491,242,1143),champion=(4,493,243,1137),archer=(5,494,244,1136),crossbowman=(6,484,245,1139.5),elite_archer=(7,502,249,1129.5),scout_cavalry=(8,461,261,1115.5),cavalry=(9,462,266,1112.5),heavy_cavalry=(10,480,269,1110.5),engineer=(11,494,249,1131),priest=(12,497,255,1136.5))
cards_('v','VIK',worker=(1,486,255.5,1145),militia=(2,481,257,1145),warrior=(3,489,244,1127.5),champion=(4,497,244,1127.5),berserker=(5,497,267,1137.5),archer=(6,491,242,1145.5),crossbowman=(7,479,244.5,1143),elite_archer=(8,498,246.5,1138.5),axe_thrower=(9,486,243,1128.5),scout_cavalry=(10,452,239,1130),cavalry=(11,460,243,1127.5),heavy_cavalry=(12,473,240,1125.5),engineer=(13,490,242,1135.5),priest=(14,490,248,1132.5))
cards_('m','MAY',worker=(1,491,249,1131.5),militia=(2,488,247,1134),warrior=(3,492,249,1135.5),champion=(4,488,247,1138),scout=(5,497,249,1131),jaguar_warrior=(6,497,247,1137),archer=(7,491,240,1134.5),crossbowman=(8,484,234,1136),elite_archer=(9,497,247,1129),plumed_archer=(10,492,247,1137.5),engineer=(11,482,243,1140),priest=(12,497,255,1133.5))
cards_('y','YAM',worker=(1,489,239,1142),militia=(2,479,239,1141),warrior=(3,486,239,1129.5),champion=(4,489,237,1131),samurai=(5,500,257,1130.5),archer=(6,490,236,1125),crossbowman=(7,481,233,1136),elite_archer=(8,499,256,1125),scout_cavalry=(9,464,248,1137.5),cavalry=(10,463,252,1135.5),heavy_cavalry=(11,472,251,1134),engineer=(12,475,254,1128.5),priest=(13,496,241,1138.5))
SEATS=cool if PEOPLE!='roman' else ruddy; CAPES={}; CLEAR=()        # CLEAR: charts of a people that take no shadow from what lies against them
def roundboss(out,mirror=False):                                  # a boss stands out of its shield and hides one side of the ring it sits in: the ring's clean right side goes all the way round. out: how far it reaches. mirror: the right half of the shield also makes the left one
    def f_(c):
        h,w=c.shape[:2]; X,Y=np.meshgrid(((np.arange(w)+.5)/w-.5)/.49,((np.arange(h)+.5)/h-.5)/.49)
        def at_(x,y): px,py=np.clip((x*.49+.5)*w-.5,0,w-1.01),np.clip((y*.49+.5)*h-.5,0,h-1.01); i,j=px.astype(int),py.astype(int); u,v=(px-i)[...,None],(py-j)[...,None]; return (c[j,i]*(1-u)+c[j,i+1]*u)*(1-v)+(c[j+1,i]*(1-u)+c[j+1,i+1]*u)*v
        r=np.hypot(X,Y); a=np.radians(40)*np.sin(np.arctan2(Y,X)); k=step(-r,-out-.02,-out+.01)[...,None]
        return (at_(np.abs(X),Y) if mirror else c)*(1-k)+at_(r*np.cos(a),r*np.sin(a))*k,None
    return f_
SKIN=None; AFTER={}                                               # how their skin differs from the legionary's; what is done to a chart that comes straight from the card
def tanned(c):                                                    # only what is skin: neither the white of an eye nor a brow
    h,s,v=hsv(c); return c if SKIN is None else mixof(step(-np.abs(h-26),-22,-14)*step(s,.30,.46)*step(v,.26,.42),c,c*np.array(SKIN))
def offpaper(c,wide=5):                                           # where it reached past his outline: what is next to it, not the paper
    h,s,v=hsv(c); m=np.asarray(Image.fromarray((((v>.93)&(s<.10))*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.MaxFilter(wide)))>0; return fillin(c,~m) if m.any() else c
def rounds(pos,r=62): return np.arctan2(pos[...,0],pos[...,2])*r
def onfront(base,view,cx,k,fig,crd,X,Y):                          # a clean window of the card on his chest, |x|<X, between Y
    def f_(pos,g,q,p): x,y=pos[...,0],pos[...,1]; m=step(-np.abs(x),-X-1.5,-X+1.5)*step(y,Y[0]-1.5,Y[0]+1.5)*step(-y,-Y[1]-1.5,-Y[1]+1.5)*(pos[...,2]>0); return mixof(m,base(pos,g,q,p),take(view,cx+x*k,ip(y,fig,crd)))
    return f_
def strapped(base,y0=129,k=.72,half=8,paint=None):                # a strap from his right hip over the left shoulder, front and back
    def f_(pos,g,q,p): x,y=pos[...,0],pos[...,1]; d=(y-y0-k*x)/np.hypot(1,k); c=mixof(step(-np.abs(d),-half-5,-half)*.45,base(pos,g,q,p),np.zeros(3)); b=(paint or HIDE)(x*1.2,d+20)*(1.02-.5*step(np.abs(d),half-2.6,half-.6))[...,None]; return mixof(step(-np.abs(d),-half-.5,-half+.5),c,b)
    return f_
def collared(base,low,rise,half,paint):                           # a border round his neck: low in the middle, rise higher at 40 to the side
    def f_(pos,g,q,p): x,y=pos[...,0],pos[...,1]; t=.5-(y-low-rise*(np.abs(x)/40)**2.2)/(2*half); m=((t>0)&(t<1)&(pos[...,2]>0)); return np.where(m[...,None],paint(x,t),base(pos,g,q,p))
    return f_
def allround(paint): return lambda pos,g,q,p:paint(rounds(pos),pos[...,1])
def prof(xs,ys): return lambda x:np.interp(x,xs,ys)
def strip(view,x0,x1,y0,y1): return lambda l,t:take(view,x0+(x1-x0)*fold(l/(x1-x0)),y1-(y1-y0)*np.clip(t,0,1))          # a border: l along it, t from its upper edge to its lower one
def tinted(paint,to,k=1.):                                        # the same thing in another colour
    def f_(pos,g,q,p): c=paint(pos,g,q,p); v=c.mean(-1,keepdims=True); m=np.median(v); return np.array(to)*(1+(v/m-1)*k)
    return f_
def ringof(card_,F,L,side=0,up=True,front=42):                    # round the head. F: x, lower and upper edge from the front; L: middle and radius of the head from the side, x, lower and upper edge there. side: which half the front shows clean
    xf,lf,hf=F; cx,rad,xs,ls,hs=L
    def f_(pos,g,q,p):
        a,f,s=turn_(pos); t=1-p if up else p; dx=60*np.sin(np.radians(np.minimum(f,75))); u=(side if side else s)*dx; y0,y1=ip(dx,xf,lf),ip(dx,xf,hf); fr=take(card_+':F',u,y0+(y1-y0)*t)
        x=cx-rad*np.cos(np.radians(f)); y0,y1=ip(x,xs,ls),ip(x,xs,hs); return mixof(step(f,front-4,front+4),fr,take(card_+':L',x,y0+(y1-y0)*t))
    return f_
def domeof(view,cx,cy,rx,ry,side=False,lim=.93):                  # a helmet's bowl, from behind or from the side, the same all round
    def f_(pos,g,q,p):
        n=np.stack([pos[...,0],pos[...,1]-228,pos[...,2]+1],-1)/60; x=-n[...,2] if side else n[...,0]; y=np.maximum(n[...,1],-.12); r=np.maximum(np.hypot(x,y),1e-6); k=np.minimum(1,lim/r); return take(view,cx+x*k*rx,cy+y*k*ry)
    return f_
def capof(view,b0,b1,k,top,wd,side=0,brim=None,sag=1.7,x0=0):     # a soft cap: its rolled brim b0..b1 high in the middle, higher by k at the sides, and its crown
    def f_(pos,g,q,p):
        f,s,x=way(pos); s=side or s; X=x*wd; e0,e1=g['hem']; t=np.clip((p-e0*.5)/(e1-e0*.5),0,1); u=np.clip((p-e1)/(1-e1),0,1); z=(X/wd)**2; Xc=X*np.sqrt(np.clip(1-u**sag,0,1))*.97; yc=b1+k*(Xc/wd)**2*(1-u)+(top-b1)*u
        c=offpaper(take(view,x0+s*Xc,yc)); return np.where((p<e1)[...,None],brim(pos,g,q,np.clip((p-e0)/(e1-e0),0,1)) if brim else take(view,x0+s*X,b0+k*z+(b1-b0)*t),c)
    return f_
def hairof(view,wd,y0,y1,k=.86,x0=0,ok=None):
    def f_(pos,g,q,p): c=take(view,x0+np.clip(pos[...,0],-68,68)/68*wd,ip(pos[...,1],[157,238],[y0,y1])); return (fillin(c,ok(c)) if ok else c)*k
    return f_
def lock(view,x,y,r): return lambda pos,g,q,p:take(view,x+(q*2-1)*r,y-(p*2-1)*r)           # a curl, an ear: what is round on the card and round here
def mopof(view,y0,h,wd,ok,k=.86,bend=30,x0=0):
    def f_(pos,g,q,p): f,s,x=way(pos); X=x*wd*np.sqrt(np.clip(1-p**2.2,0,1)); c=offpaper(take(view,x0+s*X*.95,y0+h*p+bend*(X/wd)**2*(1-p))); return fillin(c,ok(c))*k
    return f_
def beardof(view,hw,y1,y0,bend,x0=0,k=1.,lip=()):                 # from under the lip y1 down to its tip y0, the sides higher up
    # lip: (across, down) how far the card's lower lip and cheeks reach into that cut. The hair begins below them:
    # a strip of skin on the beard's upper edge was a crooked grin from afar (asp67, 29 December 2026).
    s=np.linspace(0,1,201); w=np.exp(-.5*(np.arange(-12,13)/5)**2); from_=np.convolve(np.pad(np.interp(s,*zip(*lip)),12,'edge'),w/w.sum(),'valid') if lip else s*0
    def f_(pos,g,q,p): e=np.abs(2*q-1); t=np.interp(q,s,from_); return take(view,x0+(2*q-1)*hw,y1-(y1-y0)*(t+(1-t)*p)+bend*e**2)*k
    return f_
def isbrown(c): h,s,v=hsv(c); return (h>2)&(h<40)&(s>.32)&(v<.80)
def isdark(c): h,s,v=hsv(c); return v<.42
def iswhite(c): h,s,v=hsv(c); return (s<.42)&(v>.5)
def frontof(view,mid,half,ya,yb,fig=(91,168),side=0):             # a trunk of which one view shows one clean half: the same all round
    def f_(pos,g,q,p): f,s,x=way(pos); return take(view,mid+(side or s)*x*half,ip(pos[...,1],fig,(ya,yb)))
    return f_
def hemin(view,x0,x1,y0,y1,fig=(43.5,80),k=1.):                   # a hem from any view
    def f_(pos,g,q,p): l=np.arctan2(pos[...,0],pos[...,2])*70; w=x1-x0; return take(view,x0+w*fold(l/w+.5),ip(pos[...,1],fig,(y0,y1)))*k
    return f_
def pleats(view,mids,wide,y0,y1):                                 # sixteen strips, taken in turn from those the card shows
    def f_(pos,g,q,p): k=np.floor(q*16+.5); f=q*16-k; return take(view,np.array(mids,np.float32)[k.astype(int)%len(mids)]+f*wide,ip(pos[...,1],[46,86],[y0,y1]))
    return f_
def crestof(view,cx,cy,r0,r1,a0,a1,seat=1.,core=None):            # a crest from brow to nape, from the side
    def f_(pos,g,q,p):
        a=np.degrees(np.arctan2(-(pos[...,2]+3),pos[...,1]-229)); r=np.hypot(pos[...,2]+3,pos[...,1]-229); a=np.where(a<-120,a+360,a); t=np.clip((a+58)/180,0,1); f=np.clip((r-60)/44,.04,.93); b=np.radians(a0+(a1-a0)*t); R_=r0+(r1-r0)*f
        c=offpaper(take(view,cx+R_*np.sin(b),cy+R_*np.cos(b))); m=np.ones_like(p)*seat; x=np.abs(pos[...,0])
        if core is not None: w=step(-x,-6.5,-5.5)*step(f,.55,.75); c=mixof(w,c,core(x+pos[...,2],r)*(1-.4*step(x,4.5,6))[...,None]); m=m*(1-w)
        return c,m
    return f_
def limb(base,bands,edge=.45):                                    # an arm: what it is without, and what lies round it from p0 to p1. Each paints (l,t) and may say whose colour it is.
    def f_(pos,g,q,p):
        l=q*165; c=base(pos,g,q,p); c,m=c if isinstance(c,tuple) else (c,np.zeros_like(p))
        for p0,p1,paint,seat in bands:
            t=(p-p0)/(p1-p0); on=(t>0)&(t<1); b=paint(l,t); b=b*(1-edge*step(np.abs(t-.5),.44,.5))[...,None]; c=np.where(on[...,None],b,c*(1-.38*step(-(p-p1),-.10,0)*(p>=p1))[...,None]); m=np.where(on,SEATS(b) if seat is None else seat,m)
        return c,m
    return f_
def onpole(view,cx,k,fig,card_):                                  # what stands on a staff, front and back alike
    def f_(pos,g,q,p): return offpaper(take(view,cx+(pos[...,0]+91)*k,ip(pos[...,1],fig,card_)),7)
    return f_
def capeof(card_,ya,yb,hw0,k,cx=0,half=0,sag=0,x=None):           # the cloth of a back, ya..yb on the card, hw0 half as wide at the top. half: only that side of it is clean
    def f_(u,vv):
        y=ya-vv*(ya-yb); hw=hw0+(ya-y)*k; e=u*2-1; c=take(card_+':B',cx+(half*np.abs(e) if half else e)*hw*.985,y+sag*e*e*vv); rd=SEATS(c); rd=np.asarray(Image.fromarray((rd*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255; return c,rd
    return f_
def leaf(col):
    def f_(pos,g,q,p): e=np.abs(np.sin(q*2*np.pi)); return np.array(col)*(.62+.45*e+.10*mottle(q,p,9,5,151)-.18*step(-np.abs(np.cos(q*2*np.pi)),-.16,-.04))[...,None]
    return f_
def sleeveof(cloth,border,at=.27,wide=.225,hand=None):             # a short sleeve with a border, and the bare arm
    def f_(pos,g,q,p): w0,w1=g['hem']; l=q*165; c=cloth(l,p*90); t=(p-at)/wide; b=border(l*1.05,t); c=np.where(((t>0)&(t<1))[...,None],b,c); on=p<w1; c=np.where(on[...,None],c,(hand or bareskin)(pos,g,q,p)*(1-.45*step(-p,-w1-.06,-w1))[...,None]); return c,SEATS(c)*on
    return f_
def widesleeve(cloth,border,wide=.17):                            # a robe's: the border at its mouth
    def f_(pos,g,q,p): w0,w1=g['hem']; l=q*200; c=cloth(l,p*100)*(1-.12*np.sin(q*2*np.pi*3)**2)[...,None]; t=(p-(w1-wide-.02))/wide; c=np.where(((t>0)&(t<1))[...,None],border(l,t),c); on=p<w1; c=np.where(on[...,None],c,bareskin(pos,g,q,p)*(1-.5*step(-p,-w1-.08,-w1))[...,None]); return c,SEATS(c)*on
    return f_
def bandround(paint,total): return lambda pos,g,q,p:paint(q*total,p)                # once round a head
def capewith(cloth,base,edge=None,marks=(),gild=None,trim=5):     # a cape put together: cloth, a border along its foot (paint, height), a strip up its sides, and what is sewn on: (view, x, y, half width, half height on the card; x, y from the foot, scale; mirrored)
    def f_(u,vv):
        b=(1-vv)*122; x=(u*2-1)*(54+30*vv); c=cloth(x*1.1+300,vv*122+10*u); paint,hi=base; e=np.minimum(u,1-u)*2*(54+30*vv)
        for view,cx,cy,hx,hy,X,Y,k,mir in marks:
            dx=(x-X)/k; dy=(b-Y)/k; m=(np.abs(dx)<hx)&(np.abs(dy)<hy); w=take(view,cx+(-dx if mir else dx),cy+dy); on=(1-SEATS(w))*m*step(w.max(-1),.40,.52); c=mixof(np.asarray(Image.fromarray((on*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255,c,w)
        if edge: p_,wd=edge; t=e/wd; c=np.where((t<1)[...,None],p_(b,t),c)
        t=1-b/hi; c=np.where((t>0)[...,None],paint(x*1.25,t),c); 
        if trim: c=np.where((e<trim)[...,None],gilt(np.clip(e/trim,0,1),b),c)
        return c,SEATS(c)
    return f_
BEARDED={**{n+e:mouthlow(v) for n,v in(('calm','H'),('calm2','A'),('calm3','B2'),('fight','W')) for e in('','.bare')},**{n+'.old':faceof(v,231,8,246) for n,v in(('calm','H'),('calm2','A'),('calm3','B2'),('fight','W'))}}      # for a people of beards
if os.path.exists(HERE+PEOPLE+'.py'):
    _was=dict(globals()); exec(compile(open(HERE+PEOPLE+'.py',encoding='utf8').read(),PEOPLE+'.py','exec')); _new=[k for k,v in _was.items() if len(k)>1 and k not in('SEATS','CLEAR','SKIN','AFTER') and globals()[k] is not v]; assert not _new,('these names are taken',_new)
NEW={g['chart']:1. for u in J0['units'] for g in u['parts'] if g['chart'] not in OWN and g['chart'] not in('calm','calm2','calm3','fight','nose','inside','crestend','ear','curl','feather','wood','steel','planks','boss','gold') and u['card'] not in LEGION}
NEW.update({k:1. for k in OWN2}); OWN.update(OWN2)
# ---- where two parts meet the painter drew a dark line: every point asks what stands close above it
def cloud(g):
    P=np.asarray(g['P'],np.float32); o=[np.zeros((0,3),np.float32)]
    for t in g['I']:
        a,b,c=P[t]; n=int(np.ceil(max(np.linalg.norm(b-a),np.linalg.norm(c-a),np.linalg.norm(c-b))/2.2)); i,j=np.meshgrid(np.arange(n),np.arange(n)); k=i+j<n; u=(i[k]+.33)/n; v=(j[k]+.33)/n; o.append(a+u[:,None]*(b-a)+v[:,None]*(c-a)); 
    o=np.concatenate(o); q=np.unique((o/2.2).round().astype(int),axis=0,return_index=True)[1]; return o[q]
FACES=('calm','calm2','calm3','fight'); HEAD={'head','jaw',*FACES}; SEES={'head':HEAD,'jaw':HEAD,**{f:HEAD for f in FACES},'body':{'body','head'},'armR':{'body'},'footR':{'body'},'shield':{'shield'},'horse':{'horse','body'},'poll':{'poll','horse'},'tail':{'horse'}}
def close(g,pos,nor,hit,CL,left=None):
    L=[c for m,ch,b,c in CL if b in SEES.get(g['bone'],()) and ch!=g['chart'] and not (g['bone'] in FACES and b in FACES) and m not in('under','inside','guardin','nose','lining','hoodline','jaw','tash','chin','beard') and not m.startswith('leaf') and not (g['name']=='shield' and m=='planks')]
    o=np.zeros(hit.shape,np.float32)
    if not L: return o
    h2=hit[::2,::2] if left is None else hit[::2,::2]&(np.asarray(Image.fromarray((left>.004).astype(np.uint8)*255).filter(ImageFilter.MaxFilter(5)))[::2,::2]>0)
    if not h2.any(): return o
    P=pos[::2,::2][h2]; N=nor[::2,::2][h2]; N=N/(np.linalg.norm(N,axis=-1,keepdims=True)+1e-6); P=P+N*.3; Q=np.concatenate(L).astype(np.float32); Q=Q[((Q>P.min(0)-11)&(Q<P.max(0)+11)).all(1)]; out=np.zeros(len(P),np.float32)
    if len(Q):
        q2=(Q*Q).sum(1)
        for a in range(0,len(P),4000):
            p=P[a:a+4000].astype(np.float32); n=N[a:a+4000].astype(np.float32); d2=np.maximum((p*p).sum(1)[:,None]+q2-2*p@Q.T,.01); up=np.maximum(n@Q.T-(p*n).sum(1)[:,None],0); out[a:a+4000]=np.where(d2<121,up/np.sqrt(d2)*4.8/(d2+3),0).sum(1)
    m=np.zeros(h2.shape,np.float32); m[h2]=np.clip(out/np.pi*1.25,0,1); f,_=pull(m[...,None]*h2[...,None],h2.astype(np.float32)); m=np.asarray(Image.fromarray(f[...,0].astype(np.float32)).resize((hit.shape[1],hit.shape[0]),Image.BILINEAR)); o=np.where(hit,m,0).astype(np.float32); return o
# Several men wear the same painting, but not the same things beside it: only the shadow that all of them
# have is painted. (The militia had the shadow of the worker's broad collar on his sleeves.)
CLOUDS={}
def beside(u):
    L=[]
    for q in u['parts']:
        k=(q['name'],len(q['P']),hash(np.asarray(q['P'],np.float32).tobytes()))
        if k not in CLOUDS: CLOUDS[k]=cloud(q)
        L.append((q['name'],q['chart'],q['bone'],CLOUDS[k]))
    return L
def lay(g,h,w,T):
    P=np.asarray(g['P']); N=np.asarray(g['N']); pos=np.zeros((h,w,3),np.float32); nor=np.zeros((h,w,3),np.float32); hit=np.zeros((h,w),bool)
    for t in g['I']:
        r=tri(hit,T[t],np.concatenate([P[t],N[t]],1),-.02)
        if r is None: continue
        y,x,q=r; pos[y,x]=q[:,:3]; nor[y,x]=q[:,3:6]; hit[y,x]=True
    return pos,nor,hit
def shared(n,g,h,w):
    ao=None; been=set(); T=np.asarray(g['T'])*[w,h]
    for u in J0['units']:
        for q in u['parts']:
            if q['chart']!=n or q['copy'] or len(q['P'])!=len(g['P']) or q['I']!=g['I']: continue
            P=np.asarray(q['P'],np.float32); o=P.mean(0); near=[]
            for m in u['parts']:
                if m['bone'] not in SEES.get(q['bone'],()) or m['chart']==n: continue
                M=np.asarray(m['P'],np.float32); 
                if len(M) and (M.min(0)<P.max(0)+11).all() and (M.max(0)>P.min(0)-11).all(): near.append((m['name'],tuple((M.mean(0)-o).round(1))))
            k=(tuple((P[::7]-o).round(1).ravel()),tuple(sorted(near)))
            if k in been: continue
            been.add(k); a=close(q,*lay(q,h,w,T),beside(u),ao); ao=a if ao is None else np.minimum(ao,a)
            if not ao.any(): return ao
    return ao
sheet=np.zeros((H,W,4),np.float32); have=np.zeros((H,W),np.float32)
PART=(int(ARGS[1]),int(ARGS[2])) if ARGS[:1]==['part'] else None; JOIN=int(ARGS[1]) if ARGS[:1]==['join'] else 0; ONLY=set(ARGS[0].split(',')) if ARGS and not PART and not JOIN else None; done=set(); seen=[]
if ONLY: old=np.asarray(Image.open(D+PEOPLE+'.png'),np.float32)/255; sheet[:]=old; have[:]=1
for k in range(JOIN):
    z=np.load(D+PEOPLE+f'{k}.npz'); q=z['have']>0; sheet[q]=z['sheet'][q].astype(np.float32)/65535; have=np.maximum(have,z['have'])
for unit,g in [(u,g) for u in J0['units'] for g in u['parts'] if not JOIN]:
    n=g['chart']; CUR=unit['card'] if PEOPLE=='roman' and unit['card'] in LEGION else 'legionary'
    if g['copy'] or n in done or (ONLY and n not in ONLY): continue
    done.add(n); seen.append(n)
    if PART and len(seen)%PART[1]!=PART[0]: continue
    J=unit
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
        assert PEOPLE=='roman',n+' has no painter'
        for side,low in ((1,1.),(-1,.06)):                         # its own side first, the other one where that is hidden
            for m in 'FBRL':
                M=np.array([side,1,1]); p=pos*M; nn=nor*M; dt=nn@np.array(DIR[m],np.float32); sx,dep=AX[m](p); z,o=Z[m]; me=[k for k,q in enumerate(J['parts']) if q['chart']==n]
                off=(2 if m=='F' and g['bone'] in('head','jaw') else 0); vis=np.ones((h,w),np.float32); px=np.round(sx+150).astype(int); py=np.round(350-p[...,1]).astype(int)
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
    told=None                                                      # whose colour it is, if the painter knows better than a look at it
    if n in OWN:
        c=OWN[n](pos,g,*np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h))
        if isinstance(c,tuple): c,told=c; told=told*np.ones((h,w),np.float32)
    if n in AFTER: c,told=AFTER[n](c)
    if n in('nose','skin','ear') or n.split('.')[0] in FACES: c=tanned(c)
    if n=='gold': q,p=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h); c=take('F',36+5.6*(1-np.cos(2*np.pi*p))/2,22+140*q); av=np.median(c,1,keepdims=True); c=av+np.clip(c-av,-.10,.06)*.5; w_=1-np.abs(2*np.abs(p-.06)%2-1) if False else np.abs(((p-.04+.5)%1)-.5)*2; k_=np.interp(w_,[0,.10,.26,.40,.54,1],[1.16,1.08,.88,.58,.36,.28])[...,None]; c=c/np.maximum(np.median(c,(0,1)),.01)*np.array([.97,.62,.155])*k_*np.array([1.,1.,1.])+np.array([.0,.75,1.0])*np.clip(k_-1,0,1)
    if n=='boss': q,p=np.meshgrid((np.arange(w)+.5)/w*2-1,(np.arange(h)+.5)/h*2-1); r=np.maximum(1,np.hypot(q,p)/.96); c=take('F',88+10*q/r,95-15*p/r)
    if n=='steel' and PEOPLE!='roman': q,p=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h); s_=np.sin((q*2-1)*np.pi/2)*9; t_=.05+.80*p; c=take('F',-88-19*t_+s_*.93,70-50*t_-s_*.36)      # the iron of the legionary's pilum, for every people's blades and points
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
    if n in NEW:                                                   # the later pieces: red on the Romans' cards, teal and blue on the Egyptians'
        if told is not None: red=told
        elif g['seat']=='auto': red=SEATS(c); red=np.asarray(Image.fromarray((red*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255
    if n=='vest.cross' or n=='hem.cross': red[:]=0
    if n in('axehead.bronze','stud.bronze'): c=np.clip((c.max(-1)[...,None]-.06)*1.16,0,1)*np.array([1.02,.60,.33],np.float32)
    if n=='stud.iron': c=np.clip((c.max(-1)[...,None]-.12)*1.12,0,1)**1.15*np.array([.86,.90,.96],np.float32)
    if n=='beard': c=c*np.array([.80,.75,.72],np.float32)
    if n in('club','nail','stock'): c=c*np.array([.80,.74,.68],np.float32)
    if n in ('cap','feather','shirt'): tn=1/np.percentile(c[...,0][hit],88)
    tone={'cap':0,'feather':0,'shirt':0,'crest':1/.86,'crestend':1/.95,'scarf':1/.66,'skirt':1/.68,'shield':1/.72,'arm':1/.74,'arm.red':1/.74,'arm.elite':1/.74,'vest.archer':1/.62,'saddle':1/.70,'shield.eagle':1/.72}.get(n,1) or tn*1.02; t=np.clip(c[...,0]*tone,0,1)
    if n in NEW and (red>.5).any(): lum=c.max(-1); t=np.clip(lum*NEW[n]/max(np.percentile(lum[(red>.5)&hit] if ((red>.5)&hit).any() else lum,86),.2),0,1)
    t=np.clip(t-.16*(1-t)*t*4*.6,0,1); white=np.clip((c[...,1]-.36)*.8,0,.12)
    c=np.clip(c,0,1)**.84                                          # the game's own light deepens colours; the card's are meant as they are
    col=c*(1-red)[...,None]+(t+white)[...,None]*red[...,None]
    if n.startswith('hem'): k=step(((np.arange(h)+.5)/h)[:,None]*np.ones((h,w),np.float32),.685,.715)[...,None]; c=c*(1-k)+np.array([.17,.115,.08],np.float32)*k; red=red*(1-k[...,0])      # turned in below: there the card shows what is behind him
    if n not in ('gold','boss','steel','wood','inside','planks','nose','skin','ear',*(f+'.bare' for f in FACES),'knee','leaf','steel','staff','eagle','pinion') and not n.startswith(('band','cap.','beard')+CLEAR): ao=shared(n,g,h,w); fl,_=pull(ao[...,None]*hit[...,None],hit.astype(np.float32)); ao=np.clip(fl[...,0],0,1); f_=.42 if n.split('.')[0] in FACES else .40 if n.startswith(('nemes','veil')) else .80; col=col*np.stack([1-ao*f_*.88,1-ao*f_*.96,1-ao*f_],-1)*(1-red[...,None])+col*(1-ao*f_*.9)[...,None]*red[...,None]
    sheet[Y:Y+h,X:X+w,:3]=np.clip(col,0,1); sheet[Y:Y+h,X:X+w,3]=(.5+.5*shine)*(1-red); have[Y:Y+h,X:X+w]=1
# ---- the cape: the champion's cloth, plain, with a gilt hem
for kind in ('cape','cape.line','cape.laurel','cape.plain','cape.ermine','cape.lotus','cape.nile',*CAPES):
  if kind not in R or JOIN or (ONLY and kind not in ONLY) or (PART and PART[0]!=0): continue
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
  if kind=='cape.plain': col=np.repeat((t*(1-.30*step(-b,-4,-1)))[...,None],3,-1); al=np.zeros((h,w),np.float32)
  if kind=='cape.ermine':
    y=148-vv*128; hw=74+np.clip(133-y,0,200)*.24; x=4+(u*2-1)*hw*.985; y=np.minimum(y,131); inner=np.abs(u*2-1)<.66; y2=np.where(inner&(y>92),92-(y-92)*.8,y); c_=take('champion:B',x,y2); hh,ss,vv_=hsv(c_); gd=step(hh,14,22)*step(vv_,.42,.6); gd=np.asarray(Image.fromarray((gd*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255
    rd=np.clip(c_[...,0]/.80,0,1)*(.70+.30*step(vv,.02,.30)); col=np.clip(c_,0,1)**.84*gd[...,None]+rd[...,None]*(1-gd)[...,None]; al=gd*.75
    fur=(b<14)|(e<11); l_=np.where(b<14,u*150,b); w_=np.where(b<14,b/14,e/11); fr_=take('heavy_cavalry:B',-34+68*fold(l_/68),194-28*w_); edge=np.minimum(np.where(b<14,14-b,99),np.where(e<11,11-e,99)); edge=np.where((b<14)&(e<11),np.maximum(14-b,11-e),edge)
    col=np.where(fur[...,None],np.clip(fr_*1.04,0,1)**.84*(.62+.38*step(edge,0,2.5))[...,None],col*(1-.35*step(-np.minimum(b-14,e-11),-5,0)*~fur)[...,None]); al=np.where(fur,.5,al)
  if kind in('cape.lotus','cape.nile'):
    if kind=='cape.lotus': y=150-vv*112.5; hw=74+(150-y)*.41; c_=take('e.champion:B',1+(u*2-1)*hw*.985,y)
    else: y=176-vv*138.5; hw=78+(176-y)*.27; c_=take('e.elite_archer:B',4+np.abs(u*2-1)*hw*.985,y)
    rd=cool(c_); rd=np.asarray(Image.fromarray((rd*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)),np.float32)/255; lum=c_.max(-1); tt=np.clip(lum/(np.percentile(lum[rd>.5],86) if (rd>.5).any() else 1.),0,1)*(.70+.30*step(vv,.02,.25)); col=np.clip(c_*1.05,0,1)**.84*(1-rd)[...,None]+tt[...,None]*rd[...,None]; al=(1-rd)*.75
  if kind in CAPES: c_,rd=CAPES[kind](u,vv); lum=c_.max(-1); tt=np.clip(lum/(np.percentile(lum[rd>.5],86) if (rd>.5).any() else 1.),0,1)*(.70+.30*step(vv,.02,.25)); col=np.clip(c_*1.05,0,1)**.84*(1-rd)[...,None]+tt[...,None]*rd[...,None]; al=(1-rd)*.75
  sheet[Y:Y+h,X:X+w,:3]=np.clip(col,0,1); sheet[Y:Y+h,X:X+w,3]=al; have[Y:Y+h,X:X+w]=1
if PART: np.savez(D+PEOPLE+f'{PART[0]}.npz',sheet=(np.clip(sheet,0,1)*65535).astype(np.uint16),have=have); sys.exit()
# the gaps between: the nearest colour, so nothing foreign creeps in when seen small
for _ in range(6):
    for ax,s in ((0,1),(0,-1),(1,1),(1,-1)): q=np.roll(have,s,ax); r=np.roll(sheet,s,ax); k=(have==0)&(q>0); sheet[k]=r[k]; have[k]=1
im=Image.fromarray((np.clip(sheet,0,1)*255+.5).astype(np.uint8),'RGBA'); im.save(D+PEOPLE+'.png'); im.convert('RGB').save(D+PEOPLE+'_rgb.png'); Image.fromarray((sheet[...,3]*255).astype(np.uint8)).save(D+PEOPLE+'_a.png')
W_=HERE+'../../units/'
# The cards are painted for paper, with harder shadows and lights than anything on the map has: softened by a third.
o=np.asarray(im).copy(); c=o[...,:3].astype(np.float32)/255; o[...,:3]=np.round((c*.65+np.sqrt(c)*.72*.35)*255); o[...,3]=np.round((1+2*(o[...,3].astype(np.float32)/255))*85); Image.fromarray(o).save(W_+PEOPLE+'.webp',quality=90 if PEOPLE in('roman','egyptian') else 86,exact=True,method=6)
print(PEOPLE,os.path.getsize(W_+PEOPLE+'.webp')//1024,'KB')
