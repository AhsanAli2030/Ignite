import { Module } from "@nestjs/common";
import { ProductsController } from "./products/products.controller";
import { OrdersController } from "./orders/orders.controller";
import { CustomersController } from "./customers/customers.controller";

/**
 * eCommerce feature module. Mounting it into the app is the API pin:
 * `imports: [EcommerceModule]` in app.module.ts. PrismaService comes from the
 * global PrismaModule, so no providers are needed here.
 */
@Module({
  controllers: [ProductsController, OrdersController, CustomersController],
})
export class EcommerceModule {}
