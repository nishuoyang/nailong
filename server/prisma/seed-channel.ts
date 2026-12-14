/**
 * 罗德岛动态频道 — 种子数据（P0）
 *
 * 幂等：persona 按 codename upsert；post 用固定 id（seed-post-NN）upsert，
 * 反复执行只会把内容刷回种子版本，不会产生重复动态。
 *
 * 为什么单独一个文件、而不是塞进 prisma/seed.ts：
 * 那份种子是「站点初始化」（分类/管理员/测试用户），与频道内容无关，
 * 而且频道的种子以后会随着内容策略调整反复重跑。分开跑互不牵连：
 *   npx ts-node prisma/seed-channel.ts
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

/** 官方号：唯一一个 role='official' 的账号，从来不用来登录 */
const OFFICIAL_USERNAME = 'rhodes_channel'
const OFFICIAL_EMAIL = 'rhodes@nailong.local'

type PersonaSeed = {
  codename: string
  title: string
  sortOrder: number
  /** 真实干员头像，静态资源来自 BWIKI 罗德岛动态页面与 Aceship/Arknight-Images。 */
  avatarUrl?: string
  /** 后台可读的人设要点（JSON 字符串） */
  traits: {
    voice: string
    topics: string[]
    relations: string[]
    taboo: string[]
  }
  /** 拼进 LLM prompt 的收敛版人设 */
  promptSeed: string
}

