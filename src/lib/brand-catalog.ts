import type { Brand, Product } from '@/lib/data'

export type BrandSort = 'all' | 'az' | 'country'

export interface BrandPartitionResult {
  stockedBrands: Array<Brand & { productCount: number }>
  orderOnRequestBrands: Brand[]
  totalStockedProducts: number
}

function countBrandProducts(brand: Brand, products: Product[]): number {
  let count = 0
  for (const product of products) {
    if (product.brand_id === brand.id || product.brand === brand.name) {
      count += 1
    }
  }
  return count
}

export function partitionStockedBrands(
  brands: Brand[],
  products: Product[],
  sort: BrandSort = 'all',
): BrandPartitionResult {
  const stocked: Array<Brand & { productCount: number }> = []
  const orderOnRequest: Brand[] = []
  let totalStockedProducts = 0

  for (const brand of brands) {
    const actualCount = countBrandProducts(brand, products)
    if (actualCount > 0) {
      stocked.push({ ...brand, productCount: actualCount })
      totalStockedProducts += actualCount
    } else {
      orderOnRequest.push(brand)
    }
  }

  stocked.sort((a, b) => {
    if (sort === 'az') return a.name.localeCompare(b.name)
    if (sort === 'country') {
      return (a.country || 'International').localeCompare(b.country || 'International') || a.name.localeCompare(b.name)
    }
    return (
      Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
      (a.sortOrder || 0) - (b.sortOrder || 0) ||
      a.name.localeCompare(b.name)
    )
  })

  orderOnRequest.sort((a, b) => a.name.localeCompare(b.name))

  return {
    stockedBrands: stocked,
    orderOnRequestBrands: orderOnRequest,
    totalStockedProducts,
  }
}
