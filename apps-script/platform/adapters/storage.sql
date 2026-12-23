-- Phase V (T-3120, adapters/files.js): Supabase Storage buckets. Only the engine (service role) reads or writes them;
-- there are no storage policies, so the browser keys cannot list or read xnk-private. xnk-public holds only the
-- photos the server code shares on purpose (coach and client profile photos) and the exercise clips published in XNK
-- Konten (T-3554, folder konten); progress photos and payment proofs
-- never go there. Paths: <tenant>/d/<id>, trash: <tenant>/trash/<id> (private).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('xnk-private', 'xnk-private', false, 6291456, null),
  ('xnk-public', 'xnk-public', true, 6291456, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4'])
on conflict (id) do nothing;
-- T-3554: a bucket made before the clips existed also takes MP4.
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'video/mp4')
  where id = 'xnk-public' and allowed_mime_types is not null and not ('video/mp4' = any (allowed_mime_types));
