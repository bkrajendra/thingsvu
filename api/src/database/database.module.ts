import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SequelizeModule, getConnectionToken } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize';
import { registerModels } from './models';
import { TenantDb } from './tenant-db.service';

@Global()
@Module({
  imports: [
    SequelizeModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        dialect: 'postgres',
        host: config.get<string>('DB_HOST'),
        port: config.get<number>('DB_PORT'),
        // Runtime role: thingsvu_app (NOSUPERUSER, NOBYPASSRLS, owns nothing).
        username: config.get<string>('DB_USER'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME'),
        logging: false,
      }),
    }),
  ],
  providers: [
    TenantDb,
    {
      provide: 'CONTROL_MODELS_REGISTERED',
      inject: [getConnectionToken()],
      useFactory: (sequelize: Sequelize) => {
        registerModels(sequelize);
        return true;
      },
    },
  ],
  exports: [SequelizeModule, 'CONTROL_MODELS_REGISTERED', TenantDb],
})
export class DatabaseModule {}
