export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly partial: unknown,
  ) {
    super(message);
  }

  get requiresLogin() {
    return this.status === 401 || this.status === 403;
  }
}

export async function jsonRequest<T>(
  url: string,
  payload?: object,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(url, {
      method: payload ? 'POST' : 'GET',
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(payload && { 'Content-Type': 'application/json' }),
      },
      body: payload && JSON.stringify(payload),
    });
    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new Error('The service returned an unreadable response.');
    }
    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'Sign in to reconnect to your household.'
          : (typeof data?.error === 'string'
              ? data.error
              : data?.error?.message) ||
            'The service could not complete this request.';
      throw new ApiError(message, response.status, data);
    }
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}
