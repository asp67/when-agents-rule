# Where the parts of the buildings of Yamato lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Yamato/YAM-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_shrine','06_farm')]; K='Cards/Greeks/GRE-B'; WIDTH=1024
SIZE={H:.88,T:1.8,B:1.45,A:1.28,S:1.3,W:1.2,C:1.35,M:1.42,O:2.4,G:1.28}; RED={'seat':True,'whole':True,'light':.92}
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintyamato as Y_; from early import early,MADE as FIRST; early(put)
for n in ('target2','tuft','stele','sheaf'): P.pop(n,None)
# their hides are paler than the other peoples', the town's tent has a spotted one
for n,a,t in (('hide0',(530,376,572,440),(1,1,1)),('hide1',(500,666,543,748),(1,1,1)),('hide2',(516,958,551,1008),(.90,.88,.84))): put(n,'Ages/Yamato',a,k=2.4,f=1,tint=t)
# tiles: the undermost rows of the house, the academy and the tower, one by one; the academy's are paler on their card
for i,(a,b) in enumerate([(142.4,167.6),(168.4,192),(193,215.6),(216.4,239),(240,263),(264,287.4)]): put('tile%d'%i,H,(a,226.4,b,246.2),bow=3.2,k=1.7,w=40,h=32,tint=(.84,.87,.95))
for i,(a,b) in enumerate([(151,171.6),(172.4,194.6),(195.4,217.6)]): put('tile%d'%(i+6),C,(a,265.6,b,288.6),bow=1.8,k=1.6,w=40,h=32,tint=(.74,.77,.85))
for i,(a,b) in enumerate([(167.4,191.4),(192,214.6)]): put('tile%d'%(i+9),W,(a,232.6,b,252.6),bow=1.8,k=1.6,w=40,h=32,tint=(.76,.79,.87))
put('cap0',T,(162,202.2,180.4,210.6),k=2.2,tint=(.86,.90,.99)); put('cap1',T,(182.6,202.2,200.4,210.6),k=2.2,tint=(.86,.90,.99))
# stones: the town center's wall of boulders and the shrine's of squared ones, each whole; courses, corners, what a post stands on
put('wall0',T,(1040.6,405,1267.6,405,1289.6,469,1017.4,469),k=1.35); put('wall1',O,(1050,407,1275,407,1286.6,463,1037.6,463),k=1.6)
for n,a in dict(base0=(481,433.8,507.6,452.8),base1=(509.8,433.8,550.6,452.8),base2=(552.8,433.8,580.4,452.8)).items(): put(n,B,a,k=1.7)
put('base3',B,(1072.8,439.4,1097.4,458),k=1.7); put('foot0',H,(77.6,443,100.2,459.4)); put('foot1',H,(135.4,442.8,157.6,459.6)); put('foot2',A,(317.6,426.2,349.6,449.6),k=1.6)
for n,a in dict(q0=(110.6,395.6,129.4,395.6,129.4,421,108.2,421),q1=(114.8,381,130.4,393.6),q2=(102.6,423,130.4,423,130,456.4,99,456.4),q3=(254.8,395.6,272.4,395.6,275.2,420.6,255.6,420.6),q4=(93.8,458,128,458,128,485.6,89.6,485.6),q5=(133,419.4,156,437.4),q6=(256.2,457,289.2,457,293.4,485.6,256.2,485.6),q7=(258,423,278.6,423,282.6,453.8,258,453.8)).items(): put(n,W,a,k=1.8)
put('step',T,(164.4,461.6,261.6,474),k=1.8); put('step2',T,(168.6,451.4,257.6,459.8),k=1.8); put('cheek',T,(141,440.2,165.6,455.6),k=2); put('stone2',C,(282,444.4,322,457.6),k=2); put('top',T,(1136,434,1168,454),k=1.7,tint=(1.24,1.21,1.17))
# walls
put('plaster',B,(459,340,493.6,379.4),k=1.8); put('board',A,(1083,400,1166,417.6),k=1.8); put('redboard',B,(510.4,391.4,608.4,424.4),k=1.5,**RED); put('redwall',B,(1054.8,380.6,1099.2,437),k=1.6,**RED); put('slats',H,(467.4,391.8,536.4,430.4),k=1.7); put('lattice',A,(1046.4,322.6,1139,386.6),k=1.4)
put('slit2',B,(528,344,539.6,370.8),k=2.6); put('hole',B,(1076.8,353.6,1089.2,368),k=2.4)
# wood, plain and lacquered in the seat's colour, black
put('beam0',H,(473.4,453.6,617,463.2),k=1.8); put('beam1',H,(110,313,204,318.9),k=2.2); put('beam2',B,(510,328.6,614,337.2),k=1.8); put('fascia',H,(104,249,326,252.8),k=2); put('post',H,(448.8,362,464.4,446),k=1.8,turn=True); put('post2',A,(321.8,343.4,340.2,413.8),k=1.6,turn=True); put('joist',H,(467.8,252.6,479.4,263),k=2)
put('red0',O,(147,277.4,192,295.4),k=2,**RED); put('red1',O,(240.4,277.4,283.6,295.4),k=2,**RED); put('redpost',O,(119.2,299,144.4,343),k=2,**RED)
# doors
put('gate',T,(167.2,390.4,258.4,438.8),k=1.8,gilt=True); put('gate2',W,(156.8,395,227.4,486),k=1.7,gilt=True); put('fgate',G,(179.6,340,257,406),k=1.6,gilt=True)
# gilt, steel, straw, thatch and the rest
put('gold',A,(321.8,416.6,343.4,423.8),k=2.6,gilt=True); put('boss',A,(91.6,306.6,105.8,320.8),k=2.8,gilt=True); put('plaque',S,(222.2,239.6,235.8,263.4),k=2.4,gilt=True,line=[.5,0,1,.28,1,1,0,1,0,.28]); put('spear',K+'03_barracks',(76.6,333,86,368),k=2); put('iron',K+'06_farm',(104,404.6,128,417),k=1.8); put('straw',K+'03_barracks',(332,386,355.6,420),k=1.8); put('hay',S,(334,428.4,372,455),k=1.8)
put('thatch0',M,(1100,263.6,1160,291),k=1.7); put('thatch1',M,(1108,290.8,1170,334.6),k=1.7); put('brush',M,(1090,326,1166,337.4),k=1.7)
put('saddle',S,(330,378.6,373,414),seat=True,gilt=True,k=1.9,line=[.05,.14,.14,.03,.86,.03,.96,.18,.96,.60,.85,.81,.66,.90,.55,.95,.42,.88,.20,.96,.12,.55,.03,.28])
Q='Ages/Romans'; put('shelf',Q,(1198.4,2288,1255,2326),k=2.2,f=1)
# what is painted (paint.py, paintyamato.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('dial','rollend','paper')},**{n:getattr(Y_,n) for n in ('disc','ball','shoji','koshi','grid','gates','gate3','gate4','noren','swag','band','banner','pennon','tassel','shime','shide','bark0','bark1','bark2','capEnd','gegyo','glow','blade','hilt','target','fletch','jar','water','rice','rice2','fox','foxhead','foxear','shachi','fin','moon','dark','nook','shield','sol','reed','black')}}
# The horses in the stables: the front of those the riders have, in these coats (cut.py takes their painting from units/<people>.webp).
COATS=('','palomino')
