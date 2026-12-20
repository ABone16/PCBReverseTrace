# PCB ReverseTrace Next

简体中文 · [English](README.en.md)

一个面向多块 PCB 的本地照片逆向工作台。没有预装参考板、固定画布尺寸、样例孔位、私有图片或旧项目 Git 历史。

## 启动
Windows 双击 `Launch.cmd`（需要 Python 3）。默认打开 `http://127.0.0.1:8770/`。服务只监听本机，只允许读取应用源码，无上传接口。不需要安装 Node 包；Node 仅用于测试。不要直接双击 `index.html`；浏览器数据库按地址隔离，请固定使用同一个端口和浏览器配置。

在语言菜单选择「中文」或「English」。浏览器会保存选择，切换界面语言不会改动会话或图片名称。

顶栏最左可收起会话侧栏，拖动画布右边的分隔条可调整会话设置和图层面板宽度，向右拖到底收起，向左拉可展开，浏览器会分别记住两侧状态。通过眼睛图标切换图层可见性。右上角 GitHub 图标在新标签页打开源码仓库。

## 工作流
1. **新建会话**：一块板建议单独一个会话。会话侧栏按最近使用排序。添加 JPG / PNG / WebP 等照片，再给会话命名。
2. **钢笔裁图**：单击设置尖角；按下拖动设置贝塞尔手柄；回点首锚点或按 Enter 完成。预览遮罩后点「显示锚点」可继续拖动锚点和两端手柄。Alt 单击删除锚点，Shift 拖动画布平移，滚轮放大，支持撤销/重做。裁图 PNG 保留源图像素尺寸，路径外透明；原图字节不变。裁图页按层序显示其他可见图层，当前可见图层置顶；显隐与透明度即时生效，但不影响单层 PNG 的导出。
3. **对齐**：选择参考图及另一图层，依次点击左、右图同一通孔或特征。两组点只做旋转/缩放/平移，建议至少四组分布全板的点拟合仿射；五组以上可抵御离群点。对齐可含镜像。界面误差是控制点拟合误差，不是独立精度测量；用卷帘检查未参与拟合的特征。严重透视或相机畸变应先校正。
4. **检查**：图层列表可拖动排序，支持叠图、任意两图卷帘、3D 叠层。叠图和卷帘可挪动非参考层、连续标注过孔；3D 仅用于检查和多选高亮。3D 可自由绕到顶面、底面和侧面，拖动旋转不改变放大倍率，滚轮单独缩放。虚线是同一坐标的视觉投影，不是电气连通性验证。
5. **恢复**：侧栏恢复不同板；每个会话自动保存原图、钢笔路径、对齐、层序、显示参数、标注和操作记录。“保存”可立即提交。保存位置是这个浏览器配置的 IndexedDB，清理站点数据会清除本机记录。跨浏览器或换电脑用“导出工程”，再“导入工程”；导入另建副本。工程文件**包含完整原图，不是裁过的分享图**。单次会话撤销栈不写入归档。

## 边界
最多 64 张图、每张 32 MiB、每会话原图合计 384 MiB；超大图受浏览器内存限制。会话是本地的，不上传、不跨设备同步。原项目保留，旧状态不会自动迁入。照片模式和裁图工具独立于板型；不能保证反光、手遮挡、强透视都能全自动识别。

## 底层
- `geometry.js`：原图像素坐标、钢笔曲线、坐标映射和配准。
- `storage.js`：版本化归档和事务型本地会话存储。归档使用 `RTPROJ1\0`、4 字节小端索引长度、UTF-8 JSON 索引和原图字节，不依赖外部图片路径。
- `app.js`：编辑器、视图与交互层。 `serve.py`：本机静态入口。
- 测试：`node --test geometry.test.cjs storage.test.cjs foreground.test.cjs`。Windows + Edge 集成测试：`node browser.test.cjs`（仅使用临时的合成板图）。公开或共享源码前，检查 Git 文件清单并确认不含 PCB 和会话归档。

## Agent 自动化（CLI / MCP）

