export type UserRole = 'admin' | 'developer' | 'viewer';

export type FlutterPlatform = 'flutter_ios' | 'flutter_android' | 'flutter_web';

export type WorkbenchTab = 'simulator' | 'database' | 'api' | 'code';

export type AuthMode = 'firebase_google' | 'api_jwt';

export interface ActiveSession {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  authMode: AuthMode;
  bearerToken: string;
  expiresAt: number;
  emailVerified: boolean;
  platform: FlutterPlatform;
}

export interface AuthTraceEvent {
  id: string;
  timestamp: string;
  method: 'GET' | 'POST' | 'PUT' | 'FIRESTORE';
  endpoint: string;
  statusCode: number;
  latencyMs: number;
  authMode: AuthMode | 'none';
  summary: string;
  requestPayload?: unknown;
  responsePayload?: unknown;
}

export interface FirestoreUserRecord {
  uid: string;
  displayName: string;
  role: UserRole;
  authProvider: 'google' | 'api_jwt';
  isActive: boolean;
  email?: string;
  devicePlatform?: FlutterPlatform;
  createdAt?: string;
  updatedAt?: string;
}

export interface FirestorePolicyRecord {
  policyId: string;
  route: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  minRole: UserRole;
  description: string;
  enabled: boolean;
}

export interface FirestoreAuthLogRecord {
  logId: string;
  uid: string;
  eventType: 'login_success' | 'api_authorized' | 'api_denied' | 'role_updated' | 'logout';
  endpoint: string;
  statusCode: number;
  platform: FlutterPlatform;
  createdAt: string;
}

export interface ApiResourceItem {
  id: string;
  title: string;
  category: string;
  minRole: UserRole;
  ownerUid: string;
  updatedAt: string;
}
