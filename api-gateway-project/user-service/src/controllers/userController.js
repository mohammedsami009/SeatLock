// Dummy User Data
const users = [
  { id: '1', name: 'John Doe', email: 'john@example.com', role: 'User' },
  { id: '2', name: 'Jane Smith', email: 'jane@example.com', role: 'Admin' },
  { id: '3', name: 'Alice Jones', email: 'alice@example.com', role: 'User' }
];

// GET /users
export const getAllUsers = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      count: users.length,
      data: users
    });
  } catch (error) {
    next(error);
  }
};

// GET /users/:id
export const getUserById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const user = users.find(u => u.id === id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: `User with id ${id} not found`
      });
    }

    res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    next(error);
  }
};

// GET /health
export const health = (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'User Service',
    timestamp: new Date().toISOString()
  });
};
