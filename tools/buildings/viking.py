# Where the parts of the Vikings' buildings lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Vikings/VIK-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_longhall','06_farm')]; WIDTH=1024
SIZE={H:.86,T:1.7,B:1.45,A:1.3,S:1.2,W:1.2,C:1.35,M:1.45,O:2.35,G:1.28}; BLUE=(-172,-112)
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintviking as V_; from early import early,MADE as FIRST; early(put)
for n in ('target2','stele','fur','tuft'): P.pop(n,None)
FIRST={n:p for n,p in FIRST.items() if n!='tablet'}
# shingles, one by one: grey ones, the brown ones of the academy, and both in the darker and the redder wood other roofs are of
GREY=[(460.6,314,474,328),(475.5,314,489,328.5),(490.5,314,509,328.5),(510.5,314,531,329),(532,314.5,549,329.4),(474.5,295,498.6,311.6),(500.6,295,515.2,311.4),(463,278,487,292.6),(488.4,277,507.5,292.6),(509.5,277,529,293.5)]
BROWN=[(464,316,486,336.4),(487.4,316,505,336.4),(506.5,316,523.4,336.2),(524.4,316,547.6,336.2),(478,292,500.4,314),(502.5,292,522.5,314),(524,292,544.6,314)]
for i,a in enumerate(GREY): put('tile%d'%i,B,a,k=1.9,tint=(.76,.72,.71))
for i,a in enumerate(BROWN): put('shake%d'%i,C,a,k=1.7,tint=(.92,.86,.80)); put('russet%d'%i,C,a,k=1.6,tint=(1.24,.87,.64))
for i in (0,2,3,4,5,7,9): put('dusk%d'%i,B,GREY[i],k=1.8,tint=(.56,.49,.49))
# walls
put('wall',B,(476.5,352,504,405.5),k=1.9); put('logs',S,(521,337.4,570,380.6),k=1.7); put('plankv',B,(1078,334,1096,408),k=1.7); put('plankw',B,(1142,334,1160,408),k=1.7); put('plankh',H,(1160,340,1208,400),k=1.5); put('inner',B,(476.5,352,504,405.5),k=1.4,tint=(.62,.56,.52))
# wood
put('post',B,(559.4,354,572.6,404),k=2,turn=True); put('beam0',S,(515,390,640,402.6),k=1.6); put('beam1',A,(520,277,655,292),k=1.6); put('beam2',O,(466,337,655,346),k=1.9,w=300); put('fascia',B,(1050,319,1225,331),k=1.4); put('joist',B,(509.6,335.4,527.4,350),k=2); put('foot',W,(468,442,488,458),k=2,gilt=True); put('foot2',C,(163.5,439,186,454),k=2,gilt=True)
# stones
for n,c,a in (('base0',B,(505,427,533,452)),('base1',B,(555,427,583,452)),('base2',B,(1057,434,1090,450)),('base3',B,(1123,434,1153,450)),('moss0',M,(558,449,579,477)),('moss1',M,(604,448.6,634,477)),('moss2',M,(638,448.4,670,477)),('sock',A,(457,411,501,444))): put(n,c,a,k=1.8)
for i,a in enumerate([(507.6,359,522.4,383),(528.8,358.2,546.6,370.4),(502,385.6,522.4,400.2),(536,386.8,559.4,404),(561.8,387.8,576.4,409),(491.6,402.4,507.4,419),(496,428,519.6,448.4),(535,432,551.2,446)]): put('ash%d'%i,W,a,k=1.9)
put('dark','Cards/Greeks/GRE-B05_stable',(168.6,309,182,336),f=1.3); put('top',A,(462,415,496,440),k=1.5,tint=(1.06,1.05,1.03)); put('jamb1',W,(502,386,523,400.5),k=1.2); put('water','Cards/Greeks/GRE-B05_stable',(297,413,344,418),k=2,f=1.3)
# doors and what is on them
put('door',H,(188,340,247,433),k=1.6,gilt=True); put('gate',T,(190,371,262,455),k=1.8,gilt=True); put('gates',B,(160,345,265,433),k=1.6,gilt=True); put('gate2',W,(177,417,227,483),k=1.8,gilt=True); put('gate3',C,(184,355,240,447),k=1.6,gilt=True); put('half',S,(170,395,236,455),k=1.7,gilt=True)
put('tub',S,(82,403,126,446),k=1.8); put('straw',B,(308.6,382,333.4,420),k=1.9); put('saddle',S,(806,383,825,394),k=2.6);
R='Cards/Romans/ROM-B06_farm'; put('wheat',R,(216,294,249,334),k=1.8,f=1.28,line=[.48,.02,.6,.18,.82,.1,.8,.3,1,.25,.86,.58,.9,.7,.73,.9,.6,1,.38,1,.18,.86,.05,.6,.12,.52,0,.25,.2,.28,.16,.08,.36,.2])
# what is painted (paint.py, paintviking.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('rollend','paper','coal')},**{n:getattr(V_,n) for n in ('braid','braidG','urn','knot3','knot5','triq','wheel','dragon','dragonG','eagle','horn','hornG','curl','curlG','banner','banner2','banner3','banner4','pennon','scarf','cloth','shield','shield2','shield3','aegis','medal','owl','horse','turf0','turf1','blade','daisy','rune','frieze','strap','lattice','bark','leaf','target','target2','gold','ball','steel','quill','fletch','hay','dial','iron','fleece','clod','token')},'band':V_.blue}
# The horses in the stables: the front of those the riders have, in these coats (cut.py takes their painting from units/<people>.webp).
COATS=(('','roman'),('palomino','roman'))
