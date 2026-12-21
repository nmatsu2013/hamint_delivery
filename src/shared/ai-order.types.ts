/**
 * AI受注登録でFrontend/Backendが共有する型。
 * このファイルはDOM/Node固有APIに依存させない（ブラウザ・サーバー双方で読み込む）。
 */

export type AiOrderStatus =
  | 'idle'
  | 'running'
  | 'needs_input'
  | 'awaiting_approval'
  | 'submitting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AiOrderLineDraft = {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  orderUnit: string | null;
  pieceQty?: number | null;
  productNote?: string | null;
  unitPrice: number;
};

export type AiOrderDraft = {
  draftId: string;
  customerId: string;
  customerName: string;
  shipToId: string;
  shipToName: string;
  /** 顧客希望（「年内希望」等の自由記述）。日付ではなく経過メモへ保存する。 */
  customerRequestNote?: string;
  note?: string;
  salesRep?: string | null;
  orderChannel: string;
  dealType?: string | null;
  billingNote?: string | null;
  lines: AiOrderLineDraft[];
};

export type AiPurchaseOrderDocumentLineDraft = {
  productName: string;
  productCode?: string | null;
  quantity: number;
  unitPrice: number;
  lineNote?: string | null;
};

/** AIから発注書作成画面へ反映する下書き。DBへの登録は行わない。 */
export type AiPurchaseOrderDocumentDraft = {
  sourcePurchaseOrderNo?: string | null;
  supplierName: string;
  supplierContact?: string | null;
  supplierTel?: string | null;
  orderDate: string;
  shippingDate?: string | null;
  reservationDate?: string | null;
  currency: string;
  recipientCompany?: string | null;
  recipientName?: string | null;
  recipientAddress?: string | null;
  recipientTel?: string | null;
  note?: string | null;
  lines: AiPurchaseOrderDocumentLineDraft[];
};

export type AiOrderChoice = { value: string; label: string };

export type ToolArgsMap = {
  /**
   * AIは担当者が入力した検索語だけを構造化する。
   * 顧客・配送先・商品・単価の照合はブラウザ内で完結し、結果をAIへ返さない。
   */
  prepareOrderDraft: {
    customerKeyword: string;
    shipToKeyword?: string;
    orderChannel: string;
    customerRequestNote?: string;
    lines: Array<{ productKeyword: string; quantity: number }>;
  };
  /** 発注番号だけをAIで抽出し、発注データの取得・発注書化はブラウザ内で行う。 */
  preparePurchaseOrderDocumentDraft: {
    purchaseOrderNo: string;
  };
  askUser: {
    question: string;
    choices?: AiOrderChoice[];
  };
};

export type ToolName = keyof ToolArgsMap;

export type ToolCall = {
  [K in ToolName]: { id: string; name: K; args: ToolArgsMap[K] };
}[ToolName];

export type ToolResult = {
  toolCallId: string;
  ok: boolean;
  data?: unknown;
  errorCode?: string;
  errorMessage?: string;
};

export type AgentNextRequest = {
  requestId: string;
  sessionId?: string;
  revision?: number;
  input?: string;
  results?: ToolResult[];
};

export type AgentNextResponse = {
  sessionId: string;
  revision: number;
  status: AiOrderStatus;
  calls: ToolCall[];
  message?: string;
  done: boolean;
};

export type AiOrderResultsRequest = {
  requestId: string;
  sessionId: string;
  revision: number;
  results: ToolResult[];
};

export type AiOrderCompleteRequest = {
  sessionId: string;
  orderId: string;
  orderNo: string;
};

export type AiOrderCancelRequest = {
  sessionId: string;
};

/** 会話履歴。tool roleはモデル再送用で、画面には表示しない。 */
export type AiChatMessage = {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  createdAt: string;
  /** assistantが要求したTool Call（再送時にtool_callsとして使用） */
  toolCalls?: ToolCall[];
  /** tool roleが応答するTool Call ID */
  toolCallId?: string;
  toolName?: ToolName;
};

export type PendingQuestion = {
  question: string;
  choices?: AiOrderChoice[];
};

/** ブラウザ再読み込み時に復元するセッション情報（機密情報は含めない）。 */
export type AiOrderSessionSnapshot = {
  sessionId: string;
  status: AiOrderStatus;
  revision: number;
  messages: AiChatMessage[];
  draft: AiOrderDraft | null;
  pendingQuestion: PendingQuestion | null;
  orderId: string | null;
  orderNo: string | null;
};

export type AiFeatures = {
  aiOrderEnabled: boolean;
  aiOrderMaxSteps: number;
};

/** 観測済みID（実在する検索結果に含まれたIDのみ下書きに反映する）。 */
export type ObservedIds = {
  customerIds: string[];
  addressIds: string[];
  productIds: string[];
};
