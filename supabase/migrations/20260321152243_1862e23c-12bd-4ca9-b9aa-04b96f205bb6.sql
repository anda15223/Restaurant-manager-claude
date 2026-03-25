
-- Fix typo: koll1 → kolli and make global
UPDATE product_pack_conversions 
SET normalized_unit = 'kolli', supplier_id = NULL
WHERE id = '6c0473d5-eabb-4c99-bf52-0e44f00dfedf';
