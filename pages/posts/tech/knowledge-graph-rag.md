---
title: 多源知识图谱构建、跨语言对齐与 KG-RAG 工程实践：Knowledge-Graph 全仓深潜复盘
date: 2026-12-14 14:00
updated: 2026-12-14 14:00
categories: 技术
tags:
  - Knowledge Graph
  - RAG
  - Entity Linking
  - Entity Alignment
  - Elasticsearch
  - BGE-M3
  - 源码复盘
description: 对 Alive0103/Knowledge-Graph 进行全仓源码级拆解，完整贯通多源百科采集、ES 七向量字段索引、NER 与实体链接向量坍塌排障、SelfKG 风格无监督图对齐、端到端 EL-to-EA 级联翻转以及 kg_rag 知识支撑层的实现细节与实验边界审计。
excerpt: 从多源百科采集入库，到双语实体识别与实体链接，再到跨语言图谱对齐和结构化 RAG 知识支撑——本文对 Knowledge-Graph 三阶段源码（code/ → work_wyy/ → retry/）进行逐模块拆解，重点还原两个真实又反直觉的工程现象：为什么 NER 编码器会在向量检索中坍塌至 MRR=0.0293，以及为什么模块级最优的图对齐模型在端到端级联下反而被原始 BGE-M3 反超。
---

把内部垂直文本与外部开放百科拼装成一个“实体可链接、跨语言可对齐、检索可溯源”的知识图谱问答底座，工程上真正卡脖子的往往不是图算法公式本身，而是每一层接口拼接处的语义错位。

在面向军事装备领域搭建 `Alive0103/Knowledge-Graph` 的全周期实践里，我连续踩过几个很有代表性的工程深坑：

1. NER 微调验证 F1 一度高达 `98.26%`，放到真实 6 类测试边界后降到 `80.37%`——差出来的是 `[PAD]` 标签映射与跨数据集标签碰撞；
2. 向量检索 `vector_only` 初版测试 MRR 跌到 `0.0223 / 0.0293`，几乎完全失效——换上 `BGE-M3` 之后直接跳升超过 **24～50 倍**至 `0.7149 / 0.7333`；
3. 单独测试跨语言实体对齐时，`BGE-M3 + Neighbor Graph` 在 DBP15K 上刷到 `MRR = 0.725`、明显优于 `Raw BGE-M3` 的 `0.679`；可一旦接在上游实体链接之后跑端到端级联评估，结论却**彻底反转**——`Raw BGE-M3` 反而反超了图增强模型。

这篇文章把 `Knowledge-Graph` 仓库的三个演化世代（`code/` → `work_wyy/` & `跨语言实体对齐/` → `retry/` + `Yuxi`）从头到尾剖开，把真实跑通的链路、核心数学机制、对比实验矩阵，以及源码里客观存在的局限与口径偏差一次性讲清。

::: info 本文事实边界说明
下文严格核验自仓库源码、官方重构报告及运行脚本，并坚持三层事实区分：

1. **代码实际实现**：核验自 `code/`、`work_wyy/`、`跨语言实体对齐/` 及 `retry/{entity_linking,alignment,kg_rag}/` 全量源码；
2. **实验已验证数据**：核验自 `retry/doc/` 归档的 `2026-03-22`、`2026-03-31` 及 `2026-04-23~26` 同口径 CPU 重跑记录与对比表（原始大数据文件、权重与 `retry/output/` 运行产物未提交至 Git）；
3. **工程局限与口径勘误**：诚实标明 `vector_with_llm` 的评估期路由实现、对齐训练与文档公式差异、`kg_rag` 作为检索证据支撑层（而非独立闭环 LLM 生成评测器）的真实边界。
:::

<!-- more -->

---

## 一、全仓四层架构与三阶段演化脉络

按时间顺序与工程成熟度，`Knowledge-Graph` 并非单一平铺项目，而是沿着三个代码层逐步演进并收口到统一接口的完整体系：

| 代码阶段 | 目录载体 | 解决的核心问题 | 工程现状与角色 |
| --- | --- | --- | --- |
| **第一阶段：百科建库流水线** | `code/`、`code/data22/` | 从 Wikidata 与中英文 Wikipedia 拉取实体、别名、摘要、双语译文并灌入 ES | 顺序编号 `01_`～`10_` 批处理脚本 + Flask 预览页 |
| **第二阶段：算法原型与局部排障** | `work_wyy/`、`跨语言实体对齐/` | BERT 序列标注微调、多模式 ES/LLM 实体链接评测、早期 SelfKG 图对齐 | 包含早期试验与关键诊断线索（如 `[CLS]` 坍塌、`oracle` 路由逻辑） |
| **第三阶段：模块化重构与可复现总线** | `retry/` + 同级仓库 `Yuxi` | 将 NER、弱监督/强监督训练、ES 评估、DBP15K 图对齐重训、EL→EA 级联评测与 `kg_rag` 服务全部工程模块化 | 当前唯一推荐主线，支持自动化实验管线与 `Yuxi` FastAPI 演示接入 |

### 1.1 代码信噪比甄别：主线核心模块 vs 冗余/一次性干扰文件

由于仓库完整保留了数据采集、局部排障、熬夜重跑恢复与答辩材料生成过程，直接通读目录极易被冗余脚本分散注意力。下表给出阅读与复现时的“主干过滤清单”：

