---
title: 类增量 NER 的灾难性遗忘与 UIE 持续学习：NLP-NER 全仓源码深潜复盘
date: 2026-12-14 10:00
updated: 2026-12-14 10:00
categories: 技术
tags:
  - NLP
  - NER
  - 持续学习
  - UIE
  - 知识蒸馏
  - 源码复盘
description: 从类增量命名实体识别中的非实体类“O”语义漂移问题切入，深入拆解 Alive0103/NLP-NER 仓库基于 UIE 双指针的蒸馏、LSTM 数据合成、伪标签与 Learn-and-Review 两阶段框架的源码实现、5 组任务序列矩阵与工程边界审计。
excerpt: 当新的实体类别随业务流持续到达、而历史任务的标注数据无法保留时，旧实体在新任务中会退化为“非实体”负样本，引发比常规图像/文本分类更剧烈的灾难性遗忘。本文对 Alive0103/NLP-NER 进行全仓源码级拆解，还原 UIE 双指针编码、KL 蒸馏、LSTM 文本生成与 L&R 训练链路，核验 5 组序列实验结果，并客观剖析 FGM 参数错配、KLDivLoss 传入原始概率、K 折状态串扰等工程局限与演进方向。
---

在开放域信息抽取场景中，实体类别集合很少是一成不变的。一个军事或垂直领域问答系统今天可能只需要抽取“装甲车辆”和“火炮”，下个月又需要连续纳入“导弹”“舰船舰艇”“炸弹”乃至“太空装备”。如果每次新增实体类型都把历史语料重新全部标注并从头训练，人工标注成本与计算开销都会线性甚至超线性膨胀；而受限于数据合规、存储周期或跨团队协作边界，旧任务的原始训练集往往也无法长期留存。

一旦模型只能在“仅标注当前新增实体类型”的新数据流上继续微调，一个经典且棘手的问题就会立刻暴露：**旧实体在新任务的语料里仍然真实存在，但不会被标注出来。**

为了把 `Alive0103/NLP-NER` 这个探索类增量命名实体识别（Class-Incremental NER, CI-NER）的仓库彻底讲透，本文不作概念复述，而是沿着“问题形式化 → 源码全链路拆解 → 5 组任务序列实验核验 → 声称与实现的工程边界审计”四条线展开逐文件深潜。

::: info 本文事实边界说明
为保证技术复盘的严谨性，下文严格区分三类信息：

1. **仓库源码实际实现**：直接核验自当前 `HEAD`（`f6f9d87`）下的 `code/` 目录、历史提交 `de616ab` 中保存的 `ner_code/` 目录与 `uie_base_pytorch/config.json`。
2. **实验已记录的数据与图表**：核验自 `img/7.png`、中期汇报幻灯片 `智慧典藏-中期汇报PPT.pdf` 以及论文草稿 `AI“永记机”——论文.docx` 内嵌热力图与折线图。
3. **原型工程局限与待重构项**：包括因目录重组引起的导入断裂、损失函数与正则化细节缺陷，以及仓库文档/PPT 构想与当前可运行 Python 代码之间的差异。
:::

<!-- more -->

---

## 一、问题形式化：为什么类增量 NER 比常规分类更难抗遗忘？

### 1.1 标准类增量设置与非实体类 `"O"` 的语义漂移

在常规单标签分类的类增量学习（Class-Incremental Learning）中，任务 $t$ 的样本通常只属于新到达的类别集合 $\mathcal{C}_t$，旧类样本干脆不会出现在 $\mathcal{D}_t$ 中。然而，命名实体识别是一个**句子级序列标注（或片段抽取）任务**：同一段军事新闻中，“M1A2 主战坦克”和“战斧巡航导弹”完全可能共现于同一句话。

设共有 $T$ 个连续到达的增量任务，第 $t$ 个任务引入的新增实体类别集合为 $\mathcal{E}_t$，且各类别集合互不相交（$\mathcal{E}_i \cap \mathcal{E}_j = \varnothing, \forall i \neq j$）。到第 $t$ 步为止模型需要识别的累积实体全集为：

$$
\mathcal{E}_{1:t} = \bigcup_{k=1}^{t} \mathcal{E}_k = \mathcal{E}_{1:t-1} \cup \mathcal{E}_t
$$

但在第 $t$ 步构造训练集 $\mathcal{D}_t$ 时，标注规范**只要求标出 $\mathcal{E}_t$ 的实体**。于是，对于输入文本 $X = (x_1, x_2, \dots, x_L)$ 中的任意词元（token）或片段（span）：

- 在 BIO 序列标注体系中，旧类 $\mathcal{E}_{1:t-1}$ 的真实实体以及未来才会出现的未见实体 $\mathcal{E}_{t+1:T}$，在 $\mathcal{D}_t$ 中都会被统一折叠进非实体标签 `O`。
- 模型在第 $t$ 步看到的监督信号实际上在迫使神经网络把原本属于 $\mathcal{E}_{1:t-1}$ 的特征区域**主动推向负类决策边界**。

这就是类增量 NER 文献中经典的 **非实体类 `"O"` 的语义漂移（Semantic Shift of Non-Entity Type `"O"`）**：模型遗忘旧类不只是因为参数覆盖带来的被动漂移（passive drift），更是交叉熵损失在新任务上对未标注旧实体施加了**显式负梯度压制**。

### 1.2 迁移到 UIE Prompt-Span 范式：矛盾以另一种形式重现

仔细阅读 `NLP-NER` 仓库源码会发现，它**并没有**采用传统论文中常见的 `BERT + Linear/CRF` BIO 逐字分类器，而是以 **UIE（Universal Information Extraction）的双指针跨度抽取框架** 作为底座。

在 UIE 架构下，一次样本输入不再只是一段裸文本，而是由 `(Prompt, Content)` 组成的拼接序列 `[CLS] Prompt [SEP] Content [SEP]`，例如：

