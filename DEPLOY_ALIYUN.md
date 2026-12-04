# 高校学院资料整理与在线审批阅览平台 · 阿里云服务器上线与日常运维手册

> 本手册面向高校行政管理老师及非专职运维人员编写，覆盖 **ECS 选购 → 安全组放行 → 存储方案二选一 → 5 步一键上线 → 每日自动备份 → 常见排错** 全流程。

---

## 一、 阿里云 ECS 选购与安全组配置

### 1. 服务器规格建议（面向 10～20 个账号内部协同）
- **操作系统**：**Ubuntu 22.04 LTS**（64 位）或 Debian 12 / Alibaba Cloud Linux 3
- **推荐配置**：
  - **性价比之选**：`2 核 vCPU` + `4 GB 内存` + `60 GB～100 GB ESSD 云盘`（完全满足日常上传、LibreOffice Word/PPT 转 1:1 PDF 预览、SSE 实时感知与 PDF 流转单生成）
  - **高余量推荐**：`4 核 8 GB`（多学院集中截止日同时上传大量 50MB+ 附件与并发转码时响应更快）
- **公网带宽**：建议 **3 Mbps～5 Mbps 固定带宽**（或按使用流量计费峰值设为 `20 Mbps` 以上，提升多人同时在线阅览大体积 PDF / 批量下载 `.zip` 体验）。

### 2. 安全组入方向端口放行表
在阿里云控制台 **「ECS 实例 → 安全组 → 配置规则 → 入方向」** 中仅放行以下端口（数据库端口 `5432` 和应用内部端口 `3000` **严禁对外网放行**，均已隔离在 Docker 内网中）：

| 协议 / 端口范围 | 授权对象 | 用途说明 |
| :--- | :--- | :--- |
| **SSH (22)** | 管理员办公 IP（或 `0.0.0.0/0` 配合密钥登录） | 远程连接服务器执行部署命令 |
| **HTTP (80)** | `0.0.0.0/0` | 全平台网页访问入口（支持无域名直接通过 `http://公网IP` 访问） |
| **HTTPS (443)** | `0.0.0.0/0` | 配置域名及阿里云免费 SSL 证书后的加密访问入口（可选） |

---

## 二、 两种文件存储方案二选一（随时可切换）

| 对比维度 | 方案 A：ECS 云盘数据卷（零额外费用，推荐起步） | 方案 B：阿里云私有 OSS Bucket（大容量/高可用，推荐长期） |
| :--- | :--- | :--- |
| **环境变量设置** | `STORAGE_DRIVER=local` | `STORAGE_DRIVER=oss` |
| **存储位置** | Docker 持久化卷 `app_uploads`（宿主机云盘） | 阿里云对象存储私有读写 Bucket（内网免流量费） |
| **Word 1:1 预览缓存** | 自动缓存在 `/app/uploads/_previews/` | 自动经临时目录转换并回存至 OSS `_previews/` 目录 |
| **安全访问控制** | 不对外暴露目录，全部走 JWT + 权限校验 API 流 | **Bucket 必须保持「私有」权限**，全站通过服务端鉴权代理流式读写 |

> **如何开通方案 B（阿里云 OSS）**：
> 1. 在阿里云控制台新建 **Bucket**：读写权限选择 **「私有」**（切勿设为公共读），地域建议与 ECS 保持一致（例如华东1 杭州 `oss-cn-hangzhou`）。
> 2. 在 RAM 访问控制创建一个专用子用户并授予该 Bucket 读写权限，保存 `AccessKeyId` 与 `AccessKeySecret`。
> 3. 在 `.env.production` 中填入 `STORAGE_DRIVER=oss` 及密钥信息；如与 ECS 同地域，填写内网 `ALIYUN_OSS_ENDPOINT`（如 `oss-cn-hangzhou-internal.aliyuncs.com`），上传下载完全走内网且免外网流出流量费。

---

## 三、 首次上云 5 步快速部署

登录阿里云 ECS 终端（使用 root 或具备 sudo 权限用户），依次执行以下 5 步：

### 第 1 步：安装 Docker 与 Docker Compose（已安装可跳过）
```bash
curl -fsSL https://get.docker.com | bash
systemctl enable --now docker
docker compose version
```

### 第 2 步：拉取或上传项目代码
```bash
mkdir -p /opt/college-platform && cd /opt/college-platform
# 方式 1：使用 git clone 拉取您的仓库，或
# 方式 2：通过 scp / SFTP 将本地项目源码上传至 /opt/college-platform
```

### 第 3 步：生成随机密钥并填写 `.env.production`
```bash
cp .env.production.example .env.production

# 自动生成两条强随机密钥用于填写 JWT_SECRET 与 POSTGRES_PASSWORD：
openssl rand -base64 32
openssl rand -hex 16

# 编辑配置（将 CHANGE_ME_ 占位符替换为强密码/随机密钥）：
vim .env.production
```
> **重要提示**：
> - 前期若没有域名、直接通过 `http://服务器公网IP` 访问，请务必保留 **`COOKIE_SECURE=false`**，否则浏览器在纯 HTTP 下会拒绝保存登录 Cookie 导致循环跳回 `/login`。
> - `INIT_ADMIN_PASSWORD` 建议设置为您的初始强密码；**绝不要将测试环境 `123456` 直接暴露在公网**。

