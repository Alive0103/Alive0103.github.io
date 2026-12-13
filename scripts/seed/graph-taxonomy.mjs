/**
 * Curated semantic taxonomy for Alive0103.github.io Knowledge Graph:
 * - 5 thematic clusters
 * - 20 cross-cutting core concept/motif nodes
 * - Curated semantic edges (article <-> article & article <-> concept) with explicit reasoning
 * - 5 curated reading trails
 */

export const clusters = [
  {
    id: 'agent-intelligence',
    name: 'Agent 与智能演进',
    enName: 'Agent & Intelligence',
    color: '#7c6ae6',
    darkColor: '#a78bfa',
    description: '围绕 ReAct、自我改进 RSI、上下文与记忆治理、信息熵度量及 AI 前沿工程的机制拆解。',
    anchor: { x: -240, y: -160 },
  },
  {
    id: 'engineering-systems',
    name: '工程规范与系统设计',
    enName: 'Engineering & Systems',
    color: '#3b82f6',
    darkColor: '#60a5fa',
    description: 'AI 编程时代的理解债务、事实与承诺建模、客服业务责任图与对话语用学、数字花园构建。',
    anchor: { x: 230, y: -170 },
  },
  {
    id: 'workplace-org',
    name: '职场博弈与组织现实',
    enName: 'Workplace & Organization',
    color: '#d97706',
    darkColor: '#fbbf24',
    description: '从学生思维到组织决策权、信息差、贡献可见度、边界设定与秋招实习的真实博弈。',
    anchor: { x: 260, y: 145 },
  },
  {
    id: 'macro-cycles',
    name: '宏观周期与投资思考',
    enName: 'Macro & Investing',
    color: '#059669',
    darkColor: '#34d399',
    description: '货币传导、通胀预期、汇率错配、周期「起承转合」、资产配置再平衡与金融信任边界。',
    anchor: { x: 0, y: 270 },
  },
  {
    id: 'subjectivity-life',
    name: '个体主体性与生活美学',
    enName: 'Subjectivity & Life',
    color: '#db2777',
    darkColor: '#f472b6',
    description: '在焦虑、创伤与标准时钟之外建立自我支持、撤回注意力、保住非功利热爱与鲜活感。',
    anchor: { x: -260, y: 135 },
  },
]

export const concepts = [
  {
    id: 'concept:fact-vs-promise',
    title: '事实、承诺与假设三分',
    cluster: 'engineering-systems',
    summary: '把已经发生且不可改写的事实、对外生效仍需履行的承诺、以及随时可能失效的设计假设拆开建模，防止新规则误伤旧订单或覆盖真实记录。',
    keywords: ['承诺', '事实', '假设', '退款', '订单', '合同', 'epistemic', 'commitment'],
  },
  {
    id: 'concept:verification-separation',
    title: '生成与独立验证隔离',
    cluster: 'agent-intelligence',
    summary: '不能让生成方案的人或模型自己当裁判。无论「三权分立」沙箱、形式化证明还是差分模糊测试，可靠进步必须来自独立、可复核的外部证据。',
    keywords: ['三权分立', 'Evaluator', 'Arbiter', '验证', '测试', '模糊测试', '过拟合', '同源'],
  },
  {
    id: 'concept:context-governance',
    title: '上下文治理与按需记忆',
    cluster: 'agent-intelligence',
    summary: '记忆不是堆向量库，上下文也不是全盘 grep。核心是分清范围、权威度与时效，按当前决策需要精准喂入结构化索引与证据。',
    keywords: ['记忆', '上下文', 'Context', 'Portal', 'Service Catalog', 'RAG', 'namespace', '遗忘'],
  },
  {
    id: 'concept:entropy-and-progress',
    title: '表达意外度与任务推进',
    cluster: 'agent-intelligence',
    summary: '一句话写得礼貌或统计熵高，不等于帮用户消除了任务不确定性；有时暴露异常反而让熵上升（贝叶斯惊讶），却是真正负责的起点。',
    keywords: ['信息熵', '条件熵', 'KL', '语义熵', '贝叶斯', '推进', '对话', 'grounding'],
  },
  {
    id: 'concept:understanding-debt',
    title: '学习倒置与理解债务',
    cluster: 'engineering-systems',
    summary: 'AI 时代知识缺口不再体现为「写不出来」，而是产出远远跑在可解释、可维护与临床判断前面，把未消化的问题赊成长期债务。',
    keywords: ['学习倒置', '理解债务', 'AI Coding', 'Vibe Coding', '过脑', 'XDU-CS-lab', '经验断代'],
  },
  {
    id: 'concept:service-continuity',
    title: '跨渠道连续性与一跟到底',
    cluster: 'engineering-systems',
    summary: '用户眼里的「你们」是跨时间、跨渠道的同一家机构。不能用单次会话 ID 替代问题 ID，也不能逼用户换个入口就把破损照片再发一遍。',
    keywords: ['跨渠道', '一跟到底', '工单', '问题 ID', '会话', '破损', '接管', '重复陈述'],
  },
  {
    id: 'concept:responsibility-mapping',
    title: '先画责任图与权限边界',
    cluster: 'engineering-systems',
    summary: '技术系统与组织协作在动手前都要先回答：这件事最终改变什么、谁有权批准、改完后用哪张业务回执证明它真的发生了。',
    keywords: ['责任图', '权限', '决策权', '执行权', '审批', 'Guarded', '回执', '组织架构'],
  },
  {
    id: 'concept:metric-illusion',
    title: '单一指标幻觉与伪精确',
    cluster: 'agent-intelligence',
    summary: '把多维质量压成「92 分」、用转人工率衡量客服、凭过去一年的基金冠军榜选基、或看一天暴涨判断牛熊，都是用单一数字遮蔽真实代价。',
    keywords: ['指标', '转人工率', 'QA', 'CSAT', '冠军魔咒', '五星评级', '总分', '最佳分数曲线'],
  },
  {
    id: 'concept:visibility-vs-hoarding',
    title: '贡献可见度与「留一手」张力',
    cluster: 'workplace-org',
    summary: '既要学会用结果、数据与协作上下文让关键价值被看见，又要警惕靠隐瞒流程阻止交接制造伪不可替代性——真正的壁垒是持续解新题与放手沉淀。',
    keywords: ['可见', '汇报', '不可替代', '留一手', '交接', '功劳', '抢功', '开源'],
  },
  {
    id: 'concept:clear-boundaries',
    title: '温柔而清楚的边界感',
    cluster: 'workplace-org',
    summary: '善良与负责如果不配套边界，就会变成无限承接杂活、含糊拖延或用熬夜透支扭曲团队排期；说「我需要确认优先级」不是不合群，而是保护可持续协作。',
    keywords: ['边界', '老实人', '盲从', '加班', '我尽量', '拒绝', '转发', '退出的自由'],
  },
  {
    id: 'concept:compound-vs-repetition',
    title: '可迁移复利 vs 一年重复十年',
    cluster: 'workplace-org',
    summary: '司龄增长不自动带来价值增长。要把经历变成可迁移方法与专长，用代码、媒体或稀缺能力乘上杠杆，而不是在原地把熟悉任务做到熟练。',
    keywords: ['十年', '重复', '复利', '杠杆', '专长', '可迁移', '天花板', 'T 型能力'],
  },
  {
    id: 'concept:imagined-reality-and-trust',
    title: '集体叙事与制度信任穿透',
    cluster: 'macro-cycles',
    summary: '货币、公司、头衔与银行存款都在依赖集体想象与制度契约运转；越是看起来省心流畅的入口，越需要穿透看清底层到底谁在承担信用与风险。',
    keywords: ['想象的现实', '信任', '存款保险', '村镇银行', '头衔', '公司治理', '信息差'],
  },
  {
    id: 'concept:cycles-and-expectations',
    title: '政策传导、预期差与周期错位',
    cluster: 'macro-cycles',
    summary: '政策变化、资金流向、企业盈利与市场情绪总存在时间差。无论是降准降息、通胀粘性还是「起承转合」，盯着单一滞后消息交易最容易踩空。',
    keywords: ['周期', '宽松', '降息', '通胀', '预期', '起承转合', '汇率', '政策底'],
  },
  {
    id: 'concept:margin-of-safety',
    title: '仓位纪律与生活安全垫',
    cluster: 'macro-cycles',
    summary: '从「睡得着觉」的基金仓位、6–12 个月刚性现金储备，到工作里保住跨领域联系与身体健康——所有逆向选择的真正前提，都是生活先有余地。',
    keywords: ['安全垫', '现金储备', '失眠', '仓位', '再平衡', '黄金', '杠杆', '余地'],
  },
  {
    id: 'concept:time-leverage-and-money',
    title: '时间主权与「地球Online货币」',
    cluster: 'macro-cycles',
    summary: '赚钱本是为了换回自由和感知幸福的空间；如果为了更高报酬把自己套进高压与麻木里，金钱就从工具反过来变成了主宰生活的游戏积分。',
    keywords: ['金钱', '地球online', '睡后收入', '自由', '房贷', '报酬', '价值交换'],
  },
  {
    id: 'concept:self-support-and-separation',
    title: '课题分离与自我支持系统',
    cluster: 'subjectivity-life',
    summary: '当周围人不看好、遭遇权威羞辱或身处求职与生活低谷时，把「别人的评价」和「我自己的行动与感受」分开，学会第一时间站在自己这一边。',
    keywords: ['课题分离', '莫向外求', '自我支持', '低谷', '被伤害', '自责', '纯粹'],
  },
  {
    id: 'concept:attention-and-unresolved',
    title: '撤回注意力与允许悬而未决',
    cluster: 'subjectivity-life',
    summary: '关掉红点与信息过载，把目光从失控的排行榜与最坏预想撤回手边能喝的三杯咖啡、五颗蓝莓——允许部分难题暂时无解，同时保留最小行动。',
    keywords: ['注意力', '信息断食', '悬而未决', '小数字', '未知', '无解', '乌镇', '不确定感'],
  },
  {
    id: 'concept:non-utilitarian-living',
    title: '非功利热爱与「第一次」体验',
    cluster: 'subjectivity-life',
    summary: '不为变现或证明给谁看而读书、弹琴、淘旧物或远行；每一次把抽象想象走成身体记忆的小体验，都在悄悄拓展人生的尺度与鲜活感。',
    keywords: ['爱好', '第一次', '非功利', '钢琴', '三毛', '撒哈拉', '义工', '鲜活'],
  },
  {
    id: 'concept:agent-infra-economics',
    title: 'Agent 基建与推理经济性',
    cluster: 'agent-intelligence',
    summary: '当模型不再只是聊天框，竞争迅速移向 Token 降本、决策路由拆分、Rust 确定性运行时、版本快照沙箱以及算力资本开支背后的真实回报账本。',
    keywords: ['Rust', 'Token', 'Decisions', '算力', 'capex', '冷启动', 'gVisor', '沙箱'],
  },
  {
    id: 'concept:female-engineer-agency',
    title: '「她应当」之外的工科主体性',
    cluster: 'subjectivity-life',
    summary: '面对 48:2 的简历比例、隐形性别假设与社会时钟催促，拒绝被温和的「她应当」规训，凭技术实力、自由意志与「铮铮且昂扬」的锐气自选坐标。',
    keywords: ['女面试官', '她应当', '结婚', '生孩子', '温铮', '自由意志', '逆天改命'],
  },
  {
    id: 'concept:continual-forgetting',
    title: '持续学习与「O」类遗忘漂移',
    cluster: 'agent-intelligence',
    summary: '当业务不断到达新实体类别却留不住旧数据时，旧实体退化为非实体背景「O」引发灾难性遗忘；无论是 UIE 双指针蒸馏还是 Agent 跨轮更新，核心都在平衡稳定性与可塑性。',
    keywords: ['NER', '类增量', '灾难性遗忘', 'UIE', '知识蒸馏', 'L&R', 'Continual Learning'],
  },
  {
    id: 'concept:kg-and-rag',
    title: '多源图谱对齐与端到端级联鲁棒性',
    cluster: 'agent-intelligence',
    summary: '单模块基准冠军未必是端到端系统冠军：从实体链接向量坍塌到 SelfKG 图对齐在上游噪声下反被 Raw 基线反超，证明 KG-RAG 必须守住溯源分级与联合重打分边界。',
    keywords: ['Knowledge Graph', 'RAG', 'BGE-M3', 'SelfKG', 'GAT', '实体链接', '实体对齐'],
  },
]

