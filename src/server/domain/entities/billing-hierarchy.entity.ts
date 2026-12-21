import type { BillingCycle } from './status.js';

export type InvoiceAddresseeType = 'billing_name' | 'corporation' | 'clinic';

/** 請求先（請求書宛先・請求サイクル・月締め設定の単位） */
export interface BillingAccountEntity {
  id: string;
  billingCode: string;
  billingName: string;
  billingNameKana: string | null;
  contactName: string | null;
  email: string | null;
  postalCode: string | null;
  address: string | null;
  tel: string | null;
  billingCycle: BillingCycle;
  closingDay: number | null;
  paymentTerms: string | null;
  invoiceAddresseeType: InvoiceAddresseeType;
  note: string | null;
  isActive: boolean;
}

export interface BillingAccountDetail extends BillingAccountEntity {
  /** 現在有効な割当を持つ院 */
  customers: Array<{
    customerId: string;
    customerCode: string;
    clinicName: string;
    medicalCorporationId: string | null;
    medicalCorporationName: string | null;
    validFrom: string;
    validTo: string | null;
  }>;
}

export interface CreateBillingAccountInput {
  billingCode: string;
  billingName: string;
  billingNameKana?: string | null;
  contactName?: string | null;
  email?: string | null;
  postalCode?: string | null;
  address?: string | null;
  tel?: string | null;
  billingCycle?: BillingCycle;
  closingDay?: number | null;
  paymentTerms?: string | null;
  invoiceAddresseeType?: InvoiceAddresseeType;
  note?: string | null;
}

export interface UpdateBillingAccountInput {
  billingCode?: string;
  billingName?: string;
  billingNameKana?: string | null;
  contactName?: string | null;
  email?: string | null;
  postalCode?: string | null;
  address?: string | null;
  tel?: string | null;
  billingCycle?: BillingCycle;
  closingDay?: number | null;
  paymentTerms?: string | null;
  invoiceAddresseeType?: InvoiceAddresseeType;
  note?: string | null;
  isActive?: boolean;
}

/** 医療法人（院の上位組織） */
export interface MedicalCorporationEntity {
  id: string;
  corporationCode: string;
  corporationName: string;
  corporationNameKana: string | null;
  postalCode: string | null;
  address: string | null;
  tel: string | null;
  note: string | null;
  isActive: boolean;
}

export interface CreateMedicalCorporationInput {
  corporationCode: string;
  corporationName: string;
  corporationNameKana?: string | null;
  postalCode?: string | null;
  address?: string | null;
  tel?: string | null;
  note?: string | null;
}

export interface UpdateMedicalCorporationInput {
  corporationCode?: string;
  corporationName?: string;
  corporationNameKana?: string | null;
  postalCode?: string | null;
  address?: string | null;
  tel?: string | null;
  note?: string | null;
  isActive?: boolean;
}

/** 院（customers）と請求先の有効期間付き割当 */
export interface CustomerBillingAssignmentEntity {
  id: string;
  customerId: string;
  billingAccountId: string;
  billingAccountName?: string;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
}

export interface CustomerBillingAssignmentInput {
  billingAccountId: string;
  validFrom?: string;
  validTo?: string | null;
}

export function isAssignmentActiveOn(
  assignment: Pick<CustomerBillingAssignmentEntity, 'validFrom' | 'validTo' | 'isActive'>,
  date: string,
): boolean {
  if (!assignment.isActive) return false;
  if (assignment.validFrom > date) return false;
  if (assignment.validTo !== null && assignment.validTo < date) return false;
  return true;
}
