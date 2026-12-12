"# pulselims"

## Google sign-in configuration

Configure the same Google OAuth Web client ID in both applications:

- Backend `.env`: `GOOGLE_CLIENT_ID=<your-web-client-id>`
- Frontend `.env.local`: `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your-web-client-id>`

Add each frontend deployment origin to the OAuth client's authorized JavaScript origins in Google Cloud Console. Google sign-in remains unavailable until both settings are configured.
