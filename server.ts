import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type UserRole = 'admin' | 'developer' | 'viewer';

interface ApiAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface VerifiedCaller {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  authMode: 'firebase_id_token' | 'api_jwt';
  emailVerified: boolean;
  issuer: string;
  expiresAt: number;
}

interface ApiResourceItem {
  id: string;
  title: string;
  category: string;
  minRole: UserRole;
  ownerUid: string;
  updatedAt: string;
}

interface ApiPolicyRule {
  policyId: string;
  route: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  minRole: UserRole;
  description: string;
  enabled: boolean;
}

const ROLE_WEIGHT: Record<UserRole, number> = {
  viewer: 1,
  developer: 2,
  admin: 3,
};

const BOOTSTRAPPED_ADMIN_EMAIL = 'en.tanvir.cse@gmail.com';
const JWT_SIGNING_SECRET = process.env.AUTH_JWT_SECRET || crypto.randomBytes(32).toString('hex');

// Initialize Firebase Admin SDK with only projectId for verifyIdToken (zero IAM required)
let firebaseAdminProjectId: string | null = null;
const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (fs.existsSync(configPath)) {
  try {
    const rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    if (rawConfig.projectId && rawConfig.projectId !== 'remixed-project-id') {
      firebaseAdminProjectId = rawConfig.projectId;
      if (getApps().length === 0) {
        initializeApp({ projectId: firebaseAdminProjectId });
      } else {
        getApp();
      }
    }
  } catch {
    firebaseAdminProjectId = null;
  }
}

// In-memory store for custom REST API accounts, resources, and policy rules
const apiAccountsByEmail = new Map<string, ApiAccount>();
const apiResources: ApiResourceItem[] = [
  {
    id: 'res_flutter_sdk_status',
    title: 'Flutter Client Telemetry Feed',
    category: 'Read Endpoint',
    minRole: 'viewer',
    ownerUid: 'system',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'res_staging_deployments',
    title: 'Mobile Build Staging Targets',
    category: 'Developer Workspace',
    minRole: 'developer',
    ownerUid: 'system',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'res_rbac_master_keys',
    title: 'Production Signing & RBAC Policies',
    category: 'Restricted Admin',
    minRole: 'admin',
    ownerUid: 'system',
    updatedAt: new Date().toISOString(),
  },
];

const apiPolicies: ApiPolicyRule[] = [
  {
    policyId: 'pol_session_verify',
    route: '/api/session/verify',
    method: 'POST',
    minRole: 'viewer',
    description: 'Verifies Firebase ID Token or API Bearer JWT and returns active role claims.',
    enabled: true,
  },
  {
    policyId: 'pol_resources_read',
    route: '/api/resources',
    method: 'GET',
    minRole: 'viewer',
    description: 'Lists API resources filtered strictly by caller RBAC clearance.',
    enabled: true,
  },
  {
    policyId: 'pol_resources_write',
    route: '/api/resources',
    method: 'POST',
    minRole: 'developer',
    description: 'Creates a protected mobile resource record (requires developer or admin).',
    enabled: true,
  },
  {
    policyId: 'pol_admin_policies',
    route: '/api/admin/policies',
    method: 'POST',
    minRole: 'admin',
    description: 'Mutates RBAC endpoint access policies (strictly admin only).',
    enabled: true,
  },
];

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signApiJwt(account: ApiAccount): { token: string; expiresAt: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: account.uid,
      email: account.email,
      name: account.displayName,
      role: account.role,
      iss: 'dartgate-api',
      iat: nowSec,
      exp: expiresAt,
    })
  );
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', JWT_SIGNING_SECRET).update(`${header}.${payload}`).digest()
  );
  return { token: `${header}.${payload}.${signature}`, expiresAt };
}