```json
{
  "content": "……M1主战坦克配备120毫米滑膛炮……",
  "result_list": [{"text": "M1", "start": 167, "end": 169}],
  "prompt": "装甲车辆"
}
```

表面上看，UIE 通过不同的 `Prompt` 隔离了各个实体类别的输出头（查询 `"火炮"` 时模型不需要把 `"装甲车辆"` 标为负类？并非如此）。只要训练流满足以下两个条件之一，上述矛盾依然存在：

1. **多 Prompt 负采样构造（`code/utils/utils.py` 中 `add_negative_example`）**：当一段话只标注了当前任务类型、而以 `negative_ratio=5` 为同段文本搭配其他尚未标注的类别 Prompt 并设置 `result_list: []` 时，真实存在的其他类实体会被训练为全零 `start_ids` / `end_ids`；
2. **序列微调带来的表征漂移**：即使每个任务的训练数据按独立 Prompt 分开存储（正如仓库历史提交 `ner_code/data/dataset/trains1..6.txt` 中 6 个训练集正文**严格互不重叠**），当模型在任务 $t$ 上持续更新共享的 BERT 编码器参数与同一组 `linear_start` / `linear_end` 指针头时，指针头权重的偏移会直接破坏旧 Prompt 条件下的位置响应；同时，若为了扩展数据而把未做旧类标注的合成文本以空 `result_list` 送入训练（例如 `code/data_process1.py` 的做法），就等价于把伪负样本中的潜在实体强行压向零响应。

```mermaid
flowchart TB
  subgraph BIO["传统 BIO 类增量范式"]
    B1["句子含旧类实体 E_old 与新类 E_new"] --> B2["新任务仅标注 E_new"]
    B2 --> B3["E_old 与未来实体均被标为 O"]
    B3 --> B4["交叉熵显式惩罚对 E_old 的激活"]
  end

  subgraph UIE["NLP-NER 的 UIE 双指针持续学习"]
    U1["构造 Prompt 条件输入: CLS + 实体类型 + SEP + 正文 + SEP"] --> U2["增量任务仅以当前类 Prompt 进行二元起止位置拟合"]
    U2 --> U3["共享 Encoder 与双指针头向当前类分布偏移"]
    U4["若引入无标注合成文本空标签负样本"] --> U3
  end

  B4 -. "本质一致: 缺乏旧类正监督信号" .-> U3
```

---

## 二、仓库演进与端到端数据流水线

### 2.1 提交历史里的代码演化脉络

翻看本地克隆仓库的 `git log`（共 20 条主要提交），可以清晰看见项目原型从实验脚本到论文整理版本的演进轨迹：

| 提交节点 | 关键变更内容 | 工程含义与审计线索 |
| --- | --- | --- |
| `de616ab` | 上传初版 `ner_code/`（`model.py`、`stack_finetune.py`、`evaluate.py`、`uie_base_pytorch/config.json` 与 31 个数据集/结果 JSON） | **唯一完整保留了 6 类军事数据集规模、Dev/Test 分割与预测样本格式的基线快照** |
| `7dcb76b` | 新增 `参考文献/` 目录下的 4 篇顶会 PDF | 对应论文研究脉络：Monaikul 2021、Wang 2022、Xia 2022（L&R）、Ma 2023（Learning "O"） |
| `06071e7` | 删除整个 `ner_code/` 目录 | 清理早期试验脚本与大体积数据集 |
| `9cef1a5` | 新增重组后的 `code/` 目录（15 个文件）与 `code/utils/` | 修复了早期顶层可执行错乱，补全 `LSTM_model.py`、`data_process*.py`、`predict.py` 与 `model_training.py` |
| `f6f9d87` | 新增 `模型微调原理说明.md` | 当前 `HEAD` 提交，补充了 UIE、FGM、EMA 与双指针的文字原理说明 |

### 2.2 6 类中文军事实体数据集真相核验

仓库 `README.md` 与论文中将任务定位为“少样本（Few-Shot）类增量学习”，但通过脚本核验 `de616ab` 中实际使用的数据集文件，真相值得单独标明：**实验并非 5-shot / 10-shot 采样，而是每类约 500 篇文档、1500～2400 个实体标注的完整全量任务流**。

| 任务编号 | Prompt（实体类别） | 训练集文档数 (`trains*.txt`) | 训练集实体标注数 | 测试集文档数 (`test*.txt`) | 测试集实体标注数 | 典型推理产物 (`*_ner_results.json`) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Task 1 | `装甲车辆` | 548 | 1,957 | 236 | 778 | 324 条预测 |
| Task 2 | `火炮` | 510 | 1,514 | 220 | 677 | 123 条预测 |
| Task 3 | `导弹` | 525 | 2,021 | 226 | 809 | 53 条预测 |
| Task 4 | `舰船舰艇` | 525 | 2,132 | 226 | 917 | 101 条预测 |
| Task 5 | `炸弹` | 510 | 1,584 | 220 | 642 | 57 条预测 |
| Task 6 | `太空装备` | 505 | 2,418 | 217 | 946 | 127 条预测 |
| **合计** | **6 类军事装备** | **3,123（严格互不重叠）** | **11,626** | **1,345（严格互不重叠）** | **4,769** | 共 785 条抽取记录 |

除此之外，当前 `code/data/` 还保留了 3 个代表性中间数据文件：
- `code/data/trains1.txt`（548 行，字符长度 65–498，均值 `330.9`，`prompt="装甲车辆"`，与历史快照完全一致）；
- `code/data/result1.txt`（207 行、由空行分隔的 104 个 LSTM 生成段落，总计 35,253 字符）；
- `code/data/predict1.json`（522 行 JSON 数组，共 104 个样本字典，正文与 `result1.txt` 一一对应，`entities` 初始为空列表 `[]`）。

### 2.3 代码信噪比甄别：有效主线 vs 无用/干扰代码

实验性科研仓库往往混杂着试错草稿与框架模板残留。阅读或复现本仓库前，先把 **真正参与实验逻辑的核心模块** 与 **无用/冗余/半成品干扰代码** 清晰隔离开：

