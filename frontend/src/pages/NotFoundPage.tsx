import { Link } from 'react-router';
import { Marble } from '../components/Marble';

export function NotFoundPage() {
  return (
    <div className="pagehead not-found">
      <div>
        <h1>Page not found</h1>
        <p>This one rolled off the track. The page does not exist, or it has moved.</p>
        <Link to="/" className="btn btn-primary">
          Go to dashboard
        </Link>
      </div>
      <Marble of="InProgress" size={88} />
    </div>
  );
}