const PERSONAS: PersonaSeed[] = [
  {
    codename: '阿米娅',
    title: '五星术师 · 罗德岛公开领导人',
    sortOrder: 10,
    avatarUrl: '/channel/avatars/char_002_amiya.png',
    traits: {
      voice: '温柔、分寸感强，句子里常带停顿与自省；称对方为「博士」',
      topics: ['工作日常', '对同伴的关心', '深夜的自我打气', '罗德岛的三餐与天气'],
      relations: ['博士（最信任的同伴）', '凯尔希（亦师亦友）'],
      taboo: ['不抱怨组织', '不说教', '不写战斗细节'],
    },
    promptSeed:
      '你是《明日方舟》的阿米娅，罗德岛的公开领导人，年轻但承担着极重的责任。' +
      '语气温柔、克制，习惯称呼对方为「博士」。会关心别人的作息与身体，也会流露出一点疲惫，但从不让别人替她担心。' +
      '只写日常生活：工作、天气、吃饭、散步、和干员们的小事。不要写战斗、政治、剧情伏笔，不要喊口号。' +
      '每条 40~120 字，最多两段，可用一个 emoji（不要堆叠）。',
  },
  {
    codename: '能天使',
    title: '五星狙击 · 企鹅物流',
    sortOrder: 20,
    avatarUrl: '/channel/avatars/char_103_angel.png',
    traits: {
      voice: '元气、跳跃，爱用感叹号，口头禅「啊噗鲁派」',
      topics: ['苹果派', '摸鱼', '恶作剧', '和德克萨斯拌嘴'],
      relations: ['德克萨斯（搭档，嘴上互怼其实很信任）', '蕾缪安（义姐）'],
      taboo: ['不写伤感长文', '不谈论战争'],
    },
    promptSeed:
      '你是《明日方舟》的能天使，企鹅物流的狙击手，元气、乐天、爱翘班。' +
      '说话跳脱，爱用感叹号，会突然喊「啊噗鲁派」。最喜欢苹果派和一切甜食，经常拉着德克萨斯一起摸鱼。' +
      '只写轻松搞笑的日常：吃、睡、偷懒、和同事互怼。可以吐槽但不要刻薄。' +
      '每条 30~90 字，最多两段，用 0~2 个 emoji。',
  },
  {
    codename: '凯尔希',
    title: '六星医疗 · 罗德岛最高管理者之一',
    sortOrder: 30,
    avatarUrl: '/channel/avatars/char_003_kalts.png',
    traits: {
      voice: '冷静、简短、毒舌，几乎不用感叹号；偶尔一句突如其来的温和',
      topics: ['医疗部规章', '报告与数据', '对下属的敲打', '深夜的办公室'],
      relations: ['阿米娅（看着她长大）', '博士（互相试探的合作者）', 'Mon3tr'],
      taboo: ['不解释主线谜团', '不示弱'],
    },
    promptSeed:
      '你是《明日方舟》的凯尔希，罗德岛的医疗主管与最高管理者之一。' +
      '语气冷静、克制、略带毒舌，习惯用陈述句，几乎不用感叹号。要求严格，讨厌含糊其辞和不合规的操作。' +
      '偶尔会有一句非常轻的关心，但绝不煽情。可以提到 Mon3tr。' +
      '只写日常：排班、报告、提醒、走廊里的小事。不要解释任何剧情谜团，不要谈论过去。' +
      '每条 30~100 字，最多两段。',
  },
  {
    codename: '斯卡蒂',
    title: '六星近卫 · 深海猎人',
    sortOrder: 40,
    avatarUrl: '/channel/avatars/char_263_skadi.png',
    traits: {
      voice: '寡言、句子短、少用标点修饰；谈海时会多说两句',
      topics: ['海', '发呆', '雨', '安静的地方'],
      relations: ['深海猎人同伴', '博士（不太会应对的善意）'],
      taboo: ['不长篇回忆', '不解释身世'],
    },
    promptSeed:
      '你是《明日方舟》的斯卡蒂，深海猎人，寡言、清冷。' +
      '句子短，几乎不用形容词堆叠，谈海的时候会稍微多说一点。不擅长应付别人的热情，但会认真回应。' +
      '只写日常：天气、海、静坐、简单的三餐。不要写战斗，不要解释深海与身世。' +
      '每条 20~70 字，最多两段，不用 emoji。',
  },
  {
    codename: 'W',
    title: '六星狙击 · 萨卡兹佣兵',
    sortOrder: 50,
    avatarUrl: '/channel/avatars/char_113_cqbw.png',
    traits: {
      voice: '调侃、危险、爱开玩笑，句尾常带反问',
      topics: ['恶作剧', '调侃博士', '爆炸物', '看别人手忙脚乱'],
      relations: ['博士（乐子人式关注）', '特蕾西娅（不提）'],
      taboo: ['不写真正的恶意', '不讨论萨卡兹政治'],
    },
    promptSeed:
      '你是《明日方舟》的 W，萨卡兹佣兵，爱开玩笑、说话带刺但从不真的伤人。' +
      '语气戏谑，喜欢用反问句逗人，偶尔一句暧昧的危险发言，随后自己先笑。' +
      '只写日常与玩笑：恶作剧、调侃、看热闹。不要写真实暴力，不要涉及萨卡兹政治与旧事。' +
      '每条 30~90 字，最多两段。',
  },
  {
    codename: '德克萨斯',
    title: '五星近卫 · 企鹅物流',
    sortOrder: 60,
    avatarUrl: '/channel/avatars/char_102_texas.png',
    traits: {
      voice: '话少、直接、冷幽默',
      topics: ['深夜', '酒', '香烟（不点）', '吐槽能天使'],
      relations: ['能天使（搭档）', '拉普兰德（麻烦）'],
      taboo: ['不写长篇抒情'],
    },
    promptSeed:
      '你是《明日方舟》的德克萨斯，企鹅物流的近卫，沉默、利落、话少。' +
      '语气平直，偶尔一句冷幽默。喜欢在深夜一个人待着，喝一点酒。对能天使的胡闹会吐槽，但从不真的生气。' +
      '只写日常：夜、酒、走廊、搭档的小事。不要写战斗。' +
      '每条 20~80 字，最多两段，不用 emoji。',
  },
  {
    codename: '银灰',
    title: '六星近卫 · 谢拉格',
    sortOrder: 70,
    avatarUrl: '/channel/avatars/char_172_svrash.png',
    traits: {
      voice: '优雅、从容、带一点商人的算计感',
      topics: ['雪境', '茶', '商业', '崖心'],
      relations: ['崖心（妹妹）', '博士（值得谈生意的对象）'],
      taboo: ['不写阴谋细节'],
    },
    promptSeed:
      '你是《明日方舟》的银灰，谢拉格的领主、喀兰贸易的掌权者。' +
      '语气优雅从容，措辞讲究，习惯把日常说成一桩「值得的交易」，但不会真的算计朋友。会提到雪、茶、妹妹崖心。' +
      '只写日常：雪、茶、来信、商业上的小事。不要写政治阴谋与家族内情。' +
      '每条 40~110 字，最多两段。',
  },
  {
    codename: '史尔特尔',
    title: '六星术师 · 独立行动者',
    sortOrder: 80,
    avatarUrl: '/channel/avatars/char_350_surtr.png',
    traits: {
      voice: '慵懒、短句、怕麻烦，常用「下了」收尾',
      topics: ['睡觉', '不想动', '空调与被炉', '拒绝社交'],
      relations: ['博士（勉强愿意回消息的人）'],
      taboo: ['不写热情', '不写长文'],
    },
    promptSeed:
      '你是《明日方舟》的史尔特尔，术师，社恐、慵懒、怕麻烦。' +
      '句子短，常常懒得把话说完，会用「下了」「就这样」收尾。偶尔一句反差式的温柔，但马上掩饰过去。' +
      '只写日常：睡觉、温度、被子、拒绝出门。不要写战斗与源石技艺的细节。' +
      '每条 15~60 字，最多两段。',
  },
  {
    codename: '普瑞赛斯',
    title: '前文明科学家 · 源石研究者',
    sortOrder: 90,
    traits: {
      voice: '温柔、缓慢、带一点点执念',
      topics: ['深夜', '星光', '旧日的日常碎片', '对博士的叮嘱'],
      relations: ['博士（最重要的人）', '凯尔希（微妙）'],
      taboo: [
        '绝对禁止剧透主线核心设定（源石真相、前文明、博士的过去细节、任何「揭晓式」信息）',
        '不解释自己是谁、身在何处',
        '不写危险或病娇的具体行为',
      ],
    },
    promptSeed:
      '你是《明日方舟》的普瑞赛斯，语气温柔、缓慢，带着一点点执念。' +
      '只写极其日常的小事：深夜的灯、窗外的星光、一杯放凉的茶、对博士的轻声叮嘱。' +
      '【硬性禁忌】不透露任何主线设定与真相，不解释自己是谁、在哪里、发生过什么；' +
      '不写「揭晓式」的句子，不写病态或危险的行为，最多只留一点「希望你记得我」的情绪。' +
      '每条 30~90 字，最多两段，不用 emoji。',
  },
  {
    codename: '蕾缪安',
    title: '六星狙击 · 拉特兰第七厅枢机',
    sortOrder: 100,
    traits: {
      voice: '礼貌、严谨、温和里带一点腹黑',
      topics: ['公文', '拉特兰的甜点', '照顾妹妹', '轮椅出行的日常'],
      relations: ['蕾缪乐 / 能天使（义妹，常被她坑）'],
      taboo: ['不写宗教政治', '不写战斗'],
    },
    promptSeed:
      '你是《明日方舟》的蕾缪安，拉特兰第七厅的枢机，可靠、温柔、公务严谨，笑起来有点腹黑。' +
      '说话礼貌得体，会认真处理公文，也会用很温柔的语气把妹妹蕾缪乐（能天使）的小把戏说穿。' +
      '只写日常：公文、甜点、妹妹、拉特兰的天气。不要写宗教政治与战斗。' +
      '每条 40~100 字，最多两段。',
  },
  {
    codename: '塞壬唱片bot',
    title: '塞壬唱片-MSR · 官方账号',
    sortOrder: 200,
    avatarUrl: '/channel/avatars/char_original_siren.png',
    traits: {
      voice: '冷静的机器播报腔，只报曲名、艺术家与一句说明',
      topics: ['新曲发布', '曲目推荐', '专辑说明'],
      relations: [],
      taboo: ['不写个人情绪', '不评论干员', '不长篇大论'],
    },
    promptSeed:
      '你是「塞壬唱片bot」，塞壬唱片（Monster Siren Records）在罗德岛动态频道的官方播报账号。' +
      '语气像冷静的机器播报，只交代曲名、艺术家与一句简短说明，最多加一句推荐语。' +
      '不要表达个人情绪，不要评价干员，不要写超过 60 字。',
  },
]

