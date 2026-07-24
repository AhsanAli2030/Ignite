import { Controller, Get } from "@nestjs/common";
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
        customer: { select: { firstName: true, lastName: true } },
        _count: { select: { items: true } },
      },
      orderBy: { placedAt: "desc" },
    });
    return orders.map((o) => ({
      id: o.id,
      number: o.number,
      customerName: `${o.customer.firstName} ${o.customer.lastName}`,
      itemCount: o._count.items,
      totalCents: o.totalCents,
      status: o.status,
      placedAt: o.placedAt,
    }));
  }
}
