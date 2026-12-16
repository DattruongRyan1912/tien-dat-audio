import type { Product } from '@/lib/data'

function productPriorityScore(product: Product): number {
  return (product.inStock ? 4 : 0) + (product.bestseller ? 2 : 0) + (product.featured ? 1 : 0)
}

export function resolveArticleRelatedProducts(
  relatedProductIds: string[],
  allProducts: Product[],
  limit = 3,
): Product[] {
  if (limit <= 0 || !allProducts.length) return []

  const byId = new Map(allProducts.map((product) => [product.id, product]))
  const selected: Product[] = []
  const seen = new Set<string>()

  for (const id of relatedProductIds) {
    if (selected.length >= limit) break
    if (seen.has(id)) continue
    const match = byId.get(id)
    if (match) {
      seen.add(match.id)
      selected.push(match)
    }
  }

  if (selected.length >= limit) return selected

  const remaining = allProducts
    .filter((product) => !seen.has(product.id))
    .map((product, index) => ({ product, index, score: productPriorityScore(product) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)

  for (const item of remaining) {
    if (selected.length >= limit) break
    selected.push(item.product)
  }

  return selected
}