| 分类 | 文件 / 符号 | 真实状态与阅读建议 |
| --- | --- | --- |
| **有效核心主线** | `code/model.py` (`UIE`)、`code/stack_finetune1.py` / `code/stack_finetune.py` (`stacking` + `do_train_fake`)、`code/utils/evaluate.py` (`evaluate`)、`code/utils/utils.py` (`IEDataset`, `SpanEvaluator`, `get_span`) | 真正构成基线、蒸馏与 L&R 两阶段微调的骨架 |
| **合成与伪标辅助** | `code/LSTM_model.py`、`code/data_process.py`、`code/data_process1.py`、`code/data_process2.py`、`code/predict.py` | 实现语料抽正文、LSTM 生成、负样本拼接与伪标签预测输入转换 |
| **未接入的死代码** | `stack_finetune*.py` 内的 `do_train()`、`model*.py` 内的 `class focal_loss`、`utils/utils.py` 内的 `convert_cls_examples` / `add_full_negative_example` / `get_path_from_url` | 定义了但**全程从未被调用**，切勿误以为模型启用了 Focal Loss 或全量多分类 |
| **重复/不可达分支** | `model*.py` 中被注释 `loss_weight` 控制的 `if fake_ is not None` 分支、`utils.py` 中与 `IEDataset` 行为完全重合的 `IEDatasetFake` / `readers_fake` / `convert_example_fake`、`model_base.py` 里的 `use_kl()` (`model=None`) | 复制粘贴或弃用分支遗留，实际执行路径不触发 |
| **未收口的重构草稿** | `code/model_training.py` | 试图将多任务蒸馏合并进单个循环，但内含多处逻辑与性能缺陷（见第五节），真实多序列结果来源于分步执行脚本 |

### 2.4 四种策略在源码中的串联全景

项目围绕同一批数据实现了四组对照管线：**基线蒸馏**、**合成负样本扩充**、**伪标签自标注**，以及效果最显著的 **Learn-and-Review（L&R）两阶段蒸馏**。它们在文件之间的真实调用与数据流转如下：

```mermaid
flowchart LR
  RawTrain["UIE JSONL: trains{k}.txt"] --> Extract["code/data_process.py — 提取 content 纯文本 data{k}.txt"]
  Extract --> LSTM["code/LSTM_model.py — 词级单层 LSTM 训练与采样 20000 词"]
  LSTM --> SynRaw["生成合成文本 result{k}.txt"]

  SynRaw --> NegFmt["code/data_process1.py — 切分空行生成空标签负样本 data{k}_1.txt"]
  SynRaw --> PredFmt["code/data_process2.py — 转为待标注 JSON predict{k}.json"]
  PredFmt --> Predictor["code/predict.py — UIEPredictor 推理打标"]
  Predictor --> ParseExt["外部转换回 JSONL (仓库未含 parse_data/doccano)"]

  RawTrain --> BaseTrain["code/model_training.py — 顺序增量蒸馏 + FGM + EMA"]
  NegFmt --> BaseTrain
  ParseExt --> BaseTrain

  RawTrain --> LR1["code/stack_finetune1.py — Task1 无蒸馏初始微调"]
  LR1 --> LR2["code/stack_finetune.py (Learning) — 加载上一任务模型蒸馏学习新类"]
  NegFmt --> LR3["code/stack_finetune.py (Reviewing) — 增广数据集二次蒸馏复习"]
  LR2 --> LR3

  BaseTrain --> Eval["code/utils/evaluate.py — SpanEvaluator 计算 P / R / F1"]
  LR3 --> Eval
```

---

## 三、核心算法与源码实现深潜

### 3.1 UIE 双指针编码器与边界映射 (`code/model.py`, `code/utils/utils.py`)

从 `ner_code/uie_base_pytorch/config.json` 可以确认，整个系统加载的底座并不是原版 Paddle 生成式 T5，而是基于 PyTorch 转换的 `ernie` 架构权重（`uie_base_pytorch`，与开源社区 Heiheiyoyo 的 PyTorch 移植版同源）：

- 编码器超参：`hidden_size = 768`，`num_hidden_layers = 12`，`num_attention_heads = 12`，`intermediate_size = 3072`，`hidden_act = "gelu"`，`max_position_embeddings = 2048`，`vocab_size = 40000`，`type_vocab_size = 4`。
- 任务类型嵌入（`code/model.py:50-59`）：当 `config.use_task_id` 为真时，代码创建 `task_type_embeddings = nn.Embedding(3, 768)`，并在 `word_embeddings` 上注册了一个 `forward_hook`：

$$
\text{emb}_{\text{out}} = \text{word\_embeddings}(x) + \text{task\_type\_embeddings}(\mathbf{0})
$$

值得注意的是，钩子函数里直接硬编码传入全零张量 `torch.zeros(input.size(), dtype=torch.int64)`。也就是说，**所有实体类别共用 ID 0，任务嵌入并未按不同增量阶段传入不同任务 ID**。

拿到 BERT 最后一层的隐状态输出 $\mathbf{H} \in \mathbb{R}^{B \times L \times d}$ 后，`UIE` 通过两个独立的线性层与 Sigmoid 函数分别预测每个 token 作为实体起点与终点的独立概率（注意 `__init__` 里声明的 `self.dropout` 在 `forward()` 第 93 行被注释掉了）：

$$
\mathbf{p}_{\text{start}} = \sigma\big(\text{squeeze}(\mathbf{H} W_{\text{start}} + b_{\text{start}}, -1)\big) \in (0, 1)^{B \times L}
$$

$$
\mathbf{p}_{\text{end}} = \sigma\big(\text{squeeze}(\mathbf{H} W_{\text{end}} + b_{\text{end}}, -1)\big) \in (0, 1)^{B \times L}
$$

#### 长文本切分、偏移映射与 Span 解码规则

为了让标注数据适配 512 长度上限，`code/utils/utils.py` 中的 `reader()` / `readers_fake()` 做了两件关键的工程处理：

