import 'dotenv/config';
import { KeycloakAdminService } from './keycloak-admin.service';

async function main() {
  const service = new KeycloakAdminService({
    adminBaseUrl: process.env.KEYCLOAK_ADMIN_BASE_URL!,
    adminUsername: process.env.KEYCLOAK_ADMIN_USERNAME!,
    adminPassword: process.env.KEYCLOAK_ADMIN_PASSWORD!,
    realm: process.env.KEYCLOAK_REALM!,
    clientId: process.env.KEYCLOAK_CLIENT_ID!,
  });

  // Realm roles are for platform staff only. Tenant roles live in app
  // memberships (tenant-access-control).
  for (const role of ['platform_admin']) {
    await service.ensureRealmRole(role);
    console.log(`role ensured: ${role}`);
  }

  if (await service.removeTenantIdMapper()) {
    console.log('removed legacy tenant_id protocol mapper');
  }

  await service.ensureRealmRolesInIdToken();
  console.log('realm roles included in the ID token');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
