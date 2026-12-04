export const getUserHostel = (user) =>
  typeof user?.profile?.hostel === 'string' ? user.profile.hostel.trim() : '';

export const getManagedHostels = (user) => {
  if (!user || user.role !== 'hostel_admin') return [];
  const list = Array.isArray(user.assignedHostels)
    ? user.assignedHostels.map((h) => String(h).trim()).filter(Boolean)
    : [];
  if (list.length > 0) return list;
  const profileHostel = getUserHostel(user);
  return profileHostel && !profileHostel.includes('Day Scholar') ? [profileHostel] : [];
};

export const isDayScholarUser = (user) => {
  if (!user || user.role !== 'student') return false;
  const hostel = getUserHostel(user);
  return !hostel || hostel.includes('Day Scholar');
};

export const canAccessHostelFeed = (user, requestedHostel = '') => {
  if (!user) {
    return { allowed: false, error: 'Authentication required.' };
  }

  const targetHostel = typeof requestedHostel === 'string' ? requestedHostel.trim() : '';

  if (user.role === 'admin') {
    return {
      allowed: true,
      hostels: targetHostel ? [targetHostel] : null,
    };
  }

  if (user.role === 'hostel_admin') {
    const managed = getManagedHostels(user);
    if (managed.length === 0) {
      return {
        allowed: false,
        error: 'No hostel is assigned to your Hostel Administrator account yet.',
      };
    }
    if (targetHostel && !managed.includes(targetHostel)) {
      return {
        allowed: false,
        error: 'Forbidden: you can only access hostels assigned to you.',
      };
    }
    return {
      allowed: true,
      hostels: targetHostel ? [targetHostel] : managed,
    };
  }

  // Student
  if (isDayScholarUser(user)) {
    return {
      allowed: false,
      error: 'Hostel feed is restricted to assigned hostel residents.',
    };
  }

  const studentHostel = getUserHostel(user);
  if (targetHostel && targetHostel !== studentHostel) {
    return {
      allowed: false,
      error: 'Forbidden: you can only access your assigned hostel feed.',
    };
  }

  return {
    allowed: true,
    hostels: [studentHostel],
  };
};

export const canModerateHostel = (user, hostelName) => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'hostel_admin') {
    const managed = getManagedHostels(user);
    return Boolean(hostelName && managed.includes(hostelName));
  }
  return false;
};