### 第 4 步：执行一键构建与启动脚本
```bash
chmod +x deploy/scripts/deploy.sh deploy/scripts/backup.sh
./deploy/scripts/deploy.sh
```
> 脚本会自动同步 `prisma/schema.postgres.prisma`、构建包含 **LibreOffice + 开源中文字体（Noto CJK / 文泉驿）** 的生产镜像、拉起 PostgreSQL / App / Nginx 三个容器，并自动完成空库表结构初始化及唯一 `ADMIN` 账号创建（**不会写入任何虚假测试材料或学院账号**）。

### 第 5 步：登录系统并初始化学院与院长账号
1. 浏览器打开 `http://<您的阿里云ECS公网IP>/`；
2. 使用 `.env.production` 中设置的管理员账号登录（`/admin/submissions`）；
3. **立即改密（若使用了初始密码）**：点击右上角头像/角色名下拉菜单 → **「修改我的密码」**；
4. 进入 **「用户与账号管理」** 页面，按学院与校领导实际名单录入正式的 **10～20 个 `COLLEGE` 学院账号** 与 **`SENIOR` 院领导账号**即可投入正式运行。

---

## 四、 后续版本更新与 HTTPS 域名配置

### 1. 日常更新上线命令
代码更新后，只需进入项目目录再次运行一键部署脚本即可（`pgdata` 与 `app_uploads` 数据卷完全保留，不会丢失数据）：
```bash
cd /opt/college-platform
git pull
./deploy/scripts/deploy.sh
```

### 2. 开启 HTTPS 域名访问（可选）
1. 在阿里云申请免费 DV SSL 证书（Nginx 格式），下载 `.pem` 与 `.key` 文件上传至 `/opt/college-platform/deploy/nginx/ssl/`（重命名为 `fullchain.pem` 与 `privkey.pem`）；
2. 打开 `deploy/nginx/default.conf`，取消底部 `443` HTTPS 配置块注释并修改 `server_name` 为您的域名；
3. 在 `.env.production` 中修改 `COOKIE_SECURE=true`；
4. 重启应用与 Nginx 容器生效：
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --force-recreate app nginx
```

---

## 五、 每日凌晨 3 点自动备份配置 (`crontab`)

项目内置的 `deploy/scripts/backup.sh` 会自动执行：
1. 导出 PostgreSQL 全量压缩备份 `./backups/pg/college_pg_YYYYMMDD_HHMMSS.sql.gz` 并验证 gzip 完整性；
2. 若 `.env.production` 中配置了阿里云 OSS 环境变量（即便主文件走 `local` 模式也支持只配 OSS 做异地备份），自动加密上传归档至 OSS `db-backups/YYYY-MM/` 目录；
3. 自动清理超过 **30 天** 的本地旧备份，防止云盘写满。

执行 `crontab -e` 添加以下定时任务：
```cron
0 3 * * * cd /opt/college-platform && /bin/bash ./deploy/scripts/backup.sh >> /var/log/college-backup.log 2>&1
```
手动测试一次备份是否正常：
```bash
cd /opt/college-platform && ./deploy/scripts/backup.sh
```

---

## 六、 常见问题排错指南

| 现象 | 排查原因与解决方式 |
| :--- | :--- |
| **输入正确账号密码后点击登录仍跳回 `/login`** | 99% 是通过 `http://公网IP` 访问但 `.env.production` 错误设置了 `COOKIE_SECURE=true`。请改为 `COOKIE_SECURE=false` 并重启 `app` 容器。 |
| **连续输错密码提示 `429` 锁定** | 登录防护机制已触发：同一 IP + 账号在 10 分钟内连续输错 8 次会临时锁定 10 分钟；等待 10 分钟自动解封，其他正常账号或不同网络 IP 不受影响。 |
| **上传超过 10MB 文件报错 `413 Request Entity Too Large`** | 确认宿主机是否还套了一层前置 SLB / 反向代理。项目内 `deploy/nginx/default.conf` 已放行 `client_max_body_size 120M`。 |
| **在线人数或催交消息推送延迟** | 确认所有 `/stream` 接口经过 `deploy/nginx/default.conf` 时保留了 `proxy_buffering off` 与 `X-Accel-Buffering: no`。 |
| **查看实时运行日志** | 执行 `docker compose --env-file .env.production -f docker-compose.prod.yml logs -f app` |
| **从 `.sql.gz` 恢复 PostgreSQL 数据库** | `gunzip -c backups/pg/备份文件.sql.gz | docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres psql -U college_user -d college_materials` |