1. **防截断实体切分**：计算内容窗口预算 $L_{\text{max\_content}} = L_{\text{seq}} - \lvert\text{prompt}\rvert - 3$（预留 `[CLS]` 与两个 `[SEP]`）。若截断点刚好落在某个实体的 `[start, end)` 内部，就把 `max_content_len` 回退到该实体的 `start`，保证实体不被一分为二，并在下一段中平移所有剩余实体的字符偏移量。
2. **双指针序列拼接映射**：调用 `BertTokenizerFast(..., return_offsets_mapping=True)`，遍历 `offset_mapping` 找到第一个内容段偏移起点前的特殊 token 索引作为 `bias`，随后对正文偏移加上 `bias`，通过 `map_offset` 将字符闭开区间 `[start, end)` 映射到 token 起始索引 `start` 与结束索引 `end - 1`，令 `start_ids[start] = 1.0`、`end_ids[end] = 1.0`。

推理和评估时，`get_bool_ids_greater_than(..., limit=0.5)` 提取所有概率超过阈值 $0.5$ 的位置索引，再交给 `get_span(start_ids, end_ids)` 配对：
- 两个列表按升序对齐指针 `start_pointer` 与 `end_pointer`；
- 若 `start_id <= end_id`，写入 `couple_dict[end] = start` 并递增 `start_pointer`（若相等则同时递增 `end_pointer`）；
- 若 `start_id > end_id`，跳过过早结束的 `end_id`。

这套贪心配对逻辑有一个常被忽略的结构性后果：**字典键是 `end`，每个结束位置最多只能绑定一个最近的起始位置（closest non-exceeding start）**，并且每个起始索引只会配对最前方的合法终点。因此，**源码实际上无法解码共享起点或共享终点的嵌套实体**——这与 `模型微调原理说明.md` 中宣传“支持嵌套实体识别”的表述形成反差。

### 3.2 损失函数、知识蒸馏与自适应平衡 (`code/model.py`, `code/model_training.py`)

在标准监督分支（`fake_ is None`）下，模型对起点和终点向量分别求平均二元交叉熵损失：

$$
\mathcal{L}_{\text{BCE}} = \frac{1}{2}\Big(\text{BCE}(\mathbf{p}_{\text{start}}, \mathbf{y}_{\text{start}}) + \text{BCE}(\mathbf{p}_{\text{end}}, \mathbf{y}_{\text{end}})\Big)
$$

当开启增量蒸馏标志 `comput_kl=True` 时，源码引入教师模型输出的概率 $(\mathbf{p}_{\text{start}}^{T}, \mathbf{p}_{\text{end}}^{T})$，并利用一个可学习标量参数 `self.total_weight`（初值 `-0.2`，经 Sigmoid 后初始蒸馏权重 $\sigma(-0.2) \approx 0.45017$）加权融合监督损失与蒸馏损失：

$$
\lambda = \sigma(w_{\text{total}}), \qquad \mathcal{L}_{\text{KL}} = \frac{1}{2}\Big(\text{KLDivLoss}(\mathbf{p}_{\text{start}}, \mathbf{p}_{\text{start}}^{T}) + \text{KLDivLoss}(\mathbf{p}_{\text{end}}, \mathbf{p}_{\text{end}}^{T})\Big)
$$

$$
\mathcal{L}_{\text{total}} = \lambda \cdot \mathcal{L}_{\text{KL}} + (1 - \lambda) \cdot \mathcal{L}_{\text{BCE}}
$$

此外，代码中还定义了两处特殊模块，但经全仓调用链核对均属于**未激活或不可达代码**：
1. `if fake_ is not None` 分支（试图通过 `self.loss_weight` 对增强样本与真实样本加权）：调用方 `model_training.py` 与 `stack_finetune*.py` 从未传入 `fake_` 参数，且 `__init__` 中 `self.loss_weight` 已被注释，若真传入会直接抛出 `AttributeError`。
2. `class focal_loss`（`model.py:167-201`）：实现了一个针对 3 分类 Softmax 输出的 Focal Loss（$\alpha=0.25, \gamma=2$），但在训练脚本中从未被实例化。

### 3.3 文本生成、伪标签与 Learn-and-Review 两阶段回放 (`LSTM_model.py`, `predict.py`, `stack_finetune*.py`)

为了在不保留旧任务真实语料的前提下制造重放信号，仓库采用了两条基于轻量生成器的路径：

#### 路径 A：基于 Word-Level LSTM 的无条件语料生成
`code/LSTM_model.py` 实现了一个完全独立于 BERT 的单层词级语言模型：
- 分词与词表：按行读取 `data/data{k}.txt`（由 `data_process.py` 从 `trains{k}.txt` 的 `content` 字段抽取），使用 `jieba.lcut(line) + ['<eos>']` 建词表。
- 网络结构与训练参数：`Embedding(V, 128)` → 单层 `LSTM(128, 1024, batch_first=True)` → `Linear(1024, V)`；使用 `Adam(lr=0.001)`、梯度裁剪 `0.5`、`seq_length=30`、`batch_size=50` 训练 20 个 epoch。
- 文本采样：从均匀分布随机抽取第一个词 ID 后自回归采样 `num_samples=20000` 个词元，遇到 `'<eos>'` 换行写回 `result{k}.txt`。

生成文本紧接着有两种迥异的用法：
- **直接当作无标注负样本（数据扩充方案）**：`data_process1.py` 把生成文本按空行切段，全部写成 `{"content": ..., "result_list": [], "prompt": ""}` 混入训练集。这相当于强制模型在新增领域语流上看到更多低实体密度的负背景上下文。
- **通过旧模型打标转为伪标签样本（伪标签方案）**：`data_process2.py` 将 `result{k}.txt` 转成 `predict{k}.json`，再由 `code/predict.py` 调用 `UIEPredictor(args.model_path, schema=[category])` 对合成句子逐条抽取出旧实体预测结果（存入 `*_ner_results.json`），随后经离线转换格式拼回后续任务的 `trains` 文件。

