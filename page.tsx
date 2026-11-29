import Marketplace from "@/components/Marketplace";
import type { AdminData } from "@/components/PartnerArea";
import { searchCatalog } from "@/lib/catalog";
import { listPublicAdBanners } from "@/lib/owner-analytics-ads";
import { adminData, workspace } from "@/lib/platform";
import {
  ensureDemoAdminActor,
  ensureDemoCarrierActor,
  isPreviewSandboxEnv,
} from "@/lib/sandbox-switcher";
import { getBillingSettings } from "@/lib/subscriptions-media";
import { INITIAL_TRIP, type Workspace } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const isSandbox = isPreviewSandboxEnv();

  const [catalog, available, initialAds, billing] = await Promise.all([
    searchCatalog(),
    searchCatalog(INITIAL_TRIP),
    listPublicAdBanners(),
    getBillingSettings(),
  ]);

  let sandboxCarrierWorkspace: Workspace | null = null;
  let sandboxAdminData: AdminData | null = null;

  if (isSandbox) {
    const [demoCarrier, demoAdmin] = await Promise.all([
      ensureDemoCarrierActor(),
      ensureDemoAdminActor(),
    ]);
    const [rawCarrierWs, rawAdmin] = await Promise.all([
      workspace(demoCarrier),
      adminData(demoAdmin),
    ]);
    sandboxCarrierWorkspace = JSON.parse(
      JSON.stringify(rawCarrierWs),
    ) as Workspace;
    sandboxAdminData = JSON.parse(JSON.stringify(rawAdmin)) as AdminData;
  }

  return (
    <Marketplace
      catalog={catalog}
      available={available}
      initialAds={initialAds}
      initialHeroTagline={billing.heroTagline}
      initialPreviewSandbox={isSandbox}
      sandboxCarrierWorkspace={sandboxCarrierWorkspace}
      sandboxAdminData={sandboxAdminData}
    />
  );
}
