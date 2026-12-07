import firebaseConfig from '../../firebase-applet-config.json';

export interface FlutterFileEntry {
  path: string;
  language: 'yaml' | 'dart';
  description: string;
  content: string;
}

export function buildFlutterProjectFiles(apiBaseUrl: string): FlutterFileEntry[] {
  const cleanBaseUrl = apiBaseUrl || 'https://your-api-host.example.com';

  return [
    {
      path: 'pubspec.yaml',
      language: 'yaml',
      description: 'Flutter dependencies for Firebase Auth, Firestore, Google Sign-In, Dio, and Secure Storage.',
      content: `name: dartgate_auth_app
description: Flutter login window with REST API integration, Firebase Auth, and Firestore RBAC.
publish_to: "none"
version: 1.0.0+1

environment:
  sdk: ">=3.4.0 <4.0.0"

dependencies:
  flutter:
    sdk: flutter
  firebase_core: ^3.8.0
  firebase_auth: ^5.3.3
  cloud_firestore: ^5.5.0
  google_sign_in: ^6.2.2
  dio: ^5.7.0
  flutter_secure_storage: ^9.2.2

dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^5.0.0

flutter:
  uses-material-design: true
`,
    },
    {
      path: 'lib/config/api_config.dart',
      language: 'dart',
      description: 'Runtime environment configuration using Dart String.fromEnvironment.',
      content: `class ApiConfig {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '${cleanBaseUrl}',
  );

  static const String firebaseProjectId = '${firebaseConfig.projectId}';
  static const String firestoreDatabaseId = '${firebaseConfig.firestoreDatabaseId}';
}
`,
    },
    {
      path: 'lib/main.dart',
      language: 'dart',
      description: 'App bootstrap with Firebase initialization and live auth state gate.',
      content: `import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'screens/authorized_home_screen.dart';
import 'screens/login_screen.dart';
import 'services/auth_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  runApp(const DartGateApp());
}

class DartGateApp extends StatelessWidget {
  const DartGateApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'DartGate Auth',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF02569B),
          brightness: Brightness.light,
        ),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF38BDF8),
          brightness: Brightness.dark,
        ),
      ),
      home: StreamBuilder<User?>(
        stream: AuthService.instance.authStateChanges,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }
          if (snapshot.hasData) {
            return const AuthorizedHomeScreen();
          }
          return const LoginScreen();
        },
      ),
    );
  }
}
`,
    },
    {
      path: 'lib/services/auth_service.dart',
      language: 'dart',
      description: 'Handles Google/Firebase sign-in, REST API JWT login, and encrypted token storage.',
      content: `import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../config/api_config.dart';
import 'database_service.dart';

class AuthSession {
  const AuthSession({
    required this.uid,
    required this.email,
    required this.displayName,
    required this.role,
    required this.bearerToken,
  });

  final String uid;
  final String email;
  final String displayName;
  final String role;
  final String bearerToken;
}

class AuthService {
  AuthService._();
  static final AuthService instance = AuthService._();

  final FirebaseAuth _firebaseAuth = FirebaseAuth.instance;
  final GoogleSignIn _googleSignIn = GoogleSignIn(scopes: ['email', 'profile']);
  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();
  final Dio _dio = Dio(BaseOptions(baseUrl: ApiConfig.baseUrl));

  static const String _tokenStorageKey = 'dartgate_bearer_token';

  Stream<User?> get authStateChanges => _firebaseAuth.authStateChanges();

  Future<String?> getActiveBearerToken() async {
    final firebaseUser = _firebaseAuth.currentUser;
    if (firebaseUser != null) {
      return firebaseUser.getIdToken();
    }
    return _secureStorage.read(key: _tokenStorageKey);
  }

  Future<AuthSession> signInWithGoogle() async {
    final googleAccount = await _googleSignIn.signIn();
    if (googleAccount == null) {
      throw Exception('Google sign-in cancelled by user.');
    }

    final googleAuth = await googleAccount.authentication;
    final credential = GoogleAuthProvider.credential(
      accessToken: googleAuth.accessToken,
      idToken: googleAuth.idToken,
    );

    final userCredential = await _firebaseAuth.signInWithCredential(credential);
    final user = userCredential.user;
    if (user == null) {
      throw Exception('Firebase user session could not be created.');
    }

    final idToken = await user.getIdToken(true);
    if (idToken == null) {
      throw Exception('Unable to retrieve Firebase ID token.');
    }

    await _secureStorage.write(key: _tokenStorageKey, value: idToken);

    // Sync RBAC profile and isolated PII document in Cloud Firestore
    final role = await DatabaseService.instance.syncUserProfile(user);

    // Verify token against backend API gateway
    await _dio.post(
      '/api/session/verify',
      options: Options(headers: {'Authorization': 'Bearer \$idToken'}),
    );

    return AuthSession(
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName ?? 'Flutter User',
      role: role,
      bearerToken: idToken,
    );
  }

  Future<AuthSession> signInWithApi({
    required String email,
    required String password,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/auth/login',
      data: {'email': email.trim(), 'password': password},
    );

    final data = response.data ?? <String, dynamic>{};
    final token = data['accessToken'] as String? ?? '';
    final user = data['user'] as Map<String, dynamic>? ?? <String, dynamic>{};

    if (token.isEmpty) {
      throw Exception('API did not return an access token.');
    }

    await _secureStorage.write(key: _tokenStorageKey, value: token);

    return AuthSession(
      uid: user['uid'] as String? ?? '',
      email: user['email'] as String? ?? email,
      displayName: user['displayName'] as String? ?? 'API User',
      role: user['role'] as String? ?? 'viewer',
      bearerToken: token,
    );
  }

  Future<AuthSession> registerWithApi({
    required String email,
    required String password,
    required String displayName,
    String requestedRole = 'viewer',
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/auth/register',
      data: {
        'email': email.trim(),
        'password': password,
        'displayName': displayName.trim(),
        'requestedRole': requestedRole,
      },
    );

    final data = response.data ?? <String, dynamic>{};
    final token = data['accessToken'] as String? ?? '';
    final user = data['user'] as Map<String, dynamic>? ?? <String, dynamic>{};

    await _secureStorage.write(key: _tokenStorageKey, value: token);

    return AuthSession(
      uid: user['uid'] as String? ?? '',
      email: user['email'] as String? ?? email,
      displayName: user['displayName'] as String? ?? displayName,
      role: user['role'] as String? ?? 'viewer',
      bearerToken: token,
    );
  }

  Future<void> signOut() async {
    await _secureStorage.delete(key: _tokenStorageKey);
    await _googleSignIn.signOut();
    await _firebaseAuth.signOut();
  }
}
`,
    },
    {
      path: 'lib/services/api_client.dart',
      language: 'dart',
      description: 'Dio HTTP client with automatic Bearer token injection and 401/403 error mapping.',
      content: `import 'package:dio/dio.dart';
import '../config/api_config.dart';
import 'auth_service.dart';

class ApiAuthorizationException implements Exception {
  ApiAuthorizationException(this.statusCode, this.message);

  final int statusCode;
  final String message;

  @override
  String toString() => 'HTTP \$statusCode: \$message';
}

class ApiClient {
  ApiClient._() {
    _dio = Dio(
      BaseOptions(
        baseUrl: ApiConfig.baseUrl,
        connectTimeout: const Duration(seconds: 10),
        receiveTimeout: const Duration(seconds: 15),
        headers: {'Content-Type': 'application/json'},
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await AuthService.instance.getActiveBearerToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer \$token';
          }
          handler.next(options);
        },
        onError: (error, handler) {
          final statusCode = error.response?.statusCode ?? 500;
          final body = error.response?.data;
          final serverMessage = body is Map<String, dynamic>
              ? (body['message'] as String? ?? 'Request failed')
              : 'Network error';
          if (statusCode == 401 || statusCode == 403) {
            handler.reject(
              DioException(
                requestOptions: error.requestOptions,
                error: ApiAuthorizationException(statusCode, serverMessage),
                response: error.response,
              ),
            );
            return;
          }
          handler.next(error);
        },
      ),
    );
  }

  static final ApiClient instance = ApiClient._();
  late final Dio _dio;

  Future<List<Map<String, dynamic>>> fetchResources() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/resources');
    final items = response.data?['items'] as List<dynamic>? ?? [];
    return items.cast<Map<String, dynamic>>();
  }

  Future<Map<String, dynamic>> createResource({
    required String title,
    required String category,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/resources',
      data: {'title': title, 'category': category, 'minRole': 'developer'},
    );
    return response.data ?? <String, dynamic>{};
  }
}
`,
    },
    {
      path: 'lib/services/database_service.dart',
      language: 'dart',
      description: 'Cloud Firestore RBAC service with PII split collections and immutable audit logs.',
      content: `import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import '../config/api_config.dart';

class DatabaseService {
  DatabaseService._();
  static final DatabaseService instance = DatabaseService._();

  FirebaseFirestore get _db => FirebaseFirestore.instanceFor(
        app: Firebase.app(),
        databaseId: ApiConfig.firestoreDatabaseId,
      );

  Future<String> syncUserProfile(User user) async {
    final userDoc = _db.collection('users').doc(user.uid);
    final privateDoc = userDoc.collection('private').doc('info');

    final snapshot = await userDoc.get();
    String role = 'viewer';

    if (!snapshot.exists) {
      await userDoc.set({
        'uid': user.uid,
        'displayName': user.displayName ?? 'Flutter User',
        'role': role,
        'authProvider': 'google',
        'isActive': true,
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } else {
      role = snapshot.data()?['role'] as String? ?? 'viewer';
      await userDoc.update({
        'displayName': user.displayName ?? 'Flutter User',
        'updatedAt': FieldValue.serverTimestamp(),
      });
    }

    if (user.email != null) {
      await privateDoc.set({
        'uid': user.uid,
        'email': user.email,
        'devicePlatform': 'flutter_android',
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    }

    await recordAuditEvent(
      uid: user.uid,
      eventType: 'login_success',
      endpoint: 'firebase.auth.google',
      statusCode: 200,
    );

    return role;
  }

  Future<void> recordAuditEvent({
    required String uid,
    required String eventType,
    required String endpoint,
    required int statusCode,
  }) async {
    final logId = 'log_\${DateTime.now().millisecondsSinceEpoch}';
    await _db.collection('auth_logs').doc(logId).set({
      'logId': logId,
      'uid': uid,
      'eventType': eventType,
      'endpoint': endpoint,
      'statusCode': statusCode,
      'platform': 'flutter_android',
      'createdAt': FieldValue.serverTimestamp(),
    });
  }
}
`,
    },
    {
      path: 'lib/screens/login_screen.dart',
      language: 'dart',
      description: 'Material 3 Login & Registration window with validation, API auth, and Google Sign-In.',
      content: `import 'package:flutter/material.dart';
import '../services/auth_service.dart';
import 'authorized_home_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  final _nameController = TextEditingController();

  bool _isRegisterMode = false;
  bool _obscurePassword = true;
  bool _obscureConfirmPassword = true;
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _submitEmailAuth() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final session = _isRegisterMode
          ? await AuthService.instance.registerWithApi(
              email: _emailController.text,
              password: _passwordController.text,
              displayName: _nameController.text,
            )
          : await AuthService.instance.signInWithApi(
              email: _emailController.text,
              password: _passwordController.text,
            );

      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => AuthorizedHomeScreen(initialSession: session),
        ),
      );
    } catch (err) {
      setState(() => _errorMessage = err.toString());
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _submitGoogleSignIn() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      await AuthService.instance.signInWithGoogle();
    } catch (err) {
      setState(() => _errorMessage = err.toString());
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      _isRegisterMode ? 'Sign Up' : 'Log In',
                      style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Log in to access protected API endpoints and Firestore records.',
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            color: scheme.onSurfaceVariant,
                          ),
                    ),
                    const SizedBox(height: 24),
                    SegmentedButton<bool>(
                      segments: const [
                        ButtonSegment(value: false, label: Text('Log In')),
                        ButtonSegment(value: true, label: Text('Sign Up')),
                      ],
                      selected: {_isRegisterMode},
                      onSelectionChanged: (selection) {
                        setState(() {
                          _isRegisterMode = selection.first;
                          _errorMessage = null;
                        });
                      },
                    ),
                    const SizedBox(height: 20),
                    if (_isRegisterMode) ...[
                      TextFormField(
                        controller: _nameController,
                        decoration: const InputDecoration(
                          labelText: 'Full Name',
                          border: OutlineInputBorder(),
                        ),
                        validator: (val) =>
                            (val == null || val.trim().isEmpty) ? 'Enter your name' : null,
                      ),
                      const SizedBox(height: 16),
                    ],
                    TextFormField(
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Email Address',
                        border: OutlineInputBorder(),
                      ),
                      validator: (val) {
                        if (val == null || !val.contains('@')) {
                          return 'Enter a valid email address';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _passwordController,
                      obscureText: _obscurePassword,
                      decoration: InputDecoration(
                        labelText: 'Password',
                        border: const OutlineInputBorder(),
                        suffixIcon: IconButton(
                          onPressed: () =>
                              setState(() => _obscurePassword = !_obscurePassword),
                          icon: Icon(
                            _obscurePassword ? Icons.visibility : Icons.visibility_off,
                          ),
                        ),
                      ),
                      validator: (val) {
                        if (val == null || val.length < 8) {
                          return 'Minimum 8 characters required';
                        }
                        return null;
                      },
                    ),
                    if (_isRegisterMode) ...[
                      const SizedBox(height: 16),
                      TextFormField(
                        controller: _confirmPasswordController,
                        obscureText: _obscureConfirmPassword,
                        decoration: InputDecoration(
                          labelText: 'Confirm Password',
                          border: const OutlineInputBorder(),
                          suffixIcon: IconButton(
                            onPressed: () => setState(
                              () => _obscureConfirmPassword = !_obscureConfirmPassword,
                            ),
                            icon: Icon(
                              _obscureConfirmPassword
                                  ? Icons.visibility
                                  : Icons.visibility_off,
                            ),
                          ),
                        ),
                        validator: (val) {
                          if (val != _passwordController.text) {
                            return 'Passwords do not match';
                          }
                          return null;
                        },
                      ),
                    ],
                    if (_errorMessage != null) ...[
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.errorContainer,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          _errorMessage!,
                          style: TextStyle(color: scheme.onErrorContainer),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _isLoading ? null : _submitEmailAuth,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      child: _isLoading
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Text(_isRegisterMode ? 'Sign Up via API' : 'Log In via API'),
                    ),
                    const SizedBox(height: 16),
                    const Row(
                      children: [
                        Expanded(child: Divider()),
                        Padding(
                          padding: EdgeInsets.symmetric(horizontal: 12),
                          child: Text('or'),
                        ),
                        Expanded(child: Divider()),
                      ],
                    ),
                    const SizedBox(height: 16),
                    OutlinedButton.icon(
                      onPressed: _isLoading ? null : _submitGoogleSignIn,
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      icon: const Icon(Icons.verified_user_outlined),
                      label: const Text('Continue with Google (Firebase)'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
`,
    },
    {
      path: 'lib/screens/authorized_home_screen.dart',
      language: 'dart',
      description: 'Post-login Flutter dashboard displaying active role permissions and protected API calls.',
      content: `import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../services/auth_service.dart';
import 'login_screen.dart';

class AuthorizedHomeScreen extends StatefulWidget {
  const AuthorizedHomeScreen({super.key, this.initialSession});

  final AuthSession? initialSession;

  @override
  State<AuthorizedHomeScreen> createState() => _AuthorizedHomeScreenState();
}

class _AuthorizedHomeScreenState extends State<AuthorizedHomeScreen> {
  List<Map<String, dynamic>> _resources = [];
  String? _statusMessage;
  bool _loading = false;

  Future<void> _loadResources() async {
    setState(() {
      _loading = true;
      _statusMessage = null;
    });
    try {
      final items = await ApiClient.instance.fetchResources();
      setState(() {
        _resources = items;
        _statusMessage = 'Loaded \${items.length} authorized records.';
      });
    } catch (err) {
      setState(() => _statusMessage = err.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _signOut() async {
    await AuthService.instance.signOut();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.initialSession;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Authorized Workspace'),
        actions: [
          IconButton(
            onPressed: _signOut,
            icon: const Icon(Icons.logout),
            tooltip: 'Sign Out',
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            session?.displayName ?? 'Authenticated Session',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 4),
          Text('Role: \${session?.role ?? 'verified'} · \${session?.email ?? 'Firebase User'}'),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _loading ? null : _loadResources,
            child: const Text('Fetch Protected API Resources'),
          ),
          if (_statusMessage != null) ...[
            const SizedBox(height: 12),
            Text(_statusMessage!),
          ],
          const SizedBox(height: 16),
          for (final item in _resources)
            ListTile(
              title: Text(item['title'] as String? ?? 'Resource'),
              subtitle: Text('Required role: \${item['minRole']}'),
            ),
        ],
      ),
    );
  }
}
`,
    },
  ];
}
