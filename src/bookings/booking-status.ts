import type { Booking } from './entities/booking.entity';

export type BookingStatus = Booking['status'];

/**
 * Bookings that still hold a place in their slot: awaiting the provider's
 * confirmation, or confirmed. Only these can be cancelled, and only these
 * block schedule changes that would invalidate them.
 */
export const ACTIVE_BOOKING_STATUSES = [
  'PENDING_CONFIRMATION',
  'CONFIRMED',
] as const satisfies readonly BookingStatus[];

export type ActiveBookingStatus = (typeof ACTIVE_BOOKING_STATUSES)[number];

export function isActiveBookingStatus(
  status: BookingStatus,
): status is ActiveBookingStatus {
  return (ACTIVE_BOOKING_STATUSES as readonly BookingStatus[]).includes(status);
}
