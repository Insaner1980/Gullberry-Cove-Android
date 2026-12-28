import type { Point } from './island.ts'

/** Something an islander asks for. When it is done, the mended find stands at `at`. */
export type StoryDef = { find: string; sets: number; at: Point; ask: string; thanks: string }
export type PersonDef = { id: string; name: string; trade: string; at: Point; size: number; stories: readonly StoryDef[] }

/** In the order in which they ask. The first story brings each of them back to the island. */
export const PEOPLE: readonly PersonDef[] = [
  { id: 'otto', name: 'Otto', trade: 'the boat builder', at: [452, 712], size: 46, stories: [
    { find: 'bell', sets: 2, at: [500, 694], ask: 'I would come home, but in the fog I cannot find the jetty. Could you look for a bell?', thanks: 'I heard it from far out at sea and rowed straight home. It is good to be back.' },
    { find: 'float', sets: 4, at: [352, 690], ask: 'My nets sink like stones. A few glass floats would keep them up.', thanks: 'The nets float again. My grandfather blew glass like this, you know.' },
    { find: 'lifebuoy', sets: 4, at: [548, 712], ask: 'The young ones want to learn to row. First I want a lifebuoy by the water.', thanks: 'Now they may row as much as they like. I shall sit here and pretend not to worry.' },
  ] },
  { id: 'saga', name: 'Saga', trade: 'the sauna keeper', at: [1172, 712], size: 45, stories: [
    { find: 'basket', sets: 2, at: [1092, 694], ask: 'A sauna without firewood is only a small dark room. Do you have a basket to carry it in?', thanks: 'The stove is warm and the door is open. Come in when you are done for the day!' },
    { find: 'pail', sets: 4, at: [1262, 716], ask: 'Somebody has to throw water on the stones. A pail would help.', thanks: 'Hear that hiss? There is no better sound on the whole island.' },
    { find: 'mittens', sets: 4, at: [1016, 706], ask: 'After the sauna I swim, also in winter. It is my hands that get cold.', thanks: 'Mittens and a swimsuit. The seal has never seen anything like it.' },
  ] },
  { id: 'viola', name: 'Viola', trade: 'the gardener', at: [416, 494], size: 45, stories: [
    { find: 'can', sets: 3, at: [296, 520], ask: 'The greenhouse is still standing! I only need a watering can to begin.', thanks: 'The first seeds are in the ground. In a week you will not know this place.' },
    { find: 'spade', sets: 4, at: [345, 566], ask: 'I am digging new beds with a soup spoon. It takes a while.', thanks: 'Three beds before lunch! The spoon may go back to the soup.' },
    { find: 'vase', sets: 6, at: [388, 462], ask: 'There are so many flowers now that I run out of places to put them.', thanks: 'Lupins on every windowsill. People have started to stop and smell them.' },
  ] },
  { id: 'bruno', name: 'Bruno', trade: 'the baker', at: [878, 556], size: 46, stories: [
    { find: 'biscuit', sets: 4, at: [918, 566], ask: 'I still have the recipe for the island biscuits. What I do not have is a tin.', thanks: 'The oven is hot, the tin is full, and the café is open again!' },
    { find: 'kettle', sets: 4, at: [744, 566], ask: 'Everybody asks for tea with their bun. A kettle, please, before they ask again.', thanks: 'It whistles in the same note as Magnus. We cannot tell them apart.' },
    { find: 'teacup', sets: 6, at: [790, 572], ask: 'Eleven guests and four cups. They are taking turns.', thanks: 'A cup for everyone. Now they stay until evening and tell stories.' },
  ] },
  { id: 'pip', name: 'Pip', trade: 'the scout', at: [512, 306], size: 37, stories: [
    { find: 'birdhouse', sets: 4, at: [372, 268], ask: 'I am going to live in the pines! The birds need somewhere to live too.', thanks: 'A blue tit moved in after ten minutes. I counted!' },
    { find: 'toyboat', sets: 4, at: [540, 360], ask: 'The stream goes all the way to the sea. I need a boat that is small enough to try it.', thanks: 'It went under the bridge and around the rock! Otto says it is well built.' },
    { find: 'sled', sets: 6, at: [462, 300], ask: 'When the snow comes I want to be ready. Is there a sled anywhere?', thanks: 'I have tried it on the grass already. It works, but only once.' },
  ] },
  { id: 'hilda', name: 'Hilda', trade: 'the knitter', at: [744, 432], size: 42, stories: [
    { find: 'chair', sets: 4, at: [788, 410], ask: 'My house is as I left it, but my chair is gone. I cannot knit standing up.', thanks: 'There. I can see the whole village from here, and the village can see me.' },
    { find: 'sweater', sets: 4, at: [650, 424], ask: 'I knitted a sweater for everyone here once. I would like to see what is left of them.', thanks: 'Only the elbows were worn. They have been used, and that is what they are for.' },
    { find: 'accordion', sets: 6, at: [700, 446], ask: 'Do not tell anyone, but I used to play the accordion. On the roof.', thanks: 'My fingers remember everything! Saturday, eight o’clock. Bring your shoes.' },
  ] },
  { id: 'nadia', name: 'Nadia', trade: 'the letter carrier', at: [1008, 434], size: 45, stories: [
    { find: 'jar', sets: 4, at: [1100, 402], ask: 'I carry letters, but on market days I sell jam. All I need is the jars.', thanks: 'Strawberry, gooseberry and one that is a surprise. The market is open!' },
    { find: 'postcard', sets: 4, at: [1040, 448], ask: 'Half of the people here still live on the mainland. A postcard might bring them home.', thanks: 'I sent them all. Eight have answered, and three asked when the boat leaves.' },
    { find: 'telephone', sets: 6, at: [1138, 396], ask: 'They have started to call to ask about the island. I have nothing to answer with.', thanks: 'It rang the moment I plugged it in. It was Hilda, from next door.' },
  ] },
  { id: 'rosa', name: 'Rosa', trade: 'the mechanic', at: [1198, 520], size: 45, stories: [
    { find: 'radio', sets: 4, at: [1338, 484], ask: 'I can mend anything on this island, but not in silence. Is there a radio?', thanks: 'It plays only one station, and it is my favourite one. The workshop is open!' },
    { find: 'lamp', sets: 4, at: [1256, 520], ask: 'I dropped a screw in March. With a good lamp I would find it.', thanks: 'Found it! And two more that I had not missed yet.' },
    { find: 'fan', sets: 6, at: [1158, 516], ask: 'In summer it gets hot next to the forge. A fan would be a dream.', thanks: 'I made it a little stronger. Please hold on to your hat when you come in.' },
  ] },
  { id: 'magnus', name: 'Magnus', trade: 'the miller', at: [806, 222], size: 48, stories: [
    { find: 'clock', sets: 4, at: [772, 234], ask: 'The wind wakes up at five in the morning. I do not. A clock would help us both.', thanks: 'We were up together today, the wind and I. Bruno has flour again.' },
    { find: 'scarf', sets: 6, at: [886, 196], ask: 'It blows up here, all day long. That is the point of a mill, but my neck disagrees.', thanks: 'Warm at last. Hilda says that the red one suits me. I think so too.' },
    { find: 'pinwheel', sets: 6, at: [908, 222], ask: 'Pip asked if I can build a mill for children. A very small one.', thanks: 'Pip has five of them now, and says that they grind air.' },
  ] },
  { id: 'iris', name: 'Iris', trade: 'the lighthouse keeper', at: [1338, 266], size: 45, stories: [
    { find: 'battery', sets: 4, at: [1300, 282], ask: 'The lamp up there has been dark for years. With new batteries I could light it tonight.', thanks: 'Did you see it? A ship out there answered with three long whistles.' },
    { find: 'anchor', sets: 6, at: [1424, 290], ask: 'A lighthouse is where a journey ends. I would like an anchor by the door to say so.', thanks: 'I sailed for thirty years. This is the first anchor I do not mean to lift.' },
    { find: 'binoculars', sets: 6, at: [1376, 292], ask: 'I think there is another island on the horizon. My eyes are not what they were.', thanks: 'It is there! And something on it is blinking back at us.' },
  ] },
]

/** Small things they ask for again and again, once their own stories are told. The words fit any find. */
export const FAVOURS: readonly { ask: string; thanks: string }[] = [
  { ask: 'A guest is coming over on the evening boat, and this would be the right present.', thanks: 'The guest was so happy that they missed the boat back.' },
  { ask: 'I promised to have these ready for the market. The market is tomorrow.', thanks: 'Sold out before noon! I kept one for myself.' },
  { ask: 'You have a good eye. Would you keep it open for these?', thanks: 'I knew it. You see what others walk past.' },
  { ask: 'We are having a party, and there is a place on the table for these.', thanks: 'It was a lovely evening. Everybody asked who found them.' },
  { ask: 'I had some of these when I was small. I would like to have them again.', thanks: 'They are just as I remember. Thank you, I mean it.' },
  { ask: 'There is an empty corner at my place. I know exactly what belongs in it.', thanks: 'It fits as if it had always been there.' },
  { ask: 'Some of us made a bet that these cannot be found. I bet on you.', thanks: 'I won! The others are doing the dishes this week.' },
  { ask: 'I am teaching the children to mend things. We need something to practise on.', thanks: 'They mended everything, and then my door, which was not broken.' },
]
