import type {
  ImportApplicationEntity,
  ImportApplicationFeeEntity,
  UpdateImportApplicationStatusInput,
} from '../entities/import-application.entity.js';

export interface ImportApplicationListParams {
  status?: string;
  /** 申請番号・発注番号・AWB・輸送業者・費用メモ等の検索語 */
  search?: string;
  limit: number;
  offset: number;
}

export interface IImportApplicationRepository {
  findById(id: string): Promise<ImportApplicationEntity | null>;
  findByPurchaseOrderId(purchaseOrderId: string): Promise<ImportApplicationEntity | null>;
  findByApplicationNo(applicationNo: string): Promise<ImportApplicationEntity | null>;
  generateApplicationNo(date: Date): Promise<string>;
  save(application: ImportApplicationEntity): Promise<void>;
  updateStatus(id: string, input: UpdateImportApplicationStatusInput, actorId?: string): Promise<void>;
  findApplicationType(id: string): Promise<{ id: string; typeName: string } | null>;
  findApplicationTypeByCode(code: string): Promise<{ id: string; typeName: string } | null>;
  findFeeTypes(ids: string[]): Promise<Array<{ id: string; calculationMethod: 'fixed'|'rate'|'actual' }>>;
  updateTypeAndFees(
    id: string,
    applicationType: { id: string; typeName: string },
    fees: Array<Pick<ImportApplicationFeeEntity, 'id'|'feeTypeId'|'amount'|'rate'|'currency'>>,
    actorId?: string,
  ): Promise<void>;
  list(
    params: ImportApplicationListParams,
  ): Promise<{ items: ImportApplicationEntity[]; total: number }>;
}
