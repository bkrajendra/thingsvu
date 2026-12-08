import { DataTypes, Model, type Sequelize } from 'sequelize';

/** Platform table: exact hostname -> tenant (no RLS). */
export class TenantDomain extends Model {
  declare domain: string;
  declare tenantId: string;
  declare status: 'pending' | 'active' | 'disabled';
  declare isPrimary: boolean;

  static initModel(sequelize: Sequelize): typeof TenantDomain {
    TenantDomain.init(
      {
        domain: { type: DataTypes.STRING, primaryKey: true },
        tenantId: {
          type: DataTypes.UUID,
          field: 'tenant_id',
          allowNull: false,
        },
        status: {
          type: DataTypes.STRING,
          allowNull: false,
          defaultValue: 'active',
        },
        isPrimary: {
          type: DataTypes.BOOLEAN,
          field: 'is_primary',
          allowNull: false,
          defaultValue: false,
        },
      },
      {
        sequelize,
        schema: 'app',
        tableName: 'tenant_domains',
        underscored: true,
        timestamps: true,
        updatedAt: false,
      },
    );
    return TenantDomain;
  }
}
