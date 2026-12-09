import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolationError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  CreateImportApplicationInput,
  ImportApplicationEntity,
  UpdateImportApplicationStatusInput,
} from '../domain/entities/import-application.entity.js';
import { CUSTOMS_STATUS_CODE, IMPORT_APPLICATION_STATUS, MHLW_STATUS_CODE } from '../domain/entities/status.js';
import { normalizeImportApplicationStatus } from '../domain/entities/status-mapper.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { clampPageSize, parseOffset } from '../config/constants.js';
import { dateStringToUtcDate, isValidDateString, todayInTokyo } from '../config/date.js';
import { ensureFound } from './service-support.js';

export interface ImportApplicationListQuery {
  status?: string;
  limit?: number;
  offset?: number;
}

export class ImportApplicationService {
  constructor(private readonly uow: IUnitOfWork) {}

  async list(query: ImportApplicationListQuery) {
    const limit = clampPageSize(query.limit);
    const offset = parseOffset(query.offset);
    const status = query.status ? normalizeImportApplicationStatus(query.status) : undefined;
    const result = await this.uow.repos.importApplications.list({ status, limit, offset });
    return { ...result, limit, offset };
  }

  async getDetail(id: string): Promise<ImportApplicationEntity> {
    return ensureFound(await this.uow.repos.importApplications.findById(id), '輸入申請', id);
  }

  async create(
    input: CreateImportApplicationInput,
    actor: Actor,
  ): Promise<ImportApplicationEntity> {
    if (input.appliedDate && !isValidDateString(input.appliedDate)) {
      throw new ValidationError('申請日の形式が不正です');
    }
    if (input.carrierSubmittedDate && !isValidDateString(input.carrierSubmittedDate)) {
      throw new ValidationError('輸送業者へ薬監提出日の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      ensureFound(
        await repos.purchaseOrders.findById(input.purchaseOrderId),
        '発注',
        input.purchaseOrderId,
      );
      const existing = await repos.importApplications.findByPurchaseOrderId(
        input.purchaseOrderId,
      );
      if (existing) {
        throw new BusinessRuleViolationError(
          `発注には既に輸入申請 ${existing.applicationNo} が存在します`,
        );
      }
      const applicationId = randomUUID();
      const documents = (
        input.documents ?? [
          { documentName: 'インボイス', submittedDate: input.appliedDate },
          { documentName: 'パッキングリスト', submittedDate: input.appliedDate },
        ]
      ).map((document) => ({
        id: randomUUID(),
        applicationId,
        documentName: document.documentName,
        filePath: document.filePath ?? null,
        submittedDate: document.submittedDate ?? null,
        isActive: true,
      }));
      const application: ImportApplicationEntity = {
        id: applicationId,
        applicationNo: await repos.importApplications.generateApplicationNo(
          dateStringToUtcDate(input.appliedDate ?? todayInTokyo()),
        ),
        purchaseOrderId: input.purchaseOrderId,
        applicationType: input.applicationType ?? '輸入申請（種別は要確認）',
        appliedDate: input.appliedDate ?? null,
        status: input.appliedDate
          ? IMPORT_APPLICATION_STATUS.APPLIED
          : IMPORT_APPLICATION_STATUS.PREPARING,
        confirmedDate: null,
        assigneeId: input.assigneeId ?? actor.id,
        note: input.note ?? null,
        customsBroker: input.customsBroker ?? null,
        importPermitDate: null,
        declarationNo: null,
        mhlwApplicationNo: input.mhlwApplicationNo ?? null,
        carrierSubmittedDate: input.carrierSubmittedDate ?? null,
        awbNo: input.awbNo?.trim() || null,
        mhlwStatus: input.appliedDate ? '申請済' : '申請準備中',
        permitReturnedDate: null,
        mhlwNote: null,
        customsStatus: '未着手',
        customsNote: null,
        taxableValue: null,
        dutyTotal: null,
        importConsumptionTax: null,
        customsFee: null,
        otherCosts: null,
        currency: 'JPY',
        isActive: true,
        documents,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await repos.importApplications.save(application);
      return ensureFound(
        await repos.importApplications.findById(applicationId),
        '輸入申請',
        applicationId,
      );
    }, actor);
  }

