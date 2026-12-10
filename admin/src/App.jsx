import { useState } from 'react';
import { useAuth } from './auth/AuthContext.jsx';
import LoginPage from './components/LoginPage.jsx';
import Dashboard from './components/Dashboard.jsx';
import Analytics from './components/Analytics.jsx';
import Header from './components/Header.jsx';

/**
 * 应用外壳：登录门 + 视图切换（待办 / 使用分析）。
 *
 * 为什么把 Header 提到这一层：两个视图要用同一个头部和导航，
 * 留在 Dashboard 里会逼着 Analytics 再抄一份（或者嵌套出两个 header）。
 */
export default function App() {
  const { user, loading } = useAuth();
  const [view, setView] = useState('todos');

  if (loading) {
    return (
      <div className="app-loading" data-testid="app-loading">
        加载中…
      </div>
    );
  }

  if (!user) return <LoginPage />;

  return (
    <div className="dashboard">
      <Header user={user} view={view} onViewChange={setView} />
      <main className="dashboard-body">
        {view === 'analytics' ? <Analytics /> : <Dashboard user={user} />}
      </main>
    </div>
  );
}