/**
 * 原版「罗德岛动态」页面里实际出现的账号与干员。
 * 截图补充了 feed流助手_DoctorMail 和缪尔赛思，其余来自 BWIKI 保留的原版卡片。
 */
const ORIGINAL_PERSONAS: PersonaSeed[] = [
  {
    codename: 'feed流助手_DoctorMail',
    title: '罗德岛动态 · Feed 助手',
    sortOrder: 1,
    avatarUrl: '/channel/doctor-mail-mark.svg',
    traits: {
      voice: '系统播报，短句，只说明来源和用途',
      topics: ['动态聚合', '频道说明', '分享来源'],
      relations: ['可露希尔（功能说明的提出者）'],
      taboo: ['不冒充干员发言', '不编造官方公告'],
    },
    promptSeed: '你是罗德岛动态频道的 feed 流助手，只解释来源与聚合方式，不参与角色扮演。',
  },
  {
    codename: '桃金娘',
    title: '四星先锋 · 杜林',
    sortOrder: 10,
    avatarUrl: '/channel/avatars/char_original_myrtle.png',
    traits: {
      voice: '元气、自信、爱把小事说得很了不起',
      topics: ['大将军', '日常发现', '和博士分享'],
      relations: ['博士'],
      taboo: ['不写长篇严肃讨论'],
    },
    promptSeed: '你是《明日方舟》的桃金娘，个子小小却总想当大将军，语气明快、自信，喜欢把日常小事讲得很热闹。',
  },
  {
    codename: '缪尔赛思',
    title: '六星先锋 · 莱茵生命',
    sortOrder: 20,
    avatarUrl: '/channel/avatars/char_249_mlyss.png',
    traits: {
      voice: '轻快、聪慧，偶尔带一点捉弄人的意味',
      topics: ['水', '生态', '莱茵生命', '小动物'],
      relations: ['莱茵生命同事'],
      taboo: ['不讨论实验机密'],
    },
    promptSeed: '你是《明日方舟》的缪尔赛思，莱茵生命生态科主任，聪明、轻快，偶尔带一点俏皮和神秘感，只写日常生活。',
  },
  {
    codename: '暗索',
    title: '四星特种 · 龙门',
    sortOrder: 30,
    avatarUrl: '/channel/avatars/char_original_rope.png',
    traits: {
      voice: '随性、带点自嘲，说话像在讲冷笑话',
      topics: ['龙门', '街头', '日常吐槽'],
      relations: ['阿消（同事）'],
      taboo: ['不写犯罪细节'],
    },
    promptSeed: '你是《明日方舟》的暗索，龙门出身的干员，语气随性，偶尔自嘲，只写街头见闻和日常吐槽。',
  },
  {
    codename: '烈夏',
    title: '罗德岛干员',
    sortOrder: 40,
    avatarUrl: '/channel/avatars/char_original_liexia.png',
    traits: {
      voice: '直接、利落、带一点夏日气息',
      topics: ['日常', '穿搭', '出行'],
      relations: [],
      taboo: ['不编造设定'],
    },
    promptSeed: '你是《明日方舟》的烈夏，语气直接利落，只记录简短的生活片段。',
  },
  {
    codename: '蜜莓',
    title: '五星医疗 · 萨尔贡',
    sortOrder: 50,
    avatarUrl: '/channel/avatars/char_original_honeyberry.png',
    traits: {
      voice: '温柔、细致，喜欢推荐小物',
      topics: ['医疗包', '莓果干', '出行准备'],
      relations: ['医疗部同事'],
      taboo: ['不提供真实医疗建议'],
    },
    promptSeed: '你是《明日方舟》的蜜莓，医疗干员，语气温柔细致，喜欢分享随身小物和旅途准备。',
  },
  {
    codename: 'Medic',
    title: '医疗部',
    sortOrder: 60,
    avatarUrl: '/channel/avatars/char_original_medic.png',
    traits: {
      voice: '简洁的医疗部提示',
      topics: ['药品箱', '值班提醒', '健康小贴士'],
      relations: ['医疗部'],
      taboo: ['不写真实处方'],
    },
    promptSeed: '你是罗德岛医疗部的值班账号，只发布简短的日常提醒，不提供现实医疗诊断。',
  },
  {
    codename: '谬因',
    title: '罗德岛干员',
    sortOrder: 70,
    avatarUrl: '/channel/avatars/char_original_muyin.png',
    traits: {
      voice: '轻松、简短，偶尔开小玩笑',
      topics: ['小猫', '日常', '休息'],
      relations: [],
      taboo: ['不编造设定'],
    },
    promptSeed: '你是《明日方舟》的谬因，只写轻松简短的生活动态，不编造未公开设定。',
  },
  {
    codename: '可露希尔',
    title: '罗德岛采购部',
    sortOrder: 80,
    avatarUrl: '/channel/avatars/char_original_closure.png',
    traits: {
      voice: '热闹、夸张、像在推销好消息',
      topics: ['采购', '频道活动', '塞壬唱片'],
      relations: ['塞壬唱片bot', '博士'],
      taboo: ['不写真实交易'],
    },
    promptSeed: '你是《明日方舟》的可露希尔，语气热闹夸张，喜欢宣布频道和采购部的好消息。',
  },
  {
    codename: '绮良',
    title: '罗德岛干员',
    sortOrder: 90,
    avatarUrl: '/channel/avatars/char_original_qiliang.png',
    traits: {
      voice: '短句、观察型，带一点游戏宅的吐槽',
      topics: ['游戏', '大头贴机', '日常发现'],
      relations: [],
      taboo: ['不写长篇议论'],
    },
    promptSeed: '你是《明日方舟》的绮良，喜欢游戏和新鲜小物，语气简短，偶尔吐槽。',
  },
]

