import { Controller, Get, NotFoundException, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators/public.decorator";
import { PrismaService } from "../prisma/prisma.service";

@ApiTags("orders")
@Controller("orders")
export class OrdersController {
  constructor(private prisma: PrismaService) {}

  /** Public order list — backs the /template/apps/orders table. */
  @Public()
  @Get()
  async list() {
    const orders = await this.prisma.order.findMany({
      include: {
        customer: { select: { user: { select: { firstName: true, lastName: true } } } },
        _count: { select: { items: true } },
      },
      orderBy: { placedAt: "desc" },
    });
    return orders.map((o) => ({
      id: o.id,
      number: o.number,
      customerName: `${o.customer.user.firstName} ${o.customer.user.lastName}`,
      itemCount: o._count.items,
      totalCents: o.totalCents,
      status: o.status,
      placedAt: o.placedAt,
    }));
  }

  /** Full order — line items + payment — for the slide-in detail panel. */
  @Public()
  @Get(":id")
  async detail(@Param("id") id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, phone: true, user: { select: { firstName: true, lastName: true, email: true } } } },
        items: { include: { product: { select: { name: true, sku: true } } } },
        payment: true,
      },
    });
    if (!order) throw new NotFoundException("Order not found");

    return {
      id: order.id,
      number: order.number,
      status: order.status,
      placedAt: order.placedAt,
      totalCents: order.totalCents,
      customer: {
        id: order.customer.id,
        name: `${order.customer.user.firstName} ${order.customer.user.lastName}`,
        email: order.customer.user.email,
        phone: order.customer.phone,
      },
      items: order.items.map((i) => ({
        id: i.id,
        productName: i.product.name,
        sku: i.product.sku,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
        lineCents: i.unitPriceCents * i.quantity,
      })),
      payment: order.payment
        ? {
            method: order.payment.method,
            status: order.payment.status,
            paidAt: order.payment.paidAt,
            amountCents: order.payment.amountCents,
          }
        : null,
    };
  }
}
