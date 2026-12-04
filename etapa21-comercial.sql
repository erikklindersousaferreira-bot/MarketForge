-- ============================================================
-- MarketForge — Etapa 21: Central Comercial (base completa)
-- Serviços, pacotes, orçamentos, propostas, solicitações e configurações.
-- Não destrutiva e idempotente: pode rodar de novo sem duplicar nada
-- e sem sobrescrever preços que você já editou no painel.
-- Valores sempre em CENTAVOS (inteiros).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------
-- Categorias
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.com_categorias (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL UNIQUE,
  nome        TEXT NOT NULL,
  descricao   TEXT,
  icone       TEXT NOT NULL DEFAULT 'grid',
  ordem       INT  NOT NULL DEFAULT 0,
  ativo       BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Serviços avulsos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.com_servicos (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             TEXT NOT NULL UNIQUE,
  categoria_id     UUID REFERENCES public.com_categorias(id) ON DELETE SET NULL,
  subcategoria     TEXT,
  nome             TEXT NOT NULL,
  descricao_curta  TEXT,
  descricao        TEXT,
  tipo_preco       TEXT NOT NULL DEFAULT 'fixo' CHECK (tipo_preco IN ('fixo', 'a_partir', 'sob_orcamento')),
  preco_centavos   INT CHECK (preco_centavos IS NULL OR preco_centavos >= 0),
  unidade          TEXT NOT NULL DEFAULT 'unidade',
  qtd_min          INT NOT NULL DEFAULT 1 CHECK (qtd_min >= 1),
  qtd_max          INT CHECK (qtd_max IS NULL OR qtd_max >= 1),
  prazo            TEXT,
  icone            TEXT NOT NULL DEFAULT 'estrela',
  imagem_url       TEXT,
  beneficios       TEXT[] NOT NULL DEFAULT '{}',
  entregaveis      TEXT[] NOT NULL DEFAULT '{}',
  condicoes        TEXT[] NOT NULL DEFAULT '{}',
  observacoes      TEXT,
  ordem            INT NOT NULL DEFAULT 0,
  ativo            BOOLEAN NOT NULL DEFAULT TRUE,
  publico          BOOLEAN NOT NULL DEFAULT TRUE,
  destaque         BOOLEAN NOT NULL DEFAULT FALSE,
  aceita_desconto  BOOLEAN NOT NULL DEFAULT TRUE,
  arquivado_em     TIMESTAMPTZ,
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT com_servicos_preco_ok CHECK (tipo_preco = 'sob_orcamento' OR preco_centavos IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_com_servicos_categoria ON public.com_servicos(categoria_id);

-- ------------------------------------------------------------
-- Pacotes e combos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.com_pacotes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  categoria_id    UUID REFERENCES public.com_categorias(id) ON DELETE SET NULL,
  nome            TEXT NOT NULL,
  descricao       TEXT,
  publico_alvo    TEXT,
  tipo_preco      TEXT NOT NULL DEFAULT 'fixo' CHECK (tipo_preco IN ('fixo', 'a_partir')),
  preco_centavos  INT NOT NULL CHECK (preco_centavos >= 0),
  imagem_url      TEXT,
  beneficios      TEXT[] NOT NULL DEFAULT '{}',
  condicoes       TEXT[] NOT NULL DEFAULT '{}',
  prazo           TEXT,
  ordem           INT NOT NULL DEFAULT 0,
  ativo           BOOLEAN NOT NULL DEFAULT TRUE,
  publico         BOOLEAN NOT NULL DEFAULT TRUE,
  destaque        BOOLEAN NOT NULL DEFAULT FALSE,
  premium         BOOLEAN NOT NULL DEFAULT FALSE,   -- apresentação visual especial no catálogo
  arquivado_em    TIMESTAMPTZ,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Composição: serviço do cadastro (soma no "valor individual") ou item descritivo incluso (não soma)
CREATE TABLE IF NOT EXISTS public.com_pacote_itens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pacote_id   UUID NOT NULL REFERENCES public.com_pacotes(id) ON DELETE CASCADE,
  servico_id  UUID REFERENCES public.com_servicos(id) ON DELETE RESTRICT,
  descricao   TEXT,          -- texto exibido (ex.: "Cronograma de divulgação"); se vazio, usa o nome do serviço
  quantidade  INT NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  ordem       INT NOT NULL DEFAULT 0,
  CONSTRAINT com_pacote_itens_ok CHECK (servico_id IS NOT NULL OR descricao IS NOT NULL),
  CONSTRAINT com_pacote_itens_ordem UNIQUE (pacote_id, ordem)
);
CREATE INDEX IF NOT EXISTS idx_com_pacote_itens_pacote ON public.com_pacote_itens(pacote_id);

-- ------------------------------------------------------------
-- Portfólio vinculado a serviços/pacotes
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.com_portfolio (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo      TEXT NOT NULL,
  tipo        TEXT NOT NULL DEFAULT 'imagem' CHECK (tipo IN ('imagem', 'video', 'link')),
  url         TEXT NOT NULL,
  capa_url    TEXT,
  servico_id  UUID REFERENCES public.com_servicos(id) ON DELETE CASCADE,
  pacote_id   UUID REFERENCES public.com_pacotes(id) ON DELETE CASCADE,
  ordem       INT NOT NULL DEFAULT 0,
  publico     BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Configurações comerciais (chave → JSON)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.com_config (
  chave          TEXT PRIMARY KEY,
  valor          JSONB NOT NULL,
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Orçamentos / propostas
-- ------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.com_orcamento_seq START 1;

CREATE TABLE IF NOT EXISTS public.com_orcamentos (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero               TEXT NOT NULL UNIQUE,
  token                TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(18), 'hex'),  -- link público não previsível
  link_revogado        BOOLEAN NOT NULL DEFAULT FALSE,
  origem               TEXT NOT NULL DEFAULT 'interno' CHECK (origem IN ('interno', 'catalogo')),
  status               TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN (
                         'rascunho', 'solicitacao', 'em_analise', 'aguardando_envio', 'enviado', 'visualizado',
                         'negociacao', 'alteracao_solicitada', 'aprovado', 'recusado', 'expirado', 'cancelado', 'convertido')),
  cliente_id           UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  contato_nome         TEXT,
  contato_empresa      TEXT,
  contato_whatsapp     TEXT,
  contato_email        TEXT,
  contato_cidade       TEXT,
  titulo               TEXT,
  apresentacao         TEXT,
  observacoes          TEXT,          -- visíveis ao cliente
  observacoes_internas TEXT,          -- nunca vão para o cliente
  data_desejada        DATE,
  validade             DATE,
  prazo_texto          TEXT,
  condicoes_pagamento  TEXT,
  entrada_pct          NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (entrada_pct BETWEEN 0 AND 100),
  condicoes            TEXT[] NOT NULL DEFAULT '{}',
  desconto_tipo        TEXT NOT NULL DEFAULT 'valor' CHECK (desconto_tipo IN ('valor', 'percentual')),
  desconto_valor       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (desconto_valor >= 0),  -- centavos ou %
  taxas                JSONB NOT NULL DEFAULT '[]',   -- [{descricao, valor_centavos, tipo}]
  verba_midia_centavos INT NOT NULL DEFAULT 0 CHECK (verba_midia_centavos >= 0),
  subtotal_centavos    INT NOT NULL DEFAULT 0,
  economia_centavos    INT NOT NULL DEFAULT 0,
  desconto_centavos    INT NOT NULL DEFAULT 0,
  taxas_centavos       INT NOT NULL DEFAULT 0,
  total_centavos       INT NOT NULL DEFAULT 0,
  tem_sob_orcamento    BOOLEAN NOT NULL DEFAULT FALSE,
  tem_preco_variavel   BOOLEAN NOT NULL DEFAULT FALSE,
  versao_atual         INT NOT NULL DEFAULT 0,
  utm                  JSONB,
  enviado_em           TIMESTAMPTZ,
  visualizado_em       TIMESTAMPTZ,
  aprovado_em          TIMESTAMPTZ,
  convertido_em        TIMESTAMPTZ,
  conversao            JSONB,         -- ids criados na conversão (evita duplicar)
  criado_por           UUID REFERENCES public.usuarios(id) ON DELETE SET NULL,
  criado_em            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_orcamentos_status ON public.com_orcamentos(status);
CREATE INDEX IF NOT EXISTS idx_com_orcamentos_cliente ON public.com_orcamentos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_com_orcamentos_criado ON public.com_orcamentos(criado_em);

-- Número legível: MF-2026-0001
CREATE OR REPLACE FUNCTION public.com_numero_orcamento()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.numero IS NULL OR NEW.numero = '' THEN
    NEW.numero := 'MF-' || to_char(NOW() AT TIME ZONE 'America/Belem', 'YYYY') || '-' ||
                  lpad(nextval('public.com_orcamento_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_com_numero_orcamento ON public.com_orcamentos;
CREATE TRIGGER trg_com_numero_orcamento BEFORE INSERT ON public.com_orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.com_numero_orcamento();

-- Itens do orçamento: cópia congelada de nome, descrição e preço do momento
CREATE TABLE IF NOT EXISTS public.com_orcamento_itens (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id            UUID NOT NULL REFERENCES public.com_orcamentos(id) ON DELETE CASCADE,
  tipo                    TEXT NOT NULL CHECK (tipo IN ('servico', 'pacote', 'personalizado')),
  servico_id              UUID REFERENCES public.com_servicos(id) ON DELETE SET NULL,
  pacote_id               UUID REFERENCES public.com_pacotes(id) ON DELETE SET NULL,
  nome                    TEXT NOT NULL,
  descricao               TEXT,
  entregaveis             TEXT[] NOT NULL DEFAULT '{}',
  componentes             JSONB NOT NULL DEFAULT '[]',  -- itens do pacote (informativo, não soma)
  tipo_preco              TEXT NOT NULL DEFAULT 'fixo' CHECK (tipo_preco IN ('fixo', 'a_partir', 'sob_orcamento')),
  preco_unit_centavos     INT CHECK (preco_unit_centavos IS NULL OR preco_unit_centavos >= 0),
  preco_original_centavos INT,                          -- pacote: soma dos itens avulsos (para economia)
  quantidade              INT NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  desconto_centavos       INT NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
  total_centavos          INT NOT NULL DEFAULT 0,
  ordem                   INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_com_orcamento_itens_orc ON public.com_orcamento_itens(orcamento_id);

-- Versões emitidas (cópia completa no momento do envio)
CREATE TABLE IF NOT EXISTS public.com_orcamento_versoes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id    UUID NOT NULL REFERENCES public.com_orcamentos(id) ON DELETE CASCADE,
  versao          INT NOT NULL,
  snapshot        JSONB NOT NULL,
  total_centavos  INT NOT NULL,
  criado_por      UUID REFERENCES public.usuarios(id) ON DELETE SET NULL,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT com_orcamento_versoes_un UNIQUE (orcamento_id, versao)
);

-- Linha do tempo
CREATE TABLE IF NOT EXISTS public.com_eventos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id  UUID NOT NULL REFERENCES public.com_orcamentos(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL,
  descricao     TEXT,
  dados         JSONB,
  usuario_id    UUID REFERENCES public.usuarios(id) ON DELETE SET NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_eventos_orc ON public.com_eventos(orcamento_id, criado_em);

-- Aprovações registradas pelo cliente no link público
CREATE TABLE IF NOT EXISTS public.com_aprovacoes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id    UUID NOT NULL REFERENCES public.com_orcamentos(id) ON DELETE CASCADE,
  versao          INT NOT NULL,
  nome_informado  TEXT NOT NULL,
  doc_informado   TEXT,
  total_centavos  INT NOT NULL,
  condicoes       JSONB,
  ip_hash         TEXT,
  user_agent      TEXT,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Acessos e interações do catálogo público (para relatórios)
CREATE TABLE IF NOT EXISTS public.com_acessos (
  id          BIGSERIAL PRIMARY KEY,
  tipo        TEXT NOT NULL,   -- catalogo_visita, item_visto, item_adicionado, item_removido, proposta_visita
  servico_id  UUID REFERENCES public.com_servicos(id) ON DELETE SET NULL,
  pacote_id   UUID REFERENCES public.com_pacotes(id) ON DELETE SET NULL,
  orcamento_id UUID REFERENCES public.com_orcamentos(id) ON DELETE CASCADE,
  sessao      TEXT,
  utm         JSONB,
  ip_hash     TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_com_acessos_tipo ON public.com_acessos(tipo, criado_em);
CREATE INDEX IF NOT EXISTS idx_com_acessos_ip ON public.com_acessos(ip_hash, criado_em);

-- atualizado_em automático
CREATE OR REPLACE FUNCTION public.com_toca_atualizado()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.atualizado_em := NOW(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_com_servicos_atual ON public.com_servicos;
CREATE TRIGGER trg_com_servicos_atual BEFORE UPDATE ON public.com_servicos FOR EACH ROW EXECUTE FUNCTION public.com_toca_atualizado();
DROP TRIGGER IF EXISTS trg_com_pacotes_atual ON public.com_pacotes;
CREATE TRIGGER trg_com_pacotes_atual BEFORE UPDATE ON public.com_pacotes FOR EACH ROW EXECUTE FUNCTION public.com_toca_atualizado();
DROP TRIGGER IF EXISTS trg_com_orcamentos_atual ON public.com_orcamentos;
CREATE TRIGGER trg_com_orcamentos_atual BEFORE UPDATE ON public.com_orcamentos FOR EACH ROW EXECUTE FUNCTION public.com_toca_atualizado();

-- ------------------------------------------------------------
-- Segurança (RLS): só a equipe interna acessa direto.
-- Catálogo público e links de proposta passam pelas rotas do servidor,
-- que liberam apenas o que está marcado como público.
-- ------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['com_categorias','com_servicos','com_pacotes','com_pacote_itens','com_portfolio',
                           'com_config','com_orcamentos','com_orcamento_itens','com_orcamento_versoes',
                           'com_eventos','com_aprovacoes','com_acessos']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_equipe', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (mf_papel() IN (''admin'',''equipe'')) WITH CHECK (mf_papel() IN (''admin'',''equipe''))', t || '_equipe', t);
  END LOOP;
END $$;

-- Configurações e categorias: só admin altera
DROP POLICY IF EXISTS com_config_equipe ON public.com_config;
DROP POLICY IF EXISTS com_config_ler ON public.com_config;
CREATE POLICY com_config_ler ON public.com_config FOR SELECT USING (mf_papel() IN ('admin','equipe'));
DROP POLICY IF EXISTS com_config_admin ON public.com_config;
CREATE POLICY com_config_admin ON public.com_config FOR ALL USING (mf_papel() = 'admin') WITH CHECK (mf_papel() = 'admin');

-- Troca a composição de um pacote numa única transação (usada pelo painel)
CREATE OR REPLACE FUNCTION public.com_salvar_pacote_itens(p_pacote UUID, p_itens JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  IF mf_papel() NOT IN ('admin', 'equipe') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  DELETE FROM public.com_pacote_itens WHERE pacote_id = p_pacote;
  INSERT INTO public.com_pacote_itens (pacote_id, servico_id, descricao, quantidade, ordem)
  SELECT p_pacote,
         NULLIF(t.i->>'servico_id', '')::UUID,
         NULLIF(t.i->>'descricao', ''),
         GREATEST(1, COALESCE((t.i->>'quantidade')::INT, 1)),
         t.n::INT
  FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS t(i, n);
END $$;

-- ============================================================
-- DADOS INICIAIS (idempotentes: ON CONFLICT DO NOTHING)
-- ============================================================

-- Categorias
INSERT INTO public.com_categorias (slug, nome, descricao, icone, ordem) VALUES
  ('drone',       'Drone',             'Fotos e filmagens aéreas',                                  'drone',     10),
  ('video',       'Captação e vídeo',  'Vídeos com videomaker, comerciais, institucionais e eventos','video',     20),
  ('fotografia',  'Fotografia',        'Ensaios fotográficos comerciais',                           'camera',    30),
  ('design',      'Design',            'Flyers, banners, logotipos e identidade visual',            'pincel',    40),
  ('marketing',   'Marketing',         'Tráfego pago, Google, Instagram e consultoria',            'megafone',  50),
  ('tecnologia',  'Tecnologia',        'Páginas, sites, cardápios digitais e sistemas',             'codigo',    60),
  ('combos',      'Combos',            'Vídeo e design juntos, com economia',                       'camadas',   70),
  ('inauguracao', 'Inauguração',       'Campanhas completas para inaugurações',                     'bandeira',  80),
  ('presenca',    'Presença digital',  'Google, Instagram e página de links',                       'globo',     90)
ON CONFLICT (slug) DO NOTHING;

-- Serviços  (preço em centavos; NULL = sob orçamento)
WITH c AS (SELECT slug, id FROM public.com_categorias)
INSERT INTO public.com_servicos
  (slug, categoria_id, nome, descricao_curta, descricao, tipo_preco, preco_centavos, unidade, prazo, icone, entregaveis, condicoes, ordem)
SELECT s.slug, c.id, s.nome, s.curta, s.descr, s.tipo, s.preco, s.unidade, s.prazo, s.icone, s.entregaveis, s.condicoes, s.ordem
FROM (VALUES
  -- Drone (valores da proposta de drone vigente)
  ('drone-fotos', 'drone', 'Fotos aéreas', 'Até 8 fotografias aéreas tratadas, em alta resolução.',
   'Fotografias aéreas para apresentar imóveis, terrenos, empresas e espaços comerciais, com ajustes de iluminação e cor.',
   'fixo', 20000, 'unidade', 'Até 3 dias úteis após a captação', 'drone',
   ARRAY['Até 8 fotografias aéreas selecionadas','Ajustes de iluminação e cor','Entrega em alta resolução','Arquivos digitais prontos para uso'],
   ARRAY['Visita de até 40 minutos no local','Sujeito às condições climáticas e autorizações de voo'], 10),
  ('drone-filmagem-bruta', 'drone', 'Filmagem aérea sem edição', 'Até 8 clipes originais em até 4K, sem edição.',
   'Captação de imagens aéreas com entrega dos clipes originais selecionados. Indicado para quem já tem editor ou equipe de produção.',
   'fixo', 25000, 'unidade', 'Até 3 dias úteis após a captação', 'drone',
   ARRAY['Captação de imagens aéreas','Até 8 clipes originais selecionados','Filmagens em até 4K','Entrega digital dos arquivos sem edição'],
   ARRAY['Não inclui montagem, trilha sonora, legendas ou tratamento de vídeo','Visita de até 40 minutos no local'], 20),
  ('drone-video-editado', 'drone', 'Vídeo aéreo editado', '1 vídeo editado de até 1 minuto, pronto para publicar.',
   'Captação aérea com montagem profissional, correção de cor, trilha sonora licenciada e aplicação da sua logo.',
   'fixo', 35000, 'unidade', 'Até 3 dias úteis após a captação', 'drone',
   ARRAY['Captação aérea','1 vídeo editado de até 1 minuto','Cortes e montagem profissional','Correção de cor','Trilha sonora licenciada','Aplicação da logo do cliente'],
   ARRAY['Uma rodada de ajustes na edição','Visita de até 40 minutos no local'], 30),
  ('drone-cobertura-evento', 'drone', 'Cobertura aérea de evento', 'Até 3 horas de presença, 15 fotos e 1 vídeo editado.',
   'Cobertura aérea de eventos com captações em momentos planejados. As 3 horas são de presença do profissional, não de voo contínuo.',
   'fixo', 60000, 'evento', 'Até 3 dias úteis após a captação', 'drone',
   ARRAY['Até 3 horas de presença no local','Até 15 fotografias aéreas tratadas','1 vídeo editado de até 1 minuto','Clipes originais selecionados'],
   ARRAY['As 3 horas correspondem à presença do profissional, não a voo contínuo','Não são realizados voos sobre multidões'], 40),

  -- Captação e vídeo
  ('video-videomaker', 'video', 'Vídeo com videomaker', 'Gravação e edição de um vídeo de até 60 segundos.',
   'Captação terrestre com videomaker e edição do vídeo, pronto para redes sociais.',
   'fixo', 20000, 'vídeo', '5 dias úteis', 'video',
   ARRAY['Gravação de até 2 horas','1 vídeo editado de até 60 segundos','Duas rodadas de alteração'], '{}', 10),
  ('video-comercial', 'video', 'Vídeo comercial com roteiro', 'Roteiro estratégico, gravação e edição.',
   'Planejamento do conteúdo, roteiro estratégico, captação e edição de um vídeo comercial pensado para vender.',
   'fixo', 30000, 'vídeo', '5 dias úteis', 'roteiro',
   ARRAY['Planejamento e roteiro estratégico','Gravação de até 2 horas','1 vídeo editado de até 60 segundos','Duas rodadas de alteração'], '{}', 20),
  ('video-videomaker-drone', 'video', 'Vídeo com videomaker e drone', 'Imagens terrestres e aéreas em uma só produção.',
   'Combinação de imagens terrestres e aéreas em um vídeo editado.',
   'fixo', 50000, 'vídeo', '5 dias úteis', 'drone',
   ARRAY['Captação terrestre e aérea','1 vídeo editado de até 60 segundos','Duas rodadas de alteração'],
   ARRAY['Gravações com drone dependem do clima e das autorizações de voo'], 30),
  ('video-institucional', 'video', 'Vídeo institucional', 'Apresentação profissional da empresa, estrutura, equipe e serviços.',
   'Vídeo que apresenta a empresa, sua estrutura, equipe e serviços de forma profissional. O valor final depende do escopo.',
   'a_partir', 35000, 'vídeo', 'Conforme o escopo', 'predio',
   ARRAY['Roteiro da apresentação','Gravação na empresa','Vídeo editado'], '{}', 40),
  ('video-animado', 'video', 'Vídeo animado promocional', 'Produção gráfica em movimento, sem gravação presencial.',
   'Vídeo animado com textos, imagens e movimento, sem necessidade de captação presencial.',
   'fixo', 10000, 'vídeo', '5 dias úteis', 'play',
   ARRAY['1 vídeo animado','Duas rodadas de alteração'], '{}', 50),
  ('video-edicao', 'video', 'Edição de vídeo avulsa', 'Edição de materiais enviados pelo cliente.',
   'Edição profissional de vídeos gravados pelo cliente.',
   'fixo', 8000, 'vídeo', '5 dias úteis', 'tesoura',
   ARRAY['Cortes e montagem','Ajuste de cor e áudio','Duas rodadas de alteração'],
   ARRAY['Prazo conta a partir do recebimento dos arquivos'], 60),
  ('video-cobertura-evento', 'video', 'Cobertura de evento', 'Acompanhamento audiovisual por até 3 horas.',
   'Acompanhamento audiovisual do evento por até três horas, conforme o escopo contratado.',
   'fixo', 50000, 'evento', '5 dias úteis', 'calendario',
   ARRAY['Até 3 horas de cobertura','Vídeo editado do evento'], '{}', 70),
  ('video-cobertura-evento-drone', 'video', 'Cobertura de evento com videomaker e drone', 'Até 3 horas, com imagens terrestres e aéreas.',
   'Acompanhamento audiovisual do evento por até três horas, com videomaker e captação aérea com drone.',
   'fixo', 80000, 'evento', '5 dias úteis', 'drone',
   ARRAY['Até 3 horas de cobertura','Videomaker e captação aérea','Vídeo editado do evento'],
   ARRAY['Gravações com drone dependem do clima e das autorizações de voo','Não são realizados voos sobre multidões'], 80),

  -- Fotografia
  ('foto-ensaio-comercial', 'fotografia', 'Ensaio fotográfico comercial', '20 fotografias comerciais tratadas.',
   'Ensaio fotográfico para produtos, ambientes ou equipe, com entrega de 20 fotos tratadas.',
   'fixo', 20000, 'ensaio', '5 dias úteis', 'camera',
   ARRAY['20 fotografias comerciais tratadas','Entrega digital em alta resolução'], '{}', 10),

  -- Design
  ('design-flyer', 'design', 'Flyer digital', 'Arte para redes sociais e WhatsApp.',
   'Flyer digital personalizado para divulgação nas redes sociais e no WhatsApp.',
   'fixo', 5000, 'arte', '5 dias úteis', 'imagem', ARRAY['1 arte digital','Duas rodadas de alteração'], '{}', 10),
  ('design-flyer-animado', 'design', 'Flyer animado', 'Arte com movimento para stories e reels.',
   'Flyer com animação, ideal para stories, reels e status.',
   'fixo', 10000, 'arte', '5 dias úteis', 'play', ARRAY['1 arte animada','Duas rodadas de alteração'], '{}', 20),
  ('design-banner', 'design', 'Banner comercial', 'Banner para site, fachada digital ou anúncio.',
   'Banner comercial no formato que você precisar.',
   'fixo', 8000, 'arte', '5 dias úteis', 'layout', ARRAY['1 banner','Duas rodadas de alteração'], '{}', 30),
  ('design-impressao', 'design', 'Arte para impressão', 'Arquivo pronto para gráfica.',
   'Arte para materiais impressos, entregue no formato correto para a gráfica.',
   'fixo', 8000, 'arte', '5 dias úteis', 'impressora', ARRAY['1 arte em arquivo para gráfica','Duas rodadas de alteração'],
   ARRAY['A impressão física não está inclusa'], 40),
  ('design-cardapio', 'design', 'Cardápio digital (arte)', 'Cardápio em arte para WhatsApp e redes.',
   'Criação do cardápio em arte digital. O valor final depende da quantidade de páginas e itens.',
   'a_partir', 15000, 'cardápio', '5 dias úteis', 'menu', ARRAY['Cardápio em arte digital','Duas rodadas de alteração'], '{}', 50),
  ('design-logotipo', 'design', 'Criação de logotipo', 'Logo profissional para a sua marca.',
   'Criação de logotipo com propostas, ajustes e entrega nos formatos de uso.',
   'fixo', 25000, 'logotipo', '5 dias úteis', 'pena', ARRAY['Logotipo final','Versões em cores e monocromática','Arquivos para digital e impressão'], '{}', 60),
  ('design-identidade', 'design', 'Identidade visual completa', 'Logo, cores, tipografia e aplicações.',
   'Identidade visual completa da marca. O valor final depende do escopo.',
   'a_partir', 50000, 'projeto', 'Conforme o escopo', 'paleta', ARRAY['Logotipo','Paleta de cores e tipografia','Aplicações da marca','Manual de uso'], '{}', 70),
  ('design-catalogo', 'design', 'Catálogo comercial', 'Catálogo de produtos ou serviços em PDF.',
   'Catálogo comercial diagramado. O valor final depende do número de páginas.',
   'a_partir', 30000, 'catálogo', 'Conforme o escopo', 'livro', ARRAY['Catálogo diagramado em PDF','Duas rodadas de alteração'], '{}', 80),

  -- Marketing
  ('mkt-trafego-7', 'marketing', 'Gestão de tráfego pago — 7 dias', 'Campanha de anúncios por 7 dias.',
   'Configuração e gestão de campanhas de anúncios por 7 dias.',
   'fixo', 15000, 'campanha', '7 dias de campanha', 'alvo', ARRAY['Configuração da campanha','Gestão por 7 dias'],
   ARRAY['A verba dos anúncios não está inclusa e é paga direto à plataforma'], 10),
  ('mkt-trafego-15', 'marketing', 'Gestão de tráfego pago — 15 dias', 'Campanha de anúncios por 15 dias.',
   'Configuração e gestão de campanhas de anúncios por 15 dias.',
   'fixo', 30000, 'campanha', '15 dias de campanha', 'alvo', ARRAY['Configuração da campanha','Gestão por 15 dias','Acompanhamento e otimização'],
   ARRAY['A verba dos anúncios não está inclusa e é paga direto à plataforma'], 20),
  ('mkt-trafego-30', 'marketing', 'Gestão de tráfego pago — 30 dias', 'Campanha de anúncios por 30 dias.',
   'Configuração e gestão de campanhas de anúncios por 30 dias.',
   'fixo', 50000, 'campanha', '30 dias de campanha', 'alvo', ARRAY['Configuração da campanha','Gestão por 30 dias','Acompanhamento e otimização'],
   ARRAY['A verba dos anúncios não está inclusa e é paga direto à plataforma'], 30),
  ('mkt-google-meu-negocio', 'marketing', 'Configuração do Google Meu Negócio', 'Sua empresa no Google e no Maps.',
   'Criação ou ajuste do perfil da empresa no Google, com informações, fotos e categorias.',
   'fixo', 20000, 'perfil', '5 dias úteis', 'mapa', ARRAY['Perfil configurado','Fotos e informações organizadas'], '{}', 40),
  ('mkt-instagram', 'marketing', 'Otimização do Instagram', 'Perfil pronto para converter seguidores em clientes.',
   'Ajuste de bio, destaques, link e organização do perfil.',
   'fixo', 10000, 'perfil', '5 dias úteis', 'instagram', ARRAY['Bio e link ajustados','Destaques organizados','Orientações de conteúdo'], '{}', 50),
  ('mkt-consultoria', 'marketing', 'Consultoria estratégica de marketing', 'Análise, reunião estratégica e plano de ação.',
   'Consultoria para entender o momento da empresa e definir os próximos passos de marketing.',
   'fixo', 50000, 'consultoria', '5 dias úteis', 'bussola', ARRAY['Análise da empresa','Reunião estratégica','Plano de ação'], '{}', 60),
  ('mkt-planejamento-campanha', 'marketing', 'Planejamento de campanha promocional', 'Estratégia e cronograma da campanha.',
   'Planejamento de campanha para promoções, lançamentos e datas comemorativas.',
   'fixo', 20000, 'campanha', '5 dias úteis', 'calendario', ARRAY['Estratégia da campanha','Cronograma de divulgação'], '{}', 70),

  -- Tecnologia
  ('tec-pagina-links', 'tecnologia', 'Página de links personalizada', 'Todos os seus links em uma página com a sua marca.',
   'Página de links personalizada com a identidade da sua empresa.',
   'fixo', 30000, 'página', '5 dias úteis', 'link', ARRAY['Página de links personalizada','Ajustes de conteúdo'],
   ARRAY['Domínio e hospedagem, quando necessários, são cobrados à parte'], 10),
  ('tec-landing-page', 'tecnologia', 'Landing page', 'Página de vendas para campanhas e lançamentos.',
   'Landing page focada em conversão. O valor final depende do escopo.',
   'a_partir', 50000, 'página', 'Conforme o escopo', 'monitor', ARRAY['Landing page responsiva','Integração com WhatsApp'],
   ARRAY['Domínio e hospedagem são cobrados à parte'], 20),
  ('tec-site', 'tecnologia', 'Site institucional', 'Site profissional para apresentar a empresa.',
   'Site institucional responsivo. O valor final depende do número de páginas e recursos.',
   'a_partir', 90000, 'site', 'Conforme o escopo', 'globo', ARRAY['Site responsivo','Páginas institucionais','Integração com WhatsApp'],
   ARRAY['Domínio e hospedagem são cobrados à parte'], 30),
  ('tec-cardapio-interativo', 'tecnologia', 'Cardápio digital interativo', 'Cardápio online com pedidos pelo celular.',
   'Cardápio digital interativo. O valor final depende do escopo.',
   'a_partir', 40000, 'projeto', 'Conforme o escopo', 'menu', ARRAY['Cardápio online','Acesso por link e QR Code'], '{}', 40),
  ('tec-sistemas', 'tecnologia', 'Desenvolvimento de sistemas personalizados', 'Sistemas sob medida para o seu negócio.',
   'Sistemas web feitos sob medida. O valor é definido após entender o projeto.',
   'sob_orcamento', NULL, 'projeto', 'Conforme a complexidade', 'codigo', '{}', ARRAY['Licenças e serviços de terceiros são cobrados à parte'], 50),
  ('tec-automacoes', 'tecnologia', 'Automações empresariais', 'Processos automáticos para ganhar tempo.',
   'Automações de atendimento, rotinas e integrações. O valor é definido após entender o projeto.',
   'sob_orcamento', NULL, 'projeto', 'Conforme a complexidade', 'raio', '{}', ARRAY['Licenças e serviços de terceiros são cobrados à parte'], 60)
) AS s(slug, cat, nome, curta, descr, tipo, preco, unidade, prazo, icone, entregaveis, condicoes, ordem)
JOIN c ON c.slug = s.cat
ON CONFLICT (slug) DO NOTHING;

-- Pacotes
WITH c AS (SELECT slug, id FROM public.com_categorias)
INSERT INTO public.com_pacotes (slug, categoria_id, nome, descricao, publico_alvo, tipo_preco, preco_centavos, premium, ordem)
SELECT p.slug, c.id, p.nome, p.descr, p.publico, p.tipo, p.preco, p.premium, p.ordem
FROM (VALUES
  ('drone-pacote-completo', 'drone', 'Pacote completo aéreo', 'Fotos e vídeo aéreo em uma única contratação.', 'Imóveis, empresas e espaços comerciais', 'fixo', 45000, FALSE, 10),
  ('video-2-videomaker', 'video', '2 vídeos com videomaker', NULL, 'Conteúdo frequente para redes sociais', 'fixo', 38000, FALSE, 110),
  ('video-3-videomaker', 'video', '3 vídeos com videomaker', NULL, 'Conteúdo frequente para redes sociais', 'fixo', 55000, FALSE, 120),
  ('video-5-videomaker', 'video', '5 vídeos com videomaker', NULL, 'Conteúdo frequente para redes sociais', 'fixo', 80000, FALSE, 130),
  ('video-3-comerciais', 'video', '3 vídeos comerciais', NULL, 'Campanhas e divulgação de produtos', 'fixo', 80000, FALSE, 140),
  ('video-5-comerciais', 'video', '5 vídeos comerciais', NULL, 'Campanhas e divulgação de produtos', 'fixo', 125000, FALSE, 150),
  ('video-2-videomaker-drone', 'video', '2 vídeos com videomaker e drone', NULL, 'Imóveis, eventos e empresas com área externa', 'fixo', 90000, FALSE, 160),
  ('design-2-flyers', 'design', '2 flyers digitais', NULL, NULL, 'fixo', 9000, FALSE, 110),
  ('design-3-flyers', 'design', '3 flyers digitais', NULL, NULL, 'fixo', 13500, FALSE, 120),
  ('design-5-flyers', 'design', '5 flyers digitais', NULL, NULL, 'fixo', 22500, FALSE, 130),
  ('design-10-flyers', 'design', '10 flyers digitais', NULL, NULL, 'fixo', 40000, FALSE, 140),
  ('design-15-flyers', 'design', '15 flyers digitais', NULL, NULL, 'fixo', 55000, FALSE, 150),
  ('design-20-flyers', 'design', '20 flyers digitais', NULL, NULL, 'fixo', 70000, FALSE, 160),
  ('combo-essencial', 'combos', 'Combo Essencial', 'Vídeo e artes para começar a divulgar.', 'Quem quer começar a postar com qualidade', 'fixo', 27000, FALSE, 10),
  ('combo-comercial', 'combos', 'Combo Comercial', 'Vídeo com roteiro e artes para vender.', 'Divulgação de produtos e serviços', 'fixo', 35000, FALSE, 20),
  ('combo-divulgacao', 'combos', 'Combo Divulgação', 'Mais artes para manter a divulgação ativa.', 'Divulgação de produtos e serviços', 'fixo', 40000, FALSE, 30),
  ('combo-audiovisual', 'combos', 'Combo Audiovisual', 'Imagens terrestres e aéreas com artes de apoio.', 'Empresas com estrutura ou área externa', 'fixo', 60000, FALSE, 40),
  ('combo-conteudo-plus', 'combos', 'Combo Conteúdo Plus', 'Conteúdo para várias semanas de postagem.', 'Quem posta com frequência', 'fixo', 75000, FALSE, 50),
  ('combo-conteudo-pro', 'combos', 'Combo Conteúdo Pro', 'Volume alto de conteúdo com a maior economia.', 'Quem posta com frequência', 'fixo', 110000, FALSE, 60),
  ('mkt-divulgacao-express', 'marketing', 'Divulgação Express', 'Ideal para divulgação de produtos, ofertas, serviços e promoções pontuais.', 'Promoções e ofertas pontuais', 'fixo', 50000, FALSE, 110),
  ('mkt-divulgacao-promocional', 'marketing', 'Divulgação Promocional', 'Ideal para campanhas comerciais, lançamentos e datas comemorativas.', 'Lançamentos e datas comemorativas', 'fixo', 100000, FALSE, 120),
  ('inauguracao-essencial', 'inauguracao', 'Inauguração Essencial', 'Uma campanha estratégica para empresas que estão inaugurando, reinaugurando ou abrindo uma nova unidade.', 'Inaugurações e novas unidades', 'fixo', 120000, FALSE, 10),
  ('inauguracao-premium', 'inauguracao', 'Inauguração Premium', 'Uma operação completa de marketing antes, durante e depois da inauguração.', 'Inaugurações que precisam de impacto', 'fixo', 200000, TRUE, 20),
  ('presenca-basica', 'presenca', 'Presença Digital Básica', 'Sua empresa encontrada no Google e bem apresentada no Instagram.', 'Empresas que estão começando no digital', 'fixo', 50000, FALSE, 10),
  ('presenca-completa', 'presenca', 'Presença Digital Completa', 'Presença organizada e conteúdo para começar a divulgar.', 'Empresas que querem se posicionar', 'fixo', 90000, FALSE, 20),
  ('identidade-comercial', 'design', 'Identidade Comercial', 'Logotipo e artes para lançar a marca.', 'Marcas novas', 'fixo', 45000, FALSE, 210),
  ('estrutura-empresarial', 'presenca', 'Estrutura Empresarial', 'Marca, site e presença digital em um só projeto.', 'Empresas que querem estruturar tudo de uma vez', 'a_partir', 180000, FALSE, 30)
) AS p(slug, cat, nome, descr, publico, tipo, preco, premium, ordem)
JOIN c ON c.slug = p.cat
ON CONFLICT (slug) DO NOTHING;

-- Composição dos pacotes (servico_slug NULL = item descritivo incluso)
WITH itens(pacote, ordem, servico, qtd, descricao) AS (VALUES
  ('drone-pacote-completo', 1, 'drone-fotos', 1, 'Até 8 fotografias aéreas selecionadas e tratadas'),
  ('drone-pacote-completo', 2, 'drone-video-editado', 1, '1 vídeo aéreo editado de até 1 minuto'),
  ('video-2-videomaker', 1, 'video-videomaker', 2, NULL),
  ('video-3-videomaker', 1, 'video-videomaker', 3, NULL),
  ('video-5-videomaker', 1, 'video-videomaker', 5, NULL),
  ('video-3-comerciais', 1, 'video-comercial', 3, NULL),
  ('video-5-comerciais', 1, 'video-comercial', 5, NULL),
  ('video-2-videomaker-drone', 1, 'video-videomaker-drone', 2, NULL),
  ('design-2-flyers', 1, 'design-flyer', 2, NULL),
  ('design-3-flyers', 1, 'design-flyer', 3, NULL),
  ('design-5-flyers', 1, 'design-flyer', 5, NULL),
  ('design-10-flyers', 1, 'design-flyer', 10, NULL),
  ('design-15-flyers', 1, 'design-flyer', 15, NULL),
  ('design-20-flyers', 1, 'design-flyer', 20, NULL),
  ('combo-essencial', 1, 'video-videomaker', 1, NULL),
  ('combo-essencial', 2, 'design-flyer', 2, 'Flyers personalizados'),
  ('combo-comercial', 1, 'video-comercial', 1, NULL),
  ('combo-comercial', 2, 'design-flyer', 2, 'Flyers personalizados'),
  ('combo-divulgacao', 1, 'video-comercial', 1, NULL),
  ('combo-divulgacao', 2, 'design-flyer', 3, 'Flyers personalizados'),
  ('combo-audiovisual', 1, 'video-videomaker-drone', 1, NULL),
  ('combo-audiovisual', 2, 'design-flyer', 3, 'Flyers personalizados'),
  ('combo-conteudo-plus', 1, 'video-videomaker', 3, NULL),
  ('combo-conteudo-plus', 2, 'design-flyer', 5, 'Flyers personalizados'),
  ('combo-conteudo-pro', 1, 'video-videomaker', 5, NULL),
  ('combo-conteudo-pro', 2, 'design-flyer', 10, 'Flyers personalizados'),
  ('mkt-divulgacao-express', 1, 'video-comercial', 1, 'Vídeo comercial com roteiro, gravação e edição'),
  ('mkt-divulgacao-express', 2, 'design-flyer', 2, 'Flyers promocionais'),
  ('mkt-divulgacao-express', 3, NULL, 1, 'Configuração da campanha de anúncios'),
  ('mkt-divulgacao-express', 4, 'mkt-trafego-7', 1, 'Gestão de tráfego pago por 7 dias'),
  ('mkt-divulgacao-promocional', 1, 'video-comercial', 2, 'Vídeos comerciais com roteiro'),
  ('mkt-divulgacao-promocional', 2, 'design-flyer', 4, 'Flyers promocionais'),
  ('mkt-divulgacao-promocional', 3, NULL, 1, 'Configuração das campanhas'),
  ('mkt-divulgacao-promocional', 4, 'mkt-trafego-15', 1, 'Gestão de tráfego pago por 15 dias'),
  ('mkt-divulgacao-promocional', 5, NULL, 1, 'Acompanhamento e otimização dos anúncios'),
  ('inauguracao-essencial', 1, 'video-comercial', 2, 'Vídeos comerciais com roteiro'),
  ('inauguracao-essencial', 2, 'design-flyer', 4, 'Flyers personalizados'),
  ('inauguracao-essencial', 3, 'mkt-planejamento-campanha', 1, 'Planejamento estratégico da inauguração'),
  ('inauguracao-essencial', 4, NULL, 1, 'Cronograma de divulgação'),
  ('inauguracao-essencial', 5, 'mkt-trafego-15', 1, 'Gestão de tráfego pago por 15 dias'),
  ('inauguracao-essencial', 6, NULL, 1, 'Acompanhamento das campanhas'),
  ('inauguracao-premium', 1, 'video-comercial', 2, 'Vídeo comercial de pré-inauguração e vídeo complementar'),
  ('inauguracao-premium', 2, 'video-cobertura-evento-drone', 1, 'Cobertura da inauguração por até 3 horas, com videomaker e drone, e vídeo editado'),
  ('inauguracao-premium', 3, 'foto-ensaio-comercial', 1, '20 fotografias profissionais'),
  ('inauguracao-premium', 4, 'design-flyer', 5, 'Flyers personalizados'),
  ('inauguracao-premium', 5, 'mkt-planejamento-campanha', 1, 'Planejamento estratégico da campanha'),
  ('inauguracao-premium', 6, NULL, 1, 'Cronograma de divulgação'),
  ('inauguracao-premium', 7, 'mkt-trafego-30', 1, 'Gestão de tráfego pago por 30 dias'),
  ('presenca-basica', 1, 'mkt-google-meu-negocio', 1, NULL),
  ('presenca-basica', 2, 'mkt-instagram', 1, 'Otimização do perfil do Instagram'),
  ('presenca-basica', 3, 'tec-pagina-links', 1, NULL),
  ('presenca-completa', 1, 'mkt-google-meu-negocio', 1, NULL),
  ('presenca-completa', 2, 'mkt-instagram', 1, 'Otimização do perfil do Instagram'),
  ('presenca-completa', 3, 'tec-pagina-links', 1, NULL),
  ('presenca-completa', 4, 'video-comercial', 1, 'Vídeo comercial com roteiro'),
  ('presenca-completa', 5, 'design-flyer', 5, 'Flyers personalizados'),
  ('identidade-comercial', 1, 'design-logotipo', 1, NULL),
  ('identidade-comercial', 2, 'design-flyer', 5, 'Flyers personalizados'),
  ('estrutura-empresarial', 1, 'design-identidade', 1, NULL),
  ('estrutura-empresarial', 2, 'tec-site', 1, NULL),
  ('estrutura-empresarial', 3, 'mkt-google-meu-negocio', 1, NULL),
  ('estrutura-empresarial', 4, 'mkt-instagram', 1, NULL),
  ('estrutura-empresarial', 5, 'design-flyer', 5, 'Flyers personalizados'),
  ('estrutura-empresarial', 6, 'video-comercial', 1, 'Vídeo comercial com roteiro')
)
INSERT INTO public.com_pacote_itens (pacote_id, servico_id, quantidade, descricao, ordem)
SELECT p.id, s.id, i.qtd, i.descricao, i.ordem
FROM itens i
JOIN public.com_pacotes p ON p.slug = i.pacote
LEFT JOIN public.com_servicos s ON s.slug = i.servico
WHERE i.servico IS NULL OR s.id IS NOT NULL
ON CONFLICT (pacote_id, ordem) DO NOTHING;

-- Condições específicas de alguns pacotes
UPDATE public.com_pacotes SET condicoes = ARRAY['A edição do vídeo da cobertura já faz parte do pacote','Gravações com drone dependem do clima e das autorizações de voo','A verba dos anúncios não está inclusa']
  WHERE slug = 'inauguracao-premium' AND condicoes = '{}';
UPDATE public.com_pacotes SET condicoes = ARRAY['A verba dos anúncios não está inclusa e é paga direto à plataforma']
  WHERE slug IN ('mkt-divulgacao-express','mkt-divulgacao-promocional','inauguracao-essencial') AND condicoes = '{}';
UPDATE public.com_pacotes SET condicoes = ARRAY['Valor do escopo básico; páginas e recursos extras são orçados à parte','Domínio e hospedagem são cobrados à parte']
  WHERE slug = 'estrutura-empresarial' AND condicoes = '{}';

-- Configurações padrão (não sobrescreve o que já foi salvo)
INSERT INTO public.com_config (chave, valor) VALUES
  ('empresa', jsonb_build_object(
     'nome', 'MarketForge', 'cnpj', '66.347.950/0001-03', 'email', 'agenciamarketforge@gmail.com',
     'whatsapp', '5594991187661', 'whatsapp_texto', '(94) 99118-7661', 'instagram', '', 'endereco', '', 'cidade', 'Marabá — PA')),
  ('catalogo', jsonb_build_object(
     'ativo', true, 'mostrar_precos', true,
     'titulo', 'Grandes projetos começam com as escolhas certas.',
     'texto', 'Conheça nossas soluções em marketing, produção audiovisual, design e tecnologia. Escolha os serviços que sua empresa precisa e monte um orçamento personalizado.',
     'capa_url', '')),
  ('pagamento', jsonb_build_object(
     'entrada_pct', 50, 'texto', '50% na contratação e 50% na entrega', 'validade_dias', 15)),
  ('taxas', jsonb_build_object(
     'alteracao_extra_centavos', 3000, 'urgencia_pct', 30, 'cancelamento_mesmo_dia_centavos', 8000)),
  ('condicoes', to_jsonb(ARRAY[
     'Entrada de 50% na contratação e 50% na entrega.',
     'Prazo padrão de produção de 5 dias úteis, contados após o recebimento dos materiais e a realização da captação.',
     'Vídeos com duração padrão de até 60 segundos.',
     'Gravação de vídeo avulso de até 2 horas; pacotes de vídeos com até 2 visitas.',
     'Duas rodadas de alteração gratuitas. Alteração adicional: R$ 30,00.',
     'Entrega urgente com acréscimo de 30%, conforme disponibilidade da equipe.',
     'Cancelamento da gravação no mesmo dia: R$ 80,00 para reagendamento.',
     'Deslocamento fora da área urbana de Marabá cobrado conforme a distância.',
     'Arquivos brutos das gravações inclusos quando solicitados.',
     'Hospedagem, domínio e investimento em anúncios são cobrados separadamente.',
     'Impressão física não inclusa.',
     'Sem mensalidade e sem fidelidade.',
     'Gravações com drone dependem das condições climáticas, operacionais e das autorizações necessárias.']))
ON CONFLICT (chave) DO NOTHING;

-- Notificações: novo tipo para o comercial
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check
  CHECK (tipo IN ('info', 'alerta', 'sucesso', 'erro', 'tarefa', 'financeiro', 'comercial'));

-- Conferência rápida
SELECT
  (SELECT count(*) FROM public.com_categorias) AS categorias,
  (SELECT count(*) FROM public.com_servicos)   AS servicos,
  (SELECT count(*) FROM public.com_pacotes)    AS pacotes,
  (SELECT count(*) FROM public.com_pacote_itens) AS itens_de_pacote;
