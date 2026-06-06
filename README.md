# Notebook 📓

一款精美的 Markdown 笔记本应用，支持标签、文件夹组织与 Wiki 链接。

## 特性

- **Markdown 编辑器** — 实时预览，分栏/预览双模式
- **标签系统** — 使用 `#标签` 自动识别，点击过滤
- **文件夹组织** — 在 `notes/` 下建子目录管理笔记
- **Wiki 链接** — `[[笔记标题]]` 快速跳转到其他笔记
- **代码高亮** — 支持 190+ 语言的语法高亮 (highlight.js)
- **自动保存** — 输入暂停 3 秒后自动保存
- **深色主题** — 护眼暗色界面，紫色强调色

## 快速开始

```bash
# 安装依赖
npm install

# 启动服务
npm start

# 开发模式（文件变动自动重启）
npm run dev
```

打开 http://localhost:3456 即可使用。

## 如何使用

### 创建笔记

点击侧边栏 `+` 按钮创建新笔记，或按 `Ctrl+N`。

### 标签

在笔记内容中写入 `#标签名`，标签会自动出现在侧边栏的标签栏中。点击标签可筛选出包含该标签的所有笔记。

你还可以点击工具栏的 `#` 按钮，通过弹窗统一编辑标签。

### 文件夹

在 `notes/` 目录下创建子文件夹来归类笔记：

```
notes/
├── welcome.md
├── guides/
│   ├── getting-started.md
│   └── markdown-reference.md
├── projects/
│   └── notebook-app.md
└── recipes/
    └── pasta.md
```

点击侧边栏的 📁 按钮新建文件夹并添加笔记。侧边栏中可折叠/展开文件夹。

### Wiki 链接

笔记之间使用 `[[笔记标题]]` 语法链接。系统会根据标题自动匹配文件。已存在的笔记链接显示为青色，不存在的显示为淡红色虚线。

### 快捷键

| 按键 | 功能 |
|------|------|
| Ctrl+N | 新建笔记 |
| Ctrl+S | 保存 |
| Esc | 关闭弹窗 / 切回分栏模式 |

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/notes` | 列出所有笔记，支持 `?tag=标签` 过滤 |
| GET | `/api/notes/:id` | 获取单篇笔记内容 |
| POST | `/api/notes/:id` | 创建或更新笔记 |
| DELETE | `/api/notes/:id` | 删除笔记 |

`:id` 支持包含子目录路径，例如 `guides/getting-started`。

## 技术栈

- **后端**: Node.js + Express
- **前端**: 原生 JavaScript (无框架)
- **Markdown 解析**: marked
- **代码高亮**: highlight.js
- **存储**: 文件系统 (Markdown 文件直接存储在 `notes/` 目录)

## 项目结构

```
notebook/
├── server.js          # Express 服务器
├── package.json
├── notes/             # Markdown 文件存储目录
│   ├── welcome.md
│   ├── guides/
│   ├── projects/
│   └── recipes/
└── public/
    ├── index.html     # 主页面
    ├── css/
    │   └── style.css  # 深色主题样式
    └── js/
        └── app.js     # 前端应用逻辑
```
