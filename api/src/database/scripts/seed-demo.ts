import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { TenantProvisioningService } from '../../tenancy/tenant-provisioning.service';
import { TenantContext } from '../../tenancy/tenant-context';
import { KeycloakAdminService } from '../../keycloak/keycloak-admin.service';
import { DevicesService } from '../../devices/devices.service';
import { DeviceCredentialsService } from '../../devices/device-credentials.service';
import { ControlTenant } from '../models/control/tenant.model';
import { UsersService } from '../../users/users.service';
import { ConflictException } from '@nestjs/common';
import { Device } from '../models/tenant/device.model';
import { TenantDb } from '../tenant-db.service';

const DEMO_SLUG = 'demo';
const DEMO_ADMIN_EMAIL = 'admin@demo.test';
const DEMO_ADMIN_PASSWORD = 'DemoPass123!';
const DEMO_DEVICE_NAME = 'Demo Sensor';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);

  const provisioning = app.get(TenantProvisioningService);
  const keycloakAdmin = app.get(KeycloakAdminService);
  const devicesService = app.get(DevicesService);
  const credentialsService = app.get(DeviceCredentialsService);
  const tenantDb = app.get(TenantDb);
  const usersService = app.get(UsersService);

  let tenant = await ControlTenant.findOne({ where: { slug: DEMO_SLUG } });
  if (!tenant) {
    const provisioned = await provisioning.provision({
      slug: DEMO_SLUG,
      name: 'Demo Tenant',
    });
    tenant = await ControlTenant.findByPk(provisioned.id);
  }
  if (!tenant) throw new Error('Failed to provision or find the demo tenant');
  // Tenants created before tenant_domains existed have no domain row.
  const demoDomain = `${DEMO_SLUG}.${process.env.TENANT_BASE_DOMAIN ?? 'localhost'}`;
  await tenantDb.query(
    `INSERT INTO app.tenant_domains (domain, tenant_id, status, is_primary, verified_at)
     VALUES (:domain, :tenantId, 'active', true, now()) ON CONFLICT (domain) DO NOTHING`,
    { replacements: { domain: demoDomain, tenantId: tenant.id } },
  );
  console.log(`Tenant ready: ${tenant.slug} (${tenant.id}) at ${demoDomain}`);

  await TenantContext.run(
    { tenantId: tenant.id, slug: tenant.slug, name: tenant.name },
    async () => {
      // One account per person; tenant access is a membership (ADR-007).
      if (!(await keycloakAdmin.findUserByEmail(DEMO_ADMIN_EMAIL))) {
        await keycloakAdmin.createUser({
          email: DEMO_ADMIN_EMAIL,
          temporaryPassword: DEMO_ADMIN_PASSWORD,
          displayName: 'Demo Admin',
        });
        console.log(
          `Created demo account: ${DEMO_ADMIN_EMAIL} / ${DEMO_ADMIN_PASSWORD} (temporary, Keycloak asks for a new one on first login)`,
        );
      }
      try {
        await usersService.create({
          email: DEMO_ADMIN_EMAIL,
          displayName: 'Demo Admin',
          role: 'tenant_owner',
        });
        console.log(`Demo admin is now tenant_owner of ${DEMO_SLUG}`);
      } catch (err) {
        if (!(err instanceof ConflictException)) throw err;
        console.log(`Demo admin already a member of ${DEMO_SLUG}`);
      }

      let device = await tenantDb.run((transaction) =>
        Device.findOne({ where: { name: DEMO_DEVICE_NAME }, transaction }),
      );
      if (!device) {
        device = await devicesService.create({ name: DEMO_DEVICE_NAME });
        console.log(`Created demo device: ${device.id}`);
      } else {
        console.log(`Demo device already exists: ${device.id}`);
      }

      const existingCredential = await credentialsService.getMetadata(
        device.id,
      );
      if (!existingCredential) {
        const { token } = await credentialsService.issueAccessToken(device.id);
        console.log(
          '\n--- Demo device access token (shown once, save it now) ---',
        );
        console.log(token);
        console.log('---\n');
      } else {
        console.log(
          'Demo device already has a credential; delete the device row and re-run to reissue a token.',
        );
      }
    },
  );

  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
