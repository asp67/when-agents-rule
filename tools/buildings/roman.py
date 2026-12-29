# Where the parts of the Romans' buildings lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Romans/ROM-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_colosseum','06_farm')]; WIDTH=1024
SIZE={H:1,T:2.12,B:1.51,A:1.28,S:1.35,W:1.28,C:1.45,M:1.62,O:2.5,G:1.28}
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint; from early import early,MADE as FIRST; early(put)
# tiles: the undermost row, one by one, their arched edges laid straight
for i,(a,b) in enumerate([(110.8,136.7),(136.7,161.7),(161.7,187.2),(187.2,212.2),(212.2,237.5),(237.5,261.7)]): put('tile%d'%i,H,(a,205.6,b,222.2),bow=2.3,k=1.6,w=40,h=28)
for i,(a,b) in enumerate([(460.8,483.3),(483.3,504.2),(504.2,526.7),(526.7,550.8),(550.8,575)]): put('tile%d'%(i+6),H,(a,205.6,b,222.2),bow=2.3,k=1.6,w=40,h=28)
put('cap0',H,(184.6,167.6,208.8,178.4),k=1.8); put('cap1',H,(209.6,167.6,229.8,178.4),k=1.8); put('capEnd',H,(62.5,214.5,75,225))
# stones
for n,a in dict(q0=(432.8,242,453.6,263.6),q1=(432.8,283.4,453.4,303.2),q2=(432.8,323.6,463.6,344.8),q3=(432.8,347,452.4,369.4),q4=(609.8,265.6,638,281.4),q5=(619.8,283.4,638,303),q6=(608.2,322.4,638.4,345),q7=(619.8,242,638,263.4),
    base0=(425,445.6,468,479.4),base1=(71.4,446,113,479.4),base2=(284,446,325,479.4),jamb0=(147,406.2,162.2,434),jamb1=(236,435.4,251,457),jamb2=(142,459,163.4,479.4),
    lintel=(162,238.6,236.6,246.4)).items(): put(n,H,a)
