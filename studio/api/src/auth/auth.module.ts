import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleService } from './google.service';
import { JwtStrategy } from './strategies/jwt.strategy';

// Secrets/TTLs are passed per-sign/verify call (access vs refresh use different
// secrets), so JwtModule needs no global config. PrismaService is @Global().
@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, GoogleService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
