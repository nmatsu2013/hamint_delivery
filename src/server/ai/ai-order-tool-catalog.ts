/**
 * DeepSeekへ送信する最小Tool allowlist。
 * DBのスキーマ、SQL、検索結果、ID、単価、住所はモデルへ渡さない。
 */
export const AI_ORDER_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'prepareOrderDraft',
      description:
        '担当者の入力に顧客、商品、数量、受注方法が揃った場合に、入力中の検索語だけを使って受注下書きの照合を依頼する。DB検索と単価解決は端末側で行われ、結果はAIへ返されない。登録は行わない。',
      parameters: {
        type: 'object',
        properties: {
          customerKeyword: { type: 'string', minLength: 1, maxLength: 100, description: '担当者が入力した顧客名または顧客コード' },
          shipToKeyword: { type: 'string', minLength: 1, maxLength: 100, description: '担当者が入力した配送先名。未指定なら省略' },
          orderChannel: { type: 'string', minLength: 1, maxLength: 100, description: '担当者が入力した受注方法。指定がなければ「その他」' },
          customerRequestNote: { type: 'string', maxLength: 500, description: '担当者が入力した納期希望。個人情報や住所を含めない' },
          lines: {
            type: 'array', minItems: 1, maxItems: 50,
            items: {
              type: 'object',
              properties: {
                productKeyword: { type: 'string', minLength: 1, maxLength: 100, description: '担当者が入力した商品名、商品コードまたは型番' },
                quantity: { type: 'integer', minimum: 1, maximum: 999999 },
              },
              required: ['productKeyword', 'quantity'],
              additionalProperties: false,
            },
          },
        },
        required: ['customerKeyword', 'orderChannel', 'lines'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'preparePurchaseOrderDocumentDraft',
      description:
        '担当者が発注書作成画面で発注番号を指定した場合に、その番号を使って発注書フォームへの反映を依頼する。発注データの取得とフォーム反映は端末側で行われ、内容はAIへ返されない。保存は行わない。',
      parameters: {
        type: 'object',
        properties: {
          purchaseOrderNo: { type: 'string', minLength: 1, maxLength: 100, description: '担当者が入力した発注番号' },
        },
        required: ['purchaseOrderNo'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'askUser',
      description: '担当者入力に顧客名、商品名、数量または受注方法が不足している場合だけ質問する。DB由来の候補は列挙しない。',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string', minLength: 1, maxLength: 1000 },
          choices: {
            type: 'array', maxItems: 20,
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
