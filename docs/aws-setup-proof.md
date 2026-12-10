# SunScout — AWS CLI + Amplify skill 安装证明

日期：2026-12-09（Regina 时间）
目的：AWS Amplify Your Ideas 比赛交付物之一（skill 安装 + 使用证明）。本地安装，不部署、不花钱。

## 1. AWS CLI v2

- 版本：`aws-cli/2.43.6 Python/3.14.10 Linux/7.0.0-56-generic exe/x86_64.ubuntu.24`
- 安装方式：官网安装包 `awscli-exe-linux-x86_64.zip`，装到用户目录
  - 程序：`~/.local/aws-cli`
  - 可执行文件：`~/.local/bin/aws`
  - 未用 sudo，未动系统目录
- 验证命令：`aws --version`（通过）

## 2. Amplify skill

- 名称：`aws-amplify`，版本 **v3**（metadata `{"version": "v3"}`）
- 安装位置：`~/.agents/skills/aws-amplify/`，共 964K
  - `SKILL.md`（Gen 3 + Gen 2；明确覆盖 Nuxt/Vue 部署）
  - `references/`（部署、后端、数据库、鉴权等参考文档）
- 安装命令：
  `aws agent-toolkit add-skill --skill-name aws-amplify --agent universal --region us-east-1 --no-sign-request`
- 安装输出：`Installed aws-amplify (v3) to Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf) — ~/.agents/skills.`

## 3. 遇到的两个障碍及解决

1. **检测不到 agent**：`add-skill` 按配置目录检测 agent，本机起初没有任何 agent 配置目录。
   解决：创建 `~/.agents/skills/`（Universal agent 的标准共享技能目录；本机已装 Codex，其技能即放此处）。
2. **签名/凭证阶段走代理失败**：默认流程先查 IMDS 凭证端点（169.254.169.254），经出口代理时连接被断开。
   解决：加 `--no-sign-request`（不加载任何凭证、不签名请求）+ `AWS_EC2_METADATA_DISABLED=true`。skill 下载是公开内容，无需凭证。
   全程未使用、未索要任何 AWS 凭证、密钥或登录。

## 4. 原始日志

- `~/workspace/sunscout/docs/amplify-skill-install.log`（全部尝试记录，含失败与成功）
- `~/workspace/sunscout/docs/amplify-skill-debug.log`、`amplify-skill-debug2.log`（--debug 诊断）

