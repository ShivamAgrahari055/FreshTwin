export const API_URL =
  process.env.NEXT_CONFIG_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
      ...init,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, `Cannot reach backend at ${API_URL}. Is FastAPI running? (see README)`);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail || detail; } catch { /* keep */ }
    throw new ApiError(res.status, typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(p: string) => req<T>(p),
  post: <T>(p: string, body?: unknown) =>
    req<T>(p, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(p: string, body: unknown) => req<T>(p, { method: "PUT", body: JSON.stringify(body) }),
  del: <T>(p: string) => req<T>(p, { method: "DELETE" }),
};

export interface Batch {
  id: string; commodity: string; variety: string; origin: string; weight_kg: number;
  harvest_date: string; initial_temperature_c: number; storage_temperature_c: number;
  relative_humidity: number; storage_duration_hours: number; initial_quality: number;
  facility_id: string; facility_name?: string | null; status: string;
  delivery_deadline?: string | null; destination: string;
}
export interface Facility { id: string; name: string; latitude: number; longitude: number }
export interface Reading {
  elapsed_hours: number; ambient_temperature_c: number; product_temperature_c: number;
  relative_humidity: number; quality_index: number; degradation_rate_per_hour: number;
  cumulative_degradation: number; cumulative_energy_kwh: number; power_kw: number;
}
export interface SimSummary {
  initial_quality: number; final_quality: number; final_temperature_c: number; energy_kwh: number;
  mean_temperature_c: number; thermal_exposure_degree_hours: number; cumulative_degradation: number;
  final_rate_per_hour: number; quality_range: [number, number]; uncertainty_method: string;
  chilling_exposure_hours: number; parameter_status: string; synthetic: boolean;
}
export interface Simulation { id: string; batch_id: string; config: Record<string, unknown>; summary: SimSummary; readings?: Reading[]; alerts?: Alert[] }
export interface Alert {
  id: string; batch_id: string; simulation_id: string; severity: string; timestamp: string;
  parameter: string; observed_value: number; expected_range: string; explanation: string;
  suggested_action: string; acknowledged: boolean;
}
export interface Prediction {
  batch_id: string; method: string; method_class: string; current_quality_index: number;
  quality_threshold: number; current_degradation_rate_per_hour: number;
  remaining_shelf_life_hours: number; remaining_shelf_life_range_hours: [number, number];
  risk_level: string; factors: string[]; ml_outlier_note: string; outlier_share: number | null;
  mean_product_temperature_c: number; parameter_status: string; disclaimer: string;
  gov_provenance?: {
    envelope_source?: string; agmarknet_market: string; modal_price_inr_per_quintal: number;
    batch_market_value_inr: number; estimated_value_at_risk_inr: number;
    price_source: string; is_fallback: boolean;
  };
}