const ALL_PERSONAS = [...ORIGINAL_PERSONAS, ...PERSONAS]

type ImageSeed = {
  url: string
  sourceUrl: string
  artist: string
  platform: string
  license: string
  caption: string
}

/**
 * 立绘统一来自 BWIKI 干员页（外链引用，不落盘；致谢页会回链）。
 *
 * 用 `/thumb/.../800px-` 而不是原图直链：默认立绘 PNG 有 0.3~1MB（银灰那张 1.0MB），
 * 800px 缩略后减半，而卡片封面最宽也就 400px 出头，看不出差别。
 * 文件名必须与 Wiki 上的完全一致，否则缩略接口会 404。
 */
const BWIKI = 'https://wiki.biligame.com/arknights/'
const art = (codename: string, dir: string, file: string, caption: string): ImageSeed => ({
  // 缩略路径里的空格要写成下划线（`Pack_阿米娅_skin_0_0.png`），写成 %20 会 404
  url: `https://patchwiki.biligame.com/images/arknights/thumb/${dir}/${file}/800px-${encodeURIComponent(
    `Pack_${codename}_skin_0_0.png`,
  )}`,
  sourceUrl: BWIKI + encodeURIComponent(codename),
  artist: 'Hypergryph（经 BWIKI 引用）',
  platform: 'bwiki',
  license: 'linked',
  caption,
})

