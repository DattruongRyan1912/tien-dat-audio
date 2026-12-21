import type { Brand, Category, Product } from './data'
import { getDb } from './mongodb'

export type LeadInput = {
  name: string
  phone: string
  email?: string
  interest?: string
  budget?: string
  message?: string
  source?: string
  attribution?: {
    landingPath?: string
    referrer?: string
    sessionId?: string
    articleId?: string
    productId?: string
    utm?: {
      source?: string
      medium?: string
      campaign?: string
      term?: string
      content?: string
    }
  }
}

export async function createLead(input: LeadInput) {
  const db = await getDb()
  const lead = { ...input, status: 'new', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  const result = await db.collection('leads').insertOne(lead)
  return { ...lead, id: result.insertedId.toString() }
}

export async function hasRecentLeadByPhone(phone: string, excludeId?: string, windowDays = 7): Promise<boolean> {
  const db = await getDb()
  const { ObjectId } = await import('mongodb')
  const safeDays = Number.isFinite(windowDays) && windowDays > 0 ? windowDays : 7
  const cutoffIso = new Date(Date.now() - safeDays * 86_400_000).toISOString()
  const filter: Record<string, unknown> = {
    phone,
    createdAt: { $gte: cutoffIso },
  }
  if (excludeId && ObjectId.isValid(excludeId)) {
    filter._id = { $ne: new ObjectId(excludeId) }
  }
  const existing = await db.collection('leads').findOne(filter, { projection: { _id: 1 } })
  return Boolean(existing)
}

export async function listLeads() {
  const db = await getDb()
  return db.collection('leads').find({}).sort({ createdAt: -1 }).limit(500).toArray()
}

export async function updateLead(id: string, update: Partial<LeadInput> & { status?: string; internalNote?: string }) {
  const db = await getDb()
  const { ObjectId } = await import('mongodb')
  if (!ObjectId.isValid(id)) return null
  const result = await db.collection('leads').findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: { ...update, updatedAt: new Date().toISOString() } },
    { returnDocument: 'after' },
  )
  return result
}

export async function bulkArchiveLeads(ids: string[]): Promise<number> {
  const db = await getDb()
  const { ObjectId } = await import('mongodb')
  const validIds = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id))
  if (validIds.length === 0) return 0
  const result = await db.collection('leads').updateMany(
    { _id: { $in: validIds }, status: { $ne: 'archived' } },
    { $set: { status: 'archived', updatedAt: new Date().toISOString() } },
  )
  return result.modifiedCount
}

function compactProduct(product: Partial<Product> & Record<string, unknown>) {
  const now = new Date().toISOString()
  const seo = product.seo && typeof product.seo === 'object' && !Array.isArray(product.seo) ? product.seo : undefined
  return {
    id: String(product.id || crypto.randomUUID()),
    name: String(product.name || '').trim(),
    slug: String(product.slug || '').trim(),
    category_id: String(product.category_id || ''),
    brand_id: String(product.brand_id || ''),
    category: String(product.category || ''),
    brand: String(product.brand || ''),
    price: Number(product.price) || 0,
    salePrice: product.salePrice === null || product.salePrice === undefined ? null : Number(product.salePrice),
    images: Array.isArray(product.images) ? product.images.map(String).slice(0, 12) : [],
    specifications: product.specifications && typeof product.specifications === 'object' ? product.specifications : {},
    description: String(product.description || ''),
    features: Array.isArray(product.features) ? product.features.map(String).slice(0, 30) : [],
    inStock: Boolean(product.inStock),
    featured: Boolean(product.featured),
    bestseller: Boolean(product.bestseller),
    ...(seo ? { seo } : {}),
    createdAt: String(product.createdAt || now),
    updatedAt: now,
  }
}

export async function createProduct(input: Partial<Product> & Record<string, unknown>) {
  const db = await getDb()
  const product = compactProduct(input)
  await db.collection('products').insertOne(product)
  return product
}

export async function getProductSlugById(id: string) {
  const db = await getDb()
  const product = await db.collection('products').findOne({ id }, { projection: { slug: 1 } })
  return product ? String(product.slug || '') : ''
}

export async function updateProduct(id: string, input: Partial<Product> & Record<string, unknown>) {
  const db = await getDb()
  const current = await db.collection('products').findOne({ id })
  if (!current) return null
  const product = compactProduct({ ...current, ...input, id, createdAt: current.createdAt })
  await db.collection('products').replaceOne({ id }, product)
  return product
}

export async function deleteProduct(id: string) {
  const db = await getDb()
  const result = await db.collection('products').deleteOne({ id })
  return result.deletedCount > 0
}

export async function upsertCategory(input: Partial<Category>) {
  const db = await getDb()
  const category = {
    id: String(input.id || crypto.randomUUID()),
    name: String(input.name || '').trim(),
    slug: String(input.slug || '').trim(),
    description: String(input.description || '').trim(),
    image: String(input.image || ''),
    sortOrder: Number(input.sortOrder) || 0,
  }
  await db.collection('categories').updateOne({ id: category.id }, { $set: category }, { upsert: true })
  return category
}

export async function deleteCategory(id: string) {
  const db = await getDb()
  const result = await db.collection('categories').deleteOne({ id })
  return result.deletedCount > 0
}

export async function upsertBrand(input: Partial<Brand>) {
  const db = await getDb()
  const brand = {
    id: String(input.id || crypto.randomUUID()),
    name: String(input.name || '').trim(),
    slug: String(input.slug || '').trim(),
    description: String(input.description || '').trim(),
    logo: String(input.logo || ''),
    logoDark: String(input.logoDark || ''),
    logoLight: String(input.logoLight || ''),
    website: String(input.website || ''),
    country: String(input.country || ''),
    featured: Boolean((input as Brand & { featured?: boolean }).featured),
    sortOrder: Number(input.sortOrder) || 0,
  }
  await db.collection('brands').updateOne({ id: brand.id }, { $set: brand }, { upsert: true })
  return brand
}

export async function getBrandSlugById(id: string) {
  const db = await getDb()
  const brand = await db.collection('brands').findOne({ id }, { projection: { slug: 1 } })
  return brand ? String(brand.slug || '') : ''
}

export async function deleteBrand(id: string) {
  const db = await getDb()
  const result = await db.collection('brands').deleteOne({ id })
  return result.deletedCount > 0
}

export function serializeMongoDocument<T extends Record<string, unknown>>(document: T) {
  const { _id, ...rest } = document
  return { ...rest, id: rest.id || String(_id) }
}
