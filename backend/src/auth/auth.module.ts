import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { OAuthStateService } from './oauth-state.service';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
    }),
    TypeOrmModule.forFeature([User, GithubConnection]),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, OAuthStateService],
  exports: [AuthService, AuthGuard, OAuthStateService, JwtModule],
})
export class AuthModule {}
