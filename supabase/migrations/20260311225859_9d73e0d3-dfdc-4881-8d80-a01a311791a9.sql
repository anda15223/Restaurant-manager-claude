-- Allow authenticated users to read files from the invoice-attachments bucket
CREATE POLICY "Authenticated users can read invoice attachments"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'invoice-attachments');
