export async function bridgeAuthHeaders(): Promise<HeadersInit> {
  const token = await window.magentDesktop.getBridgeToken();
  return {
    "X-Magent-Bridge-Token": token,
  };
}

export async function bridgeFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const auth = await bridgeAuthHeaders();
  for (const [k, v] of Object.entries(auth)) {
    if (v) headers.set(k, String(v));
  }
  return fetch(input, { ...init, headers });
}