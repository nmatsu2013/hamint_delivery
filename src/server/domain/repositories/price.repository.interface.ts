export interface IPriceRepository {
  resolveAnnualQuantityDiscount(customerId: string, productId: string): Promise<{
    rank: string;
    discountPerPiece: number;
  } | null>;
  resolveSupplierCost(
    productId: string,
    targetDate: string,
  ): Promise<{ cost: number; currency: string } | null>;
}
