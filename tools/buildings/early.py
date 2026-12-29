# What the first two ages are made of, the same for every people: poles, rope, hides, thatch, wattle, field stones, soil.
# Cut from the overview of the ages (Ages/<People>.png), whose buildings are drawn smaller than on the cards.
import paint
def early(put,card='Ages/Romans'):
    E=lambda n,at,k=2.6,**o: put(n,card,at,k=k,**{'f':1,**o})
    # wood: a pole with its bark on, where it was cut, a pointed stake, boards
    E('pole',(507.5,1712,523.5,1774)); E('pole2',(803,1990,823,2062)); E('logEnd',(876,1975.6,893,1995)); E('tip',(556.5,1074,577.5,1100.5),tint=(.95,.86,.70)); E('board',(912,1038,962,1013,962,1033,912,1061))
    E('deck',(441,1598,463,1604,463,1613,441,1607)); E('deckTop',(466,1586,500,1596,484,1605,452,1595))
        # hides, light, dark and between, their lower edge torn; a shaggy fur
    E('hide0',(492,330,520,330,534,378,482,378),tint=(.97,.93,.87)); E('hide1',(505,428,548,440,574,476,510,480)); E('hide2',(518,1040,600,1006,622,1036,532,1078)); E('hide3',(600,1006,518,1040,532,1078,622,1036),tint=(.90,.82,.72)); E('fur',(530,955,574,930,596,990,574,998))
    # thatch: an upper and a lower course, dark where the one above lies on it
    E('thatch0',(854,626,902,626,914,682,846,682),tint=(.97,.89,.76)); E('thatch1',(850,682,914,682,918,738,846,738),tint=(.97,.89,.76));
    E('cask',(826,2032,846,2066))
    E('sheaf',(1243,1339,1291,1411),line=[0.016,0.332,0.167,0.384,0.163,0.306,0.219,0.193,0.337,0.274,0.406,0.205,0.444,0.222,0.441,0.095,0.507,0.135,0.583,0.008,0.693,0.104,0.771,0.031,0.931,0.139,0.941,0.269,0.918,0.361,0.979,0.396,0.802,0.662,0.771,0.815,0.693,0.822,0.663,0.674,0.597,0.685,0.497,0.801,0.493,0.963,0.398,0.988,0.34,0.708,0.302,0.957,0.215,0.94,0.189,0.749,0.05,0.598,0.219,0.674,0.016,0.494,0.186,0.544])
    E('rock',(530,482,566,506)); E('flint',(349,976,367,1019),cutout=('card',10)); E('hay2',(896,2620,936,2658)); E('trough',(862,2701,931,2713,931,2733,865,2723)); E('stump',(820,2394,863,2414)); E('stumpTop',(820,2368,864,2396)); E('mat',(442,1082,490,1082,496,1112,436,1112))
    E('soil',(392,1330,508,1262,520,1282,404,1350)); E('sprout',(777,1313,805,1345),line=[.12,.38,.3,.56,.39,.5,.42,.07,.55,.42,.57,.6,.72,.42,.9,.33,.78,.62,.62,.92,.5,.97,.4,.92,.26,.7]); E('tuft',(847,557,914,597),cutout=('card',26))
    # what stands in and round them
    put('planks','Cards/Romans/ROM-B03_barracks',(177,390.5,192.4,431),k=2.6,f=1); E('stele',(818,2254,885,2340),line=[.02,1,.04,.62,.08,.36,.2,.15,.36,.06,.55,.02,.72,.07,.84,.2,.93,.42,.96,.7,.96,1]); E('stone',(831,2343,857,2357)); E('target2',(915,1979.6,995,2064));
# ... and what is painted after them (paint.py), made when the rest is cut.
MADE={'stall':paint.stall,'stallside':paint.stallside,'rope':paint.rope,'wattle':paint.wattle,'tablet':paint.tablet,'clay':paint.clay}
