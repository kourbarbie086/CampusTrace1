import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, itemsApi, profileApi } from '../utils/api';
import { migrateLegacyItemsSafely } from '../utils/storage';
import { DEMO_ITEMS } from '../data/mockDatabase';

const AuthContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfileState] = useState(null);
  const [loading, setLoading] = useState(true);

  const syncUserState = useCallback((nextUser) => {
    if (!nextUser) {
      setUser(null);
      setProfileState(null);
      return;
    }
    setUser(nextUser);
    setProfileState(
      nextUser.profile ||
        (nextUser.isAdmin
          ? { name: 'System Admin', department: 'Administration', year: 'Staff' }
          : nextUser.isHostelAdmin
            ? { name: 'Hostel Admin', department: 'Hostel Administration', year: 'Staff' }
            : null)
    );
  }, []);

  const runSafeMigrationIfReady = useCallback(async (authedUser) => {
    if (!authedUser || authedUser.mustChangePassword) return;
    try {
      await migrateLegacyItemsSafely((items) => itemsApi.migrate(items), DEMO_ITEMS);
    } catch {
      // Non-blocking: localStorage data remains preserved for retry on next load
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await authApi.me();
      syncUserState(res.user);
      await runSafeMigrationIfReady(res.user);
      return res.user;
    } catch {
      syncUserState(null);
      return null;
    }
  }, [syncUserState, runSafeMigrationIfReady]);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        const res = await authApi.me();
        if (active) {
          syncUserState(res.user);
          await runSafeMigrationIfReady(res.user);
        }
      } catch {
        if (active) {
          syncUserState(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [syncUserState, runSafeMigrationIfReady]);

  const register = async (payload) => {
    try {
      const res = await authApi.register(payload);
      syncUserState(res.user);
      await runSafeMigrationIfReady(res.user);
      return { success: true, user: res.user };
    } catch (err) {
      return { success: false, error: err.message || 'Registration failed.' };
    }
  };

  const login = async (rollNumber, password) => {
    try {
      const res = await authApi.login(rollNumber, password);
      syncUserState(res.user);
      await runSafeMigrationIfReady(res.user);
      return { success: true, user: res.user };
    } catch (err) {
      return { success: false, error: err.message || 'Authentication failed.' };
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local React auth state even if cookie was already expired/revoked
    } finally {
      syncUserState(null);
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    try {
      const res = await authApi.changePassword(currentPassword, newPassword);
      syncUserState(res.user);
      await runSafeMigrationIfReady(res.user);
      return { success: true, user: res.user, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Failed to update password.' };
    }
  };

  const updateProfile = async (profileData) => {
    if (!user) {
      return { success: false, error: 'Authentication required.' };
    }
    try {
      const res = await profileApi.update(profileData);
      syncUserState(res.user);
      return { success: true, user: res.user, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Failed to update profile.' };
    }
  };

  const isAdmin = user?.role === 'admin' || Boolean(user?.isAdmin);
  const isHostelAdmin = user?.role === 'hostel_admin' || Boolean(user?.isHostelAdmin);
  const assignedHostels = Array.isArray(user?.assignedHostels) ? user.assignedHostels : [];
  const mustChangePassword = Boolean(user?.mustChangePassword);
  const hasProfile = user
    ? isAdmin || isHostelAdmin || Boolean(user.hasProfile || (profile?.name && profile?.department && profile?.year))
    : false;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        register,
        login,
        logout,
        changePassword,
        updateProfile,
        refreshSession,
        hasProfile,
        isAdmin,
        isHostelAdmin,
        assignedHostels,
        mustChangePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
