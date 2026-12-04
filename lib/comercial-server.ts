// lib/comercial-server.ts — Utilitários das rotas da Central Comercial (SOMENTE no servidor)
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@/lib/supabase-server";

/** Garante que quem chama é da equipe (admin ou equipe). Usa a sessão do usuário, então o RLS continua valendo. */
export async function exigirEquipe(): Promise<
  { db: SupabaseClient; userId: string; papel: string } | { resposta: NextResponse }
> {
  const supabase = await createServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { resposta: NextResponse.json({ error: "Faça login novamente." }, { status: 401 }) };
  const { data } = await supabase.from("usuarios").select("papel, ativo").eq("id", user.id).single();
  const u = data as { papel?: string; ativo?: boolean | null } | null;
  if (!u || u.ativo === false || !["admin", "equipe"].includes(u.papel ?? "")) {
    return { resposta: NextResponse.json({ error: "Acesso restrito à equipe." }, { status: 403 }) };
  }
  return { db: supabase as unknown as SupabaseClient, userId: user.id, papel: u.papel! };
}

export const erro = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

/** Texto curto e limpo (corta tamanho e espaços) */
export function texto(v: unknown, max = 500): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
