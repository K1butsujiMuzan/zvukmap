import { registerAs } from '@nestjs/config';

function oauthCredentials(clientId?: string, clientSecret?: string) {
  const id = clientId?.trim();
  const secret = clientSecret?.trim();
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

export default registerAs('authProviders', () => ({
  google: oauthCredentials(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
  ),
  github: oauthCredentials(
    process.env.GITHUB_CLIENT_ID,
    process.env.GITHUB_CLIENT_SECRET,
  ),
}));
