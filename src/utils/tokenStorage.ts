// ═══════════════════════════════════════════════════════════
//  Token Storage — Secure client-side auth token management
//
//  Security approach:
//  - Access token: memory only (not localStorage/cookies)
//  - Refresh token: httpOnly cookie set by server (ideal)
//    or sessionStorage as fallback for SPAs without backend
//  - NEVER store sensitive tokens in localStorage
// ═══════════════════════════════════════════════════════════

interface StoredAuth {
  user:         import('../types').User;
  token:        string;
  refreshToken: string;
}

// In-memory store (cleared on tab close — intentional security choice)
let memoryStore: StoredAuth | null = null;

export const tokenStorage = {
  set(auth: StoredAuth): void {
    // Keep access token in memory only
    memoryStore = auth;
    // Persist non-sensitive user info for UX (no tokens)
    try {
      sessionStorage.setItem('examai_user', JSON.stringify({
        id:   auth.user.id,
        name: auth.user.name,
        role: auth.user.role,
      }));
      // Persist refresh token for session rehydration (cleared on tab close)
      if (auth.refreshToken) sessionStorage.setItem('examai_refresh', auth.refreshToken);
    } catch { /* storage unavailable */ }
  },

  get(): StoredAuth | null {
    return memoryStore;
  },

  updateToken(token: string): void {
    if (memoryStore) memoryStore = { ...memoryStore, token };
  },

  clear(): void {
    memoryStore = null;
    try { sessionStorage.removeItem('examai_user'); } catch { /* ignore */ }
    try { sessionStorage.removeItem('examai_refresh'); } catch { /* ignore */ }
  },

  /** Returns true if user was previously logged in this session */
  hadSession(): boolean {
    try {
      return !!sessionStorage.getItem('examai_user');
    } catch { return false; }
  },
};
