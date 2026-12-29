# Where the parts of the Greeks' buildings lie on their cards, in the cards' own pixels.
# f: how many of the house card's pixels one of this card's is worth, by the size the building has in the game.
H,T,B,A,S,W,C,M,O,G=['Cards/Greeks/GRE-B'+n for n in ('02_house','01_town_center','03_barracks','04_archery_range','05_stable','07_tower','08_academy','09_temple','10_akropolis','06_farm')]; X='Ages/Greeks'; WIDTH=1024
SIZE={H:.9,T:1.9,B:1.45,A:1.2,S:1.3,W:1.2,C:1.32,M:1.5,O:2.4,G:1.28}; BLUE=(-172,-112)
P=PARTS={}
def put(n,card,at,**o): P[n]={'card':card,'at':at,'f':SIZE.get(card,1),**o}
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import paint,paintgreek as G_; from early import early,MADE as FIRST; early(put)
for n in ('target2','tuft','stele'): P.pop(n,None)
# tiles: the undermost rows of the academy's side and the archery range's front, one by one
for i,(a,b) in enumerate([(452,475),(475.4,500),(500.6,524.2),(524.6,551),(551.4,578),(578.4,602.6)]): put('tile%d'%i,C,(a,248.4,b,265.6),bow=2.6,k=1.6,w=40,h=28)
for i,(a,b) in enumerate([(176.6,206),(206.6,238),(238.4,269.4),(269.8,299),(145.8,176)]): put('tile%d'%(i+6),A,(a+1,241,b-1,260.6),bow=2.4,k=1.6,w=40,h=28)
put('cap0',C,(495.6,211.4,514.6,221.4),k=1.8); put('cap1',C,(538.6,211.4,567.2,221.4),k=1.8); put('capEnd',T,(198.6,190.4,212.4,204.6),k=2)
# stones
for n,a in dict(q0=(110.8,352.4,128.4,370.4),q1=(107.8,394.2,124.8,415.6),q2=(112.6,331.8,136.4,350.6),q3=(242.8,352,258.6,370.2),q4=(108.8,373.2,132.2,392.6),q5=(245.8,394,262.8,415.4),q6=(234.8,331.8,257.2,349.6),q7=(238,373.2,260.8,391.6),
    jamb0=(146,395.4,158.6,414.4),jamb1=(146,417.6,158.8,438.4),jamb2=(210.8,417.6,223.8,438.4),vous0=(157.4,377.6,173.6,371,176.8,385.4,166.8,389),vous1=(175.8,370.6,195,370.6,193.4,385.4,177.6,385.4),vous2=(196.8,371,213,377.6,205.6,389,193.8,385.4)).items(): put(n,W,a,k=2)
