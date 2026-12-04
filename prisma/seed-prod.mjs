import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const initUsername =
    process.env.INIT_ADMIN_USERNAME?.trim() || 'admin';
  const envPassword = process.env.INIT_ADMIN_PASSWORD?.trim();
  const initPassword = envPassword || '123456';
  const initDisplayName =
    process.env.INIT_ADMIN_NAME?.trim() || '系统管理员（行政统筹）';

  if (initPassword.length < 6) {
    throw new Error('INIT_ADMIN_PASSWORD 长度不能少于 6 位');
  }

  const existingAdmin = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true, username: true },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(initPassword, 10);
    await prisma.user.create({
      data: {
        username: initUsername,
        passwordHash,
        displayName: initDisplayName,
        role: 'ADMIN',
        isActive: true,
      },
    });

    console.log(`[seed-prod] Initialized ADMIN account: ${initUsername}`);
    if (!envPassword || initPassword === '123456') {
      console.warn(
        '\n====================================================================\n' +
          '[SECURITY WARNING] 管理员使用默认初始密码 "123456"！\n' +
          '请在首次登录系统后，立即点击右上角用户菜单「修改我的密码」更换强密码！\n' +
          '====================================================================\n'
      );
    }
  } else {
    console.log(
      `[seed-prod] Existing ADMIN account detected (${existingAdmin.username}), skipping admin creation.`
    );
  }

  const existingCategoryCount = await prisma.category.count();
  if (existingCategoryCount === 0) {
    const baseCategories = [
      { name: '本科教学资料', sortOrder: 1 },
      { name: '科研项目申报', sortOrder: 2 },
      { name: '学科平台建设', sortOrder: 3 },
      { name: '日常行政报备', sortOrder: 4 },
    ];
    for (const cat of baseCategories) {
      await prisma.category.create({
        data: {
          name: cat.name,
          sortOrder: cat.sortOrder,
        },
      });
    }
    console.log(
      `[seed-prod] Initialized ${baseCategories.length} baseline archive categories.`
    );
  } else {
    console.log(
      `[seed-prod] Categories already present (${existingCategoryCount}), skipping baseline category seeding.`
    );
  }

  console.log('[seed-prod] Production database bootstrap finished (clean state, zero test submissions).');
}

main()
  .catch((err) => {
    console.error('[seed-prod] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
