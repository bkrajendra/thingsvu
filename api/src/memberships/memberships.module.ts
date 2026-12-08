import { Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module';
import { MeController } from './me.controller';
import { MembershipsService } from './memberships.service';

@Module({
  imports: [RedisModule],
  controllers: [MeController],
  providers: [MembershipsService],
  exports: [MembershipsService],
})
export class MembershipsModule {}
