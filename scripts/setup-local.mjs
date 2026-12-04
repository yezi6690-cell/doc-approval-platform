import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const envPath = path.join(rootDir, '.env');
const envExamplePath = path.join(rootDir, '.env.example');
const uploadsDir = path.join(rootDir, 'uploads');
const uploadsGitkeepPath = path.join(uploadsDir, '.gitkeep');

console.log('============================================================');
console.log('  高校学院资料整理与在线审批阅览平台 · 本地环境一键初始化');
console.log('============================================================\n');

// 1. 自动生成 .env 并写入随机 32 字节安全 JWT_SECRET
if (!fs.existsSync(envPath)) {
  const randomJwtSecret = crypto.randomBytes(32).toString('hex');
  const template = fs.existsSync(envExamplePath)
    ? fs.readFileSync(envExamplePath, 'utf8')
    : 'DATABASE_URL="file:./dev.db"\nJWT_SECRET=""\nUPLOAD_DIR="./uploads"\n';

  const nextEnv = /^JWT_SECRET=.*$/m.test(template)
    ? template.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET="${randomJwtSecret}"`)
    : `${template.trimEnd()}\nJWT_SECRET="${randomJwtSecret}"\n`;

  fs.writeFileSync(envPath, nextEnv, 'utf8');
  console.log('[1/6] 已基于 .env.example 创建 .env（已填入随机 32 字节安全 JWT_SECRET）');
} else {
  console.log('[1/6] 检测到根目录已存在 .env，保留现有配置');
}

// 2. 自动创建 ./uploads 目录
fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(uploadsGitkeepPath)) {
  fs.writeFileSync(uploadsGitkeepPath, '', 'utf8');
}
console.log('[2/6] 已就绪本地受控存储目录 ./uploads');

function runStep(stepLabel, commandLine) {
  console.log(`\n${stepLabel}`);
  const result = spawnSync(commandLine, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true,
  });

  if (result.error) {
    console.error(`\n[错误] 执行命令失败 (${commandLine}):`, result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`\n[错误] 步骤执行失败，退出码 ${result.status}: ${commandLine}`);
    if (process.platform === 'win32' && commandLine.includes('generate')) {
      console.error(
        '提示：若出现 query_engine-windows.dll.node 文件占用 (EPERM)，请先关闭正在运行的 npm run dev 终端后再执行 npm run setup。'
      );
    }
    process.exit(result.status ?? 1);
  }
}

// 3~6. 依次初始化 PDF Worker、Prisma Client、SQLite 表结构与演示种子数据
runStep(
  '[3/6] 拷贝 PDF 在线预览 Worker (node scripts/copy-pdf-worker.mjs)...',
  'node scripts/copy-pdf-worker.mjs'
);
runStep(
  '[4/6] 生成 Prisma Client (npx prisma generate)...',
  'npx prisma generate'
);
runStep(
  '[5/6] 创建并同步本地 SQLite 数据库表结构 (npx prisma db push)...',
  'npx prisma db push'
);
runStep(
  '[6/6] 写入预置账号、目录树与演示材料包 (npx prisma db seed)...',
  'npx prisma db seed'
);

// 确保 seed 执行后 uploads/.gitkeep 依然存在
if (!fs.existsSync(uploadsGitkeepPath)) {
  fs.writeFileSync(uploadsGitkeepPath, '', 'utf8');
}

console.log('\n============================================================');
console.log('  本地测试环境初始化全部完成！');
console.log('============================================================');
console.log('\n下一步启动开发服务器：');
console.log('  npm run dev');
console.log('\n浏览器访问地址：');
console.log('  http://localhost:3000');
console.log('\n预置 6 个多角色测试账号（统一初始密码：123456）：');
console.log('┌──────────────┬────────────────────────┬──────────────────────┬──────────────────────┐');
console.log('│ 登录账号     │ 角色说明               │ 显示名称             │ 默认进入页面         │');
console.log('├──────────────┼────────────────────────┼──────────────────────┼──────────────────────┤');
console.log('│ admin        │ ADMIN (唯一行政老师)   │ 行政统筹王老师       │ /admin/submissions   │');
console.log('│ cs_college   │ COLLEGE (学院多端共享) │ 计算机科学与技术学院 │ /college/submissions │');
console.log('│ fl_college   │ COLLEGE (学院多端共享) │ 外国语学院           │ /college/submissions │');
console.log('│ em_college   │ COLLEGE (学院多端共享) │ 经济管理学院         │ /college/submissions │');
console.log('│ dean_zhang   │ SENIOR (院领导阅批)    │ 张院长               │ /senior              │');
console.log('│ dean_li      │ SENIOR (院领导阅批)    │ 李副院长             │ /senior              │');
console.log('└──────────────┴────────────────────────┴──────────────────────┴──────────────────────┘\n');