for n,a in dict(s0=(76.8,336.2,95.4,352.2),s1=(74.6,353.8,97.8,367.8),s2=(69.2,392.8,92.2,412.2),s3=(67.4,413.6,91.8,429.8),s4=(60,438.6,92.2,466.6)).items(): put(n,B,a,k=1.6)
for n,a in dict(ashlar=(64.8,400.6,142,441.2),merlon=(202.2,277.8,221.8,288.4),cornice=(137.4,300.4,169,308.4)).items(): put(n,T,a,k=2)
# walls
put('plaster',H,(752,318,868,430),tint=(1,.97,.90)); put('band',H,(764,440,884,477),seat=True,whole=True); put('plaster2',T,(1116,318,1226,384),k=1.6,tint=(1,.97,.91)); put('top',T,(1122,322,1220,380),k=1.4,tint=(.98,.94,.86)); put('step',C,(146.6,422.8,250,431.8),k=1.8); put('slab',C,(150,282.4,262,289.6),k=1.8); put('gold',B,(206,297,214,303),k=2,gilt=True); put('drum',T,(188,247,239,277),k=1.8)
# wood
put('beam0',H,(88,290.4,165.6,297.8)); put('beam1',H,(86.6,328.8,166,343.8)); put('beam2',B,(152,345.6,286.6,357.4)); put('fascia',H,(424,226.8,644,231.6)); put('post',H,(504,385,519.2,465),k=2,turn=True); put('joist',H,(83.6,232.4,94.8,240.6))
put('door',H,(163.4,376,234.6,473)); put('shutter',H,(136.4,246.8,167.2,288.4)); put('shut2',H,(505.4,248.8,573.6,306.6)); put('window',H,(170.4,248,230.6,288.2)); put('gates',B,(170.4,359.4,268.8,463.4))
put('gate',T,(170.8,340,256,415.2),k=2,gilt=True); put('crate',H,(528,411,564.6,438.6)); put('barrel',H,(567.8,428,614.6,478.8)); put('sack',H,(526,439.4,568,479.4))
# openings with their stone rims
put('slit',H,(1121,250,1170,322)); put('slit2',T,(98,278.4,114.4,312.4),k=2); put('slit3',B,(181.2,237.8,198.2,261.8),k=1.8)
# cloth, gilt and the rest
put('banner',H,(167.2,288.6,231.2,363),seat=(-22,22),gilt=True); put('banner2',T,(97.8,329,136.2,395.6),k=2,twin='r',seat=(-22,22),gilt=True); put('banner3',B,(108,309,144.4,377.4),k=1.8,seat=(-22,22),gilt=True); put('carpet',T,(176.2,440.8,250.4,453),k=1.6,seat=(-22,18),gilt=True)
put('eagle',T,(166.6,291,257.4,331),k=2,gilt=True); put('lion',T,(195.8,356.4,230.4,401.4),k=2,gilt=True); put('arms',B,(168.8,280.8,267.8,346.4),k=1.6,gilt=True); put('shield',B,(197.8,291.2,241.8,335.4),k=1.6,gilt=True)
put('ball',T,(307.4,209.2,319,220.8),k=2,gilt=True); put('dome',T,(200,215,227,239),k=1.8); put('pot',H,(390.4,271.6,420.6,289)); put('leaf',H,(400,258.4,408,270.6)); put('spear',B,(97,378,108.4,401.4),k=1.8); put('straw',B,(306.4,400.4,333.6,435.6),k=1.8)
# the archery range, the stable, the tower
put('target',A,(95.6,358.6,162.4,428.4),twin='l',k=1.6); put('fletch',A,(326.6,366.4,337,385.6),seat=(-22,18),k=1.6); put('banner5',A,(206.4,303.6,252.4,355),seat=(-22,22),gilt=True); put('panel',A,(1121,335,1190,410))
put('dark',S,(227,318.4,236,330)); put('half',S,(172.8,373.4,287.6,431.6),k=1.4); put('lintel2',S,(153.8,297.8,310.6,315.2)); put('hay',S,(1540,349,1562,375),k=1.6); put('saddle',S,(339.4,369.6,382.8,407.6),seat=(-22,18),gilt=True,k=1.6,line=[.2,.06,.93,.06,.95,.4,.84,.74,.63,.86,.44,.78,.34,.45,.3,.3]); put('water',S,(93,399.8,115,403.8),k=2)
for n,a in dict(vous0=(174.4,404,186.6,397.8,189.6,409,180.4,413.4),vous1=(189.4,397,204.2,397,202.2,408.6,191.2,408.6),vous2=(207.4,397.6,219.4,403.8,213.2,413.6,204.6,409)).items(): put(n,W,a,k=2)
put('pennant',W,(199.4,162.6,279.4,191.6),seat=(-22,20),gilt=True,k=1.6,cutout=('card',16))
# the academy, the temple, the colosseum
put('column',C,(157.4,289.4,185.4,392),seat=(-22,14),k=1.4,twin='r'); put('archw',C,(93.4,301.4,126.6,358.6),k=1.8); put('gates2',C,(183.4,315.4,237,388),k=1.6)
put('pillar',M,(137.8,307.8,166.4,425),k=1.4,twin='r'); put('flame',M,(177.6,174.6,218,206.4),k=1.8,cutout=('gilt',22)); put('bowl',M,(176,206,220,227.4),k=1.6,gilt=True); put('frieze',M,(1132,276,1228,306.4),k=1.4); put('gate3',M,(166.8,337,227.2,421),k=1.5); put('course',M,(1106,448,1254,469.4),k=1.2)
put('bay',O,(1136.9,231,1191.6,281),k=2.6); put('ledge',O,(1080,285.4,1210,298.4),k=1.4); put('wreath',O,(170.8,272.6,234.2,327.4),k=1.8,gilt=True,cutout=('gilt',40)); put('gate4',O,(172.4,348.4,231.4,441.4),k=1.5); put('banner7',O,(125.4,313.4,155.6,387.4),k=2,seat=(-22,20),gilt=True); put('sand',O,(1440,282,1500,310))
# the farm
put('fpost',G,(1019.8,331,1042.6,402),k=1.8,seat=(-22,13)); put('fcap',G,(57.4,315.8,96,337.6),k=1.6); put('fgate',G,(159,332.6,262,407),k=1.5); put('wheat',G,(216,294,249,334),k=1.8,line=[.48,.02,.6,.18,.82,.1,.8,.3,1,.25,.86,.58,.9,.7,.73,.9,.6,1,.38,1,.18,.86,.05,.6,.12,.52,0,.25,.2,.28,.16,.08,.36,.2]); put('jar',G,(309,367,346,413),k=1.6); put('iron',G,(84,396,117,413),k=1.6)
# the first ages
X='Ages/Romans'; put('rag',X,(592.5,335,636,322,639,378,596,391),k=2.4,seat=(-22,20),gilt=True,line=[0,0,.5,.05,1,0,1,.86,.88,.84,.8,.95,.66,.98,.55,.88,.42,.9,.3,1,.16,.94,.08,.98])
put('rag2',X,(823,392,875,398,875,454,824,446),k=2.2,seat=(-22,20),gilt=True); put('cloth',X,(782,1006,808,1013,806,1062,781,1055),k=2.4,seat=(-22,20),gilt=True)
# the Bronze Age
put('inner',X,(1212,1956,1262,1980),k=2.2); put('horsehead',X,(1181,2537,1224,2578),k=2.6,line=[0.28,0.073,0.33,0.126,0.4,0.042,0.51,0.105,0.7,0.22,0.825,0.393,0.9,0.576,0.94,0.785,0.935,0.901,0.84,0.869,0.8,0.974,0.4,0.974,0.43,0.838,0.5,0.597,0.42,0.628,0.3,0.691,0.21,0.806,0.15,0.827,0.05,0.785,0.03,0.681,0.11,0.565,0.19,0.366,0.25,0.251,0.31,0.199]); put('trough2',X,(1265,2685,1326,2696,1325,2716.6,1266,2707.6),k=2.2); put('shield2',X,(1228.4,1076.4,1257.6,1117.6),k=2.6,w=90,h=104,twin='l',seat=(-22,18),gilt=True); put('target3',X,(1198.4,1980.4,1239,2025.4),k=2.4); put('shelf',X,(1198.4,2288,1255,2326),k=2.2); 
# what is painted (paint.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('scutum','dial','rollend','paper','marble','bronze','bust','stud','coal','vault')}}
# The horses in the stables: the front of those the riders have, in these coats (cut.py takes their painting from units/<people>.webp).
COATS=('','palomino')
