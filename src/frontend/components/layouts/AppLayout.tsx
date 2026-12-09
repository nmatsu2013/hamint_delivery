import { Outlet, useSearchParams } from 'react-router-dom';
import { AiOrderPanel } from '../../features/aiOrder/components/AiOrderPanel';
import { Header } from './Header';

export function AppLayout() {
  const [searchParams, setSearchParams] = useSearchParams();
  const aiOpen = searchParams.get('ai') === '1';
  const closeAiPanel = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('ai');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="app-shell">
      <Header />
      <div className="app-ai-workspace" data-ai-open={aiOpen}>
        <div className="app-page-content">
          <Outlet />
        </div>
        {aiOpen ? <AiOrderPanel onClose={closeAiPanel} /> : null}
      </div>
    </div>
  );
}
