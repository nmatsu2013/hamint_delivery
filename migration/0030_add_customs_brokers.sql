-- 輸入申請で利用する主要な国際輸送・通関業者をマスタへ登録する。
BEGIN;

INSERT INTO customs_brokers (
  broker_code,
  broker_name,
  contact_name,
  tel,
  email,
  address,
  note,
  is_active
)
VALUES
  (
    'CB002',
    'DHL',
    'DHL 通関担当',
    '03-0000-0001',
    'customs-dhl@example.com',
    '東京都千代田区丸の内1-1-1',
    '連絡先情報はダミーです',
    true
  ),
  (
    'CB003',
    'FedEx',
    'FedEx 通関担当',
    '03-0000-0002',
    'customs-fedex@example.com',
    '東京都中央区日本橋1-1-1',
    '連絡先情報はダミーです',
    true
  ),
  (
    'CB004',
    'UPS',
    'UPS 通関担当',
    '03-0000-0003',
    'customs-ups@example.com',
    '東京都港区芝公園1-1-1',
    '連絡先情報はダミーです',
    true
  )
ON CONFLICT (broker_code) DO UPDATE
SET broker_name = EXCLUDED.broker_name,
    contact_name = EXCLUDED.contact_name,
    tel = EXCLUDED.tel,
    email = EXCLUDED.email,
    address = EXCLUDED.address,
    note = EXCLUDED.note,
    is_active = EXCLUDED.is_active;

COMMIT;
