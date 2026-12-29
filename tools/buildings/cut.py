# The cards' own painting, cut into the parts a building is put together from.
#
#   python tools/buildings/cut.py <folder with the building cards> <people>
#
# The cards themselves are not in the repository. From them come single tiles, stones, planks,
# doors, banners and emblems (tools/buildings/<people>.py says where each lies on its card); they
# are laid on one sheet, buildings/<people>.webp, and js/engine/housesheets.js says where. The
# shapes they are put on are in js/engine/cardhouses.js. Alpha says whose colour a place is, as on
# the figures' sheets: a third the seat's, two thirds its own, all of it its own and polished.
import json,os,sys,importlib.util,numpy as np
from PIL import Image,ImageFilter
CARDS=sys.argv[1].rstrip('/\\')+'/'; PEOPLE=sys.argv[2]; HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=HERE+'/../../'
s=importlib.util.spec_from_file_location('spec',HERE+'/'+PEOPLE+'.py'); spec=importlib.util.module_from_spec(s); s.loader.exec_module(spec)
FINE=3; PAD=4; seen={}
def card(n):
    if n not in seen:
        im=Image.open(CARDS+n+'.png').convert('RGB'); im=im.resize((im.width*FINE,im.height*FINE),Image.BICUBIC).filter(ImageFilter.UnsharpMask(2.2,60,0)); seen[n]=np.asarray(im,np.float32)/255
    return seen[n]
def hsv(a):
    mx=a.max(-1); mn=a.min(-1); d=mx-mn+1e-6; r,g,b=a[...,0],a[...,1],a[...,2]
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    return (h+180)%360-180,d/(mx+1e-6),mx
def look(im,x,y):
    x=np.clip(x*FINE,0,im.shape[1]-2); y=np.clip(y*FINE,0,im.shape[0]-2); i=x.astype(int); j=y.astype(int); u=(x-i)[...,None]; v=(y-j)[...,None]
    return (im[j,i]*(1-u)+im[j,i+1]*u)*(1-v)+(im[j+1,i]*(1-u)+im[j+1,i+1]*u)*v
def cut(p):
    im=card(p['card']); at=p['at']
    if len(at)==4: x0,y0,x1,y1=at; q=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]                      # a rectangle, or four corners from the top left on, clockwise
    else: q=[tuple(at[i:i+2]) for i in range(0,8,2)]
    d=lambda a,b:float(np.hypot(a[0]-b[0],a[1]-b[1])); k=p.get('k',1.5); w0=(d(q[0],q[1])+d(q[3],q[2]))/2; h0=(d(q[0],q[3])+d(q[1],q[2]))/2
    w=max(4,round(p.get('w',w0*k))); h=max(4,round(p.get('h',h0*k))); u,v=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)
    x=(q[0][0]*(1-u)+q[1][0]*u)*(1-v)+(q[3][0]*(1-u)+q[2][0]*u)*v; y=(q[0][1]*(1-u)+q[1][1]*u)*(1-v)+(q[3][1]*(1-u)+q[2][1]*u)*v
    y=y+p.get('bow',0)*(2*u-1)**2                                                          # a tile's edge is an arch: laid straight
    if p.get('turn'): c=look(im,x,y).transpose(1,0,2)[:,::-1]
    else: c=look(im,x,y)
    if p.get('twin'):                                                                       # one half after the other, where the card is better there: 'r' is the good one, or 'l'
        n=c.shape[1]//2; c=c.copy(); f=c[:,::-1].copy()
        if p['twin']=='l': c[:,-n:]=f[:,-n:]
        else: c[:,:n]=f[:,:n]
    c=np.clip(c*np.array(p.get('tint',1),np.float32),0,1); a=np.full(c.shape[:2],2/3,np.float32); hue,sat,val=hsv(c)
    if p.get('seat'):                                                                       # what is painted in the seat's red: kept as light and shade, the colour comes in the game
        lo,hi=p['seat'] if isinstance(p['seat'],tuple) else (-22,13); m=((hue>lo)&(hue<hi)&(sat>.52)|bool(p.get('whole'))).astype(np.float32); m=np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(.7)),np.float32)/255
        g=np.clip(val*p.get('light',1.12),0,1)[...,None]; c=c*(1-m[...,None])+g*m[...,None]; a=a*(1-m)+m/3
    if p.get('gilt'): m=((hue>24)&(hue<56)&(sat>.55)&(val>.5)); a=np.where(m,1.0,a)
    return c,a
