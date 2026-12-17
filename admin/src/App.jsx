import { useEffect, useState } from 'react';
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
  // 登录后默认视图（2026-12-17）：看板账号（app_metadata.role = 'admin'）默认进「使用分析」，
  // 普通账号默认进「待办」—— 否则普通账号一登录就看到 events 无权限提示。
  const defaultView = user?.app_metadata?.role === 'admin' ? 'analytics' : 'todos';
  // null = 用户还没手动切换过视图，跟随 defaultView
  const [view, setView] = useState(null);
  const activeView = view || defaultView;

  // 换账号登录（logout 后再登录）时清掉上一个账号手动选的视图，重新按角色给默认页
  useEffect(() => {
    setView(null);
  }, [user?.id]);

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
      <Header user={user} view={activeView} onViewChange={setView} />
      <main className="dashboard-body">
        {activeView === 'analytics' ? <Analytics /> : <Dashboard user={user} />}
      </main>
    </div>
  );
}
