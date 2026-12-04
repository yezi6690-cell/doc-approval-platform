# 高校学院资料整理与在线审批阅览平台

面向高校内部（约 10～20 个账号规模）的轻量化资料整理、全格式免下载 1:1 在线阅览、专项收集统计催交、行政初审把关、院领导“呈送阅览 / 呈请签批”双模流转、台账/PDF 流转单导出及阿里云容器化部署平台。

---

## 他人拉取本地快速部署测试指南

协作开发者或测试人员拉取本仓库后，**无需在本地安装 PostgreSQL、Redis 或配置云存储**，仅需 4 条命令即可 100% 在本地完整跑通全部功能与预置业务数据。

### 1. 本地运行环境要求
- **Node.js**：`>= 18.18`（推荐 `Node.js 20 LTS`）及自带 `npm`
- **Git**：任意现代版本
- **数据库与存储**：零外部依赖（默认自动使用本地 SQLite `prisma/dev.db` 与受控目录 `./uploads/`）
- *可选增强*：Windows 本机已安装 Microsoft Office（Word / PowerPoint）或 macOS / Linux 安装 LibreOffice 时，可自动启用 `.docx` / `.pptx` 1:1 标准 PDF 原貌转换预览；未安装时系统亦内置纯前端兼容预览组件自动兜底。

### 2. 四步极速启动命令

```bash
# 第一步：克隆仓库并进入项目目录
git clone https://github.com/yezi6690-cell/doc-approval-platform.git
cd doc-approval-platform

# 第二步：安装依赖
npm install

# 第三步：一键初始化本地环境（自动生成随机 32 字节 JWT_SECRET 的 .env、创建 ./uploads、建表并注入演示数据）
npm run setup

# 第四步：启动本地开发服务
npm run dev
```

启动成功后，直接在浏览器打开：**[http://localhost:3000](http://localhost:3000)**

> **提示**：后续如需重置本地测试数据库与演示附件回初始状态，先停止 `npm run dev`，再次执行 `npm run setup`（或 `npm run db:seed`）即可。

### 3. 预置 6 个多角色测试账号表（统一初始密码：`123456`）

| 登录账号 | 角色类型 | 显示名称 | 登录后默认页 | 核心测试场景 |
| :--- | :--- | :--- | :--- | :--- |
| `admin` | `ADMIN`（唯一行政老师） | 行政统筹王老师 | `/admin/submissions` | 同屏初审与双模呈送领导、驳回重传、专项收集发布与催交、目录树与账号维护、导出 Excel 台账 |
| `cs_college` | `COLLEGE`（学院共享账号） | 计算机科学与技术学院 | `/college/submissions` | 同账号多浏览器并发登录（不互踢）、新建材料包上传、行政锁定前一键撤回或局部替换 |
| `fl_college` | `COLLEGE`（学院共享账号） | 外国语学院 | `/college/submissions` | 预置待处理与多格式材料样例，体验局部替换单文件及版本留痕 |
| `em_college` | `COLLEGE`（学院共享账号） | 经济管理学院 | `/college/submissions` | 预置“呈请院长会签中”材料包，查看 4 步实时进度轴与导出中文 PDF 流转单 |
| `dean_zhang` | `SENIOR`（院领导/高级用户） | 张院长 | `/senior` | 院长极简阅批工作台：“待我签批”在线表态、“呈送待阅”点开即自动记录已阅时间 |
| `dean_li` | `SENIOR`（院领导/高级用户） | 李副院长 | `/senior` | 多人会签（须全部同意）协同验证、与行政/学院同屏打开同一材料体验 SSE 多人在线感知 |

---

## 一、 核心架构与四阶段功能全景

| 阶段 | 核心能力 |
| :--- | :--- |
| **第一阶段：底座与权限** | 多设备并发 JWT HttpOnly 登录（同院多终端同时在线不互踢）、受控本地文件存储抽象、多级归档目录树、学院材料包上报/撤回/局部替换与版本追踪 |
| **第二阶段：预览与协同** | `DocumentPackageViewer`（PDF / Word / Excel / PPT / 图片 / ZIP 免下载直读）、HTTP Range 分片流、Word/PPT 转 1:1 标准 PDF 原貌预览、SSE 多人在线感知、站内实时通知中心、专项收集与未交一键催交 |
| **第三阶段：审批与导出** | 唯一行政同屏初审中枢（直接归档 / 呈送阅览 / 单人签批 / 多人会签 / 驳回重传）、院长双栏阅批工作台、4 步实时进度追踪轴、Excel 汇总台账及《线上审批与呈阅流转单》中文 PDF 导出 |
| **第四阶段：公网生产交付** | 登录 IP+账号 8 次滑动窗口防爆破限流（`429`）、`COOKIE_SECURE` 可控 HTTP/HTTPS 兼容、`ADMIN`/`SENIOR` 自主改密（`COLLEGE` 严格禁止改密）、`AliyunOssStorageProvider` 私有 OSS 驱动、SQLite↔PostgreSQL 双库同步与干净初始化、LibreOffice+CJK 容器镜像、Nginx SSE/120MB 调优及自动备份脚本 |

---

## 二、 常用脚本与全量验证命令

```bash
# 一键初始化本地测试环境（.env + ./uploads + PDF Worker + Prisma + Seed）
npm run setup

# 启动本地开发服务
npm run dev

# TypeScript 静态类型检查与 Next.js 生产构建
npm run typecheck
npm run build

# 同步并校验 PostgreSQL 生产 Schema
npm run db:sync-pg

# 端到端自动化回归验收（需本地服务已启动于 3000 端口）
node scripts/verify_phase2.mjs
node scripts/verify_phase3.mjs
node scripts/verify_phase4.mjs
```

---

## 三、 阿里云生产部署与文档索引

公网服务器上线与容器化运维步骤请查阅 **[阿里云服务器上线与日常运维手册 (`DEPLOY_ALIYUN.md`)](./DEPLOY_ALIYUN.md)**：

- **双库 Schema 与生产初始化**：
  - [prisma/schema.prisma](./prisma/schema.prisma)（本地 SQLite 默认底座）
  - [prisma/schema.postgres.prisma](./prisma/schema.postgres.prisma)（由 [scripts/sync-postgres-schema.mjs](./scripts/sync-postgres-schema.mjs) 自动同步）
  - [prisma/seed-prod.mjs](./prisma/seed-prod.mjs)（幂等生产初始化：仅创建唯一 `ADMIN` 与基础目录，绝不写入测试演示数据）
- **存储与安全模块**：
  - [src/lib/storage/aliyun-oss.ts](./src/lib/storage/aliyun-oss.ts) & [src/lib/storage/index.ts](./src/lib/storage/index.ts)（`STORAGE_DRIVER=local|oss` 自动切换）
  - [src/lib/rate-limit.ts](./src/lib/rate-limit.ts) & [src/app/api/auth/change-password/route.ts](./src/app/api/auth/change-password/route.ts)
- **容器化编排与运维脚本**：
  - [Dockerfile](./Dockerfile)（多阶段 standalone + LibreOffice + Noto CJK / 文泉驿字体）
  - [docker-compose.prod.yml](./docker-compose.prod.yml)（PostgreSQL 16 + App + Nginx）
  - [.env.production.example](./.env.production.example)
  - [deploy/nginx/default.conf](./deploy/nginx/default.conf)（120MB 大文件放行 + SSE 防缓冲 `X-Accel-Buffering: no`）
  - [deploy/scripts/deploy.sh](./deploy/scripts/deploy.sh) & [deploy/scripts/backup.sh](./deploy/scripts/backup.sh)