1. Windows 运行一次 Setup_Agent.cmd（Python 3.11+）。它准备本项目的 .agent_venv、Agent_Workspace 和 .codex/config.toml，不改用户级配置。已有不同的项目配置时生成单独合并片段，不覆盖。
2. 在本机 Codex 打开 ReverseTrace_Next 并新建会话；项目级配置需要你信任该项目。MCP 只走 stdio，不监听网络，也不配置远程服务。换电脑或移动目录后重跑设置脚本，按提示更新本地绝对路径。
3. 如需通过本机 Agent 自动裁剪，使用 [AGENT_DEMO.md](AGENT_DEMO.md) 的中英文提示词。支持 MCP Prompts 的客户端还可选择 pcb_demo / pcb_batch，用 `locale=en` 取英文提示词；默认简体中文。工具名称、参数和报告字段不随语言改变。可用工具：pcb_demo_inputs、pcb_process、pcb_inspect。
4. 只把指定板图副本放入 Agent_Workspace。MCP 只收该目录内的相对路径，创建新输出目录，返回文件名和诊断，不返回图像字节。原图不会被覆盖，也无在线识别请求。不要把包含原图的工作区或 .rtproject 放进 Git。
5. 处理结果导入工作台的「导入工程」，会新建会话。已有项目可从完整 .rtproject 作为输入，保留其手工闭合路径、已登记的对齐、原参考系和过孔，不会写回原工程。

CLI 示例（在项目根目录运行）：

    .\ReverseTrace.cmd --workspace .\Agent_Workspace demo --output demo-input
    .\ReverseTrace.cmd --workspace .\Agent_Workspace process --images demo-input/reference.png demo-input/rotated.png demo-input/mirrored.png demo-input/blank.png --reference 0 --output demo-result
    .\ReverseTrace.cmd --workspace .\Agent_Workspace inspect --output demo-result

CLI 退出码：0 为本轮无待复核，2 为生成了成果但有待复核，1 为执行错误。错误后用新结果目录重跑；完整运行以 report.json 存在为准。输出：可编辑 review.rtproject、诊断 report.json、通过裁图的透明 PNG、同时通过配准的参考坐标系 PNG。

自动裁图只支持可判定的外轮廓；配准是镜像候选 + 特征匹配仿射，不是强透视矫正。自动 withheld 指的是拟合时未用的算法匹配点，不等于人工独立测量，也不证明两张图确实属于同一块板。请用卷帘复核实际板边、孔位和关键焊盘。自动化读取 JPEG、PNG、WebP、BMP 和 Pillow 支持的静态 GIF / AVIF；拒绝动画，以及超过 8192 单边 / 3200 万像素的图像；兼有全批输出像素上限。报告将不明确的层标记为 review，不把默认摆位当作配准。

验证：.agent_venv\Scripts\python.exe -B -m unittest agent_vision_test agent_cli_test agent_mcp_test -v。Agent_Workspace、依赖与本机 MCP 配置均不入库。

本地协议默认使用已安装的官方 SDK，或使用项目内经过握手测试的最小 stdio 实现；不需要为 MCP 额外下载网络服务。需要 SDK 时可运行 `python -B setup_agent.py --with-mcp-sdk`。

## 手工编辑快捷键

- 工具栏：移动图层 **V**（左键拖图层）、钢笔 **P**、矩形选框 **M**、套索 **L**。选区松手自动闭合；**Enter** 把选区转成可导出的非破坏性蒙版，**Esc** 清除选区。钢笔点首个锚点或按 **Enter** 闭合。
- **T** 自由变换：拖动框内移动、拖四边或四角的手柄等比缩放、拖四边或角点外侧旋转；**Ctrl＋左键**可指定旋转和缩放的共同基点。方向键微调 1 像素，**Shift＋方向键**移动 10 像素。**Enter** 确认、**Esc** 取消。也可点左侧自由变换图标。
- **Ctrl+Z / Ctrl+Y** 撤销 / 重做。右上角历史窗按操作显示图标，可移动、收起或点击历史状态；编辑撤销栈只保留在当前打开的会话里。图层仍可拖动排序。

框选或套索完成、钢笔路径闭合、确认自由变换后，会自动切回移动工具。选区仍可按 Enter 转蒙版。

切换窗口、图层或视图时，当前页面会保留未确认的自由变换预览。回来可继续编辑，只有确认才应用变换。
