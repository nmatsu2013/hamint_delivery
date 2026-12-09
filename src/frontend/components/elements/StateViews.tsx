import { useEffect, useRef } from 'react';
import { ApiError } from '../../lib/apiClient';

export function LoadingState({ label = '読み込み中です…' }: { label?: string }) {
  return <div className="loading-state">{label}</div>;
}

export function EmptyState({ label = 'データがありません' }: { label?: string }) {
  return <div className="empty-state">{label}</div>;
}

export function ErrorAlert({ error }: { error: unknown }) {
  const message = errorMessage(error);
  return <div className="alert alert-error">{message}</div>;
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
  }
  return message;
}

export function ErrorToast({ error, onDismiss }: { error: unknown; onDismiss?: () => void }) {
  const message = errorMessage(error);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    const timer = window.setTimeout(() => dismissRef.current?.(), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);
  return <div className="app-error-toast" role="alert" aria-live="assertive"><span className="app-error-toast-icon" aria-hidden="true">!</span><span>{message}</span><button type="button" onClick={() => dismissRef.current?.()} aria-label="エラー通知を閉じる">×</button></div>;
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
