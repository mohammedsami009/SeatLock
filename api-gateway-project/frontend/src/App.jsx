import React, { useState, useEffect } from 'react';
import './App.css';

// ============================================================
// GATEWAY_URL is the ONLY address the frontend knows about.
// The frontend has NO knowledge of ports 5001, 5002, or 5003.
// The reverse proxy inside the gateway handles routing.
// ============================================================
const GATEWAY_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const SERVICES = [
  {
    name: 'Gateway',
    tag: 'gateway',
    healthPath: '/',
    endpoints: [
      { method: 'GET', path: '/', description: 'Gateway status check' }
    ]
  },
  {
    name: 'Auth Service',
    tag: 'auth',
    // Health check is now proxied through the gateway: /auth/health → :5001/health
    healthPath: '/auth/health',
    endpoints: [
      {
        method: 'POST',
        path: '/auth/register',
        description: 'Register a new user',
        defaultBody: '{\n  "email": "dev@example.com",\n  "password": "securepassword123",\n  "name": "Dev User"\n}'
      },
      {
        method: 'POST',
        path: '/auth/login',
        description: 'Authenticate user credentials',
        defaultBody: '{\n  "email": "dev@example.com",\n  "password": "securepassword123"\n}'
      },
      { method: 'GET', path: '/auth/health', description: 'Auth service health' }
    ]
  },
  {
    name: 'User Service',
    tag: 'user',
    // Health check is now proxied through the gateway: /users/health → :5002/health
    healthPath: '/users/health',
    endpoints: [
      { method: 'GET', path: '/users', description: 'Get all users' },
      { method: 'GET', path: '/users/1', description: 'Get user by ID' },
      { method: 'GET', path: '/users/health', description: 'User service health' }
    ]
  },
  {
    name: 'Product Service',
    tag: 'product',
    // Health check is now proxied through the gateway: /products/health → :5003/health
    healthPath: '/products/health',
    endpoints: [
      { method: 'GET', path: '/products', description: 'Get all products' },
      { method: 'GET', path: '/products/101', description: 'Get product by ID' },
      { method: 'GET', path: '/products/health', description: 'Product service health' }
    ]
  }
];

