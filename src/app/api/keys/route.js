import { NextResponse } from "next/server";
import { getApiKeys, createApiKey } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getApiKeyPeriodUsage, normalizeApiKeyLimits, normalizeApiKeyMetadata } from "@/lib/db/repos/apiKeysRepo.js";
import { getApiKeyMonitoring } from "@/lib/db/repos/requestLogsRepo.js";
import { requireDashboardApiAccess } from "@/dashboardGuard";
import { keyLimitStatus } from "@/shared/utils/keyLimits.js";

export const dynamic = "force-dynamic";

// GET /api/keys - List API keys
export async function GET(request) {
  const denied = await requireDashboardApiAccess(request);
  if (denied) return denied;
  try {
    const keys = await getApiKeys();
    await Promise.all(keys.map(async (key) => {
      const [monitoring, usage] = await Promise.all([
        getApiKeyMonitoring(key.id),
        key.limit ? getApiKeyPeriodUsage(key.key, key.limit.reset) : null,
      ]);
      key.monitoring = monitoring;
      const expiresAt = [key.expiredAt, key.expiresAt].filter(Boolean).sort()[0];
      key.limitStatus = keyLimitStatus({ ...key, expiresAt }, usage);
    }));
    return NextResponse.json({ keys });
  } catch (error) {
    console.log("Error fetching keys:", error);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

// POST /api/keys - Create new API key
export async function POST(request) {
  const denied = await requireDashboardApiAccess(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    if (body?.name === undefined) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    let settings;
    try { settings = { ...normalizeApiKeyMetadata(body), ...normalizeApiKeyLimits(body) }; }
    catch (error) { return NextResponse.json({ error: error.message }, { status: 400 }); }
    const machineId = await getConsistentMachineId();
    const apiKey = await createApiKey(settings.name, machineId, settings);

    return NextResponse.json({
      key: apiKey.key,
      name: apiKey.name,
      id: apiKey.id,
      machineId: apiKey.machineId,
      note: apiKey.note,
      limit: apiKey.limit,
      expiresAt: apiKey.expiresAt,
      expiredAt: apiKey.expiredAt,
      limitConcurrent: apiKey.limitConcurrent,
      rpm: apiKey.rpm,
    }, { status: 201 });
  } catch (error) {
    console.log("Error creating key:", error);
    return NextResponse.json({ error: "Failed to create key" }, { status: 500 });
  }
}
