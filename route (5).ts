import { syncPayment } from "@/lib/platform";
import { syncSubscriptionPayment } from "@/lib/subscriptions-media";
import { boundedJson, PRIVATE_HEADERS } from "@/lib/request-security";
import { AppError } from "@/lib/server-auth";

export async function POST(req: Request) {
  try {
    const body = await boundedJson(req, 32768);
    const object = body.object as { id?: unknown; metadata?: { kind?: string } } | undefined;
    const id = object?.id;
    if (typeof id !== "string" || !/^[-a-zA-Z0-9]{8,72}$/.test(id)) {
      return Response.json(
        { ok: false },
        { status: 400, headers: PRIVATE_HEADERS },
      );
    }
    if (["payment.succeeded", "payment.canceled"].includes(String(body.event))) {
      if (object?.metadata?.kind === "subscription") {
        await syncSubscriptionPayment(id);
      } else {
        const handledSub = await syncSubscriptionPayment(id);
        if (!handledSub) await syncPayment(id);
      }
    }
    return Response.json({ ok: true }, { headers: PRIVATE_HEADERS });
  } catch (e) {
    return Response.json(
      { ok: false },
      { status: e instanceof AppError ? e.status : 502, headers: PRIVATE_HEADERS },
    );
  }
}
