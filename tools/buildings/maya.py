# Where the parts of the Maya's buildings lie on their cards, in the cards' own pixels. There is no MAY-B05: they keep no stable.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,W,C,M,O,G=['Cards/Maya/MAY-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','07_tower','08_academy','09_temple','10_el_castillo','06_farm')]; WIDTH=1024
SIZE={H:.92,T:1.6,B:1.4,A:1.32,W:1.2,C:1.42,M:1.55,O:2.4,G:1.28}; GREEN=(60,-150)
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintgreek as G_,paintmaya as M_; from early import early,MADE as FIRST; early(put)
for n in ('target2','stele','fur','sheaf','trough','tuft'): P.pop(n,None)
FIRST={n:f for n,f in FIRST.items() if n not in ('stall','stallside','tablet')}
# stones, pale ones
for n,(c,a) in dict(merl=(B,(1134.6,269.4,1156.6,289.4)),wall=(M,(1107.6,240,1198.6,286)),wall2=(W,(521.6,344,569,391)),bwall=(O,(1003.6,395.6,1097.6,407.8)),jamb1=(H,(151.6,404.4,173.4,435.6))).items(): put(n,c,a,k=2 if c in (H,C,W,M) else 2.2)
put('rcorb',B,(1244,300,1260.6,318.6),k=2.2)
# wood, straw, iron
put('beam0',A,(503.4,354,595.6,362.6),k=2); put('beam1',A,(1026,301,1086.6,312),k=2); put('post',G,(459.6,362.6,523.6,373.2),k=2); put('joist',W,(191.6,257,205.6,266),k=2.4); put('fascia',W,(212.6,257,261.6,264.6),k=1.8)
put('door',W,(175.6,418,222.2,486.4),k=2,gilt=True); put('gates',B,(177.4,367,259.6,456.4),k=1.8,gilt=True); put('door8',C,(177.6,362.4,232,422),k=2,gilt=True)
put('straw',B,(308.4,398,330.6,420.4),k=2.2); put('thatch1',H,(168.4,282,232,319),k=1.8); put('thatch0',H,(172,247,236,280),k=1.8); put('iron',G,(112,406,150,417),k=1.8)
# what is painted (paint.py, paintmaya.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('dial','rollend','paper')},'band':G_.blue,**{n:getattr(M_,n) for n in ('gold0','gold1','gold','top','dome','cella','dark','obsid','mask','sun','sunq','sunc','facet','petal','ray','disc','stela','sunstone','gfret','gfoot','gring','rring','gring2','gslot','meander','xical','xical2','banner','skin','fringed','tricolour','standard','pennant','shield','target','target2','plume','agave','mleaf','cob','tassel','snake','crown','muzzle','chin','throat','tongue','snakeye','plumage','scroll','pot','pot2','tablet','shingle','shingle2','redwood','jade','plaster','fletch','daub','stair','tread','strawtop','ghook','gblock','straw','thatch0','thatch1',*M_.HEWN)}}
