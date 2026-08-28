import { Router, Request, Response, NextFunction } from 'express';

const router = Router();

const GOOGLE_CLIENT_ID     = process.env.GOOGLE_CLIENT_ID ?? '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';
const BACKEND_URL  = process.env.BACKEND_URL  ?? 'https://korat-backend-171089417301.asia-southeast1.run.app';
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'https://audithebob.art';

const REDIRECT_URI = `${BACKEND_URL}/api/auth/google/callback`;

// ── GET /api/auth/google ──────────────────────────────────────────────────────
router.get('/google', (req: Request, res: Response) => {
  if (!GOOGLE_CLIENT_ID) {
    return res.redirect(`${FRONTEND_URL}/signup?auth_error=google_not_configured`);
  }
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id',     GOOGLE_CLIENT_ID);
  url.searchParams.set('redirect_uri',  REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope',         'openid email profile');
  url.searchParams.set('access_type',   'offline');
  url.searchParams.set('prompt',        'select_account');
  res.redirect(url.toString());
});

// ── GET /api/auth/google/callback ─────────────────────────────────────────────
router.get('/google/callback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const code  = req.query.code  as string | undefined;
    const error = req.query.error as string | undefined;

    if (error || !code) {
      return res.redirect(`${FRONTEND_URL}/signup?auth_error=${error ?? 'cancelled'}`);
    }

    // Exchange code for tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id:     GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri:  REDIRECT_URI,
        code,
        grant_type:    'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return res.redirect(`${FRONTEND_URL}/signup?auth_error=token_exchange_failed`);
    }

    const tokens = await tokenRes.json() as { access_token?: string; error?: string };

    if (!tokens.access_token) {
      return res.redirect(`${FRONTEND_URL}/signup?auth_error=no_access_token`);
    }

    // Get user info
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!userRes.ok) {
      return res.redirect(`${FRONTEND_URL}/signup?auth_error=userinfo_failed`);
    }

    const user = await userRes.json() as { email?: string; name?: string; picture?: string };

    if (!user.email) {
      return res.redirect(`${FRONTEND_URL}/signup?auth_error=no_email`);
    }

    const params = new URLSearchParams({
      google_email: user.email,
      google_name:  user.name ?? '',
    });

    res.redirect(`${FRONTEND_URL}/signup?${params.toString()}`);
  } catch (err) {
    next(err);
  }
});

export default router;
