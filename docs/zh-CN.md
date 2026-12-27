# AfterDeploy 中文指南

用户打开编辑器，写了一封信。你上线新版本。用户第一次点「预览」时，旧页面才去加载已经被清理的脚本。服务器可能返回状态码 200，内容却是一整页 HTML。应用自动刷新后，草稿就丢了。

AfterDeploy 把这个过程变成一个本地浏览器测试。它会同时检查用户输入是否保留、第一次操作是否成功。

## 跑一遍演示

使用 Node.js 22.12 以上版本，推荐 Node.js 24。直接从 GitHub 运行，项目没有发布到 npm。

```sh
git clone https://github.com/hungryexplorer/AfterDeploy.git
cd AfterDeploy
npm ci
npx playwright install chromium
npm run demo
```

如果机器已安装 Chrome 或 Edge，可以跳过下载 Chromium。打开终端输出的本地 HTML 链接。每次执行都会在 `afterdeploy-report/` 下生成独立目录。报告支持切换三种策略、放大截图、展开每次运行的请求记录。

向同事说明结果时，可以复制 [summary.md 示例](sample-summary.md) 这样的短表。工具会写入检查名称和响应类型统计，省略应用报错、截图和请求路径。检查名称请使用通用描述。工具不会自动发布评论。

| 旧脚本请求发生时的服务器行为 | 演示结果 |
| --- | --- |
| `html` 返回新版 HTML，状态码为 200 | 页面刷新，草稿丢失，预览失败 |
| `404` 返回找不到文件 | 页面刷新，草稿丢失，预览失败 |
| `retain` 新文件优先，缺失时读取旧文件 | 保留草稿，第一次点击就能预览 |

演示命令会核对整张表，复现预期结果后正常退出。真实测试命令在发现回归时会以非零状态退出。

## 接入项目

1. 分别构建旧版和候选版。两个静态目录默认使用根目录中的 `index.html`。如果它们都使用其他入口文件，例如 `plan.html`，在命令末尾加上 `--entry plan.html`。
2. 参考 [演示脚本](../demo/flow.mjs) 写一个 `journey.mjs`。先在页面做准备，等待一次 `deploy.switchToNextVersion()`，然后触发此前没有加载过的操作。切换时保持同一标签页、同一地址。
3. 依次等待每个 `check`，名字唯一，回调返回布尔值。需要等待的页面结果放到检查内部。先验证操作完成，再验证输入保留。检查回调抛错算检查失败，检查外的流程错误算无法验证。
4. 按部署环境选择策略。若要演练回滚，交换两个目录。

```sh
node bin/afterdeploy.mjs test --from ./dist-A --to ./dist-B --flow ./journey.mjs --mode html
```

已经有两个构建、测试脚本和 Chrome 或 Edge 时，可以在自己的应用目录直接运行下面的命令。npm 会从 GitHub 获取[已验证的提交](https://github.com/hungryexplorer/AfterDeploy/commit/75fa2af8fcd383cf00ffccdd28e67ca1a87bd4fe)，并在执行缓存里安装依赖，无需克隆仓库。我们在复测中发现，同一个分支地址可能复用旧版工具。下方使用固定的提交地址，升级时请替换其中的提交号。

```sh
npm exec --yes --ignore-scripts --package=https://github.com/hungryexplorer/AfterDeploy/archive/75fa2af8fcd383cf00ffccdd28e67ca1a87bd4fe.tar.gz -- afterdeploy test --from ./dist-A --to ./dist-B --flow ./journey.mjs --mode html
```

工具分别运行 A → A、B → B、A → B。两组对照都成功，且观测到只存在于旧版的 JS 或 CSS 加载请求，才具备判断条件。一次通过只对该路径和策略有效。

| 退出码 | 解释 |
| --- | --- |
| 0 | 所有策略都通过 |
| 1 | 至少一种策略出现了跨版本业务回归 |
| 2 | 证据不足、对照失败、流程不完整或配置错误 |

`--mode all` 用来比较策略。CI 可以只检查生产环境实际采用的策略。`--out` 指定一个尚不存在的目录。默认每个标签页的流程时限是 30 秒。

## 用真实项目试跑

[三组固定版本的浏览器测试](../examples/pilots/README.md)分别覆盖 CertOps 的已缓存题库、Seed 的未提交输入，以及 Nautavo 在多次发布和回滚后的打印功能。它们都在本地运行。可以直接复制单个流程，也可以按文档从固定提交重新构建。复现脚本会核对预期失败和保留资源后的成功结果。给自己的项目接入 CI 时，请使用上面的 CLI，根据实际结果判定是否拦截发布。

## 验证范围

首版专注静态应用首次加载延迟模块的场景。拦截外部请求，禁用 Service Worker 和浏览器 HTTP 缓存。无法覆盖真实 CDN 缓存、后台接口变化、服务端渲染或同名脚本被原地替换。只运行可信构建和可信脚本。

[复现 IT Tools、Mermaid Live Editor 和 FreeCut 实验](../examples/README.md) · [判定细节](method.md) · [英文首页](../README.md)

还可以运行 `npm run compare`，把同一组构建交给独立的 Playwright 脚本和 AfterDeploy。五组实验都分别检查预览与草稿。其中一组故意让两个目录指向同一版，普通业务检查全绿，但 AfterDeploy 会拒绝给出跨版本通过的结论。[对照方法](comparison.md)
