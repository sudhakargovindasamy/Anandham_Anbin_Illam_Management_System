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

export const historyApi = {
  search: (params) => apiRequest(`/api/history${buildQuery(params)}`),
}

export const billsApi = {
  create: (payload) =>
    apiRequest('/api/bills', {
      method: 'POST',
      body: payload,
    }),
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
