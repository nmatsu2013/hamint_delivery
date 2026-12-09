import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/apiClient';

export function LoadingState({ label = '読み込み中です…' }: { label?: string }) {
  return <div className="loading-state">{label}</div>;
}

export function EmptyState({ label = 'データがありません' }: { label?: string }) {
  return <div className="empty-state">{label}</div>;
}

export function ErrorAlert({ error }: { error: unknown }) {
  return <ErrorToast error={error} />;
}

function errorMessage(error: unknown): string {
  let message = 'エラーが発生しました';
  if (error instanceof ApiError) {
    message = error.message;
    if (error.details) {
      message += `（${JSON.stringify(error.details)}）`;
    }
  } else if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === 'string' && error.trim()) {
    message = error;
  }
  return message;
}

export function ErrorToast({ error, onDismiss }: { error: unknown; onDismiss?: () => void }) {
  const message = errorMessage(error);
  const [visible, setVisible] = useState(true);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    setVisible(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
      dismissRef.current?.();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [error, message]);
  if (!visible) return null;
  const dismiss = () => {
    setVisible(false);
    dismissRef.current?.();
  };
  return <div className="app-error-toast" role="alert" aria-live="assertive"><span className="app-error-toast-icon" aria-hidden="true">!</span><span>{message}</span><button type="button" onClick={dismiss} aria-label="エラー通知を閉じる">×</button></div>;
}

export function SuccessAlert({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    const timer = window.setTimeout(() => dismissRef.current?.(), 3600);
    return () => window.clearTimeout(timer);
  }, [message]);
  return <div className="app-success-toast" role="status" aria-live="polite"><span className="app-success-toast-icon" aria-hidden="true">✓</span><span>{message}</span><button type="button" onClick={() => dismissRef.current?.()} aria-label="通知を閉じる">×</button></div>;
}
