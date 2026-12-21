import type { BillingCycle } from './status.js';

export interface CustomerEntity {
  id: string;
  customerCode: string;
  clinicName: string;
  clinicNameKana: string | null;
  postalCode: string;
  address: string;
  tel: string | null;
  fax: string | null;
  email: string | null;
  closingDay: number | null;
  paymentTerms: string | null;
  licenseInfo: string | null;
  note: string | null;
  customerSymbol: string | null;
  region: string | null;
  transferName: string | null;
  billingCycle: BillingCycle;
  /** 上位の医療法人（任意。移行期間中はNULLを許容） */
  medicalCorporationId?: string | null;
  medicalCorporationName?: string | null;
  /** 代表医師（医師0件はNULL） */
  representativeDoctorId?: string | null;
  /** 現在有効な請求先割当から解決した請求先 */
  billingAccountId?: string | null;
  billingAccountName?: string | null;
  isActive: boolean;
}

export interface CustomerAddressEntity {
  id: string;
  customerId: string;
  shipToName: string;
  postalCode: string;
  address: string;
  recipient: string | null;
  tel: string;
  deliveryNote: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export type CustomerAliasKind = 'ja' | 'en' | 'kana' | 'variant' | 'transfer';
export interface CustomerNameAliasEntity {
  id: string; customerId: string; alias: string; aliasNormalized: string;
  aliasKind: CustomerAliasKind; isActive: boolean;
}
export interface CustomerSearchResult extends CustomerEntity {
  matchedAlias: string | null;
  matchedAliasKind: CustomerAliasKind | null;
}

export type ProfileImageType = 'profile' | 'credential' | 'document';

export interface ProfileImageEntity {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  imageType?: ProfileImageType;
  createdAt: string;
}

export interface CustomerInformationHistoryEntity {
  id: string;
  customerId: string;
  clinicName: string;
  postalCode: string;
  address: string;
  tel: string | null;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInformationValues {
  clinicName: string;
  postalCode: string;
  address: string;
  tel: string | null;
}

export interface DoctorInformationHistoryEntity {
  id: string;
  doctorId: string;
  displayName: string;
  address: string | null;
  tel: string | null;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorInformationValues {
  displayName: string;
  address: string | null;
  tel: string | null;
}

export interface CustomerAddressInput {
  shipToName: string;
  postalCode: string;
  address: string;
  recipient?: string | null;
  tel: string;
  deliveryNote?: string | null;
  isDefault?: boolean;
}

export interface DoctorEntity {
  id: string;
  customerId: string;
  customerName?: string;
  displayName: string;
  displayNameKana: string | null;
  department: string | null;
  email: string | null;
  tel: string | null;
  birthDate: string | null;
  gender: 'male' | 'female' | 'other' | 'undisclosed' | null;
  address: string | null;
  profile: string | null;
  affiliations: string | null;
  qualifications: string | null;
  specialty: string | null;
  treatmentStyle: string | null;
  message: string | null;
  employeeIdentifier: string | null;
  employeeNumber: string | null;
  /** 医師免許番号 */
  medicalLicenseNo: string | null;
  status: string;
  isActive: boolean;
  images: ProfileImageEntity[];
}