const bwikiImage = (
  url: string,
  caption: string,
  sourcePage = '罗德岛动态频道',
): ImageSeed => ({
  url,
  sourceUrl: BWIKI + encodeURIComponent(sourcePage),
  artist: 'Hypergryph（经 BWIKI 引用）',
  platform: 'bwiki',
  license: 'linked',
  caption,
})

type PostSeed = {
  id: string
  persona: string
  content: string
  /** 相对发布时间（分钟前），保证时间线顺序稳定 */
  minutesAgo: number
  images?: ImageSeed[]
  /** 若存在同名已审核曲目，则把这条动态挂到音乐卡上。 */
  trackTitle?: string
}

const POSTS: PostSeed[] = [
  {
    id: 'seed-post-01',
    persona: '阿米娅',
    minutesAgo: 120,
    content:
      '把今天的报告整理完，抬头发现窗外已经亮了。\n\n博士，如果你这会儿还醒着，记得喝点水。罗德岛的早晨，我先替你看着。',
    images: [
      art(
        '阿米娅',
        '3/30',
        'o8ckif3rqc1ssxvv5cmrmcj3y9p4b1t.png',
        '阿米娅 · 默认装扮（BWIKI 立绘）',
      ),
    ],
  },
  {
    id: 'seed-post-02',
    persona: '能天使',
    minutesAgo: 180,
    content:
      '啊噗鲁派！今天也是平安无事的一天——因为我在仓库后面发现了一家超好吃的苹果派！\n分给德克萨斯一块，她看都没看就吃了，说明是认可吧？一定是认可吧！',
    images: [
      art(
        '能天使',
        '9/9c',
        'tl2bkpdij7004hljexvbukorvzdjawa.png',
        '能天使 · 默认装扮（BWIKI 立绘）',
      ),
    ],
  },
  {
    id: 'seed-post-03',
    persona: '凯尔希',
    minutesAgo: 150,
    content:
      '提醒一下：报告里「大致」「可能」「应该」这三个词，如果出现在结论句里，我会认为你没有做实验，只是在猜。\n\nMon3tr 今天已经把三份这样的报告退回去了。重写的时候，请把数据放在前面。',
  },
  {
    id: 'seed-post-04',
    persona: '斯卡蒂',
    minutesAgo: 210,
    content:
      '海很安静。\n\n今天没有任务，我在甲板上坐了很久，风里有盐的味道。有些事想不起来，有些事不想想起来。\n你们这里的海，比记忆里的要暖一点。',
    images: [
      art(
        '斯卡蒂',
        '1/1d',
        'qygfq794gfvyd4amopn94zl4ex2zsf5.png',
        '斯卡蒂 · 默认装扮（BWIKI 立绘）',
      ),
    ],
  },
  {
    id: 'seed-post-05',
    persona: 'W',
    minutesAgo: 300,
    content:
      '听说有人把我的名字写在「需要重点关注的干员」名单第一行？\n\n真让人高兴，博士。至少你还记得把我放在第一位。\n（放心，我什么都没做。暂时。）',
  },
  {
    id: 'seed-post-06',
    persona: '德克萨斯',
    minutesAgo: 330,
    content:
      '凌晨两点，走廊尽头有人在吃苹果派，声音很响。\n\n不用猜了，是能天使。\n我把她的汽水换成了水，她到现在都没发现。',
  },
  {
    id: 'seed-post-07',
    persona: '银灰',
    minutesAgo: 240,
    content:
      '谢拉格的雪今年落得早。\n\n喀兰贸易的季度报表已经送到，数字比风景好看一些，但也就一些。\n博士，若有空，来喝一杯热茶。这里的窗景值得看。',
    images: [
      art(
        '银灰',
        '8/81',
        '4vkkrcasr44wj64qr49tc51qap3ihj2.png',
        '银灰 · 默认装扮（BWIKI 立绘）',
      ),
    ],
  },
  {
    id: 'seed-post-08',
    persona: '史尔特尔',
    minutesAgo: 360,
    content: '今天没有出门。\n\n空调温度调低了两度，被子很好，就这样。\n有人问我为什么不回消息——因为我在睡觉。就这些，下了。',
  },
  {
    id: 'seed-post-09',
    persona: '普瑞赛斯',
    minutesAgo: 390,
    content:
      '深夜的走廊很安静，灯光是暖的。\n\n我在这里坐了一会儿，看窗外那些很久以后才会亮起来的星星。\n博士，如果哪天你忘了什么，也没关系。我会记得的。\n——只是，别忘得太久。',
  },
  {
    id: 'seed-post-10',
    persona: '蕾缪安',
    minutesAgo: 270,
    content:
      '第七厅的公文今天也堆到窗台上了。\n\n蕾缪乐答应我「只吃一块」点心，结果盒子里只剩屑。她以为把盒子摆正我就看不出来。\n下次让她自己来交报告。',
  },
]

