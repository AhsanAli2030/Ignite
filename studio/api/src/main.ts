import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { SchemaBehind } from "./prisma/schema-check";

// Studio runs builds for minutes at a time: one stray rejection (a DB pool timeout while writing a job event) must be
// logged, not end the process and every build running in it.
process.on('unhandledRejection', (reason) => {
  console.error('[studio] unhandled rejection (kept running):', reason instanceof Error ? reason.message : reason);
});

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Studio's previews and builds are child processes: stop them with the API.
  app.enableShutdownHooks();

  // Parse cookies so the JWT strategy can read the httpOnly access-token cookie.
  app.use(cookieParser());

  // Deployed (STUDIO_WEB_URL set to an address other than localhost): only Studio's own web origin may call with cookies.
  // On a laptop any origin may, as before (a LAN or tailnet name, the template app).
  const web = (() => {
    try {
      return new URL(process.env.STUDIO_WEB_URL ?? "").origin;
    } catch {
      return null;
    }
  })();
  const locked = !!web && web !== "null" && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(web);
  app.enableCors({
    origin: locked ? [web as string] : true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "HEAD"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Accept",
      "Origin",
      "X-Requested-With",
    ],
    exposedHeaders: ["Authorization"],
  });

  app.setGlobalPrefix("apis/v1");

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );

  const config = new DocumentBuilder()
    .setTitle("API")
    .setDescription("Application API")
    .setVersion("1.0")
    .addBearerAuth()
    .build();

  // The API's own documentation is for development: a deployed Studio does not publish it.
  if (process.env.NODE_ENV !== "production") {
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup("apis/v1/docs", app, document);
  }

  const port = process.env.PORT || 3001;
  await app.listen(port);

  console.log(`🚀 API running on: http://localhost:${port}`);
  console.log(`📚 Swagger docs: http://localhost:${port}/apis/v1/docs`);
}

bootstrap().catch((e) => {
  // a database that is behind the schema is told in its own words (the fix is in them), not as a stack
  if (e instanceof SchemaBehind) {
    console.error(`\n${e.message}\n`);
    process.exit(1);
  }
  throw e;
});
