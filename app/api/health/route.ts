import { NextResponse } from "next/server";
import { supabaseConfigured } from "@/lib/server/supabase";

export function GET() {
  return NextResponse.json({ service: "WOG", status: "running", databaseConfigured: supabaseConfigured() });
}
