import type { ProductEntity } from '../domain/entities/product.entity.js';
import type { IProductRepository } from '../domain/repositories/product.repository.interface.js';
import { toNullableNumber, type Queryable } from './database.js';

interface ProductRow {
  id: string;
  product_code: string;
  product_name: string;
  product_name_kr: string | null;
  product_name_en: string | null;
  model_no: string;
  supplier_id: string;
  supplier_name?: string;
  category: string | null;
  material: string | null;
  thickness: string | null;
  length_mm: string | null;
  spec_note: string | null;
  usage: string | null;
  priority_class: string | null;
  new_price: string | null;
  order_line_type: 'product' | 'shipping' | 'discount';
  adjustment_unit_price: string | null;
  pack_qty: number;
  unit: string;
  is_lot_managed: boolean;
  is_expiry_managed: boolean;
  hs_code: string | null;
  regulatory_info: string | null;
  storage_condition: string | null;
  is_active: boolean;
}

function mapProduct(row: ProductRow): ProductEntity {
  return {
    id: row.id,
    productCode: row.product_code,
    productName: row.product_name,
    productNameKr: row.product_name_kr,
    productNameEn: row.product_name_en,
    modelNo: row.model_no,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    category: row.category,
    material: row.material,
    thickness: row.thickness,
    lengthMm: toNullableNumber(row.length_mm),
    specNote: row.spec_note,
    usage: row.usage,
    priorityClass: row.priority_class,
    newPrice: toNullableNumber(row.new_price),
    orderLineType: row.order_line_type,
    adjustmentUnitPrice: toNullableNumber(row.adjustment_unit_price),
    packQty: row.pack_qty,
    unit: row.unit,
    isLotManaged: row.is_lot_managed,
    isExpiryManaged: row.is_expiry_managed,
    hsCode: row.hs_code,
    regulatoryInfo: row.regulatory_info,
    storageCondition: row.storage_condition,
    isActive: row.is_active,
  };
}

/** LIKEパターンのワイルドカードをエスケープする（SQLにはプレースホルダで渡す）。 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const PRODUCT_SELECT = `
  select p.*, s.supplier_name
  from products p
  join suppliers s on s.id = p.supplier_id
`;

export class PgProductRepository implements IProductRepository {
  constructor(private readonly db: Queryable) {}

  async listActive(): Promise<ProductEntity[]> {
    const result = await this.db.query<ProductRow>(
      `${PRODUCT_SELECT} where p.is_active order by p.product_code asc`,
    );
    return result.rows.map(mapProduct);
  }

  async search(keyword: string, limit: number): Promise<ProductEntity[]> {
    const pattern = `%${escapeLikePattern(keyword)}%`;
    const result = await this.db.query<ProductRow>(
      `${PRODUCT_SELECT}
       where p.is_active
         and (
           p.product_code ilike $1
           or p.product_name ilike $1
           or p.product_name_kr ilike $1
           or p.product_name_en ilike $1
           or p.model_no ilike $1
           or p.spec_note ilike $1
         )
       order by p.product_code asc
       limit $2`,
      [pattern, limit],
    );
    return result.rows.map(mapProduct);
  }

  async searchPage(
    keyword: string,
    limit: number,
    offset: number,
  ): Promise<{ items: ProductEntity[]; total: number }> {
    const trimmed = keyword.trim();
    const pattern = `%${escapeLikePattern(trimmed)}%`;
    const filter = trimmed
      ? `(p.product_code ilike $1 or p.product_name ilike $1 or p.product_name_kr ilike $1
          or p.product_name_en ilike $1 or p.model_no ilike $1 or p.spec_note ilike $1)`
      : 'true';
    const params: unknown[] = trimmed ? [pattern] : [];
    const countResult = await this.db.query<{ total: string }>(
      `select count(*) as total from products p where p.is_active and ${filter}`,
      params,
    );
    const dataParams = [...params, limit, offset];
    const result = await this.db.query<ProductRow>(
      `${PRODUCT_SELECT}
       where p.is_active and ${filter}
       order by p.product_code asc
       limit $${dataParams.length - 1} offset $${dataParams.length}`,
      dataParams,
    );
    return { items: result.rows.map(mapProduct), total: Number(countResult.rows[0]?.total ?? 0) };
  }

  async findById(id: string): Promise<ProductEntity | null> {
    const result = await this.db.query<ProductRow>(
      `${PRODUCT_SELECT} where p.id = $1 and p.is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapProduct(row) : null;
  }

  async findByCode(productCode: string): Promise<ProductEntity | null> {
    const result = await this.db.query<ProductRow>(
      `${PRODUCT_SELECT} where p.product_code = $1 and p.is_active`,
      [productCode],
    );
    const row = result.rows[0];
    return row ? mapProduct(row) : null;
  }
}
