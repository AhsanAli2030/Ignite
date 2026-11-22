import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<Record<string, never>>) {
  const text: string = String((c.row as any)?.ingredients ?? '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) c.fail(409, 'This recipe has no ingredients to add.');
  const recipeId = (c.row as any).id as string;
  for (const line of lines) {
    await c.write.create('ShoppingItem', () =>
      c.tx.shoppingItem.create({ data: { item: line.slice(0, 255), recipe: recipeId, bought: false } as any }),
    );
  }
  return { added: lines.length, message: `Added ${lines.length} items to your shopping list.` };
}
