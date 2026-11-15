import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { CheckoutEngine } from './checkout';
import { Clock } from './clock';
import { RequestContextInterceptor, SessionCheckInterceptor } from './context';
import { FEATURE_CONTROLLERS, FEATURE_INTERCEPTORS, FEATURE_MIDDLEWARE, FEATURE_PROVIDERS } from './features';
import { CrudService } from './crud';
import { DispatchEngine } from './dispatch';
import { PrismaExceptionFilter } from './errors';
import { ProtectMiddleware } from './protect';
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
import { TrashController, TrashService } from './trash';
import { RecordsController, RecordsService } from './records';
import { Values } from './values';
import { WorkflowEngine } from './workflow';
import { WriteGateway } from './write';

/**
 * The app runtime: one instance per API, shared by every generated app
 * module. Holds no app-specific code — `AppRegistry` is filled by the
 * generated `<App>Registry` at init.
 */
@Global()
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, LiveController, AttachmentsController, ChatController, CallsController, TestHooksController, TrashController, RecordsController, ...FEATURE_CONTROLLERS],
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
    WriteGateway,
    Values,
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
    TrashService,
    RecordsService,
    SessionCheckInterceptor,
    ...FEATURE_PROVIDERS,
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
    // S21: an account change counts on the next request; and every request runs in its own context (who, from where)
    { provide: APP_INTERCEPTOR, useExisting: SessionCheckInterceptor },
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    // the features' own (workspaces, accounts): after the account check, in the order the features list them
    ...FEATURE_INTERCEPTORS,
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
    WriteGateway,
    Values,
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
export class PlatformModule implements NestModule {
  /** A10: security headers, a request budget per address, and a sign-in lockout, before anything else runs. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ProtectMiddleware, ...FEATURE_MIDDLEWARE).forRoutes('*');
  }
}
