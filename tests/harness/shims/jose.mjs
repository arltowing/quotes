export function createRemoteJWKSet() { return {}; }
export async function jwtVerify(credential) {
  if (!String(credential).startsWith('test:')) throw new Error('bad credential');
  const email = credential.slice(5);
  return { payload: { email, email_verified: true, sub: 'sub-' + email } };
}
