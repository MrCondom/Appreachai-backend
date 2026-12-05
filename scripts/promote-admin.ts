import 'dotenv/config';

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function promoteAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  if (!email) {
    throw new Error('ADMIN_EMAIL is missing from the environment.');
  }

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    throw new Error(
      'User not found. The person must sign in with Google first.',
    );
  }

  if (user.status !== 'ACTIVE') {
    throw new Error('Cannot promote an inactive account.');
  }

  if (user.role === 'ADMIN') {
    console.log('This account is already an administrator.');
    return;
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { role: 'ADMIN' },
    }),

    prisma.adminActivity.create({
      data: {
        adminId: user.id,
        action: 'ADMIN_INITIALIZED',
        targetType: 'USER',
        targetId: user.id,
        description: 'Administrator privileges assigned through secure CLI provisioning.',
      },
    }),
  ]);

  console.log(`Administrator privileges assigned to ${email}.`);
}

promoteAdmin()
  .catch((error) => {
    console.error('Administrator provisioning failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });