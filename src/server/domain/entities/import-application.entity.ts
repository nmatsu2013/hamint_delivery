import type { ImportApplicationStatus } from './status.js';

export interface ImportDocumentEntity {
  id: string;
  applicationId: string;
  documentName: string;
  filePath: string | null;
  submittedDate: string | null;
  isActive: boolean;
}

export interface ImportApplicationFeeEntity {
  id: string;
  applicationId: string;
  feeTypeId: string;
  feeTypeCode: string;
  feeTypeName: string;
  calculationMethod: 'fixed' | 'rate' | 'actual';
  amount: number;
  rate: number | null;
  currency: string;
  calculatedAmount: number;
  isActive: boolean;
}

export interface ImportApplicationEntity {
  id: string;
  applicationNo: string;
  purchaseOrderId: string;
  purchaseOrderNo?: string;
  applicationType: string;
  applicationTypeId: string | null;
  appliedDate: string | null;
  status: ImportApplicationStatus;
  confirmedDate: string | null;
  assigneeId: string | null;
  note: string | null;
  customsBroker: string | null;
  importPermitDate: string | null;
  carrier: string | null;
  costNote: string | null;
  mhlwApplicationNo: string | null;
  carrierSubmittedDate: string | null;
  carrierBookedDate: string | null;
  awbNo: string | null;
  mhlwStatus: string;
  permitReturnedDate: string | null;
  mhlwNote: string | null;
  customsStatus: string;
  customsNote: string | null;
  taxableValue: number | null;
  dutyTotal: number | null;
  importConsumptionTax: number | null;
  customsFee: number | null;
  otherCosts: number | null;
  currency: string;
  isActive: boolean;
  documents: ImportDocumentEntity[];
  fees: ImportApplicationFeeEntity[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateImportApplicationInput {
  purchaseOrderId: string;
  applicationType?: string;
  appliedDate?: string;
  assigneeId?: string;
  note?: string;
  customsBroker?: string;
  carrier?: string | null;
  costNote?: string | null;
  mhlwApplicationNo?: string;
  carrierSubmittedDate?: string;
  carrierBookedDate?: string;
  awbNo?: string;
  documents?: Array<{ documentName: string; filePath?: string; submittedDate?: string }>;
}

export interface UpdateImportApplicationStatusInput {
  status?: string;
  mhlwStatus?: string;
  appliedDate?: string;
  permitReturnedDate?: string;
  mhlwNote?: string;
  customsStatus?: string;
  customsNote?: string;
  confirmedDate?: string;
  note?: string;
  customsBroker?: string;
  importPermitDate?: string;
  carrier?: string | null;
  costNote?: string | null;
  mhlwApplicationNo?: string;
  carrierSubmittedDate?: string;
  carrierBookedDate?: string;
  awbNo?: string;
  taxableValue?: number;
  dutyTotal?: number;
  importConsumptionTax?: number;
  customsFee?: number;
  otherCosts?: number;
  applicationTypeId?: string;
  fees?: Array<{ feeTypeId: string; amount: number; rate?: number | null; currency: string }>;
}
