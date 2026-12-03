/**
 * Sign in with Apple on web via Apple JS SDK (popup).
 * Requires Services ID + matching Return URL (see docs/social-login-google-apple.md).
 */

import { getAppleWebClientId, getAppleWebRedirectUri } from './appleOAuthConfig';

const APPLE_JS_SRC =
  'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

let scriptPromise = null;

function loadAppleScript() {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('no_document'));
  }
  if (window.AppleID?.auth) {
    return Promise.resolve(window.AppleID);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${APPLE_JS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.AppleID));
      existing.addEventListener('error', () => reject(new Error('apple_js_load_failed')));
      if (window.AppleID?.auth) resolve(window.AppleID);
      return;
    }
    const script = document.createElement('script');
    script.src = APPLE_JS_SRC;
    script.async = true;
    script.onload = () => resolve(window.AppleID);
    script.onerror = () => reject(new Error('apple_js_load_failed'));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * @returns {Promise<{ identityToken: string, email: string|null, fullName: object|null, user: string|null }>}
 */
export async function signInWithAppleWeb() {
  const clientId = getAppleWebClientId();
  const redirectURI = getAppleWebRedirectUri();
  if (!clientId || !redirectURI) {
    throw new Error('apple_web_not_configured');
  }

  const AppleID = await loadAppleScript();
  if (!AppleID?.auth) {
    throw new Error('apple_js_unavailable');
  }

  AppleID.auth.init({
    clientId,
    scope: 'name email',
    redirectURI,
    usePopup: true,
  });

  const response = await AppleID.auth.signIn();
  const authorization = response?.authorization || {};
  const identityToken = authorization.id_token || null;
  if (!identityToken) {
    throw new Error('missing_id_token');
  }

  const userName = response?.user?.name || null;
  const fullName = userName
    ? {
        givenName: userName.firstName || null,
        familyName: userName.lastName || null,
      }
    : null;

  return {
    identityToken,
    email: response?.user?.email || null,
    fullName,
    user: authorization.user || response?.user?.email || null,
  };
}
