/**
 * User Controller — User Service Instance #3 (port 5005)
 *
 * Each instance carries the same user data.
 * The `servedBy` field in the health endpoint reveals which
 * instance handled the request — making round-robin rotation
 * clearly visible in Postman / the browser.
 */

const PORT = process.env.PORT || 5005;

// Dummy User Data (identical across all instances)
const users = [
  { id: '1', name: 'John Doe',   email: 'john@example.com',  role: 'User'  },
  { id: '2', name: 'Jane Smith', email: 'jane@example.com',  role: 'Admin' },
  { id: '3', name: 'Alice Jones',email: 'alice@example.com', role: 'User'  }
];

// GET /users
export const getAllUsers = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      count: users.length,
      // 'servedBy' lets you see which instance handled this request
      servedBy: `User Service Instance #3 (port ${PORT})`,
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
      servedBy: `User Service Instance #3 (port ${PORT})`,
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
    instance: 3,
    port: PORT,
    servedBy: `User Service Instance #3 (port ${PORT})`,
    timestamp: new Date().toISOString()
  });
};
