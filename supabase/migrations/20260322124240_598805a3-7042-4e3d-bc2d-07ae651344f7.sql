-- Merge product bff09ee1 (code 27, no setup) INTO 5bc3a095 (code 22, "Tuna for Tuna Steak", has setup)

UPDATE inventory_movements SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE inventory_balances SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE inventory_snapshots SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE supplier_price_history SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE product_aliases SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE reconciliation_records SET product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE purchase_line_items SET final_product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE final_product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';
UPDATE purchase_line_items SET detected_product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE detected_product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE inventory_lines SET final_product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE final_product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';
UPDATE inventory_lines SET detected_product_id = '5bc3a095-e4f2-4274-84a2-8f7efe4ba9ca' WHERE detected_product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

DELETE FROM location_products WHERE product_id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';

UPDATE products SET is_active = false, name = name || ' [MERGED]' WHERE id = 'bff09ee1-fc8e-488a-bf18-e5396022cfcd';