import type { Sequelize } from 'sequelize';
import { ControlTenant } from './control/tenant.model';
import { ControlPlatformAdmin } from './control/platform-admin.model';
import { ControlDeviceTokenIndex } from './control/device-token-index.model';
import { TenantDomain } from './control/tenant-domain.model';
import { DeviceProfile } from './tenant/device-profile.model';
import { Device } from './tenant/device.model';
import { DeviceCredential } from './tenant/device-credential.model';
import { DeviceTag } from './tenant/device-tag.model';
import { DeviceTagMap } from './tenant/device-tag-map.model';
import { DeviceAttribute } from './tenant/device-attribute.model';
import { TelemetryLatest } from './tenant/telemetry-latest.model';

/** Binds every model to the connection. All tables live in schema `app`. */
export function registerModels(sequelize: Sequelize): void {
  ControlTenant.initModel(sequelize);
  ControlPlatformAdmin.initModel(sequelize);
  ControlDeviceTokenIndex.initModel(sequelize);
  TenantDomain.initModel(sequelize);
  DeviceProfile.initModel(sequelize);
  Device.initModel(sequelize);
  DeviceCredential.initModel(sequelize);
  DeviceTag.initModel(sequelize);
  DeviceTagMap.initModel(sequelize);
  DeviceAttribute.initModel(sequelize);
  TelemetryLatest.initModel(sequelize);
}
