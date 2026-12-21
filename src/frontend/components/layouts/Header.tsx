import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { getAiFeatures } from '../../features/aiOrder/api/aiOrderApi';
import { useAuthStore } from '../../store/authStore';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/todos',
    label: 'タスク一覧',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2Zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1Zm-1.5 14-3.5-3.5 1.41-1.41L10.5 14.17l5.09-5.09L17 10.5 10.5 17Z" />
      </svg>
    ),
  },
  {
    to: '/orders',
    label: '受注',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2Zm10 0c-1.1 0-1.99.9-1.99 2S15.9 22 17 22s2-.9 2-2-.9-2-2-2ZM7.16 14.26l.03-.12L8.1 12h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20.01 3H5.21l-.94-2H1v2h2l3.6 7.59-1.35 2.44C4.52 14.37 5.48 16 7 16h12v-2H7.42c-.14 0-.25-.11-.26-.24Z" />
      </svg>
    ),
  },
  {
    to: '/billing',
    label: '請求・入金',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 2H5c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2Zm-3 9.5h-3v1.5h3v2h-3V18h-2v-3H8v-2h3v-1.5H8v-2h2.25L7.5 5h2.3l2.2 4.1L14.2 5h2.3l-2.75 4.5H16v2Z" />
      </svg>
    ),
  },
  {
    to: '/purchase-orders',
    label: '発注',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4ZM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5Zm13.5-9 1.96 2.5H17V9.5h2.5ZM18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5Z" />
      </svg>
    ),
  },
  {
    to: '/purchase-documents',
    label: '発注書',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6Zm2 16H8v-2h8v2Zm0-4H8v-2h8v2Zm-3-5V3.5L18.5 9H13Z" />
      </svg>
    ),
  },
  {
    to: '/imports',
    label: '輸入',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
      </svg>
    ),
  },
  {
    to: '/customers',
    label: '顧客',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4Zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Z" />
      </svg>
    ),
  },
  {
    to: '/master',
    label: 'マスタ管理',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z" />
      </svg>
    ),
  },
];

const workflowImageUrl = new URL('../../../../help/flow.png', import.meta.url).href;

export function Header() {
  const actor = useAuthStore((state) => state.actor);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);

  // 機能フラグ取得に失敗した場合は安全側（ボタン非表示）に倒す
  const featuresQuery = useQuery({
    queryKey: ['features'],
    queryFn: getAiFeatures,
    staleTime: 60_000,
    retry: false,
  });
  const aiEnabled = featuresQuery.data?.aiOrderEnabled === true;
  const aiOpen = new URLSearchParams(location.search).get('ai') === '1';

  const toggleAi = () => {
    setMenuOpen(false);
    const next = new URLSearchParams(location.search);
    if (aiOpen) {
      next.delete('ai');
    } else {
      next.set('ai', '1');
    }
    const search = next.toString();
    navigate({
      pathname: location.pathname,
      search: search ? `?${search}` : '',
      hash: location.hash,
    });
  };

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!workflowOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWorkflowOpen(false);
    };

    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [workflowOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const openWorkflow = () => {
    setMenuOpen(false);
    setWorkflowOpen(true);
  };

  return (
    <header className={`app-header${menuOpen ? ' menu-open' : ''}`}>
      <span className="brand">受発注管理</span>
      <button
        type="button"
        className="mobile-menu-button"
        aria-expanded={menuOpen}
        aria-controls="main-navigation"
        aria-label={menuOpen ? 'メニューを閉じる' : 'メニューを開く'}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span />
        <span />
        <span />
      </button>
      <nav id="main-navigation" className="app-nav" aria-label="メインメニュー">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="header-user">
        <span>{actor?.name ?? actor?.userId ?? ''}</span>
        <button
          type="button"
          className="header-help"
          onClick={openWorkflow}
          aria-label="ワークフローを表示"
          aria-haspopup="dialog"
          aria-expanded={workflowOpen}
          aria-controls="workflow-dialog"
          title="ワークフローを表示"
        >
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M24 10c-4.1-3.1-9.6-4.7-16.5-4.7A2.5 2.5 0 0 0 5 7.8v27.5c0 1.4 1.1 2.5 2.5 2.5 6.8 0 12.3 1.6 16.5 4.9 4.2-3.3 9.7-4.9 16.5-4.9a2.5 2.5 0 0 0 2.5-2.5V7.8a2.5 2.5 0 0 0-2.5-2.5C33.6 5.3 28.1 6.9 24 10Zm-3 25.6c-3.5-1.7-7.6-2.6-12-2.8V10.4c4.9.2 8.9 1.4 12 3.6v21.6Zm18-2.8c-4.4.2-8.5 1.1-12 2.8V14c3.1-2.2 7.1-3.4 12-3.6v22.4Z" />
          </svg>
          <span>ワークフローを表示</span>
        </button>
        {aiEnabled ? (
          <button
            type="button"
            className={`header-ai${aiOpen ? ' active' : ''}`}
            aria-expanded={aiOpen}
            aria-controls="ai-order-panel"
            onClick={toggleAi}
          >
            AIにお願いする
          </button>
        ) : null}
        <button type="button" className="header-ghost" onClick={handleLogout}>
          ログアウト
        </button>
      </div>
      {workflowOpen ? (
        <div
          className="app-modal-backdrop workflow-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setWorkflowOpen(false);
          }}
        >
          <section
            id="workflow-dialog"
            className="workflow-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="workflow-dialog-title"
          >
            <div className="workflow-modal-header">
              <div>
                <span>ORDER WORKFLOW</span>
                <h2 id="workflow-dialog-title">受発注ワークフロー</h2>
              </div>
              <button
                type="button"
                className="app-modal-close"
                onClick={() => setWorkflowOpen(false)}
                aria-label="ワークフローを閉じる"
              >
                ×
              </button>
            </div>
            <div className="workflow-image-frame">
              <img src={workflowImageUrl} alt="受発注管理システムのワークフロー" />
            </div>
          </section>
        </div>
      ) : null}
    </header>
  );
}