#### 路径 B：Learn-and-Review（L&R）两阶段蒸馏流程
在 `README.md` 与 `stack_finetune1.py` / `stack_finetune.py` 中，仓库实现了一个简化的 L&R 闭环：
1. **初始基座训练**：`stack_finetune1.py` 导入无教师加载逻辑的 `model_base.UIE`，在任务 1 上完成无蒸馏微调，产出 `models/model1`。
2. **Learning 阶段（首次蒸馏）**：在任务 $k$ 的原始训练数据上运行 `stack_finetune.py`，令教师模型加载上一阶段权重 `models/model{k-1}`，学生模型在学习新类标注的同时对教师输出做 KL 蒸馏，得到中间模型 `models/model{k}-mid`。
3. **Reviewing 阶段（二次蒸馏复习）**：用上一阶段合成/增强后的混合数据（含生成语料），把 `-m` 基础权重指回 `models/model{k-1}/model_best`，同时将 `model.py` 内的教师模型切换为 `models/model{k}-mid/model_best`，再执行一遍 `stack_finetune.py` 得到终态模型 `models/model{k}-end`。

::: tip 与原论文 L&R（Xia et al., ACL 2022）的机理差异
原论文 *Learn and Review* 的关键在于双教师概率组合（用 $M_{k-1}$ 预测旧类概率、用 $\hat{M}_k$ 预测新类概率，二者合并作为 Reviewing 阶段的联合蒸馏目标，从而避免新旧头冲突）。而 `NLP-NER` 仓库的 `model.py` 每次 `forward` 只加载**单一教师权重**，因此在 Reviewing 阶段是用 $\hat{M}_k$（`mid` 模型）去蒸馏重新从 $M_{k-1}$ 起步的学生。即便如此，由于 Reviewing 数据包含了跨类别负上下文与前期模型在上面留下的高响应输出，这一双阶段退火过程在实测上仍大幅缓解了单阶段增量蒸馏的崩溃。
:::

### 3.4 正则化、K 折循环与评估指标 (`model_training.py`, `utils/evaluate.py`)

三个主训练脚本（`model_training.py`、`stack_finetune.py`、`stack_finetune1.py`）均共享以下超参配置与训练器设计：
- 优化器与批大小：`AdamW(lr=1e-5)`，`batch_size=4`，`max_seq_len=512`，`num_epochs=2`，`seed=1000`。
- 对抗训练 `FGM` 与参数平滑 `EMA(decay=0.999)`：设计意图是在每个 batch 内先对正常前向做 `loss.backward()`，接着对词嵌入施加对抗扰动并再跑一次 `loss_adv.backward()` 后恢复参数，再更新 EMA 影子权重与优化器步进。（关于这里隐藏的严重实现 bug，我们将在第五节详细剖析。）
- 交叉验证包裹层 `KFoldCrossValidator` / `stacking()`：使用 `KFold(5, shuffle=True, random_state=789)` 切分数据（代码注释写着 `"10 折交叉验证"`，实际为 5 折）。
- 验证集指标计算（`code/utils/evaluate.py` & `SpanEvaluator`）：在全量 `test{j}.txt` 上以精确的 `(start_token_id, end_token_id)` 集合交集统计微平均 Precision、Recall 与 F1；在多任务持续学习报告中，采用任务 $1 \dots i$ 上的算术平均 $F1_i = \frac{1}{i}\sum_{j=1}^i F1_{i,j}$ 以及全序列总均值 $\overline{F1}_N = \frac{1}{N}\sum_{i=1}^N F1_i$。

---

## 四、实验设计与结果核验

### 4.1 五组打乱任务序列与实验维度

为了排除实体难易顺序造成的偶然性，作者在 `AI“永记机”——论文.docx` 中设计了 5 组完全不同排列的任务序列（编号对应前文的 Task 1 装甲车辆～Task 6 太空装备），并在相同 UIE 底座上横评四条路线：

| 序列编号 | 任务到达顺序 | 实验材料中的结果记录载体 |
| --- | --- | --- |
| **序列 1（S1）** | `1 → 2 → 3 → 4 → 5 → 6` | `AI“永记机”——论文.docx` 内嵌热力图与折线图（基线 / 数据扩充 / L&R / 伪标签） |
| **序列 2（S2）** | `2 → 4 → 6 → 1 → 3 → 5` | 同上（四方法热力图与趋势线） |
| **序列 3（S3）** | `6 → 2 → 1 → 5 → 4 → 3` | 同上（四方法热力图与趋势线） |
| **序列 4（S4）** | `3 → 6 → 5 → 2 → 4 → 1` | 同上（四方法热力图与趋势线） |
| **序列 5（S5）** | `5 → 6 → 2 → 1 → 3 → 4` | `img/7.png` 与 `中期汇报PPT`（基线 / 合成数据 / L&R 三组 **5 位小数精确下三角矩阵**） |

### 4.2 序列 5（`T5 → T6 → T2 → T1 → T3 → T4`）精确矩阵对照

以下数值直接整理自仓库核心结果图 `img/7.png`（纵轴为历史任务的测试集，横轴为当前已完成训练到的增量阶段）：

#### A. 基线方案（仅序列蒸馏，全局平均 F1 = `0.69928`）

