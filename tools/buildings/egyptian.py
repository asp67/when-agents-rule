# Where the parts of the Egyptians' buildings lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Egyptians/EGY-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_pyramid','06_farm')]; WIDTH=1024
SIZE={H:.9,T:1.75,B:1.3,A:1.22,S:1.22,W:1.1,C:1.32,M:1.5,O:2.4,G:1.28}; BLUE=(-166,-100); WARM=(1.07,1.0,.86)
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintgreek as G_,paintegypt as E_; from early import early,MADE as FIRST; early(put)
P.pop('stele',None)
# sandstone, stone by stone, each cut along the middle of its joints: feet, walls, caps, battlements; glazed ones in turquoise and in the seat's blue; the pyramid's pale casing
for n,a in dict(base0=(481.6,428.6,520.8,451.6),base1=(520.8,428.6,561,451.6),base2=(1024.4,426,1055.2,451),base3=(1273.4,426,1304.6,451),st0=(1118.6,335,1167.4,360),st1=(1167.4,335,1208,360),st2=(1151.4,360,1188,383.4),st3=(1092.6,360,1151.4,383.4),st4=(1139,383.4,1181.6,407),st5=(1181.6,383.4,1218.6,407),st6=(486.6,290.4,533,320.6),st7=(486,320.6,536,351.6),st8=(506.6,351.6,542,379.6),st9=(484.6,379.6,524.2,407.4),st10=(599.6,375.4,647.6,403.6),
    slab0=(1067.4,275.6,1088,288.6),slab1=(1240,275.6,1278,288.6),sill0=(1093,310.8,1149.6,321.6),sill1=(1149.6,310.8,1187.4,321.6),mer0=(1095.6,294.4,1111,310.6),mer1=(1127,294.4,1143.6,310.6),step0=(146,444,183,452.6),step1=(152,431.6,184,441),teal0=(484,411,558,428),teal1=(1119.4,407.4,1149.4,420),teal2=(1149.4,407.4,1194,420),teal3=(1053,411,1088,426)).items(): put(n,T,a,k=2,**({} if n[:4]=='teal' else {'tint':WARM}))
for n,a in dict(blue3=(1093.4,421.6,1142.4,442),blue4=(1142.4,421.6,1185.6,442)).items(): put(n,T,a,k=2,seat=BLUE,whole=1)
for n,a in dict(blue0=(525.4,407.6,563.6,437),blue1=(563.6,407.6,591.6,437),blue2=(591.6,407.6,625,437),teal4=(538,380,614,395.2),pale0=(489,356.6,550.6,380),pale1=(550.6,356.6,602.6,380),pale2=(515.4,318,579,356.6)).items(): put(n,O,a,k=2 if n[0]!='p' else 1.6,**({'seat':BLUE,'whole':1} if n[0]=='b' else {}))
put('obelisk',T,(101.6,318,117.6,402),k=2); put('jamb1',W,(154,444,171,461),k=2,tint=WARM)
# plaster, gold, wood, blue wood
put('plaster',H,(502,345,610,400),tint=WARM); put('top',H,(520,345,600,395),k=1.2,tint=(1.05,.99,.86)); put('gold',T,(177,328,271,334.6),k=2.6,gilt=True); put('ball',W,(192,158.6,208,174.6),k=2.4,gilt=True)
put('fascia',A,(508,365,620,369.4),k=1.8); put('beam0',A,(508,365,620,373.4),k=1.8); put('beam1',G,(440,329,522,341.4),k=1.8); put('post',G,(153,352,168,406),k=1.8,turn=True); put('bbeam',H,(150,328.8,226,337.2),k=2.4,seat=BLUE,whole=1); put('bpost',H,(341,385,353,428),k=2.4,seat=BLUE,whole=1,turn=True); put('joist','Cards/Greeks/GRE-B04_archery_range',(215.6,270.4,233.4,286),f=1.2)
# doors and what hangs on walls
put('door',H,(169,342,208,414.6),k=2.4,gilt=True); put('gate',T,(186.6,338,260,412),k=2,gilt=True); put('gates',B,(183,335.6,285.4,443.6),k=1.7,gilt=True); put('gate2',W,(175,422.6,226.6,488),k=2.2,gilt=True); put('gate3',C,(185,323,244,397.4),k=2,gilt=True); put('half0',S,(130,371,190.6,432.6),k=2,gilt=True); put('half1',S,(215,371,273.4,432.6),k=2,gilt=True); put('slit2',W,(195.8,329.4,205.4,361.4),k=2.6); put('fgate',G,(170,331.4,242,406.6),k=1.8,gilt=True)
put('spear',B,(83,357,93.6,384),k=2.6); put('iron',G,(276,406.6,292,414.4),k=2.6); put('straw',B,(352,384,378,420),k=2); put('hay',S,(1560,322,1598,352),k=2); put('stone2',S,(574,406,640,424),k=1.8); put('water','Cards/Greeks/GRE-B05_stable',(297,413,344,418),k=2); put('fletch',A,(303.8,336,312.6,350),seat=BLUE,k=2.6); put('dark',S,(134,318,152,350))
R='Cards/Romans/ROM-B06_farm'; put('wheat',R,(216,294,249,334),k=1.8,f=1.28,line=[.48,.02,.6,.18,.82,.1,.8,.3,1,.25,.86,.58,.9,.7,.73,.9,.6,1,.38,1,.18,.86,.05,.6,.12,.52,0,.25,.2,.28,.16,.08,.36,.2])
# the Bronze Age: boards in the shade, a carved horse's head
put('inner','Ages/Romans',(1212,1956,1262,1980),k=2.2,f=1); x0,y0=1005*1840/1700,2*1022.5+370*1840/1700; z=lambda a,b,c,d:(x0+a/2.25,y0+b/2.25,x0+c/2.25,y0+d/2.25); put('horsehead','Ages/Greeks',z(246,180,342,288),k=2.8,f=1,tint=(1.16,1.02,.80),line=[.288,.00423,.352,.0803,.419,.0888,.443,.0381,.481,.0211,.557,.101,.59,.186,.645,.123,.757,.186,.862,.317,.921,.455,.933,.567,.905,.74,.869,.708,.869,.85,.681,.926,.481,.968,.319,.964,.343,.846,.419,.687,.438,.605,.324,.628,.229,.681,.145,.721,.0571,.677,.0143,.609,.0238,.545,.121,.412,.2,.3,.229,.228,.271,.144])
# what is painted (paint.py, paintgreek.py, paintegypt.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('dial','rollend','paper','coal')},'target':G_.target,'band':G_.blue,**{n:getattr(E_,n) for n in ('ban0','ban1','ban2','lin0','lin1','lin2','lin3','lin4','linen','fan','wings','wings2','disc','cap','cap2','cap3','shaft','shaft2','pave','bundle','cav','runner','jar','jar1','jar2','stele','bowl','shield','relief','blanket','frond','trunk','dates','reeds','shade','weft','point')},**{'tile%d'%i:E_.tile(i) for i in range(11)}}
# The horses in the stables: the front of those the riders have, in this coat (cut.py takes its painting from units/<people>.webp).
COATS=(('','roman'),)
