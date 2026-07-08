// Dummy Product Data
const products = [
  { id: '101', name: 'Laptop', price: 999.99, description: 'High performance development laptop' },
  { id: '102', name: 'Mechanical Keyboard', price: 129.99, description: 'Tactile mechanical keyboard' },
  { id: '103', name: 'UltraWide Monitor', price: 449.99, description: '34-inch curved ultra-wide monitor' }
];

// GET /products
export const getAllProducts = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      count: products.length,
      data: products
    });
  } catch (error) {
    next(error);
  }
};

// GET /products/:id
export const getProductById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const product = products.find(p => p.id === id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: `Product with id ${id} not found`
      });
    }

    res.status(200).json({
      success: true,
      data: product
    });
  } catch (error) {
    next(error);
  }
};

// GET /health
export const health = (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'Product Service',
    timestamp: new Date().toISOString()
  });
};
