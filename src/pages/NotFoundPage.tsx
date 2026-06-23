import { useNavigate } from 'react-router-dom';
import { Home, ArrowLeft } from 'lucide-react';
import { Button } from '../components/shared/Button';

interface NotFoundPageProps {
  message?: string;
}

export function NotFoundPage({ message }: NotFoundPageProps) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-2 dark:bg-surface-dark-2 font-sans p-6">
      <div className="text-center max-w-md page-enter">
        <div className="text-7xl mb-6">🔍</div>
        <h1 className="font-sora text-3xl font-extrabold text-gray-900 dark:text-white mb-3">
          {message ? 'Access Denied' : 'Page Not Found'}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
          {message ?? "The page you're looking for doesn't exist or has been moved."}
        </p>
        <div className="flex gap-3 justify-center">
          <Button variant="secondary" icon={<ArrowLeft size={14} />} onClick={() => navigate(-1)}>
            Go Back
          </Button>
          <Button icon={<Home size={14} />} onClick={() => navigate('/')}>
            Home
          </Button>
        </div>
      </div>
    </div>
  );
}
