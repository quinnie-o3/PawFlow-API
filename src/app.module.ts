import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';
import { BookingsModule } from './bookings/bookings.module';
import { ComplaintsModule } from './complaints/complaints.module';
import {
  postgresSslOption,
  type DbSslMode,
} from './config/deployment-environment';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthModule } from './health/health.module';
import { NotificationPreferencesModule } from './notification-preferences/notification-preferences.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PushDeliveryModule } from './push-delivery/push-delivery.module';
import { PushDevicesModule } from './push-devices/push-devices.module';
import { PaymentsModule } from './payments/payments.module';
import { PetsModule } from './pets/pets.module';
import { ProvidersModule } from './providers/providers.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ServicesModule } from './services/services.module';
import { UsersModule } from './users/users.module';

/**
 * Root application module.
 *
 * Responsibilities:
 * - Loads environment configuration.
 * - Initializes the PostgreSQL connection through TypeORM.
 * - Registers all domain modules.
 *
 * Entity discovery is handled through `autoLoadEntities`.
 * Each domain module registers its own entities using
 * `TypeOrmModule.forFeature(...)`.
 */

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        type: 'postgres',

        host: configService.getOrThrow<string>('DB_HOST'),
        port: Number(configService.getOrThrow<string>('DB_PORT')),

        username: configService.getOrThrow<string>('DB_USERNAME'),
        password: configService.getOrThrow<string>('DB_PASSWORD'),
        database: configService.getOrThrow<string>('DB_DATABASE'),

        autoLoadEntities: true,
        synchronize: false,

        // P3-BE11: TLS to PostgreSQL (DB_SSL: disable | require | no-verify;
        // validated at startup, required explicitly in staging/production).
        ssl: postgresSslOption(
          (configService.get<string>('DB_SSL')?.trim().toLowerCase() ||
            'disable') as DbSslMode,
        ),
      }),
    }),

    UsersModule,
    PetsModule,
    ProvidersModule,
    ServicesModule,
    AvailabilityModule,
    BookingsModule,
    PaymentsModule,
    ReviewsModule,
    ComplaintsModule,
    AdminModule,
    DashboardModule,
    AuthModule,
    NotificationsModule,
    NotificationPreferencesModule,
    PushDevicesModule,
    PushDeliveryModule,
    HealthModule,
  ],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
