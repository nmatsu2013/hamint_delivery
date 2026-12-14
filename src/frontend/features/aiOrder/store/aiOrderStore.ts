import { create } from 'zustand';
import type {
  AiChatMessage,
  AiOrderDraft,
  AiPurchaseOrderDocumentDraft,
  AiOrderSessionSnapshot,
  AiOrderStatus,
  PendingQuestion,
} from '../../../../shared/ai-order.types';

/** セッションIDだけをsessionStorageに保持する（会話本文・下書きは保持しない）。 */
export const AI_ORDER_SESSION_KEY = 'hamint-ai-order-session-id';

export function readAiOrderSessionId(): string | null {
  try {
    return window.sessionStorage.getItem(AI_ORDER_SESSION_KEY);
  } catch {
    return null;
  }
}

export function writeAiOrderSessionId(sessionId: string | null): void {
  try {
    if (sessionId) {
      window.sessionStorage.setItem(AI_ORDER_SESSION_KEY, sessionId);
    } else {
      window.sessionStorage.removeItem(AI_ORDER_SESSION_KEY);
    }
  } catch {
    // sessionStorageが使えない環境では復元しない
  }
}

interface AiOrderState {
  sessionId: string | null;
  revision: number;
  status: AiOrderStatus;
  messages: AiChatMessage[];
  draft: AiOrderDraft | null;
  pendingQuestion: PendingQuestion | null;
  error: string | null;
  activeRequestId: string | null;
  orderId: string | null;
  orderNo: string | null;
  setSession: (sessionId: string, revision: number) => void;
  setRevision: (revision: number) => void;
  hydrate: (snapshot: AiOrderSessionSnapshot) => void;
  setStatus: (status: AiOrderStatus) => void;
  appendMessage: (message: AiChatMessage) => void;
  setDraft: (draft: AiOrderDraft | null) => void;
  setPendingQuestion: (question: PendingQuestion | null) => void;
  setError: (error: string | null) => void;
  setActiveRequestId: (requestId: string | null) => void;
  setOrderResult: (orderId: string | null, orderNo: string | null) => void;
  reset: () => void;
}

const INITIAL = {
  sessionId: null,
  revision: 0,
  status: 'idle' as AiOrderStatus,
  messages: [] as AiChatMessage[],
  draft: null,
  pendingQuestion: null,
  error: null,
  activeRequestId: null,
  orderId: null,
  orderNo: null,
};

export const useAiOrderStore = create<AiOrderState>()((set) => ({
  ...INITIAL,
  setSession: (sessionId, revision) => {
    writeAiOrderSessionId(sessionId);
    set({ sessionId, revision });
  },
  setRevision: (revision) => set({ revision }),
  hydrate: (snapshot) => {
    writeAiOrderSessionId(snapshot.sessionId);
    set({
      sessionId: snapshot.sessionId,
      revision: snapshot.revision,
      status: snapshot.status,
      messages: snapshot.messages,
      draft: snapshot.draft,
      pendingQuestion: snapshot.pendingQuestion,
      orderId: snapshot.orderId,
      orderNo: snapshot.orderNo,
      error: null,
    });
  },
  setStatus: (status) => set({ status }),
  appendMessage: (message) => set((state) => ({ messages: [...state.messages, message] })),
  setDraft: (draft) => set({ draft }),
  setPendingQuestion: (pendingQuestion) => set({ pendingQuestion }),
  setError: (error) => set({ error }),
  setActiveRequestId: (activeRequestId) => set({ activeRequestId }),
  setOrderResult: (orderId, orderNo) => set({ orderId, orderNo }),
  reset: () => {
    writeAiOrderSessionId(null);
    set({ ...INITIAL });
  },
}));

interface AiOrderHandoffState {
  draft: AiOrderDraft | null;
  setDraft: (draft: AiOrderDraft) => void;
  clear: () => void;
}

/** AI下書きを手動フォームへ引き継ぐ一時store（URL・Web Storageには載せない）。 */
export const useAiOrderHandoffStore = create<AiOrderHandoffState>()((set) => ({
  draft: null,
  setDraft: (draft) => set({ draft }),
  clear: () => set({ draft: null }),
}));

interface AiPurchaseOrderDocumentHandoffState {
  draft: AiPurchaseOrderDocumentDraft | null;
  setDraft: (draft: AiPurchaseOrderDocumentDraft) => void;
  clear: () => void;
}

/** AIが取得した既存発注データを、表示中の発注書フォームへ渡す一時store。 */
export const useAiPurchaseOrderDocumentHandoffStore =
  create<AiPurchaseOrderDocumentHandoffState>()((set) => ({
    draft: null,
    setDraft: (draft) => set({ draft }),
    clear: () => set({ draft: null }),
  }));