/**
 * Explicit article -> concept links (curated, high-precision cross-domain bridges).
 * Each link has an explicit reason explaining how the article embodies or challenges the concept.
 */
export const articleConceptLinks = [
  // concept:fact-vs-promise
  { from: '/posts/tech/规范编码实践', to: 'concept:fact-vs-promise', reason: '直接提出将代码上下文拆为「事实、承诺、假设」三类，防止改常量 30→14 误伤老订单' },
  { from: '/posts/tech/记忆管理场景解析', to: 'concept:fact-vs-promise', reason: '在客服记忆 schema 中把 commitment（承诺）与 user_stated 事实分开建模' },
  { from: '/posts/work/客服架构背后的业务选择', to: 'concept:fact-vs-promise', reason: '将「服务问题、处理承诺、业务事件」确立为系统三大一等对象' },
  { from: '/posts/work/一次对话，我们在做什么', to: 'concept:fact-vs-promise', reason: '区分「理解方案、口头同意、提交申请」与「业务实际已生效」五层证据' },
  { from: '/posts/work/所谓「职业素养」', to: 'concept:fact-vs-promise', reason: '剖析「我尽量」如何把技术不确定性混成别人用来排期的硬承诺' },
  { from: '/essays/善意需要清楚的工作边界', to: 'concept:fact-vs-promise', reason: '通过确认任务优先级与留痕「事项—结果—协作人」，避免默认承诺越滚越大' },

  // concept:verification-separation
  { from: '/posts/research-2026-12-14', to: 'concept:verification-separation', reason: 'FAST-Evolve 用 Generator/Evaluator/Arbiter 三权分立隔离生成与沙箱评审' },
  { from: '/posts/tech/ReAct和RSI', to: 'concept:verification-separation', reason: '强调模型自评易发散，必须依靠执行器返回、AIDE² ignition test 等可比证据' },
  { from: '/posts/tech/「熵」的流动', to: 'concept:verification-separation', reason: '区分语言生成上的自洽顺滑与基于真实工单状态的任务质量核验' },
  { from: '/posts/tech/规范编码实践', to: 'concept:verification-separation', reason: '警惕 AI 用同一套遗漏条件同步生成「代码+测试+说明」造成同源假证明' },
  { from: '/fresh/weekly-2026-10-11', to: 'concept:verification-separation', reason: '汇总 2 亿次差分模糊测试迁 Rust 与数学形式化验证升至 42%' },
  { from: '/fresh/weekly-2026-10-18', to: 'concept:verification-separation', reason: 'Sakana 提出 MASS 并警示同质自改进放大盲点，PG 19 因 AI 检出过快而延期' },

  // concept:context-governance
  { from: '/posts/tech/记忆管理场景解析', to: 'concept:context-governance', reason: '全景拆解四维分类、九大工程路线及「留下来、用得上、改得掉」生命周期' },
  { from: '/posts/research-2026-12-14', to: 'concept:context-governance', reason: '拆解 Spotify Portal 如何以服务目录按需注入上下文、帮 Claude Code 省下 90% Token' },
  { from: '/fresh/2026-12-14', to: 'concept:context-governance', reason: '记录社区从 Vibe Coding 转向 Context/Memory 工程与 RAG 横评祛魅' },
  { from: '/fresh/weekly-2026-10-18', to: 'concept:context-governance', reason: '对比 ByteByteGo 8 种 RAG 分块策略、Meta 主动记忆与 FlowSpec 目录门控' },
  { from: '/posts/tech/关于coding', to: 'concept:context-governance', reason: '提出用「参数超过 3 个即聚合上下文」和单一抽象层级控制人脑理解负载' },

  // concept:entropy-and-progress
  { from: '/posts/tech/「熵」的流动', to: 'concept:entropy-and-progress', reason: '以香农熵、条件互信息、贝叶斯惊讶与语义熵解剖会话评估的数学误区' },
  { from: '/posts/work/一次对话，我们在做什么', to: 'concept:entropy-and-progress', reason: '用语用学与会话修复解释为什么「礼貌长句」往往原地踏步' },
  { from: '/posts/work/客服架构背后的业务选择', to: 'concept:entropy-and-progress', reason: '指出光会聊天不改后台状态，无法消除用户的真实订单焦虑' },
  { from: '/fresh/2026-10-23', to: 'concept:entropy-and-progress', reason: '报道客服 QA 质检满分却与 CSAT 用户满意度严重脱节的一线复盘' },

  // concept:understanding-debt
  { from: '/posts/tech/关于coding', to: 'concept:understanding-debt', reason: '首次系统命名 AI Coding 带来的「学习倒置」与「理解债务」焦虑' },
  { from: '/posts/tech/规范编码实践', to: 'concept:understanding-debt', reason: '从「让代码过脑」进一步升级为「让后人有依据改对」的可持续责任' },
  { from: '/posts/work/AI之下，懂与不懂', to: 'concept:understanding-debt', reason: '直指 AI 时代工程师真正稀缺的是懂代码工程、业务细节与同理心' },
  { from: '/posts/things/实习小记', to: 'concept:understanding-debt', reason: '犀利指出「被 AI 淘汰的从来不是技术工具，而是停止独立思考的人的思维」' },
  { from: '/posts/things/小站介绍', to: 'concept:understanding-debt', reason: '记录 2022–2026 年「见证模型跃迁」与「经验断代挑战」并存的观察' },
  { from: '/fresh/2026-12-14', to: 'concept:understanding-debt', reason: '收录「大二神仙简历面试当场抓包 AI 作弊」的现实映照' },

  // concept:service-continuity
  { from: '/posts/work/客服架构背后的业务选择', to: 'concept:service-continuity', reason: '对比京东跨渠道「一跟到底」与多次进线预警，确立问题 ID 连续性' },
  { from: '/posts/tech/记忆管理场景解析', to: 'concept:service-continuity', reason: '用订单 O-1048 两天跨渠道破损售后串起读取、冲突消解与承诺履约' },
  { from: '/posts/work/一次对话，我们在做什么', to: 'concept:service-continuity', reason: '阐明用户心中的「你们」指向跨越昨天和今天的同一个机构责任主体' },
  { from: '/fresh/weekly-2026-10-11', to: 'concept:service-continuity', reason: 'Sanas Supervised AI 做到人机来电接管与交还时客户无需重复陈述' },
  { from: '/fresh/2026-10-24', to: 'concept:service-continuity', reason: 'Salesforce Headless 客服审批衔接与纯语音全双工中断修复案例' },

  // concept:responsibility-mapping
  { from: '/posts/work/客服架构背后的业务选择', to: 'concept:responsibility-mapping', reason: '总结做 Agent 前必先画一张明确「谁有权改、改完怎么证明」的责任图' },
  { from: '/posts/work/所谓「职业素养」', to: 'concept:responsibility-mapping', reason: '追问「谁没有坐在验收桌旁」，把隐蔽的外部代价纳入工程责任' },
  { from: '/essays/公司不是学校', to: 'concept:responsibility-mapping', reason: '点明职场评价看主动发现未定义问题与结果价值，同时要求组织明确目标与授权边界' },
  { from: '/essays/公司里的决策资源与信息', to: 'concept:responsibility-mapping', reason: '拆解企业内部决策权、执行权与监督权如何沿着预算、人事、项目线流动' },
  { from: '/essays/银行存款取不出时信任在哪里断裂', to: 'concept:responsibility-mapping', reason: '追问互联网入口、代理清算与持牌银行之间的底层责任与赔付边界' },
  { from: '/fresh/weekly-2026-10-04', to: 'concept:responsibility-mapping', reason: 'Guarded Commits 把 AI 外部写操作与人工审批绑成严格工作流事务' },

  // concept:metric-illusion
  { from: '/posts/tech/「熵」的流动', to: 'concept:metric-illusion', reason: '反对把复杂会话压缩成单一「92 分」，主张用 U（证据不足）保留未知' },
  { from: '/posts/work/客服架构背后的业务选择', to: 'concept:metric-illusion', reason: '揭穿靠兜圈子压低转人工率反而把未解决用户拖成明天二次进线的陷阱' },
  { from: '/posts/tech/ReAct和RSI', to: 'concept:metric-illusion', reason: '剖析「最佳分数曲线单调上升」与隐藏集重复筛选造成的进化假象' },
  { from: '/fresh/2026-10-23', to: 'concept:metric-illusion', reason: '客服 QA 高分与 CSAT 脱节，以及科技股收入高增却伴随负自由现金流' },
  { from: '/essays/基金排名为什么不能照单全收', to: 'concept:metric-illusion', reason: '拆解「冠军魔咒」与五星定量评级——历史收益榜买不到未来容量' },
  { from: '/essays/市场急跌反弹与周期判断', to: 'concept:metric-illusion', reason: '算清「跌 30% 再涨 30% 只回到 91」，驳斥单日大阳线定牛熊的错觉' },
  { from: '/essays/为什么努力却没有升职', to: 'concept:metric-illusion', reason: '破除「工时苦劳=晋升积分」幻觉，指出考评看重影响范围与可复用增量' },

  // concept:visibility-vs-hoarding
  { from: '/essays/为什么努力却没有升职', to: 'concept:visibility-vs-hoarding', reason: '区分「用结构化汇报让贡献可见」与「靠隐瞒信息阻止交接伪造不可替代」' },
  { from: '/essays/能力强为什么仍然不被重用', to: 'concept:visibility-vs-hoarding', reason: '辨析「收敛锋芒」是减少协作不确定性、主动同步进度，而非藏拙或任人抢功' },
  { from: '/essays/工作中的价值交换', to: 'concept:visibility-vs-hoarding', reason: '直面播客中「既鼓励协作又劝留一手」的内在矛盾并给出交接与隐私边界' },
  { from: '/posts/work/所谓「职业素养」', to: 'concept:visibility-vs-hoarding', reason: '以「如果有一天大家都离不开我」反问：守着别人接不走的组件其实是双输' },
  { from: '/essays/信息差与站队', to: 'concept:visibility-vs-hoarding', reason: '指出把经验写进文档交接出去不会削弱竞争力，反而腾出手解更难的题' },
  { from: '/posts/things/小站介绍', to: 'concept:visibility-vs-hoarding', reason: '身体力行「硬核知识无偿留存传承」，反对用信息差包装焦虑割韭菜' },

  // concept:clear-boundaries
  { from: '/essays/善意需要清楚的工作边界', to: 'concept:clear-boundaries', reason: '给出「先争取考虑时间、核对已有优先级、书面留痕协作」的落地边界法' },
  { from: '/essays/配合工作与保留判断', to: 'concept:clear-boundaries', reason: '划分「高配合度」与「秒答应不质疑的盲从」，明确原则底线替代方案' },
  { from: '/posts/work/所谓「职业素养」', to: 'concept:clear-boundaries', reason: '拒绝把透支健康与「周外强加 20 小时学习」合理化，保护新人说不的空间' },
  { from: '/essays/友情里的期待与告别', to: 'concept:clear-boundaries', reason: '展示没好意思当面拒绝转发请求而含糊拖延，反而如何演变成彻底拉黑' },
  { from: '/essays/在别人的日常里重新认识自己', to: 'concept:clear-boundaries', reason: '瑞士换宿提前干完活却被不断加码后选择离开，保住尝试与退出的自由' },

  // concept:compound-vs-repetition
  { from: '/essays/工作年限如何变成收入增长', to: 'concept:compound-vs-repetition', reason: '追问十年经历究竟是十次复利叠加，还是第一年的问题低水平重复十遍' },
  { from: '/essays/变化中的岗位与个人贡献', to: 'concept:compound-vs-repetition', reason: '用质检老周案例揭示长期只执行固定流程在智能自动化面前的脆弱性' },
  { from: '/essays/把努力放在值得积累的方向', to: 'concept:compound-vs-repetition', reason: '以「兴趣×能力×市场需求」与消费型/创造型兴趣筛除低产出忙碌' },
  { from: '/essays/职业发展的能力资源与行业边界', to: 'concept:compound-vs-repetition', reason: '区分「时间换钱的劳动」与「经验随时间滚雪球」的行业商业模式天花板' },
  { from: '/books/纳瓦尔宝典', to: 'concept:compound-vs-repetition', reason: '凝练「专长 × 杠杆 × 复利」心法：停止单纯出租时间，积累睡后复利' },
  { from: '/essays/想做的事', to: 'concept:compound-vs-repetition', reason: '写下核心心愿：「找到一种破局方法，让技术不随年纪贬值，保持年轻的心」' },

  // concept:imagined-reality-and-trust
  { from: '/books/人类简史', to: 'concept:imagined-reality-and-trust', reason: '提出全书题眼「想象的现实」：货币、国家与公司全凭集体相信获得真实力量' },
  { from: '/essays/银行存款取不出时信任在哪里断裂', to: 'concept:imagined-reality-and-trust', reason: '复盘持牌村镇银行存款看似符合 50 万规则与合规流程，却因账外代清断裂信任' },
  { from: '/essays/公司里的决策资源与信息', to: 'concept:imagined-reality-and-trust', reason: '穿透组织架构图与头衔表象，区分法定身份、股权与真实资源调动权' },
  { from: '/essays/信息差与站队', to: 'concept:imagined-reality-and-trust', reason: '提醒把「传闻与圈子默契」与「真实决策依据」拆开，不把安全感绑在单一靠山' },
  { from: '/essays/爱情', to: 'concept:imagined-reality-and-trust', reason: '质疑「到点必婚必育」的社会集体脚本，选择不被标准模板换走鲜活每一天' },

  // concept:cycles-and-expectations
  { from: '/essays/宽松政策怎样影响投资', to: 'concept:cycles-and-expectations', reason: '梳理信贷传导路径与宏观、周期、行业政策三类信息对估值及盈利的不同改写' },
  { from: '/essays/市场急跌反弹与周期判断', to: 'concept:cycles-and-expectations', reason: '构建政策—情绪—盈利「起承转合」模型与尖顶圆底观察框架' },
  { from: '/essays/通胀的来源预期与政策反应', to: 'concept:cycles-and-expectations', reason: '区分需求与供给通胀并借助 2022–2023 中国 CPI 事后数据证伪机械复制论' },
  { from: '/essays/人民币贬值背后的供需与预期', to: 'concept:cycles-and-expectations', reason: '对照美元指数强弱、政策分化与企业美元债错配机制解释汇率预期变化' },
  { from: '/essays/经济下行怎样传到个人生活', to: 'concept:cycles-and-expectations', reason: '推演局部高杠杆承压如何通过可选消费与预期收缩传导为全面体感寒意' },
  { from: '/fresh/weekly-2026-10-04', to: 'concept:cycles-and-expectations', reason: '透视 AI 算力资本开支 SPV 融资与企业端软件支出下降的两本账错位' },

  // concept:margin-of-safety
  { from: '/essays/六次投资失误留下的教训', to: 'concept:margin-of-safety', reason: '从频繁交易、假分散与杠杆打新付息亏 10% 总结出「单笔 1%」与不失眠原则' },
  { from: '/essays/基金下跌时先检查什么', to: 'concept:margin-of-safety', reason: '以「晚上还睡不睡得着」检视超配风险，破除大跌后必会反弹的幻想' },
  { from: '/essays/黄金在资产配置中的作用', to: 'concept:margin-of-safety', reason: '把黄金限定在 5%–10% 低相关压舱石与再平衡工具，并留心汇率和交易约束' },
  { from: '/essays/经济下行怎样传到个人生活', to: 'concept:margin-of-safety', reason: '强调备足 6–12 个月覆盖饮食医疗刚需的流动现金，才有资格谈逆向选择' },
  { from: '/essays/变化中的岗位与个人贡献', to: 'concept:margin-of-safety', reason: '呼吁平时保留跨部门关系、可迁移技能与身体睡眠余地以对抗组织变动' },
  { from: '/essays/在不被理解时建立自我支持', to: 'concept:margin-of-safety', reason: '介绍包含独立住所与「两年储蓄」在内的八项自我支持清单，同时提示现实门槛' },

  // concept:time-leverage-and-money
  { from: '/books/纳瓦尔宝典', to: 'concept:time-leverage-and-money', reason: '系统阐述「用专长与代码媒体杠杆换取睡后收入，再用内观减少欲望获得幸福」' },
  { from: '/essays/金钱', to: 'concept:time-leverage-and-money', reason: '直白对比月入一万的真切欢喜与加薪后变成「地球online虚拟货币」的高压套牢' },
  { from: '/essays/工作中的价值交换', to: 'concept:time-leverage-and-money', reason: '把一份工作拆成显性薪酬与可迁移项目积累两张账，拒绝无期限「以成长画饼」' },
  { from: '/essays/职业选择中的成长支持与报酬', to: 'concept:time-leverage-and-money', reason: '说明喜欢与稳定不能替代合理报酬与成长空间，学会在桌面上公开谈待遇' },
  { from: '/posts/tech/本站复刻指南', to: 'concept:time-leverage-and-money', reason: '把个人经验沉淀为可复刻的开源静态工程文档，是数字时代最小的免许可代码杠杆' },

  // concept:self-support-and-separation
  { from: '/posts/things/是啊，我也曾彻夜难眠', to: 'concept:self-support-and-separation', reason: '以 510 楼下一下午的静坐完成「工作只是工作」的课题分离与「莫向外求」转向' },
  { from: '/essays/在不被理解时建立自我支持', to: 'concept:self-support-and-separation', reason: '讲述顶住反对辞职赴英时如何在迷茫期充当自己最坚定的「导演与同伴」' },
  { from: '/essays/被伤害之后重新站在自己这边', to: 'concept:self-support-and-separation', reason: '从校园权威羞辱与自责讨好中抽身，承认没准备好讲述时也能允许自己停下来' },
  { from: '/essays/低谷里的等待选择与生活', to: 'concept:self-support-and-separation', reason: '揭示在无明确终点与催收重压下，如何用阅读电影和睡眠节奏稳住自我价值' },
  { from: '/posts/things/纯粹的人', to: 'concept:self-support-and-separation', reason: '仅两行手记直击原点：「工作就只是工作吗？」——课题分离最初的火种' },

  // concept:attention-and-unresolved
  { from: '/essays/减少信息输入允许事情暂时无解', to: 'concept:attention-and-unresolved', reason: '通过关掉红点与睡前清晨一小时断联，练习区分已发生事实与脑中最坏预想' },
  { from: '/essays/把注意力放回已经拥有的生活', to: 'concept:attention-and-unresolved', reason: '借「喝三杯咖啡、吃五颗蓝莓」的小数字练习把评估权从外部榜单夺回当下' },
  { from: '/essays/封控中的物资照护与不确定感', to: 'concept:attention-and-unresolved', reason: '记录家里有粮却陷入《开端》式未知等待时的无力感，呼吁明确可控预期' },
  { from: '/posts/tech/「熵」的流动', to: 'concept:attention-and-unresolved', reason: '在工程层面同样坚持保留「U = 证据不足」，不强行给暂未判明的状态编造答案' },

  // concept:non-utilitarian-living
  { from: '/essays/让爱好成为生活里长久的陪伴', to: 'concept:non-utilitarian-living', reason: '讲述三毛与撒哈拉、成年买回雅马哈钢琴与中古旧物，证明爱好无需拿来变现才值得' },
  { from: '/essays/为生活留出第一次', to: 'concept:non-utilitarian-living', reason: '把「是否增加了新体验」设为成长尺度，小到去一家新咖啡馆消磨一下午' },
  { from: '/essays/在别人的日常里重新认识自己', to: 'concept:non-utilitarian-living', reason: '借无家具东京公寓、冰岛木屋与斯里兰卡义工看见「观光与共处」带来的自我重塑' },
  { from: '/essays/想做的事', to: 'concept:non-utilitarian-living', reason: '九行清单里的邮轮、木屋阅读与恢复鲜活感，是对抗工具理性的生活锚点' },
  { from: '/essays/随笔', to: 'concept:non-utilitarian-living', reason: '界定随笔是「还没想清楚先记下来、只负责诚实」的半途花园' },

  // concept:agent-infra-economics
  { from: '/posts/research-2026-12-14', to: 'concept:agent-infra-economics', reason: '把 Spotify Portal 90% Token 降本与 Cloudflare 4000 万仓库轻沙箱并置为进化基座' },
  { from: '/fresh/2026-10-23', to: 'concept:agent-infra-economics', reason: 'OpenAI Decisions API 拆出廉价决策路由，对照 Meta 算力开支致自由现金流转负' },
  { from: '/fresh/2026-10-24', to: 'concept:agent-infra-economics', reason: '聚焦 500PB Habitat 压延十倍、国产开放权重 MoE 与 AI 芯片算力业绩验证' },
  { from: '/fresh/2026-12-14', to: 'concept:agent-infra-economics', reason: '观察 Rust 原生运行时（Infire/Phoenix）因 Agent 高并发确定性需求全面回潮' },
  { from: '/fresh/weekly-2026-10-04', to: 'concept:agent-infra-economics', reason: '算清常驻后台 Agent、对象存储取代专用向量库与 80 亿芯片 SPV 回租两本账' },
  { from: '/fresh/weekly-2026-10-11', to: 'concept:agent-infra-economics', reason: 'CobbleDB、gVisor 快照压低 89% 冷启动延迟标志着竞争重心移出模型层' },
  { from: '/fresh/weekly-2026-10-18', to: 'concept:agent-infra-economics', reason: '开放模型井喷背后，供应链投毒、PG 19 修不完的 bug 与银行甩卖数据中心债齐聚台前' },

  // concept:female-engineer-agency
  { from: '/posts/things/实习小记', to: 'concept:female-engineer-agency', reason: '在 48:2 性别比与劝转销售的善意建议前，守住「她应当」之外的自由意志' },
  { from: '/posts/things/是啊，我也曾彻夜难眠', to: 'concept:female-engineer-agency', reason: '以「不要祝她贤良淑德……祝我们铮铮且昂扬」定下花名温铮的主体宣言' },
  { from: '/essays/爱情', to: 'concept:female-engineer-agency', reason: '一头拒绝婚育标准时钟，一头为「上百位前辈仅一位女面试官」的工科女性平权发声' },

  // concept:continual-forgetting
  { from: '/posts/tech/nlp-ner-continual-learning', to: 'concept:continual-forgetting', reason: '源码级解剖类增量 NER 的「O」类语义漂移、UIE 蒸馏与 L&R 两阶段回放机制' },
  { from: '/posts/tech/ReAct和RSI', to: 'concept:continual-forgetting', reason: '追问系统跨版本迭代如何积累新能力而不被错误更新与覆盖侵蚀' },
  { from: '/posts/tech/记忆管理场景解析', to: 'concept:continual-forgetting', reason: '解析长时记忆写入、整合与遗忘时如何防止新规则悄悄覆写历史事实' },
  { from: '/posts/things/是啊，我也曾彻夜难眠', to: 'concept:continual-forgetting', reason: '记录大二物理性战栗接下【智慧典藏】大模型抗遗忘项目的科研原点' },

  // concept:kg-and-rag
  { from: '/posts/tech/knowledge-graph-rag', to: 'concept:kg-and-rag', reason: '全仓拆解 ES 七向量字段、SelfKG 无监督图对齐、EL→EA 级联翻转与 kg_rag 溯源边界' },
  { from: '/posts/tech/记忆管理场景解析', to: 'concept:kg-and-rag', reason: '专节剖析图与时序记忆架构如何用结构化关系弥补纯文本切块的碎片化' },
  { from: '/posts/research-2026-12-14', to: 'concept:kg-and-rag', reason: 'Spotify Portal 的服务目录检索与 KG-RAG 同向印证结构化元数据按需注入的价值' },
  { from: '/fresh/2026-12-14', to: 'concept:kg-and-rag', reason: '呼应社区围绕「Agent Memory 横评不如 RAG」掀起的检索机制反思' },

  // Additional concept bridges for the two flagship code audits
  { from: '/posts/tech/knowledge-graph-rag', to: 'concept:metric-illusion', reason: '揭穿 NER F1 从 98.26% 掉回 80.37%、Oracle 路由 0.8271 与单模块冠军端到端反转三处指标幻觉' },
  { from: '/posts/tech/nlp-ner-continual-learning', to: 'concept:verification-separation', reason: '用「声称 vs 源码对照表」逐行审计揪出 FGM 拼写空转、KLDivLoss 未取对数等 6 个隐藏 Bug' },
  { from: '/posts/tech/knowledge-graph-rag', to: 'concept:verification-separation', reason: '跑通端到端 EL→EA 交集盲测并严格分标黄金对齐与 raw_embedding 预测证据' },
]

