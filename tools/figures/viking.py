# The Vikings: blue wool with knotted borders, studded leather, iron caps with gilt ribs, fur about the shoulders.
# Read by bake.py, whose tools it uses. Places are in the card's own pixels: x from the middle of the view, y from the ground.
CLEAR=('fur.','horn','beard.','curl.','hair.','bowl.ridge')
def rimof(view,xs,lo,hi):                                         # a border that is bent on the card: how high its lower and upper edge are at these x
    x0,x1=xs[0],xs[-1]
    def f_(l,t): x=x0+(x1-x0)*fold(l/(x1-x0)); a,b=ip(x,xs,lo),ip(x,xs,hi); return take(view,x,b-(b-a)*np.clip(t,0,1))
    return f_
WOOL=patch('v.worker:B',-42,42,122,157); LOFT=patch('v.engineer:B',-26,26,285,310); HIDEV=patch('v.militia:B',-40,40,112,158); KNOT=strip('v.worker:B',-72,36,55,76); QUILTV=patch('v.crossbowman:B',-51,17,103,163); CREAMV=patch('v.priest:F',-29,-20,62,140); CHASED=patch('v.champion:F',-30,30,119,146); IRONV=patch('v.warrior:B',12,52,262,292)
RUNEROLL=rimof('v.priest:L',[-12,0,14,28],[119,113,106,97],[132,126,119,109]); BROWNFUR=('v.berserker:B',[0,40,80],[139,148,164],[222,222,214]); WHITEFUR=('v.champion:B',[0,40,80,95],[122,132,143,152],[232,232,228,222])
def dyed(paint,to,k=1.): return lambda l,t:(lambda v:np.array(to)*(1+(v/.40-1)*k))(paint(l,t).mean(-1,keepdims=True))
SCALEV=lambda l,y:np.clip(patch('p.heavy_cavalry:L',-56,-6,76,118)(l*.66,y*.66).mean(-1,keepdims=True)*np.array([1.05,.98,.93]),0,1)
def cap_v(pos,g,q,p): c=LOFT(q*400,p*84); d=p-(.40+.16*np.sin(2*np.pi*q+.6)); return c*(1-.45*step(d,-.10,0)*(d<0)-.12*step(-d,-.3,0)*(d>=0))[...,None]
def roll_v(pos,g,q,p): return rimof('v.engineer:B',[-44,0,44],[237,229,237],[256,251,256])(q*430,p)*(.72+.42*np.sin(np.pi*np.clip(p,0,1)))[...,None]
def rib(bowl,view,mid,half,ya,yb):                                # a rib over the bowl from brow to nape
    def f_(pos,g,q,p): x,y=pos[...,0],pos[...,1]; c=bowl(pos,g,q,p); m=step(-np.abs(x),-half,-half+1); return mixof(m,c*(1-.4*step(-np.abs(x),-half-4,-half))[...,None],take(view,mid+x*11/half,ip(y,[240,292],[ya,yb])))
    return f_
SPANGEN=rib(lambda pos,g,q,p:IRONV(q*400,p*84),'v.warrior:B',1,9.5,258,308)
def furred(of,lift=0):                                            # x round him, t from the neck to the tufts
    view,xs,lo,hi=of; w=xs[-1]
    def f_(pos,g,q,p):
        l=(q*2-1)*np.pi*85; x=-w+2*w*fold(l/(2*w)+.5); t=np.clip(p/.86,0,1); a,b=ip(np.abs(x),xs,lo),ip(np.abs(x),xs,hi); c=offpaper(take(view,x,b-(b-a)*t)); return c*(1-.45*step(p,.86,.95))[...,None]*(.80+.25*step(p,0,.25))[...,None]
    return f_
def hood_v(pos,g,q,p):
    x,y,z=pos[...,0],pos[...,1],pos[...,2]; h0,h1=g['hem']; b=np.arctan2(x,-(z+22)); Y=ip(y,[150,285],[204,304]); c=take('v.priest:B',(-54+108*fold(b*66/108+.5))*ip(Y,[262,304],[1,.40]),Y)
    l=np.arctan2(x,y-219)*68; t=(p-h0)/(h1-h0); band=(t>0)&(t<1); c=np.where(band[...,None],KNOT(l,t),c); c=np.where((t<=0)[...,None],WOOL(l,p*40)*.6,c); c=c*(1-.35*step(-t,-1.35,-1.)*(t>1))[...,None]; return c,cool(c)
