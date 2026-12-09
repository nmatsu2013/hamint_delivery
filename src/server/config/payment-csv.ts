export const PAYMENT_CSV_COLUMNS={date:['Date','Transaction Date','取引日'],payerName:['Payer','Payer Name','Name','振込名義'],amount:['Amount','Gross','金額'],currency:['Currency','通貨'],status:['Status','ステータス']} as const;
export const PAYMENT_CSV_STATUS:Record<string,'paid'|'hold_normal'>={COMPLETED:'paid',PAID:'paid','完了':'paid',PENDING:'hold_normal','ON HOLD':'hold_normal','保留':'hold_normal'};
