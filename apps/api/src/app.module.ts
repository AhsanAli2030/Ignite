import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthController } from "./health.controller";
import { AuthModule } from "./auth/auth.module";
import { UsersController } from "./users/users.controller";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { UploadsModule } from "./uploads/uploads.module";
import { FactoryModule } from "./factory/factory.module";
import { AttendanceModule } from "./attendance/attendance.module";
import { TodoModule } from "./todo/todo.module";
import { WorkforceModule } from "./workforce/workforce.module";

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule, UploadsModule, FactoryModule, AttendanceModule, TodoModule, WorkforceModule],
  controllers: [HealthController, UsersController],
  providers: [
    // Secure-by-default: every route is authenticated unless @Public(); then
    // roles are enforced wherever @Roles() is present. Order matters (JWT first).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