# The outline of what is cut out along its own edge: the largest patch of its colours, its border walked round and drawn with few corners.
COLOURS={'gilt':lambda c,h,s,v:(h>18)&(h<62)&(s>.70)&(v>.46),'card':lambda c,h,s,v:np.abs(c-np.array([251,244,232])/255).max(-1)>.16,'dark':lambda c,h,s,v:v>.26,'wheat':lambda c,h,s,v:(h>28)&(h<58)&(s>.45)&(v>.55),'light':lambda c,h,s,v:v>.60,'leaf':lambda c,h,s,v:(h>58)&(h<140)&(s>.3)}
def outline(c,kind,most):
    m=COLOURS[kind](c,*hsv(c)) if isinstance(kind,str) else kind; m=np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)))>127; m=np.pad(m,2); lab=np.zeros(m.shape,int); best=(0,0); k=0
    for y,x in zip(*np.nonzero(m)):
        if lab[y,x]: continue
        k+=1; st=[(y,x)]; lab[y,x]=k; n=0
        while st:
            a,b=st.pop(); n+=1
            for d,e in ((0,1),(1,0),(0,-1),(-1,0)):
                if m[a+d,b+e] and not lab[a+d,b+e]: lab[a+d,b+e]=k; st.append((a+d,b+e))
        best=max(best,(n,k))
    m=lab==best[1]; y,x=[int(v[0]) for v in np.nonzero(m)]; D=[(0,1),(1,1),(1,0),(1,-1),(0,-1),(-1,-1),(-1,0),(-1,1)]; line=[(y,x)]; at=(y,x); d=0       # Moore's walk, clockwise
    while True:
        for i in range(8):
            q=(d+6+i)%8; t=(at[0]+D[q][0],at[1]+D[q][1])
            if m[t]: break
        at=t; d=q
        if at==line[0] or len(line)>9999: break
        line.append(at)
    P=np.array(line,float); eps=.6
    def thin(a,b):
        if b-a<2: return []
        v=P[b%len(P)]-P[a]; w=P[a+1:b]-P[a]; l=np.hypot(*v); e=np.abs(v[0]*w[:,1]-v[1]*w[:,0])/l if l>1e-6 else np.hypot(w[:,0],w[:,1]); i=int(e.argmax())
        return [] if e[i]<eps else thin(a,a+1+i)+[a+1+i]+thin(a+1+i,b)
    far=int(np.hypot(*(P-P[0]).T).argmax()); keep=[]
    while True:
        keep=[0]+thin(0,far)+[far]+thin(far,len(P))
        if len(keep)<=most: break
        eps*=1.15
    h,w=c.shape[:2]; return [round(float(v),3) for i in keep for v in ((P[i][1]-1.5)/w,(P[i][0]-1.5)/h)]
P=spec.PARTS; made={n:cut(p) for n,p in P.items()}; lines={}
for n,f in getattr(spec,'MADE',{}).items():                                                          # painted: colours, whose they are, and maybe an outline, or a mask and how many corners its outline may have
    made[n]=q=f(made,np,look,card)
    if len(q)>2: made[n]=q[:2]; lines[n]=q[2] if isinstance(q[2],list) else outline(q[0],*q[2])
