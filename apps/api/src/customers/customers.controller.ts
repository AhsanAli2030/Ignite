import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators/public.decorator";
import { PrismaService } from "../prisma/prisma.service";

@ApiTags("customers")
@Controller("customers")
export class CustomersController {
  constructor(private prisma: PrismaService) {}

  /** Public customer list — backs the /template/apps/customers table.
   *  orderCount / totalSpentCents are derived from each customer's orders. */
  @Public()
  @Get()
  async list() {
    const customers = await this.prisma.customer.findMany({
      include: {
        orders: { select: { totalCents: true } },
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return customers.map((c) => ({
      id: c.id,
      name: `${c.firstName} ${c.lastName}`,
      email: c.email,
      phone: c.phone,
      isActive: c.isActive,
      linkedUser: c.userId !== null,
      orderCount: c._count.orders,
      totalSpentCents: c.orders.reduce((sum, o) => sum + o.totalCents, 0),
      createdAt: c.createdAt,
    }));
  }
}
