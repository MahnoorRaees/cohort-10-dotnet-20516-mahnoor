import { useSearchParams } from 'react-router';
import { CategoriesPanel } from './CategoriesPanel';
import { UsersPanel } from './UsersPanel';
import './admin.css';

type Tab = 'users' | 'categories';

export function AdminPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'categories' ? 'categories' : 'users';
  const select = (next: Tab) => setParams(next === 'users' ? {} : { tab: next }, { replace: true });

  return (
    <div className="admin-page">
      <div className="pagehead rise">
        <div>
          <h1>Admin</h1>
          <p>Manage the people who use Taskora and the categories tasks are sorted into.</p>
        </div>
        <div className="seg admin-tabs" role="tablist" aria-label="Admin sections">
          <button
            type="button"
            role="tab"
            id="tab-users"
            aria-selected={tab === 'users'}
            aria-controls="panel-users"
            onClick={() => select('users')}
          >
            Users
          </button>
          <button
            type="button"
            role="tab"
            id="tab-categories"
            aria-selected={tab === 'categories'}
            aria-controls="panel-categories"
            onClick={() => select('categories')}
          >
            Categories
          </button>
        </div>
      </div>
      {tab === 'users' ? (
        <div role="tabpanel" id="panel-users" aria-labelledby="tab-users">
          <UsersPanel />
        </div>
      ) : (
        <div role="tabpanel" id="panel-categories" aria-labelledby="tab-categories">
          <CategoriesPanel />
        </div>
      )}
    </div>
  );
}