  async updateStatus(
    id: string,
    input: UpdateImportApplicationStatusInput,
    actor: Actor,
  ): Promise<ImportApplicationEntity> {
    const legacyStatus = input.status ? normalizeImportApplicationStatus(input.status) : undefined;
    if (input.confirmedDate && !isValidDateString(input.confirmedDate)) {
      throw new ValidationError('確認完了日の形式が不正です');
    }
    if (input.importPermitDate && !isValidDateString(input.importPermitDate)) {
      throw new ValidationError('輸入許可日の形式が不正です');
    }
    if (input.carrierSubmittedDate && !isValidDateString(input.carrierSubmittedDate)) {
      throw new ValidationError('輸送業者へ薬監提出日の形式が不正です');
    }
    return this.uow.run(async (repos) => {
      const current = ensureFound(await repos.importApplications.findById(id), '輸入申請', id);
      const mhlwStatus = input.mhlwStatus ?? input.status;
      const mhlwOption = mhlwStatus
        ? await repos.options.findByValue('mhlw_status', mhlwStatus)
        : null;
      if (mhlwStatus && !mhlwOption) throw new ValidationError('選べない状態です');
      const customsOption = input.customsStatus
        ? await repos.options.findByValue('customs_status', input.customsStatus)
        : null;
      if (input.customsStatus && !customsOption) throw new ValidationError('選べない状態です');
      if (mhlwOption?.code === MHLW_STATUS_CODE.APPLIED) {
        const shipment = await repos.shipments.findByPurchaseOrderId(current.purchaseOrderId);
        if (!(input.awbNo?.trim() || current.awbNo || shipment?.blAwbNo)) {
          throw new BusinessRuleViolationError('AWB（航空運送状番号）を入力してください');
        }
      }
      if (customsOption && customsOption.code !== CUSTOMS_STATUS_CODE.NOT_STARTED) {
        const effectiveMhlw = mhlwOption ?? await repos.options.findByValue('mhlw_status', current.mhlwStatus);
        if (effectiveMhlw?.code !== MHLW_STATUS_CODE.CONFIRMED) {
          throw new BusinessRuleViolationError('許可証の返送がまだです');
        }
      }
      const today = todayInTokyo();
      const derivedLegacyStatus = mhlwOption
        ? mhlwOption.code === MHLW_STATUS_CODE.CONFIRMED
          ? IMPORT_APPLICATION_STATUS.APPROVED
          : [MHLW_STATUS_CODE.RETURNED, MHLW_STATUS_CODE.DEFICIENT].includes(mhlwOption.code as typeof MHLW_STATUS_CODE.RETURNED)
            ? IMPORT_APPLICATION_STATUS.REJECTED
            : mhlwOption.code === MHLW_STATUS_CODE.PREPARING
              ? IMPORT_APPLICATION_STATUS.PREPARING
              : IMPORT_APPLICATION_STATUS.APPLIED
        : legacyStatus;
      await repos.importApplications.updateStatus(
        id,
        {
          ...input,
          status: derivedLegacyStatus,
          awbNo: input.awbNo?.trim() || undefined,
          mhlwStatus: mhlwOption?.value,
          customsStatus: customsOption?.value,
          permitReturnedDate: input.permitReturnedDate ??
            (mhlwOption?.code === MHLW_STATUS_CODE.CONFIRMED && !current.permitReturnedDate ? today : undefined),
          carrierSubmittedDate: input.carrierSubmittedDate ??
            (customsOption?.code === CUSTOMS_STATUS_CODE.DOCS_SENT && !current.carrierSubmittedDate ? today : undefined),
          importPermitDate: input.importPermitDate ??
            (customsOption?.code === CUSTOMS_STATUS_CODE.CLEARED && !current.importPermitDate ? today : undefined),
          confirmedDate:
            input.confirmedDate ??
            (legacyStatus === IMPORT_APPLICATION_STATUS.APPROVED ? today : undefined),
        },
        actor.id,
      );
      return ensureFound(await repos.importApplications.findById(id), '輸入申請', id);
    }, actor);
  }
}
