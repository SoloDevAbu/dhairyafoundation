// Sample data for the admin Registered Users list (website + ambulance app).
// TODO(data): load from Supabase (profiles, bookings, payments, complaints)
// and persist block / unblock.

import type { BloodGroup } from "@workspace/shared/types"

import type { Tone } from "@/lib/admin-dashboard-content"

export type UserStatus = "active" | "blocked"

export const USER_STATUS_META: Record<
  UserStatus,
  { label: string; tone: Tone }
> = {
  active: { label: "Active", tone: "success" },
  blocked: { label: "Blocked", tone: "primary" },
}

export type UserBooking = {
  id: string
  service: string
  from: string
  to: string
  /** Fare in INR. */
  amount: number
}

export type RegisteredUser = {
  id: string
  name: string
  phone: string
  phoneVerified: boolean
  bloodGroup: BloodGroup
  city: string
  status: UserStatus
  /** Total bookings made (the list below shows only the most recent). */
  bookingCount: number
  recentBookings: UserBooking[]
  /** Lifetime amount paid in INR. */
  totalPaid: number
  paymentMethod: string
  openComplaints: number
}

export const REGISTERED_USERS: RegisteredUser[] = [
  {
    id: "USR-2104",
    name: "Rohan Kulkarni",
    phone: "+91 98220 55443",
    phoneVerified: true,
    bloodGroup: "O-",
    city: "Yavatmal",
    status: "active",
    bookingCount: 6,
    recentBookings: [
      {
        id: "BK-8841",
        service: "ICU Ambulance",
        from: "Civil Lines",
        to: "VNMC Hospital",
        amount: 1_250,
      },
      {
        id: "BK-8710",
        service: "Basic Support",
        from: "Arni Road",
        to: "Criticare",
        amount: 750,
      },
    ],
    totalPaid: 5_420,
    paymentMethod: "UPI/Razorpay",
    openComplaints: 0,
  },
  {
    id: "USR-2103",
    name: "Meera Joshi",
    phone: "+91 97654 11908",
    phoneVerified: true,
    bloodGroup: "B+",
    city: "Pune",
    status: "active",
    bookingCount: 2,
    recentBookings: [
      {
        id: "BK-8796",
        service: "Basic Support",
        from: "Kothrud",
        to: "Sahyadri Specialty",
        amount: 900,
      },
    ],
    totalPaid: 1_650,
    paymentMethod: "UPI/Razorpay",
    openComplaints: 1,
  },
  {
    id: "USR-2099",
    name: "Vikram More",
    phone: "+91 94220 33819",
    phoneVerified: true,
    bloodGroup: "A+",
    city: "Nagpur",
    status: "blocked",
    bookingCount: 1,
    recentBookings: [
      {
        id: "BK-8602",
        service: "ICU Ambulance",
        from: "Sadar",
        to: "Orange City Hospital",
        amount: 1_400,
      },
    ],
    totalPaid: 0,
    paymentMethod: "Cash",
    openComplaints: 2,
  },
]
