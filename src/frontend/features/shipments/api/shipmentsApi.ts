import { api } from '../../../lib/apiClient';
import type {
  CreateDirectShipmentPayload,
  CreateDomesticShipmentPayload,
  CreateInternationalShipmentPayload,
  DeliverySchedule,
  ListResponse,
  Shipment,
  ShipmentSummary,
  UpdateShipmentPayload,
} from '../../../types/api';

export function getShipments(params: { direction?: string; limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams();
  if (params.direction) query.set('direction', params.direction);
  if (params.limit) query.set('limit', String(params.limit));
  if (params.offset) query.set('offset', String(params.offset));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return api.get<ListResponse<ShipmentSummary>>(`/shipments${suffix}`);
}

export function getShipment(id: string) {
  return api.get<Shipment>(`/shipments/${id}`);
}

export function getDeliverySchedule(customerId: string, dateFrom: string, dateTo: string) {
  const query = new URLSearchParams({ customerId, dateFrom, dateTo });
  return api.get<{
    items: DeliverySchedule[];
    customerId: string;
    dateFrom: string;
    dateTo: string;
  }>(`/shipments/schedule?${query.toString()}`);
}

export function createInternationalShipment(payload: CreateInternationalShipmentPayload) {
  return api.post<Shipment>('/shipments/international', payload);
}

export function createDomesticShipment(payload: CreateDomesticShipmentPayload) {
  return api.post<{ shipment: Shipment; alreadyProcessed: boolean }>(
    '/shipments/domestic',
    payload,
  );
}

export function createDirectShipment(payload: CreateDirectShipmentPayload) {
  return api.post<Shipment>('/shipments/direct', payload);
}

export function updateShipment(id: string, payload: UpdateShipmentPayload) {
  return api.patch<Shipment>(`/shipments/${id}`, payload);
}

export function markShipmentDelivered(id: string, deliveredDate: string) {
  return api.patch<Shipment>(`/shipments/${id}/delivered`, { deliveredDate });
}

export function correctShipmentDeliveredDate(id: string, deliveredDate: string, reason: string) {
  return api.patch<Shipment>(`/shipments/${id}/delivered-date`, { deliveredDate, reason });
}
