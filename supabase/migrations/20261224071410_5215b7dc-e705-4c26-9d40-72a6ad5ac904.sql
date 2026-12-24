CREATE POLICY "sales_document_upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'command-sales-documents'
  AND cardinality(storage.foldername(name)) = 2
  AND (storage.foldername(name))[1] = (auth.uid())::text
  AND (storage.foldername(name))[2] ~ '^[a-f0-9]{32}$'
  AND lower(storage.extension(name)) = ANY (ARRAY['pdf','doc','docx','xls','xlsx','csv','png','jpg','jpeg','webp'])
  AND (SELECT public.command_can('quotations','create'))
);

CREATE POLICY "sales_document_read" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'command-sales-documents'
  AND (SELECT public.command_can('quotations','view'))
  AND EXISTS (
    SELECT 1 FROM public.command_records r
    WHERE r.module = 'quotations'
      AND NOT r.is_demo
      AND (r.details ->> 'storage_path') = objects.name
      AND public.command_scope(r.assigned_to, r.team)
  )
);

CREATE INDEX IF NOT EXISTS command_records_quotation_storage_path
  ON public.command_records ((details ->> 'storage_path'))
  WHERE module = 'quotations' AND details ? 'storage_path';