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
import { CreateDeviceProfileDto } from './dto/create-device-profile.dto';
import { DeviceProfilesService } from './device-profiles.service';

@Controller({ path: 'device-profiles', version: '1' })
@UseGuards(TenantMemberGuard, RolesGuard)
export class DeviceProfilesController {
  constructor(private readonly service: DeviceProfilesService) {}

  @Post()
  @Roles(...ADMIN_ROLES)
  create(@Body() dto: CreateDeviceProfileDto) {
    return this.service.create(dto);
  }

  @Get()
  @Roles(...READ_ROLES)
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Delete(':id')
  @Roles(...ADMIN_ROLES)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
