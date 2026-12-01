import type { UserRole } from "@/lib/auth/roles";
import type { FoodCondition, FoodStatus, FoodType, FoodUnit } from "@/lib/types/food";

export interface AdminUser {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  phone: string | null;
  store_name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string | null;
}

export interface AdminFood {
  id: number;
  seller_id: string;
  category_id: number;
  name: string;
  description: string;
  image_url: string | null;
  quantity: number;
  unit: FoodUnit | string;
  price: number;
  type: FoodType;
  condition: FoodCondition | string;
  target_livestock: string | null;
  storage_instructions: string | null;
  collected_at: string | null;
  available_from: string | null;
  available_until: string | null;
  pickup_method: "pickup" | "delivery" | "both";
  status: FoodStatus;
  created_at: string;
  category_name: string;
  seller_name: string;
  seller_store: string;
}

export interface AdminOrderItem {
  id: number;
  order_id: number;
  food_id: number;
  seller_id: string;
  quantity: number;
  price: number;
  subtotal: number;
  food_name?: string;
}

export interface AdminOrder {
  id: number;
  buyer_id: string;
  buyer_name?: string;
  buyer_email?: string;
  total_amount: number;
  shipping_address: string | null;
  status: "pending" | "confirmed" | "completed" | "cancelled" | string;
  created_at: string;
  updated_at?: string;
  order_items: AdminOrderItem[];
}

export interface AdminStats {
  totalUsers: number;
  sellersCount: number;
  buyersCount: number;
  couriersCount: number;
  adminsCount: number;
  totalFoods: number;
  availableFoods: number;
  soldOutFoods: number;
  donationFoods: number;
  saleFoods: number;
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalTransactionsAmount: number;
  totalRescuedKg: number;
}

