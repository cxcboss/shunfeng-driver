import type { MapZoneId, PassengerTrait, RoadEvent, TimePeriodId } from '../types';

/** 26 个高趣味性、市井感与戏剧张力拉满的路上随机趣事事件 */
export const ROAD_EVENTS: RoadEvent[] = [
  {
    id: 'drunk_vomit',
    title: '后座危险信号！',
    badge: '深夜奇遇',
    icon: '🤢',
    description: '微醺乘客突然脸色发绿捂住嘴：“师傅…我刚才那两杯假茅台劲上来了，好像要吐！”',
    periods: ['midnight', 'evening_rush'],
    options: [
      {
        id: 'mint_cure',
        label: '递上冰泉水 + 薄荷香薰急救',
        sublabel: '需要装备【冰泉水+香薰】· 完美化解+重赏',
        requiredGear: 'mint_water_kit',
        outcome: {
          text: '乘客猛喝两口冰水深吸薄荷香气，瞬间神清气爽：“兄弟你车里配置太顶了，这 ¥120 赏你的！”',
          moneyDelta: 0,
          tipDelta: 120,
          comfortDelta: 18,
          timeDelta: 0,
        },
      },
      {
        id: 'pull_over',
        label: '赶紧靠边停车递塑料袋',
        sublabel: '耗时 6 秒 · 保住车内清洁并获好评',
        outcome: {
          text: '你在路边精准刹停递上应急袋，保住了车座椅！乘客缓过来感激涕零塞给你 ¥50 感谢费。',
          moneyDelta: 0,
          tipDelta: 50,
          comfortDelta: 10,
          timeDelta: -6,
        },
      },
      {
        id: 'rush_gamble',
        label: '踩油门冲刺：“兄弟憋住马上到了！”',
        sublabel: '省时间 · 但大概率吐一车付天价洗车费',
        outcome: {
          text: '一个颠簸过后，后座传来“哇——”的一声… 精洗内饰花掉 ¥260，空气中弥漫着悲伤。',
          moneyDelta: -260,
          comfortDelta: -25,
          timeDelta: 2,
        },
      },
    ],
  },
  {
    id: 'pengci_grandpa',
    title: '影帝级路边碰瓷！',
    badge: '社会奇闻',
    icon: '🎭',
    description: '你明明离他还有两米远，路边穿花衬衫的大爷突然一个丝滑滑铲躺在你车头前：“哎哟我的老腰！没五百起不来！”',
    zones: ['night_market', 'cbd'],
    options: [
      {
        id: 'dashcam_counter',
        label: '淡定指了指 4K 高清行车记录仪',
        sublabel: '需要装备【4K行车记录仪】· 瞬间秒杀+围观打赏',
        requiredGear: 'dashcam_4k',
        outcome: {
          text: '大爷一看红灯闪烁的 4K 摄像头，鲤鱼打挺原地弹起跑得比博尔特还快！车上乘客笑疯直接打赏 ¥80！',
          moneyDelta: 0,
          tipDelta: 80,
          comfortDelta: 15,
          timeDelta: -1,
        },
      },
      {
        id: 'call_police',
        label: '不下车直接摇窗喊“我已报警调路口监控”',
        sublabel: '耗时 5 秒 · 稳妥吓退但不亏钱',
        outcome: {
          text: '大爷嘟囔两句“现在的年轻人真不讲武德”，拍拍灰溜走了。你保住了钱包！',
          moneyDelta: 0,
          comfortDelta: 5,
          timeDelta: -5,
        },
      },
      {
        id: 'pay_to_go',
        label: '怕耽误乘客，破财消灾塞他 ¥180',
        sublabel: '不耗时 · 钱袋流血',
        outcome: {
          text: '大爷喜笑颜开收钱闪人。乘客觉得你太老实了，有点心疼你。',
          moneyDelta: -180,
          comfortDelta: 4,
          timeDelta: 0,
        },
      },
    ],
  },
  {
    id: 'ex_boyfriend_chase',
    title: '偶像剧追车名场面！',
    badge: '高能趣事',
    icon: '🏃',
    description: '后视镜里一个西装帅哥狂奔追车大喊“你听我解释！”，副驾女生捂脸喊：“师傅快踩油门！那是我劈腿前任！”',
    options: [
      {
        id: 'turbo_escape',
        label: '一脚地板油帅气弹射甩开他！',
        sublabel: '乘客狂喜发红包 · 略耗油耗',
        outcome: {
          text: '你在后视镜里只留下一道酷炫尾灯！女生拍手叫好：“解气！这 ¥110 奶茶钱请师傅喝！”',
          moneyDelta: -15,
          tipDelta: 110,
          comfortDelta: 16,
          timeDelta: 4,
        },
      },
      {
        id: 'rational_talk',
        label: '稳健加速并开启情感知心电台开导',
        sublabel: '安全稳妥 · 稳定好评',
        outcome: {
          text: '你边稳健变道边用人生金句安慰她，女生抹干眼泪给你点了个大大的五星！',
          moneyDelta: 0,
          tipDelta: 40,
          comfortDelta: 12,
        },
      },
    ],
  },
  {
    id: 'influencer_livestream',
    title: '网红车内突然开播！',
    badge: '流量密码',
    icon: '🎥',
    description: '后座探店博主举起补光灯开直播：“直播间两万老铁们看！今天抽中一辆超有排面的顺风车！”',
    options: [
      {
        id: 'show_off_skills',
        label: '配合互动秀一把“丝滑车技 + 幽默脱口秀”',
        sublabel: '触发网红热度：接下来 3 单抢单率暴涨+小费加成！',
        outcome: {
          text: '弹幕狂刷“666老司机出道吧”！博主开心发你 ¥95 合作费，你的司机主页火了 3 单！',
          moneyDelta: 0,
          tipDelta: 95,
          comfortDelta: 14,
          viralBoostTrips: 3,
        },
      },
      {
        id: 'keep_lowkey',
        label: '微笑摆手：“我专注开车，安全第一”',
        sublabel: '博得稳重好感 · 小额打赏',
        outcome: {
          text: '弹幕都在夸你“靠谱专业”，博主下车前额外转了 ¥45 小费。',
          moneyDelta: 0,
          tipDelta: 45,
          comfortDelta: 10,
        },
      },
    ],
  },
  {
    id: 'orange_cat_escape',
    title: '胖橘猫成功越狱！',
    badge: '萌宠暴击',
    icon: '🐱',
    description: '一只圆滚滚的橘猫拱开猫包拉链，跳上中控台歪着头“喵呜”一声看着你，爪子差点踩到双闪键！',
    options: [
      {
        id: 'gentle_stop',
        label: '平稳轻刹靠边，帮主人把胖橘抱回猫包',
        sublabel: '耗时 4 秒 · 萌宠主人好感拉满',
        outcome: {
          text: '你手法娴熟地挠了挠橘猫下巴把它哄进包里，小姐姐满眼星星：“师傅你太有爱心了！”',
          moneyDelta: 0,
          tipDelta: 75,
          comfortDelta: 16,
          timeDelta: -4,
        },
      },
      {
        id: 'calm_drive',
        label: '稳住方向盘单手护住档把，让主人轻声唤回',
        sublabel: '不耗时 · 考验心理素质',
        outcome: {
          text: '你临危不乱稳如泰山，胖橘好奇闻了闻车载出风口又乖乖跳回主人怀里，虚惊一场！',
          moneyDelta: 0,
          tipDelta: 35,
          comfortDelta: 8,
        },
      },
    ],
  },
  {
    id: 'forgot_phone_return',
    title: '拾金不昧大考验',
    badge: '暖心日常',
    icon: '📱',
    description: '刚才下车的客人居然把最新款折叠屏手机落在后座夹缝里了，屏幕上正疯狂弹出“老板夺命连环Call”！',
    options: [
      {
        id: 'return_right_now',
        label: '立刻联络并顺路送回失主手中',
        sublabel: '略耗一点时间 · 收获丰厚酬谢与超高口碑',
        outcome: {
          text: '失主激动得连声道谢：“里面全是明天投标方案！这 ¥160 酬谢费您一定要收下！”',
          moneyDelta: 160,
          comfortDelta: 15,
          timeDelta: -5,
        },
      },
      {
        id: 'hand_to_platform',
        label: '拍照上报平台客服，稳妥转交失物招领处',
        sublabel: '不耽误时间 · 获平台文明激励金',
        outcome: {
          text: '平台表扬你的规范操作，直接打入 ¥40 文明司机奖励金！',
          moneyDelta: 40,
          comfortDelta: 6,
        },
      },
    ],
  },
  {
    id: 'auntie_tangerines',
    title: '大妈的硬核投喂',
    badge: '市井温情',
    icon: '🍊',
    description: '热情的阿姨一路跟你聊得投机，突然从蛇皮袋掏出一大兜刚摘的蜜橘硬塞到副驾：“自家树上摘的，甜着呢！”',
    zones: ['night_market', 'mountain_airport', 'coastal'],
    options: [
      {
        id: 'accept_warmly',
        label: '开心道谢收下，顺口夸阿姨精气神好',
        sublabel: '心情大好 · 提神恢复少量时间专注度与好感',
        outcome: {
          text: '阿姨笑得合不拢嘴，直接给了五星长文好评，橘子香气还让全车心情愉悦！',
          moneyDelta: 30,
          comfortDelta: 14,
          timeDelta: 2,
        },
      },
      {
        id: 'polite_refuse',
        label: '礼貌婉拒：“留给您孙子吃，送您安全到家就够了”',
        sublabel: '体面周到 · 稳健好评',
        outcome: {
          text: '阿姨连连称赞你是实诚好青年，硬是在 APP 里给你多点了 ¥35 打赏！',
          moneyDelta: 0,
          tipDelta: 35,
          comfortDelta: 12,
        },
      },
    ],
  },
  {
    id: 'blind_date_rant',
    title: '相亲翻车吐槽大会',
    badge: '都市喜剧',
    icon: '💔',
    description: '乘客刚上车就开始狂吐苦水：“师傅你评评理！相亲对象吃火锅 AA 就算了，连纸巾两块钱都要跟我平摊！”',
    periods: ['evening_rush', 'midnight'],
    options: [
      {
        id: 'funny_comfort',
        label: '神补刀安慰：“说明他连两块钱的未来都给不了你！”',
        sublabel: '情绪价值爆炸 · 高额打赏',
        outcome: {
          text: '乘客笑出猪叫，瞬间不气了：“师傅你嘴也太会说了，这 ¥85 算咨询费！”',
          moneyDelta: 0,
          tipDelta: 85,
          comfortDelta: 16,
        },
      },
      {
        id: 'play_crosstalk',
        label: '打开车载相声电台帮TA转换心情',
        sublabel: '需要装备【相声电台】· 快乐翻倍',
        requiredGear: 'hifi_radio',
        outcome: {
          text: '一段爆笑相声听得乘客前仰后合，把奇葩相亲忘得一干二净，豪爽打赏 ¥100！',
          moneyDelta: 0,
          tipDelta: 100,
          comfortDelta: 18,
        },
      },
    ],
  },
  {
    id: 'stranded_colleague',
    title: '同行老哥半路趴窝',
    badge: '江湖义气',
    icon: '🔋',
    description: '路边应急区一辆同行老哥的车打着双闪引擎盖冒烟，急得团团转挥手求借搭电线！',
    options: [
      {
        id: 'help_colleague',
        label: '征得乘客同意后靠边帮老哥搭个电',
        sublabel: '耗时 6 秒 · 老哥发红包+人脉提升',
        outcome: {
          text: '三分钟搞定启动！老哥感激不尽塞给你 ¥100 感谢费，连乘客都夸你仗义！',
          moneyDelta: 100,
          comfortDelta: 10,
          timeDelta: -6,
        },
      },
      {
        id: 'honk_and_help_call',
        label: '边开边帮忙在司机群发定位叫附近空车支援',
        sublabel: '不耽误乘客 · 群里收获点赞',
        outcome: {
          text: '司机群立刻有空车兄弟赶去支援，你的乘客也赞赏你既热心又守时！',
          moneyDelta: 25,
          comfortDelta: 8,
        },
      },
    ],
  },
  {
    id: 'ghost_story_midnight',
    title: '午夜都市怪谈',
    badge: '深夜脑洞',
    icon: '👻',
    description: '凌晨两点过隧道，后座乘客幽幽开口：“师傅…你有没有发现，刚才上车前其实有两个人，现在怎么只剩我了？”',
    periods: ['midnight'],
    options: [
      {
        id: 'humorous_reply',
        label: '淡定回怼：“那另一个没付车费啊，我得加收拼车费！”',
        sublabel: '反将一军 · 逗乐乘客',
        outcome: {
          text: '乘客憋不住大笑：“哈哈我就开个玩笑，师傅你心理素质比我还强！”顺手赏了 ¥70！',
          moneyDelta: 0,
          tipDelta: 70,
          comfortDelta: 15,
        },
      },
      {
        id: 'turn_on_music',
        label: '立刻切一首《好运来》把车内灯光调到最亮',
        sublabel: '正能量驱魔 · 氛围拉满',
        outcome: {
          text: '欢快的唢呐响彻车厢，恐怖氛围瞬间变成春晚现场，乘客笑得停不下来！',
          moneyDelta: 0,
          tipDelta: 55,
          comfortDelta: 12,
        },
      },
    ],
  },
  {
    id: 'cake_bump_warning',
    title: '前方连续减速带！',
    badge: '车技考验',
    icon: '🚧',
    description: '前方修路突然出现三条超高黄色减速带，车上乘客正小心翼翼护着手里的易碎品！',
    options: [
      {
        id: 'slow_crawl',
        label: '提前轻刹降速，斜角丝滑压过减速带',
        sublabel: '耗时 3 秒 · 零颠簸超高评价',
        outcome: {
          text: '几乎感受不到任何震动！乘客惊叹：“师傅你这过坎技术绝了！”',
          moneyDelta: 0,
          tipDelta: 60,
          comfortDelta: 14,
          timeDelta: -3,
        },
      },
      {
        id: 'fly_over',
        label: '硬着头皮高速冲过去！',
        sublabel: '不耗时 · 伤底盘+乘客大呼小叫',
        outcome: {
          text: '“哐当哐当！”全车原地起飞两厘米，底盘刮得心疼，乘客差点撞车顶！',
          moneyDelta: 0,
          comfortDelta: -20,
          durabilityDelta: -10,
        },
      },
    ],
  },
  {
    id: 'delivery_emergency',
    title: '外卖兄弟的终极冲刺',
    badge: '城市暖流',
    icon: '🍱',
    description: '路边遇到一名电瓶车没电的外卖小哥抱着保温箱狂跑，喊着“这单客户是医院急诊护士，顺路带我两百米行吗！”',
    options: [
      {
        id: 'free_lift',
        label: '征得当前乘客同意，免费捎小哥一段！',
        sublabel: '耗时 3 秒 · 收获双份暖心点赞',
        outcome: {
          text: '乘客大方赞同！送到医院门口小哥深深鞠了一躬，你的乘客被感动到直接打赏 ¥90！',
          moneyDelta: 0,
          tipDelta: 90,
          comfortDelta: 18,
          timeDelta: -3,
        },
      },
      {
        id: 'keep_going',
        label: '礼貌示意车上已有赶时间客人，不便绕停',
        sublabel: '恪守行程 · 不损时间',
        outcome: {
          text: '你优先保障了本单乘客的准点率，一切平稳推进。',
          moneyDelta: 0,
          comfortDelta: 3,
        },
      },
    ],
  },
  {
    id: 'coastal_sunset_photo',
    title: '绝美橘子海日落',
    badge: '滨海限定',
    icon: '🌅',
    description: '滨海大道海面突然泛起罕见的粉紫色晚霞，车上情侣激动喊：“师傅能稍微放慢 3 秒让我们拍张窗外大片吗？”',
    zones: ['coastal'],
    options: [
      {
        id: 'slow_scenic',
        label: '靠右车道短暂匀速缓行并降下车窗',
        sublabel: '耗时 3 秒 · 浪漫满分巨额小费',
        outcome: {
          text: '他们拍出了朋友圈爆赞神图，女生开心到直接塞给你 ¥110 感谢红包！',
          moneyDelta: 0,
          tipDelta: 110,
          comfortDelta: 20,
          timeDelta: -3,
        },
      },
      {
        id: 'normal_speed',
        label: '保持正常巡航车速：“海景大道不能龟速停靠哦”',
        sublabel: '守规安全 · 正常行驶',
        outcome: {
          text: '虽然没拍到最完美构图，但两人也理解安全驾驶的重要性。',
          moneyDelta: 0,
          comfortDelta: 4,
        },
      },
    ],
  },
  {
    id: 'vip_stock_tip',
    title: '霸总的神秘商业来电',
    badge: 'CBD 奇遇',
    icon: '📈',
    description: '后座西装大佬刚打完亿级收购电话，转头考你：“小伙子，你天天跑街，觉得今年城市消费回暖了吗？”',
    zones: ['cbd', 'viaduct'],
    options: [
      {
        id: 'street_wisdom',
        label: '结合早晚高峰与夜市订单大数据娓娓道来',
        sublabel: '接地气见解 · 霸总极度赏识',
        outcome: {
          text: '大佬频频点头：“比我手下分析师说得还实在！”随手发来 ¥180 豪气打赏！',
          moneyDelta: 0,
          tipDelta: 180,
          comfortDelta: 15,
        },
      },
      {
        id: 'humble_smile',
        label: '谦虚一笑：“我只知道老百姓爱出门，咱司机就有钱赚！”',
        sublabel: '朴实真诚 · 稳定好评',
        outcome: {
          text: '大佬哈哈大笑称赞你通透，打赏了 ¥65 辛苦费。',
          moneyDelta: 0,
          tipDelta: 65,
          comfortDelta: 10,
        },
      },
    ],
  },
  {
    id: 'street_musician_concert',
    title: '移动 Livehouse 现场',
    badge: '浪漫夜晚',
    icon: '🎸',
    description: '抱着吉他的摇滚青年看着窗外流光溢彩的城市夜景灵感爆发：“师傅，我现场弹段即兴旋律送你当 BGM！”',
    options: [
      {
        id: 'jam_together',
        label: '配合节奏轻拍方向盘伴奏（安全前提下）',
        sublabel: '氛围封神 · 情绪拉满',
        outcome: {
          text: '整个车厢化作深夜最浪漫的巡游舞台！下车前他送你一张演出 VIP 票（折现 ¥90）！',
          moneyDelta: 90,
          comfortDelta: 18,
        },
      },
      {
        id: 'quiet_listen',
        label: '安静微笑欣赏他的演出',
        sublabel: '文艺治愈 · 收获五星',
        outcome: {
          text: '他说你是今晚最懂他的听众，留下了长长的文艺五星好评。',
          moneyDelta: 0,
          tipDelta: 40,
          comfortDelta: 14,
        },
      },
    ],
  },
  {
    id: 'mountain_fog_shortcut',
    title: '山路岔道突发大雾',
    badge: '机场险情',
    icon: '🌫️',
    description: '盘山高速前方飘来一团浓雾，导航提示旁边有条老司机才知道的柏油近道可以绕开慢货车阵！',
    zones: ['mountain_airport'],
    options: [
      {
        id: 'take_shortcut',
        label: '凭借老司机经验切入近道（提前 6 秒！）',
        sublabel: '省时 6 秒 · 轻度耗损轮胎',
        outcome: {
          text: '你教科书般绕开了龟速大货车队，提前一大截冲出浓雾区！乘客直呼神仙车技！',
          moneyDelta: 0,
          tipDelta: 85,
          comfortDelta: 12,
          timeDelta: 6,
        },
      },
      {
        id: 'open_fog_light',
        label: '打开双闪与雾灯，稳健跟在主路行驶',
        sublabel: '绝对安全 · 零风险',
        outcome: {
          text: '安全第一！虽然稍微慢了两秒，但稳健姿态赢得乘客信任。',
          moneyDelta: 0,
          comfortDelta: 10,
          timeDelta: -2,
        },
      },
    ],
  },
  {
    id: 'night_market_skewer',
    title: '夜市烧烤香气暴击',
    badge: '吃货奇遇',
    icon: '🍢',
    description: '路过排队爆满的夜市烧烤摊，乘客肚子咕噜一声：“师傅我太饿了，刚好红灯，帮我冲下去抢两串羊腰子我也请你两串！”',
    zones: ['night_market'],
    options: [
      {
        id: 'grab_skewers',
        label: '趁安全路边临停 4 秒闪电代购',
        sublabel: '耗时 4 秒 · 蹭顿夜宵+大额感谢费',
        outcome: {
          text: '刚出炉滋滋冒油的羊肉串香飘满车！乘客感动坏了直接多转 ¥75，你也吃饱有力气了！',
          moneyDelta: 0,
          tipDelta: 75,
          comfortDelta: 16,
          timeDelta: -4,
        },
      },
      {
        id: 'politely_decline',
        label: '“路口违停容易吃罚单，送完您点外卖更划算！”',
        sublabel: '避免违停罚款 · 理性靠谱',
        outcome: {
          text: '避开了一张电子眼违停罚单，乘客也赞同你的守法意识。',
          moneyDelta: 0,
          comfortDelta: 6,
        },
      },
    ],
  },
  {
    id: 'ac_temperature_battle',
    title: '车内空调温控大战',
    badge: '顺风日常',
    icon: '❄️',
    description: '刚上车的乘客羽绒服还没脱就喊热，而刚才拼车或前排风口又对着吹，乘客抱怨：“师傅这空调风口吹得我头疼！”',
    options: [
      {
        id: 'pro_adjust',
        label: '秒切 24℃ 柔和扫风 + 递纸巾温言安抚',
        sublabel: '细腻服务 · 满意度回升',
        outcome: {
          text: '专业！风向恰到好处，乘客立刻露出满意笑容：“还是老司机贴心！”',
          moneyDelta: 0,
          tipDelta: 35,
          comfortDelta: 14,
        },
      },
      {
        id: 'open_window',
        label: '降下一点车窗：“咱呼吸点新鲜空气更省油！”',
        sublabel: '省点油钱 · 可能风噪大',
        outcome: {
          text: '风把乘客精心吹的刘海吹成了赛亚人，好在没怎么生大气。',
          moneyDelta: 10,
          comfortDelta: -8,
        },
      },
    ],
  },
  {
    id: 'school_reunion_crush',
    title: '后视镜里的惊鸿一瞥',
    badge: '青春回忆',
    icon: '💌',
    description: '乘客抬头看了一眼后视镜愣住了：“等等…你是不是高三二班那个坐后排靠窗的同学？！”居然偶遇了高中暗恋对象！',
    options: [
      {
        id: 'confident_chat',
        label: '大大方方叙旧：“好久不见！如今我可是五星王牌车长！”',
        sublabel: '帅气从容 · 满满正能量',
        outcome: {
          text: '一路欢声笑语聊起当年趣事，下车前老同学互加了微信还偷偷转了 ¥88 幸运红包！',
          moneyDelta: 0,
          tipDelta: 88,
          comfortDelta: 20,
        },
      },
      {
        id: 'cool_nod',
        label: '酷酷一笑戴上墨镜：“江湖再见，这单给你免一半辛苦心意。”',
        sublabel: '装帅成功 · 评分拉满',
        outcome: {
          text: '潇洒得像电影主角！老同学感动不已发朋友圈夸你，带来 2 单好运热度！',
          moneyDelta: -20,
          comfortDelta: 22,
          viralBoostTrips: 2,
        },
      },
    ],
  },
  {
    id: 'speed_trap_warning_group',
    title: '司机微信群紧急广播',
    badge: '同行情报',
    icon: '📢',
    description: '车机里的老司机互助群突然疯狂语音刷屏：“兄弟们注意！前面路口刚架了移动测速车，刚拍飞好几个！”',
    options: [
      {
        id: 'thank_and_slow',
        label: '在群里发个 ¥10 拼手气小红包表示感谢并控速',
        sublabel: '花 ¥10 换安全 · 驾照分 +1（学习安全意识）',
        outcome: {
          text: '群里齐刷刷回复“老板大气”！你从容控速完美躲过移动抓拍，安全意识暴涨！',
          moneyDelta: -10,
          comfortDelta: 8,
          licenseDelta: 1,
        },
      },
      {
        id: 'just_listen',
        label: '默默记下情报，专注盯紧限速牌',
        sublabel: '零成本稳健应对',
        outcome: {
          text: '你提前稳住油门，平稳通过测速高发区，分毫未损！',
          moneyDelta: 0,
          comfortDelta: 5,
        },
      },
    ],
  },
  {
    id: 'pregnant_emergency',
    title: '路遇临产准爸妈挥手',
    badge: '城市英雄',
    icon: '🚑',
    description: '路边一位满头大汗的准爸爸拦车呼救，你的乘客一看立马大喊：“师傅我这单不急，先送他们去前面妇幼医院吧！”',
    options: [
      {
        id: 'hero_escort',
        label: '开启双闪稳快护送抵达医院门口！',
        sublabel: '略耗 4 秒 · 荣获城市锦旗奖励 ¥220 + 恢复制胜驾照分！',
        outcome: {
          text: '母子平安！交警听说后特批豁免并点赞表彰，平台颁发 ¥220 正能量奖金，驾照恢复 2 分！',
          moneyDelta: 220,
          comfortDelta: 25,
          timeDelta: -4,
          licenseDelta: 2,
        },
      },
      {
        id: 'help_call_120',
        label: '帮忙拨通 120 并联系附近空闲救护志愿车',
        sublabel: '稳妥协助 · 小额表扬',
        outcome: {
          text: '附近志愿车一分钟内赶到接走了准爸妈，你的乘客也赞赏你遇事冷静。',
          moneyDelta: 30,
          comfortDelta: 10,
        },
      },
    ],
  },
  {
    id: 'rainy_puddle_pedestrian',
    title: '路边超大积水坑',
    badge: '文明驾驶',
    icon: '💦',
    description: '右侧车道有一滩深积水，旁边站着一位背着书包等车的小学生，此时后方有车正按喇叭催你快开！',
    options: [
      {
        id: 'slow_for_kid',
        label: '提前减速轻绕积水，绝不溅孩子一身泥！',
        sublabel: '耗时 2 秒 · 赢得五星口碑与暖心打赏',
        outcome: {
          text: '小朋友对着你的车敬了个标准少先队礼！后座乘客感动坏了直接赏 ¥65！',
          moneyDelta: 0,
          tipDelta: 65,
          comfortDelta: 16,
          timeDelta: -2,
        },
      },
      {
        id: 'splash_fast',
        label: '不理会直接高速压水冲过去',
        sublabel: '省时 · 乘客极度反感扣分',
        outcome: {
          text: '溅起两米水花… 乘客皱眉直摇头：“师傅这样做太不地道了。”',
          moneyDelta: 0,
          comfortDelta: -22,
        },
      },
    ],
  },
];

