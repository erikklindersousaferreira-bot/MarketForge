"use client";

// app/(dashboard)/comercial/orcamentos/[id]/page.tsx — Criar (id = "novo") ou editar orçamento
import { useParams } from "next/navigation";
import { EditorOrcamento } from "@/components/comercial/EditorOrcamento";

export default function OrcamentoPage() {
  const { id } = useParams<{ id: string }>();
  return <EditorOrcamento key={id} id={id === "novo" ? null : id} />;
}
