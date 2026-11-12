import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { CheckoutEngine } from './checkout';
import { Clock } from './clock';
import { CrudService } from './crud';
import { DispatchEngine } from './dispatch';
import { PrismaExceptionFilter } from './errors';
import { AttachmentService, AttachmentsController } from './attachments';
import { CallService, CallsController } from './calls';
import { ChatController, ChatService } from './chat';
import { LiveBus, LiveController } from './live';
import { NotificationService, NotificationsController } from './notifications';
import { PaymentGateway, SimulatedPaymentGateway } from './payments';
import { ProcedureEngine } from './procedures';
import { ReadsService } from './reads';
import { RegistrationService } from './registration';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { SequenceService } from './sequence';
import { StayEngine } from './stay';
import { TestHooksController } from './test-hooks.controller';
import { TimersService } from './timers';
import { WorkflowEngine } from './workflow';

/**
 * The app runtime: one instance per API, shared by every generated app
 * module. Holds no app-specific code — `AppRegistry` is filled by the
 * generated `<App>Registry` at init.
 */
@Global()
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, LiveController, AttachmentsController, ChatController, CallsController, TestHooksController],
  providers: [
    Clock,
    AppRegistry,
    LiveBus,
    AttachmentService,
    ChatService,
    CallService,
    NotificationService,
    SequenceService,
    { provide: PaymentGateway, useClass: SimulatedPaymentGateway },
    Runtime,
    ScopeService,
    WorkflowEngine,
    ProcedureEngine,
    CrudService,
    CheckoutEngine,
    StayEngine,
    ReadsService,
    DispatchEngine,
    RegistrationService,
    TimersService,
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
  exports: [
    Clock,
    AppRegistry,
    LiveBus,
    AttachmentService,
    ChatService,
    NotificationService,
    SequenceService,
    PaymentGateway,
    Runtime,
    ScopeService,
    WorkflowEngine,
    ProcedureEngine,
    CrudService,
    CheckoutEngine,
    StayEngine,
    ReadsService,
    DispatchEngine,
    RegistrationService,
    TimersService,
  ],
})
export class PlatformModule {}
