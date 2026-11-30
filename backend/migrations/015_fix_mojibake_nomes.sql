-- ============================================================
-- Intranet HBP — Corrige nomes de arquivos com acento quebrado (015)
-- Ex.: "OrientaÃ§Ã£o" → "Orientação". UTF-8 que foi lido como Latin1.
-- Só altera quando a conversão é válida (nomes certos ficam como estão).
-- Idempotente: pode rodar em todo deploy.
-- ============================================================

DO $$
DECLARE
  r RECORD;
  n TEXT;
  o TEXT;
BEGIN
  FOR r IN
    SELECT id, name, original_name
      FROM documents
     WHERE name ~ '[ÃÂ]' OR original_name ~ '[ÃÂ]'
  LOOP
    BEGIN
      n := convert_from(convert_to(r.name, 'LATIN1'), 'UTF8');
    EXCEPTION WHEN OTHERS THEN
      n := r.name;
    END;
    BEGIN
      o := convert_from(convert_to(r.original_name, 'LATIN1'), 'UTF8');
    EXCEPTION WHEN OTHERS THEN
      o := r.original_name;
    END;
    IF n IS DISTINCT FROM r.name OR o IS DISTINCT FROM r.original_name THEN
      UPDATE documents SET name = n, original_name = o WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