function App() {
  const [healthStatus, setHealthStatus] = useState(
    Object.fromEntries(SERVICES.map(s => [s.tag, 'checking']))
  );
  const [testing, setTesting] = useState(false);
  const [requestMethod, setRequestMethod] = useState('GET');
  const [requestUrl, setRequestUrl] = useState(`${GATEWAY_URL}/`);
  const [requestBody, setRequestBody] = useState('');
  const [authToken, setAuthToken] = useState('');
  const [responseInfo, setResponseInfo] = useState({
    status: null,
    time: null,
    body: '// Response output will appear here.\n// Click any route below or type a URL and hit Send Request.\n// All traffic routes through http://localhost:5000'
  });

  const checkHealth = async () => {
    const next = {};
    await Promise.all(
      SERVICES.map(async (service) => {
        try {
          // All health pings go through the gateway — not the service directly
          const res = await fetch(`${GATEWAY_URL}${service.healthPath}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
          });
          next[service.tag] = res.ok ? 'online' : 'offline';
        } catch {
          next[service.tag] = 'offline';
        }
      })
    );
    setHealthStatus(next);
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleSelectEndpoint = (endpoint) => {
    setRequestMethod(endpoint.method);
    setRequestUrl(`${GATEWAY_URL}${endpoint.path}`);
    setRequestBody(endpoint.defaultBody || '');
  };

  const handleSendRequest = async (e) => {
    e.preventDefault();
    setTesting(true);
    const startTime = Date.now();

    try {
      const options = {
        method: requestMethod,
        headers: { 'Content-Type': 'application/json' }
      };
      if (authToken) {
        options.headers['Authorization'] = `Bearer ${authToken}`;
      }
      if (['POST', 'PUT', 'PATCH'].includes(requestMethod) && requestBody) {
        options.body = requestBody;
      }

      const res = await fetch(requestUrl, options);
      const data = await res.json();
      const elapsed = Date.now() - startTime;

      setResponseInfo({
        status: `${res.status} ${res.statusText}`,
        isOk: res.ok,
        time: `${elapsed}ms`,
        body: JSON.stringify(data, null, 2)
      });
    } catch (err) {
      const elapsed = Date.now() - startTime;
      setResponseInfo({
        status: 'Network Error',
        isOk: false,
        time: `${elapsed}ms`,
        body: JSON.stringify({
          error: err.message,
          note: 'Could not reach the gateway. Make sure it is running on port 5000.'
        }, null, 2)
      });
    } finally {
      setTesting(false);
      checkHealth();
    }
  };

  return (
    <div className="dashboard-container">
      <header className="header">
        <div className="logo-section">
          <h1>DevStack API Gateway</h1>
          <p>Phase 2: Reverse Proxy — All traffic routes through <code style={{ color: 'var(--color-accent)' }}>localhost:5000</code></p>
        </div>
        <div className="global-actions">
          <button className="btn btn-secondary" onClick={checkHealth}>
            🔄 Refresh Health Status
          </button>
        </div>
      </header>

      {/* Microservices Grid */}
      <section className="services-grid">
        {SERVICES.map((service) => (
          <div className="service-card" key={service.tag}>
            <div className="card-header">
              <h3>{service.name}</h3>
              <span className="port-badge">:5000/{service.tag !== 'gateway' ? service.tag : ''}</span>
            </div>

            <div className="status-indicator">
              <span className={`status-dot ${healthStatus[service.tag]}`}></span>
              <span style={{ textTransform: 'capitalize' }}>
                Status: {healthStatus[service.tag]}
              </span>
            </div>

            <div className="endpoint-list">
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Gateway Routes:
              </span>
              {service.endpoints.map((endpoint, idx) => (
                <div
                  className="endpoint-item"
                  key={idx}
                  onClick={() => handleSelectEndpoint(endpoint)}
                  title="Click to load into sandbox"
                >
                  <span className={`method ${endpoint.method.toLowerCase()}`}>
                    {endpoint.method}
                  </span>
                  <span>{endpoint.path}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* Interactive API Sandbox */}
      <section className="tester-section">
        <h2>Interactive API Sandbox</h2>
        <p style={{ marginTop: '-1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          All requests are sent exclusively to <code style={{ color: 'var(--color-accent)' }}>http://localhost:5000</code>.
          The gateway transparently forwards them to the correct microservice.
        </p>
        <div className="tester-grid">

          {/* Request Composer */}
          <form onSubmit={handleSendRequest} className="request-composer">
            <div className="form-group">
              <label>Request Endpoint</label>
              <div className="url-input-container">
                <select
                  className="method-select"
                  value={requestMethod}
                  onChange={(e) => setRequestMethod(e.target.value)}
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
                <input
                  type="text"
                  className="url-input"
                  value={requestUrl}
                  onChange={(e) => setRequestUrl(e.target.value)}
                  placeholder="http://localhost:5000/..."
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ marginTop: '1rem' }}>
              <label>Authorization Token (JWT)</label>
              <input
                type="text"
                className="url-input"
                style={{ width: '100%', padding: '0.8rem', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', boxSizing: 'border-box', marginTop: '0.5rem' }}
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                placeholder="Paste token here for protected routes..."
              />
            </div>

            {['POST', 'PUT', 'PATCH'].includes(requestMethod) && (
              <div className="form-group" style={{ marginTop: '1rem' }}>
                <label>JSON Request Body</label>
                <textarea
                  className="body-input"
                  value={requestBody}
                  onChange={(e) => setRequestBody(e.target.value)}
                  placeholder='{ "key": "value" }'
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{ marginTop: '1.5rem', width: '100%', padding: '0.8rem' }}
              disabled={testing}
            >
              {testing ? 'Forwarding via Gateway...' : '🚀 Send Request'}
            </button>
          </form>

          {/* Response Inspector */}
          <div className="response-panel">
            <div className="response-header">
              <span className="response-title">Console Output</span>
              <div style={{ display: 'flex', gap: '0.8rem' }}>
                {responseInfo.status && (
                  <span className={`status-badge ${responseInfo.isOk ? 'success' : 'error'}`}>
                    {responseInfo.status}
                  </span>
                )}
                {responseInfo.time && (
                  <span className="status-badge" style={{ background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' }}>
                    {responseInfo.time}
                  </span>
                )}
              </div>
            </div>
            <pre className="response-content">
              {responseInfo.body}
            </pre>
          </div>

        </div>
      </section>

      <footer className="footer">
        <p>API Gateway Project • Phase 2: Reverse Proxy • <code>Vite + React</code> on Port 3000</p>
      </footer>
    </div>
  );
}

export default App;
