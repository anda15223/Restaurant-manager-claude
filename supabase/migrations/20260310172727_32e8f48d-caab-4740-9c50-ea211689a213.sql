
-- Re-map purchase_line_items from junk products to canonical products
-- 300-600g variants → Cod Fillet 300-600g
UPDATE public.purchase_line_items SET 
  detected_product_id = '747c93e9-7379-4367-9f96-662a0db4cece',
  final_product_id = '747c93e9-7379-4367-9f96-662a0db4cece'
WHERE detected_product_id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe'
);

-- 1000g+ variants → Cod Fillet 1000g+
UPDATE public.purchase_line_items SET 
  detected_product_id = '128c7ba5-911b-4162-887a-4035e11c2455',
  final_product_id = '128c7ba5-911b-4162-887a-4035e11c2455'
WHERE detected_product_id IN (
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba'
);

-- J-Fillet variant → Cod J-Fillet 300g+
UPDATE public.purchase_line_items SET 
  detected_product_id = 'e093eb88-fbe8-44bf-a001-35fac1feb0ec',
  final_product_id = 'e093eb88-fbe8-44bf-a001-35fac1feb0ec'
WHERE detected_product_id = 'c68f3979-85e5-4ccb-80cd-064faef48576';

-- Re-map inventory_movements
UPDATE public.inventory_movements SET product_id = '747c93e9-7379-4367-9f96-662a0db4cece'
WHERE product_id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe'
);

UPDATE public.inventory_movements SET product_id = '128c7ba5-911b-4162-887a-4035e11c2455'
WHERE product_id IN (
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba'
);

UPDATE public.inventory_movements SET product_id = 'e093eb88-fbe8-44bf-a001-35fac1feb0ec'
WHERE product_id = 'c68f3979-85e5-4ccb-80cd-064faef48576';

-- Clean up any aliases pointing to junk products
DELETE FROM public.product_aliases WHERE product_id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe',
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba',
  'c68f3979-85e5-4ccb-80cd-064faef48576'
);

-- Clean up pack conversions pointing to junk products
DELETE FROM public.product_pack_conversions WHERE product_id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe',
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba',
  'c68f3979-85e5-4ccb-80cd-064faef48576'
);

-- Clean up inventory_balances pointing to junk products
DELETE FROM public.inventory_balances WHERE product_id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe',
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba',
  'c68f3979-85e5-4ccb-80cd-064faef48576'
);

-- Now delete the junk products themselves
DELETE FROM public.products WHERE id IN (
  'f859ab47-f697-4316-8284-e3188d91d4e5',
  'd8ff7f6c-f478-460b-91e5-081d5e8ec8b9',
  'c7339bec-d837-4502-a04f-72b441732ccb',
  '0e408471-9d6c-4228-8a06-7bda59a94e69',
  '2b8fcc66-bc51-4bb5-9cad-502ecacdd4af',
  'e65b74c1-7bb9-48ec-b9ac-f195d3c7acbe',
  'e442f2bc-783d-4f15-9ae8-2401bee2488a',
  '5a40d35c-be97-4962-8b7d-0aeaf683bcba',
  'c68f3979-85e5-4ccb-80cd-064faef48576'
);
