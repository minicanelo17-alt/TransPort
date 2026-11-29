import type { Metadata } from "next";
import OwnerPortalScreen from "@/components/OwnerPortalScreen";
import type { AdminData } from "@/components/PartnerArea";
import { adminData } from "@/lib/platform";
import {
  ensureDemoAdminActor,
  isPreviewSandboxEnv,
} from "@/lib/sandbox-switcher";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TransPort (TP) — Закрытый кабинет владельца",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default async function OwnerPortalPage() {
  const isSandbox = isPreviewSandboxEnv();
  let initialAdminData: AdminData | null = null;
  if (isSandbox) {
    const adminActor = await ensureDemoAdminActor();
    const raw = await adminData(adminActor);
    initialAdminData = JSON.parse(JSON.stringify(raw)) as AdminData;
  }
  return (
    <OwnerPortalScreen
      autoSandboxLogin={isSandbox}
      initialAdminData={initialAdminData}
    />
  );
}
