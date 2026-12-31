import { apiRequest } from './apiClient'

function buildQuery(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const queryString = search.toString()
  return queryString ? `?${queryString}` : ''
}

export const authApi = {
  login: (credentials) =>
    apiRequest('/api/auth/login', {
      method: 'POST',
      body: credentials,
    }),
  signupRequest: (payload) =>
    apiRequest('/api/auth/signup-request', {
      method: 'POST',
      body: payload,
    }),
  me: () => apiRequest('/api/auth/me'),
  changePassword: (payload) =>
    apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: payload,
    }),
  updateProfilePhoto: (profilePhoto) =>
    apiRequest('/api/auth/me/photo', {
      method: 'PUT',
      body: { profilePhoto },
    }),
  removeProfilePhoto: () =>
    apiRequest('/api/auth/me/photo', {
      method: 'DELETE',
    }),
}

export const signupRequestsApi = {
  list: (status) => apiRequest(`/api/signup-requests${buildQuery({ status })}`),
  markReviewed: (id) =>
    apiRequest(`/api/signup-requests/${id}/reviewed`, {
      method: 'PATCH',
    }),
  dismiss: (id) =>
    apiRequest(`/api/signup-requests/${id}/dismiss`, {
      method: 'PATCH',
    }),
}

export const dashboardApi = {
  getSummary: () => apiRequest('/api/dashboard/summary'),
}

export const membersApi = {
  list: (params) => apiRequest(`/api/members${buildQuery(params)}`),
  get: (id) => apiRequest(`/api/members/${id}`),
  create: (payload) =>
    apiRequest('/api/members', {
      method: 'POST',
      body: payload,
    }),
  update: (id, payload) =>
    apiRequest(`/api/members/${id}`, {
      method: 'PUT',
      body: payload,
    }),
  deactivate: (id) =>
    apiRequest(`/api/members/${id}/deactivate`, {
      method: 'PATCH',
    }),
  activate: (id) =>
    apiRequest(`/api/members/${id}/activate`, {
      method: 'PATCH',
    }),
  updateCredentials: (id, payload) =>
    apiRequest(`/api/members/${id}/credentials`, {
      method: 'PUT',
      body: payload,
    }),
  setFinanceManager: (id, enabled) =>
    apiRequest(`/api/members/${id}/finance-manager`, {
      method: 'PATCH',
      body: { enabled },
    }),
}

export const cookingApi = {
  list: (params) => apiRequest(`/api/cooking-assignments${buildQuery(params)}`),
  today: () => apiRequest('/api/cooking-assignments/today'),
  my: () => apiRequest('/api/cooking-assignments/my'),
  generate: (payload) =>
    apiRequest('/api/cooking-assignments/generate', {
      method: 'POST',
      body: payload,
    }),
  manual: (payload) =>
    apiRequest('/api/cooking-assignments/manual', {
      method: 'POST',
      body: payload,
    }),
  manualBulk: (payload) =>
    apiRequest('/api/cooking-assignments/manual-bulk', {
      method: 'POST',
      body: payload,
    }),
  reassign: (id, payload) =>
    apiRequest(`/api/cooking-assignments/${id}/reassign`, {
      method: 'PUT',
      body: payload,
    }),
  postpone: (id, payload) =>
    apiRequest(`/api/cooking-assignments/${id}/postpone`, {
      method: 'POST',
      body: payload || {},
    }),
  updateStatus: (id, payload) =>
    apiRequest(`/api/cooking-assignments/${id}/status`, {
      method: 'PATCH',
      body: payload,
    }),
}

export const cleaningApi = {
  list: (params) => apiRequest(`/api/cleaning-assignments${buildQuery(params)}`),
  today: () => apiRequest('/api/cleaning-assignments/today'),
  my: () => apiRequest('/api/cleaning-assignments/my'),
  preview: () => apiRequest('/api/cleaning-assignments/preview'),
  autoGenerate: (payload) =>
    apiRequest('/api/cleaning-assignments/auto-generate', {
      method: 'POST',
      body: payload,
    }),
  generate: (payload) =>
    apiRequest('/api/cleaning-assignments/generate', {
      method: 'POST',
      body: payload,
    }),
  remove: (id, payload) =>
    apiRequest(`/api/cleaning-assignments/${id}/remove`, {
      method: 'POST',
      body: payload,
    }),
  reassign: (id, payload) =>
    apiRequest(`/api/cleaning-assignments/${id}/reassign`, {
      method: 'PUT',
      body: payload,
    }),
  postpone: (id, payload) =>
    apiRequest(`/api/cleaning-assignments/${id}/postpone`, {
      method: 'POST',
      body: payload || {},
    }),
  updateStatus: (id, payload) =>
    apiRequest(`/api/cleaning-assignments/${id}/status`, {
      method: 'PATCH',
      body: payload,
    }),
}

export const foodApi = {
  today: () => apiRequest('/api/food/today'),
  byDate: (date) => apiRequest(`/api/food/${date}`),
  list: (params) => apiRequest(`/api/food${buildQuery(params)}`),
  upsert: (date, payload) =>
    apiRequest(`/api/food/${date}`, {
      method: 'PUT',
      body: payload,
    }),
}

