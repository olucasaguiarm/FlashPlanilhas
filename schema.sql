-- 1. Tabela PROFILES (Armazena a Conta do Tipster)
CREATE TABLE public.profiles (
  id uuid REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  username text UNIQUE NOT NULL,
  display_name text,
  bankroll numeric DEFAULT 1000.0,
  unit_value numeric DEFAULT 10.0,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Habilitar RLS em Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Políticas de Profiles:
-- 1. Usuário pode ler o próprio perfil
CREATE POLICY "Usuários podem ver seu próprio perfil" ON public.profiles FOR SELECT USING (auth.uid() = id);
-- 2. Qualquer um pode ler dados de profiles anonimamente para a Vitrine Pública
CREATE POLICY "Público pode ver profiles" ON public.profiles FOR SELECT USING (true);
-- 3. Usuário pode editar próprio perfil
CREATE POLICY "Usuários podem editar seu próprio perfil" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- 2. Gatilho (Trigger) para criar Profile assim que houver um novo Signup
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS TRIGGER AS $$
BEGIN
  -- A função tentará extrair o username (username) pelo metadata injetado no signup
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', 'tipster_' || substr(NEW.id::text, 1, 8)),
    COALESCE(NEW.raw_user_meta_data->>'display_name', 'Membro')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();


-- 3. Tabela BETS (Armazena as Apostas de Todos)
CREATE TABLE public.bets (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  tipo text,
  casa text,
  esporte text,
  liga text,
  partida text,
  time_casa text,
  time_visitante text,
  mercado text,
  selecao text,
  odd numeric,
  odd_total numeric,
  stake numeric,
  retorno_potencial numeric,
  data_evento text,
  hora_evento text,
  status text DEFAULT 'andamento',
  lucro_prejuizo numeric,
  selecoes jsonb,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Habilitar RLS em Bets
ALTER TABLE public.bets ENABLE ROW LEVEL SECURITY;

-- Políticas de Bets:
-- 1. Qualquer visitante público pode ler as apostas vinculadas a um perfil (Para a Vitrine)
CREATE POLICY "Público pode ver apostas para a Vitrine" ON public.bets FOR SELECT USING (true);
-- 2. Somente o dono logado pode inserir, atualizar ou apagar a aposta
CREATE POLICY "Tipster pode inserir suas apostas" ON public.bets FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Tipster pode atualizar suas apostas" ON public.bets FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Tipster pode deletar suas apostas" ON public.bets FOR DELETE USING (auth.uid() = user_id);
