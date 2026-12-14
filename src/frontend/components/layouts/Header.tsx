import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { getAiFeatures } from '../../features/aiOrder/api/aiOrderApi';
import { useAuthStore } from '../../store/authStore';

const NAV_ITEMS = [
  { to: '/todos', label: 'タスク一覧' },
  { to: '/orders', label: '受注' },
  { to: '/billing', label: '請求・入金' },
  { to: '/purchase-orders', label: '発注' },
  { to: '/purchase-documents', label: '発注書' },
  { to: '/imports', label: '輸入' },
  { to: '/customers', label: '顧客・医師' },
  { to: '/master', label: 'マスタ管理' },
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
            {item.label}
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