| 类别 | 具体路径 | 作用与处置建议 |
| --- | --- | --- |
| **核心主线模块** | `retry/entity_linking/`、`retry/alignment/`、`retry/kg_rag/` | 实体链接、图对比对齐与知识支撑层的**唯一规范实现**，读架构先看这三个包 |
| **核心实验入口** | `retry/run_prepare_experiment_assets.py`、`run_rigorous_full_experiment.py`、`run_complete_supervised_retrain_suite.py`、`run_alignment_training.py`、`run_alignment.py`、`run_entity_linking_es.py`、`run_predict_kb_alignments.py`、`run_encode_entity_vectors.py`、`run_enrich_index.py`、`run_end_to_end_el_alignment_eval.py` | 主线训练、索引增强、同口径单模块与级联评测入口 |
| **阶段 I/II 依赖脚本** | `code/01_~10_*.py`（采集 ETL）、`work_wyy/search_vllm.py` & `vector_model.py`（Phase 2 LLM 与 `BGE-M3` 评测脚本） | 采集全链路及 LLM 重排基准仍需参照这两部分 |
| **已废弃或降级草稿** | `retry/run_full_pipeline.py`、`work_wyy/ner/finetune_ner_model.py`、`work_wyy/local/`（旧本地全套副本）、`跨语言实体对齐/`（历史快照） | **勿作主线参考**：分别存在早期 smoke 定型、NER `[PAD]→0` 虚高缺陷或已被 `retry/` 全面取代 |
| **一次性运维/切片脚本** | `retry/run_overnight_recovery.py`、`retry/watch_*.py`、`retry/*.ps1`、`retry/*.sh`、`code/data22/`（临时拆分/重链）、`scripts/generate_midterm_defense_ppt*.py` | 服务端巡检保活脚本、早期手动数据拆合或 PPT 生成辅助脚本，与核心算法和运行时无关 |

从数据与服务调用边界看，整个系统由四层流水线构成（注意：**所有图拓扑均在内存中由 DBP15K 三元组加载，未使用 Neo4j**）：

```mermaid
flowchart TB
  subgraph L1["Layer 1: 离线多源知识获取与索引构建 (code / retry.entity_linking)"]
    W1["Wikidata SPARQL + MediaWiki HTML"] --> W2["OpenCC 繁简转换 + MarianMT 双语互译"]
    W2 --> W3["Elasticsearch 单索引 data2: 文本字段 + 7 个 1024d cosine 向量字段"]
  end

  subgraph L2["Layer 2: 实体识别与实体链接 (work_wyy / retry.entity_linking)"]
    Q1["输入查询或文本"] --> M1["HybridMentionExtractor (DistilBERT-mBERT + 最长匹配词典兜底)"]
    M1 --> R1["BM25 多字段加权检索 / Dense kNN (BGE-M3 或 NER-CLS)"]
    R1 --> R2["候选重排 (规则 / ZhipuAI glm-5.1 LLM Rerank)"]
    W3 --> R1
  end

  subgraph L3["Layer 3: 跨语言实体对齐与知识扩展 (retry.alignment)"]
    G1["DBP15K zh_en (13,347 实体/侧)"] --> G2["1-hop 无向星形邻域构建 (中心 + 至多 19 邻居)"]
    G2 --> G3["Single-Head GAT + 线性融合层 (LaBSE 768d / BGE-M3 1024d)"]
    G3 --> G4["SelfKG 风格双图谱 MoCo 队列对比学习"]
    G4 --> E1["t=0.75 高分对齐英文语义注入 ZH 索引 / EL-to-EA 级联评测"]
  end

  subgraph L4["Layer 4: KG-RAG 知识支撑层与 Web 演示 (retry.kg_rag + Yuxi)"]
    K1["KgRagService.query(): 规则意图路由"] --> K2["ES BM25 文本召回 (不可用时降级本地)"]
    K1 --> K3["DBP15K 本地实体匹配 + 1-hop BFS 子图"]
    K1 --> K4["Gold-First 跨语言扩展 (未命中时退回 Raw 向量余弦)"]
    K2 --> OUT["结构化 6 槽位证据包: entities / relationships / triples / alignments / chunks / references"]
    K3 --> OUT
    K4 --> OUT
    OUT --> YUXI["同级 Yuxi FastAPI (:5050) + PostgreSQL + Vue 3 (:3000)"]
  end

  W3 -.-> K2
  E1 -.-> L2
  G1 -.-> K3
```

---

## 二、多源异构知识获取与单索引 Schema 设计

### 2.1 从 Wikidata 到双语 Wikipedia 的 `01_~10_` ETL 链

任务 1 位于 `code/` 目录，通过 10 个按序运行的脚本把互联网开放百科清洗为结构化双语记录：

