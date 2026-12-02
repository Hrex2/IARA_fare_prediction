import {useEffect, useState} from 'react';

export async function api<T>(path: string, signal?: AbortSignal, body?: object): Promise<T> {
  const response = await fetch(path, body ? {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal,
  } : {signal});
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'The request could not be completed.');
  }
  return response.json();
}

type Resource<T> = {key: string; data?: T; error?: string};

export function useApi<T>(path: string, body?: object) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Resource<T>>();
  const payload = body && JSON.stringify(body);
  const key = JSON.stringify([path, payload, attempt]);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, controller.signal, payload ? JSON.parse(payload) : undefined).then(data => {
      if (!controller.signal.aborted) setState({key, data});
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setState({key, error: error.message});
    });
    return () => controller.abort();
  }, [key, path, payload]);

  return {...(state?.key === key ? state : undefined), retry: () => setAttempt(value => value + 1)};
}
