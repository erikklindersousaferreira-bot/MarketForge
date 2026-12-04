-- ============================================================
-- MarketForge — Etapa 22: gerador interno de orçamentos
-- Função que salva o orçamento e troca os itens numa única transação.
-- Os totais chegam já calculados pela rota do servidor (lib/orcamento.ts).
-- Pode rodar de novo sem problema.
-- ============================================================

CREATE OR REPLACE FUNCTION public.com_salvar_orcamento(p_orc JSONB, p_itens JSONB, p_evento TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_id UUID := NULLIF(p_orc->>'id', '')::UUID;
BEGIN
  IF mf_papel() NOT IN ('admin', 'equipe') THEN RAISE EXCEPTION 'Sem permissão'; END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.com_orcamentos (origem, status, criado_por) VALUES ('interno', 'rascunho', auth.uid())
    RETURNING id INTO v_id;
    INSERT INTO public.com_eventos (orcamento_id, tipo, descricao, usuario_id) VALUES (v_id, 'criado', 'Orçamento criado', auth.uid());
  END IF;

  UPDATE public.com_orcamentos SET
    status               = COALESCE(NULLIF(p_orc->>'status', ''), status),
    cliente_id           = NULLIF(p_orc->>'cliente_id', '')::UUID,
    contato_nome         = NULLIF(p_orc->>'contato_nome', ''),
    contato_empresa      = NULLIF(p_orc->>'contato_empresa', ''),
    contato_whatsapp     = NULLIF(p_orc->>'contato_whatsapp', ''),
    contato_email        = NULLIF(p_orc->>'contato_email', ''),
    contato_cidade       = NULLIF(p_orc->>'contato_cidade', ''),
    titulo               = NULLIF(p_orc->>'titulo', ''),
    apresentacao         = NULLIF(p_orc->>'apresentacao', ''),
    observacoes          = NULLIF(p_orc->>'observacoes', ''),
    observacoes_internas = NULLIF(p_orc->>'observacoes_internas', ''),
    data_desejada        = NULLIF(p_orc->>'data_desejada', '')::DATE,
    validade             = NULLIF(p_orc->>'validade', '')::DATE,
    prazo_texto          = NULLIF(p_orc->>'prazo_texto', ''),
    condicoes_pagamento  = NULLIF(p_orc->>'condicoes_pagamento', ''),
    entrada_pct          = COALESCE((p_orc->>'entrada_pct')::NUMERIC, 50),
    condicoes            = COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_orc->'condicoes', '[]'::jsonb))), '{}'),
    desconto_tipo        = COALESCE(NULLIF(p_orc->>'desconto_tipo', ''), 'valor'),
    desconto_valor       = COALESCE((p_orc->>'desconto_valor')::NUMERIC, 0),
    taxas                = COALESCE(p_orc->'taxas', '[]'::jsonb),
    verba_midia_centavos = COALESCE((p_orc->>'verba_midia_centavos')::INT, 0),
    subtotal_centavos    = COALESCE((p_orc->>'subtotal_centavos')::INT, 0),
    economia_centavos    = COALESCE((p_orc->>'economia_centavos')::INT, 0),
    desconto_centavos    = COALESCE((p_orc->>'desconto_centavos')::INT, 0),
    taxas_centavos       = COALESCE((p_orc->>'taxas_centavos')::INT, 0),
    total_centavos       = COALESCE((p_orc->>'total_centavos')::INT, 0),
    tem_sob_orcamento    = COALESCE((p_orc->>'tem_sob_orcamento')::BOOLEAN, FALSE),
    tem_preco_variavel   = COALESCE((p_orc->>'tem_preco_variavel')::BOOLEAN, FALSE)
  WHERE id = v_id;

  DELETE FROM public.com_orcamento_itens WHERE orcamento_id = v_id;
  INSERT INTO public.com_orcamento_itens
    (orcamento_id, tipo, servico_id, pacote_id, nome, descricao, entregaveis, componentes, tipo_preco,
     preco_unit_centavos, preco_original_centavos, quantidade, desconto_centavos, total_centavos, ordem)
  SELECT v_id,
         t.i->>'tipo',
         NULLIF(t.i->>'servico_id', '')::UUID,
         NULLIF(t.i->>'pacote_id', '')::UUID,
         t.i->>'nome',
         NULLIF(t.i->>'descricao', ''),
         COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(t.i->'entregaveis', '[]'::jsonb))), '{}'),
         COALESCE(t.i->'componentes', '[]'::jsonb),
         COALESCE(NULLIF(t.i->>'tipo_preco', ''), 'fixo'),
         (t.i->>'preco_unit_centavos')::INT,
         (t.i->>'preco_original_centavos')::INT,
         GREATEST(1, COALESCE((t.i->>'quantidade')::INT, 1)),
         GREATEST(0, COALESCE((t.i->>'desconto_centavos')::INT, 0)),
         COALESCE((t.i->>'total_centavos')::INT, 0),
         t.n::INT
  FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS t(i, n);

  IF p_evento IS NOT NULL THEN
    INSERT INTO public.com_eventos (orcamento_id, tipo, descricao, usuario_id) VALUES (v_id, 'editado', p_evento, auth.uid());
  END IF;

  RETURN v_id;
END $$;

-- Equipe pode cadastrar clientes a partir de um orçamento (se a regra antiga ainda não permitir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clientes' AND cmd IN ('INSERT', 'ALL')) THEN
    EXECUTE 'CREATE POLICY clientes_insert_equipe ON public.clientes FOR INSERT WITH CHECK (mf_papel() IN (''admin'',''equipe''))';
  END IF;
END $$;

SELECT 'etapa 22 ok' AS resultado;
