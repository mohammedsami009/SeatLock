import React, { useState, useEffect } from 'react';
import './App.css';

const SERVICES = [
  {
    name: 'Gateway Service',
    port: 5000,
    baseUrl: 'http://localhost:5000',
    healthPath: '/',
    endpoints: [
      { method: 'GET', path: '/', description: 'Gateway check info' }
    ]
  },
  {
    name: 'Auth Service',
    port: 5001,
    baseUrl: 'http://localhost:5001',
    healthPath: '/health',
    endpoints: [
      { method: 'POST', path: '/register', description: 'Register mock user', defaultBody: '{\n  "email": "dev@example.com",\n  "password": "securepassword123",\n  "name": "Dev User"\n}' },
      { method: 'POST', path: '/login', description: 'Authenticate mock user', defaultBody: '{\n  "email": "dev@example.com",\n  "password": "securepassword123"\n}' },
      { method: 'GET', path: '/health', description: 'Health check status' }
    ]
  },
  {
    name: 'User Service',
    port: 5002,
    baseUrl: 'http://localhost:5002',
    healthPath: '/health',
    endpoints: [
      { method: 'GET', path: '/users', description: 'Get all dummy users' },
      { method: 'GET', path: '/users/1', description: 'Get dummy user by ID' },
      { method: 'GET', path: '/health', description: 'Health check status' }
    ]
  },
  {
    name: 'Product Service',
    port: 5003,
    baseUrl: 'http://localhost:5003',
    healthPath: '/health',
    endpoints: [
      { method: 'GET', path: '/products', description: 'Get all dummy products' },
      { method: 'GET', path: '/products/101', description: 'Get dummy product by ID' },
      { method: 'GET', path: '/health', description: 'Health check status' }
    ]
  }
];

function App() {
  const [healthStatus, setHealthStatus] = useState({
    5000: 'checking',
    5001: 'checking',
    5002: 'checking',
    5003: 'checking'
  });
  
  const [testing, setTesting] = useState(false);
  const [requestMethod, setRequestMethod] = useState('GET');
  const [requestUrl, setRequestUrl] = useState('http://localhost:5000/');
  const [requestBody, setRequestBody] = useState('');
  const [responseInfo, setResponseInfo] = useState({
    status: null,
    time: null,
    body: '// Response output will be shown here.\n// Select an endpoint or type a URL and click Send Request.'
  });

  const checkHealth = async () => {
    const updatedStatus = { ...healthStatus };
    
    await Promise.all(
      SERVICES.map(async (service) => {
        try {
          const res = await fetch(`${service.baseUrl}${service.healthPath}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
            mode: 'cors'
          });
          if (res.ok) {
            updatedStatus[service.port] = 'online';
          } else {
            updatedStatus[service.port] = 'offline';
          }
        } catch (err) {
          updatedStatus[service.port] = 'offline';
        }
      })
    );

    setHealthStatus(updatedStatus);
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleSelectEndpoint = (service, endpoint) => {
    setRequestMethod(endpoint.method);
    setRequestUrl(`${service.baseUrl}${endpoint.path}`);
    if (endpoint.method === 'POST') {
      setRequestBody(endpoint.defaultBody || '{}');
    } else {
      setRequestBody('');
    }
  };

  const handleSendRequest = async (e) => {
    e.preventDefault();
    setTesting(true);
    const startTime = Date.now();
    
    try {
      const options = {
        method: requestMethod,
        headers: {
          'Content-Type': 'application/json'
        }
      };

      if (requestMethod === 'POST' && requestBody) {
        options.body = requestBody;
      }

      const res = await fetch(requestUrl, options);
      const data = await res.json();
      const responseTime = Date.now() - startTime;
      
      setResponseInfo({
        status: `${res.status} ${res.statusText}`,
        time: `${responseTime}ms`,
        body: JSON.stringify(data, null, 2)
      });
    } catch (err) {
      const responseTime = Date.now() - startTime;
      setResponseInfo({
        status: 'Error',
        time: `${responseTime}ms`,
        body: JSON.stringify({ error: err.message, note: 'Failed to fetch. Make sure the target microservice is running locally and CORS is enabled.' }, null, 2)
      });
    } finally {
      setTesting(false);
      checkHealth(); // Refresh health statuses
    }
  };

  return (
    <div className="dashboard-container">
      <header className="header">
        <div className="logo-section">
          <h1>DevStack API Gateway</h1>
          <p>Phase 1: Architecture Dashboard & Microservices Console</p>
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
          <div className="service-card" key={service.port}>
            <div className="card-header">
              <h3>{service.name}</h3>
              <span className="port-badge">:{service.port}</span>
            </div>
            
            <div className="status-indicator">
              <span className={`status-dot ${healthStatus[service.port]}`}></span>
              <span style={{ textTransform: 'capitalize' }}>
                Status: {healthStatus[service.port]}
              </span>
            </div>

            <div className="endpoint-list">
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Available Routes:
              </span>
              {service.endpoints.map((endpoint, idx) => (
                <div 
                  className="endpoint-item" 
                  key={idx}
                  onClick={() => handleSelectEndpoint(service, endpoint)}
                  title="Click to test endpoint"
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

      {/* Interactive API Tester */}
      <section className="tester-section">
        <h2>Interactive API Sandbox</h2>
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
                  placeholder="http://localhost:5000/"
                  required
                />
              </div>
            </div>

            {requestMethod === 'POST' && (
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
              {testing ? 'Sending Request...' : '🚀 Send Request'}
            </button>
          </form>

          {/* Response Inspector */}
          <div className="response-panel">
            <div className="response-header">
              <span className="response-title">Console Output</span>
              <div style={{ display: 'flex', gap: '0.8rem' }}>
                {responseInfo.status && (
                  <span className={`status-badge ${responseInfo.status.startsWith('2') ? 'success' : 'error'}`}>
                    Status: {responseInfo.status}
                  </span>
                )}
                {responseInfo.time && (
                  <span className="status-badge" style={{ backgroundColor: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' }}>
                    Time: {responseInfo.time}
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
        <p>API Gateway Workspace Project • Running <code>Vite + React</code> on Port 3000</p>
      </footer>
    </div>
  );
}

export default App;