/** 按当前地图、时段与乘客特征抽取一个未重复的趣事事件 */
export function pickRoadEvent(params: {
  zoneId: MapZoneId;
  periodId: TimePeriodId;
  trait: PassengerTrait;
  usedEventIds: Set<string>;
  rng?: () => number;
}): RoadEvent | null {
  const { zoneId, periodId, trait, usedEventIds, rng = Math.random } = params;
  const candidates = ROAD_EVENTS.filter((ev) => {
    if (usedEventIds.has(ev.id)) return false;
    if (ev.periods && !ev.periods.includes(periodId)) return false;
    if (ev.zones && !ev.zones.includes(zoneId)) return false;
    if (ev.traits && !ev.traits.includes(trait)) return false;
    return true;
  });

  if (candidates.length === 0) {
    // 放宽条件回退到通用事件
    const fallback = ROAD_EVENTS.filter((ev) => !usedEventIds.has(ev.id) && !ev.periods && !ev.zones);
    if (fallback.length === 0) return null;
    return fallback[Math.floor(rng() * fallback.length)];
  }
  return candidates[Math.floor(rng() * candidates.length)];
}

/** 驾照扣满 12 分后的“交规满分学习班”趣味题库 */
export interface TrafficQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const TRAFFIC_QUIZZES: TrafficQuiz[] = [
  {
    question: '前方红灯亮起时，前轮刚刚压过停止线，此时老司机最正确的做法是？',
    options: ['立刻原地刹停不再移动', '心一横直接加速冲过去', '挂倒挡疯狂倒车撞后车'],
    correctIndex: 0,
    explanation: '越线后立即停止不继续前行一般不按闯红灯处罚，强行通过必拍扣 6 分！',
  },
  {
    question: '雨天在滨海大道高速行驶时，刹车距离会怎样变化？',
    options: ['变得更短，像磁悬浮一样', '显著变长，容易侧滑失控', '完全没有任何影响'],
    correctIndex: 1,
    explanation: '湿滑路面轮胎附着力大幅下降，必须提前柔和制动并保持安全车距！',
  },
  {
    question: '经过医院、学校等「禁止鸣笛区域」遇到前车略慢时应该？',
    options: ['狂按喇叭十秒震天响', '保持耐心安全跟车或平稳变道', '摇窗对前车唱高音'],
    correctIndex: 1,
    explanation: '静音区乱按喇叭不仅吃罚单，还会被车上乘客直接扣好评！',
  },
  {
    question: '车上乘客手捧三层生日蛋糕或易晕车时，哪种开法最容易拿五星巨额小费？',
    options: ['极限蛇皮走位加急刹', '柔和变道、提前控速、零磕碰', '全程闯红灯展示漂移'],
    correctIndex: 1,
    explanation: '顺风车不是碰碰车，稳中带快才是最受乘客欢迎的五星老司机！',
  },
];
