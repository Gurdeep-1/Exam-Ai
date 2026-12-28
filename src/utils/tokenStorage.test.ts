import { describe, it, expect, beforeEach } from 'vitest';
import { tokenStorage } from './tokenStorage';
import type { User } from '../types';

const mockUser: User = {
  id: 'student-1',
  name: 'Gurdeep Singh',
  email: 'gurdeep@examai.in',
  role: 'student',
  createdAt: new Date('2026-06-01T00:00:00Z'),
};

describe('tokenStorage', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      configurable: true,
    });
    tokenStorage.clear();
  });

  it('stores access token in memory and refresh token in sessionStorage', () => {
    tokenStorage.set({ user: mockUser, token: 'access-1', refreshToken: 'refresh-1' });
    expect(tokenStorage.get()?.token).toBe('access-1');
    expect(tokenStorage.hadSession()).toBe(true);

    tokenStorage.updateToken('access-2');
    expect(tokenStorage.get()?.token).toBe('access-2');

    tokenStorage.clear();
    expect(tokenStorage.get()).toBeNull();
    expect(tokenStorage.hadSession()).toBe(false);
  });
});
