export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  jwtAccessTokenSecret: string;
  jwtAccessTokenExpiry: string;
  jwtRefreshTokenSecret: string;
  jwtRefreshTokenExpiry: string;
}