export const notificationsApi = {
  my: () => apiRequest('/api/notifications/my'),
  markRead: (id) =>
    apiRequest(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  logs: (params) => apiRequest(`/api/notifications${buildQuery(params)}`),
  dispatchReminders: (targetDate) =>
    apiRequest(`/api/notifications/reminders/dispatch${buildQuery({ targetDate })}`, {
      method: 'POST',
    }),
}

export const pushApi = {
  publicKey: () => apiRequest('/api/push/public-key'),
  status: () => apiRequest('/api/push/status'),
  subscribe: (payload) =>
    apiRequest('/api/push/subscribe', {
      method: 'POST',
      body: payload,
    }),
  unsubscribe: (endpoint) =>
    apiRequest(`/api/push/unsubscribe${buildQuery({ endpoint })}`, {
      method: 'DELETE',
    }),
  test: () =>
    apiRequest('/api/push/test', {
      method: 'POST',
    }),
}

export const historyApi = {
  search: (params) => apiRequest(`/api/history${buildQuery(params)}`),
}

export const billsApi = {
  create: (payload) =>
    apiRequest('/api/bills', {
      method: 'POST',
      body: payload,
    }),
  ocrHealth: () => apiRequest('/api/bills/ocr/health'),
  ocrScan: (file, mode = 'auto') => {
    const form = new FormData()
    form.append('file', file)
    return apiRequest(`/api/bills/ocr/scan${buildQuery({ mode })}`, {
      method: 'POST',
      body: form,
    })
  },
  my: () => apiRequest('/api/bills/my'),
  list: (params) => apiRequest(`/api/bills${buildQuery(params)}`),
  review: (id, payload) =>
    apiRequest(`/api/bills/${id}/review`, {
      method: 'PATCH',
      body: payload,
    }),
  analytics: (month) => apiRequest(`/api/bills/analytics${buildQuery({ month })}`),
  storageStatus: () => apiRequest('/api/bills/storage-status'),
  cleanupReceipts: (month) =>
    apiRequest(`/api/bills/cleanup-receipts${buildQuery({ month })}`, {
      method: 'POST',
    }),
  cleanupRange: ({ fromDate, toDate, mode }) =>
    apiRequest(`/api/bills/cleanup${buildQuery({ fromDate, toDate, mode })}`, {
      method: 'POST',
    }),
  shops: () => apiRequest('/api/bills/shops'),
  addShop: (name) =>
    apiRequest('/api/bills/shops', {
      method: 'POST',
      body: { name },
    }),
  deleteShop: (id) =>
    apiRequest(`/api/bills/shops/${id}`, {
      method: 'DELETE',
    }),
  categories: () => apiRequest('/api/bills/categories'),
  addCategory: (name) =>
    apiRequest('/api/bills/categories', {
      method: 'POST',
      body: { name },
    }),
  deleteCategory: (id) =>
    apiRequest(`/api/bills/categories/${id}`, {
      method: 'DELETE',
    }),
}

export const storiesApi = {
  list: () => apiRequest('/api/stories'),
  create: (payload) =>
    apiRequest('/api/stories', {
      method: 'POST',
      body: payload,
    }),
  remove: (id) =>
    apiRequest(`/api/stories/${id}`, {
      method: 'DELETE',
    }),
}

export const expensesApi = {
  summary: (month) => apiRequest(`/api/expenses/summary${buildQuery({ month })}`),
  members: () => apiRequest('/api/expenses/members'),
  upsertBudget: (month, payload) =>
    apiRequest(`/api/expenses/budget/${encodeURIComponent(month)}`, {
      method: 'PUT',
      body: payload,
    }),
  createEntry: (payload) =>
    apiRequest('/api/expenses/entries', {
      method: 'POST',
      body: payload,
    }),
  updateEntry: (id, payload) =>
    apiRequest(`/api/expenses/entries/${id}`, {
      method: 'PUT',
      body: payload,
    }),
  setReimbursed: (id, reimbursed) =>
    apiRequest(`/api/expenses/entries/${id}/reimbursed`, {
      method: 'PATCH',
      body: { reimbursed },
    }),
  deleteEntry: (id) =>
    apiRequest(`/api/expenses/entries/${id}`, {
      method: 'DELETE',
    }),
}

export const databaseApi = {
  overview: () => apiRequest('/api/database/overview'),
  preview: (payload) =>
    apiRequest('/api/database/preview', {
      method: 'POST',
      body: payload,
    }),
  cleanup: (payload) =>
    apiRequest('/api/database/cleanup', {
      method: 'POST',
      body: payload,
    }),
  reclaim: () =>
    apiRequest('/api/database/reclaim', {
      method: 'POST',
    }),
}

export const complaintsApi = {
  submit: (payload) =>
    apiRequest('/api/complaints', {
      method: 'POST',
      body: payload,
    }),
  list: (status) => apiRequest(`/api/complaints${buildQuery(status ? { status } : undefined)}`),
  openCount: () => apiRequest('/api/complaints/open-count'),
  update: (id, payload) =>
    apiRequest(`/api/complaints/${id}`, {
      method: 'PATCH',
      body: payload,
    }),
  remove: (id) =>
    apiRequest(`/api/complaints/${id}`, {
      method: 'DELETE',
    }),
}

export const passkeyApi = {
  status: () => apiRequest('/api/auth/passkey/status'),
  registerOptions: () =>
    apiRequest('/api/auth/passkey/register/options', {
      method: 'POST',
    }),
  registerVerify: (payload) =>
    apiRequest('/api/auth/passkey/register/verify', {
      method: 'POST',
      body: payload,
    }),
  remove: (id) =>
    apiRequest(`/api/auth/passkey/${id}`, {
      method: 'DELETE',
    }),
  loginOptions: (username) =>
    apiRequest('/api/auth/passkey/login/options', {
      method: 'POST',
      body: username ? { username } : {},
    }),
  loginVerify: (payload) =>
    apiRequest('/api/auth/passkey/login/verify', {
      method: 'POST',
      body: payload,
    }),
}
