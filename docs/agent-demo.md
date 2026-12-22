# 给 Agent 的 ReverseTrace Next 演示提示词

在本机 Codex 中打开并信任 `ReverseTrace_Next` 项目。新会话会读取项目级 MCP 配置。也可以在支持 MCP Prompts 的客户端选择 `pcb_demo` 或 `pcb_batch`。可传 `locale=en` 获取英文，默认是简体中文。

## 零素材演示（可直接复制）

> 使用本项目的 pcb_reversetrace MCP，不要上传图片，不要推送 Git。
> 1. 调用 pcb_demo_inputs，在 Agent_Workspace 内新建一个演示输入目录。
> 2. 把返回的 images 和 negative_image 都交给 pcb_process，reference 设为 0，用一个尚不存在的结果目录。
> 3. 调用 pcb_inspect。逐层汇报裁图状态、是否对齐、是否镜像，以及哪些需要复核。区分「自动匹配点验证误差」与「独立实测误差」。空白反例应该被拒绝，不允许把默认摆位说成配准。
> 4. 给我 review.rtproject 和 report.json 在本机的位置。不要修改任何现有会话、照片或文件。遇到低置信层保留待复核，别强行自动通过。

## 处理我的板（替换尖括号里的路径）

> 在 Agent_Workspace 中按这个顺序处理：<第一张相对路径>、<第二张相对路径>、<第三张相对路径>。第一张是参考。用 pcb_process 新建一个结果目录，自动裁剪并对齐，输出可编辑的 review.rtproject。用 pcb_inspect 复核报告，告诉我哪些层仍需手工点选；不要自动交换层序、覆盖原图、上传素材或同步 Git。如果报告给出镜像变换，请单独标出。
>
> 如果我提供的是已有工程，使用 base_project，不传 images；保留已有闭合轮廓、对齐和过孔。缺少可靠对应点时先报告，不把推测当精确定位。
>
> MCP 不可用时，在项目根目录用 ReverseTrace.cmd 做同一批处理。CLI 返回 2 表示工程已产出但仍需复核，不等于崩溃。

## PowerShell 可执行演示

```powershell
.\ReverseTrace.cmd --workspace .\Agent_Workspace demo --output demo-input
.\ReverseTrace.cmd --workspace .\Agent_Workspace process --output demo-result --reference 0 --images demo-input/reference.png demo-input/rotated.png demo-input/mirrored.png demo-input/blank.png
.\ReverseTrace.cmd --workspace .\Agent_Workspace inspect --output demo-result
```

重复跑时改用新目录。打开工作台，点「导入工程」，选择 Agent_Workspace 下结果目录里的 review.rtproject；这是独立副本，不影响已有会话。

### 本地控制点文件格式

如自动配准不足，CLI 用 `--landmarks points.json`，MCP 的 `landmarks` 也接受这个相对文件名。对象键是待配准层的零基序号。坐标是原图像素；配准点应分散全板。以下是格式示例，不是任何实物板的标定值：

```json
{"1":{"source":[[20,20],[180,30],[30,100]],"reference":[[24,26],[184,36],[34,106]],"check_source":[[75,51],[146,80],[102,111]],"check_reference":[[79,57],[150,86],[106,117]]}}
```

只给拟合点时会提供预摆位，并继续标为待复核；独立检查点不能与拟合点重合。


---

## English: Ready-to-copy Agent prompts

Open and trust **ReverseTrace_Next** in local Codex and start a new session. MCP clients with prompt support can request **pcb_demo** or **pcb_batch** with **locale=en**. Omit locale for Simplified Chinese. Use the same PowerShell commands and control-point schema shown above.

### Synthetic demo

> Use the project's pcb_reversetrace MCP. Do not upload any images or push to Git.
>
> 1. Call pcb_demo_inputs with a new input directory in Agent_Workspace.
> 2. Pass the returned images and negative_image to pcb_process. Set reference to 0 and choose a new output directory.
> 3. Call pcb_inspect. For each layer, report crop and alignment status, whether it was mirrored, and what needs manual review. Distinguish an algorithmic holdout score from an independent physical measurement. The blank control should be rejected; never report a default placement as a valid alignment.
> 4. Give me the local paths to review.rtproject and report.json. Do not overwrite existing sessions, photos, or output files. Leave low-confidence layers flagged for review.

### Process my board

> Process these workspace-relative paths in order: <first photo>, <second photo>, <third photo>. Use the first photo as the reference. Run pcb_process and save the editable review.rtproject in a new output directory. Inspect the report using pcb_inspect. List which layers need manual control points and flag mirror transforms separately. Don't reorder layers, overwrite originals, upload files, or push to Git.
>
> If I provide an existing project, pass it as base_project instead of passing images. Keep the closed outlines, confirmed alignments, and vias. Flag missing evidence rather than guessing.
>
> If MCP isn't available, run the same batch via ReverseTrace.cmd. CLI exit code 2 means the run produced output that still needs review.

If the workbench is in English, choose **Import project** and select review.rtproject to open its independent session. Supply well-distributed points in original-image pixels if automatic alignment isn't adequate. The independent check points must not overlap the points used for fitting.
