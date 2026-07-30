# 图片压缩工具

一款基于 Electron 的桌面图片批量压缩工具，所有压缩操作均在本地完成，图片不会上传到任何服务器。

## 功能特性

- 支持 JPG/JPEG、PNG、WebP 三种主流图片格式的批量压缩
- PNG 有损压缩（基于 UPNG.js 颜色量化），可显著减小 PNG 文件体积
- JPG/WebP 通过 Canvas 质量参数压缩
- 支持拖拽文件或文件夹到窗口添加图片
- 支持文件夹递归扫描，自动识别子目录中的图片
- 文件夹模式：压缩后直接替换原文件（Electron 环境）
- 浏览器模式：压缩后打包为 ZIP 下载
- 可调节压缩质量（0.1 - 1.0）
- 可设置最大宽度，自动等比缩放
- 支持批量转换输出格式（JPEG / WebP / PNG / 保持原格式）
- 纯前端压缩，无需后端服务，保护隐私

## 项目结构

```
image-compressor-app/
├── main.js              # Electron 主进程（窗口管理 + 文件系统 IPC）
├── preload.js           # 预加载脚本（安全 IPC 桥接）
├── package.json         # 项目配置 & electron-builder 打包配置
── README.md            # 项目文档
├── renderer/
│   ├── index.html       # 单文件前端应用（HTML + CSS + JS 全部内联）
│   └── icon.png         # 应用图标（圆角矩形风格，1024×1024）
└── dist/                # 打包输出目录
    ├── mac/             # .app 应用包
    └── 图片压缩工具-1.0.0.dmg  # macOS 安装包
```

## 文件说明

### main.js — Electron 主进程

负责窗口管理和文件系统操作，通过 IPC 与渲染进程通信。采用安全策略：`contextIsolation` 开启、`nodeIntegration` 关闭。

核心 IPC 接口：

| 接口 | 说明 |
|------|------|
| `select-folder` | 弹出系统文件夹选择对话框，返回选中路径 |
| `scan-folder` | 递归扫描文件夹，筛选支持的图片格式（jpg/jpeg/png/webp），返回文件列表 |
| `read-file` | 读取图片文件为 base64 编码，供渲染进程解码压缩 |
| `write-file` | 将压缩后的 base64 数据写回原文件路径 |

### preload.js — 预加载脚本

通过 `contextBridge.exposeInMainWorld` 安全地暴露 IPC 接口给渲染进程，避免直接暴露 Node.js 能力：

```javascript
window.electronAPI = {
  selectFolder,    // () => Promise<string | null>
  scanFolder,      // (path) => Promise<FileEntry[]>
  readFile,        // (path) => Promise<{data, size} | null>
  writeFile        // (path, base64) => Promise<boolean>
}
```

### renderer/index.html — 前端应用

单文件包含全部 UI 和逻辑（约 1700 行），结构分为三层：

**CSS 层**：完整的界面样式系统，包含拖拽区域、文件列表卡片、设置面板、进度条、预览弹窗、文件夹结构树等组件。使用 CSS 变量管理主题色。

**HTML 层**：

- 拖拽上传区域（支持文件和文件夹拖入）
- 操作按钮栏（压缩全部、下载 ZIP、清空列表）
- 设置面板（输出格式、压缩质量滑块、最大宽度）
- 文件列表（显示原图/压缩后大小、压缩率、进度条、操作按钮）
- 文件夹结构预览面板（Electron 文件夹替换模式）
- 图片对比预览弹窗（原图 vs 压缩图并排对比）

**JavaScript 层**：

| 模块 | 函数/变量 | 说明 |
|------|-----------|------|
| 状态管理 | `files[]`, `idCounter` | 存储所有待压缩项，含文件对象、URL、压缩状态、进度等 |
| CDN 依赖 | JSZip, pako, UPNG.js | 通过 CDN 加载，ZIP 打包 / DEFLATE 压缩 / PNG 有损压缩 |
| UI 渲染 | `render()` | 驱动文件列表 DOM 更新 |
| 反馈提示 | `showToast()`, `showOverallProgress()` | 轻量提示和批量进度条 |
| 拖拽处理 | `handleFolderDrop()`, `readEntriesRecursiveAsync()` | 文件/文件夹拖拽，递归读取并展示结构预览 |
| 文件夹操作 | `electronSelectAndReplace()`, `executeFolderCompress()` | Electron 下选择文件夹 → 扫描 → 压缩 → 替换原文件 |
| PNG 压缩 | `compressPNG()`, `isUPNGAvailable()` | UPNG.js 颜色量化有损压缩 |
| 通用压缩 | `compressImage()` | 根据格式分发到 PNG 或 Canvas toBlob 压缩 |
| 文件回写 | `writeBackToHandle()` | 通过 FileSystemHandle 或 Electron IPC 写回原文件 |
| 下载功能 | `downloadOne()`, ZIP 批量下载 | 单文件下载 / 全部打包为 ZIP |
| 预览/管理 | `openPreview()`, `removeItem()` | 图片对比预览、单条移除 |

### package.json — 项目配置

```json
{
  "name": "image-compressor",
  "version": "1.0.0",
  "description": "本地图片压缩工具 - 批量压缩并替换原文件",
  "main": "main.js",
  "scripts": {
    "start": "electron .",
    "build": "electron-builder",
    "build:mac": "electron-builder --mac",
    "build:win": "electron-builder --win",
    "build:linux": "electron-builder --linux"
  },
  "build": {
    "appId": "com.image-compressor.app",
    "productName": "图片压缩工具",
    "mac": { "target": "dmg", "icon": "renderer/icon.png" }
  }
}
```

## 压缩原理

### PNG 有损压缩

PNG 本身是无损格式，但通过 UPNG.js 的颜色量化算法，可以将 PNG 的色深从 32 位（RGBA）降低到调色板模式（如 256 色），从而大幅减小文件体积。

流程：Canvas 提取 RGBA 像素数据 → UPNG.js 量化颜色 → 生成新的 PNG 二进制数据。

### JPG/WebP 压缩

利用浏览器 Canvas 的 `toBlob()` API，通过调整 `quality` 参数（0.1-1.0）控制压缩率。质量越低，文件越小，画质损失越大。

### 格式转换

当用户选择与源文件不同的输出格式时，压缩流程会先将图片绘制到 Canvas，再以目标格式的 `toBlob()` 导出，实现格式转换 + 压缩一步完成。

## 开发 & 运行

```bash
# 安装依赖
npm install

# 启动开发模式
npm start

# 打包 Mac 应用（DMG）
npm run build:mac

# 打包 Windows 安装包（NSIS）
npm run build:win

# 打包 Linux 版本
npm run build:linux
```

打包产物输出到 `dist/` 目录。

## 技术栈

- Electron 28 — 桌面应用框架
- UPNG.js — PNG 有损压缩（颜色量化）
- JSZip + pako — 批量 ZIP 打包
- 纯原生 HTML/CSS/JS — 无前端框架依赖，单文件前端

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-07 | 初始版本：JPG/PNG/WebP 批量压缩、文件夹替换、ZIP 下载、格式转换 |