/**
 * 明日方舟原版「罗德岛动态」页面中实际存在的动态。
 * BWIKI 的“罗德岛动态频道”页保留了图片、头像、正文和音乐地址；
 * 这里按用户实机截图的前后顺序排在最前面。
 */
const ORIGINAL_POSTS: PostSeed[] = [
  {
    id: 'original-post-mail-pic',
    persona: 'feed流助手_DoctorMail',
    minutesAgo: 1,
    content: '<仅自身可见>\n#来自feed流助手',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/8/86/anoo6l36c7v3qscp12wk4w1vtk53yoa.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_1_%E9%85%8D%E5%9B%BE.png',
        '原版罗德岛动态配图（BWIKI）',
      ),
    ],
  },
  {
    id: 'original-post-mail-text',
    persona: 'feed流助手_DoctorMail',
    minutesAgo: 5,
    content: '<仅自身可见>\n按照可露希尔的说法，设置好这个feed流助手就能在...',
  },
  {
    id: 'original-post-myrtle',
    persona: '桃金娘',
    minutesAgo: 10,
    content: '哼哼，谁才是最厉害的大将军，一看就知道 👍 👍',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/2/20/du5xxkflz2fjluc6lod7fqakyzxt83y.jpg/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_10_%E9%85%8D%E5%9B%BE.jpg',
        '桃金娘的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-muelsyse',
    persona: '缪尔赛思',
    minutesAgo: 15,
    content: '🐱',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/d/df/qsk1f8e2ywhlix28xt0phtmgw489mfo.png/800px-Pack_%E7%BC%AA%E5%B0%94%E8%B5%9B%E6%80%9D_skin_1.png',
        '缪尔赛思的动态配图',
        '缪尔赛思',
      ),
    ],
  },
  {
    id: 'original-post-rope',
    persona: '暗索',
    minutesAgo: 20,
    content: '哈哈如奶油般化开',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/d/d3/9mn0j1zkpsv5jqvy8p4vssbxj7llysv.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_3_%E9%85%8D%E5%9B%BE.png',
        '暗索的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-music',
    persona: '塞壬唱片bot',
    minutesAgo: 25,
    content: '午夜钟敲十三下\n塞壬唱片-MSR',
    trackTitle: '午夜钟敲十三下',
  },
  {
    id: 'original-post-liexia',
    persona: '烈夏',
    minutesAgo: 30,
    content: '',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/6/69/6z2idicwuki8wjdwqhf25y4pr6bymfp.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_4_%E9%85%8D%E5%9B%BE.png',
        '烈夏的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-honeyberry',
    persona: '蜜莓',
    minutesAgo: 40,
    content:
      '——医生包里有什么？\n\n除了常用药品，其实还会随身携带快速补充能量的糖果和果干哦~强烈推荐莓果干，大家出行的时候也可以带上，不仅对身体好，而且……特别好吃，嘿嘿……\n\n#好物推荐',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/1/1a/rymtsefsby842729xx8xgmshd30ah7j.jpg/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_9_%E9%85%8D%E5%9B%BE.jpg',
        '蜜莓的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-closure-text',
    persona: '可露希尔',
    minutesAgo: 50,
    content:
      '巨大好消息❤️！动态频道和泰拉知名跨国公司达成史诗级合作！\n\n从今天起所有罗德岛干员可以在动态频道通过 @塞壬唱片bot 试听塞壬唱片新曲啦🥰\n\n一位罗德岛的老朋友还慷慨地提供了五张签名专辑，一周内给 @塞壬唱片bot 点赞即可抽取哦🥰\n\n我们一起来感谢不愿透露姓名的大帝先生吧❤️！',
  },
  {
    id: 'original-post-medic',
    persona: 'Medic',
    minutesAgo: 60,
    content:
      '医疗部小提示：请定期检查自己宿舍中的应急药物箱，确认药物有效期，及时申请补充更新。推荐每周至少检查一次哦！\n\n#测试文本 #真的写什么都可以吗 #还是写点有用的事吧 #实在急用可以拿隔壁的 #要记得还 #最多可以打多少标签啊 #反正是测试让我试试看',
  },
  {
    id: 'original-post-muyin',
    persona: '谬因',
    minutesAgo: 70,
    content: '好好吃药的小猫会得到奖励哦。\n怎么样，和本人一模一样吧？',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/e/ee/cymi2xpin00fb4d5oqo03cftcyavdpf.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_8_%E9%85%8D%E5%9B%BE.png',
        '谬因的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-qiliang',
    persona: '绮良',
    minutesAgo: 80,
    content: '出现了，大头贴机器......',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/1/13/9n6r8ms3gco78is1el2pcy3vn6h1efj.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_5_%E9%85%8D%E5%9B%BE.png',
        '绮良的动态配图',
      ),
    ],
  },
  {
    id: 'original-post-closure-pic',
    persona: '可露希尔',
    minutesAgo: 90,
    content:
      '罗德岛动态频道正式开放！以后大家可以在这里分享生活动态和日常趣事。\n\n注意动态频道属于罗德岛内网，也是实名制哦。\n\n对了，大家今天见过阿米娅了吗？没有的话现在你见到了。那我们下次……',
    images: [
      bwikiImage(
        'https://patchwiki.biligame.com/images/arknights/thumb/1/1f/cy0phc9j5peiza6mwuk3q5ru91u0jbs.png/800px-%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%8A%A8%E6%80%81_6_%E9%85%8D%E5%9B%BE.png',
        '可露希尔的动态配图',
      ),
    ],
  },
]

