# Git 图谱

一个在本机运行的 Git 与 GitHub 阅读工具：提交历史画成分支图谱，仓库的 issue 放进看板。这份术语表固定这个项目自己的说法，避免代码、界面和文档各叫各的。

## 语言

**环境（Environment）**：
执行 git 命令的场所。本机、某个 WSL 发行版、某台 SSH 主机，都是环境。
_Avoid_: 连接、主机、节点、远程

**本机（Local）**：
运行本服务的这台机器。它永远是一个可选环境，不能删除。
_Avoid_: 本地、localhost、默认环境

**WSL 发行版（WSL Distribution）**：
Windows Subsystem for Linux 里已安装的一个发行版，通过 `wsl.exe -d <名称>` 进入。
_Avoid_: 容器、子系统、Linux 环境

**SSH 主机（SSH Host）**：
一条保存下来的免密登录目标，由用户、主机、端口组成。
_Avoid_: 服务器、VPS、远程机

**连接列表（Connection List）**：
用户显式保存的 WSL 发行版与 SSH 主机的集合。接口只接受列表内的环境，不接受临时传入的主机。
_Avoid_: 配置、地址簿、凭据

**仓库路径（Repository Path）**：
在所选环境里指向仓库的绝对路径。「环境 + 仓库路径」唯一确定一个仓库。
_Avoid_: 项目路径、目录、工作区

**看板（Board）**：
把 issue 按状态分列的视图。
_Avoid_: 任务板、项目视图

**看板来源（Board Source）**：
看板分列所依据的东西，目前是 `status:*` 标签或 open/closed 状态。
_Avoid_: 模式、视图类型、分组方式