def robe_v(pos,g,q,p):                                            # a cream gown between the blue edges of his cloak; a knotted panel down his back
    x,y=pos[...,0],pos[...,1]; f,s,_=way(pos); Y=ip(y,[26,168],[27,172]); X=np.abs(x)
    fr=take('v.priest:F',np.where(X<33,x,np.where(x<0,x,np.minimum(x,70))),np.where(X<33,np.minimum(Y,88+.06*Y),np.minimum(Y,146))); bk=take('v.priest:B',-x*1.05,np.minimum(ip(y,[26,150],[28,140]),138)); c=offpaper(mixof(step(f,58,68),fr,bk),7); return c,cool(c)
def hemapron_v(pos,g,q,p):
    x,y=pos[...,0],pos[...,1]; back=hemin('v.engineer:B',-28,76,49,86)(pos,g,q,p); c=mixof(step(-np.abs(x),-60,-58)*(pos[...,2]>0),back,take('v.engineer:F',x*1.05,ip(y,[43.5,80],[46,108]))); return c,cool(c)
def hemmail_v(pos,g,q,p): y=pos[...,1]; l=rounds(pos,70); t=(58-y)/11; return np.where((t>0)[...,None],dyed(KNOT,[.52,.44,.34],.9)(l,t),SCALEV(l,y))
def nose_v(paint): return lambda pos,g,q,p:paint(q,p)*(.62+.45*np.abs(np.sin(2*np.pi*q)))[...,None]
def horn_v(pos,g,q,p): c=take('v.berserker:L',ip(fold(q*2),[0,1],[18,44]),ip(p,[0,1],[272,300])); d=step(p,.60,1.); return c*(1.06-.62*d)[...,None]*(1-.10*np.sin(p*46)**8)[...,None]
def axe_v(pos,g,q,p):                                             # chased with knots, its edge ground bright
    z=(pos[...,2]+5)/76*64-12; y=(pos[...,1]-187)/1.12; u=np.clip(z,6,42)-24; v=np.clip(y,-24,24); c=take('v.berserker:F',-79+u*.62+v*.60,47-u*.60+v*.62); e=step(z,38,41); s=step(-z,-10,-7); steel=np.array([.74,.66,.60])*(.82+.30*step(z,41,51)+.06*mottle(q,p,9,31,3))[...,None]
    c=c*(1-.5*step(-np.abs(z-39),-2.5,0))[...,None]; return mixof(np.maximum(e,s),c,steel)
def raven_v(pos,g,q,p): y,z=pos[...,1],pos[...,2]; return offpaper(take('v.priest:L',np.clip(-44-(z+29)*.72,-102,-44),ip(y,[254,266,313],[240,252,299])),9)*1.04
def oak_v(pos,g,q,p):
    y=pos[...,1]; x=-108+20*(.5+.5*np.sin(2*np.pi*q)); y_=np.where(y>205,ip(y,[205,242],[219,241]),9+100*fold(y/100)); return take('v.priest:F',np.where(y>205,-108+24*(.5+.5*np.sin(2*np.pi*q)),x),y_)
