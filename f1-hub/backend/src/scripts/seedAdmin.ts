import 'dotenv/config';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { validateDatabaseConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase, prisma } from '../config/prisma.js';
import { USER_EMAIL_REGEX } from '../models/User.js';

const BCRYPT_ROUNDS = 12;

function promptText(question: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question: string): Promise<string> {
  let muted = false;
  const mutableStdout = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk, encoding);
      }
      callback();
    },
  });

  const rl = createInterface({
    input: process.stdin,
    output: mutableStdout,
    terminal: true,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      muted = false;
      process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
    muted = true;
  });
}

async function resolveAdminCredentials(): Promise<{
  name: string;
  email: string;
  password: string;
}> {
  let name = process.env.ADMIN_NAME?.trim() ?? '';
  let email = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  let password = process.env.ADMIN_PASSWORD ?? '';

  if ((!name || !email || !password) && process.stdin.isTTY) {
    if (!name) {
      name = await promptText('Admin name: ');
    }
    if (!email) {
      email = (await promptText('Admin email: ')).toLowerCase();
    }
    if (!password) {
      password = await promptHidden('Admin password (min 12 chars): ');
    }
  }

  if (name.length < 2 || name.length > 50) {
    throw new Error('Admin name must be between 2 and 50 characters.');
  }
  if (!USER_EMAIL_REGEX.test(email)) {
    throw new Error('Admin email must be a valid email address.');
  }
  if (password.length < 12 || password.length > 128) {
    throw new Error('Admin password must be between 12 and 128 characters.');
  }

  return { name, email, password };
}

async function runSeedAdmin(): Promise<void> {
  validateDatabaseConfig();
  await connectDatabase();

  try {
    const existingAdmins = await prisma.user.count({
      where: { role: 'admin' },
    });

    if (existingAdmins > 0) {
      console.log(
        'Initial admin account already exists. Refusing to create another initial admin.'
      );
      return;
    }

    const { name, email, password } = await resolveAdminCredentials();

    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new Error(`A user with email "${email}" already exists.`);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const created = await prisma.user.create({
      data: {
        username: name,
        email,
        passwordHash,
        role: 'admin',
      } as unknown as Prisma.UserCreateInput,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    console.log(
      `Initial admin provisioned successfully: ${created.username} (${created.email}) [${created.id}]`
    );
  } finally {
    await disconnectDatabase();
  }
}

runSeedAdmin().catch((err) => {
  console.error(
    'Admin provisioning failed:',
    err instanceof Error ? err.message : 'Unknown error'
  );
  process.exitCode = 1;
});
