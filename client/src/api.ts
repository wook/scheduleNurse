const TOKEN_KEY = 'schedule_nurse_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    let message = data.error || '요청 처리 중 오류가 발생했습니다.';
    const diagnostic = data.diagnostic as
      | {
          allSheetNames?: string[];
          workingSheetNames?: string[];
          layoutFailed?: string[];
        }
      | undefined;
    if (diagnostic?.layoutFailed?.length) {
      message += `\n구조 인식 실패: ${diagnostic.layoutFailed.join(', ')}`;
    }
    throw new Error(message);
  }

  return data as T;
}

export interface User {
  id: number;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface StaffMember {
  name: string;
  team: string;
  isHeadNurse: boolean;
}

export interface WorkingMonth {
  month: number;
  sheetName: string;
  daysInMonth: number;
  offCount: number;
  shifts: Record<string, Record<string, string>>;
  wanted: Record<string, Record<string, string>>;
}

export interface ScheduleData {
  year: number;
  members: StaffMember[];
  teamCounts?: { A: number; B: number; C: number; HN: number };
  referenceMonths: { month: number; sheetName: string; offCount: number }[];
  workingMonths: WorkingMonth[];
  originalWorkbookBase64: string;
}

export const api = {
  signup: (email: string, password: string, passwordConfirm: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, passwordConfirm }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getCurrentSchedule: () => request<{ data: ScheduleData | null }>('/api/schedule/current'),

  saveSchedule: (data: ScheduleData) =>
    request<{ ok: boolean; data: ScheduleData }>('/api/schedule/current', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  uploadSchedule: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ data: ScheduleData; message?: string }>('/api/schedule/upload', {
      method: 'POST',
      body: form,
    });
  },

  downloadSchedule: async () => {
    const token = getToken();
    const res = await fetch('/api/schedule/download', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || '다운로드에 실패했습니다.');
    }
    return res.blob();
  },
};
