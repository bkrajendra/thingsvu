import * as Joi from 'joi';

export const envSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  APP_BASE_URL: Joi.string().uri().required(),
  WEB_BASE_URL: Joi.string().uri().required(),

  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().port().default(5432),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  // Script-only credentials; the running app never uses them.
  DB_MIGRATOR_USER: Joi.string().optional(),
  DB_MIGRATOR_PASSWORD: Joi.string().optional(),
  DB_ADMIN_USER: Joi.string().optional(),
  DB_ADMIN_PASSWORD: Joi.string().optional(),

  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().port().default(6379),

  SESSION_SECRET: Joi.string().min(8).required(),
  SESSION_COOKIE_NAME: Joi.string().default('sid'),
  SESSION_TTL_SECONDS: Joi.number().positive().default(86400),

  KEYCLOAK_REALM: Joi.string().required(),
  KEYCLOAK_ISSUER: Joi.string().uri().required(),
  KEYCLOAK_CLIENT_ID: Joi.string().required(),
  KEYCLOAK_CLIENT_SECRET: Joi.string().required(),
  KEYCLOAK_ADMIN_BASE_URL: Joi.string().uri().required(),
  KEYCLOAK_ADMIN_USERNAME: Joi.string().required(),
  KEYCLOAK_ADMIN_PASSWORD: Joi.string().required(),

  DEVICE_TOKEN_HASH_SECRET: Joi.string().min(8).required(),

  // tenant-access-control
  // New tenants get <slug>.<TENANT_BASE_DOMAIN> as their primary domain.
  TENANT_BASE_DOMAIN: Joi.string().hostname().default('localhost'),
  // Shared API hosts where the tenant is chosen by X-Tenant-Slug (comma list).
  PLATFORM_API_HOSTS: Joi.string().allow('').default(''),
  // Express "trust proxy": peers allowed to set X-Forwarded-* (comma list of
  // IPs/CIDRs or presets like loopback, uniquelocal). Empty = trust nobody.
  TRUSTED_PROXIES: Joi.string().allow('').default(''),
}).unknown(true);

export type EnvShape = Record<string, string | undefined>;

export function validateEnv(env: EnvShape): EnvShape {
  const { error, value } = envSchema.validate(env, {
    abortEarly: false,
  }) as { error?: Joi.ValidationError; value: EnvShape };
  if (error) {
    throw new Error(`Config validation error: ${error.message}`);
  }
  return value;
}