1. **`01_`～`02_` 结构化种子采集与中文过滤**：通过 Wikidata SPARQL 批量拉取实体 QID、标签与跨语言 Wikipedia 链接，并筛选出具备有效中文维基锚点的核心军事/百科条目；
2. **`03_`～`04_`、[`07_`](https://github.com/Alive0103/Knowledge-Graph) 正文抽取、简繁归一与外链递归扩展**：请求 MediaWiki API 并解析 HTML（`BeautifulSoup`），调用 OpenCC `t2s` 统一繁体到简体中文，并利用 `07_wikipedia_crawl_recursive.py` 顺着词条内链继续补采一跳关联概念（`MAX_DEPTH=1`），形成双语百科原始语料（后续实验常引用清洗定型的 `zh_wiki_v2.jsonl` 与 `en_wiki_v3.jsonl`）；
3. **`05_`～`06_` 别名拉取与双向神经机器翻译**：补充 Wikidata 原生 `aliases` 后，使用本地 HuggingFace MarianMT 模型（`Helsinki-NLP/opus-mt-zh-en` 与 `opus-mt-en-zh`）进行中英别名双向补全；
4. **`08_`～`10_` 摘要兜底、ES 批量灌库与浏览前端**：对于缺少第一段摘要的条目用正文前文补齐（`09_`），计算向量写入 Elasticsearch 索引（`08_`），并提供轻量 Flask 预览界面（`10_`）。

::: warning 安全合规提醒
原始实验阶段部分历史脚本（如 `code/08_store_to_elasticsearch.py`、`work_wyy/local/config.py`）中硬编码了个人测试用 API Key 与云端 ES 连接口令。在本地复刻或重写新版仓库文档时，已全部剥离替换为环境变量占位符，上线前务必在私有环境中吊销旧凭证并使用 `.env` 注入。
:::

### 2.2 Elasticsearch 单索引 17 字段与 7 向量字段解剖

在重构后的 `retry/entity_linking/es_index.py` 中，所有中英文实体、别名、摘要与实体词均落入同一个 ES 索引（默认 `data2`），由 `wikipediaLink`（缺失时用 `label`）的 SHA-1 摘要作为确定性文档 `_id` 实现幂等覆盖更新。

映射结构包含 10 个文本/keyword 字段与 **7 个 `dims=1024, similarity="cosine"` 的 `dense_vector` 字段**：

| 字段类别 | 字段名 | 索引策略 / 实际写入逻辑 (`transform_record`) |
| --- | --- | --- |
| 文本检索字段 | `label`, `aliases_zh`, `aliases_en`, `descriptions_zh`, `descriptions_en`, `content`, `entity_words_zh`, `entity_words_en` | 默认 `text` 分词字段，BM25 `text_search` 主力目标 |
| 元数据字段 | `link`, `wikipedia_link` | `keyword` 精确字段，用于评测匹配黄金链接 `find.xlsx` |
| 中文向量簇 | `entity_words_zh_vector`, `label_zh_vector`, `descriptions_zh_vector` | **三字段共用同一份 `zh_vector` 引用**（`es_index.py:173-175`） |
| 英文向量簇 | `entity_words_en_vector`, `label_en_vector`, `descriptions_en_vector` | **三字段共用同一份 `en_vector` 引用**（`es_index.py:176-178`） |
| 跨语言合并向量 | `label_vector` | 对 `zh_vector` 与 `en_vector` 取均值后再做 L2 归一化；仅一侧存在时直接复用该侧 |

这是一个很务实的工程折中：虽然 Mapping 预留了字段粒度的 7 个稠密向量槽位，但在最初管线里三组中/英向量字段拷贝的是同一份均值池化特征；而在第二阶段的改进中（`run_encode_entity_vectors.py`），则会进一步把编码文本升级为拼接实体完整上下文 `label | aliases[:3] | desc[:300]`，彻底释放这些 `dense_vector` 槽位的容量。

---

## 三、实体识别与实体链接：一次“向量坍塌”的定位与修复

这一模块是全仓最富有戏剧性、也最能体现科研工程排障方法论的部分。我们先看清晰的基础链路，再解剖两个让指标相差 20 到 50 倍的关键反转。

### 3.1 混合提及抽取器：`HybridMentionExtractor`

在 `retry/entity_linking/backends.py` 中，实体提及抽取采用“深度学习主干 + 词典兜底”的双路策略：

1. **序列标注提取器 `TransformerMentionExtractor`**：基于 `AutoModelForTokenClassification`（训练序列默认 `distilbert-base-multilingual-cased`，最大长度 `512`），利用 `offset_mapping` 回溯字符边界，并自动合并 WordPiece 的 `##` 子词碎片与相邻连续同类 BIO 词元。
2. **基于词表的多模式兜底 `DictionaryMentionExtractor`**：汇集知识库内所有 `label` 与 `zh/en_aliases`，过滤长度大于 80 字符的超长项与 URL，按长度降序贪心无重叠匹配；针对纯拉丁/数字军事型号词条强制加装 ASCII 边界正则 `(?<![A-Za-z0-9]){alias}(?![A-Za-z0-9])`，防止 `T-72` 误匹配进长编号或英文单词子串。
3. **混合协调 `HybridMentionExtractor`**：当 Transformer 输出非空结果时直接采用，仅在深度模型漏检（返回 `[]`）时触发词典最长匹配兜底。

### 3.2 NER 评估口径纠偏：`98.26%` 为什么降到了 `80.37%`？

早期文档 `work_wyy/ner/训练与使用文档.md` 曾记录过一组极其亮眼的 `F1 = 98.26%`（30 类实体、51,338 条样本）。深入检查早期的 `work_wyy/ner/finetune_ner_model.py` 后，会发现两处会明显虚高分数并混杂语义的数据问题：

- **`[PAD]` 映射为 `'O'`（ID `0`）**：分词填充位置没有设置为 PyTorch 忽略标签 `-100`，导致海量填充 token 与海量非实体 `'O'` 同时参与正确率与加权平均统计，把整体指标拉近 99%；
- **跨语料标签缩写冲突**：合并多个来源数据集时，CCKS 中的 `PER`（性能指标）与 MSRA 中的 `PER`（人名）在同词表下发生类型碰撞。

在重构版 `retry/entity_linking/training.py` 与 `training_data.py` 中，这些问题被彻底修正：
- `TokenClassificationDataset` 对所有特殊符号与填充位置严格赋值 `-100`，模型选优指标也从全 token 准确率改为**严格只统计正类实体词元（`label_id > 0`）的 token-level `positive_f1`**；
- **严格监督切分（6 类军事装备，13 个 BIO 标签：`太空装备`、`导弹`、`火炮`、`炸弹`、`舰船舰艇`、`装甲车辆`）**：训练集 `2,679` 条、验证集 `444` 条（`毕业论文-正文` 对应测试集 `1,345` 条），`AdamW(lr=5e-5, weight_decay=0.01)`、`max_length=256`、`batch_size=4`，CPU 训练 5 个 epoch 在第 4 轮取优，得到诚实、无水分的边界性能：

| 配置口径 | 评估粒度与边界 | Val Loss | Token Acc | Pos Precision | Pos Recall | Pos F1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 早期 `work_wyy/ner` | `[PAD]` 记作 `0` + 30 类加权平均 | — | — | — | — | `0.9826`（虚高口径） |
| **重构 `retry` 严格版** | `label_id != -100` 过滤，仅 `label_id > 0` 计正类 | `0.0930` | `0.9737` | `0.8342` | `0.7754` | **`0.8037`** |

### 3.3 根因解剖：为什么 `vector_only` 初版会坍塌到 `MRR = 0.0293`（甚至 `0.0000`）？

在全套 `find.xlsx`（444 条人工标注查询链接）实体链接基准评测中，第一阶段的测试跑出了令人震惊的对照：
- `text_only`（ES BM25 多字段 `label^4.0`, `aliases^3.0`, `descriptions^1.5`）稳健拿到了 **`MRR = 0.6536`**（Hits@1 = `0.5676`）；
- `vector_only`（纯向量检索）的 MRR 却仅仅只有 **`0.0223`**（`2026-03-22` 审计跑批）与 **`0.0293`**（`2026-03-31` 全量跑批），甚至在单纯过滤配置的 Line 1 下直接归 **`0.0000`**！

逐行跟踪 `retry/entity_linking/backends.py`、`pipeline.py`、`es_eval.py` 与 `work_wyy/vector_model.py`，问题根因不是“向量检索不适合实体链接”，而是**三层代码级失配叠加共振**：

```mermaid
flowchart LR
  C1["成因 1: 任务目标错位 Encoder<br/>加载 NER 序列标注主干且默认取 CLS<br/>(last_hidden_state[:, 0, :])"] --> Collapse["Cosine 空间坍塌<br/>同类/同词面距离失效<br/>MRR 跌至 0.0000 ~ 0.0293"]
  C2["成因 2: 维度截断与零填充<br/>768d DistilBERT 直接尾部补 256 个 0<br/>对齐 1024d ES 槽位后归一化"] --> Collapse
  C3["成因 3: 查询-文档结构极度不对称<br/>文档仅从正文描述抽取词条平均编码 (缺别名/标题)<br/>查询端直接编码原始军事型号短语如 M1A2"] --> Collapse
```

具体到三处源码证据：
1. **模型与池化错位**：`TransformerVectorizer`（`backends.py:340`）与 `work_wyy/vector_model.py:262` 默认 `KG_VECTOR_POOLING="cls"`，直接读取 **NER 微调模型的 `[CLS]` 位置隐藏状态**。Sequence-labeling 任务训练时只在每个词元上施加 BIO 交叉熵梯度，未对 `[CLS]` 做对比式句子语义对齐，导致 `[CLS]` 里编码的是句法/模板元特征而非实体语义相似度（且 DistilBERT 的 768 维还要靠 `np.pad(..., constant_values=0)` 硬补 256 个零凑够 ES 1024 维）。
2. **文档侧丢掉了最核心的实体标识**：在 `pipeline.py:114-128` 里，向量仅从 `zh_description` / `en_description` 抽取出的若干孤立名词碎片编码再求均值——一旦条目描述为空或没抽到词，文档就没有向量；与此同时，最重要的 `label`（主名）和 `aliases`（别名列表）反倒没有进入文档向量文本。
3. **查询与索引文本不在同一个语境分布**：查询侧编码的是整个短query（例如 `"M1A2"`、`"F-22"` 这类强依赖字符字面匹配的军事代号），却要和缺乏主标题锚点的“描述词均值向量”做余弦匹配，当然敌不过精确匹配字面和别名的 BM25。

### 3.4 切换到 `BGE-M3` + `t=0.75` 双语增强，以及一场诚实的口径审计

#### 第二阶段 4×5 对比实验矩阵（`444` 条 `find.xlsx` 查询，MRR 口径）

当把编码器换成检索预训练的 **`BAAI/bge-m3`**（Mean Pooling + L2 归一化），并按完整语义模板 `label | aliases[:3] | desc[:300]` 生成实体向量后，`vector_only` 的表现发生了跃迁（下表整理自 `毕业论文-完整稿` 表 5.4 与 `评测结果综合分析` 表 2.1）：

| 检索模式 | Phase 1: `retry` 重构早版 (`03-31` / `04-17`) | Line 1: NER + 简单过滤 | Line 2: NER + KB 对齐 | Line 3: **BGE-M3 + KB 对齐 + EN 注入 (`t=0.75`)** | Line 4: BGE-M3 原始全文本基线 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `vector_only` | `0.0293` | `0.0000` | `0.0144` | **`0.7333`** (`+0.0184` vs L4) | `0.7149` |
| `es_text_only` (`text_search`) | `0.6536` | `0.6976` | `0.6976` | `0.6976` | `0.6905` |
| `llm_only` | `0.7385` | `0.7087` | `0.7158` | `0.7086` (`-0.0724` vs L4) | **`0.7810`** |
| `vector_llm_always` | `0.1396` *(大量 LLM 调用报错回退)* | `0.0000` | `0.0260` | `0.7512` | **`0.7759`** |
| `vector_llm` (`vector_with_llm`) | `0.7332` | `0.6881` | `0.6948` | **`0.8271`** (`H@1=0.7815`, `H@10=0.9032`) | `0.8192` |

这张 4×5 矩阵里隐藏着两条非常有意思的双面效应：
- **为什么 Line 3 的 `t=0.75` 对齐增强推高了 `vector_only`，却把 `llm_only` 拉低了 `0.0724`？**
  `run_predict_kb_alignments.py` 与 `run_enrich_index.py` 用 BGE-M3 预测得分 $\ge 0.75$ 的中英文维基知识库实体对，随后把英文实体的 `aliases_en`、`descriptions_en`、`entity_words_en` 合并写进中文文档并重新计算跨语言平均向量。这对稠密语义向量是正向补充（`0.7149 → 0.7333`）；但英文描述片段混入 ES 文本字段后，反而干扰了基于中文规则/BM25 召回再送入大语言模型排序的 `llm_only` 上下文，出现双语干扰噪声（`0.7810 → 0.7086`）。

#### 关键代码核验：`vector_with_llm` 达到 `0.8271` 背后的真实路由条件

在部分项目文字材料（如 `技术路径详解` §3.3 与论文草稿）中，`vector_with_llm` 被描述为“按 `top1_score - top2_score` 置信度阈值自适应选择”。但在真实执行评测的 `work_wyy/search_vllm.py:1285-1314`（及 `work_wyy/local/search_vllm.py:992-1020`，实际接入模型为 ZhipuAI `glm-5.1`）中，代码写的是**基于标注真值 `correct_link` 是否进入向量 Top-10 的分支切换**：

```python
# work_wyy/search_vllm.py:1287-1313 (核心逻辑摘录)
results = vector_search(query, top_k=10, query_vector=pre_vec)
top10_links = [r.get("link", "") for r in results[:10]]
has_hit_in_top10 = False
for link in top10_links:
    # 与评测集标注的正确目标 correct_link 进行 URL 归一化比对
    if (...):
        has_hit_in_top10 = True
        break

if has_hit_in_top10:
    sorted_links = generate_prompt_and_sort_with_description(query, results, use_vector_results=True)
else:
    sorted_links = llm_search_direct_from_es(query, top_k=30)
```

也就是说，**`0.8271` 对应的是“若向量 Top-10 召回成功则精排这 10 个，否则回退到 BM25 Top-30 重排”的评估期神谕路由（Oracle Routing）上界**；在没有标注答案的纯推理侧，应当参照 **`vector_llm_always`** 的无先验全自动表现（MRR **`0.7759`** / `0.7512`）作为真实上线预期基线。把这个代码细节透明讲清楚，远比盲目宣称一个 `0.8271` 更有工程说服力。

---

## 四、跨语言实体对齐：SelfKG 风格无监督图对比学习

实体链接把文本提及锚定到中文或英文百科后，下一步就是跨越中英文知识库鸿沟。`retry/alignment/` 基于标准数据集 **`DBP15K zh_en`** 构建了一套严谨可复现的图结构增强对齐模块（仓库内仅包含 `zh_en` 分割与结果，未对 `ja_en`/`fr_en` 运行评测）。

### 4.1 基准规模与 1-Hop 星形邻域构造 (`dbp15k.py`)

`DBP15K zh_en` 数据切分核验如下：
- **KG1（中文侧）**：`13,347` 个实体、`1,135` 种关系、`70,414` 条三元组；
- **KG2（英文侧）**：`13,347` 个实体、`778` 种关系、`95,142` 条三元组；
- **对齐评测集**：`valid = 1,250` 对、`test = 1,206` 对，另有历史参考文件 `ref_ent_ids`。**关键事实**：`DBP15KDataset.__init__` 不会加载任何监督 `train` 对齐文件进入训练 Loss。

图结构构建方式见 `build_neighbor_ids`（`dbp15k.py:385-412`）：
- 将三元组视为**无向边**（忽略关系类型本身），围绕中心实体 $e$ 构建有序节点列表，**索引 `0` 固定放中心实体自身**，后接按三元组出现顺序去重后的邻接实体，截断长度固定为 `neighbor_size = 20`（即 **1 个中心实体 + 至多 19 个 1-hop 邻居**，与文档里写过 `20+1=21` 存在 +1 的细节口径差）。
- 每个节点构造星形二值邻接矩阵 $\mathbf{A} \in \{0, 1\}^{20 \times 20}$：对于有效节点范围 $0 \le p < L_{\text{valid}}$，仅保留对角自环 $\mathbf{A}_{p,p}=1$ 与中心辐射边 $\mathbf{A}_{0,p}=\mathbf{A}_{p,0}=1$，其余填充位置置零。

### 4.2 单头 GAT + 无激活线性融合模型 (`model.py`)

在 `retry/alignment/model.py` 中，`GraphAlignmentModel` 接收形状为 $(B, 20, d+20)$ 的拼接张量，切分出节点特征 $\mathbf{H}^{(0)} \in \mathbb{R}^{B \times 20 \times d}$ 和邻接矩阵 $\mathbf{A}$：

1. **单头图注意力聚合（`BatchMultiHeadGraphAttention`, $K=1$, $f_{\text{in}} = f_{\text{out}} = d$）**：
   先做线性投影 $\mathbf{H}' = \mathbf{H}^{(0)} W$，通过 $\tanh$ 激活计算中心辐射注意力分数（无 $\frac{1}{\sqrt{d}}$ 缩放）：

$$
e_{ij} = \text{LeakyReLU}_{0.2}\Big(\tanh(\mathbf{H}'_i) a_s + \tanh(\mathbf{H}'_j) a_d\Big)
$$

$$
\alpha_{ij} = \text{Dropout}_{0.3}\Big(\text{Softmax}_j\big(\text{mask}(e_{ij})\big)\Big), \qquad \tilde{\mathbf{h}}_0 = \Big(\sum_{j=0}^{19} \alpha_{0j}\mathbf{H}'_j + b\Big)
$$

2. **中心表征拼接与无 ReLU 融合头**：
   源码默认配置为 `center_norm=False`、`neighbor_norm=True`、`emb_norm=True`。即中心节点原始向量 $\mathbf{c} = \mathbf{H}^{(0)}_0$（依赖预建向量已归一化）直接跳过 GAT 投影与仅对邻域聚合向量做 L2 归一化的 $\text{L2}(\tilde{\mathbf{h}}_0)$ 拼接，送入**单层无 ReLU 线性映射** `nn.Linear(2d, d)` 并再做一次 L2 归一化：

$$
\mathbf{o}_e = \text{L2Norm}\Big(W_{\text{fuse}}\big[\mathbf{c}_e \,;\, \text{L2Norm}(\tilde{\mathbf{h}}_0)\big] + b_{\text{fuse}}\Big)
$$

*(注：前代草稿与 FAQ 中多次写作带 ReLU 的两层 MLP，而实际 `retry/alignment/model.py:85-87` 与旧权重兼容的 `strict=True` 结构为单层线性投影。)*

### 4.3 核心训练机制：SelfKG 风格双图谱 MoCo 队列无监督对比学习 (`training.py`)

与论文/答辩稿里容易被误解为“基于对齐种子做有监督正样本对比”不同，核验 `retry/alignment/training.py:379-450` 后确认，其训练目标是一套**完全无监督、单图内部随机视角对比学习（SelfKG/MoCo 机制）**：

- 维护两个独立的特征 DataLoader（分别遍历 KG1 全部 13,347 实体和 KG2 全部 13,347 实体，`batch_size=64, drop_last=True`），并维护两套 FIFO 队列 `queues["1"]`、`queues["2"]`。
- 每个更新步随机选取一侧图谱 `kg`，等待队列积攒满 `queue_length + 1 = 65` 个 batch 后：
  - 队首 `positive_batch`（64 个实体）送入**学生网络** `student` 得到 $\mathbf{q}$；同时把同一个 `positive_batch` 送入**冻结梯度的动量教师网络** `teacher` 得到 $\mathbf{k}$（由于 GAT 注意力层上开启了 `Dropout(0.3)`，学生前向与教师处于 eval 态的稳定前向自然构成同一实体的双随机视图！）；
  - 队列中其余 `64` 个 batch 拼接成 **`4,096` 个同图谱负样本实体**，经教师网络编码得 $\{\mathbf{n}_j\}_{j=1}^{4096}$。
- 最小化温度系数 $\tau = 0.08$ 的 InfoNCE 对比损失：

$$
\mathcal{L}_{\text{InfoNCE}} = -\log \frac{\exp(\mathbf{q}^\top \mathbf{k} / \tau)}{\exp(\mathbf{q}^\top \mathbf{k} / \tau) + \sum_{j=1}^{4096} \exp(\mathbf{q}^\top \mathbf{n}_j / \tau)}
$$

- 优化器采用 `Adam(lr=1e-6, weight_decay=0.0)`，梯度裁剪 `1.0`，教师参数按超高动量 $m = 0.9999$ 慢速追踪学生（$\theta_T \leftarrow 0.9999\,\theta_T + 0.0001\,\theta_S$），连续训练 `150` epochs，每轮以 `valid_hits@1` 保存最优 checkpoint。

### 4.4 对齐模块独立基准性能（`DBP15K zh_en`, `test = 1,206`）

在全部 `13,347` 英文候选空间中用全L2归一化余弦矩阵检索（确定性并列破平名次 `1 + higher + tied_before`），同口径 CPU 重训实验结果如下：

| 模型方案 | 最优 Epoch (`Valid H@1`) | CPU 训练耗时 | Test MRR | Test Hits@1 | Test Hits@5 | Test Hits@10 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `Raw LaBSE` baseline | — | — | `0.478` | `0.410` | `0.559` | `0.606` |
| `LaBSE + Neighbor` (仓库旧权重 `final_model.pth`) | — | — | `0.690` | `0.621` | `0.773` | `0.810` |
| `LaBSE + Neighbor` (从零重训 `best_model.pth`) | Ep 147 / 150 (`0.623`) | `34,704.9s` | `0.696` | `0.631` | `0.773` | `0.810` |
| `Raw BGE-M3` baseline | — | — | `0.679` | `0.624` | `0.745` | `0.776` |
| **`BGE-M3 + Neighbor`** (从零重训 `best_model.pth`) | Ep 40 / 150 (`0.662`) | `43,567.4s` | **`0.725`** | **`0.670`** | **`0.794`** | **`0.833`** |

为什么两代语义底座结合图模型表现出截然不同的增益幅度与收敛节奏？从表征几何极易理解：
1. **LaBSE 的“表征坍塌补偿”效应（`MRR +0.218 / +45.6%`）**：LaBSE 围绕整句双语翻译对齐优化，对于缺乏完整句法语境的短实体名与编号，不同实体向量容易挤在余弦空间局部高密度簇里（原始 `MRR` 仅 `0.478`）。引入 1-hop 星形图结构并经历 147 轮自监督离散化（队列 4096 负例把邻域各异的实体猛烈推开）后，向量空间各向同性大幅改善，`Hits@1` 一举暴涨 **`+53.9%` 相对增益（`+0.221` 绝对值）**。
2. **BGE-M3 的“强表面先行 + 结构精调”效应（`MRR +0.046 / +6.8%`）**：BGE-M3 联合训练过密集向量、词法稀疏权重与多向量检索，哪怕只抽取均值池化向量也已经很好保留了字符级实体辨识度（原始基线 `0.679` 已接近增强后的 LaBSE），并在第 `40` 个 epoch 就早早触顶完成图结构局部精修，把最终对齐 `MRR` 推高到 **`0.725`**。

---

## 五、最反直觉的实验发现：端到端 EL → EA 级联性能翻转

如果整篇复盘只停在上面的单模块表格，我们会得出“全链路最佳方案自然是 `vector_with_llm` + `BGE-M3 + Neighbor Graph`”的想当然结论。

但当 `retry/run_end_to_end_el_alignment_eval.py` 把两步真实串联起来时，工程给了一个极其清醒的巴掌。

### 5.1 级联交集切分与展平评测协议

为了做真正的端到端“查询文本 → 实体链接到中文 KG1 实体 → 对齐映射到英文 KG2 目标实体”检验，代码按交集严格对齐了两个数据域：
- `find.xlsx` 的 `444` 条查询里，有 `407` 条的真实目标能映射入 DBP15K `KG1`；
- 在这 `407` 个可对齐候选之中，共有 **`93`** 条在 DBP15K 中拥有黄金跨语言对齐答案（其中严格未见验证外 **Test 集仅 `46` 条**、Valid 集 `47` 条）。

评估协议（`run_end_to_end_el_alignment_eval.py:468-512`）规定：保留上游 EL 返回的所有能落入 KG1 的候选排名顺序，对每个 KG1 候选依次检索整个 KG2 的对齐相似度排序，随后严格按上游 EL 排名先后展平拼接并去重，记录黄金 KG2 目标在拼接序列中的首次出现位次。

### 5.2 端到端全链对比结果表（`93` 交集 / `46` 严格测试集）

| 级联组合（EL 检索 × EA 对齐器） | 93 交集全量 MRR | 93 交集 Hits@1 | 46 Test MRR | 46 Test Hits@1 | 46 Test Hits@10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `vector_with_llm` × **`raw_bge_m3`** | **`0.5249`** | **`0.4731`** | `0.5241` | `0.4565` | **`0.6957`** |
| `llm_only` × **`raw_bge_m3`** | `0.5193` | `0.4731` | **`0.5346`** | **`0.5000`** | `0.6087` |
| `vector_with_llm` × `bge_m3_neighbor_graph_model` | `0.5105` | `0.4409` | — | — | — |
| `llm_only` × `bge_m3_neighbor_graph_model` | `0.4834` | `0.4409` | `0.4546` | — | — |
| `text_only` × `raw_bge_m3` | `0.4375` | — | `0.3683` | — | — |

### 5.3 从第一性原理看“单模块冠军为何在端到端输给了 Raw 基线？”

看看 `46 Test` 集合上的对比：`llm_only + raw_bge_m3` 拿到 **`0.5346`**，而加上了图模型权重之后反而跌到 **`0.4546`**（下降 `-0.0800`）！为什么在干净 KG 基准上领先 `+0.046` 的 `BGE-M3 + Neighbor Graph`，一到上游存在噪声的联调链路反而退化了？

三个叠加机理共同触发了这一现象：
1. **错误邻居放大误差（Garbage-In, Structure-Amplified Out）**：上游实体链接只要把一个名称接近但实则错位的 KG1 实体排在 Top-1，或把相关但非等价的同族装备放进 Top-3，经过 `GraphAlignmentModel` 的 1-hop 星形聚合与线形投影后，该错误实体的 19 条异质三元组邻居特征就会把原本还算接近正确实体名称的表面向量彻底拉向错位的英文子图簇。
2. **单域无监督分布失配**：在单独评测 DBP15K 对齐时，输入全都是保证存在正确对应实体、且 1-hop 结构对称完整的纯净种子节点；而从自然语言 `find.xlsx` 链入的实体包含大量边角稀疏实体、别名畸变与候选杂音，GAT 权重在干净图谱上对结构分布产生了局部过拟合。
3. **跨模块融合策略粗糙**：当前的拼接协议只是无打分折衷地硬排展平（`KG1_rank → KG2_rank`），上游链接分数与下游对齐余弦分之间缺乏联合重打分（Joint Reranking / Confidence Calibration），使得纯表面语义更光滑的 `Raw BGE-M3` 对上游噪声反倒展示出了更高的鲁棒性。

> 这也是整个 `Knowledge-Graph` 仓库在工程哲学上最值得记一笔的启发：**模块化单点指标的递增，不能自动保证系统级联合指标递增；验证上下游误差传播，必须跑端到端交集回测。**

---

## 六、KG-RAG 知识支撑层实现与幻觉/溯源边界 (`retry/kg_rag/`)

走完知识库构建、实体链接与实体对齐后，整个成果通过 `retry/kg_rag/` 对外提供统一查询、子图抽取与基准评测能力（服务层通过 `Yuxi/backend/package/yuxi/integrations/kg_rag_bridge.py` 接入 FastAPI `:5050`、PostgreSQL `:5432` 与 Vue 3 前端 `:3000`）。

### 6.1 `KgRagService.query()` 全链路剖析 (`retry/kg_rag/service.py`)

一次标准调用按以下五步完成路由、双通道召回与证据拼装：

1. **确定性规则意图分流 (`_detect_intent`, `service.py:465-480`)**：
   不依赖额外的分类模型，按严格优先级正则表达式与关键词链判定查询模式：
   - 显式指定非 `"auto"` 意图 → 直接沿用；
   - 匹配 `RELATION_KEY_RE`（例如 `rel 1:106` / `relation 1:106` / `关系 1:106`）→ `relation_lookup`；
   - 匹配 `ENTITY_KEY_RE`（例如 `kg1:123` / `1:123`）→ `entity_lookup`；
   - 含 `"三元组"` 或 `"triple"` → `triple_lookup`；
   - 含 `"关系检索"`、`"relation search"`、`"关系"` 或 `"relation"` → `relation_search`；
   - 其余自然语言或实体查询一律落入 **`hybrid`** 混合模式。
2. **ES 实体链接文本召回与离线降级 (`_search_entity_linking`)**：
   直接调用 `entity_linking.es_eval.text_search()`（**走 ES BM25 文本多字段召回**，并不在请求期实时触发 NER 模型的 Span 抽取，也未接入密集向量 kNN），抓取参考文献条目填入 `references` 与前 3 条摘要片段填入 `chunks`。当本机未起 ES 服务或网络中断时，捕获异常把 `es_available` 设为 `false`、`fallback_used` 设为 `true`，丝滑降级纯本地 DBP15K 检索。
3. **本地 DBP15K 实体/关系匹配与得分归一化**：
   对实体名做去下划线、大小写折叠后，按完全匹配 (`0`) / 前缀匹配 (`1`) / 子串包含 (`2`) 计算阶梯优先级，取 `score = 1 / (1 + rank)` 返回候选。
4. **跨语言对齐扩展的严格溯源分级 (`_expand_alignment`, `service.py:320-367`)**：
   为防止把未验证猜测混作确定知识，源码强行区分两档证据来源：
   - **黄金人工分割优先**：先查 DBP15K 已知划分（`test` / `valid` / `ref_ent_ids`），命中则置 `score=1.0`、`evidence="gold_alignment_split"`、`split=对应划分名`；
   - **原始向量零样本兜底**：仅在无黄金对齐记录且开启 `enable_alignment_expansion=True` 时，加载本地 `DBP15KDataset.get_embedding_matrix()` 计算**原始语义嵌入（Raw LaBSE 或 BGE-M3）余弦相似度**并附注 `evidence="raw_embedding:<family>"`、`split="predicted"`。**注意**：线上 `query()` 与 `build_subgraph()` 并不加载 `GraphAlignmentModel` 神经网络权重，GAT 权重仅在 `run_official_comparison()` 评测入口执行。
5. **1-Hop BFS 子图构建与 6 槽位证据封装 (`build_subgraph`)**：
   按中心实体或特定关系向外执行深 1 层、上限 50 节点的广度优先扩展，把有向三元组边与无向 top-1 跨语言对齐边 `aligned_with` 序列化为结构化图拓扑，与 `entities`、`relationships`、`triples`、`alignments`、`chunks`、`references` 组成标准响应并配合固定模板生成可读摘要。

### 6.2 坦诚划定边界：`kg_rag` 究竟做了什么，没做什么？

`retry/doc/毕业论文-正文.md`（§6.4–§6.5）对这一层给了一个极其克制精准的定性——**“RAG 知识支撑层（RAG Support Layer）”**，而非宣称拥有黑盒大语言模型端到端生成评测器：

- **已扎实用源码落地的可控性与防幻觉底座**：结构化 6 槽位上下文隔离、ES 故障自动降级不崩库、黄金对齐 vs 模型预测对齐的 `evidence` 字段强制分标、以及 URL 编码实体名可读化清洗；
- **当前原型尚未在仓库内部闭环的环节**：
  1. `KgRagService.query()` 内尚未整合真实的大语言模型答案生成、声明级引文核验（Citation Attribution Check）或自动幻觉率打分；
  2. 交互式 LLM 问答界面与 FastAPI 服务主体（`kg_rag_bridge.py` + `Yuxi/web`）位于外部并置仓库 `Yuxi`；
  3. 规则路由里凡 query 含有 `"关系"` 二字均触发 `relation_search`，对于自然语言问句（如 `"A 和 B 的性能关系"`）会有意图误判风险。

---

## 七、全仓核验汇总与后续演进建议

把所有代码、实验跑批与文档记录放在同一张核对桌上，整个项目的真实技术资产与待完善边界一目了然：

| 模块 / 维度 | 代码实际落地状态 | 实验已验证结论 | 关键偏差 / 工程债提示 |
| --- | --- | --- | --- |
| **多源知识采集** | `code/01_~10_` 完整可用 | 成功构造 `data2` 双语军事 ES 索引（~5,795 文档） | `zh_vector` / `en_vector` 在部分历史索引入口复用了同向量拷贝 |
| **NER 微调与提及抽取** | `TransformerMentionExtractor` + 词典最长匹配兜底 | 6 类严格边界（`-100` Mask）：Token Pos F1 **`0.8037`** | 早期 `work_wyy/ner` 的 `98.26%` 系 `[PAD]` 记作 `0` 与类型碰撞所致 |
| **实体链接检索** | BM25 / Dense kNN / ZhipuAI `glm-5.1` 重排 | `BGE-M3` 将 `vector_only` 从 `0.0293` 拉到 `0.7333` | `vector_with_llm` 的 `0.8271` 为评测期检查 `correct_link` 命中 Top-10 的 Oracle 路由；无神谕预期见 `vector_llm_always` (`0.7759`) |
| **跨语言实体对齐** | 1-hop 星形 GAT + MoCo 队列无监督对比学习 | `Raw LaBSE 0.478 → 0.696`；`Raw BGE-M3 0.679 → 0.725` | 实际代码与文档差异：`neighbor_size=20`（`1+19`）、单层无 ReLU 融合、`m=0.9999`、`τ=0.08`，纯无监督训练无对齐 `train` 种子 |
| **EL → EA 端到端级联** | `run_end_to_end_el_alignment_eval.py` | 46 条严格 Test：`llm_only + raw_bge_m3` (`0.5346`) > `+ bge_graph` (`0.4546`) | 上游噪声注入导致 GAT 误放大结构邻域误差，纯 `Raw BGE-M3` 反而更抗噪 |
| **KG-RAG 与前端集成** | `retry/kg_rag/` + 同级 `Yuxi` FastAPI/Vue | 完成对话、图谱浏览、实体详情与看板联调 | 仓库内停留在结构化知识支撑与溯源层；未设独立 LLM 生成闭环，图数据内存加载无 Neo4j |

如果继续向上推进下一版演进，最值得投入精力的四项工程升级是：
1. **将 `KgRagService.query()` 升级为真双路召回 + 置信度融合**：在 `KgRagService` 内接入 `BGE-M3` 密集向量 kNN 与 BM25 做 RRF 融合，并使用真正的启发式分数差（如 `top1 - top2`）替代先验路由逻辑；
2. **重构 `GraphAlignmentModel` 的噪声感知门控**：针对端到端级联翻转问题，为 GAT 融合层引入基于邻居置信度/度数或相似度的可学习残差门控 $\beta \mathbf{c}_e + (1-\beta)\text{GAT}$，当邻域不可靠时退化回高鲁棒性的语义中心向量；
3. **打通真正的推理期对齐权重与引文验证闭环**：把轻量化训练得到的 `best_model.pth` 嵌入在线对齐查询服务，在 `Yuxi` 或 `retry/kg_rag` 末端补齐 LLM 答案生成 + Triple-Level 引用核验器；
4. **移除历史密钥并固化 `.env` 与样本子集**：彻底清洗 `code/` 与 `work_wyy/` 残留的个人配置，提供一小份脱敏可离线运行的 100 实体迷你 JSONL 样本包，让任何人在零外网密钥环境下 5 分钟跑通全仓最小测试。

---

**延伸阅读与仓库文档**
- 对应 GitHub 仓库：[Alive0103/Knowledge-Graph](https://github.com/Alive0103/Knowledge-Graph)
- 同仓已完成新版 `README.md` 整理与 `docs/ARCHITECTURE.md` 全景架构文档补充。
