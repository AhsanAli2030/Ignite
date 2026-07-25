import { Controller, Get, NotFoundException, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { PrismaService } from "../../prisma/prisma.service";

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
        user: { select: { firstName: true, lastName: true, email: true, isActive: true, createdAt: true } },
        orders: { select: { totalCents: true } },
        _count: { select: { orders: true } },
      },
      orderBy: { user: { createdAt: "asc" } },
    });
    return customers.map((c) => ({
      id: c.id,
      name: `${c.user.firstName} ${c.user.lastName}`,
      email: c.user.email,
      phone: c.phone,
      isActive: c.user.isActive,
      orderCount: c._count.orders,
      totalSpentCents: c.orders.reduce((sum, o) => sum + o.totalCents, 0),
      createdAt: c.user.createdAt,
    }));
  }

  /** Full customer — profile + order history — for the slide-in detail panel. */
  @Public()
  @Get(":id")
  async detail(@Param("id") id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        user: { select: { firstName: true, lastName: true, email: true, isActive: true, createdAt: true } },
        orders: {
          orderBy: { placedAt: "desc" },
          include: { _count: { select: { items: true } } },
        },
      },
    });
    if (!customer) throw new NotFoundException("Customer not found");

    return {
      id: customer.id,
      name: `${customer.user.firstName} ${customer.user.lastName}`,
      email: customer.user.email,
      phone: customer.phone,
      isActive: customer.user.isActive,
      createdAt: customer.user.createdAt,
      orderCount: customer.orders.length,
      totalSpentCents: customer.orders.reduce((sum, o) => sum + o.totalCents, 0),
      orders: customer.orders.map((o) => ({
        id: o.id,
        number: o.number,
        status: o.status,
        placedAt: o.placedAt,
        totalCents: o.totalCents,
        itemCount: o._count.items,
      })),
    };
  }
}
