export interface Trade { id: string; name: string }
export interface Plan { id: string; name: string; monthly_price_cents: number | null; seat_limit: number | null; currency: string }
export interface Catalog { trades: Trade[]; plans: Plan[] }
