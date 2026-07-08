// POST /register
export const register = async (req, res, next) => {
  try {
    const { email, password, name } = req.body;
    
    // Simulate user creation
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    res.status(201).json({
      success: true,
      message: 'User registered successfully (Dummy Response)',
      user: {
        id: 'dummy-user-id-12345',
        email,
        name: name || 'Mock User'
      }
    });
  } catch (error) {
    next(error);
  }
};

// POST /login
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Login successful (Dummy Response)',
      token: 'dummy-jwt-token-xyz789',
      user: {
        id: 'dummy-user-id-12345',
        email
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /health
export const health = (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'Auth Service',
    timestamp: new Date().toISOString()
  });
};
