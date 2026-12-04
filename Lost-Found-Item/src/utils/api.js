const rawConfiguredBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const configuredBase =
  typeof window !== 'undefined' &&
  window.location.protocol === 'https:' &&
  rawConfiguredBase.startsWith('http://')
    ? rawConfiguredBase.replace(/^http:\/\//i, 'https://')
    : rawConfiguredBase;
const API_BASE = configuredBase
  ? configuredBase.endsWith('/api')
    ? configuredBase
    : `${configuredBase}/api`
  : '/api';

export const getApiBase = () => API_BASE;

export class ApiError extends Error {
  constructor(message, { status = 500, code = null, data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export const apiRequest = async (path, { method = 'GET', body, headers = {} } = {}) => {
  const options = {
    method,
    credentials: 'include',
    headers: {
      ...headers,
    },
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, options);
  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new ApiError(data?.error || `Request failed with status ${response.status}`, {
      status: response.status,
      code: data?.code || null,
      data,
    });
  }

  return data;
};

export const authApi = {
  register(payload) {
    return apiRequest('/auth/register', {
      method: 'POST',
      body: payload,
    });
  },

  login(rollNumber, password) {
    return apiRequest('/auth/login', {
      method: 'POST',
      body: { rollNumber, password },
    });
  },

  logout() {
    return apiRequest('/auth/logout', {
      method: 'POST',
    });
  },

  me() {
    return apiRequest('/auth/me');
  },

  changePassword(currentPassword, newPassword) {
    return apiRequest('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  },
};

export const profileApi = {
  update(profileData) {
    return apiRequest('/profile', {
      method: 'PATCH',
      body: profileData,
    });
  },
};

export const adminDashboardApi = {
  overview() {
    return apiRequest('/admin/overview');
  },

  activity({ action = '', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams();
    if (action) params.set('action', action);
    params.set('page', String(page));
    params.set('limit', String(limit));
    return apiRequest(`/admin/activity?${params.toString()}`);
  },
};

export const adminStudentsApi = {
  list({ search = '', department = '', status = '', role = '', page = 1, limit = 10 } = {}) {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (department) params.set('department', department);
    if (status) params.set('status', status);
    if (role) params.set('role', role);
    params.set('page', String(page));
    params.set('limit', String(limit));
    return apiRequest(`/admin/students?${params.toString()}`);
  },

  getById(idOrRoll) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}`);
  },

  create(payload) {
    return apiRequest('/admin/students', { method: 'POST', body: payload });
  },

  update(idOrRoll, payload) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  updateRole(idOrRoll, { role, assignedHostels = [] }) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}/role`, {
      method: 'PATCH',
      body: { role, assignedHostels },
    });
  },

  updateStatus(idOrRoll, status) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  resetPassword(idOrRoll, newPassword) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}/reset-password`, {
      method: 'POST',
      body: { newPassword },
    });
  },

  remove(idOrRoll) {
    return apiRequest(`/admin/students/${encodeURIComponent(idOrRoll)}`, {
      method: 'DELETE',
    });
  },
};

export const postsApi = {
  list({ module = '', postType = '', hostel = '', search = '', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams();
    if (module) params.set('module', module);
    if (postType) params.set('postType', postType);
    if (hostel) params.set('hostel', hostel);
    if (search.trim()) params.set('search', search.trim());
    params.set('page', String(page));
    params.set('limit', String(limit));
    return apiRequest(`/posts?${params.toString()}`);
  },

  getById(id) {
    return apiRequest(`/posts/${encodeURIComponent(id)}`);
  },

  create(payload) {
    return apiRequest('/posts', { method: 'POST', body: payload });
  },

  update(id, payload) {
    return apiRequest(`/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
  },

  remove(id) {
    return apiRequest(`/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  toggleLike(id) {
    return apiRequest(`/posts/${encodeURIComponent(id)}/like`, { method: 'POST' });
  },

  listComments(id) {
    return apiRequest(`/posts/${encodeURIComponent(id)}/comments`);
  },

  addComment(id, content) {
    return apiRequest(`/posts/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: { content },
    });
  },

  deleteComment(postId, commentId) {
    return apiRequest(
      `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  },
};

export const hostelsApi = {
  list() {
    return apiRequest('/hostels');
  },

  create(payload) {
    return apiRequest('/hostels', { method: 'POST', body: payload });
  },

  update(id, payload) {
    return apiRequest(`/hostels/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
  },
};

export const complaintsApi = {
  submit(payload) {
    return apiRequest('/complaints', { method: 'POST', body: payload });
  },

  listMine() {
    return apiRequest('/complaints/my');
  },

  listAll({ status = '', category = '' } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (category) params.set('category', category);
    const qs = params.toString();
    return apiRequest(`/complaints${qs ? `?${qs}` : ''}`);
  },

  update(id, payload) {
    return apiRequest(`/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
  },
};

export const itemsApi = {
  list({
    module = '',
    type = '',
    category = '',
    hostel = '',
    department = '',
    location = '',
    status = '',
    reportedBy = '',
    dateFrom = '',
    dateTo = '',
    search = '',
    page = 1,
    limit = 20,
  } = {}) {
    const params = new URLSearchParams();
    if (module) params.set('module', module);
    if (type) params.set('type', type);
    if (category) params.set('category', category);
    if (hostel) params.set('hostel', hostel);
    if (department) params.set('department', department);
    if (location) params.set('location', location);
    if (status) params.set('status', status);
    if (reportedBy) params.set('reportedBy', reportedBy);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (search.trim()) params.set('search', search.trim());
    params.set('page', String(page));
    params.set('limit', String(limit));
    return apiRequest(`/items?${params.toString()}`);
  },

  getById(id) {
    return apiRequest(`/items/${encodeURIComponent(id)}`);
  },

  create(payload) {
    return apiRequest('/items', { method: 'POST', body: payload });
  },

  update(id, payload) {
    return apiRequest(`/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
  },

  remove(id) {
    return apiRequest(`/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  migrate(items) {
    return apiRequest('/items/migrate', { method: 'POST', body: { items } });
  },

  toggleLike(id) {
    return apiRequest(`/items/${encodeURIComponent(id)}/like`, { method: 'POST' });
  },

  listComments(id) {
    return apiRequest(`/items/${encodeURIComponent(id)}/comments`);
  },

  addComment(id, content) {
    return apiRequest(`/items/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: { content },
    });
  },

  deleteComment(itemId, commentId) {
    return apiRequest(
      `/items/${encodeURIComponent(itemId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  },
};

export const claimsApi = {
  submit(itemId, verificationDetails) {
    return apiRequest(`/items/${encodeURIComponent(itemId)}/claims`, {
      method: 'POST',
      body: { verificationDetails },
    });
  },

  listMine() {
    return apiRequest('/claims/my');
  },

  listAll({ status = '', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    params.set('page', String(page));
    params.set('limit', String(limit));
    return apiRequest(`/claims?${params.toString()}`);
  },

  approve(claimId, reviewNote = '') {
    return apiRequest(`/claims/${encodeURIComponent(claimId)}/approve`, {
      method: 'PATCH',
      body: { reviewNote },
    });
  },

  reject(claimId, reviewNote = '') {
    return apiRequest(`/claims/${encodeURIComponent(claimId)}/reject`, {
      method: 'PATCH',
      body: { reviewNote },
    });
  },
};

export const chatsApi = {
  directory(search = '') {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    const qs = params.toString();
    return apiRequest(`/chats/directory${qs ? `?${qs}` : ''}`);
  },

  list() {
    return apiRequest('/chats');
  },

  startDirect(recipientRollNumber, initialMessage = '') {
    return apiRequest('/chats/direct', {
      method: 'POST',
      body: { recipientRollNumber, initialMessage },
    });
  },

  startOrGet(itemId, initialMessage) {
    return apiRequest('/chats', {
      method: 'POST',
      body: { itemId, initialMessage },
    });
  },

  getMessages(chatId) {
    return apiRequest(`/chats/${encodeURIComponent(chatId)}/messages`);
  },

  sendMessage(chatId, text) {
    return apiRequest(`/chats/${encodeURIComponent(chatId)}/messages`, {
      method: 'POST',
      body: { text },
    });
  },

  resolve(chatId) {
    return apiRequest(`/chats/${encodeURIComponent(chatId)}/resolve`, {
      method: 'PATCH',
    });
  },
};
