import clsx from 'clsx';
import type { ReactNode } from 'react';

type BadgeVariant = 'live' | 'draft' | 'ended' | 'flag' | 'blue' | 'purple' | 'amber' | 'green' | 'red' | 'gray';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

const variantMap: Record<BadgeVariant, string> = {
  live:   'badge-live',
  draft:  'badge-draft',
  ended:  'badge-ended',
  flag:   'badge-flag',
  blue:   'badge-blue',
  purple: 'badge bg-purple-50 text-purple-600 border border-purple-200 dark:bg-purple-900/20 dark:text-purple-400',
  amber:  'badge bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400',
  green:  'badge bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/20 dark:text-green-400',
  red:    'badge bg-red-50 text-red-600 border border-red-200 dark:bg-red-900/20 dark:text-red-400',
  gray:   'badge bg-gray-100 text-gray-500 border border-gray-200 dark:bg-gray-800 dark:text-gray-400',
};

export function Badge({ variant = 'gray', children, dot, className }: BadgeProps) {
  return (
    <span className={clsx(variantMap[variant], className)}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse-dot" />}
      {children}
    </span>
  );
}
