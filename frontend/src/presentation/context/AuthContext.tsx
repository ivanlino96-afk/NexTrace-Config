import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AccountInfo } from '@azure/msal-browser';
import { msalInstance, msalReady, acquireAccessToken, fetchUserPhotoUrl } from '../../config/msalInstance';
import { loginRequest } from '../../config/msalConfig';
import { ApiService } from '../../data/datasources/api';
import type { AppRole } from '../../domain/entities';

export type RoleStatus = 'loading' | 'ready' | 'unassigned' | 'error';

interface AuthContextType {
  account: AccountInfo | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isAdmin: boolean;
  role: AppRole | null;
  roleStatus: RoleStatus;
  roleError: string | null;
  accessRequestEmail: string | null;
  refreshRole: () => Promise<void>;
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
  const [role, setRole] = useState<AppRole | null>(null);
  const [roleStatus, setRoleStatus] = useState<RoleStatus>('loading');
  const [roleError, setRoleError] = useState<string | null>(null);
  const [accessRequestEmail, setAccessRequestEmail] = useState<string | null>(null);

  const refreshRole = useCallback(async () => {
    setRoleStatus('loading');
    setRoleError(null);
    try {
      const access = await ApiService.getMyAccess();
      setRole(access.role);
      setAccessRequestEmail(access.access_request_email);
      setRoleStatus(access.role ? 'ready' : 'unassigned');
    } catch (err) {
      setRole(null);
      setRoleError(err instanceof Error ? err.message : 'Could not verify your access.');
      setRoleStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!account) {
      setRole(null);
      setRoleStatus('loading');
      return;
    }
    void refreshRole();
  }, [account, refreshRole]);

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

  const isAdmin = role === 'admin';

  return (
    <AuthContext.Provider
      value={{ account, isAuthenticated: !!account, isInitializing, isAdmin, role, roleStatus, roleError, accessRequestEmail, refreshRole, justSignedIn, avatarUrl, clearJustSignedIn, login, logout, getAccessToken: acquireAccessToken }}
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
