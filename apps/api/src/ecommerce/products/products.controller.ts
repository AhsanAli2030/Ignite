import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiTags("products")
@Controller("products")
export class ProductsController {
  constructor(private prisma: PrismaService) {}

  /** Public catalog — backs the /template/apps/products storefront grid. */
  @Public()
  @Get()
  async list() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: { category: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    return products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      priceCents: p.priceCents,
      stock: p.stock,
      category: p.category?.name ?? null,
    }));
  }
}
