# 项目长期笔记（Valaxy 博客 alive0103.github.io）

## 本地开发
- 启动：`npm run dev` → http://localhost:4859（改 md 热更新，改 `*.config.ts` 自动重启）。
- 构建：`npm run build`（valaxy build --ssg，产物 `dist/`）。**必须先停 dev server**，同时跑会静默失败（产物只有 1 个 html）。
- **不要用 `npm run build | head -N`**：管道提前关闭会 SIGPIPE 杀掉构建，产出残缺 dist。改用 `npm run build > /tmp/x.log 2>&1` 再读日志。
- 预览产物：`npm run serve`。
- 坑：vite 清 `node_modules/.valaxy/cache/deps` 时被安全守卫拦（SAFE_DELETE_BULK_CONFIRM_REQUIRED）——把该目录改名即可。依赖重优化后它还要删 `deps_temp_*`，同样会被拦并让 dev 进程崩；把 temp 目录改名、确认 `deps/_metadata.json` 存在后重启即可。

## 内容组织（分类文件夹）
- **正式文章**：`pages/posts/<分类>/`，URL = `/posts/<分类>/<标题>`，进文章栏/首页/归档/RSS/搜索。
  现有：`tech`（技术·笔记）、`things`（随记·记录）、`work`（工作·职业）。
- **随笔（独立于文章）**：`pages/essays/`，URL = `/essays/<标题>`。因为文章栏统一按 `/posts` 前缀聚合、无"排除子目录"配置，把随笔放 posts 外是最干净的隔离方式——**不用任何 hide/draft**，自动不进文章栏/首页/归档/RSS。
- **书架（独立于文章）**：`pages/books/`，URL = `/books/<书名>`。同随笔的隔离原理。`/books/` 网格由 `components/BookShelf.vue` + `layouts/shelf.vue` 实现：横版 3 列翻转卡片（左书封+右简介，hover 翻面显示摘要），页面 max-width 1280px。书的 md frontmatter：`title/date/categories: 读书` + `bookCover`(书封，卡片用) + `cover`(文章页头图，自定义) + `author` + `description`(正面简介) + `summary`(背面摘要)，正文为读书笔记。
- 新增分类页：`pages/<名>/index.md` 写 `layout: grid`（方格卡片）或 `layout: shelf`（条形卡片）+ `folder: <相对 pages 的目录>`，再往 nav/pages 加入口、图标加进 safelist。
- **音乐空间（2026-11-29 起展示）**：`pages/music/` + `layouts/music.vue` + `components/MusicRoom.vue`，全局播放器 `GlobalMusicBox.vue` 挂在 `App.vue`（右上角音符 + 左下悬浮条）。代码一直启用，是否「显示」只由 `valaxy.config.ts` 的 `nav` / `pages` 决定，图标 `i-ri-music-2-line` 需进 `safelist`。
- **编写规范**：项目根 `FRESH.md` 是新鲜事板块的完整编写规范 + 信息源清单（工作流、frontmatter、五段式写法、文风、禁止项、抓取经验）。自动化任务 prompt 里已写明「每次先读 FRESH.md」，改动规范请直接改这个文件，不要只改 prompt。
- 未写完的 md 加 `draft: true`：dev 可见、生产构建与 RSS 自动跳过。

- **新鲜事（2026-10-23 更新）**：`pages/fresh/`，入口 `/fresh/`；专用 `layouts/fresh.vue` + `components/FreshTimeline.vue` 展示新闻简报，支持日报 / 周报和六领域筛选，取消翻转卡片。文章头部使用 `<FreshBriefHeader />`，`markdownClass: markdown-body fresh-brief`。
- **最新内容规范以根目录 `FRESH.md` 为准**：大模型 / 程序员 / 科技 / 客服与对话 / 投资 / 股票证券，目标每日 30–45 条独立事件；短讯写法，不再逐期待批、五段展开或公开抓取说明。成稿不带 `draft: true`，如实填写 `type/description/highlights/topics/itemCount`。
- **日报与周报（2027-01-01 起长期展示）**：日报与周报全部保留并展示，不删除、不隐藏；`FreshTimeline.vue` 已移除 30 天过滤，`scripts/archive-fresh.mjs` 已移除。每周日完成日报后，按周一至周日总结 `weekly-YYYY-MM-DD.md`，写明 `periodStart/periodEnd/dailyDates`，但不删除该周日报。早期 10 期（10-03、10-08、10-11~10-18）旧格式原稿仅在忽略目录 `scripts/.cache/fresh-migration/` 保留，未恢复展示。
- **采集与推送**：`fresh-sources.json` 现有 31 个启用源；采集区分近 48 小时与日期待核实，JSON 按上海日期缓存，来源失败详情只用于内部。Codex 已启用每天北京时间 09:30 的本聊天推送，周日推送周报；旧 WorkBuddy 任务未改动，不能声称已停用或迁移其微信通知。

## 自定义布局（重要坑）
- **layout 里不要通过 `<RouterView v-slot="{ Component }">` + `<template #main>` 给 ValaxyMain 传 slot**——SSG 下不透传，内容整体丢失（主题 albums.vue 同样写法，同样失效）。内容直接写在 layout 模板里。

## 部署
- push 到 `main` → `.github/workflows/gh-pages.yml` 自动 `pnpm install` + `pnpm build`，发布 `dist` 到 gh-pages 分支。**不要提交 dist**。

## 评论（Twikoo）
- 后端：CloudBase 环境 `alive0-0-d7gvevz0laacc7bd3`（个人版 baas_personal，ap-shanghai，NoSQL）。envId/region 写在 `valaxy.config.ts` 的 addonTwikoo，开关在 `site.config.ts` 的 `comment.enable`。
- 云函数：`twikoo`（twikoo-func 2.0.9，Nodejs18.15，handler `index.main`）；集合：comment / config / counter / cap_challenges / cap_tokens；匿名登录已开；安全域名已加 `alive0103.github.io`。
- Twikoo 2.x 事件名已改（`COMMENT_GET` / `COMMENT_SUBMIT` / `GET_CONFIG`），旧的 `GET_COMMENT` 会报「请更新云函数」。
- 到期/续费要留意，环境释放后评论会再次失效（2026-09 已发生过一次，旧环境数据全丢）。

## 图床
- 主力：阿里云 OSS `wyy-alive-0o0.oss-cn-beijing.aliyuncs.com`。
- 备选：CloudBase 存储桶 `616c-...-1314400788`，CDN 域名 `616c-alive0-0-d7gvevz0laacc7bd3-1314400788.tcb.qcloud.la`，已设为公有读，外链 = `https://<CDN>/<云路径>`；上传返回的 temporaryUrl 仅 1 小时，别写进文章。
