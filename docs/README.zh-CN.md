<div align="center">
  <img src="../web/assets/product-icon.svg" width="88" alt="ReverseTrace Next" />
  <h1>ReverseTrace Next</h1>
  <p><strong>看透每一层，保留每一张原图。</strong></p>
  <p>面向 PCB 照片逆向分析的本地优先工作台。</p>
  <p><a href="../README.md">English</a> · <a href="#快速开始">快速开始</a> · <a href="agent-demo.md">Agent 使用示例</a> · <a href="publishing.md">网页部署</a></p>
</div>

<p align="center"><a href="https://abone16.github.io/PCBReverseTrace/"><img src="images/online-preview.webp" width="100%" alt="在线预览 ReverseTrace Next" /></a></p>

![ReverseTrace Next 交互式 PCB 分层展示](images/hero.webp)

ReverseTrace Next 将电路板照片整理为可编辑的多层工程。无需在通用图片编辑器之间反复切换，即可完成裁剪、对齐、滑动比较、标尺和标注，同时保留所有原始照片。

## 核心功能

- **无损裁剪**：钢笔贝塞尔曲线、矩形及套索选区，随时调整蒙版。
- **多层对齐**：各层独立标记同编号特征点，支持自动对齐、镜像和手动变换。
- **图层比较**：任意两层滑动对比和透明度调节，辅助辨认焊盘和走线。
- **三维层叠**：自由旋转观察，调整间距，高亮过孔的投影位置。
- **标尺与标注**：无单位标定长度、管理尺寸；画笔、橡皮擦、文本跟随当前图层。
- **工程管理**：自动保存、操作历史、撤销重做、独立会话及可移植的 `.rtproject` 文件。

![裁剪、对齐、滑动比较和 3D 工作台功能](images/workflow.webp)

*展示图为实际工作台截图，使用人工合成的演示电路板。图层对齐与过孔投影不代表已验证的电气连通关系。*

## 快速开始

**网页端：** [立即在线体验](https://abone16.github.io/PCBReverseTrace/)。 静态托管后可直接在浏览器打开，无需安装 Python、Node.js 或登录账号。详见 [GitHub Pages 部署指南](publishing.md)。

**本地端：** Windows 安装 Python 3 后双击 **Launch.cmd**，或在项目目录执行：

```powershell
python -B serve.py
```

访问 [http://127.0.0.1:8770/](http://127.0.0.1:8770/)。本地服务器仅监听回环地址，没有文件上传接口。右上角可切换中英文。

## 使用流程

1. 导入同一块 PCB 的照片，建立独立会话。
2. 使用钢笔或选区勾勒 PCB 外轮廓，预览裁剪结果。
3. 各图层独立标记相同编号的对应点，与参考图层至少共有三个非共线点后进行对齐。使用滑动对比检查未参与拟合的其他特征。
4. 调整图层顺序、可见性与透明度，运用滑动比较或 3D 层叠观察。
5. 标定参考长度，测量和标注关键元件，保存工程。

![实际标尺与图层标注功能](images/annotation.webp)

标尺使用数值标定，不强制单位。画笔及文字随所属可见图层合成，并随图层移动、旋转、缩放与镜像。照片的透视畸变可能影响实际测量精度。

## 本地 Agent 自动化（可选）

使用 Python 3.11+，运行 **Setup_Agent.cmd**，创建独立环境、Agent_Workspace 和项目级 MCP 配置。无需改变用户级配置。网页工作台不依赖这些组件。

```powershell
.\ReverseTrace.cmd --workspace .\Agent_Workspace demo --output demo-input
.\ReverseTrace.cmd --workspace .\Agent_Workspace process --reference 0 --output demo-result --images demo-input/reference.png demo-input/rotated.png demo-input/mirrored.png demo-input/blank.png
.\ReverseTrace.cmd --workspace .\Agent_Workspace inspect --output demo-result
```

导入生成的 `review.rtproject` 查看结果。退出码 0 表示未触发复核标记，2 表示已产生结果但需要人工复核，1 表示运行失败。MCP 使用本地 stdio，不提供网络监听接口。更多提示词及命令参见 [Agent 使用示例](agent-demo.md)。自动轮廓与图像对齐不能代替人工或电气验证。

## 快捷键

| 工具 | 快捷键 | 工具 | 快捷键 |
| :--- | :--- | :--- | :--- |
| 移动 | M | 自由变换 | T |
| 钢笔 | P | 矩形选区 | R |
| 套索 | L | 对齐点 | A / N |
| 过孔 | V | 标尺 | U |
| 画笔 | B | 橡皮擦 | E |
| 文字 | X | 撤销 / 重做 | Ctrl+Z / Ctrl+Y |

滚轮缩放、Shift 拖动平移、Enter 确认、Esc 取消。自由变换中 Ctrl+单击设置轴心；方向键移动 1px，Shift+方向键移动 10px。

## 数据与隐私

浏览器通过 IndexedDB 本地保存原图、蒙版、图层、标注及工程设置。更换域名、浏览器或清除站点数据前请导出备份。工程文件包含完整原始照片；分享前请确认其中没有不便公开的内容。

网页单会话最多 64 张照片，单张 32 MiB，原图总计 384 MiB。Agent 有单独的图像限制。项目仓库仅包含源码、文档以及人工合成的演示截图，不应提交真实 PCB 照片和本地工作文件。

## 源码与测试

- `web/`：浏览器界面、几何、绘画、存储与国际化。
- `agent/`：CLI、MCP、本地图像处理与环境配置。
- `tests/`：前端单元、Edge 集成及 Agent 测试。
- `docs/`：中文文档、使用示例、部署说明与演示截图。

完整命令见 [英文 README 的 Development and testing](../README.md#development-and-testing)。

## 许可证

[MIT](../LICENSE) © 2026 ABone

透明绘图层独立于照片，可在所有视图显示公共标注，并单独控制显示和透明度。普通标注随所属照片的顺序、透明度和可见性渲染。
