// localStorage wrapper for CampusTrace (used solely for safe legacy item migration & recovery backup)

const STORAGE_PREFIX = 'campustrace_';

export const storage = {
  get(key) {
    try {
      const data = localStorage.getItem(STORAGE_PREFIX + key);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  set(key, value) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },

  remove(key) {
    localStorage.removeItem(STORAGE_PREFIX + key);
  },
};

/**
 * Safely migrates any existing browser localStorage items (and demo items) to MongoDB
 * without silently deleting legacy data before server confirmation.
 */
export const migrateLegacyItemsSafely = async (migrateFn, fallbackDemoItems = []) => {
  if (storage.get('items_migrated_v1')) {
    return { skipped: true };
  }

  const existingLocalItems = storage.get('items');
  const sourceItems =
    Array.isArray(existingLocalItems) && existingLocalItems.length > 0
      ? existingLocalItems
      : fallbackDemoItems;

  if (!Array.isArray(sourceItems) || sourceItems.length === 0) {
    storage.set('items_migrated_v1', true);
    return { imported: 0, skipped: 0 };
  }

  const result = await migrateFn(sourceItems);
  if (result?.success) {
    // Preserve an untouched recovery backup in localStorage rather than discarding user listings
    storage.set('items_backup_v1', sourceItems);
    storage.set('items_migrated_v1', true);
  }
  return result;
};
