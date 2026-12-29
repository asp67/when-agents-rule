# Where the parts of the Persians' buildings lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Persians/PER-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_firetemple','06_farm')]; X='Ages/Persians'; WIDTH=1024
SIZE={H:.9,T:1.9,B:1.45,A:1.2,S:1.3,W:1.2,C:1.32,M:1.5,O:2.4,G:1.28}; PURPLE=(-92,-4)
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintpersian as I_; from early import early,MADE as FIRST; early(put)
for n in ('tuft','stele','fur'): P.pop(n,None)
for n,k in dict(target2=2.0,hide0=2.2,hide1=2.2,hide2=2.2,hide3=2.2,sheaf=2.2,soil=2.2).items(): P[n]['k']=k          # so that all of it fits on one sheet
# tiles in the seat's colour: the undermost row of the stable's side, one by one; those over its ridge
for i,(a,b) in enumerate([(490.6,510.2),(510.4,530.2),(530.6,550.4),(550.6,570.4),(570.8,590.4),(590.8,610.4)]): put('tile%d'%i,S,(a,262,b,280.6),bow=6,k=2,w=44,h=32,seat=PURPLE,whole=True,light=1.24)
for i,(a,b) in enumerate([(130.6,150.6),(154.6,173),(190.4,209.6),(174.2,190),(101.6,120.4)]): put('tile%d'%(i+6),A,(a,253,b,269.4),bow=3,k=2,w=44,h=32,seat=PURPLE,whole=True,light=1.12)
put('cap0',S,(502,230,526.4,231.6,523.4,246.6,499.6,242.6),k=2,seat=PURPLE,whole=True,light=1.24); put('cap1',S,(530,235.6,555,237.6,552,253,527,249),k=2,seat=PURPLE,whole=True,light=1.24); put('capEnd',A,(58.6,261,67.6,271),k=2.4,seat=PURPLE,whole=True,light=1.3)
# stones: sand, brick, rose
for n,a in dict(q0=(911,299,941.6,314.6),q1=(916,337.5,941.6,352),q2=(907,376.6,942,395),q3=(911,355,942,373.4),q4=(909.5,317.6,941,334),q5=(911,398,943.4,414.6),q6=(911,417.6,944.4,434),q7=(928.6,417.6,944.6,433.6)).items(): put(n,H,a,k=1.8)
for n,a in dict(base0=(1076,427,1111.6,446),base1=(1137,427,1188.6,446),base2=(1217,427,1255.6,446),base3=(1191,427,1214.6,446)).items(): put(n,S,a)
for n,a in dict(red0=(1133,424,1184,446.6),red1=(1088,424,1130,446.6),red2=(1188.6,424,1217,446.6),red3=(1231,424,1281,446.6)).items(): put(n,B,a,k=1.4)
for n,a in dict(rose0=(1081,453,1129,475),rose1=(1133,453,1183.6,475),rose2=(1187,453,1235,475),rose3=(1053,453,1078,475)).items(): put(n,C,a,k=1.4)
put('merl0',M,(143.6,242.6,161.6,256),k=2); put('merl1',C,(1148,239,1169.6,252.4),k=2); put('merl2',C,(1074,239.4,1092.6,252.4),k=2)
put('jamb0',M,(254,378,269,403.6),k=1.8); put('jamb1',M,(254,406.4,269,424),k=1.8); put('jamb2',H,(143,453,168,472))
put('rim',M,(106,264,310,277.4),k=1.5); put('course',S,(1076.5,427,1296,446.6),k=1.3); put('slab',H,(748,379,785,387.4),k=2); put('step',M,(130,465.6,267.6,476.6),k=1.7)
# walls
put('plaster',H,(722,392.6,902,431)); put('drum',T,(1055,320,1083,379),k=1.8); put('ashlar',S,(1083,331,1291,383),k=1.3); put('ashlar2',M,(128,314,268,440),k=.8); put('slabw',C,(1064,396,1250,420),k=1.6); put('flute',C,(92,357,113,411),k=2.2); put('post2',W,(121,282,147,302),k=2); put('rose',S,(1082,385.6,1291,425),k=1.3); put('redw',B,(1066,358,1216,397.4),k=1.4); put('niche',B,(480.6,322,487.6,384),k=2.4); put('pilaster',B,(496.6,317,512.6,393.6),k=2); put('pier',M,(82.6,384.6,117.6,425),k=2); put('top',H,(724,394,900,430),k=1,tint=(.98,.94,.86))
# openings
put('archw',H,(745.6,326,787,389),k=2); put('door',H,(167.6,349,239.4,471.6),gilt=True); put('gate',T,(183.6,360,248,425),k=1.7,gilt=True); put('gates',B,(170,336.6,264.6,456.6),k=1.4,gilt=True); put('halfdoor',S,(122.4,385,177,445),k=2,gilt=True); put('gate2',W,(170.6,402,230.6,463.6),k=1.8,gilt=True); put('gate4',O,(180,352,248,450),k=1.6,gilt=True); put('slit',B,(1090.4,315,1109,357.4),k=2); put('slit2',T,(1111,340,1125,368),k=2.4)
# wood
put('beam0',G,(164.6,334,232,346.4),k=2); put('beam1',G,(434,335,640,346),k=1.4); put('beam2',A,(1092,299,1148,308.6),k=1.8); put('fascia',A,(970,271,1250,275.6),k=1.7); put('post',A,(1233,326,1251,392),k=2,turn=True); put('joist',B,(1180,263.6,1191.8,277.4),k=2.4); put('panel',A,(1013.6,334.6,1067,386),k=1.7)
# gilt, iron, straw and the rest
put('ball',T,(207.4,188,223,203),k=2.2,gilt=True); put('spear',B,(76.4,367,89,397.6),k=2.2); put('iron',G,(236.6,397.6,268.6,414.6),k=1.8); put('straw',B,(313,403.6,332.6,430),k=2); put('hay',S,(594,357,632,375),k=2); put('water',S,(447,421,490,425.4),k=2); put('stone2',S,(316,427.6,366,445.6),k=1.7); put('dark',S,(192,360,200,400))
put('saddle',S,(518.4,369.4,569,419.6),k=1.9,seat=PURPLE,gilt=True,line=[.03,.06,.12,.02,.24,.16,.52,.30,.76,.14,.90,.03,.99,.08,.98,.60,.82,.66,.66,.70,.70,.88,.58,.98,.48,.90,.42,.76,.20,.70,.05,.56])
put('wheat','Cards/Persians/PER-B06_farm',(202,295,235,333),k=2,f=1.28,line=[.424,.026,.606,.132,.909,.079,.879,.447,.770,.605,.970,.553,.667,.989,.291,.989,.018,.553,.230,.605,.121,.289,.121,.105,.303,.158])
put('horsehead',X,(1190,2534,1229,2577),k=2.8,f=1,line=[0.333,0.023,0.385,0.093,0.4,0.14,0.436,0.037,0.487,0.023,0.526,0.093,0.615,0.093,0.744,0.163,0.821,0.256,0.923,0.395,0.974,0.558,0.982,0.837,0.949,0.953,0.821,0.984,0.59,0.967,0.359,0.93,0.41,0.767,0.462,0.605,0.385,0.57,0.308,0.605,0.231,0.665,0.128,0.674,0.051,0.628,0.026,0.547,0.064,0.465,0.154,0.372,0.231,0.279,0.269,0.209,0.346,0.14,0.308,0.058])
put('inner','Ages/Romans',(1213,1961.5,1251,1978.5),k=2.2,f=1); put('shelf','Ages/Romans',(1198.4,2288,1255,2326),k=2.2,f=1)
# what is painted (paint.py, paintpersian.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('dial','rollend','paper','bronze','coal')},**{n:getattr(I_,n) for n in ('rosette','boss','shield2','frieze','frieze2','frieze3','frieze4','frieze5','frieze6','frieze7','frieze9','panel2','border','kilim','glaze','glazeb','edge','gold','pave','dome','dome2','dome3','flutep','glazed','petals','lotus','lotus2','fan','bud','petal','bowl','carpet','rug','banner','banner3','weft','tcloth','terra','jarp','quiver','bloom','target','steel','splank','tablet2','gem','gemb','indigo','leaf','fletch','griffin','curl','wing','bull')},'band':I_.blue,'blue':I_.blue}
# The horses in the stables: the front of those the riders have, in these coats (cut.py takes their painting from units/<people>.webp).
COATS=('','palomino')