/**
 * Curated cross-article semantic edges with explicit reasoning.
 * relationType: 'echo' (逻辑呼应) | 'complement' (结构互补) | 'tension' (观点张力) | 'evolution' (思想演进)
 */
export const semanticEdges = [
  // Tech <-> Tech & Work
  {
    source: '/posts/tech/ReAct和RSI',
    target: '/posts/research-2026-12-14',
    type: 'evolution',
    reason: '前者警告模型「自评过拟合与错误继承」，后者用 FAST-Evolve「三权分立」给出架构解法',
  },
  {
    source: '/posts/tech/关于coding',
    target: '/posts/tech/规范编码实践',
    type: 'evolution',
    reason: '从 AI Coding 带来的「学习倒置」焦虑出发，演化成一套对后来者负责的契约式编码哲学',
  },
  {
    source: '/posts/tech/关于coding',
    target: '/posts/work/AI之下，懂与不懂',
    type: 'echo',
    reason: '长文与三行随想同声提醒：代码越快生成，工程师越要靠工程、业务与同理心立身',
  },
  {
    source: '/posts/tech/规范编码实践',
    target: '/posts/work/所谓「职业素养」',
    type: 'echo',
    reason: '同源重读 Uncle Bob 两本书后的清醒反思：拒做透支排期的孤勇者，留出后来者能改对的依据',
  },
  {
    source: '/posts/tech/规范编码实践',
    target: '/posts/tech/记忆管理场景解析',
    type: 'complement',
    reason: '分别从代码库与 Agent 记忆库出发，共同要求区分「已发生事实、历史规则、仍有效的承诺」',
  },
  {
    source: '/posts/work/一次对话，我们在做什么',
    target: '/posts/work/客服架构背后的业务选择',
    type: 'complement',
    reason: '一表一里：前者从语用学拆解用户每句话的期待与修复，后者在后台画出业务责任图与三对象',
  },
  {
    source: '/posts/work/客服架构背后的业务选择',
    target: '/posts/tech/记忆管理场景解析',
    type: 'complement',
    reason: '客服架构把「问题、承诺、事件」立为一等公民，记忆篇给出它们的存储 schema、权威冲突与跨渠道读写链',
  },
  {
    source: '/posts/tech/「熵」的流动',
    target: '/posts/work/一次对话，我们在做什么',
    type: 'complement',
    reason: '分别用信息论（条件互信息/语义熵）与会话分析（Grounding/Repair）界定「这句回复有没有推进问题」',
  },
  {
    source: '/posts/tech/「熵」的流动',
    target: '/posts/tech/ReAct和RSI',
    type: 'echo',
    reason: '都在警示指标陷阱：客服对话轮次减少或实验最高分上升，可能只是草率结束或筛选过拟合',
  },
  {
    source: '/posts/research-2026-12-14',
    target: '/posts/tech/记忆管理场景解析',
    type: 'echo',
    reason: 'Spotify Portal 的服务目录索引与 Mem0/图谱记忆都在用结构化元数据替代文本暴力扫描',
  },
  {
    source: '/posts/things/小站介绍',
    target: '/posts/tech/本站复刻指南',
    type: 'complement',
    reason: '前者写下「硬核知识不藏私」的初心，后者交出整座数字花园的 Valaxy/Twikoo 复刻蓝图',
  },

  // Things / Personal <-> Work / Tech / Essays
  {
    source: '/posts/things/实习小记',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'complement',
    reason: '40 场后端面试的冷静方法论，与四段实习及秋招 21 面背后的真实悲欢互相印证',
  },
  {
    source: '/posts/things/是啊，我也曾彻夜难眠',
    target: '/posts/work/所谓「职业素养」',
    type: 'evolution',
    reason: '实习时那句「做不完就加班呗」被后者亲自拆解重构，完成从拼命兜底到课题分离的蜕变',
  },
  {
    source: '/posts/things/纯粹的人',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'evolution',
    reason: '那句孤零零的「工作就只是工作吗？」，在四年求职长文的末尾长成了「工作只是工作」的答案',
  },
  {
    source: '/posts/things/实习小记',
    target: '/essays/爱情',
    type: 'echo',
    reason: '48:2 的简历比例与上百位前辈仅一位女面试官，共同记录了工科女性拒绝预设模板的锐气',
  },
  {
    source: '/posts/things/小站介绍',
    target: '/posts/tech/关于coding',
    type: 'echo',
    reason: '同属 22 级在「模型跃迁与经验断代」夹缝里的真实体感，用开源作业与慢下来重筑底座',
  },
  {
    source: '/posts/things/是啊，我也曾彻夜难眠',
    target: '/posts/work/客服架构背后的业务选择',
    type: 'echo',
    reason: '阿里云 QuickService 智能客服的真实实习血泪，为后来冷静画清客服业务责任图埋下根系',
  },

  // Fresh <-> Tech & Work
  {
    source: '/fresh/2026-12-14',
    target: '/posts/research-2026-12-14',
    type: 'complement',
    reason: '同日日报追踪 GPT-6.3 Astra、Rust 浪潮与 Memory 争议，科研精读同步深挖 FAST-Evolve 与 Portal',
  },
  {
    source: '/fresh/2026-10-23',
    target: '/posts/tech/「熵」的流动',
    type: 'echo',
    reason: '日报中「QA 质检满分却与 CSAT 满意度撕裂」的行业复盘，正是信息熵评价文里的现实靶心',
  },
  {
    source: '/fresh/2026-10-24',
    target: '/posts/tech/规范编码实践',
    type: 'echo',
    reason: 'Stack Overflow 用特征化测试留住历史系统副作用，恰好印证「改代码前先保留历史事实」的原则',
  },
  {
    source: '/fresh/weekly-2026-10-04',
    target: '/posts/work/客服架构背后的业务选择',
    type: 'echo',
    reason: 'Guarded Commits 将人工审批变成事务与「批准不等于已发生」，与客服责任建模不谋而合',
  },
  {
    source: '/fresh/weekly-2026-10-11',
    target: '/posts/work/一次对话，我们在做什么',
    type: 'echo',
    reason: 'Sanas 监督式接管做到「客户无需重复陈述」，直击多轮对话跨交接保持共同基础的难点',
  },
  {
    source: '/fresh/weekly-2026-10-18',
    target: '/posts/tech/ReAct和RSI',
    type: 'echo',
    reason: 'Sakana MASS 自改进放大盲点与 PG 19 被 AI 审到跳票，提供了 RSI 验证瓶颈的鲜活现场',
  },

  // Workplace Essays <-> Tech / Work / Each Other
  {
    source: '/essays/公司不是学校',
    target: '/essays/工作中的价值交换',
    type: 'evolution',
    reason: '破除等待老师批作业的心态后，进一步学会用平台项目交换可迁移能力而非苦等认可',
  },
  {
    source: '/essays/工作中的价值交换',
    target: '/essays/工作年限如何变成收入增长',
    type: 'complement',
    reason: '明确「在公司积累了什么」之后，再拿技能清单对照招聘市场检验它是否真具备稀缺复利',
  },
  {
    source: '/essays/为什么努力却没有升职',
    target: '/essays/能力强为什么仍然不被重用',
    type: 'complement',
    reason: '前者看「努力有没有接上核心需求与组织空间」，后者拆「单点能手如何迈向团队可托付感」',
  },
  {
    source: '/essays/信息差与站队',
    target: '/essays/公司里的决策资源与信息',
    type: 'complement',
    reason: '一边教人在非正式圈子之外保留独立判断，一边沿着预算、人事、项目线看穿正式与隐性实权',
  },
  {
    source: '/essays/善意需要清楚的工作边界',
    target: '/essays/配合工作与保留判断',
    type: 'complement',
    reason: '高配合度不是无底线接杂活；既要问清需求真实目的，也要用排期和书面留痕护住自己的时间',
  },
  {
    source: '/essays/善意需要清楚的工作边界',
    target: '/posts/work/所谓「职业素养」',
    type: 'echo',
    reason: '两篇跨栏目互相照亮：职场随笔讲「老实人不等于无限承接」，工程随笔讲「不拿熬夜兜底歪曲排期」',
  },
  {
    source: '/essays/把努力放在值得积累的方向',
    target: '/essays/职业发展的能力资源与行业边界',
    type: 'evolution',
    reason: '先剔除低效忙碌、用兴趣×能力×市场选点，再抬头审视所在行业究竟是时间换钱还是复利增长',
  },
  {
    source: '/essays/工作年限如何变成收入增长',
    target: '/essays/变化中的岗位与个人贡献',
    type: 'echo',
    reason: '同时指向「第一年问题重复十年」与「质检老周按旧流程被替换」的警惕，倡导 T 型关键技能',
  },
  {
    source: '/essays/职业选择中的成长支持与报酬',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'echo',
    reason: '雅静在恶劣代理商流泪 vs 大厂容错加薪，恰好对应作者在高压实习与快手氛围间的切身对照',
  },
  {
    source: '/essays/配合工作与保留判断',
    target: '/posts/work/一次对话，我们在做什么',
    type: 'echo',
    reason: '表面秒回「好的马上」却没对齐真实目标，与对话里「口头确认却没接上事实」同源同构',
  },
  {
    source: '/essays/工作中的价值交换',
    target: '/posts/tech/规范编码实践',
    type: 'tension',
    reason: '播客流露出「怕被替代不妨留一手」，而工程篇坚决主张「让后人有依据把我改对」与透明交接',
  },

  // Macro / Finance / Books <-> Essays & Work
  {
    source: '/books/纳瓦尔宝典',
    target: '/essays/金钱',
    type: 'tension',
    reason: '书摘拆解「专长×杠杆」挣睡后自由，随笔直面加薪后依然被「地球online虚拟货币」套牢的真实困惑',
  },
  {
    source: '/books/纳瓦尔宝典',
    target: '/essays/工作年限如何变成收入增长',
    type: 'echo',
    reason: '「靠出租时间无法致富」直接对应「不能把第一年的工时机械卖十年」的职场定价思考',
  },
  {
    source: '/books/人类简史',
    target: '/essays/银行存款取不出时信任在哪里断裂',
    type: 'echo',
    reason: '货币与银行本就是「集体相信的想象现实」；当账外代清击穿契约外观，信任链条也随之断裂',
  },
  {
    source: '/books/人类简史',
    target: '/essays/金钱',
    type: 'echo',
    reason: '看穿农业革命驯化人类与现代消费脚本后，才能在「高生活质量却满溢不开心」的套牢里清醒抽身',
  },
  {
    source: '/essays/基金下跌时先检查什么',
    target: '/essays/基金排名为什么不能照单全收',
    type: 'complement',
    reason: '买前看清榜单规模陷阱与定量星级边界，跌时才能按持仓、睡眠承受力与原逻辑冷静体检',
  },
  {
    source: '/essays/六次投资失误留下的教训',
    target: '/essays/基金下跌时先检查什么',
    type: 'complement',
    reason: '十五年踩坑录里的「假分散、加杠杆付息与越跌越加」为四步体检表提供了血泪反面教材',
  },
  {
    source: '/essays/宽松政策怎样影响投资',
    target: '/essays/市场急跌反弹与周期判断',
    type: 'complement',
    reason: '先顺着信贷渠道与行业政策看清盈利和估值怎么变，再用「起承转合」避免把政策底当立刻反转',
  },
  {
    source: '/essays/通胀的来源预期与政策反应',
    target: '/essays/黄金在资产配置中的作用',
    type: 'complement',
    reason: '搞清实际利率、供给通胀与央行紧缩之后，才能准确定位黄金 5%–10% 对冲而非暴涨幻想的角色',
  },
  {
    source: '/essays/通胀的来源预期与政策反应',
    target: '/essays/人民币贬值背后的供需与预期',
    type: 'echo',
    reason: '同期宏观观察双视角：美欧紧缩与供需错配一面推升通胀，一面拉扯中美利差与汇率预期',
  },
  {
    source: '/essays/经济下行怎样传到个人生活',
    target: '/essays/六次投资失误留下的教训',
    type: 'echo',
    reason: '共同敲定硬底线：备足 6–12 个月刚性生活现金再做单笔小额配置，永远别拿杠杆赌明天收入',
  },
  {
    source: '/essays/封控中的物资照护与不确定感',
    target: '/essays/经济下行怎样传到个人生活',
    type: 'evolution',
    reason: '相隔一个半月的上海封控实感与宏观推演，记录停摆日常如何化作对现金安全垫与可预期感的呼吁',
  },
  {
    source: '/essays/银行存款取不出时信任在哪里断裂',
    target: '/essays/公司里的决策资源与信息',
    type: 'echo',
    reason: '表面流程再光滑也不能免于穿透追问：一边查存款底层受保机构，一边查公司实际审批与预算归属',
  },

  // Subjectivity / Life Essays <-> Each Other & Books
  {
    source: '/essays/在不被理解时建立自我支持',
    target: '/essays/被伤害之后重新站在自己这边',
    type: 'complement',
    reason: '一个是顶着不解做重大决定时怎么给自己搭脚手架，一个是被权威羞辱后怎么停止反刍自责',
  },
  {
    source: '/essays/低谷里的等待选择与生活',
    target: '/essays/在不被理解时建立自我支持',
    type: 'echo',
    reason: '空窗等待、账单焦虑与独白自勉共同验证：支撑不需要等结果兑现才开始，日常微行动先托住人',
  },
  {
    source: '/essays/减少信息输入允许事情暂时无解',
    target: '/essays/把注意力放回已经拥有的生活',
    type: 'complement',
    reason: '先把手机和红点请出卧室做减法，再把腾出的注意力放回「三杯咖啡五颗蓝莓」的日常拥有感',
  },
  {
    source: '/essays/把注意力放回已经拥有的生活',
    target: '/books/纳瓦尔宝典',
    type: 'echo',
    reason: '「停止把精彩当幸福、用小数字内观」正是在日常层面演练纳瓦尔说的「幸福是一种可习得的技能」',
  },
  {
    source: '/essays/减少信息输入允许事情暂时无解',
    target: '/posts/tech/「熵」的流动',
    type: 'echo',
    reason: '生活里允许难题暂时悬而未决，算法系统里坚持保留 `U = 证据不足`——跨领域对抗强求虚假确定性',
  },
  {
    source: '/essays/为生活留出第一次',
    target: '/essays/在别人的日常里重新认识自己',
    type: 'complement',
    reason: '都用物理位移与陌生体验打破「理所当然」的预设：在冰岛、东京与拉萨的日常细节里重认自己',
  },
  {
    source: '/essays/为生活留出第一次',
    target: '/essays/让爱好成为生活里长久的陪伴',
    type: 'echo',
    reason: '一边不断替生活增加微小的「第一次」，一边借三毛、雅马哈钢琴与旧物守住长期的自我回响',
  },
  {
    source: '/essays/让爱好成为生活里长久的陪伴',
    target: '/essays/想做的事',
    type: 'echo',
    reason: '「没有一项特别精通也值得热爱」与「在秋千木屋看书、保持鲜活」彼此照映非功利的人生锚点',
  },
  {
    source: '/essays/友情里的期待与告别',
    target: '/essays/被伤害之后重新站在自己这边',
    type: 'echo',
    reason: '都细微刻画了人际关系里因为羞耻、讨好或未说出口的边界而留下的遗憾与自我和解',
  },
  {
    source: '/essays/爱情',
    target: '/essays/为生活留出第一次',
    type: 'echo',
    reason: '一个拒绝按社会时钟匆忙交卷，一个以新经验而非房车婚姻标尺重新定义三十四岁的成长',
  },
  {
    source: '/essays/金钱',
    target: '/essays/把注意力放回已经拥有的生活',
    type: 'echo',
    reason: '跳出「地球online积分攀比」与「演给别人看的精彩人生」，重拾对简单日常的感知力',
  },
  {
    source: '/essays/随笔',
    target: '/posts/things/小站介绍',
    type: 'complement',
    reason: '如果说技术博负责「想清楚后讲给后来者听的体面」，随笔栏目就留给「还没想透但先诚实落笔」',
  },

  // Richer bridges among published articles (zero dead ends in SSG production mode)
  {
    source: '/books/人类简史',
    target: '/books/纳瓦尔宝典',
    type: 'complement',
    reason: '前者宏观拆穿货币与公司作为「集体想象」的演进脚本，后者微观教你用专长和免许可杠杆拿回个人主权',
  },
  {
    source: '/books/人类简史',
    target: '/essays/爱情',
    type: 'echo',
    reason: '「农业革命束缚个体幸福」与「拒绝拿鲜活当下交换标准婚育剧本」同样是对「理所当然」的清醒质疑',
  },
  {
    source: '/essays/想做的事',
    target: '/books/纳瓦尔宝典',
    type: 'echo',
    reason: '愿景清单里「让技术不随年纪贬值的破局方法」，与纳瓦尔「用专长与杠杆对抗时间出租」高度共振',
  },
  {
    source: '/essays/想做的事',
    target: '/essays/爱情',
    type: 'echo',
    reason: '九行鲜活清单与二十二岁拒绝社会时钟的发问，共同拼出作者对「自由、教育公平与不妥协」的价值坐标',
  },
  {
    source: '/essays/想做的事',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'echo',
    reason: '清单里「推动一点点教育公平、写文章帮人、重新变得鲜活」，正是四年自传长信末尾的精神余韵',
  },
  {
    source: '/posts/things/小站介绍',
    target: '/posts/things/实习小记',
    type: 'complement',
    reason: '小站承诺「硬核知识不割韭菜」，实习小记直接交出 40 场面试提炼的业务 Owner 干货',
  },
  {
    source: '/posts/things/小站介绍',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'complement',
    reason: '一个是面向访客的院落门牌与开源初心，一个是写给自己的四年暗夜与花名「温铮」来历',
  },
  {
    source: '/posts/tech/本站复刻指南',
    target: '/posts/tech/「熵」的流动',
    type: 'complement',
    reason: '前者把静态数字花园的工程与文档做到纤毫毕现，后者示范如何把复杂信息论拆成可复现的公式与工单实践',
  },
  {
    source: '/fresh/2026-12-14',
    target: '/posts/tech/「熵」的流动',
    type: 'echo',
    reason: '当 GPT-6.3 与社区激烈争论记忆与生成质量时，信息熵与任务进展二分法提供了冷静的度量尺',
  },
  {
    source: '/fresh/2026-12-14',
    target: '/posts/things/实习小记',
    type: 'echo',
    reason: '日报记录「大二神仙简历面试抓包 AI 作弊」，与实习小记「被筛选淘汰的是停止思考的思维」隔空击掌',
  },
  {
    source: '/fresh/2026-10-23',
    target: '/fresh/2026-10-24',
    type: 'evolution',
    reason: '两天连续晨报串联起 AI 降本路由（Decisions API）到国产开放权重与端云语音双工的密集推进',
  },
  {
    source: '/fresh/weekly-2026-10-04',
    target: '/fresh/weekly-2026-10-11',
    type: 'evolution',
    reason: '从常驻后台 Agent 与 SPV 算力账本，推进到模型降本 75% 后工程竞争外移至数据库重写与差分验证',
  },
  {
    source: '/fresh/weekly-2026-10-11',
    target: '/fresh/weekly-2026-10-18',
    type: 'evolution',
    reason: '上期惊叹 AI 重塑编码链路，下期直面「AI 找错比人修更快」导致 PG 19 跳票、供应链投毒与算力债抛售',
  },
  {
    source: '/fresh/weekly-2026-10-18',
    target: '/fresh/2026-12-14',
    type: 'evolution',
    reason: '十月中旬埋下的 Rust 运行时、沙箱隔离与 Memory 争议，在 12.14 日报的 Cloudflare Infire 与社区祛魅中继续发酵',
  },
  {
    source: '/essays/公司不是学校',
    target: '/essays/配合工作与保留判断',
    type: 'complement',
    reason: '刚迈出校园要戒掉等老师布置考题的惯性，进入协作后更要戒掉不问目标只顾秒答应的盲从',
  },
  {
    source: '/posts/tech/nlp-ner-continual-learning',
    target: '/posts/tech/knowledge-graph-rag',
    type: 'complement',
    reason: '【智慧典藏】双仓姐妹篇：前者攻克类增量实体抽取抗遗忘，后者贯通百科链接、跨语言对齐与 KG-RAG 支撑',
  },
  {
    source: '/posts/tech/nlp-ner-continual-learning',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'evolution',
    reason: '大二战栗接下的【智慧典藏】科研初心，在毕业后经全仓逐行审计长成这篇六千行级源码深潜复盘',
  },
  {
    source: '/posts/tech/knowledge-graph-rag',
    target: '/posts/things/是啊，我也曾彻夜难眠',
    type: 'evolution',
    reason: '回扣自传长文中提到的开源代表作 Alive0103/Knowledge-Graph，从项目回忆落地成完整实验矩阵',
  },
  {
    source: '/posts/tech/knowledge-graph-rag',
    target: '/posts/tech/「熵」的流动',
    type: 'echo',
    reason: '同样拒绝虚高单一口径：一处审计 `98.26%→80.37%` 与端到端性能翻转，一处反对照抄「92分」伪精确总分',
  },
  {
    source: '/posts/tech/nlp-ner-continual-learning',
    target: '/posts/tech/「熵」的流动',
    type: 'echo',
    reason: '对 KL 散度与概率口径的严谨度一脉相承：一边查出 `nn.KLDivLoss` 漏传对数的负值陷阱，一边厘清信息熵边界',
  },
  {
    source: '/posts/tech/nlp-ner-continual-learning',
    target: '/posts/tech/规范编码实践',
    type: 'echo',
    reason: '源码审计揪出 FGM 拼写空转、EMA 时序滞后与 K 折泄漏，恰好印证「让后人有依据看穿并改对」的工程自律',
  },
  {
    source: '/posts/tech/knowledge-graph-rag',
    target: '/posts/tech/记忆管理场景解析',
    type: 'complement',
    reason: 'KG-RAG 对黄金对齐与模型预测分标 `evidence` 字段，与记忆管理给事实贴 `epistemic_status` 异曲同工',
  },
  {
    source: '/posts/tech/knowledge-graph-rag',
    target: '/fresh/2026-12-14',
    type: 'echo',
    reason: '12.14 日报记录社区对 Memory 与 RAG 的热议，同日发布的 KG-RAG 源码复盘正好交出可溯源实体检索实测答案',
  },
]