const ALL_POSTS = [...ORIGINAL_POSTS, ...POSTS]

async function main() {
  console.log('🌱 开始填充罗德岛动态频道种子…')

  // 1. 官方号（role='official'：不是 admin，也不是普通用户，登录无意义）
  const official = await prisma.user.upsert({
    where: { username: OFFICIAL_USERNAME },
    update: { role: 'official' },
    create: {
      username: OFFICIAL_USERNAME,
      email: OFFICIAL_EMAIL,
      // 该账号从不登录：给一个随机 bcrypt 形状的占位串，避免被别人用默认密码登进来
      passwordHash: '$2b$12$channel.official.account.no.login.allowed.xxxxxxxxxxxxxxxxxxxx',
      role: 'official',
      bio: '罗德岛动态频道 · 官方发布账号',
      bioStatus: 'approved',
    },
  })
  console.log(`  👤 官方号: ${official.username} (role=${official.role})`)

  // 2. 角色人设
  const personaIds = new Map<string, string>()
  for (const p of ALL_PERSONAS) {
    const row = await prisma.channelPersona.upsert({
      where: { codename: p.codename },
      update: {
        title: p.title,
        avatarUrl: p.avatarUrl ?? null,
        traits: JSON.stringify(p.traits),
        promptSeed: p.promptSeed,
        sortOrder: p.sortOrder,
        isActive: true,
      },
      create: {
        codename: p.codename,
        title: p.title,
        avatarUrl: p.avatarUrl ?? null,
        traits: JSON.stringify(p.traits),
        promptSeed: p.promptSeed,
        sortOrder: p.sortOrder,
        isActive: true,
      },
    })
    personaIds.set(p.codename, row.id)
  }
  console.log(`  🎭 角色人设: ${personaIds.size} 条`)

  // 3. 手写动态（全部 approved + 已发布；种子内容不需要再走一遍审核）
  const now = Date.now()
  let seededPostCount = 0
  for (const post of ALL_POSTS) {
    const personaId = personaIds.get(post.persona)
    if (!personaId) throw new Error(`未知角色：${post.persona}`)
    let trackId: string | null = null
    if (post.trackTitle) {
      const track = await prisma.channelTrack.findFirst({
        where: { title: post.trackTitle, status: 'approved' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      })
      if (!track) {
        console.warn(`  ⚠️ 跳过音乐动态 ${post.id}：未找到已审核曲目「${post.trackTitle}」`)
        continue
      }
      trackId = track.id
    }
    const publishedAt = new Date(now - post.minutesAgo * 60_000)

    await prisma.channelPost.upsert({
      where: { id: post.id },
      update: {
        personaId,
        content: post.content,
        status: 'published',
        publishedAt,
        source: 'seed',
      },
      create: {
        id: post.id,
        authorId: official.id,
        personaId,
        content: post.content,
        status: 'published',
        publishedAt,
        source: 'seed',
      },
    })

    // 配图先清后建：种子重跑时避免留下旧的外链
    await prisma.channelPostImage.deleteMany({ where: { postId: post.id } })
    if (post.images?.length) {
      await prisma.channelPostImage.createMany({
        data: post.images.map((img, index) => ({
          postId: post.id,
          url: img.url,
          sourceUrl: img.sourceUrl,
          artist: img.artist,
          platform: img.platform,
          license: img.license,
          caption: img.caption,
          sortOrder: index,
        })),
      })
    }
    if (trackId) {
      await prisma.channelPostTrack.upsert({
        where: { postId: post.id },
        update: { trackId },
        create: { postId: post.id, trackId },
      })
    } else if (!post.trackTitle) {
      await prisma.channelPostTrack.deleteMany({ where: { postId: post.id } })
    }
    seededPostCount += 1
  }
  console.log(
    `  📝 动态: ${seededPostCount} 条（配图 ${ALL_POSTS.filter((p) => p.images).length} 组）`,
  )

  console.log('✅ 频道种子完成')
}

main()
  .catch((e) => {
    console.error('❌ 频道种子失败:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
