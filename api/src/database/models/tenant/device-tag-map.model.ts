import { DataTypes, Model, type Sequelize } from 'sequelize';

export class DeviceTagMap extends Model {
  declare tenantId: string;
  declare deviceId: string;
  declare tagId: string;

  static initModel(sequelize: Sequelize): typeof DeviceTagMap {
    DeviceTagMap.init(
      {
        tenantId: {
          type: DataTypes.UUID,
          field: 'tenant_id',
          allowNull: false,
        },
        deviceId: {
          type: DataTypes.UUID,
          field: 'device_id',
          primaryKey: true,
        },
        tagId: { type: DataTypes.UUID, field: 'tag_id', primaryKey: true },
      },
      {
        sequelize,
        schema: 'app',
        tableName: 'device_tag_map',
        underscored: true,
        timestamps: false,
      },
    );
    return DeviceTagMap;
  }
}