| 测试任务 \ 训练阶段 | Step 1 (`T5`) | Step 2 (`T6`) | Step 3 (`T2`) | Step 4 (`T1`) | Step 5 (`T3`) | Step 6 (`T4`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `T5`（炸弹） | 0.74602 | 0.59497 | 0.69565 | 0.64000 | 0.66947 | 0.61422 |
| `T6`（太空装备） | — | 0.80169 | 0.52492 | 0.51573 | 0.69489 | 0.65933 |
| `T2`（火炮） | — | — | 0.74603 | 0.70164 | 0.66060 | 0.58917 |
| `T1`（装甲车辆） | — | — | — | 0.85383 | 0.74299 | 0.76673 |
| `T3`（导弹） | — | — | — | — | 0.86732 | 0.66425 |
| `T4`（舰船舰艇） | — | — | — | — | — | 0.85201 |
| **当步已见任务均值** | **0.74602** | **0.69833** | **0.65553** | **0.67780** | **0.72705** | **0.69095** |

#### B. 合成数据扩充（LSTM 生成文本负样本扩充，全局平均 F1 = `0.70821`，相比基线 `+0.00893`）

| 测试任务 \ 训练阶段 | Step 1 (`T5`) | Step 2 (`T6`) | Step 3 (`T2`) | Step 4 (`T1`) | Step 5 (`T3`) | Step 6 (`T4`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `T5`（炸弹） | 0.74602 | 0.64812 | 0.70226 | 0.68274 | 0.67707 | 0.62391 |
| `T6`（太空装备） | — | 0.78785 | 0.52952 | 0.55259 | 0.66328 | 0.66904 |
| `T2`（火炮） | — | — | 0.77835 | 0.65490 | 0.64957 | 0.61786 |
| `T1`（装甲车辆） | — | — | — | 0.85006 | 0.73513 | 0.79404 |
| `T3`（导弹） | — | — | — | — | 0.85714 | 0.72115 |
| `T4`（舰船舰艇） | — | — | — | — | — | 0.85608 |
| **当步已见任务均值** | **0.74602** | **0.71799** | **0.67004** | **0.68507** | **0.71644** | **0.71368** |

#### C. Learn-and-Review（两阶段蒸馏，全局平均 F1 = `0.77469`，相比基线 `+0.07541`）

| 测试任务 \ 训练阶段 | Step 1 (`T5`) | Step 2 (`T6`) | Step 3 (`T2`) | Step 4 (`T1`) | Step 5 (`T3`) | Step 6 (`T4`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `T5`（炸弹） | 0.74602 | 0.76028 | 0.72984 | 0.73716 | 0.70007 | **0.68776** |
| `T6`（太空装备） | — | 0.79351 | 0.78894 | 0.80171 | 0.78785 | **0.78120** |
| `T2`（火炮） | — | — | 0.79677 | 0.75446 | 0.72388 | **0.70331** |
| `T1`（装甲车辆） | — | — | — | 0.84795 | 0.83895 | **0.83077** |
| `T3`（导弹） | — | — | — | — | 0.86347 | **0.85305** |
| `T4`（舰船舰艇） | — | — | — | — | — | 0.85534 |
| **当步已见任务均值** | **0.74602** | **0.77690** | **0.77185** | **0.78532** | **0.78284** | **0.78524** |

### 4.3 从数据曲线中能读出的关键规律（含序列 1–4 补充）

结合 `AI“永记机”——论文.docx` 内嵌的序列 1–4 热力图（保留两位小数）与序列 5 的五位小数矩阵，四个规律非常清晰：

1. **基线在中间步存在剧烈遗忘震荡**：无论是序列 5 的 `T6`（第 2 步 `0.80169` → 第 4 步跌至 `0.51573`），还是序列 1 的 Task 2（第 4 步跌到 `0.59`）、序列 3 的 Task 1（第 3 步跌至 `0.52`）、序列 4 的 Task 2（第 4 步跌至 `0.49`），单纯的序列 KL 蒸馏极易被新任务的短期梯度洗掉旧表征。有趣的是，某些原本受压制的旧类在学完后续任务后甚至会出现局部“反弹”（例如序列 5 的 `T6` 在学到 `T3` 时回升到 `0.69489`），说明不同实体类别之间的语义先验存在非均匀迁移。
2. **仅靠无标注合成负样本收益微弱且不稳定**：序列 5 总均值仅从 `0.69928` 升到 `0.70821`（`+0.00893`），在第 5 步均值甚至略低于基线（`0.71644` vs `0.72705`）；而在序列 2 和序列 4 的第 6 步汇总均值中，纯负样本数据扩充也出现低于基线的折损（序列 4 第 3 步 Task 2 跌至 `0.48`）。缺乏旧类正向锚点只靠空白负文本约束，不足以在长任务链上稳住特征空间。
3. **伪标签显著优于空白负样本，但仍不及 L&R**：在序列 1～4 的终步对比折线中，伪标签策略（利用早期模型在 LSTM 生成文本上标注出的实体作为回放正样本）稳定拉开与基线的差距——例如序列 1 终步把 Task 3 保持在 `0.82`（基线 `0.67`），序列 2 终步把 Task 3 拉升至 `0.73`（基线 `0.57`），序列 4 第 4 步把 Task 2 从 `0.49` 拉到 `0.75`。但伪标签不可避免地会累积前序模型的误标噪声，因此在所有 4 个序列上的全过程均线均稳定位于 L&R 之下。
4. **Learn-and-Review 对早期任务保护最明显，但仍存在局部权衡**：
   - 在序列 5 学完全部 6 类后，L&R 把最容易崩塌的 `T6` 从基线 `0.65933` 拉回到 `0.78120`，`T2` 从 `0.58917` 拉回到 `0.70331`，`T3` 从 `0.66425` 守在 `0.85305`，终步均值提升接近 **9.43 个百分点**（`0.69095 → 0.78524`）。
   - 在序列 2 中，Task 2 全程维持 `0.85`，Task 3 在终步相对于基线净提升 `+0.21`；在序列 4 中，第 4 步 Task 2 相对于基线提升 `+0.29`（`0.49 → 0.79`）。
   - 同时我们也必须诚实看到代价：在序列 3 下，L&R 对 Task 4 的保护相对偏弱（从 `0.76` 落至终步 `0.71`），部分新任务自身收敛峰值的 F1（如序列 5 的 `T1`：`0.84795` vs 基线 `0.85383`）略微让位于稳定性约束，体现了经典的**稳定性-可塑性权衡（Stability-Plasticity Dilemma）**。

::: info 关于中期汇报中的《Learning "O" Helps》复现基线
`智慧典藏-中期汇报PPT.pdf` 第 12 页保留了课题初期直接复现 Ma et al. (ACL 2023) 方法的实验记录：在阈值扫描中（`0.9` 到 `1.0`），Micro F1 最高 `53.48`、Macro F1 最高 `54.50`（阈值为 `0.995 / 0.999`）；在 5 步增量序列中，Micro F1 从约 `58.74` 随步数跌至 `48.52`。由于纯 BIO 分类器在该中文领域语料上的基础精度有限，课题组最终切换到了基于 `UIE` 预训练底座与 `L&R` 蒸馏的路线。
:::

---

## 五、深度工程审计：声称 vs 源码，以及 6 个隐藏最深的实现缺陷

做技术博客和开源项目复盘时，最有价值的部分往往不是“展示跑通了多少分”，而是把代码里真正发生的行为、潜在的 Bug 和文档演进中的误差摊开到桌面上。下面逐一列出本次逐行审校中定位到的关键发现。

### 5.1 仓库宣称机制与实际源码的边界对照表

| 讨论主题 | `README.md` / PPT / 说明文档中的表述 | `code/` 与 `ner_code/` 的真实代码状态 |
| --- | --- | --- |
| **原型学习与实体感知对比学习** | 多处列出“原型学习/实体感知对比学习、重标记旧类实体”为创新点 | **源码中完全没有实现**：全仓检索无 SupCon、原型中心、余弦距离重标或 NCM 分类器代码 |
| **任务类型嵌入 (`use_task_id`)** | 宣称添加任务类型嵌入使模型能区分不同任务 | `model.py:58` forward hook 硬编码传入 `torch.zeros(...)`，所有任务恒为 ID `0` |
| **Focal Loss 类别不平衡缓解** | `model.py` 与 `模型微调原理说明.md` 包含多分类 Focal Loss 实现 | 定义了 `class focal_loss`（`num_classes=3`），但在所有训练循环中**从未被调用** |
| **Few-Shot 设定对比 SOTA** | 宣称在少样本设定下超越相关论文 SOTA | 实际训练全量采用每类 505–548 篇文档（1,514–2,418 实体的完整任务），未使用 $K$-shot 采样 |
| **Learn-and-Review 教师结构** | 论文公式按 Xia et al. 2022 写出旧模型+新中间模型双教师联合概率 | `UIE.forward` 仅接入单个教师 checkpoint |

### 5.2 六个足以为工程敲响警钟的代码 Bug

#### 1. `FGM` 对抗训练因一个字母之差成为“零扰动空转”
在 `code/model_training.py:406`、`code/stack_finetune.py:268` 与 `code/stack_finetune1.py:268` 中，`FGM.attack` 的默认参数名匹配模式写的是单数带点号的字符串：

```python
def attack(self, epsilon=1., emb_name='word_embedding.'):
    for name, param in self.model.named_parameters():
        if param.requires_grad and emb_name in name:
            ...
```

而 HuggingFace `transformers.BertModel` 的词嵌入参数全名是 **`encoder.embeddings.word_embeddings.weight`**（复数 `word_embeddings`！）。`模型微调原理说明.md` 文档甚至手写过 `"embeddings"`，但训练源码中的 `'word_embedding.'` 与 `'word_embeddings.'` 并不匹配——`emb_name in name` 恒为 `False`！这意味着每一步中的 `fgm.attack()` 与 `fgm.restore()` 什么也没扰动，而后面紧跟着跑的那次前向和 `loss_adv.backward()` **只是把同一个 batch 的 clean 梯度原地叠加了两倍、白白翻倍了计算耗时**。

#### 2. `nn.KLDivLoss` 直接吃入 Sigmoid 原始概率而非对数概率
在 `code/model.py:162-164`（及 `model_training.py:145-147`）中：

```python
kl_loss = nn.KLDivLoss(reduction="mean")
start_loss = kl_loss(start_prob, start_)
end_loss = kl_loss(end_prob, end_)
```

这里有两重数学偏差：
1. PyTorch `nn.KLDivLoss(input, target)` 要求第一个参数 `input` 是**对数概率 $\log \hat{p}$**，第二个参数 `target` 是概率分布 $p$，其内部按 $p \cdot (\log p - \text{input})$ 计算。代码直接把未经 `log` 的 `start_prob` $\in (0, 1)$ 传了进去，得到的是 $\sum p_T (\log p_T - p_S)$，当 $p_S$ 较大时该项甚至可能变为**负数**。
2. 指针头的输出是各个 token 独立的伯努利概率 $p_i \in (0, 1)$（并非全序列互斥的归一化概率分布），逐位置蒸馏更严格的数学形式应是二元交叉熵或逐位置伯努利 KL：$\text{KL}(p_T \| p_S) = p_T \log \frac{p_T}{p_S} + (1 - p_T) \log \frac{1 - p_T}{1 - p_S}$。
3. 更雪上加霜的是，在 `model_training.py:124-125` 的统一脚本尝试中，教师模型加载 `UIE.from_pretrained(model_path).to("cuda")` 竟然被写在了 `forward()` 内部——每个 batch 要从磁盘重复反序列化两次教师权重且没有 `torch.no_grad()`（教师带 `0.1` dropout 随机失活）；而组合权重 $\lambda = \sigma(\text{total\_weight})$ 被放入可训练参数后，梯度下降也有动机把权重推向绝对值较小或为负的损失项。

#### 3. `model_training.py` 增量主循环的两处致命逻辑错位
在试图把 `stack_finetune*.py` 收口成全自动循环的 `code/model_training.py` 中，最后 7 行逻辑（`L484-490`）和验证函数（`L424`）藏着两处极隐蔽的错误：

```python
# L423-424: 每个任务重新从基座 uie_base_pytorch 加载学生，而非延续 models/model{i-1}/model_best
def KFoldCrossValidator(comput_kl, train_path, save_direction, kl_model_path, i):
    model = UIE.from_pretrained(args.model)
...
# L486-490: 遍历历史任务 j 时，评测的竟然是旧模型 model{j}，而不是当前刚训好的 model{i}！
    for i in numbers:
        KFoldCrossValidator(True, f"data/trains{i}.txt", f"models/model{i}", f"models/model{my_list[-1]}/model_best", i)
        my_list.append(i)
        for j in my_list:
            do_eval(f"models/model{j}/model_best", f"data/test{j}.txt", i)
```

- 一方面，`student` 没有从 $M_{i-1}$ 继承权重，等于每一步都从初始 `uie_base_pytorch` 重新蒸馏；
- 另一方面，第 490 行传给 `do_eval` 的模型路径写成了 `models/model{j}` 而不是 `models/model{i}`，等于反复重测旧任务自己的 `model{j}/model_best`（好在真正的矩阵实验是通过手工分步运行 `stack_finetune1.py` / `stack_finetune.py` 与 `utils/evaluate.py` 完成的）。

#### 4. K 折循环里的模型对象复用与验证泄漏
在 `KFoldCrossValidator` 和 `stacking()` 中，`model = UIE.from_pretrained(...)` 在 5 折循环外仅加载一次，随后带着**同一块可变模型权重**连续传入 5 折训练函数 `do_train_fake`：
- 第 $k+1$ 折继续修改第 $k$ 折已经收敛的模型权重，此时第 $k+1$ 折的验证集正是第 $k$ 折已经训过的训练集（验证集彻底泄漏）；
- 且每一折内部重置 `best_f1 = 0`，导致后一折哪怕验证分数比前一折更差，只要突破了它自己从 `0` 起算的 `best_f1`，就会直接覆盖 `model_best` 目录。

#### 5. `EMA` 更新时序错位与 `EarlyStopping` 未挂载平滑权重
观察 `model_training.py:293-294` 与 `stack_finetune.py:145-146`：

```python
ema.update()
optimizer.step()
optimizer.zero_grad()
```

`ema.update()` 被放在 `optimizer.step()` **之前**，导致影子参数永远滞后优化器 1 个 step；而在每个 epoch 末尾的 `EarlyStopping` 验证（`model_training.py:368`）中，代码直接调用 `evaluate(...)` 而没有像 `valid_steps` 分支那样先执行 `ema.apply_shadow()` / `ema.restore()`，并且按步数保存的 `model_%d` 存的是未平滑权重，唯独 `model_best` 存的是 EMA 权重。

#### 6. 数据处理与包目录重构断裂
- **负样本 Prompt 丢失**（`code/data_process1.py:11`）：LSTM 生成文本格式化为负样本时写了 `"prompt": ""`，而不是当前目标类 Prompt，导致编码器输入变为无查询词的 `[CLS] [SEP] content [SEP]`。
- **`map_offset == -1` 静默越界写入**（`code/utils/utils.py:529-532`）：若文本超长被截断导致某个实体在 `offset_mapping` 中查无位置，`map_offset` 返回 `-1`，紧接着 `start_ids[-1] = 1.0` 会把 padding 序列最后一个位置（下标 `511`）误标成实体起点，且 `BCELoss` 全序列求平均时也未按 `attention_mask` 掩蔽 `[PAD]` token。
- **目录迁徙后导入名失效**：`ner_code/` 删除、代码迁入 `code/` 后，`stack_finetune.py` 等仍保留 `from until.utils`、`from util.evaluate` 等历史包名，`utils/evaluate.py` 顶部注释了 `#from model.model_kl import UIE` 且末尾注释了 `#do_eval()`，`predict.py` 依赖未入库的 `uie_predictor.UIEPredictor`。这也是我们在做文档焕新时必须如实标明“脚本现状与修复方式”的原因。

---

## 六、如果将工程重构为可复用科研/生产基座：演进清单

如果要保留这套“中文军事领域 + UIE 双指针 + L&R 持续学习”的研究价值，并把它重构成开箱即用、科学可信的基线代码，只需沿着下面 5 步收口：

1. **修正包结构与最小正确性**：统一 `code/utils` 导入路径与 `pyproject.toml`/`requirements.txt`，在 `FGM` 中将默认参数改为 `'word_embeddings'`，将 `ema.update()` 移至 `optimizer.step()` 之后，并在 BCE 计算中乘以有效 token 掩码 `attention_mask`。
2. **修正伯努利蒸馏与教师推理封装**：将 `UIE` 的蒸馏损失改为逐位置二元 KL 或带 `torch.log(prob.clamp(1e-7, 1 - 1e-7))` 的伯努利 KL；将冻结的教师模型（`eval()` + `torch.no_grad()`）由训练器在任务边界一次性加载持有，而不是放在 `forward()` 中每次重建。
3. **打通真实连续任务链与回放内存**：明确将 K 折验证与连续增量解耦（每个任务从上一任务最佳权重 `models/model{t-1}/model_best` 继任初始化），为 `data_process1.py` 补全旧类别 Prompt 或由真值/高置信度样本构建固定大小的 Exemplar Replay Buffer，形成规范的 L&R 双教师蒸馏目标。
4. **补充对照基准**：在不改动数据切分（3,123 训练 / 1,345 测试）的前提下，同口径补齐“联合训练上限（Joint Upper Bound）”和“纯粹直接微调下限（Naive Finetuning）”，并真正实现一组 5-shot / 10-shot 采样实验以检验小样本极端场景下的稳定性。
5. **在对比损失中落地原文档设想**：利用 UIE 最后一层隐状态 `sequence_output` 在实体边界处的均值池化向量，构造类似 *Learning "O" Helps* 的监督对比正则项，把隐空间里的旧类实体与真实背景进一步推开。

---

**延伸阅读与仓库文档**
- 对应 GitHub 仓库：[Alive0103/NLP-NER](https://github.com/Alive0103/NLP-NER)
- 仓库内已同步更新新版 `README.md` 与 `docs/ARCHITECTURE.md`，完整记录运行依赖修复清单与目录对照。
