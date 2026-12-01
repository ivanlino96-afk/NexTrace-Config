import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AccountInfo } from '@azure/msal-browser';
import { msalInstance, msalReady, acquireAccessToken, fetchUserPhotoUrl } from '../../config/msalInstance';
import { loginRequest } from '../../config/msalConfig';

interface AuthContextType {
  account: AccountInfo | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isAdmin: boolean;
  justSignedIn: boolean;
  avatarUrl: string | null;
  clearJustSignedIn: () => void;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [justSignedIn, setJustSignedIn] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    msalReady.then(({ isRedirectReturn }) => {
      setAccount(msalInstance.getActiveAccount());
      setIsInitializing(false);
      if (isRedirectReturn) {
        setJustSignedIn(true);
      }
    });
  }, []);

  useEffect(() => {
    if (!account) {
      setAvatarUrl(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    fetchUserPhotoUrl().then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      createdUrl = url;
      setAvatarUrl(url);
    });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [account]);

  const clearJustSignedIn = useCallback(() => {
    setJustSignedIn(false);
  }, []);

  const login = useCallback(async () => {
    await msalInstance.loginRedirect(loginRequest);
  }, []);

  const logout = useCallback(async () => {
    const activeAccount = msalInstance.getActiveAccount();
    await msalInstance.logoutRedirect({ account: activeAccount ?? undefined });
  }, []);

  const isAdmin = (account?.idTokenClaims?.roles ?? []).includes('rol.admin');

  return (
    <AuthContext.Provider
      value={{ account, isAuthenticated: !!account, isInitializing, isAdmin, justSignedIn, avatarUrl, clearJustSignedIn, login, logout, getAccessToken: acquireAccessToken }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