# The horses that stand in the stables are the riders' own (CardFigure, K.steed): their painting comes from the figures' sheet, smaller,
# and darker towards the stall. It is softened already.
READY=set()
if getattr(spec,'COATS',None):
    F=open(ROOT+'js/engine/figuresheets.js',encoding='utf8').read()
    for coat in spec.COATS:                                                                 # a coat of this people's riders, or (coat, whose)
        coat,who=coat if isinstance(coat,tuple) else (coat,PEOPLE); q=json.loads(F.split('    '+who+': ')[1].split('\n')[0].rstrip(','))['rects']; im=Image.open(ROOT+'units/'+who+'.webp').convert('RGBA')
        for n,k in (('trunk',.35),('neck',.62),('muzzle',.72),('lug',.8),('mane',.5)):
            m='.'.join(filter(None,(n,coat))); x,y,w,h=q[m]; t=np.asarray(im.crop((x,y,x+w,y+h)).resize((round(w*k),round(h*k)),Image.LANCZOS),np.float32)/255; v=(np.arange(t.shape[0])+.5)/t.shape[0]; d=np.full_like(v,.62) if n=='trunk' else 1-.38*np.clip((v-.35)/.65,0,1) if n=='neck' else np.ones_like(v)
            made['horse.'+m]=(t[...,:3]*d[:,None,None],t[...,3]); READY.add('horse.'+m)
# lay them out, the tallest first
W=spec.WIDTH; order=sorted(made,key=lambda n:(-made[n][0].shape[0],n)); x=y=row=0; R={}
for n in order:
    h,w=made[n][0].shape[:2]
    if x+w+2*PAD>W: x=0; y+=row; row=0
    R[n]=[x+PAD,y+PAD,w,h]; row=max(row,h+2*PAD); x+=w+2*PAD
H=64
while H<y+row: H*=2
sheet=np.zeros((H,W,4),np.float32); sheet[...,3]=2/3; sheet[...,:3]=.5
for n,(x,y,w,h) in R.items():
    c,a=made[n]
    # The cards are painted for paper: softened by a third, as the figures are (tools/figures/bake.py), or a wall stands in another light than who walks before it.
    if n not in READY: c=np.clip(c,0,1); c=c*.65+np.sqrt(c)*.72*.35
    t=np.dstack([c,a]); sheet[y-PAD:y+h+PAD,x-PAD:x+w+PAD]=np.pad(t,((PAD,PAD),(PAD,PAD),(0,0)),'edge')
os.makedirs(ROOT+'buildings',exist_ok=True); Image.fromarray((np.clip(sheet,0,1)*255+.5).astype(np.uint8),'RGBA').save(ROOT+'buildings/'+PEOPLE+'.webp',quality=90,method=6,alpha_quality=90,exact=True)
f=ROOT+'js/engine/housesheets.js'; head='// Written by tools/buildings/cut.py: where the parts of each people\'s buildings lie on its sheet.\n(function () {\n    window.CardHouseSheets = '
old=json.loads(open(f,encoding='utf8').read().split('window.CardHouseSheets = ')[1].rsplit(';\n})();',1)[0]) if os.path.exists(f) else {}
size=lambda n:[round(v,1) for v in (P[n].get('size') or ([R[n][2]/P[n].get('k',1.5)*P[n].get('f',1),R[n][3]/P[n].get('k',1.5)*P[n].get('f',1)]))] if n in P else [R[n][2]/1.5,R[n][3]/1.5]
old[PEOPLE]={'W':W,'H':H,'at':{n:R[n]+size(n) for n in sorted(R)},'out':{**{n:P[n].get('line') or outline(made[n][0],*P[n]['cutout']) for n in sorted(R) if n in P and (P[n].get('cutout') or P[n].get('line'))},**lines}}
open(f,'w',encoding='utf8',newline='\n').write(head+'{\n'+',\n'.join('        "%s": %s'%(k,json.dumps(old[k],separators=(',',':'))) for k in sorted(old))+'\n    };\n})();\n')
used=sum(r[2]*r[3] for r in R.values())/(W*H); print(PEOPLE,len(R),'parts',W,H,'%d%% used'%(used*100),os.path.getsize(ROOT+'buildings/'+PEOPLE+'.webp')//1024,'KB')