function verifyApiJwt(token: string): VerifiedCaller | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', JWT_SIGNING_SECRET).update(`${header}.${payload}`).digest()
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(base64UrlDecode(payload)) as {
      sub?: string;
      email?: string;
      name?: string;
      role?: UserRole;
      iss?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded.sub || !decoded.email || !decoded.exp || decoded.exp < nowSec) {
      return null;
    }
    const role: UserRole =
      decoded.role === 'admin' || decoded.role === 'developer' || decoded.role === 'viewer'
        ? decoded.role
        : 'viewer';
    return {
      uid: decoded.sub,
      email: decoded.email,
      displayName: decoded.name || decoded.email.split('@')[0],
      role,
      authMode: 'api_jwt',
      emailVerified: true,
      issuer: decoded.iss || 'dartgate-api',
      expiresAt: decoded.exp,
    };
  } catch {
    return null;
  }
}

async function resolveBearerCaller(req: Request): Promise<VerifiedCaller | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    return null;
  }

  // First check custom HS256 API JWT
  const jwtCaller = verifyApiJwt(token);
  if (jwtCaller) {
    return jwtCaller;
  }

  // Next verify Firebase ID Token if Admin SDK is initialized
  if (firebaseAdminProjectId && getApps().length > 0) {
    try {
      const decoded = await getAuth().verifyIdToken(token);
      const email = typeof decoded.email === 'string' ? decoded.email : '';
      const emailVerified = decoded.email_verified === true;
      const isBootstrapAdmin = emailVerified && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      const tokenRole = decoded.role;
      const resolvedRole: UserRole = isBootstrapAdmin
        ? 'admin'
        : tokenRole === 'admin' || tokenRole === 'developer' || tokenRole === 'viewer'
          ? tokenRole
          : 'viewer';
      return {
        uid: decoded.uid,
        email,
        displayName: typeof decoded.name === 'string' ? decoded.name : email.split('@')[0] || 'Flutter User',
        role: resolvedRole,
        authMode: 'firebase_id_token',
        emailVerified,
        issuer: String(decoded.iss || `https://securetoken.google.com/${firebaseAdminProjectId}`),
        expiresAt: Number(decoded.exp || Math.floor(Date.now() / 1000) + 3600),
      };
    } catch {
      return null;
    }
  }

  return null;
}

interface AuthedRequest extends Request {
  caller?: VerifiedCaller;
}

