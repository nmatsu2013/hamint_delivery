/**
 * DeepSeekへ送信するTool定義（allowlist）。
 * ここに無いToolはServiceで拒否する。
 */
export const AI_ORDER_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'inspectBusinessSchema',
      description:
        '業務DBのテーブルと列を確認する。受注、発注、請求、入金、輸入、配送、顧客、商品、見積、タスク等の検索・集計前に必要なテーブルを確認する。',
      parameters: {
        type: 'object',
        properties: {
          table: { type: 'string', maxLength: 100, description: '確認したいテーブル名。省略時は全業務テーブルの概要' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'queryBusinessDatabase',
      description:
        '業務DBを読み取り専用SQLで検索・件数集計・合計・グループ集計する。SELECTまたは読み取り専用WITHだけを使用する。値は$1等のプレースホルダーとparamsで渡す。',
      parameters: {
        type: 'object',
        properties: {
          sql: { type: 'string', minLength: 1, maxLength: 8000, description: 'SELECTまたは読み取り専用WITH文。結果は最大100行' },
          params: {
            type: 'array',
            maxItems: 50,
            items: { type: ['string', 'number', 'boolean', 'null'] },
            description: '$1から順に割り当てる値',
          },
        },
        required: ['sql'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchCustomers',
      description:
        '顧客（クリニック）を名称・カナ・別名・顧客コードで検索する。候補が複数ならaskUserで選ばせる。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', minLength: 1, maxLength: 100, description: '検索語' },
          limit: { type: 'integer', minimum: 1, maximum: 20, description: '最大件数（既定20）' },
        },
        required: ['keyword'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCustomerAddresses',
      description:
        '顧客の配送先一覧を取得する。isDefault=trueが1件だけなら自動選択してよい。それ以外は確認する。',
      parameters: {
        type: 'object',
        properties: {
          customerId: { type: 'string', description: 'searchCustomersで取得した顧客ID' },
        },
        required: ['customerId'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchProducts',
      description:
        '商品を商品コード・商品名（日英韓）・型番・規格備考で検索する。在庫の有無は分からない。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', minLength: 1, maxLength: 100, description: '検索語' },
          limit: { type: 'integer', minimum: 1, maximum: 20, description: '最大件数（既定20）' },
        },
        required: ['keyword'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getPrice',
      description: '顧客別単価を取得する。金額を推測してはいけない。',
      parameters: {
        type: 'object',
        properties: {
          customerId: { type: 'string', description: '顧客ID' },
          productId: { type: 'string', description: '商品ID' },
        },
        required: ['customerId', 'productId'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fillOrderForm',
      description:
        '顧客・配送先・商品・数量・単位・受注方法がすべて確定したときだけ呼び出す。' +
        'customerId/shipToId/productIdは検索結果に存在するIDのみ使う。単価はgetPriceの結果のみ使う。',
      parameters: {
        type: 'object',
        properties: {
          customerId: { type: 'string' },
          customerName: { type: 'string' },
          shipToId: { type: 'string' },
          shipToName: { type: 'string' },
          requestedDate: { type: 'string', description: 'YYYY-MM-DD' },
          note: { type: 'string', maxLength: 2000 },
          salesRep: { type: ['string', 'null'], maxLength: 100 },
          orderChannel: { type: 'string', minLength: 1, maxLength: 100 },
          dealType: { type: ['string', 'null'], maxLength: 100 },
          billingNote: { type: ['string', 'null'], maxLength: 2000 },
          lines: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
            items: {
              type: 'object',
              properties: {
                productId: { type: 'string' },
                productCode: { type: 'string' },
                productName: { type: 'string' },
                quantity: { type: 'integer', minimum: 1, maximum: 999999 },
                orderUnit: { type: ['string', 'null'], maxLength: 50 },
                pieceQty: { type: ['integer', 'null'], minimum: 0 },
                productNote: { type: ['string', 'null'], maxLength: 1000 },
                unitPrice: { type: 'number', minimum: 0 },
              },
              required: [
                'productId',
                'productCode',
                'productName',
                'quantity',
                'orderUnit',
                'unitPrice',
              ],
              additionalProperties: false,
            },
          },
        },
        required: [
          'customerId',
          'customerName',
          'shipToId',
          'shipToName',
          'orderChannel',
          'lines',
        ],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fillPurchaseOrderDocumentForm',
      description:
        '発注書作成画面の左側フォームへ、既存発注データを下書きとして反映する。' +
        '発注番号をinspectBusinessSchemaとqueryBusinessDatabaseで確認した後だけ呼び出す。' +
        'purchase_orders.promised_dateはshippingDateへ、発注明細の商品名・商品コード・数量・仕入単価はlinesへ設定する。DBへの登録は行わない。',
      parameters: {
        type: 'object',
        properties: {
          sourcePurchaseOrderNo: { type: ['string', 'null'], maxLength: 100, description: '参照元の発注番号' },
          supplierName: { type: 'string', minLength: 1, maxLength: 300 },
          supplierContact: { type: ['string', 'null'], maxLength: 300 },
          supplierTel: { type: ['string', 'null'], maxLength: 100 },
          orderDate: { type: 'string', description: 'YYYY-MM-DD' },
          shippingDate: { type: ['string', 'null'], description: '納期予定または出荷予定。YYYY-MM-DD' },
          reservationDate: { type: ['string', 'null'], description: '納品希望日。YYYY-MM-DD' },
          currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          recipientCompany: { type: ['string', 'null'], maxLength: 300 },
          recipientName: { type: ['string', 'null'], maxLength: 300 },
          recipientAddress: { type: ['string', 'null'], maxLength: 1000 },
          recipientTel: { type: ['string', 'null'], maxLength: 100 },
          note: { type: ['string', 'null'], maxLength: 2000 },
          lines: {
            type: 'array',
            minItems: 1,
            maxItems: 15,
            items: {
              type: 'object',
              properties: {
                productName: { type: 'string', minLength: 1, maxLength: 500 },
                productCode: { type: ['string', 'null'], maxLength: 200 },
                quantity: { type: 'number', exclusiveMinimum: 0, maximum: 999999999 },
                unitPrice: { type: 'number', minimum: 0, maximum: 1000000000000 },
                lineNote: { type: ['string', 'null'], maxLength: 1000 },
              },
              required: ['productName', 'quantity', 'unitPrice'],
              additionalProperties: false,
            },
          },
        },
        required: ['supplierName', 'orderDate', 'currency', 'lines'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'askUser',
      description:
        '顧客・商品・配送先・数量・単位・受注方法に曖昧さがある場合に、担当者へ質問する。候補があればchoicesに列挙する。',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string', minLength: 1, maxLength: 1000 },
          choices: {
            type: 'array',
            maxItems: 20,
            items: {
              type: 'object',
              properties: {
                value: { type: 'string', minLength: 1, maxLength: 200 },
                label: { type: 'string', minLength: 1, maxLength: 200 },
              },
              required: ['value', 'label'],
              additionalProperties: false,
            },
          },
        },
        required: ['question'],
        additionalProperties: false,
      },
    },
  },
] as const;
