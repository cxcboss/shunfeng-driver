import type { PassengerArchetype } from '../types';

/** 16 种活灵活现的都市顺风车乘客原型 */
export const PASSENGERS: PassengerArchetype[] = [
  {
    id: 'rush_whitecollar',
    name: '林总监',
    avatar: '💼',
    role: '迟到白领',
    trait: 'rush',
    traitLabel: '极度赶时间 · 爱快车',
    greeting: '师傅快快快！9点全员会，迟到一分钟扣我两百全勤！',
    tipPotential: 'medium',
    preferredPeriods: ['morning_rush'],
  },
  {
    id: 'motion_auntie',
    name: '王阿姨',
    avatar: '👵',
    role: '晕车大妈',
    trait: 'motion_sick',
    traitLabel: '易晕车 · 忌急刹猛拐',
    greeting: '小伙子开稳当点哈，阿姨刚吃过早饭，最怕急刹车和乱变道！',
    tipPotential: 'medium',
    preferredPeriods: ['morning_rush', 'midday'],
  },
  {
    id: 'cake_dad',
    name: '陈爸爸',
    avatar: '🎂',
    role: '护送蛋糕的老爸',
    trait: 'fragile',
    traitLabel: '手捧三层蛋糕 · 零颠簸重赏',
    greeting: '闺女今天过十岁生日，我手里这三层蛋糕可全指望师傅稳住了！',
    tipPotential: 'high',
    preferredPeriods: ['midday', 'evening_rush'],
  },
  {
    id: 'midnight_drunk',
    name: '张哥',
    avatar: '🍺',
    role: '微醺酒局男',
    trait: 'party',
    traitLabel: '深夜微醺 · 高小费高风险',
    greeting: '嗝~兄弟！今天谈成大单了！把我安全送回家，绝对少不了你的红包！',
    tipPotential: 'whale',
    preferredPeriods: ['midnight'],
  },
  {
    id: 'shy_coder',
    name: '阿杰',
    avatar: '🎧',
    role: '社恐程序员',
    trait: 'silent',
    traitLabel: '喜静 · 讨厌乱按喇叭',
    greeting: '（戴上降噪耳机微微点头）师傅按导航走就行，不用聊天哈，谢谢…',
    tipPotential: 'medium',
    preferredPeriods: ['evening_rush', 'midnight'],
  },
  {
    id: 'cat_girl',
    name: '小橘姐姐',
    avatar: '🐱',
    role: '带橘猫的女生',
    trait: 'fragile',
    traitLabel: '主子怕惊吓 · 温柔驾驶',
    greeting: '不好意思师傅，猫包里带了只胖橘，开轻点别吓到它就行~',
    tipPotential: 'high',
  },
  {
    id: 'influencer_vlog',
    name: '可可酱',
    avatar: '🤳',
    role: '探店女网红',
    trait: 'talkative',
    traitLabel: '车内拍 Vlog · 看重座驾颜值',
    greeting: '哈喽家人们！今天体验一辆都市顺风车，师傅一会儿上镜别紧张哦！',
    tipPotential: 'high',
    preferredPeriods: ['midday', 'evening_rush', 'midnight'],
  },
  {
    id: 'undercover_cop',
    name: '老李大叔',
    avatar: '🕶️',
    role: '神秘中年大叔',
    trait: 'cop_undercover',
    traitLabel: '暗藏身份 · 严查交通法规',
    greeting: '师傅出发吧，安全第一，不着急，我顺便观察下咱市里的路况。',
    tipPotential: 'high',
  },
  {
    id: 'vip_tycoon',
    name: '周董事长',
    avatar: '🤵',
    role: '隐形富豪',
    trait: 'vip_picky',
    traitLabel: '极度挑剔 · 满意直接撒币',
    greeting: '我司机的车去保养了，顺手打辆车。只要车况舒服守规矩，钱不是问题。',
    tipPotential: 'whale',
    minCarTier: 'comfort',
  },
  {
    id: 'exam_student',
    name: '高三小宇',
    avatar: '📚',
    role: '冲刺考生',
    trait: 'rush',
    traitLabel: '赶考急单 · 准点超高口碑',
    greeting: '师傅救命！我闹钟没响，离进考场只剩十几分钟了！',
    tipPotential: 'low',
    preferredPeriods: ['morning_rush'],
  },
  {
    id: 'crosstalk_grandpa',
    name: '刘大爷',
    avatar: '👴',
    role: '相声发烧友',
    trait: 'talkative',
    traitLabel: '爱聊天 · 不怕堵车',
    greeting: '嘿！小师傅看着面善，车上有相声听吗？咱边堵边聊不着急！',
    tipPotential: 'medium',
    preferredPeriods: ['midday', 'evening_rush'],
  },
  {
    id: 'flight_exec',
    name: '苏总',
    avatar: '✈️',
    role: '赶国际航班高管',
    trait: 'rush',
    traitLabel: '分秒必争 · 准时豪气打赏',
    greeting: 'T3 值机柜台马上关闭，师傅在保证安全前提下麻烦开快一点！',
    tipPotential: 'whale',
  },
  {
    id: 'indie_musician',
    name: '阿吉他',
    avatar: '🎸',
    role: '民谣主唱',
    trait: 'party',
    traitLabel: '夜场演出归来 · 随性豪爽',
    greeting: '刚在 Livehouse 演完！师傅夜路寂寞不，我给你哼两句新歌？',
    tipPotential: 'medium',
    preferredPeriods: ['midnight', 'evening_rush'],
  },
  {
    id: 'delivery_bro',
    name: '强哥',
    avatar: '🛵',
    role: '爆胎外卖骑士',
    trait: 'rush',
    traitLabel: '顺风搭车送餐 · 江湖救急',
    greeting: '同行救急！我电瓶车扎钉子了，还有一单大客户海鲜饭要超时了！',
    tipPotential: 'medium',
  },
  {
    id: 'antique_collector',
    name: '沈先生',
    avatar: '🏺',
    role: '青花瓷藏家',
    trait: 'fragile',
    traitLabel: '携带贵重瓷器 · 严禁磕碰',
    greeting: '怀里这件瓷瓶价值连城，师傅一路平顺，下车必有重谢！',
    tipPotential: 'whale',
    minCarTier: 'electric',
  },
  {
    id: 'tourist_couple',
    name: '阿明和小雅',
    avatar: '💑',
    role: '海滨度蜜月情侣',
    trait: 'talkative',
    traitLabel: '心情极好 · 乐于打赏',
    greeting: '师傅这边海景好美呀！顺便给我们推荐两家地道不踩雷的馆子呗~',
    tipPotential: 'high',
  },
];

