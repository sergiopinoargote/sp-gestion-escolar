// Cliente de la API. El access token vive solo en memoria; el refresh token,
// en una cookie httpOnly que el navegador envía a /api/v1/auth.

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

function send(method: string, path: string, body?: unknown, raw = false) {
  const headers: Record<string, string> = {};
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (body !== undefined && !raw) headers['content-type'] = 'application/json';
  return fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body),
  });
}

/**
 * Renueva el access token. Las llamadas simultáneas comparten la misma
 * petición: dos renovaciones con la misma cookie cerrarían la sesión.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const response = await fetch('/api/v1/auth/refresh', { method: 'POST' });
    if (!response.ok) {
      accessToken = null;
      return false;
    }
    accessToken = (await response.json()).accessToken;
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request(method: string, path: string, body?: unknown, raw = false): Promise<Response> {
  let response = await send(method, path, body, raw);
  if (response.status === 401 && accessToken && (await refreshSession())) {
    response = await send(method, path, body, raw);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(response.status, data.code ?? 'ERROR', data.message ?? 'No se pudo completar la acción.', data.details);
  }
  return response;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await request(method, path, body);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const get = <T,>(path: string) => api<T>('GET', path);

export async function uploadFile(file: File): Promise<{ id: string; fileName: string }> {
  const form = new FormData();
  form.append('file', file);
  return (await request('POST', '/files', form, true)).json();
}

/** Descarga un archivo protegido y lo abre en una pestaña nueva. */
export async function openFile(fileId: string) {
  const blob = await (await request('GET', `/files/${fileId}/download`)).blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Sube un libro a la biblioteca informando el progreso (los PDF pesan decenas de MB).
 * Usa XMLHttpRequest porque fetch no informa el avance de la subida.
 */
export async function uploadLibraryFile(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<{ id: string; fileName: string; sizeBytes: number }> {
  const attempt = () =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/v1/library/files');
      if (accessToken) xhr.setRequestHeader('authorization', `Bearer ${accessToken}`);
      xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
      xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
      xhr.onerror = () => reject(new ApiError(0, 'NETWORK', 'No hay conexión con el servidor.'));
      const form = new FormData();
      form.append('file', file);
      xhr.send(form);
    });

  let result = await attempt();
  if (result.status === 401 && accessToken && (await refreshSession())) result = await attempt();
  const data = result.body ? JSON.parse(result.body) : {};
  if (result.status >= 400) {
    throw new ApiError(result.status, data.code ?? 'ERROR', data.message ?? 'No se pudo subir el archivo.', data.details);
  }
  return data;
}
