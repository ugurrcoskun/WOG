import { redirect } from "next/navigation";
import { getSession } from "@/lib/server/session";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; token_hash?: string; type?: string }>;
}) {
  const query = await searchParams;
  if (query.code) redirect(`/auth/confirm?code=${encodeURIComponent(query.code)}`);
  if (query.token_hash && query.type) {
    redirect(`/auth/confirm?token_hash=${encodeURIComponent(query.token_hash)}&type=${encodeURIComponent(query.type)}`);
  }
  redirect((await getSession()) ? "/today" : "/login");
}