/** 幽默接地气的抢单失败竞争对手昵称库 */
export const RIVAL_DRIVER_NAMES = [
  '沪A·秋名山五菱',
  '粤B·单王卷王老陈',
  '京A·0.1秒手速神',
  '川A·麻辣藤原拓海',
  '浙A·全城接单机器人',
  '苏E·五星传奇大表哥',
  '渝A·8D魔幻老司机',
];

/** 根据星级和特征生成真实的网约车评价小票文案 */
export function generateReviewComment(params: {
  stars: number;
  trait: PassengerArchetype['trait'];
  hadRedLight: boolean;
  hadSpeeding: boolean;
  hadCrash: boolean;
  nearMissCount: number;
  carpoolCompleted: boolean;
  dashcamSaved: boolean;
}): string {
  const { stars, trait, hadRedLight, hadSpeeding, hadCrash, nearMissCount, carpoolCompleted, dashcamSaved } = params;

  if (dashcamSaved) {
    return '【4K行车记录仪申诉成功】原恶意低评已由平台核实撤销，系统为您自动恢复五星好评！';
  }
  if (trait === 'cop_undercover') {
    if (!hadRedLight && !hadSpeeding && !hadCrash) {
      return '全程礼让不超速不闯灯，这才是城市文明驾驶标杆！给你点赞！';
    }
    return '我是便衣交警，这一路违章我都记在小本本上了，回去好好复习交规吧！';
  }
  if (stars >= 5) {
    const pool = [
      '车稳得像坐高铁，我手里豆浆一滴没洒，五星必须安排！',
      '老司机路线太熟了，车里还香喷喷的，下次还坐你的顺风车！',
      '服务满分！情绪价值拉满，建议平台直接颁个年度最佳司机奖！',
    ];
    if (trait === 'fragile') pool.push('三层蛋糕完好无损！师傅这稳健脚法简直是藤原拓海转行送蛋糕！');
    if (trait === 'rush') pool.push('神速准点抵达！保住了我这个月全勤奖，顺手给师傅点个大大的赞！');
    if (carpoolCompleted) pool.push('虽然拼了位顺路乘客，但师傅安排得明明白白一点没耽误，太专业了！');
    if (nearMissCount >= 3 && trait !== 'motion_sick') pool.push('车流里丝滑穿插太帅了，稳中带快，绝对老司机！');
    return pool[Math.floor(Math.random() * pool.length)];
  }
  if (stars >= 4) {
    const pool = [
      '整体不错，按时到达，就是路上有点小颠簸，继续加油~',
      '师傅人挺客气，稍微有一丢丢急刹，但瑕不掩瑜，给个四星鼓励！',
      '顺利到达目的地，要是再稳一点就完美五星啦。',
    ];
    return pool[Math.floor(Math.random() * pool.length)];
  }
  if (stars >= 3) {
    if (hadSpeeding) return '开得太刺激了，电子眼咔嚓咔嚓拍，我心脏跟着一起蹦迪…';
    if (trait === 'motion_sick') return '师傅方向盘打得有点猛，我下车腿还有点软，下次慢点拐呀。';
    return '勉强送到吧，路上状况有点多，希望师傅提升下驾驶体验。';
  }
  if (hadCrash) {
    return '好家伙坐个顺风车体验了一把碰碰车！我先去买瓶压惊水了！';
  }
  if (hadRedLight) {
    return '师傅闯红灯比我逃班还果断，建议改行去开救护车，吓清醒了！';
  }
  return '超时又颠簸，体验一言难尽，麻烦师傅练练技术再出车吧！';
}
