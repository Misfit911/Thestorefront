import { PRODUCTS } from './catalogue'
import type { Product } from './types'

export type StockLevel = 'In stock' | 'Low stock' | 'Out of stock'

export function getStockLevel(quantity: number, lowStockAt: number): StockLevel {
  if (quantity <= 0) return 'Out of stock'
  if (quantity <= lowStockAt) return 'Low stock'
  return 'In stock'
}

export function summariseInventory(stock: Record<string, number>, products: Product[] = PRODUCTS) {
  const rows = products.map((product) => {
    const quantity = stock[product.id] ?? product.stock
    return { product, quantity, level: getStockLevel(quantity, product.lowStockAt) }
  })

  return {
    rows,
    totalUnits: rows.reduce((sum, row) => sum + row.quantity, 0),
    costValue: rows.reduce((sum, row) => sum + row.quantity * row.product.costPrice, 0),
    retailValue: rows.reduce((sum, row) => sum + row.quantity * row.product.price, 0),
    lowCount: rows.filter((row) => row.level === 'Low stock').length,
    outCount: rows.filter((row) => row.level === 'Out of stock').length,
  }
}
