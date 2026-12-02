import { NextResponse } from "next/server";
import { createCaptchaChallenge } from "@/lib/captcha";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const captcha = await createCaptchaChallenge();
    return NextResponse.json(captcha);
  } catch (err) {
    console.error("Failed to generate CAPTCHA:", err);
    return NextResponse.json(
      { error: "Gagal membuat CAPTCHA." },
      { status: 500 }
    );
  }
}
