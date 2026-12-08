import { Injectable, NotFoundException } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { Device } from '../database/models/tenant/device.model';
import { TenantDb } from '../database/tenant-db.service';
import type { CreateDeviceDto } from './dto/create-device.dto';

@Injectable()
export class DevicesService {
  constructor(private readonly db: TenantDb) {}

  create(dto: CreateDeviceDto): Promise<Device> {
    return this.db.run((transaction, tenantId) =>
      Device.create(
        {
          tenantId,
          name: dto.name,
          deviceProfileId: dto.deviceProfileId ?? null,
          label: dto.label ?? null,
          status: 'active',
        },
        { transaction },
      ),
    );
  }

  findAll(): Promise<Device[]> {
    return this.db.run((transaction) =>
      Device.findAll({ order: [['createdAt', 'ASC']], transaction }),
    );
  }

  findOne(id: string): Promise<Device> {
    return this.db.run((transaction) => this.findOneIn(id, transaction));
  }

  /** For callers already inside a tenant transaction. */
  async findOneIn(id: string, transaction: Transaction): Promise<Device> {
    const device = await Device.findByPk(id, { transaction });
    if (!device) throw new NotFoundException(`Device ${id} not found`);
    return device;
  }

  remove(id: string): Promise<void> {
    return this.db.run(async (transaction) => {
      const device = await this.findOneIn(id, transaction);
      await device.destroy({ transaction });
    });
  }
}
