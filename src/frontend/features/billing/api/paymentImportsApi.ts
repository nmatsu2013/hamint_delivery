import {api} from '../../../lib/apiClient';
export interface PaymentImportRow{id:string;rowNo:number;transactionDate:string|null;payerName:string;amount:number;currency:string;externalStatus:string|null;matchStatus:string;matchedCustomerId:string|null;matchedInvoiceId:string|null;}
export interface PaymentImportBatch{id:string;fileName:string;rowCount:number;rows:PaymentImportRow[];}
export const importPayments=(fileName:string,csvText:string)=>api.post<PaymentImportBatch>('/payment-imports',{fileName,csvText});
export const applyPayment=(batchId:string,rowId:string,invoiceId:string,toStatus:string)=>api.post(`/payment-imports/${batchId}/rows/${rowId}/apply`,{invoiceId,toStatus});
export const ignorePayment=(batchId:string,rowId:string)=>api.post(`/payment-imports/${batchId}/rows/${rowId}/ignore`,{});
