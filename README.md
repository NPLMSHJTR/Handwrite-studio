# HandWrite Studio — 智能手写字体创作平台

HandWrite Studio 是一款轻量、现代的 Web 手写字体创作与排版工具，集内置多风格手写字库、个人笔迹临摹与扫描件分析、智能手写排版、纸张模板与背景编辑、多格式图像/PDF 与可安装字体文件导出以及本地多标签页协作于一体，并完整支持桌面端与移动端触控适配及浅/深色主题切换。

## 核心功能

- **手写编辑器**：三栏式工作台，实时输入文本转换为自然手写字迹，支持字号、字间距、行距、倾斜角、笔迹粗细、墨水颜色、浓度与自然随机度微调，内置可拖拽附加文本块、自由手绘批注笔、撤销/重做（`Ctrl/Cmd+Z`）、缩放与自动分页。
- **内置字体库**：提供日常随笔、钢笔字、圆润可爱、潦草速记、学生笔记、书信风格等多种中英文手写风格，支持实时试写预览、分类筛选、关键词搜索、收藏与默认笔迹参数调整。
- **个性化字体训练中心**：
  - 支持鼠标、触控板与手写笔在米字格内逐字临摹录入（中文核心字、英文字母、数字与常用符号）。
  - 在浏览器本地对上传的手写扫描件进行二值化、连通域字形分割、倾斜投影角与笔迹粗细估算。
  - 提供字库完整性检测报告与异步训练进度反馈。
- **纸张模板与背景编辑**：内置白纸、横线纸、方格纸、螺旋笔记本、康奈尔笔记、典雅信笺、复古棉纸、中文稿纸模板；支持自定义上传背景图片并调整透明度、缩放、偏移与裁切模式。
- **多格式导出中心**：
  - 文档与图像：支持 1x / 2x / 3x 分辨率的 **PNG**、**JPG**、矢量 **SVG** 以及多页 **PDF** 导出（PNG / SVG 支持透明背景）。
  - 字体文件：基于 `opentype.js` 在浏览器端直接生成标准 **TTF**、**OTF** 与 zlib 压缩的 **WOFF** 网页字体，同时提供 `@font-face` CSS 引入配置与 Word / WPS 安装指引。
- **协作空间与版本历史**：支持项目列表管理、成员邀请与权限角色配置、评论与回复、并发修改冲突对比与合并、版本快照保存与回滚，以及同浏览器多标签页实时联动（基于 `BroadcastChannel`）。
- **个人设置与隐私保护**：支持浅色 / 深色 / 跟随系统主题、默认纸张规格、减弱动效、离线编辑模式、本地 JSON 工作区备份与重置。

## 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8
- **样式体系**：Tailwind CSS v4
- **核心引擎**：HTML5 Canvas 高清排版渲染、`opentype.js` 字体构建、`pako` WOFF 1.0 压缩、`jspdf` PDF 生成
- **图标库**：`lucide-react`

## 在线直接使用（GitHub Pages）

仓库已内置 GitHub Pages 自动构建与发布工作流（`.github/workflows/pages.yml`），在 GitHub 仓库的 **Settings → Pages → Source** 中选择 **GitHub Actions** 后，即可直接通过浏览器在线访问：

- https://nplmshjtr.github.io/Handwrite-studio/

## 本地开发

```bash
# 安装依赖
npm install

# 启动开发服务器（默认端口 3000）
npm run dev

# 类型检查
npm run lint

# 运行核心引擎单元测试
npm test

# 构建生产版本
npm run build
```

## 当前说明

- 所有项目、自定义字形、评论、版本快照与偏好设置默认保存在浏览器 `localStorage` 中，并支持同浏览器多标签页同步；个人笔迹扫描件均在本地处理，不向外部服务器上传。
- 如需接入真实远程账号登录与跨设备云端数据库，可在此仓库基础上接入 Firebase、Supabase 或自建后端服务。
- 浏览器端导出网页字体时直接生成标准 WOFF 并附带 `@font-face` CSS 模板；如需原生 Brotli 压缩的 WOFF2，可使用本地字体工具进一步转换。

## 自动发布与镜像部署

仓库已内置 GitHub Actions 工作流：

- **CI 检查**（`.github/workflows/ci.yml`）：推送或发起 PR 时自动执行类型检查、单元测试与构建。
- **Releases 发布**（`.github/workflows/release.yml`）：推送 `v*` 标签（或在 Actions 中手动运行 **Release**）后，会自动构建并上传 `handwrite-studio-dist.zip` 到 GitHub Releases。
- **Packages 容器镜像**（`.github/workflows/publish-package.yml`）：发布 Release 后（或手动运行 **Publish Package (GHCR)**），会自动构建 Docker 镜像并推送至 GitHub Packages (`ghcr.io`)。

## License

MIT
