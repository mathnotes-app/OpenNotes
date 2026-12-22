# OpenNotes

[English](README.md) | 简体中文

永久免费、开源的 iPad 与 iPhone 手写笔记与 PDF 批注应用。

[App Store 下载](https://apps.apple.com/app/id6771224004) · [底层绘图引擎](https://github.com/mathnotes-app/mobile-ink) · [反馈问题](https://github.com/mathnotes-app/OpenNotes/issues)

支持 Apple Pencil 流畅书写、PDF 批注以及文件夹整理，无需注册账户、无订阅、无内购、无广告、无数据追踪。应用本体与底层原生绘图引擎均基于 Apache-2.0 协议开源。

<p>
  <img src="docs/assets/handwritten-notes.png" alt="OpenNotes 在 iPad 上的手写生物笔记" width="360" />
  <img src="docs/assets/pdf-annotation.png" alt="导入的 PDF 与手写批注和高亮" width="360" />
</p>

<p>
  <a href="https://github.com/mathnotes-app/OpenNotes/actions/workflows/ci.yml"><img src="https://github.com/mathnotes-app/OpenNotes/actions/workflows/ci.yml/badge.svg" alt="CI 状态" /></a>
  <a href="https://github.com/mathnotes-app/OpenNotes/blob/main/LICENSE"><img src="https://img.shields.io/github/license/mathnotes-app/OpenNotes" alt="开源协议" /></a>
  <a href="https://github.com/mathnotes-app/mobile-ink"><img src="https://img.shields.io/badge/powered%20by-Mobile%20Ink-0a7cff" alt="基于 Mobile Ink 构建" /></a>
</p>

iPad 与 iPhone 版现已上架 App Store。本仓库同时包含可自行从源码构建的 Android 工程。

## 核心特性

- 由 Mobile Ink 驱动的原生笔迹引擎，对 Apple Pencil 与触控书写均高度友好。
- 支持空白、横线、网格、坐标纸、点阵纸及 PDF 底图笔记本。
- 本地文件夹与笔记库管理，带本地缩略图预览。
- 支持从文件选择器或系统“共享/打开方式”导入多页 PDF 笔记本；可一次选择多个 PDF，或导入包含 PDF 的 `.zip` 并保留其文件夹结构。
- 以 PDF 形式迁移 GoodNotes 或 Notability 笔记：在原应用中导出为 PDF（单条笔记，或将整个资料库导出为 `.zip`），再在 OpenNotes 中用 **+** 导入。手写内容会成为页面背景，可见、可打印，并可在其上书写，但无法擦除或改色。OpenNotes 不能直接打开 `.goodnotes` 或 Notability `.note` 文件。
- 支持在手写页面上方插入图片与文本对象。
- 支持高清矢量 PDF 导出，方便分享到其他应用。
- 自动保存 PDF：在你选择的文件夹中（iOS 的“文件”，或 Android 上任意文档提供方）始终保留每条笔记的最新 PDF，文件夹结构与资料库一致。
- 将所有笔记导出为一个 `.zip`：每条笔记都包含 PDF 和无损 `.opennotes` 副本，可在任意设备上通过 **从导出恢复** 还原。相关格式已[公开说明](docs/opennotes-format.md)。
- 全文搜索所有笔记：手写内容、PDF 文字与文本框均在设备端识别。支持笔记内查找，以及将套索选区复制为图片或文本。
- 支持 iOS 上可选的 iCloud Drive 笔记本同步，可直接在系统“文件”应用中访问。
- 本地优先存储，无需账户系统，无任何统计分析 SDK。

## 正在开发绘图或笔记应用？

OpenNotes 是基于 [`@mathnotes/mobile-ink`](https://github.com/mathnotes-app/mobile-ink) 构建的完整生产级应用。`@mathnotes/mobile-ink` 是从 MathNotes 中抽离开源的 React Native 原生手写引擎，提供原生绘图、套索选择、缩放、惯性滚动与连续笔记本画布；OpenNotes 在此基础上补充了笔记库、文件夹、本地文档存储以及导入导出流程。

你可以直接参考本仓库了解完整集成方式，或前往引擎的 [快速开始](https://github.com/mathnotes-app/mobile-ink/blob/main/README.zh-CN.md) 为自己的应用接入原生手写能力。

## 本地开发

本仓库是一个包含 iOS 与 Android 原生工程的 Expo dev-client 项目。由于 Mobile Ink 包含原生 C++/Metal/Kotlin 代码，不支持在 Expo Go 中运行。

```sh
npm ci --legacy-peer-deps
npm run typecheck
```

在模拟器或真机上运行：

```sh
npx expo run:ios
npx expo run:android
```

在 iOS 真机上运行：

```sh
npx expo run:ios --device
```

## 仓库结构

- `app/` - 基于 Expo Router 的笔记库、文件夹与编辑器页面。
- `src/components/` - 可复用的笔记库与编辑器 UI 组件。
- `src/services/` - 本地笔记、文件夹、PDF、图片与导出存储服务。
- `ios/` 与 `android/` - dev-client 应用所需的原生工程目录。

## 隐私说明

OpenNotes 将笔记、导入的 PDF、图片与缩略图直接存储在你的设备本地，不要求创建应用账户，也不包含任何统计分析 SDK 或追踪代码。

搜索功能完全在设备端读取手写内容、PDF 文字与文本框：iOS 上使用 Apple 的 Vision 与 PDFKit，Android 上使用随应用内置的开源模型（基于 ONNX Runtime 的 PaddleOCR PP-OCRv5）以及 PdfBox-Android。任何内容都不会通过网络发送。搜索索引与笔记存放在一起，随笔记一同删除，并且不包含在设备备份与 iCloud 备份中；恢复后应用会重新建立索引。

在 iOS 上，当设备可用时默认开启 iCloud 备份（可在应用内关闭），用于在你的个人 iCloud 账户中保存恢复数据。

如需在多台设备间同步指定笔记本，请在笔记本菜单中使用 **添加到 iCloud 云盘**，同步文件位于 **文件 → iCloud 云盘 → OpenNotes**。登录同一 Apple 账户的设备可直接在“文件”中打开该文件，或在 OpenNotes 中开启 **iCloud 云盘** 以在笔记库中查看。打开笔记本编辑期间数据保持本地，返回笔记库时自动同步；如出现并发编辑，会保存为独立的冲突副本。文件夹结构仅保存在各设备本地；删除本地副本不会删除 iCloud 中的文件，如需彻底移除请在“文件”应用中删除。

**自动保存 PDF**（设置 → 文件与导出）只会使用你在系统文件夹选择器中授予的权限，将 PDF 写入你选择的文件夹。OpenNotes 只会修改或删除由它写入且之后未被他人更改的 PDF；你在该文件夹中添加或编辑的文件都会保留。如需在其他设备上阅读这些 PDF，请选择 iCloud 云盘中的一个文件夹。这些 PDF 是供阅读的副本，不会被重新导入。

OpenNotes 不提供 **我的 iPhone → OpenNotes** 文件夹。iOS 只能在此处公开应用的整个 Documents 目录，其中包含内部资料库数据库和笔记内容；在“文件”中编辑它们可能损坏笔记。如需在设备上保存 PDF，请在“自动保存 PDF”中选择 **我的 iPhone** 下的任意文件夹（例如新建的“OpenNotes PDFs”文件夹）。

**导出所有笔记** 会在你的设备上生成 `.zip` 并打开共享面板；除非你选择目标位置，否则不会上传任何内容。导入的文件在解压前会作为不受信任的输入进行检查。

通过其他应用或操作系统服务进行的导出、分享、备份或导入行为受对应服务自身的规则约束。

公开法律与支持页面：

- [隐私政策](https://mathnotes-app.github.io/OpenNotes/privacy/)
- [使用条款](https://mathnotes-app.github.io/OpenNotes/terms/)
- [支持页面](https://mathnotes-app.github.io/OpenNotes/support/)

## 参与贡献

欢迎提交 Bug 报告、功能建议与聚焦的 Pull Request，请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。无论是复现真机问题、完善多语言翻译、补充构建文档还是修复 Issue，都非常宝贵。提交 Bug 时请尽量附上设备型号、系统版本和复现步骤，并注意不要在公开 Issue 中上传私人笔记或敏感文档。

如果是底层笔迹引擎或通用画布相关问题，请前往引擎仓库 [`mathnotes-app/mobile-ink`](https://github.com/mathnotes-app/mobile-ink)。

也可以在 X 上联系作者 Mark：[@markpm39](https://x.com/markpm39)。

## 安全问题

如发现安全漏洞，请按 [SECURITY.md](SECURITY.md) 中的说明私下反馈。

## 开源协议

Apache-2.0. Copyright BuilderPro LLC.

Android 应用为设备端搜索内置了以下第三方组件，详见 [NOTICE](NOTICE)：

- PaddleOCR PP-OCRv5 移动端检测与识别模型（Apache-2.0，PaddlePaddle Authors），构建时由 `android/app/ocr/ocr-models.gradle` 从固定且经过校验和验证的版本下载。
- ONNX Runtime for Android（MIT，Microsoft Corporation）。其使用情况遥测已从应用中移除：清单删除了它的启动 provider 与网络状态权限，识别时关闭遥测，若二者重新出现，发布检查将失败。
- PdfBox-Android（Apache-2.0），Apache PDFBox 的移植版本。
