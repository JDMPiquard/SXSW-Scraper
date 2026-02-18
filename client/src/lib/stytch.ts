import { createStytchClient } from "@stytch/vanilla-js/headless";

let _stytchClient: ReturnType<typeof createStytchClient> | null = null;

export function getStytchClient() {
  if (_stytchClient) return _stytchClient;
  const publicToken = import.meta.env.VITE_STYTCH_PUBLIC_TOKEN;
  if (!publicToken) return null;
  _stytchClient = createStytchClient(publicToken);
  return _stytchClient;
}
