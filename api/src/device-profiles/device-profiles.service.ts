import { Injectable, NotFoundException } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { DeviceProfile } from '../database/models/tenant/device-profile.model';
import { TenantDb } from '../database/tenant-db.service';
import type { CreateDeviceProfileDto } from './dto/create-device-profile.dto';

@Injectable()
export class DeviceProfilesService {
  constructor(private readonly db: TenantDb) {}

  create(dto: CreateDeviceProfileDto): Promise<DeviceProfile> {
    return this.db.run((transaction, tenantId) =>
      DeviceProfile.create(
        {
          tenantId,
          name: dto.name,
          transport: dto.transport ?? 'http',
          provisionType: dto.provisionType ?? 'access_token',
          defaultAttributes: dto.defaultAttributes ?? {},
        },
        { transaction },
      ),
    );
  }

  findAll(): Promise<DeviceProfile[]> {
    return this.db.run((transaction) =>
      DeviceProfile.findAll({ order: [['createdAt', 'ASC']], transaction }),
    );
  }

  findOne(id: string): Promise<DeviceProfile> {
    return this.db.run((transaction) => this.findOneIn(id, transaction));
  }

  private async findOneIn(
    id: string,
    transaction: Transaction,
  ): Promise<DeviceProfile> {
    const profile = await DeviceProfile.findByPk(id, { transaction });
    if (!profile) throw new NotFoundException(`Device profile ${id} not found`);
    return profile;
  }

  remove(id: string): Promise<void> {
    return this.db.run(async (transaction) => {
      const profile = await this.findOneIn(id, transaction);
      await profile.destroy({ transaction });
    });
  }
}