def leatherband_v(l,t): return rimof('v.archer:L',[4,22,40],[103,106,108],[125,130,131])(l,t)
sleeve_v=sleeveof(WOOL,KNOT); plain_v=sleeveof(WOOL,WOOL)
def bracelets(l,t): f=np.mod(t*3.02,1); return gilt(f,l+40*np.floor(t*3))*(1-.5*step(np.abs(f-.5),.40,.5))[...,None]
def brow_v(l,t): return strip('v.berserker:B',-48,-10,235.5,258)(l,t)
BRT=lambda paint,k:(lambda pos,g,q,p:np.clip(paint(pos,g,q,p)*k,0,1))
OWN2.update({**BEARDED,'cap.wool':cap_v,'cap.roll':roll_v,'cap.leather':rib(lambda pos,g,q,p:HIDEV(q*400,p*84),'v.militia:B',-2,11,246,300),'cap.edge':lambda pos,g,q,p:HIDEV(q*430,p*24)*(.62+.5*np.sin(np.pi*np.clip(p,0,1)))[...,None],'cap.knot':bandround(rimof('v.archer:F',[-36,-18,0,18],[246,256,260,259],[259,270,275,274]),430),
 'bowl.spangen':SPANGEN,'bowl.ridge':rib(SPANGEN,'v.berserker:B',7,10.5,258,310),'band.iron':bandround(rimof('v.warrior:B',[11,30,58],[229,232,241],[245,249,257]),480),'band.knot':bandround(brow_v,480),'nose.iron':nose_v(lambda q,p:take('v.warrior:B',-7+14*fold(q*2),ip(p,[0,1],[312,258]))),'nose.gilt':nose_v(lambda q,p:gilt(.5+.4*np.cos(2*np.pi*q),p*70)),'horn':horn_v,
 'hair.blond':hairof('v.worker:B',62,167,212,1.),'hair.ginger':hairof('v.warrior:B',58,184,232,1.),'hair.grey':hairof('v.champion:B',50,224,246,1.),'curl.blond':lock('v.worker:L',38,222,13),'curl.ginger':lock('v.warrior:L',16,226,13),
 'mop.blond':mopof('v.worker:B',166,40,60,isbrown,1.),'mop.ginger':mopof('v.militia:B',176,42,58,isbrown,1.),
 'beard.blond':beardof('v.worker:F',50,176,137,24,lip=[(0,.10),(.08,0),(.32,0),(.42,.15),(.55,.21),(.66,.15),(.76,0),(.90,0),(1,.16)]),'beard.ginger':beardof('v.engineer:F',42,186,156,16),'beard.grey':beardof('v.champion:F',15,204,155,6,lip=[(0,.16),(.12,.12),(.24,.04),(.76,.04),(.88,.12),(1,.16)]),'beard.white':beardof('v.priest:F',42,206,162,16),
 'tunic.wool':allround(WOOL),'tunic.sling':strapped(allround(WOOL)),'vest.viking':onfront(BRT(frontof('v.militia:B',-2,44,108,154),1.05),'v.militia:F',4,.95,(91,150),(108,147),32,(80,146)),'vest.studs':BRT(frontof('v.warrior:F',-2,42,108,152,side=-1),1.12),'vest.dark':BRT(allround(HIDEV),.85),'vest.quilted':allround(QUILTV),
 'mail.knot':BRT(allround(CHASED),1.12),'mail.scales':lambda pos,g,q,p:SCALEV(rounds(pos,76),pos[...,1]),'apron.viking':onfront(allround(WOOL),'v.engineer:F',0,.98,(91,142),(129,150),52,(80,143)),'robe.viking':robe_v,'hood.wool':hood_v,
 'hem.knot':hemin('v.worker:B',-72,36,55,92),'hem.studs':hemin('v.warrior:F',-56,-4,53,86),'hem.mail':hemin('v.champion:F',-34,34,51,86),'hem.strips':hemin('v.berserker:F',-38,74,59,96),'hem.quilted':hemin('v.crossbowman:B',-64,14,46,78),'hem.tabs':hemin('v.elite_archer:F',1,57,62,98),'hem.apron.viking':hemapron_v,'hem.mailed':hemmail_v,
 'arm.knot':sleeve_v,'arm.brace':limb(plain_v,[(.27,.50,leatherband_v,0.)]),'arm.leather':limb(bareskin,[(-.02,.50,lambda l,t:HIDEV(l,t*60)*.9,0.),(.42,.50,lambda l,t:gilt(t,l),0.)]),'arm.mail':sleeveof(lambda l,t:SCALEV(l,t),dyed(KNOT,[.52,.44,.34],.9)),'arm.banded':limb(bareskin,[(-.02,.52,bracelets,0.)]),'arm.rune':widesleeve(CREAMV,RUNEROLL,.30),
 'fur.brown':furred(BROWNFUR),'fur.white':furred(WHITEFUR),'axehead.rune':axe_v,'raven':raven_v,'oak':oak_v,
 'saddle.knot':saddleof('v.scout_cavalry',[28,63],[61,80],[80,114]),'saddle.trapper':saddleof('v.heavy_cavalry',[18,54],[50,74],[74,116])})
CAPES.update({'cape.knot':capewith(WOOL,(rimof('v.warrior:B',[-92,-46,0,46,92],[58,56,54,56,58],[86,80,78,80,86]),27)),'cape.braid':capewith(WOOL,(rimof('v.elite_archer:B',[-76,-38,0,38,76],[39,35,33,35,39],[78,73,69,73,78]),32))})
AFTER['round.knot']=roundboss(.45)
