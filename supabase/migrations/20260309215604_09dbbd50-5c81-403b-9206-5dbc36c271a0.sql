
-- Delete inventory snapshots for test products
DELETE FROM inventory_snapshots WHERE product_id IN (SELECT id FROM products);

-- Delete product aliases
DELETE FROM product_aliases WHERE product_id IN (SELECT id FROM products);

-- Delete all products (they are all test data)
DELETE FROM products;
