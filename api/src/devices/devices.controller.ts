import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../common/roles.decorator';
import { READ_ROLES, ADMIN_ROLES } from '../common/roles';
import { RolesGuard } from '../common/roles.guard';
import { TenantMemberGuard } from '../tenancy/tenant-member.guard';
import { CreateDeviceDto } from './dto/create-device.dto';
import { DevicesService } from './devices.service';

@Controller({ path: 'devices', version: '1' })
@UseGuards(TenantMemberGuard, RolesGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@Body() dto: CreateDeviceDto) {
    return this.devicesService.create(dto);
  }

  @Get()
  @Roles(...READ_ROLES)
  findAll() {
    return this.devicesService.findAll();
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  findOne(@Param('id') id: string) {
    return this.devicesService.findOne(id);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  remove(@Param('id') id: string) {
    return this.devicesService.remove(id);
  }
}
