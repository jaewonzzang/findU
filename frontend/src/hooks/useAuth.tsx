// frontend/src/hooks/useAuth.tsx

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AuthUser, LoginProvider, fetchLoginProviders, fetchMe, loginUrl, logoutRequest } from "../api";

interface AuthValue {
  user: AuthUser | null;
  loading: boolean;
  providers: LoginProvider[];
  lastProvider: LoginProvider | null;
  login: (provider: LoginProvider) => void;
  logout: () => Promise<void>;
}

const LAST_PROVIDER_KEY = "findu:last-login";

// 카카오 회원 번호는 숫자이고, 나머지는 "google:", "naver:"로 시작한다.
function providerOf(user: AuthUser): LoginProvider {
  const [prefix, rest] = String(user.id).split(":");
  return rest ? (prefix as LoginProvider) : "kakao";
}

// 저장소를 막아 둔 브라우저에서는 표시만 빠지고 로그인은 그대로 된다.
function readLastProvider(): LoginProvider | null {
  try {
    return localStorage.getItem(LAST_PROVIDER_KEY) as LoginProvider | null;
  } catch {
    return null;
  }
}

function saveLastProvider(provider: LoginProvider) {
  try {
    localStorage.setItem(LAST_PROVIDER_KEY, provider);
  } catch {
    // 무시
  }
}

const AuthContext = createContext<AuthValue | null>(null);

// user 상태를 컴포넌트마다 따로 들면 한 곳에서 로그아웃해도 나머지가 옛 user를 붙잡아
// 즐겨찾기·저장 주소가 화면에 남는다. 상태를 한 번만 만들어 전역으로 공유한다.
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  // 목록을 못 받아도 카카오로는 로그인할 수 있게 둔다.
  const [providers, setProviders] = useState<LoginProvider[]>(["kakao"]);

  const [lastProvider, setLastProvider] = useState(readLastProvider);

  useEffect(() => {
    fetchMe()
      .then((me) => {
        setUser(me);
        // 버튼을 누른 때가 아니라 로그인이 끝난 뒤에 적는다. 중간에 취소하면 바뀌지 않는다.
        if (me) {
          saveLastProvider(providerOf(me));
          setLastProvider(providerOf(me));
        }
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
    fetchLoginProviders()
      .then(setProviders)
      .catch(() => {});
  }, []);

  const login = useCallback((provider: LoginProvider) => {
    window.location.href = loginUrl(provider);
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, providers, lastProvider, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth는 AuthProvider 안에서만 쓸 수 있다.");
  return value;
}
