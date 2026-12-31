# 🎧 ASMR One

asmr.one 客户端，用 [Scripting](https://scripting.fun) + 纯 TypeScript 写成。界面走 Apple Music / Podcasts 的路子，Liquid Glass 打底；iPhone / iPad 和 **macOS 版 Scripting** 都能跑。

## 📦 装

先装 Scripting（iOS 17+），点这条（永久有效，更新也走它）：

**https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fgithub.com%2FMayntya%2Fasmr-one-scripting%2Freleases%2Flatest%2Fdownload%2FASMR-One.scripting%22%5D**

也可以手动下 [ASMR-One.scripting](https://github.com/Mayntya/asmr-one-scripting/releases/latest/download/ASMR-One.scripting) 用 Scripting 打开。启动时自动比对版本，有新版在浏览页顶挂一条提示，点「更新」走同一个导入流程。

第一次打开是空的 —— 去「我的」登录自己的账号。密码不经手，token 只存本机，退出登录就删。

## ✨ 功能

- **播放 / 详情**：后台 / 锁屏 / 控制中心 / 线控、断点续播、`.lrc` / `.srt` / `.vtt` / `.ass` 字幕（含下一轨预取）、封面取色动态背景、±15 秒、逐轨跳转、0.75×–2× 倍速、列表 / 单曲 / 随机 / 播完即停、省流音质；详情页智能默认音频版本（优先中文/日语与轻量格式）+ 一键版本切换胶囊 + 统一路径栏全目录浏览与图片/文本特典预览
- **桌面小组件**：iOS 主屏交互式小组件，全幅封面海报 + 底栏上一首 / 播放暂停 / 下一首控件，小 / 中 / 大号三尺寸，主题色跟随，点封面直接回到 App
- **睡眠定时**：15 / 30 / 45 / 60 / 90 分钟，或「本轨播完就停」；最后 15 秒渐弱
- **离线下载**：选轨下载，3 并发队列、杀进程可续、按作品归类；飞行模式也能播
- **找作品**：首页「精选 / 分类 / 全部」三频道布局，本地缓存秒开 + 四网关竞速容灾与设置页测速切换；近期热门、主题特集、新作速递、J-ASMR Wiki 专题、CV / 社团 / 标签分类，标题 / 社团 / CV / `$tag:耳かき$` 搜索
- **资料库**：收藏、最近播放、离线内容；每条按名字配色
- **口味**：听觉画像名片、可交互 24 小时节律与清晨/白天/傍晚/深夜四时段分布、Top 3 单曲循环与作品时长封面榜单、DonutChart 口味占比环图（标签 / 声优 / 社团分段切换），以及右上角一键生成「暗夜 / 清透」收听报告分享长图
- **外观**：跟随系统 / 浅色 / 深色，11 套预设色调或 0–360° 色相滑杆
- **分享**：作品页与收听报告一键出图（Mac 存到「下载」文件夹）
- **更新**：启动静默检查（6 小时内不重复），也可在「我的 → 检查更新」手动来一次

## ☁️ WebDAV 同步

「我的 → 同步 → WebDAV 同步」填地址、账号密码（坚果云之类要应用专用密码），「测试连接」→「立即同步」，也可开「打开时自动同步」。

- 同步：收藏、关注的标签 / CV / 社团、最近播放、收听统计、续播位置，以及明暗模式、色调、倍速、循环、音质、侧栏状态、最近主题
- 多端按「谁的时间新听谁的」合并；删掉的条目留 90 天墓碑；收听时长取较大值
- 远端只有 `asmr-one/sync.json`；密码只存本机

## 🖥 macOS

不是把 iPhone 界面放大，而是另走一条桌面布局：

- **侧栏导航**：自绘侧栏（图标 + 文字，hover 有底），左下角可收起成 68pt 图标轨，状态会记住
- **字号放大**：根视图 `dynamicTypeSize="xxLarge"`，模态页 / 侧栏 / 主题卡一起放大
- **布局**：列表多列网格；专题一排横滑、一次 5 组，右侧露下一张的边
- **窗口**：默认 1180 × 820；红叉 / ⌘W 只最小化，继续放歌
- **快捷键**（播放页）：空格 播放/暂停，⌘← / ⌘→ 切轨，⌥⌘← / ⌥⌘→ ±15 秒
- **菜单栏播放控件**：`mac_menu_bar_status.tsx`，在「工具 → 脚本集成 → 菜单栏脚本」里加一次。状态栏 ⏮ ⏯ ⏭ + 曲名（没在播只留图标），点开面板有封面、可拖进度条和整张专辑的播放清单；槽位参数可选 `{"width":380,"height":520,"title":false}`

## 🔧 代码

`index.tsx` 入口；`lib/` 放接口与缓存（含 `homecache.ts`、`tracktree.ts`）、播放、离线、收藏、WebDAV、统计、主题、字幕、更新、小组件桥接和 Mac 桥接；`ui/` 页面一个文件一屏（含 `GatewayPage.tsx`、`FilePreviewSheet.tsx`、`StatsShareSheet.tsx`）；`widget.tsx` + `app_intents.tsx` 是 iOS 桌面交互小组件与播放控制 Intent，`mac_menu_bar_status.tsx` 是 Mac 菜单栏脚本。数据在本机 `Documents/asmr-library.json` 和 App Group 的 `asmr-offline/`。

## ⚠️ 免责

只是个客户端，不托管也不分发音频，版权在源站和各社团；别批量抓取、别撞限流，并确认你那边允许访问这类内容。

MIT。

感谢世界第一可爱的蓝色大肥鱼 🐳
