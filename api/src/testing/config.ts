import { ConfigService } from '@nestjs/config';

export function testConfig(values: Record<string, string> = {}): ConfigService {
  const merged: Record<string, string> = {
    TENANT_BASE_DOMAIN: 'iotcloud.test',
    PLATFORM_API_HOSTS: 'api.iotcloud.test',
    KEYCLOAK_ISSUER: 'http://kc.test/realms/thingsvu',
    ...values,
  };
  return { get: (key: string) => merged[key] } as unknown as ConfigService;
}

export function testRedisOptions() {
  return {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
  };
}