/**
 * Curated Reading Trails (5 thematic guided tours from intuition to deep synthesis)
 */
export const trails = [
  {
    id: 'trail:agent-closed-loop',
    title: '从对话到进化：智能系统的责任与闭环',
    subtitle: 'Agent & Context Architecture',
    cluster: 'agent-intelligence',
    description: '从一句「请耐心等待」的语用失灵出发，一路穿过后台责任图、信息熵度量、跨渠道记忆，直抵三权分立的自我进化。',
    stops: [
      '/posts/work/一次对话，我们在做什么',
      '/posts/work/客服架构背后的业务选择',
      '/posts/tech/「熵」的流动',
      '/posts/tech/记忆管理场景解析',
      '/posts/tech/ReAct和RSI',
      '/posts/research-2026-12-14',
    ],
  },
  {
    id: 'trail:craft-and-promise',
    title: 'AI 写码狂飙时代，工程师还守着什么',
    subtitle: 'Engineering Craft & Promises',
    cluster: 'engineering-systems',
    description: '正视「学习倒置」与理解债务，重读工程规范与职业素养，最终把承诺落进透明可复刻的数字花园构造。',
    stops: [
      '/posts/tech/关于coding',
      '/posts/work/AI之下，懂与不懂',
      '/posts/tech/规范编码实践',
      '/posts/work/所谓「职业素养」',
      '/posts/tech/本站复刻指南',
    ],
  },
  {
    id: 'trail:workplace-awakening',
    title: '从学生思维到清醒打工人：组织里的真实博弈',
    subtitle: 'Workplace & Power Dynamics',
    cluster: 'workplace-org',
    description: '告别等老师划重点的心态，沿着价值交换、决策权实线、信息差与工作边界，搭建清醒而不冷漠的职场坐标系。',
    stops: [
      '/essays/公司不是学校',
      '/essays/工作中的价值交换',
      '/essays/公司里的决策资源与信息',
      '/essays/信息差与站队',
      '/essays/为什么努力却没有升职',
      '/essays/善意需要清楚的工作边界',
    ],
  },
  {
    id: 'trail:cycles-and-calm',
    title: '穿透周期与数字泡沫：普通人的风险与财富课',
    subtitle: 'Cycles, Leverage & Trust',
    cluster: 'macro-cycles',
    description: '先搞清杠杆、时间与幸福的关系，再读懂基金体检、周期错位、宏观寒意传导以及制度信任的穿透边界。',
    stops: [
      '/books/纳瓦尔宝典',
      '/essays/金钱',
      '/essays/基金下跌时先检查什么',
      '/essays/市场急跌反弹与周期判断',
      '/essays/经济下行怎样传到个人生活',
      '/essays/银行存款取不出时信任在哪里断裂',
    ],
  },
  {
    id: 'trail:living-with-agency',
    title: '穿过长夜之后：建构不被驯化的主体性',
    subtitle: 'Self-Support & Vivid Living',
    cluster: 'subjectivity-life',
    description: '从 40 场面试与彻夜难眠的成长转折出发，学会课题分离、自我支持、撤回注意力并保住非功利的长期热爱。',
    stops: [
      '/posts/things/实习小记',
      '/posts/things/是啊，我也曾彻夜难眠',
      '/essays/在不被理解时建立自我支持',
      '/essays/减少信息输入允许事情暂时无解',
      '/essays/把注意力放回已经拥有的生活',
      '/essays/让爱好成为生活里长久的陪伴',
    ],
  },
]