function requireRole(minRole: UserRole) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const caller = await resolveBearerCaller(req);
    if (!caller) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Missing or invalid Bearer token. Authenticate via Google (Firebase) or REST API login first.',
      });
      return;
    }
    if (ROLE_WEIGHT[caller.role] < ROLE_WEIGHT[minRole]) {
      res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient role clearance. Required "${minRole}", current role is "${caller.role}".`,
        requiredRole: minRole,
        currentRole: caller.role,
      });
      return;
    }
    req.caller = caller;
    next();
  };
}

function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 3 && value.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Public health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      firebaseVerifyReady: Boolean(firebaseAdminProjectId),
      projectId: firebaseAdminProjectId,
      timestamp: new Date().toISOString(),
    });
  });

  // Register a new REST API account (scrypt password hashing + HS256 JWT)
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { email, password, displayName, requestedRole } = req.body as {
      email?: unknown;
      password?: unknown;
      displayName?: unknown;
      requestedRole?: unknown;
    };

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'InvalidEmail', message: 'Provide a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'WeakPassword', message: 'Password must be between 8 and 128 characters.' });
      return;
    }
    const cleanName = typeof displayName === 'string' && displayName.trim().length > 0
      ? displayName.trim().slice(0, 80)
      : email.split('@')[0];

    const normalizedEmail = email.trim().toLowerCase();
    if (apiAccountsByEmail.has(normalizedEmail)) {
      res.status(409).json({ error: 'AccountExists', message: 'An API account with this email already exists.' });
      return;
    }

    // Never allow self-registration as admin over unverified REST email/password
    const assignedRole: UserRole = requestedRole === 'developer' ? 'developer' : 'viewer';
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const uid = `api_${crypto.randomBytes(8).toString('hex')}`;

    const account: ApiAccount = {
      uid,
      email: normalizedEmail,
      displayName: cleanName,
      role: assignedRole,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    apiAccountsByEmail.set(normalizedEmail, account);

    const { token, expiresAt } = signApiJwt(account);
    res.status(201).json({
      tokenType: 'Bearer',
      accessToken: token,
      expiresAt,
      user: {
        uid: account.uid,
        email: account.email,
        displayName: account.displayName,
        role: account.role,
        authMode: 'api_jwt',
      },
    });
  });

  // Authenticate via REST API credentials
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: unknown; password?: unknown };
    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0 || password.length > 128) {
      res.status(400).json({ error: 'InvalidCredentialsFormat', message: 'Enter a valid email and password.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const account = apiAccountsByEmail.get(normalizedEmail);
    if (!account || !verifyPassword(password, account.salt, account.passwordHash)) {
      res.status(401).json({ error: 'InvalidCredentials', message: 'Email or password is incorrect.' });
      return;
    }

    const { token, expiresAt } = signApiJwt(account);
    res.json({
      tokenType: 'Bearer',
      accessToken: token,
      expiresAt,
      user: {
        uid: account.uid,
        email: account.email,
        displayName: account.displayName,
        role: account.role,
        authMode: 'api_jwt',
      },
    });
  });

  // Verify either Firebase ID token or API JWT Bearer token
  app.post('/api/session/verify', requireRole('viewer'), (req: AuthedRequest, res: Response) => {
    res.json({
      verified: true,
      caller: req.caller,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Read role-scoped protected resources
  app.get('/api/resources', requireRole('viewer'), (req: AuthedRequest, res: Response) => {
    const caller = req.caller!;
    const callerWeight = ROLE_WEIGHT[caller.role];
    const permitted = apiResources.filter((item) => ROLE_WEIGHT[item.minRole] <= callerWeight);
    res.json({
      callerRole: caller.role,
      totalAvailable: apiResources.length,
      items: permitted,
    });
  });

  // Create protected resource (requires developer or admin)
  app.post('/api/resources', requireRole('developer'), (req: AuthedRequest, res: Response) => {
    const caller = req.caller!;
    const { title, category, minRole } = req.body as {
      title?: unknown;
      category?: unknown;
      minRole?: unknown;
    };
    if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 80) {
      res.status(400).json({ error: 'InvalidTitle', message: 'Title must be 2 to 80 characters.' });
      return;
    }
    const cleanCategory = typeof category === 'string' && category.trim().length > 0
      ? category.trim().slice(0, 40)
      : 'Flutter Client';
    const targetRole: UserRole =
      minRole === 'admin' && caller.role === 'admin'
        ? 'admin'
        : minRole === 'developer'
          ? 'developer'
          : 'viewer';

    const item: ApiResourceItem = {
      id: `res_${crypto.randomBytes(5).toString('hex')}`,
      title: title.trim(),
      category: cleanCategory,
      minRole: targetRole,
      ownerUid: caller.uid,
      updatedAt: new Date().toISOString(),
    };
    apiResources.unshift(item);
    res.status(201).json({ created: item });
  });

  // Read active API endpoint authorization policies
  app.get('/api/admin/policies', requireRole('viewer'), (req: AuthedRequest, res: Response) => {
    res.json({
      callerRole: req.caller!.role,
      policies: apiPolicies,
    });
  });

  // Admin-only policy update
  app.post('/api/admin/policies', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const { policyId, minRole, enabled } = req.body as {
      policyId?: unknown;
      minRole?: unknown;
      enabled?: unknown;
    };
    if (typeof policyId !== 'string') {
      res.status(400).json({ error: 'InvalidPolicyId', message: 'Provide a valid policyId.' });
      return;
    }
    const target = apiPolicies.find((p) => p.policyId === policyId);
    if (!target) {
      res.status(404).json({ error: 'NotFound', message: 'Policy not found.' });
      return;
    }
    if (minRole === 'viewer' || minRole === 'developer' || minRole === 'admin') {
      target.minRole = minRole;
    }
    if (typeof enabled === 'boolean') {
      target.enabled = enabled;
    }
    res.json({ updated: target });
  });

  // Vite middleware in development, static assets in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DartGate server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
