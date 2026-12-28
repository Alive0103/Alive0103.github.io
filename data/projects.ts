export type ProjectCategory = 'AI' | 'Learning' | 'Tools' | 'Site'

export interface ProjectEntry {
  id: string
  index: string
  name: string
  emoji: string
  category: ProjectCategory
  categoryLabel: string
  accent: string
  description: string
  enSubtitle: string
  tags: string[]
  githubUrl: string
  showcaseUrl?: string
  extraUrl?: string
  extraLabel?: string
  featured?: boolean
}

export const projectCategories: { id: 'ALL' | ProjectCategory, label: string, enLabel: string, emoji: string }[] = [
  { id: 'ALL', label: '全部项目', enLabel: 'ALL', emoji: '✦' },
  { id: 'AI', label: 'AI 研究', enLabel: 'AI RESEARCH', emoji: '🤖' },
  { id: 'Learning', label: '学习 & 课程', enLabel: 'LEARNING', emoji: '📚' },
  { id: 'Tools', label: '工具 & 应用', enLabel: 'TOOLS', emoji: '🛠️' },
  { id: 'Site', label: '站点', enLabel: 'SITE', emoji: '✍️' },
]

export const projectsData: ProjectEntry[] = [
  {
    id: 'grounding-desk',
    index: 'N°001',
    name: 'Grounding Desk',
    emoji: '🧭',
    category: 'AI',
    categoryLabel: 'AI 研究',
    accent: '#5B6EE1',
    description: '生产级智能客服神经符号运行时与对抗评测沙盒：实现 LIFO 任务帧栈 DST、三道 CAS 围栏与四切点 WAL 崩溃对账、工具回执溯源记忆、7× 无损紧凑指令协议、双协议 105 题 + 16 段完整交易评测及 Vue 3 双语时间旅行工作台。',
    enSubtitle: 'Neuro-Symbolic Conversational Agent Runtime & EDD Suite',
    tags: ['Agent Runtime', 'Neuro-Symbolic', 'DST & WAL', 'Vue 3'],
    githubUrl: 'https://github.com/Alive0103/grounding-desk',
    // 对话系统上下篇博文取消 draft: true 发布后，可切换为 '/posts/tech/dialogue-system-dm-dst-architecture'
    showcaseUrl: 'https://github.com/Alive0103/grounding-desk/blob/main/README.zh-CN.md',
    featured: true,
  },
  {
    id: 'nlp-ner',
    index: 'N°002',
    name: 'NLP-NER',
    emoji: '🧠',
    category: 'AI',
    categoryLabel: 'AI 研究',
    accent: '#8B7BE0',
    description: '探索大模型在类增量学习过程中的灾难性遗忘问题，覆盖序列标注、知识蒸馏与重放机制，让模型在学习新实体时保持旧类识别精度。',
    enSubtitle: 'Continual Learning & Class-Incremental NER',
    tags: ['NLP', 'NER', 'Continual Learning', 'LLM'],
    githubUrl: 'https://github.com/Alive0103/NLP-NER',
    showcaseUrl: '/posts/tech/nlp-ner-continual-learning',
    featured: true,
  },
  {
    id: 'knowledge-graph',
    index: 'N°003',
    name: 'Knowledge-Graph',
    emoji: '🕸️',
    category: 'AI',
    categoryLabel: 'AI 研究',
    accent: '#4F7CAC',
    description: '融合内外部多源数据的知识百科构建与检索增强生成（RAG），打通实体关系抽取、结构化图谱存储与智能问答链路。',
    enSubtitle: 'Knowledge Base Construction & RAG Pipeline',
    tags: ['Knowledge Graph', 'RAG', 'NLP', 'Python'],
    githubUrl: 'https://github.com/Alive0103/Knowledge-Graph',
    showcaseUrl: '/posts/tech/knowledge-graph-rag',
    featured: true,
  },
  {
    id: 'xdu-cs-lab',
    index: 'N°004',
    name: 'XDU-CS-lab',
    emoji: '🎓',
    category: 'Learning',
    categoryLabel: '学习 & 课程',
    accent: '#E09F5A',
    description: '西安电子科技大学计算机专业实验报告与课程资料合集（★77），涵盖汇编、计算机网络、操作系统等核心实验通关记录。',
    enSubtitle: 'Xidian CS Labs & Course Archive (★77)',
    tags: ['Xidian', 'CS Systems', 'OS & Network', '★77'],
    githubUrl: 'https://github.com/Alive0103/XDU-CS-lab',
    featured: true,
  },
  {
    id: 'cs336note',
    index: 'N°005',
    name: 'CS336Note',
    emoji: '📝',
    category: 'Learning',
    categoryLabel: '学习 & 课程',
    accent: '#3FA7B8',
    description: 'Stanford CS336（从零构建语言模型）深度学习笔记与代码实现，系统梳理分词器、Transformer 架构、训练循环与 Scaling Laws。',
    enSubtitle: 'Stanford CS336: Language Modeling from Scratch',
    tags: ['LLM', 'Transformer', 'Stanford', 'From Scratch'],
    githubUrl: 'https://github.com/Alive0103/CS336Note',
    featured: true,
  },
  {
    id: 'ticket-turbo',
    index: 'N°006',
    name: 'TicketTurbo',
    emoji: '🎫',
    category: 'Tools',
    categoryLabel: '工具 & 应用',
    accent: '#D96B6B',
    description: '基于 Java 构建的高并发极速票务系统实践，围绕库存扣减、缓存一致性、限流削峰与分布式锁设计的抢票引擎。',
    enSubtitle: 'High-Concurrency Ticketing Engine in Java',
    tags: ['Java', 'High Concurrency', 'Redis', 'Distributed'],
    githubUrl: 'https://github.com/Alive0103/TicketTurbo',
    featured: true,
  },
  {
    id: 'c-codelab',
    index: 'N°007',
    name: 'C-CodeLab',
    emoji: '⚡',
    category: 'Tools',
    categoryLabel: '工具 & 应用',
    accent: '#C9A23F',
    description: '轻量级 C 语言在线沙盒运行平台，支持在浏览器内直接编写、编译并实时查看输出，方便算法实验与日常教学演练。',
    enSubtitle: 'Browser-Based C Online Compiler & Sandbox',
    tags: ['C', 'Online Judge', 'Sandbox', 'Web'],
    githubUrl: 'https://github.com/Alive0103/C-CodeLab',
  },
  {
    id: 'tedukuri',
    index: 'N°008',
    name: 'tedukuri',
    emoji: '🏆',
    category: 'Learning',
    categoryLabel: '学习 & 课程',
    accent: '#49A882',
    description: '《算法竞赛进阶指南》资源与题解沉淀社区，系统整理数据结构、图论、动态规划等经典专题思路与训练代码。',
    enSubtitle: 'Competitive Programming & Algorithm Guide',
    tags: ['Algorithms', 'C++', 'Data Structures', 'CP'],
    githubUrl: 'https://github.com/Alive0103/tedukuri',
  },
  {
    id: 'leetcode-learning',
    index: 'N°009',
    name: 'LeetCodeLearning',
    emoji: '💻',
    category: 'Learning',
    categoryLabel: '学习 & 课程',
    accent: '#D16B8F',
    description: '力扣高频题型与解题模板沉淀，按双指针、回溯、图搜索与动态规划分类归纳思维路径，日拱一卒。',
    enSubtitle: 'Structured Problem-Solving Patterns & Notes',
    tags: ['LeetCode', 'Patterns', 'Algorithms'],
    githubUrl: 'https://github.com/Alive0103/LeetCodeLearning',
  },
  {
    id: 'alive-blog',
    index: 'N°010',
    name: 'Alive0103.github.io',
    emoji: '🌟',
    category: 'Site',
    categoryLabel: '站点',
    accent: '#5F9E54',
    description: '当前个人数字花园与技术博客，基于 Valaxy 深度定制主题交互、新鲜事 AI 资讯工作流、折页作品集与 Live2D 桌宠海苔。',
    enSubtitle: 'Personal Digital Garden & Custom Valaxy Site',
    tags: ['Valaxy', 'Vue 3', 'Gemini AI', 'Live2D'],
    githubUrl: 'https://github.com/Alive0103/Alive0103.github.io',
    showcaseUrl: 'https://alive0103.github.io/',
  },
]
