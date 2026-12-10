import { useAuth } from '../auth/AuthContext.jsx';

/**
 * 头部：标题 + 视图导航（待办 / 使用分析）+ 当前账号 + 退出。
 *
 * view / onViewChange 是可选 props —— 不传时只渲染标题与账号区（保持向后兼容）。
 */
export default function Header({ user, view = 'todos', onViewChange }) {
  const { logout } = useAuth();
  const name =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.username ||
    user?.email ||
    '用户';

  return (
    <header className="header" data-testid="header">
      <h1 className="app-title" data-testid="app-title">
        有爱待办 · 管理后台
      </h1>

      {onViewChange && (
        <nav className="header-nav" data-testid="header-nav">
          <button
            type="button"
            className={`btn btn-ghost${view === 'todos' ? ' is-active' : ''}`}
            data-testid="nav-todos"
            onClick={() => onViewChange('todos')}
          >
            待办
          </button>
          <button
            type="button"
            className={`btn btn-ghost${view === 'analytics' ? ' is-active' : ''}`}
            data-testid="nav-analytics"
            onClick={() => onViewChange('analytics')}
          >
            使用分析
          </button>
        </nav>
      )}

      <div className="header-right">
        <span className="current-user" data-testid="current-user">
          {name}
        </span>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="logout-button"
          onClick={logout}
        >
          退出登录
        </button>
      </div>
    </header>
  );
}
