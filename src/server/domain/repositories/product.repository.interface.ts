import type { ProductEntity } from '../entities/product.entity.js';

export interface IProductRepository {
  listActive(): Promise<ProductEntity[]>;
  /** 商品コード・商品名（日英韓）・型番・規格備考の部分一致。有効品のみ。 */
  search(keyword: string, limit: number): Promise<ProductEntity[]>;
  /** 製品名などの部分一致。空文字なら有効製品をコード順でページングする。 */
  searchPage(keyword: string, limit: number, offset: number): Promise<{ items: ProductEntity[]; total: number }>;
  findById(id: string): Promise<ProductEntity | null>;
  findByCode(productCode: string): Promise<ProductEntity | null>;
}