for n,a in dict(base0=(65.6,435,108,467),base1=(622.8,435.6,663.6,466),base2=(437,442.6,483,466),base3=(209,442.6,252.6,466.6),rim0=(163,180.8,196.8,198.6),rim1=(199.4,180.8,283.6,198.6),rim2=(286,180.8,313.4,198.6),sill=(216.6,207,263,216.2),stair0=(523,303.4,552.4,319.4),stair1=(482.4,349.8,510,366.4)).items(): put(n,H,a)
put('crown',T,(416,259.4,478,273),k=2.2); put('crest',T,(478,301.4,556,316.4),k=2.2); put('slab',M,(96,302.6,310,309.2),k=1.8); put('step',T,(132,436.2,283,445),k=1.8); put('step2',C,(108,441,328,452.4),k=1.6); put('stone2',B,(1050,412,1086,450),k=1.6)
# walls
put('plaster',S,(1147,322,1258,404),tint=(1,.975,.90)); put('plaster2',T,(1090,328,1228,380),k=1.7,tint=(1,.975,.91)); put('top',S,(1149,326,1256,400),k=1.2,tint=(.98,.93,.83)); put('mwall',O,(1129,322,1180,398),k=2.2); put('mstep',O,(1032,427.4,1254,445),k=1.8)
# wood
put('beam0',G,(454.4,363.4,539,374.6),k=1.8); put('beam1',G,(453.6,339,539,350.4),k=1.8); put('beam2',W,(493,290,645,302),k=1.7); put('fascia',A,(108,264.6,350,268),k=1.8); put('post',A,(612,268,630.4,410),k=1.5,turn=True); put('joist',A,(215.6,270.4,233.4,286))
put('door',H,(127.4,353.6,189.4,451.6),seat=BLUE,gilt=True); put('shutter',H,(201.6,217.6,221.6,256.4),k=1.8); put('window',H,(224,219.6,256.8,255.4),k=1.7); put('slit',H,(518.4,217.8,544.2,248),k=1.7); put('gate',T,(168.6,341,244,426),k=2,gilt=True); put('gates',B,(161,324,270.4,427.4),k=1.5,gilt=True); put('gate2',W,(160,387.6,209.6,458),k=1.7,gilt=True); put('gate3',M,(175.4,343.4,230.4,415.4),k=1.8,gilt=True); put('gate4',O,(192.4,338,226.6,408.6),k=2.2,gilt=True); put('half',S,(121,371.4,235,438),k=1.5)
put('slit2',T,(98.8,282,109.4,306),k=2.2); put('archw',S,(528.2,308,556.6,345.4),k=1.8)
# gilt, iron, straw, fire and the rest
put('gold',T,(109,321.4,132,326),k=2,gilt=True); put('ball',W,(177.4,161.4,192,176),k=2,gilt=True); put('spear',B,(76.6,333,86,368),k=2); put('iron',G,(104,404.6,128,417),k=1.8); put('straw',B,(332,386,355.6,420),k=1.8); put('hay',S,(286,360.6,332,378),k=1.6); put('water',S,(297,413,344,418),k=2);
put('fletch',A,(290.6,343.4,302.4,358),seat=BLUE,k=1.8); put('saddle',S,(489.4,369.4,530,410.6),seat=BLUE,k=1.7,line=[.07,.14,.55,.10,.96,.16,.93,.45,.93,.72,.72,.94,.45,.98,.22,.86,.14,.6]); put('book',C,(204.8,376.6,240,376.6,244.6,393.6,199.4,393.6),k=2.6); put('owl',C,(199.4,226.6,240.6,274.4),k=2.6,gilt=True,cutout=('gilt',34)); put('volute',C,(62.4,257,90.4,283),k=2)
put('fgate',G,(161.4,331.6,254.6,409.4),k=1.6,gilt=True); put('fcap',G,(59,319,97.6,337.6),k=1.8); put('dark',S,(168.6,309,182,336))
R='Cards/Romans/ROM-B06_farm'; put('wheat',R,(216,294,249,334),k=1.8,f=1.28,line=[.48,.02,.6,.18,.82,.1,.8,.3,1,.25,.86,.58,.9,.7,.73,.9,.6,1,.38,1,.18,.86,.05,.6,.12,.52,0,.25,.2,.28,.16,.08,.36,.2])
# the Bronze Age
Q='Ages/Romans'; put('inner',Q,(1212,1956,1262,1980),k=2.2,f=1); put('shelf',Q,(1198.4,2288,1255,2326),k=2.2,f=1); x0,y0=1005*1840/1700,2*1022.5+370*1840/1700; z=lambda a,b,c,d:(x0+a/2.25,y0+b/2.25,x0+c/2.25,y0+d/2.25); put('horsehead',X,z(246,180,342,288),k=2.8,f=1,tint=(1.30,1.10,.74),gilt=True,line=[.288,.00423,.352,.0803,.419,.0888,.443,.0381,.481,.0211,.557,.101,.59,.186,.645,.123,.757,.186,.862,.317,.921,.455,.933,.567,.905,.74,.869,.708,.869,.85,.681,.926,.481,.968,.319,.964,.343,.846,.419,.687,.438,.605,.324,.628,.229,.681,.145,.721,.0571,.677,.0143,.609,.0238,.545,.121,.412,.2,.3,.229,.228,.271,.144])
# what is painted (paint.py, paintgreek.py)
MADE={**FIRST,**{n:getattr(paint,n) for n in ('dial','rollend','paper','marble','bronze','coal')},**{n:getattr(G_,n) for n in ('key','key2','keyplate','flute','flute2','sun','aspis','shield2','target','target2','clay','pot','leaf','pedb','sprig','palm','wing','griffin','curl','banner','banner2','cloth','drape','weft','mslab','nook','tablet2')},'band':G_.blue}
# The horses in the stables: the front of those the riders have, in these coats (cut.py takes their painting from units/<people>.webp).
COATS=(('','roman'),'palomino')
