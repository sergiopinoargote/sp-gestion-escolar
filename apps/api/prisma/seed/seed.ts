// Datos base (roles, permisos, perfiles de país) y dos instituciones de
// demostración. Se puede ejecutar varias veces sin duplicar nada.
import { PrismaClient, type RoleCode } from '@prisma/client';
import { assertValidConfig, type CountryGradingConfig } from '@sge/grading-engine';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PERMISSIONS, ROLE_NAMES, ROLE_PERMISSIONS, type RoleKey } from '../../src/common/permissions';
import { hashPassword } from '../../src/modules/auth/password';

const envFile = join(__dirname, '..', '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const prisma = new PrismaClient();
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const gradingDir = join(__dirname, '..', '..', '..', '..', 'packages', 'grading-engine', 'configs');

async function seedRolesAndPermissions() {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
  }
  for (const code of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const role = await prisma.role.upsert({
      where: { code: code as RoleCode },
      update: { name: ROLE_NAMES[code] },
      create: { code: code as RoleCode, name: ROLE_NAMES[code] },
    });
    const permissions = await prisma.permission.findMany({ where: { key: { in: ROLE_PERMISSIONS[code] } } });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: permissions.map((permission) => ({ roleId: role.id, permissionId: permission.id })),
    });
  }
}

async function seedCountry(code: 'ec' | 'it') {
  const meta = readJson(join(__dirname, 'country-configs', `${code}.profile.json`));
  const grading: CountryGradingConfig = readJson(join(gradingDir, `${code}.json`));
  assertValidConfig(grading);

  const data = {
    name: meta.name,
    locale: meta.locale,
    timezone: meta.timezone,
    gradingStrategy: grading.strategy,
    config: { ...meta.profile, grading },
  };
  return prisma.countryConfig.upsert({
    where: { countryCode_version: { countryCode: grading.countryCode, version: 1 } },
    update: data,
    create: { countryCode: grading.countryCode, version: 1, ...data },
  });
}

async function seedInstitution(countryConfigId: string, name: string, officialCode: string, city: string) {
  const existing = await prisma.institution.findFirst({ where: { officialCode } });
  return existing ?? prisma.institution.create({ data: { countryConfigId, name, officialCode, city } });
}

async function seedUser(
  institutionId: string,
  role: RoleKey,
  email: string,
  firstName: string,
  lastName: string,
  passwordHash: string,
) {
  const user = await prisma.user.upsert({
    where: { institutionId_email: { institutionId, email } },
    update: { passwordHash, status: 'ACTIVE' },
    create: { institutionId, email, firstName, lastName, passwordHash, status: 'ACTIVE' },
  });
  const roleRow = await prisma.role.findUniqueOrThrow({ where: { code: role as RoleCode } });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: roleRow.id } },
    update: {},
    create: { userId: user.id, roleId: roleRow.id },
  });
}

async function main() {
  const password = process.env.SEED_PASSWORD;
  if (!password || password === 'cambia-esto') {
    throw new Error('Define SEED_PASSWORD en apps/api/.env antes de ejecutar el seed.');
  }
  const passwordHash = await hashPassword(password);

  await seedRolesAndPermissions();
  const ec = await seedCountry('ec');
  const it = await seedCountry('it');

  const schoolEc = await seedInstitution(ec.id, 'Unidad Educativa Demo', 'DEMO-EC-001', 'Quito');
  const schoolIt = await seedInstitution(it.id, 'Istituto Comprensivo Demo', 'DEMO-IT-001', 'Roma');

  await seedUser(schoolEc.id, 'DIRECTOR', 'director.ec@demo.sge.test', 'Ana', 'Paredes', passwordHash);
  await seedUser(schoolEc.id, 'TEACHER', 'docente.ec@demo.sge.test', 'María', 'Andrade', passwordHash);
  await seedUser(schoolIt.id, 'DIRECTOR', 'director.it@demo.sge.test', 'Luca', 'Bianchi', passwordHash);

  // Administración de la plataforma: una institución interna (oculta en los listados) y su cuenta.
  const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SUPER_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) throw new Error('SUPER_ADMIN_PASSWORD debe tener al menos 12 caracteres.');
    const platform =
      (await prisma.institution.findFirst({ where: { settings: { path: ['platform'], equals: true } } })) ??
      (await prisma.institution.create({
        data: { countryConfigId: ec.id, name: 'SP Gestión Escolar — Plataforma', settings: { platform: true } },
      }));
    await seedUser(platform.id, 'SUPER_ADMIN', adminEmail, 'Administración', 'SP', await hashPassword(adminPassword));
    console.log('Administrador de plataforma: %s', adminEmail);
  }

  console.log('Seed completado: 5 roles, %d permisos, 2 países, 2 instituciones, 3 usuarios.', Object.keys(PERMISSIONS).length);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
