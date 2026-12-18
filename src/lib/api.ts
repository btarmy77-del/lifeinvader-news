import type {
  AppSettings,
  Article,
  ArticleValidationResult,
  DashboardStats,
  MediaAsset,
  RadioValidationResult,
  User,
  WritingTone,
} from '../../shared/types';
import type {
  HumanizationMode,
  HumanizeRequestPayload,
  HumanizeResponsePayload,
  RewritingIntensity,
  TextAnalysis,
  VariationResult,
} from '../../shared/humanizer/types';

export class ApiError extends Error {
  public status: number;
  public needsConfiguration?: boolean;
  public validationErrors?: string[];

  constructor(
    message: string,
    status: number,
    extra?: { needsConfiguration?: boolean; validationErrors?: string[] }
  ) {
    super(message);
    this.status = status;
    this.needsConfiguration = extra?.needsConfiguration;
    this.validationErrors = extra?.validationErrors;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    needsConfiguration?: boolean;
    validationErrors?: string[];
  };

  if (!res.ok) {
    throw new ApiError(
      data.error || data.message || `Request failed (${res.status})`,
      res.status,
      {
        needsConfiguration: data.needsConfiguration,
        validationErrors: data.validationErrors,
      }
    );
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ user: User }>('/api/auth/me'),
    login: (email: string, password: string) =>
      request<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    register: (email: string, name: string, password: string) =>
      request<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, name, password }),
      }),
    logout: () =>
      request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  },

  media: {
    list: () => request<{ assets: MediaAsset[] }>('/api/media'),
    upload: (
      files: File[],
      onProgress?: (percent: number) => void
    ): Promise<{ assets: MediaAsset[] }> => {
      return new Promise((resolve, reject) => {
        const formData = new FormData();
        for (const file of files) {
          formData.append('images', file);
        }

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/media/upload');
        xhr.withCredentials = true;

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && onProgress) {
            onProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        };

        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              assets?: MediaAsset[];
              error?: string;
            };
            if (xhr.status >= 200 && xhr.status < 300 && parsed.assets) {
              resolve({ assets: parsed.assets });
            } else {
              reject(
                new ApiError(parsed.error || 'Image upload failed.', xhr.status)
              );
            }
          } catch {
            reject(new ApiError('Invalid server response during upload.', xhr.status));
          }
        };

        xhr.onerror = () => {
          reject(new ApiError('Network error during upload.', 0));
        };

        xhr.send(formData);
      });
    },
  },

  articles: {
    dashboard: () => request<DashboardStats>('/api/articles/dashboard'),
    list: (params?: {
      search?: string;
      category?: string;
      status?: string;
      sort?: 'newest' | 'oldest' | 'alphabetical';
      date?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.search) qs.set('search', params.search);
      if (params?.category) qs.set('category', params.category);
      if (params?.status) qs.set('status', params.status);
      if (params?.sort) qs.set('sort', params.sort);
      if (params?.date) qs.set('date', params.date);
      const query = qs.toString();
      return request<{ articles: Article[] }>(
        `/api/articles${query ? `?${query}` : ''}`
      );
    },
    get: (id: string) => request<{ article: Article }>(`/api/articles/${id}`),
    generate: (
      items: Array<{
        mediaIds: string[];
        subjectHint?: string;
        isExplicitGroup?: boolean;
      }>
    ) =>
      request<{
        results: Array<{
          ok: boolean;
          mediaIds: string[];
          article?: Article;
          error?: string;
        }>;
      }>('/api/articles/generate', {
        method: 'POST',
        body: JSON.stringify({ items }),
      }),
    createManual: (payload: {
      mediaId?: string;
      subjectName?: string;
      headline?: string;
      category?: string;
    }) =>
      request<{ article: Article }>('/api/articles/manual', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, patch: Partial<Article>) =>
      request<{
        article: Article;
        validation: ArticleValidationResult;
        radioValidation: RadioValidationResult;
      }>(`/api/articles/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    regenerate: (id: string, subjectHint?: string) =>
      request<{ article: Article }>(`/api/articles/${id}/regenerate`, {
        method: 'POST',
        body: JSON.stringify({ subjectHint }),
      }),
    aiAssist: (
      id: string,
      payload: {
        action:
          | 'improve_grammar'
          | 'rewrite_naturally'
          | 'shorten'
          | 'expand'
          | 'change_tone'
          | 'regenerate_paragraph';
        tone?: WritingTone;
        paragraphIndex?: number;
        headline?: string;
        paragraphs?: string[];
        subjectName?: string;
      }
    ) =>
      request<{ article: Article }>(`/api/articles/${id}/ai-assist`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    regenerateRadio: (id: string) =>
      request<{ article: Article }>(`/api/articles/${id}/regenerate-radio`, {
        method: 'POST',
      }),
    duplicate: (id: string) =>
      request<{ article: Article }>(`/api/articles/${id}/duplicate`, {
        method: 'POST',
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/api/articles/${id}`, { method: 'DELETE' }),
    restore: (articles: Array<Article & { imageDataUrl?: string | null }>) =>
      request<{ articles: Article[] }>('/api/articles/restore', {
        method: 'POST',
        body: JSON.stringify({ articles }),
      }),
  },

  settings: {
    get: () => request<{ settings: AppSettings }>('/api/settings'),
    update: (
      patch: Partial<AppSettings> & {
        geminiApiKey?: string;
        openaiApiKey?: string;
        customApiKey?: string;
      }
    ) =>
      request<{ settings: AppSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    testAI: () =>
      request<{
        ok: boolean;
        provider: string;
        model: string;
        message: string;
      }>('/api/settings/test-ai', { method: 'POST' }),
  },

  humanizer: {
    status: () => request<{ aiEnabled: boolean }>('/api/humanizer/status'),
    run: (payload: HumanizeRequestPayload) =>
      request<HumanizeResponsePayload>('/api/humanizer/run', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    humanizeArticle: (
      id: string,
      payload: {
        mode: HumanizationMode;
        intensity: RewritingIntensity;
        editorialPolish?: boolean;
        customStyle?: string;
        paragraphs?: string[];
      }
    ) =>
      request<{
        article: Article;
        variation: VariationResult;
        inputAnalysis: TextAnalysis;
        validation: ArticleValidationResult;
        durationMs: number;
      }>(`/api/humanizer/article/${id}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    exportDocx: async (text: string, title?: string): Promise<Blob> => {
      const res = await fetch('/api/humanizer/export/docx', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, title }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new ApiError(err.error || 'Failed to export DOCX.', res.status);
      }
      return res.blob();
    },
  },
};
